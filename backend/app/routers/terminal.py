import asyncio
import io
import os
import subprocess
import paramiko
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from app.database import SessionLocal
from app.models.server import Server
from app.models.docker_host import DockerHost
from app.models.user import User
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.services.auth_service import decode_token
from app.config import settings

router = APIRouter(tags=["Terminal"])

@router.websocket("/ws/terminal/{server_id}")
async def ssh_terminal_websocket(
    websocket: WebSocket,
    server_id: int,
    token: Optional[str] = Query(None)
):
    await websocket.accept()

    db = SessionLocal()
    client = None
    channel = None
    server_info = f"server #{server_id}"

    # Verify authentication and terminal execute permissions
    auth_token = token or websocket.cookies.get("devopshub_access_token") or websocket.query_params.get("token")
    user = None
    if auth_token:
        try:
            payload = decode_token(auth_token)
            uid = int(payload.get("sub"))
            user = db.query(User).filter(User.id == uid).first()
        except Exception:
            pass

    if not user or not user.is_active or user.is_locked() or not user.can_access("terminal", "execute"):
        await websocket.send_text("\r\n\x1b[31m[403 Forbidden] Access Denied: SSH Terminal access requires 'execute' permission.\x1b[0m\r\n")
        await websocket.close(code=1008)
        db.close()
        return

    try:
        server = db.query(Server).filter(Server.id == server_id).first()
        if not server:
            await websocket.send_text("\r\n\x1b[31m[Error] Server not found in database.\x1b[0m\r\n")
            await websocket.close()
            return

        server_info = f"{server.username}@{server.ip_address}:{server.ssh_port}"

        if server.ip_address in ("127.0.0.1", "localhost"):
            await websocket.send_text(
                "\r\n\x1b[33m[Notice] Direct interactive terminal to Localhost is disabled for host application isolation.\x1b[0m\r\n"
            )
            await websocket.close()
            return

        if not server.encrypted_credential:
            await websocket.send_text("\r\n\x1b[31m[Error] No SSH private key or password configured for this server.\x1b[0m\r\n")
            await websocket.close()
            return

        await websocket.send_text(
            f"\x1b[36mInitializing encrypted SSH session to {server.username}@{server.ip_address}:{server.ssh_port}...\x1b[0m\r\n"
        )

        raw_cred = decrypt_secret(server.encrypted_credential)
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

        auth_kwargs = {
            "username": server.username,
            "timeout": settings.SSH_DEFAULT_TIMEOUT,
            "banner_timeout": settings.SSH_DEFAULT_TIMEOUT + 5,
            "auth_timeout": settings.SSH_DEFAULT_TIMEOUT + 5,
            "look_for_keys": False,
            "allow_agent": False
        }

        if server.auth_type == "password":
            auth_kwargs["password"] = raw_cred
        else:
            key_file = io.StringIO(raw_cred.strip())
            pkey = None
            for key_cls in (getattr(paramiko, "RSAKey", None), getattr(paramiko, "Ed25519Key", None), getattr(paramiko, "ECDSAKey", None)):
                if not key_cls:
                    continue
                key_file.seek(0)
                try:
                    pkey = key_cls.from_private_key(key_file)
                    break
                except Exception:
                    pass

            if not pkey:
                await websocket.send_text("\r\n\x1b[31m[Error] Unable to parse private key format. Ensure valid RSA/Ed25519 format.\x1b[0m\r\n")
                await websocket.close()
                return
            auth_kwargs["pkey"] = pkey

        try:
            client.connect(hostname=server.ip_address, port=server.ssh_port, **auth_kwargs)
        except Exception as conn_err:
            await websocket.send_text(f"\r\n\x1b[31m[Connection Failed] {str(conn_err)}\x1b[0m\r\n")
            await websocket.close()
            return

        channel = client.invoke_shell(term="xterm-256color", width=120, height=34)
        channel.settimeout(0.05)

        log_action(
            db,
            action="SSH_TERMINAL_OPEN",
            resource_type="server",
            resource_id=str(server.id),
            details=f"Interactive Web SSH session opened for {server_info}"
        )

        loop = asyncio.get_running_loop()
        stop_event = asyncio.Event()

        async def read_from_ssh():
            while not stop_event.is_set():
                try:
                    if channel.recv_ready():
                        data = await loop.run_in_executor(None, channel.recv, 2048)
                        if not data:
                            break
                        await websocket.send_text(data.decode("utf-8", errors="replace"))
                    else:
                        await asyncio.sleep(0.015)
                except Exception:
                    break
            stop_event.set()

        async def write_to_ssh():
            while not stop_event.is_set():
                try:
                    msg = await websocket.receive_text()
                    await loop.run_in_executor(None, channel.send, msg)
                except (WebSocketDisconnect, Exception):
                    break
            stop_event.set()

        ssh_task = asyncio.create_task(read_from_ssh())
        ws_task = asyncio.create_task(write_to_ssh())

        done, pending = await asyncio.wait([ssh_task, ws_task], return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()

        log_action(
            db,
            action="SSH_TERMINAL_CLOSE",
            resource_type="server",
            resource_id=str(server.id),
            details=f"Web SSH session ended for {server_info}"
        )

    except Exception as e:
        try:
            await websocket.send_text(f"\r\n\x1b[31m[Session Closed] {str(e)}\x1b[0m\r\n")
        except Exception:
            pass
    finally:
        if channel:
            try:
                channel.close()
            except Exception:
                pass
        if client:
            try:
                client.close()
            except Exception:
                pass
        try:
            await websocket.close()
        except Exception:
            pass
        db.close()


@router.websocket("/ws/docker/exec/{container_id}")
async def docker_exec_websocket(
    websocket: WebSocket,
    container_id: str,
    host_id: Optional[int] = Query(None)
):
    """Interactive in-browser shell exec for Docker containers."""
    await websocket.accept()

    db = SessionLocal()
    client = None
    channel = None

    try:
        host = None
        server = None
        if host_id:
            host = db.query(DockerHost).filter(DockerHost.id == host_id).first()
            if host and host.server_id:
                server = db.query(Server).filter(Server.id == host.server_id).first()

        # 1. Remote Server Docker Exec over SSH
        if server:
            await websocket.send_text(
                f"\x1b[36mConnecting to container [{container_id}] on {server.name} ({server.ip_address})...\x1b[0m\r\n"
            )

            raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
            client = paramiko.SSHClient()
            client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

            auth_kwargs = {
                "username": server.username,
                "timeout": settings.SSH_DEFAULT_TIMEOUT,
                "banner_timeout": settings.SSH_DEFAULT_TIMEOUT + 5,
                "auth_timeout": settings.SSH_DEFAULT_TIMEOUT + 5,
                "look_for_keys": False,
                "allow_agent": False
            }

            if server.auth_type == "password":
                auth_kwargs["password"] = raw_cred
            else:
                key_file = io.StringIO(raw_cred.strip()) if raw_cred else io.StringIO("")
                pkey = None
                for key_cls in (getattr(paramiko, "RSAKey", None), getattr(paramiko, "Ed25519Key", None), getattr(paramiko, "ECDSAKey", None)):
                    if not key_cls:
                        continue
                    key_file.seek(0)
                    try:
                        pkey = key_cls.from_private_key(key_file)
                        break
                    except Exception:
                        pass
                auth_kwargs["pkey"] = pkey

            try:
                client.connect(hostname=server.ip_address, port=server.ssh_port, **auth_kwargs)
            except Exception as conn_err:
                await websocket.send_text(f"\r\n\x1b[31m[SSH Connection Failed] {str(conn_err)}\x1b[0m\r\n")
                await websocket.close()
                return

            channel = client.get_transport().open_session()
            channel.get_pty(term="xterm-256color", width=120, height=34)
            channel.settimeout(0.05)

            exec_cmd = (
                f"if sudo -n docker exec {container_id} sh -c 'exit 0' 2>/dev/null; then "
                f"sudo -n docker exec -it {container_id} sh; "
                f"elif sudo -n docker exec {container_id} bash -c 'exit 0' 2>/dev/null; then "
                f"sudo -n docker exec -it {container_id} bash; "
                f"else "
                f"docker exec -it {container_id} sh 2>/dev/null || docker exec -it {container_id} bash; "
                f"fi"
            )
            channel.exec_command(exec_cmd)

            log_action(
                db,
                action="DOCKER_EXEC_OPEN",
                resource_type="docker",
                resource_id=container_id,
                details=f"Interactive Docker exec opened on {server.name}"
            )

            loop = asyncio.get_running_loop()
            stop_event = asyncio.Event()

            async def read_from_ssh():
                while not stop_event.is_set():
                    try:
                        if channel.recv_ready():
                            data = await loop.run_in_executor(None, channel.recv, 2048)
                            if not data:
                                break
                            await websocket.send_text(data.decode("utf-8", errors="replace"))
                        else:
                            await asyncio.sleep(0.015)
                    except Exception:
                        break
                stop_event.set()

            async def write_to_ssh():
                while not stop_event.is_set():
                    try:
                        msg = await websocket.receive_text()
                        await loop.run_in_executor(None, channel.send, msg)
                    except (WebSocketDisconnect, Exception):
                        break
                stop_event.set()

            ssh_task = asyncio.create_task(read_from_ssh())
            ws_task = asyncio.create_task(write_to_ssh())

            done, pending = await asyncio.wait([ssh_task, ws_task], return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()

        # 2. Local Container Exec
        else:
            await websocket.send_text(
                f"\x1b[36mConnecting to local container [{container_id}]...\x1b[0m\r\n"
            )

            import docker
            import threading
            docker_client = docker.from_env()

            # Try sh first, then fallback to bash
            try:
                exec_inst = docker_client.api.exec_create(container_id, cmd="sh", stdin=True, tty=True)
            except Exception:
                exec_inst = docker_client.api.exec_create(container_id, cmd="bash", stdin=True, tty=True)

            sock = docker_client.api.exec_start(exec_inst["Id"], socket=True, tty=True)
            raw_sock = sock._sock if hasattr(sock, "_sock") else sock

            log_action(
                db,
                action="DOCKER_EXEC_OPEN",
                resource_type="docker",
                resource_id=container_id,
                details=f"Interactive local Docker exec opened for {container_id}"
            )

            loop = asyncio.get_running_loop()
            stop_event = asyncio.Event()

            def socket_reader():
                while not stop_event.is_set():
                    try:
                        chunk = raw_sock.recv(2048)
                        if not chunk:
                            break
                        asyncio.run_coroutine_threadsafe(
                            websocket.send_text(chunk.decode("utf-8", errors="replace")),
                            loop
                        )
                    except Exception:
                        break
                stop_event.set()

            reader_thread = threading.Thread(target=socket_reader, daemon=True)
            reader_thread.start()

            try:
                while not stop_event.is_set():
                    msg = await websocket.receive_text()
                    try:
                        raw_sock.sendall(msg.encode("utf-8"))
                    except Exception:
                        break
            except (WebSocketDisconnect, Exception):
                pass
            finally:
                stop_event.set()
                try:
                    sock.close()
                except Exception:
                    pass

    except Exception as e:
        try:
            await websocket.send_text(f"\r\n\x1b[31m[Docker Exec Error] {str(e)}\x1b[0m\r\n")
        except Exception:
            pass
    finally:
        if channel:
            try:
                channel.close()
            except Exception:
                pass
        if client:
            try:
                client.close()
            except Exception:
                pass
        try:
            await websocket.close()
        except Exception:
            pass
        db.close()
