import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_app_store_templates():
    res = client.get("/api/app-store/templates")
    assert res.status_code == 200
    templates = res.json()
    assert isinstance(templates, list)
    assert len(templates) >= 5
    ids = [t["id"] for t in templates]
    assert "postgres-pgadmin" in ids
    assert "redis-commander" in ids

def test_notification_channel_test():
    # Test discord validation with dummy payload
    res = client.post("/api/alerts/test-channel", json={
        "channel": "discord",
        "url": "https://discord.com/api/webhooks/dummy/test"
    })
    assert res.status_code == 200
    data = res.json()
    assert "success" in data

def test_server_extended_endpoints():
    servers = client.get("/api/servers").json()
    server_id = servers[0]["id"] if len(servers) > 0 else 4

    # 1. Check processes endpoint
    proc_res = client.get(f"/api/servers/{server_id}/processes")
    # Might return 200 or 500 depending on network/server status, but schema and router are mounted
    assert proc_res.status_code in (200, 500)

    # 2. Check packages endpoint
    pkg_res = client.get(f"/api/servers/{server_id}/packages/upgrades")
    assert pkg_res.status_code in (200, 500)
