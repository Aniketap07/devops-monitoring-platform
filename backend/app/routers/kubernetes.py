import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.kubernetes import KubernetesCluster
from app.schemas.kubernetes import (
    ClusterCreateInput,
    ClusterUpdateInput,
    ClusterResponse,
    K8sClusterOverviewResponse,
    K8sScaleDeploymentRequest,
    K8sDeploymentItem
)
from app.services.kubernetes_service import (
    seed_default_cluster,
    get_cluster_overview,
    scale_deployment,
    restart_deployment,
    restart_pod,
    get_pod_logs
)
from app.services.crypto import encrypt_secret
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.k8s_router")
router = APIRouter(
    prefix="/kubernetes",
    tags=["Kubernetes Cluster Navigator"],
    dependencies=[Depends(require_permission("k8s", "read_only"))]
)

@router.get("/clusters", response_model=List[ClusterResponse])
def get_clusters(db: Session = Depends(get_db)):
    """Lists all registered Kubernetes clusters. Auto-seeds default cluster if empty."""
    seed_default_cluster(db)
    return db.query(KubernetesCluster).order_by(KubernetesCluster.id.asc()).all()

@router.post("/clusters", response_model=ClusterResponse)
def create_cluster(payload: ClusterCreateInput, db: Session = Depends(get_db)):
    """Registers a new Kubernetes cluster with kubeconfig."""
    enc_kube = encrypt_secret(payload.kubeconfig_yaml) if payload.kubeconfig_yaml else None
    cluster = KubernetesCluster(
        name=payload.name,
        environment=payload.environment,
        api_server_url=payload.api_server_url or "https://kubernetes.default.svc:443",
        encrypted_kubeconfig=enc_kube,
        status="connected",
        status_message="Connected via Kubeconfig"
    )
    db.add(cluster)
    db.commit()
    db.refresh(cluster)
    return cluster

@router.get("/{cluster_id}/overview", response_model=K8sClusterOverviewResponse)
def get_overview(cluster_id: int, db: Session = Depends(get_db)):
    """Retrieves full cluster workload topology: Pods, Deployments, Nodes, Services, Ingresses, and Events."""
    seed_default_cluster(db)
    cluster = db.query(KubernetesCluster).filter(KubernetesCluster.id == cluster_id).first()
    if not cluster:
        raise HTTPException(status_code=404, detail="Cluster not found")

    return get_cluster_overview(cluster)

@router.post("/{cluster_id}/deployments/{namespace}/{name}/scale", response_model=K8sDeploymentItem)
def scale_k8s_deployment(cluster_id: int, namespace: str, name: str, payload: K8sScaleDeploymentRequest):
    """Scales a deployment's replica count up or down with zero downtime."""
    try:
        return scale_deployment(cluster_id, namespace, name, payload.replicas)
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        logger.error(f"Error scaling deployment {name}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/{cluster_id}/deployments/{namespace}/{name}/restart")
def restart_k8s_deployment(cluster_id: int, namespace: str, name: str):
    """Executes a zero-downtime rolling restart for a deployment."""
    success = restart_deployment(cluster_id, namespace, name)
    return {"success": success, "message": f"Deployment {name} rolling restart triggered."}

@router.post("/{cluster_id}/pods/{namespace}/{name}/restart")
def restart_k8s_pod(cluster_id: int, namespace: str, name: str):
    """Recreates / restarts a specific pod."""
    success = restart_pod(cluster_id, namespace, name)
    return {"success": success, "message": f"Pod {name} restarted successfully."}

@router.get("/{cluster_id}/pods/{namespace}/{name}/logs")
def get_k8s_pod_logs(cluster_id: int, namespace: str, name: str):
    """Streams live container logs from a Kubernetes pod."""
    logs = get_pod_logs(cluster_id, namespace, name)
    return {"pod": name, "namespace": namespace, "logs": logs}

@router.delete("/clusters/{cluster_id}")
def delete_cluster(cluster_id: int, db: Session = Depends(get_db)):
    """Removes a registered Kubernetes cluster."""
    cluster = db.query(KubernetesCluster).filter(KubernetesCluster.id == cluster_id).first()
    if not cluster:
        raise HTTPException(status_code=404, detail="Cluster not found")
    db.delete(cluster)
    db.commit()
    return {"success": True, "message": f"Cluster {cluster.name} removed."}
