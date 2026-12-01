from pydantic import BaseModel, ConfigDict
from typing import List, Dict, Optional, Any

class EnvVarDefinition(BaseModel):
    name: str
    label: str
    default_value: str
    is_secret: bool = False
    description: Optional[str] = None

class AppTemplate(BaseModel):
    id: str
    name: str
    category: str  # database, observability, ingress, messaging, storage, tools
    description: str
    icon: str
    version: str
    default_port: int
    env_vars: List[EnvVarDefinition]
    docker_compose_yaml: str

class AppDeployRequest(BaseModel):
    server_id: int
    template_id: str
    app_name: str
    port: int
    env_values: Dict[str, str] = {}

class AppDeployResponse(BaseModel):
    success: bool
    app_name: str
    port: int
    output: str
    duration_ms: int
