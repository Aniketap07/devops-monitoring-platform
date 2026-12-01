import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.services.crypto import encrypt_secret, decrypt_secret

client = TestClient(app)

def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"
    assert "version" in data

def test_crypto_fernet():
    secret = "SuperSecretSSHKeyContent123!@#"
    encrypted = encrypt_secret(secret)
    assert encrypted != secret
    decrypted = decrypt_secret(encrypted)
    assert decrypted == secret

def test_list_servers():
    res = client.get("/api/servers")
    assert res.status_code == 200
    data = res.json()
    assert isinstance(data, list)
    assert len(data) >= 1
    # Verify NO password or private key fields are exposed
    for server in data:
        assert "credential" not in server
        assert "password" not in server
        assert "encrypted_credential" not in server
        assert "has_credential" in server

def test_create_and_delete_server():
    new_server = {
        "name": "test-runner-01",
        "ip_address": "192.168.100.50",
        "ssh_port": 22,
        "username": "tester",
        "auth_type": "password",
        "credential": "testSecretPassword123"
    }
    create_res = client.post("/api/servers", json=new_server)
    assert create_res.status_code == 201
    server_data = create_res.json()
    assert server_data["name"] == "test-runner-01"
    assert server_data["has_credential"] is True
    assert "credential" not in server_data
    server_id = server_data["id"]

    # Test update
    update_res = client.put(f"/api/servers/{server_id}", json={"name": "test-runner-renamed"})
    assert update_res.status_code == 200
    assert update_res.json()["name"] == "test-runner-renamed"

    # Test test-connection
    test_conn_res = client.post(f"/api/servers/{server_id}/test-connection")
    assert test_conn_res.status_code == 200
    assert "success" in test_conn_res.json()

    # Test metrics
    metrics_res = client.get(f"/api/servers/{server_id}/metrics")
    assert metrics_res.status_code == 200
    assert "cpu_percent" in metrics_res.json()
    assert "ram_percent" in metrics_res.json()

    # Test delete
    delete_res = client.delete(f"/api/servers/{server_id}")
    assert delete_res.status_code == 200
    assert delete_res.json()["success"] is True

def test_docker_containers():
    # 1. List hosts
    hosts_res = client.get("/api/docker/hosts")
    assert hosts_res.status_code == 200
    hosts = hosts_res.json()
    assert len(hosts) >= 1
    host_id = hosts[0]["id"]

    # 2. List containers for host
    containers_res = client.get(f"/api/docker/hosts/{host_id}/containers")
    assert containers_res.status_code == 200
    containers = containers_res.json()
    assert isinstance(containers, list)
    if len(containers) > 0:
        c_id = containers[0]["id"]

        # 3. Stop container
        stop_res = client.post(f"/api/docker/containers/{c_id}/stop")
        assert stop_res.status_code == 200

        # 4. Start container
        start_res = client.post(f"/api/docker/containers/{c_id}/start")
        assert start_res.status_code == 200

        # 5. Restart container
        restart_res = client.post(f"/api/docker/containers/{c_id}/restart")
        assert restart_res.status_code == 200

        # 6. Get logs
        logs_res = client.get(f"/api/docker/containers/{c_id}/logs")
        assert logs_res.status_code == 200
        assert "logs" in logs_res.json()

def test_audit_logs():
    res = client.get("/api/audit-logs")
    assert res.status_code == 200
    logs = res.json()
    assert isinstance(logs, list)
    assert len(logs) >= 1
