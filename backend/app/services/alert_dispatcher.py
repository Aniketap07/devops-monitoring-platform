import smtplib
import ssl
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime, timezone, timedelta
import json
import httpx
import logging
import time
from typing import Optional, Dict, Any, List, Tuple

logger = logging.getLogger("devopshub.alerts")

# In-memory sliding window for alert storm detection and per-target debounce
_alert_dispatch_history: List[Tuple[float, str, str]] = []  # (timestamp, key, level)
_last_storm_digest_time: float = 0.0

def is_maintenance_active(settings) -> bool:
    """Checks whether an active maintenance window is currently silencing alerts."""
    try:
        if getattr(settings, "maintenance_mode_enabled", False):
            m_until = getattr(settings, "maintenance_until", None)
            if m_until:
                now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
                if now_utc < m_until:
                    return True
            else:
                return True
    except Exception:
        pass
    return False

def check_alert_storm_and_debounce(title: str, message: str, level: str) -> Tuple[bool, Optional[str]]:
    """
    Evaluates whether this alert is part of an ongoing alert storm.
    Returns: (should_dispatch, digest_message_if_storm)
    """
    global _alert_dispatch_history, _last_storm_digest_time
    now = time.time()

    # Clean history older than 60 seconds
    _alert_dispatch_history = [entry for entry in _alert_dispatch_history if now - entry[0] < 60.0]

    # Target key
    alert_key = title.strip().lower()

    # Per-target debounce: suppress duplicate identical alerts within 15 seconds
    recent_same = [entry for entry in _alert_dispatch_history if entry[1] == alert_key and now - entry[0] < 15.0]
    if recent_same and level != "resolved":
        return False, None

    _alert_dispatch_history.append((now, alert_key, level))

    # Alert Storm Detection: if >= 5 failure alerts within 30 seconds
    recent_failures = [entry for entry in _alert_dispatch_history if entry[2] in ("critical", "warning") and now - entry[0] < 30.0]
    if len(recent_failures) >= 5:
        # Check if we already sent an incident storm digest recently (within 90s)
        if now - _last_storm_digest_time > 90.0:
            _last_storm_digest_time = now
            digest = (
                f"🚨 [ALERT STORM DIGEST] Simultaneous incident cascade detected!\n"
                f"Count: {len(recent_failures)} critical/warning alerts triggered within 30 seconds.\n"
                f"Latest: {title}\n"
                f"Subsequent individual alerts will be batched to prevent notification fatigue."
            )
            return True, digest
        else:
            # Throttle individual notifications during the storm cooldown
            logger.warning(f"Suppressed alert '{title}' due to active alert storm cooldown.")
            return False, None

    return True, None

def send_email_notification(
    smtp_host: str,
    smtp_port: int,
    smtp_username: Optional[str],
    smtp_password: Optional[str],
    sender_email: str,
    recipient_emails: str,
    title: str,
    message: str,
    level: str = "warning",
    use_tls: bool = True
) -> Dict[str, Any]:
    """Sends an email alert notification via SMTP."""
    if not smtp_host or not recipient_emails:
        return {"success": False, "error": "SMTP host or recipient missing"}

    recipients = [r.strip() for r in recipient_emails.replace(";", ",").split(",") if r.strip()]
    if not recipients:
        return {"success": False, "error": "No valid recipients"}

    subject = f"[{level.upper()}] {title} - DevOpsHub"
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = sender_email or "alerts@devopshub.local"
    msg["To"] = ", ".join(recipients)

    color_hex = "#e11d48" if level == "critical" else "#f59e0b" if level == "warning" else "#10b981"

    html_content = f"""
    <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b1120; color: #f8fafc; padding: 24px;">
        <div style="max-width: 600px; margin: 0 auto; background-color: #0f172a; border: 1px solid #1e293b; border-radius: 12px; overflow: hidden;">
          <div style="background-color: {color_hex}; padding: 16px 24px; color: #ffffff; font-weight: bold; font-size: 16px;">
            🚨 DevOpsHub Alert [{level.upper()}]
          </div>
          <div style="padding: 24px;">
            <h2 style="margin-top: 0; color: #ffffff; font-size: 18px;">{title}</h2>
            <p style="color: #cbd5e1; line-height: 1.6; white-space: pre-line; background-color: #020617; padding: 16px; border-radius: 8px; border: 1px solid #1e293b; font-family: monospace;">{message}</p>
            <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid #1e293b; font-size: 12px; color: #64748b;">
              Sent by DevOpsHub Automated Infrastructure & Website Monitoring Engine.
            </div>
          </div>
        </div>
      </body>
    </html>
    """

    msg.attach(MIMEText(message, "plain"))
    msg.attach(MIMEText(html_content, "html"))

    try:
        if smtp_port == 465:
            # SSL
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(smtp_host, smtp_port, context=context, timeout=8.0) as server:
                if smtp_username and smtp_password:
                    server.login(smtp_username, smtp_password)
                server.sendmail(msg["From"], recipients, msg.as_string())
        else:
            # TLS or plain
            with smtplib.SMTP(smtp_host, smtp_port, timeout=8.0) as server:
                if use_tls:
                    context = ssl.create_default_context()
                    server.starttls(context=context)
                if smtp_username and smtp_password:
                    server.login(smtp_username, smtp_password)
                server.sendmail(msg["From"], recipients, msg.as_string())
        return {"success": True, "message": f"Email delivered to {len(recipients)} recipient(s)"}
    except Exception as e:
        logger.error(f"SMTP Email delivery failed: {e}")
        return {"success": False, "error": str(e)}

def send_discord_webhook(webhook_url: str, title: str, message: str, level: str = "warning") -> Dict[str, Any]:
    """Dispatches a formatted alert embed to a Discord Webhook URL."""
    colors = {
        "critical": 0xE11D48, # Red
        "warning": 0xF59E0B,  # Amber
        "info": 0x10B981,     # Green
        "resolved": 0x10B981  # Green
    }
    color = colors.get(level.lower(), 0x3B82F6)

    payload = {
        "username": "DevOpsHub Alert Bot",
        "avatar_url": "https://raw.githubusercontent.com/lucide-icons/lucide/main/icons/activity.png",
        "embeds": [
            {
                "title": f"🚨 [{level.upper()}] {title}",
                "description": message,
                "color": color,
                "footer": {
                    "text": "DevOpsHub Monitoring & Alerting"
                }
            }
        ]
    }
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(webhook_url, json=payload)
            return {"success": resp.status_code in (200, 204), "status_code": resp.status_code}
    except Exception as e:
        logger.error(f"Discord webhook alert failed: {e}")
        return {"success": False, "error": str(e)}

def send_telegram_notification(bot_token: str, chat_id: str, message: str) -> Dict[str, Any]:
    """Sends a notification to a Telegram Chat ID via Bot Token."""
    clean_token = bot_token.strip()
    clean_chat = chat_id.strip()
    url = f"https://api.telegram.org/bot{clean_token}/sendMessage"
    payload = {
        "chat_id": clean_chat,
        "text": f"🔔 *DevOpsHub Alert*\n\n{message}",
        "parse_mode": "Markdown"
    }
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(url, json=payload)
            data = resp.json()
            return {"success": data.get("ok", False), "response": data}
    except Exception as e:
        logger.error(f"Telegram alert failed: {e}")
        return {"success": False, "error": str(e)}

def send_slack_webhook(webhook_url: str, message: str, level: str = "warning") -> Dict[str, Any]:
    """Sends a formatted message block to a Slack Incoming Webhook."""
    payload = {
        "text": f"🚨 *DevOpsHub Alert* [{level.upper()}]: {message}"
    }
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(webhook_url, json=payload)
            return {"success": resp.status_code == 200, "status_code": resp.status_code}
    except Exception as e:
        logger.error(f"Slack alert failed: {e}")
        return {"success": False, "error": str(e)}

def send_google_chat_webhook(webhook_url: str, title: str, message: str, level: str = "warning") -> Dict[str, Any]:
    """Dispatches a formatted alert message to a Google Chat Incoming Webhook."""
    icons = {
        "critical": "🔴",
        "warning": "⚠️",
        "info": "ℹ️",
        "resolved": "✅"
    }
    icon = icons.get(level.lower(), "🔔")
    formatted_text = f"{icon} *DevOpsHub Alert* [{level.upper()}]\n*{title}*\n{message}"
    payload = {"text": formatted_text}
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(webhook_url, json=payload)
            return {"success": resp.status_code == 200, "status_code": resp.status_code}
    except Exception as e:
        logger.error(f"Google Chat webhook alert failed: {e}")
        return {"success": False, "error": str(e)}

def send_custom_webhook(
    url: str,
    method: str = "POST",
    headers_json: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """Sends a customizable webhook payload to any third-party service."""
    headers = {"Content-Type": "application/json", "User-Agent": "DevOpsHub-Webhook/1.0"}
    if headers_json:
        try:
            custom_h = json.loads(headers_json)
            if isinstance(custom_h, dict):
                headers.update(custom_h)
        except Exception:
            pass

    try:
        with httpx.Client(timeout=5.0) as client:
            if method.upper() == "GET":
                resp = client.get(url, headers=headers)
            else:
                resp = client.post(url, json=payload or {}, headers=headers)
            return {"success": resp.status_code in (200, 201, 202, 204), "status_code": resp.status_code}
    except Exception as e:
        logger.error(f"Custom webhook call failed: {e}")
        return {"success": False, "error": str(e)}

def dispatch_alert_all_channels(settings, title: str, message: str, level: str = "warning") -> Dict[str, Any]:
    """Dispatches the alert across all configured channels with maintenance silencing and alert storm protection."""
    if not settings or not getattr(settings, "is_enabled", True):
        return {"dispatched": False, "reason": "Alerts globally disabled"}

    # 1. Maintenance Mode Silence Check
    if is_maintenance_active(settings) and level != "resolved":
        logger.info(f"Alert '{title}' suppressed: Scheduled maintenance window is currently active.")
        return {"dispatched": False, "reason": "Suppressed: Scheduled maintenance window active"}

    # 2. Alert Storm & Debounce Protection
    should_dispatch, digest_msg = check_alert_storm_and_debounce(title, message, level)
    if not should_dispatch:
        return {"dispatched": False, "reason": "Throttled: Alert storm debounce active"}

    if digest_msg:
        title = "🚨 [INCIDENT DIGEST] Infrastructure Alert Storm"
        message = digest_msg

    delivery_results = {}

    # 1. Google Chat
    gchat_url = getattr(settings, "google_chat_webhook_url", None)
    if gchat_url and getattr(settings, "google_chat_enabled", True):
        res = send_google_chat_webhook(gchat_url, title, message, level)
        delivery_results["google_chat"] = res

    # 2. Discord
    discord_url = getattr(settings, "discord_webhook_url", None)
    if discord_url and getattr(settings, "discord_enabled", True):
        res = send_discord_webhook(discord_url, title, message, level)
        delivery_results["discord"] = res

    # 3. Telegram
    tg_token = getattr(settings, "telegram_bot_token", None)
    tg_chat = getattr(settings, "telegram_chat_id", None)
    if tg_token and tg_chat and getattr(settings, "telegram_enabled", True):
        res = send_telegram_notification(tg_token, tg_chat, f"{title}\n{message}")
        delivery_results["telegram"] = res

    # 4. Slack
    slack_url = getattr(settings, "slack_webhook_url", None)
    if slack_url and getattr(settings, "slack_enabled", True):
        res = send_slack_webhook(slack_url, f"{title}: {message}", level)
        delivery_results["slack"] = res

    # 5. Email (SMTP)
    smtp_host = getattr(settings, "smtp_host", None)
    email_recipients = getattr(settings, "email_recipient", None)
    if smtp_host and email_recipients and getattr(settings, "email_enabled", False):
        res = send_email_notification(
            smtp_host=smtp_host,
            smtp_port=getattr(settings, "smtp_port", 587) or 587,
            smtp_username=getattr(settings, "smtp_username", None),
            smtp_password=getattr(settings, "smtp_password", None),
            sender_email=getattr(settings, "smtp_sender", None) or "alerts@devopshub.local",
            recipient_emails=email_recipients,
            title=title,
            message=message,
            level=level,
            use_tls=getattr(settings, "smtp_use_tls", True)
        )
        delivery_results["email"] = res

    # 6. Generic / Custom Webhook
    generic_url = getattr(settings, "webhook_url", None)
    if generic_url and getattr(settings, "webhook_enabled", True):
        if "chat.googleapis.com" in generic_url:
            if "google_chat" not in delivery_results:
                res = send_google_chat_webhook(generic_url, title, message, level)
                delivery_results["google_chat"] = res
        else:
            payload = {
                "event": "devopshub_alert",
                "title": title,
                "message": message,
                "level": level,
                "timestamp": str(httpx._types.HeaderTypes)
            }
            res = send_custom_webhook(
                url=generic_url,
                method=getattr(settings, "webhook_method", "POST") or "POST",
                headers_json=getattr(settings, "webhook_headers", None),
                payload={"title": title, "message": message, "level": level}
            )
            delivery_results["custom_webhook"] = res

    return delivery_results

def create_and_dispatch_alert(
    db,
    alert_type: str,
    level: str,
    message: str,
    title: Optional[str] = None,
    server_id: Optional[int] = None,
    server_name: Optional[str] = None,
    site_id: Optional[int] = None,
    site_url: Optional[str] = None,
    metric_value: Optional[float] = None,
    threshold: Optional[float] = None,
    is_test: bool = False
) -> Dict[str, Any]:
    """
    Central helper to create an Alert record in the database and dispatch
    it to all active channels (Google Chat, Discord, Telegram, Slack, Email, Webhooks).
    """
    from app.models.alert import Alert, AlertSettings

    now_utc = datetime.utcnow()
    settings_obj = db.query(AlertSettings).first()

    # Deduplication check for non-test alerts
    if not is_test:
        existing = db.query(Alert).filter(
            Alert.alert_type == alert_type,
            Alert.is_resolved == False,
            (Alert.server_id == server_id) if server_id else True,
            (Alert.site_id == site_id) if site_id else True
        ).first()
        if existing:
            existing.last_triggered_at = now_utc
            existing.message = message
            db.commit()
            return {"alert_id": existing.id, "created": False, "dispatched": False, "reason": "Existing active alert"}

    alert = Alert(
        server_id=server_id,
        server_name=server_name,
        site_id=site_id,
        site_url=site_url,
        alert_type=alert_type,
        level=level,
        message=message,
        metric_value=metric_value,
        threshold=threshold,
        is_resolved=False,
        is_acknowledged=False,
        first_triggered_at=now_utc,
        last_triggered_at=now_utc,
        created_at=now_utc,
        notification_status="sent" if (settings_obj and settings_obj.is_enabled) else "pending",
        notification_channel="multi"
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)

    delivery = {}
    if settings_obj and settings_obj.is_enabled:
        alert_title = title or f"DevOpsHub Alert: {alert_type.replace('_', ' ').title()}"
        delivery = dispatch_alert_all_channels(settings_obj, title=alert_title, message=message, level=level)

    return {
        "alert_id": alert.id,
        "created": True,
        "dispatched": bool(delivery),
        "delivery": delivery
    }
