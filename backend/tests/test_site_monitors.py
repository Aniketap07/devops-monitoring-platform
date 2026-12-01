import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_site_monitoring_stats():
    res = client.get("/api/sites/stats")
    assert res.status_code == 200
    data = res.json()
    assert "total_sites" in data
    assert "up_sites" in data
    assert "overall_uptime_percentage" in data

def test_site_monitoring_lifecycle():
    # 1. Probe test endpoint
    probe_res = client.post("/api/sites/probe-test", json={
        "url": "https://httpbin.org/status/200",
        "request_method": "GET",
        "timeout_seconds": 5
    })
    assert probe_res.status_code == 200
    probe_data = probe_res.json()
    assert "is_up" in probe_data
    assert "response_time_ms" in probe_data

    # 2. Create site monitor
    site_payload = {
        "name": "HTTPBin Status Test",
        "url": "https://httpbin.org/status/200",
        "request_method": "GET",
        "check_interval": 30,
        "timeout_seconds": 5,
        "expected_status_code": 200
    }
    create_res = client.post("/api/sites", json=site_payload)
    assert create_res.status_code == 201
    site = create_res.json()
    assert site["name"] == "HTTPBin Status Test"
    assert site["url"] == "https://httpbin.org/status/200"
    site_id = site["id"]

    # 3. List sites
    list_res = client.get("/api/sites")
    assert list_res.status_code == 200
    sites = list_res.json()
    assert any(s["id"] == site_id for s in sites)

    # 4. Trigger manual check
    check_res = client.post(f"/api/sites/{site_id}/check")
    assert check_res.status_code == 200
    checked_site = check_res.json()
    assert checked_site["total_checks"] >= 1

    # 5. Toggle pause / resume
    toggle_res = client.post(f"/api/sites/{site_id}/toggle")
    assert toggle_res.status_code == 200
    assert toggle_res.json()["is_active"] is False

    # 6. Delete site monitor
    del_res = client.delete(f"/api/sites/{site_id}")
    assert del_res.status_code == 200
