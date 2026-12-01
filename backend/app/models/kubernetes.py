from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, DateTime
from app.database import Base

class KubernetesCluster(Base):
    __tablename__ = "kubernetes_clusters"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    environment = Column(String(50), default="production")  # production, staging, development
    api_server_url = Column(String(255), default="https://kubernetes.default.svc")
    encrypted_kubeconfig = Column(Text, nullable=True)
    status = Column(String(50), default="connected")  # connected, disconnected, error
    status_message = Column(String(255), default="Ready")
    k8s_version = Column(String(50), default="v1.30.2")
    nodes_count = Column(Integer, default=3)
    namespaces_count = Column(Integer, default=6)
    pods_count = Column(Integer, default=18)
    deployments_count = Column(Integer, default=8)
    last_synced_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
