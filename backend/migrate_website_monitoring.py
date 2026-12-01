import sqlite3
import os

def migrate_db(db_path):
    print(f"Migrating {db_path}...")
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    # site_monitors columns
    site_cols = [
        ("protocol", "VARCHAR(10) DEFAULT 'https'"),
        ("monitoring_node", "VARCHAR(100) DEFAULT 'Central Node'"),
        ("follow_redirects", "BOOLEAN DEFAULT 1"),
        ("ssl_monitoring_enabled", "BOOLEAN DEFAULT 1"),
        ("custom_headers", "TEXT"),
        ("auth_type", "VARCHAR(20) DEFAULT 'none'"),
        ("auth_credentials", "TEXT"),
        ("consecutive_failures", "INTEGER DEFAULT 0"),
        ("consecutive_failure_threshold", "INTEGER DEFAULT 1"),
        ("consecutive_slow_checks", "INTEGER DEFAULT 0"),
        ("slow_threshold_ms", "INTEGER DEFAULT 1500"),
        ("recovery_threshold", "INTEGER DEFAULT 1"),
        ("consecutive_successes", "INTEGER DEFAULT 0"),
        ("cooldown_minutes", "INTEGER DEFAULT 15"),
        ("last_alert_sent_at", "DATETIME"),
        ("last_successful_check_at", "DATETIME"),
        ("last_failed_check_at", "DATETIME"),
        ("ssl_expiry_threshold_days", "INTEGER DEFAULT 30"),
        ("notify_on_down", "BOOLEAN DEFAULT 1"),
        ("notify_on_recovery", "BOOLEAN DEFAULT 1"),
        ("notify_on_ssl", "BOOLEAN DEFAULT 1"),
        ("notify_on_slow", "BOOLEAN DEFAULT 0")
    ]
    cur.execute("PRAGMA table_info(site_monitors)")
    existing_site_cols = [row[1] for row in cur.fetchall()]
    for col_name, col_def in site_cols:
        if col_name not in existing_site_cols:
            try:
                cur.execute(f"ALTER TABLE site_monitors ADD COLUMN {col_name} {col_def}")
                print(f"  Added {col_name} to site_monitors")
            except Exception as e:
                print(f"  Error adding {col_name}: {e}")

    # site_check_logs columns
    log_cols = [
        ("dns_lookup_ms", "INTEGER"),
        ("tcp_connect_ms", "INTEGER"),
        ("tls_handshake_ms", "INTEGER"),
        ("redirect_count", "INTEGER DEFAULT 0"),
        ("redirect_url", "VARCHAR(500)"),
        ("ssl_valid", "BOOLEAN"),
        ("ssl_expiry_date", "DATETIME"),
        ("ssl_issuer", "VARCHAR(255)")
    ]
    cur.execute("PRAGMA table_info(site_check_logs)")
    existing_log_cols = [row[1] for row in cur.fetchall()]
    for col_name, col_def in log_cols:
        if col_name not in existing_log_cols:
            try:
                cur.execute(f"ALTER TABLE site_check_logs ADD COLUMN {col_name} {col_def}")
                print(f"  Added {col_name} to site_check_logs")
            except Exception as e:
                print(f"  Error adding {col_name}: {e}")

    # alerts columns
    alert_cols = [
        ("site_id", "INTEGER"),
        ("site_url", "VARCHAR(500)"),
        ("is_acknowledged", "BOOLEAN DEFAULT 0"),
        ("acknowledged_at", "DATETIME"),
        ("acknowledged_by", "VARCHAR(100)"),
        ("resolved_by", "VARCHAR(100)"),
        ("notification_status", "VARCHAR(50) DEFAULT 'sent'"),
        ("notification_channel", "VARCHAR(100)"),
        ("first_triggered_at", "DATETIME"),
        ("last_triggered_at", "DATETIME")
    ]
    cur.execute("PRAGMA table_info(alerts)")
    existing_alert_cols = [row[1] for row in cur.fetchall()]
    for col_name, col_def in alert_cols:
        if col_name not in existing_alert_cols:
            try:
                cur.execute(f"ALTER TABLE alerts ADD COLUMN {col_name} {col_def}")
                print(f"  Added {col_name} to alerts")
            except Exception as e:
                print(f"  Error adding {col_name}: {e}")

    # alert_settings columns
    settings_cols = [
        ("smtp_host", "VARCHAR(200)"),
        ("smtp_port", "INTEGER DEFAULT 587"),
        ("smtp_username", "VARCHAR(200)"),
        ("smtp_password", "VARCHAR(200)"),
        ("smtp_sender", "VARCHAR(200)"),
        ("smtp_use_tls", "BOOLEAN DEFAULT 1"),
        ("email_enabled", "BOOLEAN DEFAULT 0"),
        ("telegram_enabled", "BOOLEAN DEFAULT 1"),
        ("google_chat_enabled", "BOOLEAN DEFAULT 1"),
        ("discord_enabled", "BOOLEAN DEFAULT 1"),
        ("slack_enabled", "BOOLEAN DEFAULT 1"),
        ("webhook_method", "VARCHAR(10) DEFAULT 'POST'"),
        ("webhook_headers", "TEXT"),
        ("webhook_enabled", "BOOLEAN DEFAULT 1")
    ]
    cur.execute("PRAGMA table_info(alert_settings)")
    existing_settings_cols = [row[1] for row in cur.fetchall()]
    for col_name, col_def in settings_cols:
        if col_name not in existing_settings_cols:
            try:
                cur.execute(f"ALTER TABLE alert_settings ADD COLUMN {col_name} {col_def}")
                print(f"  Added {col_name} to alert_settings")
            except Exception as e:
                print(f"  Error adding {col_name}: {e}")

    conn.commit()
    conn.close()
    print("Done.")

if __name__ == "__main__":
    for p in ["devopshub.db", "backend/devopshub.db"]:
        if os.path.exists(p):
            migrate_db(p)
