from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Dict, Any
from datetime import datetime

class ClusterCreateInput(BaseModel):
    name: str
    environment: str = "production"
    kubeconfig_yaml: Optional[str] = None
    api_server_url: Optional[str] = None

class ClusterUpdateInput(BaseModel):
    name: Optional[str] = None
    environment: Optional[str] = None
    kubeconfig_yaml: Optional[str] = None

class ClusterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    environment: str
    api_server_url: str
    status: str
    status_message: str
    k8s_version: str
    nodes_count: int
    namespaces_count: int
    pods_count: int
    deployments_count: int
    last_synced_at: datetime
    created_at: datetime

class K8sPodItem(BaseModel):
    name: str
    namespace: str
    status: str
    restarts: int
    node: str
    ip: Optional[str] = None
    cpu_usage: Optional[str] = None
    mem_usage: Optional[str] = None
    age: str
    containers: List[str] = []

class K8sDeploymentItem(BaseModel):
    name: str
    namespace: str
    replicas_desired: int
    replicas_available: int
    replicas_updated: int
    image: str
    age: str

class K8sNodeItem(BaseModel):
    name: str
    role: str
    status: str
    k8s_version: str
    cpu_cores: int
    cpu_usage_percent: float
    mem_total_gb: float
    mem_usage_percent: float
    pods_count: int
    pods_capacity: int
    internal_ip: str
    external_ip: Optional[str] = None

class K8sServiceItem(BaseModel):
    name: str
    namespace: str
    type: str
    cluster_ip: str
    external_ip: Optional[str] = None
    ports: str
    age: str

class K8sIngressItem(BaseModel):
    name: str
    namespace: str
    hosts: List[str]
    paths: List[str]
    tls: bool
    age: str

class K8sEventItem(BaseModel):
    type: str  # Normal, Warning
    reason: str
    object: str
    message: str
    age: str

class K8sScaleDeploymentRequest(BaseModel):
    replicas: int

class K8sClusterOverviewResponse(BaseModel):
    cluster: ClusterResponse
    namespaces: List[str]
    pods: List[K8sPodItem]
    deployments: List[K8sDeploymentItem]
    nodes: List[K8sNodeItem]
    services: List[K8sServiceItem]
    ingresses: List[K8sIngressItem]
    events: List[K8sEventItem]
