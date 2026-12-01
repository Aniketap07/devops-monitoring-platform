import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_ssl_checker_endpoint():
    res = client.post("/api/ssl/check", json={"domain": "google.com", "port": 443})
    assert res.status_code == 200
    data = res.json()
    assert data["domain"] == "google.com"
    assert data["status"] in ("valid", "expiring_soon", "expired")
    assert data["days_remaining"] > 0
    assert data["issuer"] is not None

def test_deploy_pipelines_crud():
    # 1. List pipelines
    res = client.get("/api/deploy/pipelines")
    assert res.status_code == 200
    assert isinstance(res.json(), list)

    # 2. Get server id
    servers = client.get("/api/servers").json()
    server_id = servers[0]["id"] if len(servers) > 0 else 1

    # 3. Create pipeline
    payload = {
        "server_id": server_id,
        "name": "Auto Deploy Test",
        "repo_url": "https://github.com/example/repo.git",
        "branch": "main",
        "target_dir": "/tmp/test-app",
        "deploy_script": "echo 'Deploying application...'"
    }
    create_res = client.post("/api/deploy/pipelines", json=payload)
    assert create_res.status_code in (200, 201)
    pipeline_data = create_res.json()
    assert pipeline_data["name"] == "Auto Deploy Test"
    assert pipeline_data["webhook_token"] is not None
    p_id = pipeline_data["id"]

    # 4. Webhook trigger endpoint
    token = pipeline_data["webhook_token"]
    wh_res = client.post(f"/api/deploy/webhook/{token}", json={"ref": "refs/heads/main"})
    assert wh_res.status_code == 200
    wh_data = wh_res.json()
    assert "status" in wh_data

    # 5. Delete pipeline
    del_res = client.delete(f"/api/deploy/pipelines/{p_id}")
    assert del_res.status_code == 200
