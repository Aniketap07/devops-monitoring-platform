import docker
import json
import time
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone

from app.config import settings
from app.schemas.docker import ContainerInfo
from app.models.server import Server
from app.services.crypto import decrypt_secret
from app.services.ssh_client import SSHClientService

logger = logging.getLogger(__name__)

# Cache local docker socket availability to prevent blocking round-trips
_LOCAL_DOCKER_STATUS: Dict[str, Any] = {"last_check": 0.0, "is_live": False}

class DockerService:
    def __init__(self, host_url: str = "local", server: Optional[Server] = None):
        self.host_url = host_url
        self.server = server
        self.client: Optional[docker.DockerClient] = None
        self._is_live = False

        if not self.server:
            self._init_local_client()

    def _init_local_client(self):
        global _LOCAL_DOCKER_STATUS
        now_ts = time.time()
        if (now_ts - _LOCAL_DOCKER_STATUS["last_check"] < 45.0) and not _LOCAL_DOCKER_STATUS["is_live"]:
            self._is_live = False
            return

        try:
            local_timeout = min(1, settings.DOCKER_DEFAULT_TIMEOUT)
            if self.host_url == "local" or not self.host_url:
                self.client = docker.from_env(timeout=local_timeout)
            else:
                self.client = docker.DockerClient(base_url=self.host_url, timeout=local_timeout)
            self.client.ping()
            self._is_live = True
            _LOCAL_DOCKER_STATUS = {"last_check": now_ts, "is_live": True}
        except Exception as e:
            logger.debug(f"Local Docker daemon ping unavailable ({str(e)}).")
            self._is_live = False
            _LOCAL_DOCKER_STATUS = {"last_check": now_ts, "is_live": False}

    def _exec_ssh_cmd(self, cmd: str) -> tuple[int, str, str]:
        """Runs a command over SSH on the associated server, with automatic sudo fallback if needed."""
        if not self.server:
            raise ValueError("No server configured for SSH execution.")

        if getattr(self.server, "status", "") == "offline" and not settings.DEMO_MODE:
            return (1, "", "Server offline")

        ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
        client = ssh_service._create_client()
        raw_credential = decrypt_secret(self.server.encrypted_credential) if self.server.encrypted_credential else None
        kwargs = ssh_service._prepare_auth_kwargs(self.server.username, self.server.auth_type, raw_credential)
        
        try:
            client.connect(hostname=self.server.ip_address, port=self.server.ssh_port, **kwargs)
            
            # First attempt
            stdin, stdout, stderr = client.exec_command(cmd, timeout=settings.DOCKER_DEFAULT_TIMEOUT + 5)
            out = stdout.read().decode("utf-8", errors="replace")
            err = stderr.read().decode("utf-8", errors="replace")
            exit_code = stdout.channel.recv_exit_status()

            # If permission denied, attempt sudo -n fallback
            if exit_code != 0 and ("permission denied" in err.lower() or "permission denied" in out.lower()):
                stdin, stdout, stderr = client.exec_command(f"sudo -n {cmd}", timeout=settings.DOCKER_DEFAULT_TIMEOUT + 5)
                out = stdout.read().decode("utf-8", errors="replace")
                err = stderr.read().decode("utf-8", errors="replace")
                exit_code = stdout.channel.recv_exit_status()

            return exit_code, out, err
        finally:
            client.close()

    def list_containers(self, host_id: int = 1, host_name: str = "Docker Host") -> List[ContainerInfo]:
        """Lists real containers from SSH remote server or live Docker socket."""
        # 1. SSH Remote Server Docker
        if self.server:
            if getattr(self.server, "status", "") == "offline" and not settings.DEMO_MODE:
                return []
            try:
                cmd = "docker ps -a --format '{\"id\":\"{{.ID}}\",\"name\":\"{{.Names}}\",\"image\":\"{{.Image}}\",\"status\":\"{{.Status}}\",\"state\":\"{{.State}}\",\"ports\":\"{{.Ports}}\",\"created\":\"{{.CreatedAt}}\"}'"
                exit_code, out, err = self._exec_ssh_cmd(cmd)
                if exit_code == 0:
                    containers = []
                    for line in out.strip().splitlines():
                        if not line.strip():
                            continue
                        try:
                            data = json.loads(line.strip())
                            raw_ports = data.get("ports", "")
                            ports_list = [p.strip() for p in raw_ports.split(",") if p.strip()]
                            state_str = (data.get("state") or "running").lower()
                            containers.append(ContainerInfo(
                                id=data.get("id", "")[:12],
                                name=data.get("name", "").lstrip("/"),
                                image=data.get("image", "unknown"),
                                status=state_str,
                                state=state_str,
                                created=data.get("created", ""),
                                ports=ports_list,
                                host_id=host_id,
                                host_name=host_name
                            ))
                        except Exception:
                            pass
                    return containers
                else:
                    logger.warning(f"SSH docker ps error on {self.server.name}: {err}")
                    return []
            except Exception as e:
                logger.warning(f"SSH docker execution failed on {self.server.name}: {str(e)}")
                return []

        # 2. Live Local Docker Socket
        if self._is_live and self.client:
            try:
                raw_list = self.client.containers.list(all=True)
                containers = []
                for c in raw_list:
                    port_strs = []
                    ports_dict = c.attrs.get("NetworkSettings", {}).get("Ports", {}) or {}
                    for p_key, p_val in ports_dict.items():
                        if p_val:
                            for binding in p_val:
                                port_strs.append(f"{binding.get('HostIp', '0.0.0.0')}:{binding.get('HostPort', '')}->{p_key}")
                        else:
                            port_strs.append(p_key)
                    status_str = c.status.lower()
                    containers.append(ContainerInfo(
                        id=c.short_id or c.id[:12],
                        name=c.name.lstrip("/"),
                        image=c.image.tags[0] if c.image.tags else (c.attrs.get("Config", {}).get("Image", "unknown")),
                        status=status_str,
                        state=status_str,
                        created=c.attrs.get("Created", "")[:19],
                        ports=port_strs,
                        host_id=host_id,
                        host_name=host_name
                    ))
                return containers
            except Exception as e:
                logger.warning(f"Error fetching live containers: {str(e)}")
                return []

        return []

    def start_container(self, container_id: str) -> Dict[str, Any]:
        """Starts container by ID or name."""
        if self.server:
            try:
                exit_code, out, err = self._exec_ssh_cmd(f"docker start {container_id}")
                if exit_code == 0:
                    return {"success": True, "message": f"Container {container_id} started successfully", "status": "running"}
                return {"success": False, "message": err or "Failed to start container", "status": "error"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        if self._is_live and self.client:
            try:
                c = self.client.containers.get(container_id)
                c.start()
                return {"success": True, "message": f"Container {c.name} started successfully", "status": "running"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        return {"success": False, "message": f"Container {container_id} not found on host", "status": "not_found"}

    def stop_container(self, container_id: str) -> Dict[str, Any]:
        """Stops container by ID or name."""
        if self.server:
            try:
                exit_code, out, err = self._exec_ssh_cmd(f"docker stop {container_id}")
                if exit_code == 0:
                    return {"success": True, "message": f"Container {container_id} stopped successfully", "status": "exited"}
                return {"success": False, "message": err or "Failed to stop container", "status": "error"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        if self._is_live and self.client:
            try:
                c = self.client.containers.get(container_id)
                c.stop(timeout=5)
                return {"success": True, "message": f"Container {c.name} stopped successfully", "status": "exited"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        return {"success": False, "message": f"Container {container_id} not found on host", "status": "not_found"}

    def restart_container(self, container_id: str) -> Dict[str, Any]:
        """Restarts container by ID or name."""
        if self.server:
            try:
                exit_code, out, err = self._exec_ssh_cmd(f"docker restart {container_id}")
                if exit_code == 0:
                    return {"success": True, "message": f"Container {container_id} restarted successfully", "status": "running"}
                return {"success": False, "message": err or "Failed to restart container", "status": "error"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        if self._is_live and self.client:
            try:
                c = self.client.containers.get(container_id)
                # If container is already stopped/exited, start it directly instead of sending SIGTERM first
                if getattr(c, "status", "") in ("exited", "created", "stopped"):
                    c.start()
                    return {"success": True, "message": f"Container {c.name} started successfully from exited state", "status": "running"}
                c.restart(timeout=5)
                return {"success": True, "message": f"Container {c.name} restarted successfully", "status": "running"}
            except Exception as e:
                return {"success": False, "message": str(e), "status": "error"}

        return {"success": False, "message": f"Container {container_id} not found on host", "status": "not_found"}

    def get_container_logs(self, container_id: str, tail: int = 150) -> Dict[str, Any]:
        """Fetches container logs securely."""
        if self.server:
            try:
                exit_code, out, err = self._exec_ssh_cmd(f"docker logs --tail {tail} {container_id}")
                raw_logs = (out + "\n" + err).strip()
                return {
                    "container_id": container_id,
                    "container_name": container_id,
                    "logs": raw_logs or "No log output recorded.",
                    "timestamp": datetime.now(timezone.utc)
                }
            except Exception as e:
                return {
                    "container_id": container_id,
                    "container_name": container_id,
                    "logs": f"Failed to retrieve logs: {str(e)}",
                    "timestamp": datetime.now(timezone.utc)
                }

        if self._is_live and self.client:
            try:
                c = self.client.containers.get(container_id)
                raw_logs = c.logs(tail=tail, timestamps=True).decode("utf-8", errors="replace")
                return {
                    "container_id": c.short_id or c.id[:12],
                    "container_name": c.name.lstrip("/"),
                    "logs": raw_logs,
                    "timestamp": datetime.now(timezone.utc)
                }
            except Exception as e:
                return {
                    "container_id": container_id,
                    "container_name": "unknown",
                    "logs": f"Error fetching logs: {str(e)}",
                    "timestamp": datetime.now(timezone.utc)
                }

        return {
            "container_id": container_id,
            "container_name": "unknown",
            "logs": f"Error: Container '{container_id}' was not found.",
            "timestamp": datetime.now(timezone.utc)
        }

    def deploy_container(
        self,
        image: str,
        name: Optional[str] = None,
        ports: Optional[List[str]] = None,
        env_vars: Optional[List[str]] = None,
        volumes: Optional[List[str]] = None,
        restart_policy: str = "unless-stopped"
    ) -> Dict[str, Any]:
        """Deploys and starts a new container on local daemon or remote SSH server."""
        ports = ports or []
        env_vars = env_vars or []
        volumes = volumes or []

        # 1. SSH Remote Server Docker
        if self.server:
            cmd_parts = ["docker", "run", "-d"]
            if name and name.strip():
                cmd_parts.extend(["--name", name.strip()])
            if restart_policy:
                cmd_parts.extend(["--restart", restart_policy])
            for p in ports:
                if p.strip():
                    cmd_parts.extend(["-p", p.strip()])
            for env in env_vars:
                if env.strip():
                    cmd_parts.extend(["-e", f'"{env.strip()}"'])
            for v in volumes:
                if v.strip():
                    cmd_parts.extend(["-v", v.strip()])
            cmd_parts.append(image.strip())

            full_cmd = " ".join(cmd_parts)
            exit_code, out, err = self._exec_ssh_cmd(full_cmd)
            if exit_code != 0:
                raise RuntimeError(err.strip() or out.strip() or "Failed to run container on remote server")
            container_id = out.strip()[:12]
            return {
                "id": container_id,
                "name": name or container_id,
                "image": image,
                "message": f"Container successfully deployed on {self.server.name}."
            }

        # 2. Local Docker Daemon
        if self._is_live and self.client:
            port_bindings = {}
            for p in ports:
                parts = p.split(":")
                if len(parts) == 2:
                    host_p, container_p = parts[0].strip(), parts[1].strip()
                    port_bindings[f"{container_p}/tcp"] = int(host_p)

            vol_bindings = {}
            for v in volumes:
                parts = v.split(":")
                if len(parts) == 2:
                    vol_bindings[parts[0].strip()] = {"bind": parts[1].strip(), "mode": "rw"}

            env_dict = {}
            for e in env_vars:
                if "=" in e:
                    k, val = e.split("=", 1)
                    env_dict[k.strip()] = val.strip()

            c = self.client.containers.run(
                image.strip(),
                name=name.strip() if name and name.strip() else None,
                ports=port_bindings or None,
                environment=env_dict or None,
                volumes=vol_bindings or None,
                restart_policy={"Name": restart_policy} if restart_policy else None,
                detach=True
            )
            return {
                "id": c.short_id,
                "name": c.name.lstrip("/"),
                "image": image,
                "message": "Container successfully deployed to local Docker engine."
            }

        raise RuntimeError("No Docker engine available to deploy container.")

    def list_compose_stacks(self, host_id: int, host_name: str) -> List[Dict[str, Any]]:
        """Discovers Docker Compose stacks on this host."""
        stacks_map: Dict[str, Dict[str, Any]] = {}

        if self.server:
            if getattr(self.server, "status", "") == "offline" and not settings.DEMO_MODE:
                return []
            cmd = "docker ps -a --format '{\"id\":\"{{.ID}}\",\"name\":\"{{.Names}}\",\"labels\":\"{{.Labels}}\",\"status\":\"{{.Status}}\"}'"
            exit_code, out, err = self._exec_ssh_cmd(cmd)
            if exit_code == 0:
                for line in out.strip().splitlines():
                    if not line.strip():
                        continue
                    try:
                        d = json.loads(line)
                        labels = d.get("labels", "")
                        project = "standalone"
                        service = d.get("name")
                        for item in labels.split(","):
                            if item.startswith("com.docker.compose.project="):
                                project = item.split("=")[1]
                            elif item.startswith("com.docker.compose.service="):
                                service = item.split("=")[1]
                        
                        if project != "standalone":
                            if project not in stacks_map:
                                stacks_map[project] = {
                                    "name": project,
                                    "host_id": host_id,
                                    "host_name": host_name,
                                    "status": "running",
                                    "services": set(),
                                    "container_ids": []
                                }
                            stacks_map[project]["services"].add(service)
                            stacks_map[project]["container_ids"].append(d.get("id")[:12])
                    except Exception:
                        pass
        elif self._is_live and self.client:
            for c in self.client.containers.list(all=True):
                project = c.labels.get("com.docker.compose.project")
                if project:
                    if project not in stacks_map:
                        stacks_map[project] = {
                            "name": project,
                            "host_id": host_id,
                            "host_name": host_name,
                            "status": "running",
                            "services": set(),
                            "container_ids": []
                        }
                    service = c.labels.get("com.docker.compose.service") or c.name.lstrip("/")
                    stacks_map[project]["services"].add(service)
                    stacks_map[project]["container_ids"].append(c.short_id)

        result = []
        for s in stacks_map.values():
            s["services"] = sorted(list(s["services"]))
            s["service_count"] = len(s["services"])
            result.append(s)
        return result
