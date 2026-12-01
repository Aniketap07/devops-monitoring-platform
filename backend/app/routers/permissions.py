from fastapi import APIRouter, Depends
from typing import List, Dict, Any

from app.models.user import ALL_MODULES, PERMISSION_LEVELS
from app.dependencies.auth import get_current_user

router = APIRouter(prefix="/permissions", tags=["Permissions"])

MODULE_METADATA = [
    {
        "id": "overview",
        "name": "Overview Dashboard",
        "category": "Observability",
        "description": "High-level health metrics, alert widgets, and summary counters across all systems."
    },
    {
        "id": "servers",
        "name": "Linux Server Monitoring",
        "category": "Infrastructure",
        "description": "Real-time CPU, RAM, disk, network metrics, and detailed host inspection."
    },
    {
        "id": "terminal",
        "name": "SSH Terminal",
        "category": "Infrastructure",
        "description": "Interactive web SSH terminal shell for remote host administration."
    },
    {
        "id": "processes",
        "name": "Process Explorer",
        "category": "Infrastructure",
        "description": "View active server processes, sort by consumption, and terminate rogue tasks."
    },
    {
        "id": "services",
        "name": "Systemd Service Management",
        "category": "Infrastructure",
        "description": "Manage background systemd units: start, stop, restart, enable, and view journal logs."
    },
    {
        "id": "docker",
        "name": "Docker Management",
        "category": "Containers",
        "description": "Inspect containers, start/stop/restart workloads, view container logs, and prune images."
    },
    {
        "id": "k8s",
        "name": "Kubernetes Monitoring",
        "category": "Containers",
        "description": "Cluster overview, node utilization, namespace scopes, and pod lifecycle tracking."
    },
    {
        "id": "pipelines",
        "name": "Jenkins CI/CD",
        "category": "CI/CD",
        "description": "View automated pipeline builds, trigger deployment jobs, and stream console output."
    },
    {
        "id": "ansible",
        "name": "Ansible Automation",
        "category": "Automation",
        "description": "Create and run Ansible playbooks, manage hosts inventories, and view playbook executions."
    },
    {
        "id": "network",
        "name": "Network Monitoring",
        "category": "Observability",
        "description": "Active ICMP ping latency matrices, packet loss probes, port reachability checks."
    },
    {
        "id": "incidents",
        "name": "Incident Management",
        "category": "Operations",
        "description": "Operational incident postmortems, timelines, recovery workflows, and runbooks."
    },
    {
        "id": "alerts",
        "name": "Alert Management",
        "category": "Operations",
        "description": "Configure metric trigger thresholds, notification channels, and active incident alerts."
    },
    {
        "id": "integrations",
        "name": "Integrations",
        "category": "Integrations",
        "description": "Webhook routing to Slack, Google Chat, Microsoft Teams, and Telegram."
    },
    {
        "id": "users",
        "name": "User Management",
        "category": "Administration",
        "description": "Manage user accounts, credentials, role assignments, and granular module permissions."
    },
    {
        "id": "audit",
        "name": "Audit Logs",
        "category": "Administration",
        "description": "Immutable security event history, auth actions, command executions, and configuration changes."
    },
    {
        "id": "settings",
        "name": "Platform Settings",
        "category": "Administration",
        "description": "Platform-wide configurations, encryption keys, background poll intervals, and retention."
    }
]

@router.get("/modules", response_model=Dict[str, Any])
def get_available_modules(current_user = Depends(get_current_user)):
    """
    Returns the complete list of system modules and allowed permission levels.
    """
    return {
        "modules": MODULE_METADATA,
        "levels": [
            {"id": "no_access", "label": "No Access", "description": "Module is hidden and completely inaccessible"},
            {"id": "read_only", "label": "Read Only", "description": "Can inspect metrics and view information"},
            {"id": "read_write", "label": "Read / Write", "description": "Can modify permitted resources and configs"},
            {"id": "execute", "label": "Execute", "description": "Can trigger jobs, restarts, and commands"},
            {"id": "full_access", "label": "Full Access", "description": "Unrestricted administrative control"}
        ]
    }
