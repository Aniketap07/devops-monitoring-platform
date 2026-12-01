from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import datetime

class DockerHostBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    host_url: str = Field("local", description="Socket path or tcp url (e.g. 'local', 'unix:///var/run/docker.sock')")
    server_id: Optional[int] = None
    is_local: bool = True

class DockerHostCreate(DockerHostBase):
    pass

class QuickDockerHostCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    ip_address: str = Field(..., min_length=1, max_length=45)
    ssh_port: int = Field(22, ge=1, le=65535)
    username: str = Field("ubuntu", min_length=1, max_length=50)
    auth_type: str = Field("key", description="'key' or 'password'")
    credential: Optional[str] = Field(None, description="Password or private key content")

class DockerHostResponse(DockerHostBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    created_at: datetime

class ContainerPort(BaseModel):
    private_port: int
    public_port: Optional[int] = None
    protocol: str = "tcp"

class ContainerInfo(BaseModel):
    id: str
    name: str
    image: str
    status: str
    state: str
    created: Optional[str] = None
    ports: List[str] = []
    host_id: int
    host_name: str

class ContainerActionRequest(BaseModel):
    host_id: Optional[int] = None

class ContainerLogsResponse(BaseModel):
    container_id: str
    container_name: str
    logs: str
    timestamp: datetime
