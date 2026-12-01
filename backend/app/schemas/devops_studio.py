from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Dict, Any

class AnalyzeRepoRequest(BaseModel):
    repo_url: str
    branch: Optional[str] = "main"

class AnalyzeRepoResponse(BaseModel):
    repo_name: str
    framework: str  # "nodejs", "python", "go", "java", "php", "rust", "static"
    framework_name: str
    version: str
    detected_port: int
    detected_databases: List[str] = []
    build_command: str
    start_command: str
    detected_files: List[str] = []
    confidence_reason: str

class GenerateConfigRequest(BaseModel):
    repo_url: Optional[str] = None
    app_name: str = "my-service"
    framework: str = "nodejs"  # nodejs, python, go, java, php, rust, static
    version: Optional[str] = None
    port: int = 3000
    domain: Optional[str] = "app.example.com"
    enable_ssl: bool = True
    enable_websocket: bool = True
    databases: List[str] = []  # postgres, mysql, redis, mongodb, rabbitmq
    registry_image: Optional[str] = "username/my-service:latest"
    target_branch: str = "main"
    env_vars: Dict[str, str] = {}

class GenerateConfigResponse(BaseModel):
    app_name: str
    framework: str
    dockerfile: str
    docker_compose: str
    nginx_conf: str
    jenkinsfile: str
    dockerignore: str
    env_example: str
    readme: str

class DeployToServerRequest(BaseModel):
    server_id: int
    destination_path: str = "/opt/my-app"
    run_compose_up: bool = True
    config_bundle: GenerateConfigResponse

class DeployToServerResponse(BaseModel):
    success: bool
    message: str
    deployed_files: List[str] = []
    command_output: Optional[str] = None
    duration_ms: int = 0
