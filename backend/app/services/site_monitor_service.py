import time
import socket
import ssl
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
from datetime import datetime, timezone, timedelta
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.database import SessionLocal
from app.models.site_monitor import SiteMonitor, SiteCheckLog
from app.models.alert import Alert, AlertSettings
from app.services.alert_dispatcher import dispatch_alert_all_channels

logger = logging.getLogger("devopshub.sites")

def resolve_domain_with_fallback(domain: str, timeout: float = 3.0) -> tuple[str | None, int | None, str | None]:
    """
    Attempts to resolve domain name with 3-tier resilience:
    1. Standard local OS resolver (socket.gethostbyname)
    2. Retry with socket.getaddrinfo
    3. Public DNS-over-HTTPS fallback (Cloudflare 1.1.1.1 & Google 8.8.8.8) to eliminate local Windows DNS hiccups
    Returns: (ip_address, latency_ms, error_message)
    """
    t_start = time.perf_counter()
    clean_domain = domain.strip().lower()
    if not clean_domain:
        return None, 0, "Empty domain name"

    # 1. Primary local OS resolution
    try:
        ip = socket.gethostbyname(clean_domain)
        ms = int((time.perf_counter() - t_start) * 1000)
        return ip, ms, None
    except socket.gaierror:
        pass
    except Exception as e:
        logger.debug(f"Local DNS lookup exception for {clean_domain}: {e}")

    # 2. Secondary check via getaddrinfo
    try:
        addr_info = socket.getaddrinfo(clean_domain, None)
        if addr_info and addr_info[0] and addr_info[0][4]:
            ip = addr_info[0][4][0]
            ms = int((time.perf_counter() - t_start) * 1000)
            return ip, ms, None
    except Exception:
        pass

    # 3. Public DNS-over-HTTPS fallback (Cloudflare 1.1.1.1 and Google 8.8.8.8)
    # This prevents false-positive down alerts when local Windows network/DHCP DNS drops transiently
    doh_endpoints = [
        f"https://1.1.1.1/dns-query?name={clean_domain}&type=A",
        f"https://dns.google/resolve?name={clean_domain}&type=A"
    ]
    for doh_url in doh_endpoints:
        try:
            with httpx.Client(timeout=timeout) as client:
                headers = {"Accept": "application/dns-json"}
                resp = client.get(doh_url, headers=headers)
                if resp.status_code == 200:
                    data = resp.json()
                    answers = data.get("Answer", [])
                    for ans in answers:
                        if ans.get("type") == 1:  # A record
                            ip = ans.get("data")
                            if ip:
                                ms = int((time.perf_counter() - t_start) * 1000)
                                logger.info(f"Resolved '{clean_domain}' via DoH fallback -> {ip} in {ms}ms")
                                return ip, ms, None
        except Exception:
            continue

    ms = int((time.perf_counter() - t_start) * 1000)
    return None, ms, f"DNS resolution failed: all resolvers (Local OS, Cloudflare 1.1.1.1, Google 8.8.8.8) failed for '{clean_domain}'"

def inspect_ssl_certificate(domain: str, port: int = 443) -> dict:
    """Probes and parses the SSL certificate for an HTTPS domain."""
    res = {
        "ssl_valid": False,
        "ssl_days_remaining": None,
        "ssl_issuer": None,
        "ssl_expiry_date": None,
        "tls_handshake_ms": None,
        "error": None
    }
    try:
        t0 = time.perf_counter()
        ctx = ssl.create_default_context()
        with socket.create_connection((domain, port), timeout=4.0) as sock:
            with ctx.wrap_socket(sock, server_hostname=domain) as ssock:
                t1 = time.perf_counter()
                res["tls_handshake_ms"] = int((t1 - t0) * 1000)
                cert = ssock.getpeercert()
                if cert:
                    res["ssl_valid"] = True
                    # Issuer
                    issuer_tuples = cert.get("issuer", ())
                    for item in issuer_tuples:
                        for k, v in item:
                            if k == "organizationName" or k == "commonName":
                                res["ssl_issuer"] = v
                                break
                        if res["ssl_issuer"]:
                            break

                    # Expiry Date
                    if "notAfter" in cert:
                        expire_str = cert["notAfter"]
                        # Format: 'May 15 12:00:00 2027 GMT'
                        expire_dt = datetime.strptime(expire_str, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
                        res["ssl_expiry_date"] = expire_dt.replace(tzinfo=None)
                        now_dt = datetime.now(timezone.utc)
                        delta = expire_dt - now_dt
                        res["ssl_days_remaining"] = delta.days
    except ssl.SSLCertVerificationError as e:
        res["error"] = f"SSL Certificate Verification Error: {e.verify_message}"
        res["ssl_valid"] = False
    except Exception as e:
        res["error"] = str(e)
    return res

def probe_endpoint_advanced(
    url: str,
    method: str = "GET",
    timeout: int = 10,
    expected_code: int = 200,
    keyword: str | None = None,
    follow_redirects: bool = True,
    custom_headers_json: str | None = None,
    auth_type: str = "none",
    auth_credentials: str | None = None
) -> dict:
    """Executes a deep HTTP/HTTPS probe capturing DNS, TCP, TLS latency, redirect hops, and response validation."""
    parsed = urlparse(url)
    if not parsed.scheme:
        url = "https://" + url
        parsed = urlparse(url)

    domain = parsed.hostname or ""
    port = parsed.port or (443 if parsed.scheme == "https" else 80)

    result = {
        "is_up": False,
        "status_code": None,
        "response_time_ms": 0,
        "dns_lookup_ms": None,
        "tcp_connect_ms": None,
        "tls_handshake_ms": None,
        "redirect_count": 0,
        "redirect_url": None,
        "ssl_days_remaining": None,
        "ssl_valid": None,
        "ssl_issuer": None,
        "ssl_expiry_date": None,
        "error_message": None
    }

    # 1. DNS Resolution timing with 3-tier fallback
    ip_addr, dns_ms, dns_err = resolve_domain_with_fallback(domain, timeout=min(3.0, float(timeout)))
    result["dns_lookup_ms"] = dns_ms
    if not ip_addr:
        result["error_message"] = dns_err or f"DNS resolution failed for {domain}"
        return result

    # 2. TCP Connect timing with transient retry
    t_tcp_start = time.perf_counter()
    tcp_timeout = max(2.5, min(6.0, float(timeout)))
    connected = False
    last_tcp_err = None

    for attempt in range(2):
        try:
            with socket.create_connection((ip_addr, port), timeout=tcp_timeout) as s:
                result["tcp_connect_ms"] = int((time.perf_counter() - t_tcp_start) * 1000)
                connected = True
                break
        except Exception as e:
            last_tcp_err = e
            if attempt == 0:
                time.sleep(0.3)
                continue

    if not connected:
        result["error_message"] = f"TCP connection failed to {domain}:{port} ({last_tcp_err})"
        return result

    # 3. SSL Check if HTTPS
    if parsed.scheme == "https":
        ssl_info = inspect_ssl_certificate(domain, port)
        result["tls_handshake_ms"] = ssl_info.get("tls_handshake_ms")
        result["ssl_days_remaining"] = ssl_info.get("ssl_days_remaining")
        result["ssl_valid"] = ssl_info.get("ssl_valid")
        result["ssl_issuer"] = ssl_info.get("ssl_issuer")
        result["ssl_expiry_date"] = ssl_info.get("ssl_expiry_date")
        if ssl_info.get("error") and not ssl_info.get("ssl_valid"):
            logger.debug(f"SSL certificate issue on {domain}: {ssl_info['error']}")

    # 4. HTTP Headers & Auth setup
    req_headers = {
        "User-Agent": "DevOpsHub-SiteMonitor/2.0 (HealthEngine; +https://github.com/devopshub)",
        "Accept": "*/*"
    }
    if custom_headers_json:
        try:
            extra = json.loads(custom_headers_json)
            if isinstance(extra, dict):
                req_headers.update(extra)
        except Exception:
            pass

    auth = None
    if auth_type == "basic" and auth_credentials:
        try:
            parts = auth_credentials.split(":", 1)
            auth = (parts[0], parts[1] if len(parts) > 1 else "")
        except Exception:
            pass
    elif auth_type == "bearer" and auth_credentials:
        req_headers["Authorization"] = f"Bearer {auth_credentials.strip()}"

    # 5. Full HTTP Request Execution
    t_http_start = time.perf_counter()
    try:
        with httpx.Client(
            verify=False,
            follow_redirects=follow_redirects,
            timeout=float(timeout),
            headers=req_headers,
            auth=auth
        ) as client:
            req_m = method.upper()
            if req_m == "HEAD":
                resp = client.head(url)
            elif req_m == "POST":
                resp = client.post(url)
            else:
                resp = client.get(url)

            total_ms = int((time.perf_counter() - t_http_start) * 1000)
            result["response_time_ms"] = total_ms
            result["status_code"] = resp.status_code

            # Check Redirects
            if resp.history:
                result["redirect_count"] = len(resp.history)
                result["redirect_url"] = str(resp.url)

            # Match status code
            if expected_code == 200:
                code_matches = 200 <= resp.status_code < 400
            else:
                code_matches = (resp.status_code == expected_code)

            # Match keyword if configured
            keyword_matches = True
            if keyword and keyword.strip():
                keyword_matches = keyword.strip() in resp.text

            if code_matches and keyword_matches:
                result["is_up"] = True
            else:
                result["is_up"] = False
                if not code_matches:
                    result["error_message"] = f"Unexpected HTTP status {resp.status_code} (Expected {expected_code})"
                elif not keyword_matches:
                    result["error_message"] = f"Response body missing expected keyword: '{keyword}'"

    except httpx.TimeoutException:
        result["response_time_ms"] = int((time.perf_counter() - t_http_start) * 1000)
        result["error_message"] = f"HTTP request timed out after {timeout}s"
    except httpx.ConnectError:
        result["response_time_ms"] = int((time.perf_counter() - t_http_start) * 1000)
        result["error_message"] = "Connection refused or target server unreachable"
    except Exception as e:
        result["response_time_ms"] = int((time.perf_counter() - t_http_start) * 1000)
        result["error_message"] = str(e)[:250]

    return result

def execute_site_check(site: SiteMonitor, db: Session) -> SiteCheckLog:
    """Executes a full health check on a website monitor, evaluates smart alert rules, updates state, and logs history."""
    prev_status = site.status
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)

    res = probe_endpoint_advanced(
        url=site.url,
        method=site.request_method or "GET",
        timeout=site.timeout_seconds or 10,
        expected_code=site.expected_status_code or 200,
        keyword=site.keyword_check,
        follow_redirects=site.follow_redirects if site.follow_redirects is not None else True,
        custom_headers_json=site.custom_headers,
        auth_type=site.auth_type or "none",
        auth_credentials=site.auth_credentials
    )

    is_up = res["is_up"]
    resp_time = res["response_time_ms"]
    slow_thresh = site.slow_threshold_ms or 1500

    # Determine Health Status
    if not is_up:
        new_status = "down"
    elif resp_time > slow_thresh:
        new_status = "degraded"
    else:
        new_status = "up"

    site.status = new_status
    site.last_status_code = res["status_code"]
    site.last_response_time_ms = resp_time
    site.last_error_message = res["error_message"]
    site.last_checked_at = now_utc
    if res["ssl_days_remaining"] is not None:
        site.ssl_days_remaining = res["ssl_days_remaining"]

    site.total_checks = (site.total_checks or 0) + 1
    if is_up:
        site.successful_checks = (site.successful_checks or 0) + 1
        site.last_successful_check_at = now_utc
    else:
        site.last_failed_check_at = now_utc

    # Write Check Log
    log_entry = SiteCheckLog(
        site_id=site.id,
        status_code=res["status_code"],
        response_time_ms=resp_time,
        dns_lookup_ms=res.get("dns_lookup_ms"),
        tcp_connect_ms=res.get("tcp_connect_ms"),
        tls_handshake_ms=res.get("tls_handshake_ms"),
        redirect_count=res.get("redirect_count", 0),
        redirect_url=res.get("redirect_url"),
        ssl_valid=res.get("ssl_valid"),
        ssl_expiry_date=res.get("ssl_expiry_date"),
        ssl_issuer=res.get("ssl_issuer"),
        is_up=is_up,
        error_message=res["error_message"],
        checked_at=now_utc
    )
    db.add(log_entry)
    db.flush()

    # Recalculate rolling uptime percentage from latest 50 logs
    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(50)
        .all()
    )
    if recent_logs:
        up_count = sum(1 for l in recent_logs if l.is_up)
        site.uptime_percentage = round((up_count / len(recent_logs)) * 100.0, 1)

    # =========================================================================
    # SMART ALERT TRIGGERING LOGIC
    # =========================================================================
    alert_settings = db.query(AlertSettings).first()
    cooldown_secs = (site.cooldown_minutes or 15) * 60
    can_send_alert = True
    if site.last_alert_sent_at:
        seconds_since_last_alert = (now_utc - site.last_alert_sent_at).total_seconds()
        if seconds_since_last_alert < cooldown_secs:
            can_send_alert = False

    # 1. DOWN Alerts with Consecutive Failure Threshold
    if not is_up:
        site.consecutive_failures = (site.consecutive_failures or 0) + 1
        site.consecutive_successes = 0

        # Require at least 3 consecutive failures before sending any external alert
        fail_thresh = max(3, site.consecutive_failure_threshold or 3)
        was_previously_healthy = (site.successful_checks or 0) > 0 or prev_status in ("up", "degraded")

        if site.consecutive_failures >= fail_thresh and site.notify_on_down:
            # Check if this incident is already active
            active_alert = (
                db.query(Alert)
                .filter(Alert.site_id == site.id, Alert.alert_type == "site_down", Alert.is_resolved == False)
                .first()
            )

            # Only dispatch to external notification channels (Google Chat/Slack) if:
            # 1. This is a NEW incident (not already alerted), OR cooldown elapsed
            # 2. Site was previously healthy (do not alert for dead/unresolvable URLs on initial imports)
            # 3. Global alerts are enabled in settings
            should_dispatch_notification = (
                (not active_alert)
                and can_send_alert
                and was_previously_healthy
                and alert_settings
                and getattr(alert_settings, "is_enabled", True)
            )

            err_detail = res["error_message"] or f"HTTP {res['status_code'] or 'None'}"
            alert_title = f"Site Down Alert: {site.name}"
            alert_body = (
                f"CRITICAL: Website '{site.name}' ({site.url}) is DOWN!\n"
                f"Error: {err_detail}\n"
                f"Consecutive Failures: {site.consecutive_failures}\n"
                f"Response Latency: {resp_time}ms\n"
                f"Monitored Node: {site.monitoring_node or 'Central'}\n"
                f"Timestamp: {now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}"
            )

            if not active_alert:
                new_alert = Alert(
                    site_id=site.id,
                    server_name=site.name,
                    site_url=site.url,
                    alert_type="site_down",
                    level="critical",
                    message=alert_body,
                    metric_value=float(resp_time),
                    threshold=float(site.timeout_seconds * 1000),
                    is_resolved=False,
                    is_acknowledged=False,
                    first_triggered_at=now_utc,
                    last_triggered_at=now_utc,
                    created_at=now_utc,
                    notification_status="sent" if should_dispatch_notification else "suppressed",
                    notification_channel="multi"
                )
                db.add(new_alert)
                db.flush()
            else:
                active_alert.last_triggered_at = now_utc
                active_alert.message = alert_body

            if should_dispatch_notification:
                site.last_alert_sent_at = now_utc
                try:
                    delivery = dispatch_alert_all_channels(
                        alert_settings,
                        title=alert_title,
                        message=alert_body,
                        level="critical"
                    )
                    logger.info(f"Delivered site down alert for {site.name}: {delivery}")
                except Exception as e:
                    logger.error(f"Failed to dispatch site down alert: {e}")

    # 2. RECOVERY Alerts with Confirmation Threshold
    elif is_up:
        site.consecutive_successes = (site.consecutive_successes or 0) + 1
        rec_thresh = site.recovery_threshold or 1

        # Check if site was previously down or had open DOWN alerts
        open_down_alerts = (
            db.query(Alert)
            .filter(Alert.site_id == site.id, Alert.alert_type == "site_down", Alert.is_resolved == False)
            .all()
        )

        if (site.consecutive_failures or 0) > 0 or open_down_alerts:
            if site.consecutive_successes >= rec_thresh:
                # Confirm recovery
                site.consecutive_failures = 0

                for a in open_down_alerts:
                    a.is_resolved = True
                    a.resolved_at = now_utc
                    a.resolved_by = "Auto-Recovery Engine"

                if site.notify_on_recovery:
                    recovery_title = f"Site Recovered: {site.name}"
                    recovery_body = (
                        f"RECOVERY CONFIRMED: Website '{site.name}' ({site.url}) is back ONLINE!\n"
                        f"HTTP Status: {res['status_code'] or 200} OK\n"
                        f"Response Time: {resp_time}ms\n"
                        f"Recovery Timestamp: {now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}"
                    )
                    rec_alert = Alert(
                        site_id=site.id,
                        server_name=site.name,
                        site_url=site.url,
                        alert_type="site_recovered",
                        level="info",
                        message=recovery_body,
                        metric_value=float(resp_time),
                        is_resolved=True,
                        is_acknowledged=True,
                        created_at=now_utc,
                        resolved_at=now_utc,
                        resolved_by="Auto-Recovery Engine",
                        notification_status="sent"
                    )
                    db.add(rec_alert)

                    had_sent_down_alert = any(getattr(a, "notification_status", "") == "sent" for a in open_down_alerts)
                    if (
                        alert_settings
                        and getattr(alert_settings, "is_enabled", True)
                        and getattr(alert_settings, "notify_recovery", True)
                        and had_sent_down_alert
                    ):
                        try:
                            dispatch_alert_all_channels(
                                alert_settings,
                                title=recovery_title,
                                message=recovery_body,
                                level="resolved"
                            )
                        except Exception as e:
                            logger.error(f"Recovery notification failed: {e}")

        # 3. Slow Response Time Alert
        if site.notify_on_slow and resp_time > slow_thresh:
            site.consecutive_slow_checks = (site.consecutive_slow_checks or 0) + 1
            if site.consecutive_slow_checks >= 2 and can_send_alert:
                slow_title = f"High Latency Alert: {site.name}"
                slow_msg = f"WARNING: Website '{site.name}' response time degraded to {resp_time}ms (Threshold: {slow_thresh}ms)."
                slow_alert = Alert(
                    site_id=site.id,
                    server_name=site.name,
                    site_url=site.url,
                    alert_type="site_slow",
                    level="warning",
                    message=slow_msg,
                    metric_value=float(resp_time),
                    threshold=float(slow_thresh),
                    is_resolved=False,
                    created_at=now_utc
                )
                db.add(slow_alert)
                site.last_alert_sent_at = now_utc
                if alert_settings:
                    try:
                        dispatch_alert_all_channels(alert_settings, slow_title, slow_msg, level="warning")
                    except Exception:
                        pass
        else:
            site.consecutive_slow_checks = 0

    # 4. SSL Expiry Warnings
    if site.ssl_monitoring_enabled and site.notify_on_ssl and res["ssl_days_remaining"] is not None:
        days = res["ssl_days_remaining"]
        ssl_thresh = site.ssl_expiry_threshold_days or 30

        if days <= 0 or days <= ssl_thresh:
            # Check if alert already triggered today
            one_day_ago = now_utc - timedelta(days=1)
            recent_ssl_alert = (
                db.query(Alert)
                .filter(
                    Alert.site_id == site.id,
                    Alert.alert_type.in_(["ssl_expiring", "ssl_expired"]),
                    Alert.created_at >= one_day_ago
                )
                .first()
            )

            if not recent_ssl_alert:
                is_expired = days <= 0
                ssl_title = f"SSL Certificate {'Expired' if is_expired else 'Expiring Soon'}: {site.name}"
                ssl_body = (
                    f"{'CRITICAL: SSL certificate has EXPIRED!' if is_expired else f'WARNING: SSL certificate expires in {days} day(s).'}\n"
                    f"Domain: {site.url}\n"
                    f"Issuer: {res.get('ssl_issuer') or 'Unknown'}\n"
                    f"Expiry Date: {res.get('ssl_expiry_date') or 'N/A'}"
                )
                ssl_alert = Alert(
                    site_id=site.id,
                    server_name=site.name,
                    site_url=site.url,
                    alert_type="ssl_expired" if is_expired else "ssl_expiring",
                    level="critical" if is_expired else "warning",
                    message=ssl_body,
                    metric_value=float(days),
                    threshold=float(ssl_thresh),
                    is_resolved=False,
                    created_at=now_utc
                )
                db.add(ssl_alert)
                if alert_settings:
                    try:
                        dispatch_alert_all_channels(
                            alert_settings,
                            ssl_title,
                            ssl_body,
                            level="critical" if is_expired else "warning"
                        )
                    except Exception:
                        pass

    # Keep latest 100 logs per site
    old_log_ids = (
        db.query(SiteCheckLog.id)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.id))
        .offset(100)
        .all()
    )
    if old_log_ids:
        del_ids = [row[0] for row in old_log_ids]
        db.query(SiteCheckLog).filter(SiteCheckLog.id.in_(del_ids)).delete(synchronize_session=False)

    db.commit()
    db.refresh(site)
    return log_entry

def check_single_site_by_id(site_id: int):
    """Executes a health check for a single site in an isolated DB session."""
    worker_db = SessionLocal()
    try:
        site = worker_db.query(SiteMonitor).filter(SiteMonitor.id == site_id).first()
        if site and site.is_active:
            execute_site_check(site, worker_db)
    except Exception as e:
        logger.error(f"Failed check for site {site_id}: {e}")
        try:
            worker_db.rollback()
        except Exception:
            pass
    finally:
        worker_db.close()

def check_all_active_sites(db: Session):
    """Periodically queries all active sites that are due for checking and runs checks concurrently in background worker threads."""
    active_sites = db.query(SiteMonitor).filter(SiteMonitor.is_active == True).all()
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    due_site_ids = []

    for site in active_sites:
        is_due = False
        if not site.last_checked_at:
            is_due = True
        else:
            elapsed = (now_utc - site.last_checked_at).total_seconds()
            if elapsed >= (site.check_interval or 60):
                is_due = True

        if is_due:
            due_site_ids.append(site.id)

    if not due_site_ids:
        return

    # Execute due site probes concurrently with a thread pool to avoid blocking the event loop or database
    with ThreadPoolExecutor(max_workers=10) as executor:
        list(executor.map(check_single_site_by_id, due_site_ids[:25]))
