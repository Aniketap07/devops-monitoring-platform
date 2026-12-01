import logging
from typing import List, Optional
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from app.database import get_db
from app.models.watchdog import WatchdogSettings, AutoRecoveryRule, AutoRecoveryIncident
from app.schemas.watchdog import (
    WatchdogSettingsResponse,
    WatchdogSettingsUpdate,
    AutoRecoveryRuleCreate,
    AutoRecoveryRuleUpdate,
    AutoRecoveryRuleResponse,
    AutoRecoveryIncidentResponse,
    WatchdogStatusOverview
)
from app.services.watchdog_service import (
    get_or_create_watchdog_settings,
    execute_recovery,
    check_target_health
)
from app.services.audit_service import log_action
from app.dependencies.auth import require_permission
from app.models.user import User

logger = logging.getLogger("devopshub.watchdog_router")
router = APIRouter(prefix="/watchdog", tags=["Self-Healing Watchdog"])

@router.get("/status", response_model=WatchdogStatusOverview)
def get_watchdog_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "read_only"))
):
    """Returns overview statistics of the watchdog engine, active rules, and incidents."""
    settings_obj = get_or_create_watchdog_settings(db)
    total_rules = db.query(AutoRecoveryRule).count()
    active_rules = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.is_enabled == True).count()
    
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    incidents_today = db.query(AutoRecoveryIncident).filter(AutoRecoveryIncident.created_at >= today_start).count()
    
    healthy_recoveries = db.query(AutoRecoveryIncident).filter(
        AutoRecoveryIncident.status == "restarted_healthy"
    ).count()
    
    failed_recoveries = db.query(AutoRecoveryIncident).filter(
        AutoRecoveryIncident.status.in_(["restarted_unhealthy", "failed"])
    ).count()

    active_recovering_count = db.query(AutoRecoveryRule).filter(
        AutoRecoveryRule.last_status.in_(["unhealthy", "recovering", "cooldown"])
    ).count()

    last_incident = db.query(AutoRecoveryIncident).order_by(desc(AutoRecoveryIncident.created_at)).first()

    return WatchdogStatusOverview(
        is_enabled=settings_obj.is_enabled,
        total_rules=total_rules,
        active_rules=active_rules,
        incidents_today=incidents_today,
        healthy_recoveries=healthy_recoveries,
        failed_recoveries=failed_recoveries,
        last_cycle_at=last_incident.created_at if last_incident else None,
        active_recovering_count=active_recovering_count
    )

@router.get("/settings", response_model=WatchdogSettingsResponse)
def get_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "read_only"))
):
    """Retrieves global watchdog settings."""
    return get_or_create_watchdog_settings(db)

@router.post("/settings", response_model=WatchdogSettingsResponse)
def update_settings(
    payload: WatchdogSettingsUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Updates global watchdog settings (including master ON/OFF switch)."""
    settings_obj = get_or_create_watchdog_settings(db)
    if payload.is_enabled is not None:
        settings_obj.is_enabled = payload.is_enabled
    if payload.check_interval_seconds is not None:
        settings_obj.check_interval_seconds = payload.check_interval_seconds
    if payload.notify_on_recovery is not None:
        settings_obj.notify_on_recovery = payload.notify_on_recovery
    if payload.notify_on_failure is not None:
        settings_obj.notify_on_failure = payload.notify_on_failure

    settings_obj.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(settings_obj)

    log_action(
        db,
        action="WATCHDOG_CONFIG_UPDATE",
        resource_type="watchdog",
        resource_id=str(settings_obj.id),
        details=f"Watchdog settings updated (master is_enabled={settings_obj.is_enabled}) by {current_user.username}",
        status="success"
    )
    return settings_obj

@router.post("/toggle-global", response_model=WatchdogSettingsResponse)
def toggle_global_watchdog(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Quick toggles the master Watchdog engine ON or OFF."""
    settings_obj = get_or_create_watchdog_settings(db)
    settings_obj.is_enabled = not settings_obj.is_enabled
    settings_obj.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(settings_obj)

    state_str = "ENABLED" if settings_obj.is_enabled else "PAUSED"
    log_action(
        db,
        action="WATCHDOG_TOGGLE_GLOBAL",
        resource_type="watchdog",
        resource_id=str(settings_obj.id),
        details=f"Watchdog master engine {state_str} by {current_user.username}",
        status="success"
    )
    return settings_obj

@router.get("/rules", response_model=List[AutoRecoveryRuleResponse])
@router.get("/rules/", response_model=List[AutoRecoveryRuleResponse], include_in_schema=False)
def list_rules(
    target_type: Optional[str] = None,
    server_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "read_only"))
):
    """Lists all configured auto-recovery rules."""
    query = db.query(AutoRecoveryRule)
    if target_type:
        query = query.filter(AutoRecoveryRule.target_type == target_type)
    if server_id:
        query = query.filter(AutoRecoveryRule.server_id == server_id)
    return query.order_by(desc(AutoRecoveryRule.created_at)).all()

@router.post("/rules", response_model=AutoRecoveryRuleResponse, status_code=status.HTTP_201_CREATED)
@router.post("/rules/", response_model=AutoRecoveryRuleResponse, status_code=status.HTTP_201_CREATED, include_in_schema=False)
def create_rule(
    payload: AutoRecoveryRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Creates a new auto-recovery rule."""
    rule = AutoRecoveryRule(**payload.model_dump())
    rule.created_at = datetime.utcnow()
    rule.updated_at = datetime.utcnow()
    rule.last_status = "healthy"
    rule.consecutive_failures = 0
    db.add(rule)
    db.commit()
    db.refresh(rule)

    log_action(
        db,
        action="WATCHDOG_RULE_CREATE",
        resource_type="watchdog_rule",
        resource_id=str(rule.id),
        details=f"Created auto-recovery rule '{rule.name}' for {rule.target_type} '{rule.target_name}'",
        status="success"
    )
    return rule

@router.get("/rules/{id}", response_model=AutoRecoveryRuleResponse)
@router.get("/rules/{id}/", response_model=AutoRecoveryRuleResponse, include_in_schema=False)
def get_rule(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "read_only"))
):
    """Retrieves a single auto-recovery rule."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")
    return rule

@router.put("/rules/{id}", response_model=AutoRecoveryRuleResponse)
@router.put("/rules/{id}/", response_model=AutoRecoveryRuleResponse, include_in_schema=False)
@router.post("/rules/{id}", response_model=AutoRecoveryRuleResponse, include_in_schema=False)
def update_rule(
    id: int,
    payload: AutoRecoveryRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Updates an existing auto-recovery rule."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")

    update_dict = payload.model_dump(exclude_unset=True)
    for k, v in update_dict.items():
        setattr(rule, k, v)

    rule.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(rule)

    log_action(
        db,
        action="WATCHDOG_RULE_UPDATE",
        resource_type="watchdog_rule",
        resource_id=str(rule.id),
        details=f"Updated auto-recovery rule '{rule.name}'",
        status="success"
    )
    return rule

@router.patch("/rules/{id}/toggle", response_model=AutoRecoveryRuleResponse)
@router.post("/rules/{id}/toggle", response_model=AutoRecoveryRuleResponse, include_in_schema=False)
def toggle_rule(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Toggles an individual auto-recovery rule ON or OFF."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")

    rule.is_enabled = not rule.is_enabled
    if not rule.is_enabled:
        rule.consecutive_failures = 0
        rule.last_status = "paused"
    else:
        rule.consecutive_failures = 0
        rule.last_status = "healthy"
        rule.last_restart_at = None
        rule.last_error_message = None

    rule.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(rule)

    state_str = "ENABLED" if rule.is_enabled else "PAUSED"
    log_action(
        db,
        action="WATCHDOG_RULE_TOGGLE",
        resource_type="watchdog_rule",
        resource_id=str(rule.id),
        details=f"Rule '{rule.name}' {state_str}",
        status="success"
    )
    return rule

@router.delete("/rules/{id}", status_code=status.HTTP_200_OK)
@router.delete("/rules/{id}/", status_code=status.HTTP_200_OK, include_in_schema=False)
def delete_rule(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Deletes an auto-recovery rule."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")

    rule_name = rule.name
    db.delete(rule)
    db.commit()

    log_action(
        db,
        action="WATCHDOG_RULE_DELETE",
        resource_type="watchdog_rule",
        resource_id=str(id),
        details=f"Deleted auto-recovery rule '{rule_name}'",
        status="success"
    )
    return {"message": f"Rule '{rule_name}' deleted successfully"}

@router.post("/rules/{id}/trigger", response_model=AutoRecoveryIncidentResponse)
@router.post("/rules/{id}/trigger/", response_model=AutoRecoveryIncidentResponse, include_in_schema=False)
def trigger_manual_recovery(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Manually triggers auto-recovery action for testing and validation."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")

    incident = execute_recovery(
        rule=rule,
        db=db,
        reason=f"Manual test auto-recovery triggered by user {current_user.username}"
    )

    log_action(
        db,
        action="WATCHDOG_MANUAL_TRIGGER",
        resource_type="watchdog_rule",
        resource_id=str(rule.id),
        details=f"Manually triggered auto-recovery for rule '{rule.name}'. Status: {incident.status}",
        status="success"
    )
    return incident

@router.post("/rules/{id}/reset-cooldown", response_model=AutoRecoveryRuleResponse)
@router.post("/rules/{id}/reset-cooldown/", response_model=AutoRecoveryRuleResponse, include_in_schema=False)
def reset_rule_cooldown(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Resets the cooldown and failure counter on a rule so it can evaluate or trigger immediately."""
    rule = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auto-recovery rule not found")

    rule.last_restart_at = None
    rule.consecutive_failures = 0
    rule.last_status = "healthy"
    rule.last_error_message = None
    rule.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(rule)

    log_action(
        db,
        action="WATCHDOG_RESET_COOLDOWN",
        resource_type="watchdog_rule",
        resource_id=str(rule.id),
        details=f"Reset cooldown timer on rule '{rule.name}'",
        status="success"
    )
    return rule

@router.get("/incidents", response_model=List[AutoRecoveryIncidentResponse])
@router.get("/incidents/", response_model=List[AutoRecoveryIncidentResponse], include_in_schema=False)
def list_incidents(
    rule_id: Optional[int] = None,
    target_type: Optional[str] = None,
    status_filter: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "read_only"))
):
    """Lists auto-recovery incident events chronologically."""
    query = db.query(AutoRecoveryIncident)
    if rule_id:
        query = query.filter(AutoRecoveryIncident.rule_id == rule_id)
    if target_type:
        query = query.filter(AutoRecoveryIncident.target_type == target_type)
    if status_filter:
        query = query.filter(AutoRecoveryIncident.status == status_filter)

    return query.order_by(desc(AutoRecoveryIncident.created_at)).offset(skip).limit(limit).all()

@router.delete("/incidents", status_code=status.HTTP_200_OK)
@router.delete("/incidents/", status_code=status.HTTP_200_OK, include_in_schema=False)
def clear_incidents(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("alerts", "execute"))
):
    """Clears all historical incident logs."""
    deleted_count = db.query(AutoRecoveryIncident).delete()
    db.commit()

    log_action(
        db,
        action="WATCHDOG_INCIDENTS_CLEAR",
        resource_type="watchdog_incident",
        resource_id="all",
        details=f"Cleared {deleted_count} auto-recovery incident log records",
        status="success"
    )
    return {"message": f"Cleared {deleted_count} incident records"}
