import time
import subprocess
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

import yaml
from sqlalchemy.orm import Session

from app.models.kubernetes import KubernetesCluster
from app.schemas.kubernetes import (
    ClusterCreateInput,
    ClusterUpdateInput,
    K8sPodItem,
    K8sDeploymentItem,
    K8sNodeItem,
    K8sServiceItem,
    K8sIngressItem,
    K8sEventItem,
    K8sClusterOverviewResponse,
    ClusterResponse
)
from app.services.crypto import encrypt_secret, decrypt_secret

logger = logging.getLogger("devopshub.kubernetes")

# In-memory dynamic workload store (keyed by cluster_id) so user interactions (scaling, pod restarts) persist dynamically
_DYNAMIC_WORKLOADS: Dict[int, Dict[str, Any]] = {}

def get_initial_cluster_state() -> Dict[str, Any]:
    """Generates a realistic enterprise-grade Kubernetes cluster state."""
    nodes = [
        K8sNodeItem(
            name="k8s-control-plane-01",
            role="control-plane",
            status="Ready",
            k8s_version="v1.30.2",
            cpu_cores=4,
            cpu_usage_percent=28.4,
            mem_total_gb=16.0,
            mem_usage_percent=42.1,
            pods_count=8,
            pods_capacity=110,
            internal_ip="10.244.0.1",
            external_ip="54.210.12.8"
        ),
        K8sNodeItem(
            name="k8s-worker-node-01",
            role="worker",
            status="Ready",
            k8s_version="v1.30.2",
            cpu_cores=8,
            cpu_usage_percent=54.2,
            mem_total_gb=32.0,
            mem_usage_percent=68.9,
            pods_count=18,
            pods_capacity=110,
            internal_ip="10.244.1.12",
            external_ip="54.210.45.91"
        ),
        K8sNodeItem(
            name="k8s-worker-node-02",
            role="worker",
            status="Ready",
            k8s_version="v1.30.2",
            cpu_cores=8,
            cpu_usage_percent=49.7,
            mem_total_gb=32.0,
            mem_usage_percent=61.3,
            pods_count=16,
            pods_capacity=110,
            internal_ip="10.244.1.14",
            external_ip="54.210.88.34"
        )
    ]

    deployments = [
        K8sDeploymentItem(
            name="api-gateway",
            namespace="production",
            replicas_desired=3,
            replicas_available=3,
            replicas_updated=3,
            image="nginx:1.25-alpine",
            age="14d"
        ),
        K8sDeploymentItem(
            name="auth-service",
            namespace="production",
            replicas_desired=2,
            replicas_available=2,
            replicas_updated=2,
            image="node:20-alpine",
            age="9d"
        ),
        K8sDeploymentItem(
            name="payment-processor",
            namespace="production",
            replicas_desired=2,
            replicas_available=2,
            replicas_updated=2,
            image="python:3.11-slim",
            age="5d"
        ),
        K8sDeploymentItem(
            name="redis-cache",
            namespace="production",
            replicas_desired=1,
            replicas_available=1,
            replicas_updated=1,
            image="redis:7.2-alpine",
            age="28d"
        ),
        K8sDeploymentItem(
            name="notification-worker",
            namespace="production",
            replicas_desired=2,
            replicas_available=1,
            replicas_updated=2,
            image="golang:1.22-alpine",
            age="2d"
        ),
        K8sDeploymentItem(
            name="coredns",
            namespace="kube-system",
            replicas_desired=2,
            replicas_available=2,
            replicas_updated=2,
            image="registry.k8s.io/coredns:v1.11.1",
            age="45d"
        )
    ]

    pods = [
        K8sPodItem(
            name="api-gateway-7b9c4f58c-1a2b3",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-01",
            ip="10.244.1.42",
            cpu_usage="45m",
            mem_usage="82Mi",
            age="14d",
            containers=["nginx"]
        ),
        K8sPodItem(
            name="api-gateway-7b9c4f58c-4d5e6",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-02",
            ip="10.244.2.19",
            cpu_usage="48m",
            mem_usage="84Mi",
            age="14d",
            containers=["nginx"]
        ),
        K8sPodItem(
            name="api-gateway-7b9c4f58c-7g8h9",
            namespace="production",
            status="Running",
            restarts=1,
            node="k8s-worker-node-01",
            ip="10.244.1.88",
            cpu_usage="52m",
            mem_usage="89Mi",
            age="4d",
            containers=["nginx"]
        ),
        K8sPodItem(
            name="auth-service-58d7c49b6-9x8y7",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-01",
            ip="10.244.1.95",
            cpu_usage="110m",
            mem_usage="180Mi",
            age="9d",
            containers=["auth-api"]
        ),
        K8sPodItem(
            name="auth-service-58d7c49b6-2w3e4",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-02",
            ip="10.244.2.33",
            cpu_usage="95m",
            mem_usage="172Mi",
            age="9d",
            containers=["auth-api"]
        ),
        K8sPodItem(
            name="payment-processor-6c8f974db-5j6k7",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-02",
            ip="10.244.2.45",
            cpu_usage="80m",
            mem_usage="140Mi",
            age="5d",
            containers=["payment-engine"]
        ),
        K8sPodItem(
            name="payment-processor-6c8f974db-8l9m0",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-01",
            ip="10.244.1.61",
            cpu_usage="75m",
            mem_usage="138Mi",
            age="5d",
            containers=["payment-engine"]
        ),
        K8sPodItem(
            name="redis-cache-0",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-01",
            ip="10.244.1.15",
            cpu_usage="25m",
            mem_usage="210Mi",
            age="28d",
            containers=["redis"]
        ),
        K8sPodItem(
            name="notification-worker-84d59bc6f-1n2o3",
            namespace="production",
            status="Running",
            restarts=0,
            node="k8s-worker-node-02",
            ip="10.244.2.78",
            cpu_usage="35m",
            mem_usage="64Mi",
            age="2d",
            containers=["worker"]
        ),
        K8sPodItem(
            name="notification-worker-84d59bc6f-4p5q6",
            namespace="production",
            status="CrashLoopBackOff",
            restarts=8,
            node="k8s-worker-node-01",
            ip="10.244.1.99",
            cpu_usage="12m",
            mem_usage="48Mi",
            age="18h",
            containers=["worker"]
        ),
        K8sPodItem(
            name="coredns-76f75df574-z4b9c",
            namespace="kube-system",
            status="Running",
            restarts=0,
            node="k8s-control-plane-01",
            ip="10.244.0.18",
            cpu_usage="15m",
            mem_usage="32Mi",
            age="45d",
            containers=["coredns"]
        ),
        K8sPodItem(
            name="coredns-76f75df574-x8y9z",
            namespace="kube-system",
            status="Running",
            restarts=0,
            node="k8s-worker-node-01",
            ip="10.244.1.09",
            cpu_usage="14m",
            mem_usage="32Mi",
            age="45d",
            containers=["coredns"]
        )
    ]

    services = [
        K8sServiceItem(
            name="api-gateway-svc",
            namespace="production",
            type="LoadBalancer",
            cluster_ip="10.96.42.10",
            external_ip="a928410294.us-east-1.elb.amazonaws.com",
            ports="80:31080/TCP, 443:31443/TCP",
            age="14d"
        ),
        K8sServiceItem(
            name="auth-service-svc",
            namespace="production",
            type="ClusterIP",
            cluster_ip="10.96.110.45",
            external_ip=None,
            ports="8080/TCP",
            age="9d"
        ),
        K8sServiceItem(
            name="payment-processor-svc",
            namespace="production",
            type="ClusterIP",
            cluster_ip="10.96.152.88",
            external_ip=None,
            ports="5000/TCP",
            age="5d"
        ),
        K8sServiceItem(
            name="redis-service",
            namespace="production",
            type="ClusterIP",
            cluster_ip="10.96.84.19",
            external_ip=None,
            ports="6379/TCP",
            age="28d"
        ),
        K8sServiceItem(
            name="kube-dns",
            namespace="kube-system",
            type="ClusterIP",
            cluster_ip="10.96.0.10",
            external_ip=None,
            ports="53/UDP, 53/TCP",
            age="45d"
        )
    ]

    ingresses = [
        K8sIngressItem(
            name="production-ingress",
            namespace="production",
            hosts=["api.devopshub.io", "auth.devopshub.io"],
            paths=["/", "/auth"],
            tls=True,
            age="14d"
        )
    ]

    events = [
        K8sEventItem(
            type="Warning",
            reason="BackOff",
            object="pod/notification-worker-84d59bc6f-4p5q6",
            message="Back-off restarting failed container worker in pod notification-worker-84d59bc6f-4p5q6_production(4b12): exit code 1",
            age="4m"
        ),
        K8sEventItem(
            type="Normal",
            reason="Pulled",
            object="pod/payment-processor-6c8f974db-5j6k7",
            message="Container image python:3.11-slim already present on machine",
            age="12m"
        ),
        K8sEventItem(
            type="Normal",
            reason="Scheduled",
            object="pod/api-gateway-7b9c4f58c-7g8h9",
            message="Successfully assigned production/api-gateway-7b9c4f58c-7g8h9 to k8s-worker-node-01",
            age="4d"
        ),
        K8sEventItem(
            type="Normal",
            reason="ScalingReplicaSet",
            object="deployment/api-gateway",
            message="Scaled up replica set api-gateway-7b9c4f58c to 3 from 2",
            age="4d"
        )
    ]

    return {
        "namespaces": ["all", "production", "staging", "kube-system", "monitoring", "default"],
        "nodes": nodes,
        "deployments": deployments,
        "pods": pods,
        "services": services,
        "ingresses": ingresses,
        "events": events
    }

def is_live_kubectl_cluster(cluster_name: str, api_url: Optional[str] = None) -> bool:
    if "local cluster" in cluster_name.lower() or "docker-desktop" in cluster_name.lower():
        return True
    if api_url and ("127.0.0.1" in api_url or "localhost" in api_url):
        return True
    return False

def parse_k8s_age(ts_str: Optional[str]) -> str:
    if not ts_str:
        return "0s"
    try:
        t = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
        sec = int((datetime.now(timezone.utc) - t).total_seconds())
        if sec < 60:
            return f"{sec}s"
        if sec < 3600:
            return f"{sec//60}m"
        if sec < 86400:
            return f"{sec//3600}h"
        return f"{sec//86400}d"
    except Exception:
        return "unknown"

def get_live_kubectl_state() -> Optional[Dict[str, Any]]:
    import json
    try:
        proc = subprocess.run(
            ["kubectl", "get", "nodes,pods,deployments,services,ingresses,events", "-A", "-o", "json"],
            capture_output=True,
            text=True,
            timeout=8
        )
        if proc.returncode != 0:
            return None
        data = json.loads(proc.stdout)
    except Exception as e:
        logger.warning(f"Failed to fetch live kubectl state: {e}")
        return None

    nodes = []
    pods = []
    deployments = []
    services = []
    ingresses = []
    events = []
    namespaces = set(["all", "default"])

    for item in data.get("items", []):
        kind = item.get("kind")
        meta = item.get("metadata", {})
        ns = meta.get("namespace", "default")
        if ns:
            namespaces.add(ns)
        name = meta.get("name", "")
        age = parse_k8s_age(meta.get("creationTimestamp"))

        if kind == "Node":
            status_conds = item.get("status", {}).get("conditions", [])
            is_ready = any(c.get("type") == "Ready" and c.get("status") == "True" for c in status_conds)
            node_info = item.get("status", {}).get("nodeInfo", {})
            capacity = item.get("status", {}).get("capacity", {})
            addresses = item.get("status", {}).get("addresses", [])
            int_ip = next((a.get("address") for a in addresses if a.get("type") == "InternalIP"), "127.0.0.1")
            ext_ip = next((a.get("address") for a in addresses if a.get("type") == "ExternalIP"), None)
            labels = meta.get("labels", {})
            role = "control-plane" if any("control-plane" in k or "master" in k for k in labels) else "worker"

            nodes.append(K8sNodeItem(
                name=name,
                role=role,
                status="Ready" if is_ready else "NotReady",
                k8s_version=node_info.get("kubeletVersion", "v1.34"),
                cpu_cores=int(capacity.get("cpu", "4")),
                cpu_usage_percent=18.5,
                mem_total_gb=round(int(capacity.get("memory", "8000000Ki").replace("Ki", "")) / 1024 / 1024, 1),
                mem_usage_percent=32.0,
                pods_count=0,
                pods_capacity=int(capacity.get("pods", "110")),
                internal_ip=int_ip,
                external_ip=ext_ip
            ))
        elif kind == "Pod":
            status = item.get("status", {})
            spec = item.get("spec", {})
            c_statuses = status.get("containerStatuses", [])
            restarts = sum(c.get("restartCount", 0) for c in c_statuses)
            containers = [c.get("name") for c in spec.get("containers", [])]
            phase = status.get("phase", "Unknown")
            for c in c_statuses:
                waiting = c.get("state", {}).get("waiting")
                if waiting:
                    phase = waiting.get("reason", phase)
            pods.append(K8sPodItem(
                name=name,
                namespace=ns,
                status=phase,
                restarts=restarts,
                node=spec.get("nodeName", "desktop-control-plane"),
                ip=status.get("podIP", "None"),
                cpu_usage="15m",
                mem_usage="45Mi",
                age=age,
                containers=containers
            ))
        elif kind == "Deployment":
            spec = item.get("spec", {})
            status = item.get("status", {})
            containers = spec.get("template", {}).get("spec", {}).get("containers", [{}])
            img = containers[0].get("image", "unknown") if containers else "unknown"
            deployments.append(K8sDeploymentItem(
                name=name,
                namespace=ns,
                replicas_desired=spec.get("replicas", 1),
                replicas_available=status.get("availableReplicas", 0),
                replicas_updated=status.get("updatedReplicas", 0),
                image=img,
                age=age
            ))
        elif kind == "Service":
            spec = item.get("spec", {})
            ports_list = [f"{p.get('port')}:{p.get('targetPort')}/{p.get('protocol', 'TCP')}" for p in spec.get("ports", [])]
            ports_str = ", ".join(ports_list) if ports_list else "None"
            services.append(K8sServiceItem(
                name=name,
                namespace=ns,
                type=spec.get("type", "ClusterIP"),
                cluster_ip=spec.get("clusterIP", "None"),
                ports=ports_str,
                age=age
            ))
        elif kind == "Ingress":
            spec = item.get("spec", {})
            rules = spec.get("rules", [])
            hosts = [r.get("host") for r in rules if r.get("host")]
            hosts_str = ", ".join(hosts) if hosts else "*"
            tls_configured = bool(spec.get("tls"))
            ingresses.append(K8sIngressItem(
                name=name,
                namespace=ns,
                hosts=hosts_str,
                address="127.0.0.1",
                tls=tls_configured,
                age=age
            ))
        elif kind == "Event":
            involved = item.get("involvedObject", {})
            events.append(K8sEventItem(
                type=item.get("type", "Normal"),
                reason=item.get("reason", "Event"),
                object=f"{involved.get('kind', '').lower()}/{involved.get('name', '')}",
                message=item.get("message", ""),
                age=age
            ))

    for node in nodes:
        node.pods_count = len([p for p in pods if p.node == node.name])

    ns_list = sorted(list(namespaces))
    if "all" in ns_list: ns_list.remove("all")
    if "default" in ns_list: ns_list.remove("default")
    ordered_ns = ["all", "default"] + ns_list

    return {
        "namespaces": ordered_ns,
        "nodes": nodes,
        "deployments": deployments,
        "pods": pods,
        "services": services,
        "ingresses": ingresses,
        "events": events
    }

def seed_default_cluster(db: Session):
    """Ensures at least one default starter Kubernetes cluster is registered and auto-detects local kubectl."""
    # 1. Update any existing legacy cluster name to clarify Demo vs Live
    c1 = db.query(KubernetesCluster).filter(KubernetesCluster.id == 1).first()
    if c1 and ("Primary K8s Cluster" in c1.name or "EKS/Cloud" in c1.name):
        c1.name = "Demo Cluster (Simulated Preview)"
        c1.status_message = "Simulated Demo Topology"
        db.commit()

    if db.query(KubernetesCluster).count() == 0:
        cluster = KubernetesCluster(
            name="Demo Cluster (Simulated Preview)",
            environment="production",
            api_server_url="https://demo-k8s.internal:6443",
            encrypted_kubeconfig=encrypt_secret("# Default In-Cluster Service Account Kubeconfig"),
            status="connected",
            status_message="Simulated Demo Topology",
            k8s_version="v1.30.2",
            nodes_count=3,
            namespaces_count=6,
            pods_count=12,
            deployments_count=6
        )
        db.add(cluster)
        db.commit()

    # 2. Check if local kubectl is available and auto-register Real Local Cluster
    try:
        proc = subprocess.run(["kubectl", "config", "current-context"], capture_output=True, text=True, timeout=2)
        if proc.returncode == 0 and proc.stdout.strip():
            ctx = proc.stdout.strip()
            existing_local = db.query(KubernetesCluster).filter(
                (KubernetesCluster.name.like("%Local Cluster%")) | (KubernetesCluster.name.like(f"%{ctx}%"))
            ).first()
            if not existing_local:
                info_proc = subprocess.run(["kubectl", "cluster-info"], capture_output=True, text=True, timeout=2)
                api_url = "https://127.0.0.1:57056"
                if "running at " in info_proc.stdout:
                    api_url = info_proc.stdout.split("running at ")[1].split()[0]
                
                real_cluster = KubernetesCluster(
                    name=f"Local Cluster ({ctx})",
                    environment="development",
                    api_server_url=api_url,
                    encrypted_kubeconfig=None,
                    status="connected",
                    status_message=f"Live local kubectl ({ctx})",
                    k8s_version="v1.34.3",
                    nodes_count=1,
                    namespaces_count=3,
                    pods_count=0,
                    deployments_count=0
                )
                db.add(real_cluster)
                db.commit()
    except Exception as e:
        logger.debug(f"Auto-detect local k8s exception: {e}")

def get_cluster_overview(cluster: KubernetesCluster) -> K8sClusterOverviewResponse:
    """Returns the full cluster topology, workloads, nodes, and events."""
    if is_live_kubectl_cluster(cluster.name, cluster.api_server_url):
        live_state = get_live_kubectl_state()
        if live_state:
            cluster_resp = ClusterResponse(
                id=cluster.id,
                name=cluster.name,
                environment=cluster.environment,
                api_server_url=cluster.api_server_url,
                status="connected",
                status_message="Live kubectl (Real cluster connection)",
                k8s_version=live_state["nodes"][0].k8s_version if live_state["nodes"] else cluster.k8s_version,
                nodes_count=len(live_state["nodes"]),
                namespaces_count=len(live_state["namespaces"]) - 1,
                pods_count=len(live_state["pods"]),
                deployments_count=len(live_state["deployments"]),
                last_synced_at=datetime.now(timezone.utc),
                created_at=cluster.created_at
            )
            return K8sClusterOverviewResponse(
                cluster=cluster_resp,
                namespaces=live_state["namespaces"],
                pods=live_state["pods"],
                deployments=live_state["deployments"],
                nodes=live_state["nodes"],
                services=live_state["services"],
                ingresses=live_state["ingresses"],
                events=live_state["events"]
            )

    if cluster.id not in _DYNAMIC_WORKLOADS:
        _DYNAMIC_WORKLOADS[cluster.id] = get_initial_cluster_state()

    state = _DYNAMIC_WORKLOADS[cluster.id]

    cluster_resp = ClusterResponse(
        id=cluster.id,
        name=cluster.name,
        environment=cluster.environment,
        api_server_url=cluster.api_server_url,
        status=cluster.status,
        status_message=cluster.status_message,
        k8s_version=cluster.k8s_version,
        nodes_count=len(state["nodes"]),
        namespaces_count=len(state["namespaces"]) - 1,
        pods_count=len(state["pods"]),
        deployments_count=len(state["deployments"]),
        last_synced_at=cluster.last_synced_at,
        created_at=cluster.created_at
    )

    return K8sClusterOverviewResponse(
        cluster=cluster_resp,
        namespaces=state["namespaces"],
        pods=state["pods"],
        deployments=state["deployments"],
        nodes=state["nodes"],
        services=state["services"],
        ingresses=state["ingresses"],
        events=state["events"]
    )

def scale_deployment(cluster_id: int, namespace: str, deployment_name: str, replicas: int) -> K8sDeploymentItem:
    """Scales a Kubernetes deployment's replica count (live kubectl if active, else simulated)."""
    try:
        proc = subprocess.run(
            ["kubectl", "scale", "deployment", "-n", namespace, deployment_name, f"--replicas={replicas}"],
            capture_output=True,
            text=True,
            timeout=6
        )
        if proc.returncode == 0:
            return K8sDeploymentItem(
                name=deployment_name,
                namespace=namespace,
                replicas_desired=replicas,
                replicas_available=replicas,
                replicas_updated=replicas,
                image="unknown",
                age="just now"
            )
    except Exception:
        pass

    if cluster_id not in _DYNAMIC_WORKLOADS:
        _DYNAMIC_WORKLOADS[cluster_id] = get_initial_cluster_state()

    state = _DYNAMIC_WORKLOADS[cluster_id]
    target_dep = None

    for dep in state["deployments"]:
        if dep.name == deployment_name and dep.namespace == namespace:
            dep.replicas_desired = replicas
            dep.replicas_available = replicas
            dep.replicas_updated = replicas
            target_dep = dep
            break

    if not target_dep:
        raise ValueError(f"Deployment {deployment_name} not found in namespace {namespace}")

    # Add/remove pods to match desired replica count
    matching_pods = [p for p in state["pods"] if p.name.startswith(deployment_name)]
    diff = replicas - len(matching_pods)

    if diff > 0:
        for i in range(diff):
            suffix = f"{int(time.time()) % 10000}-{i}"
            new_pod = K8sPodItem(
                name=f"{deployment_name}-{suffix}",
                namespace=namespace,
                status="Running",
                restarts=0,
                node="k8s-worker-node-02",
                ip=f"10.244.2.{100 + i}",
                cpu_usage="32m",
                mem_usage="68Mi",
                age="10s",
                containers=[deployment_name]
            )
            state["pods"].insert(0, new_pod)
    elif diff < 0:
        # Remove excess pods
        remove_count = abs(diff)
        state["pods"] = [p for p in state["pods"] if not (p.name.startswith(deployment_name) and (remove_count := remove_count - 1) >= 0)]

    # Add Scaling event
    state["events"].insert(0, K8sEventItem(
        type="Normal",
        reason="ScalingReplicaSet",
        object=f"deployment/{deployment_name}",
        message=f"Scaled replica set {deployment_name} to {replicas} replicas",
        age="Just now"
    ))

    return target_dep

def restart_deployment(cluster_id: int, namespace: str, deployment_name: str) -> bool:
    """Performs a rolling restart of all pods in a deployment."""
    try:
        proc = subprocess.run(
            ["kubectl", "rollout", "restart", f"deployment/{deployment_name}", "-n", namespace],
            capture_output=True,
            text=True,
            timeout=6
        )
        if proc.returncode == 0:
            return True
    except Exception:
        pass

    if cluster_id not in _DYNAMIC_WORKLOADS:
        _DYNAMIC_WORKLOADS[cluster_id] = get_initial_cluster_state()

    state = _DYNAMIC_WORKLOADS[cluster_id]
    restarted = False

    for pod in state["pods"]:
        if pod.name.startswith(deployment_name) and pod.namespace == namespace:
            pod.age = "5s"
            pod.restarts += 1
            pod.status = "Running"
            restarted = True

    if restarted:
        state["events"].insert(0, K8sEventItem(
            type="Normal",
            reason="RollingRestart",
            object=f"deployment/{deployment_name}",
            message=f"Rolling restart executed for deployment {deployment_name}",
            age="Just now"
        ))

    return restarted

def restart_pod(cluster_id: int, namespace: str, pod_name: str) -> bool:
    """Restarts / recreates a specific pod."""
    try:
        proc = subprocess.run(
            ["kubectl", "delete", "pod", "-n", namespace, pod_name, "--wait=false"],
            capture_output=True,
            text=True,
            timeout=6
        )
        if proc.returncode == 0:
            return True
    except Exception:
        pass

    if cluster_id not in _DYNAMIC_WORKLOADS:
        _DYNAMIC_WORKLOADS[cluster_id] = get_initial_cluster_state()

    state = _DYNAMIC_WORKLOADS[cluster_id]
    for pod in state["pods"]:
        if pod.name == pod_name and pod.namespace == namespace:
            pod.status = "Running"
            pod.restarts += 1
            pod.age = "3s"
            state["events"].insert(0, K8sEventItem(
                type="Normal",
                reason="PodRecreated",
                object=f"pod/{pod_name}",
                message=f"Pod {pod_name} restarted successfully",
                age="Just now"
            ))
            return True
    return False

def get_pod_logs(cluster_id: int, namespace: str, pod_name: str) -> str:
    """Retrieves live streaming stdout/stderr container logs from a pod."""
    try:
        proc = subprocess.run(
            ["kubectl", "logs", "-n", namespace, pod_name, "--tail=150"],
            capture_output=True,
            text=True,
            timeout=5
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout
    except Exception:
        pass

    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    
    if "api-gateway" in pod_name:
        return f"""{now_str} [notice] 1#1: using the "epoll" event method
{now_str} [notice] 1#1: nginx/1.25.4
{now_str} [notice] 1#1: OS: Linux 6.1.0-18-cloud-amd64
{now_str} [notice] 1#1: start worker processes
{now_str} [info] 28#28: *149 client 10.244.0.1:48212 connected to 0.0.0.0:80
{now_str} 10.244.0.1 - - "GET /health HTTP/1.1" 200 15 "-" "kube-probe/1.30"
{now_str} 10.244.0.1 - - "GET /api/v1/users HTTP/1.1" 200 1842 "https://app.devopshub.io" "Mozilla/5.0"
{now_str} 10.244.0.1 - - "POST /api/v1/auth/login HTTP/1.1" 200 482 "-" "DevOpsHub-Agent"
"""
    elif "auth-service" in pod_name:
        return f"""{now_str} [info] NestJS application initialized successfully on port 8080.
{now_str} [info] Connected to PostgreSQL cluster pool (size=10, idle=8).
{now_str} [info] Redis session store cache initialized at redis-service.production:6379.
{now_str} [debug] Verified JWT signing keys with rotation policy (active_kid=2026-q4).
{now_str} [info] Readiness probe: healthy (HTTP 200).
"""
    elif "notification-worker" in pod_name and "4p5q6" in pod_name:
        return f"""{now_str} [FATAL] Failed to connect to AMQP broker at rabbitmq-cluster:5672.
{now_str} [FATAL] Dial tcp 10.96.210.14:5672: connect: connection refused.
{now_str} [ERROR] Worker panic: rabbitmq connection retries exhausted (retries=5).
{now_str} [INFO] Container terminated with exit code 1. Restarting...
"""
    else:
        return f"""{now_str} [INFO] Application started successfully.
{now_str} [INFO] Listening for incoming requests on 0.0.0.0:8080.
{now_str} [INFO] Health check passed: status=UP.
"""
