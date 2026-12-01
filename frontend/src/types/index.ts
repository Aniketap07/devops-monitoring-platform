export interface Server {
  id: number;
  name: string;
  ip_address: string;
  ssh_port: number;
  username: string;
  auth_type: 'password' | 'key';
  status: 'online' | 'offline' | 'error' | 'unknown';
  status_message?: string | null;
  os_info?: string | null;
  cpu_cores?: number | null;
  total_ram_mb?: number | null;
  total_disk_gb?: number | null;
  uptime_seconds?: number | null;
  last_cpu_percent?: number | null;
  last_ram_percent?: number | null;
  last_disk_percent?: number | null;
  last_swap_percent?: number | null;
  last_checked_at?: string | null;
  agent_token?: string | null;
  last_heartbeat_at?: string | null;
  net_in_kbps?: number | null;
  net_out_kbps?: number | null;
  load_1m?: number | null;
  created_at: string;
  updated_at: string;
  has_credential: boolean;
}

export interface DashboardSummary {
  timestamp: string;
  servers: {
    total: number;
    online: number;
    offline: number;
    warning: number;
    unknown: number;
    availability_percentage: number;
  };
  resources: {
    avg_cpu_percent: number;
    avg_ram_percent: number;
    avg_disk_percent: number;
    total_ram_gb: number;
    used_ram_gb: number;
    available_ram_gb: number;
    total_disk_gb: number;
    used_disk_gb: number;
    available_disk_gb: number;
    net_in_kbps: number;
    net_out_kbps: number;
    load_1m_avg: number;
  };
  infrastructure_health: {
    score_percent: number;
    status_label: 'Healthy' | 'Degraded' | 'Critical';
    servers_online: number;
    servers_total: number;
    sites_up: number;
    sites_total: number;
    ssl_valid: number;
    ssl_total: number;
    docker_running: number;
    docker_total: number;
    endpoints_ok: number;
    endpoints_total: number;
  };
  key_services: Array<{
    name: string;
    status: string;
    type: string;
  }>;
  docker_summary: {
    total_containers: number;
    running_containers: number;
    stopped_containers: number;
    is_running: boolean;
  };
  ssl_summary: {
    total: number;
    valid: number;
    expiring_soon: number;
    next_expiry_domain?: string | null;
    next_expiry_date?: string | null;
    next_expiry_days?: number | null;
  };
  recent_alerts: Array<{
    id: number;
    server_id?: number | null;
    server_name?: string | null;
    alert_type: string;
    level: string;
    message: string;
    metric_value?: number | null;
    threshold?: number | null;
    is_resolved: boolean;
    created_at: string;
  }>;
  server_rows: Array<{
    id: number;
    name: string;
    ip_address: string;
    ssh_port: number;
    status: string;
    status_message?: string | null;
    os_info?: string | null;
    cpu_percent?: number | null;
    ram_percent?: number | null;
    disk_percent?: number | null;
    uptime_seconds?: number | null;
    agent_token?: string | null;
    last_heartbeat_at?: string | null;
    has_credential: boolean;
  }>;
}

export interface ResourceHistoryPoint {
  timestamp: string;
  label: string;
  cpu_percent: number;
  ram_percent: number;
  disk_percent: number;
  net_in_kbps: number;
  net_out_kbps: number;
}

export interface ResourceHistoryResponse {
  range: string;
  cutoff: string;
  now: string;
  points: ResourceHistoryPoint[];
}

export interface ServerCreateInput {
  name: string;
  ip_address: string;
  ssh_port: number;
  username: string;
  auth_type: 'password' | 'key';
  credential?: string;
}

export interface ServerUpdateInput {
  name?: string;
  ip_address?: string;
  ssh_port?: number;
  username?: string;
  auth_type?: 'password' | 'key';
  credential?: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
  latency_ms?: number | null;
  server_os?: string | null;
  tested_at: string;
  ping_success?: boolean;
  ping_latency_ms?: number | null;
  ssh_success?: boolean;
  ssh_latency_ms?: number | null;
  port_open?: boolean;
}

export interface ServerMetrics {
  server_id: number;
  server_name: string;
  status: string;
  cpu_percent: number;
  ram_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  disk_percent: number;
  disk_used_gb: number;
  disk_total_gb: number;
  swap_percent: number;
  swap_used_mb: number;
  swap_total_mb: number;
  uptime_seconds: number;
  uptime_formatted: string;
  os_info: string;
  load_average?: number[] | null;
  timestamp: string;
  is_simulated: boolean;
  details?: string | null;
}

export interface DockerHost {
  id: number;
  name: string;
  host_url: string;
  server_id?: number | null;
  is_local: boolean;
  status: string;
  created_at: string;
}

export interface DockerContainer {
  id: string;
  name: string;
  image: string;
  status: 'running' | 'exited' | 'paused' | 'restarting' | string;
  state: string;
  created?: string | null;
  ports: string[];
  host_id: number;
  host_name: string;
}

export interface ContainerLogsResponse {
  container_id: string;
  container_name: string;
  logs: string;
  timestamp: string;
}

export interface AuditLog {
  id: number;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  details?: string | null;
  status: string;
  client_ip?: string | null;
  timestamp: string;
}

export interface SystemHealth {
  status: string;
  service: string;
  version: string;
  demo_mode: boolean;
  servers_total: number;
  servers_online: number;
  docker_hosts: number;
  timestamp: string;
}

export interface AppSettings {
  project_name: string;
  demo_mode: boolean;
  encryption_enabled: boolean;
  ssh_timeout_seconds: number;
  docker_timeout_seconds: number;
  host_os: string;
  architecture: string;
}

// 1. Container Deployment
export interface DeployContainerRequest {
  host_id: number;
  image: string;
  name?: string;
  ports?: string[];
  env_vars?: string[];
  volumes?: string[];
  restart_policy?: string;
}

// 2. Compose Stacks
export interface DockerComposeStack {
  name: string;
  host_id: number;
  host_name: string;
  status: string;
  service_count: number;
  services: string[];
  container_ids: string[];
}

// 3. Systemd Services
export interface SystemService {
  name: string;
  load: string;
  active: string;
  sub: string;
  description: string;
}

export interface SystemServicesResponse {
  server_id: number;
  server_name: string;
  services: SystemService[];
}

// 4. Remote Server Logs
export interface ServerLogResponse {
  server_id: number;
  server_name: string;
  file_path: string;
  lines_returned: number;
  content: string;
  error?: string | null;
}

// 5. Batch Script Runner
export interface BatchExecServerResult {
  server_id: number;
  server_name: string;
  ip_address: string;
  status: 'success' | 'failed' | 'error';
  exit_code: number;
  output: string;
  duration_ms: number;
}

export interface BatchExecResponse {
  command: string;
  total_servers: number;
  successful_count: number;
  failed_count: number;
  results: BatchExecServerResult[];
}

// 6. Alerts & Thresholds
export interface AlertSettings {
  cpu_threshold: number;
  ram_threshold: number;
  disk_threshold: number;
  cpu_duration_seconds?: number;
  ram_duration_seconds?: number;
  disk_duration_seconds?: number;
  cooldown_minutes?: number;
  consecutive_failure_threshold?: number;
  notify_recovery?: boolean;
  alert_severity?: 'info' | 'warning' | 'critical';

  // Email SMTP
  smtp_host?: string | null;
  smtp_port?: number;
  smtp_username?: string | null;
  smtp_password?: string | null;
  smtp_sender?: string | null;
  smtp_use_tls?: boolean;
  email_recipient?: string | null;
  email_enabled?: boolean;

  // Telegram
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  telegram_enabled?: boolean;

  // Webhooks
  webhook_url?: string | null;
  webhook_method?: string;
  webhook_headers?: string | null;
  webhook_enabled?: boolean;

  google_chat_webhook_url?: string | null;
  google_chat_enabled?: boolean;

  discord_webhook_url?: string | null;
  discord_enabled?: boolean;

  slack_webhook_url?: string | null;
  slack_enabled?: boolean;

  is_enabled: boolean;
}

export interface AlertItem {
  id: number;
  server_id?: number | null;
  server_name?: string | null;
  site_id?: number | null;
  site_url?: string | null;
  alert_type: string;
  level: 'info' | 'warning' | 'critical';
  message: string;
  metric_value?: number | null;
  threshold?: number | null;
  is_resolved: boolean;
  is_acknowledged?: boolean;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  resolved_by?: string | null;
  notification_status?: string | null;
  notification_channel?: string | null;
  first_triggered_at?: string | null;
  last_triggered_at?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface AlertStats {
  total_active: number;
  critical_count: number;
  warning_count: number;
  resolved_count: number;
  unacknowledged_count: number;
  generated_today_count: number;
}

// 7. SFTP File Manager
export interface FileItem {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  permissions: string;
  modified_at: string;
}

export interface FileListResponse {
  current_path: string;
  parent_path?: string | null;
  files: FileItem[];
}

export interface FileContentResponse {
  path: string;
  content: string;
  size: number;
  is_truncated: boolean;
}

// 8. Firewall & Open Ports Security
export interface OpenPort {
  protocol: string;
  port: number;
  bind_address: string;
  process_name: string;
  pid?: number | null;
  is_public: boolean;
}

export interface UfwRule {
  number?: number | null;
  to_port: string;
  action: string;
  from_ip: string;
}

export interface FirewallStatusResponse {
  server_id: number;
  server_name: string;
  is_active: boolean;
  rules: UfwRule[];
  open_ports: OpenPort[];
}

// 9. Crontab Manager
export interface CronJobItem {
  id: number;
  minute: string;
  hour: string;
  day_of_month: string;
  month: string;
  day_of_week: string;
  command: string;
  raw_line: string;
  is_disabled: boolean;
  human_schedule: string;
}

export interface CrontabResponse {
  server_id: number;
  server_name: string;
  jobs: CronJobItem[];
}

export interface CronRunNowResponse {
  exit_code: number;
  output: string;
  duration_ms: number;
}

// 10. SSL Certificate Tracker
export interface SSLCertificateItem {
  id: number;
  server_id?: number | null;
  domain: string;
  port: number;
  issuer?: string | null;
  subject?: string | null;
  valid_from?: string | null;
  valid_to?: string | null;
  days_remaining: number;
  status: 'valid' | 'warning' | 'expired' | 'error';
  error_message?: string | null;
  last_checked_at: string;
}

// 11. CI/CD Deploy Pipelines
export interface DeployPipelineItem {
  id: number;
  server_id: number;
  name: string;
  repo_url: string;
  branch: string;
  target_dir: string;
  deploy_script: string;
  webhook_token: string;
  last_status: 'idle' | 'running' | 'success' | 'failed';
  last_deployed_at?: string | null;
  last_log?: string | null;
  created_at: string;
}

export interface DeployRunResponse {
  success: boolean;
  exit_code: number;
  log: string;
  duration_ms: number;
}

// 12. Backup Manager
export interface BackupRecordItem {
  id: number;
  server_id: number;
  server_name: string;
  name: string;
  backup_type: string;
  source_path: string;
  archive_path: string;
  size_bytes: number;
  created_at: string;
}

// 13. Site & Uptime Monitoring
export interface SiteCheckLog {
  id: number;
  site_id: number;
  status_code: number | null;
  response_time_ms: number;
  dns_lookup_ms?: number | null;
  tcp_connect_ms?: number | null;
  tls_handshake_ms?: number | null;
  redirect_count?: number;
  redirect_url?: string | null;
  ssl_valid?: boolean | null;
  ssl_expiry_date?: string | null;
  ssl_issuer?: string | null;
  is_up: boolean;
  error_message: string | null;
  checked_at: string;
}

export interface SiteMonitor {
  id: number;
  name: string;
  url: string;
  protocol?: string;
  monitoring_node?: string;
  request_method: string;
  check_interval: number;
  timeout_seconds: number;
  expected_status_code: number;
  keyword_check?: string | null;
  follow_redirects?: boolean;
  ssl_monitoring_enabled?: boolean;
  custom_headers?: string | null;
  auth_type?: string;
  auth_credentials?: string | null;
  is_active: boolean;

  consecutive_failures?: number;
  consecutive_failure_threshold?: number;
  consecutive_slow_checks?: number;
  slow_threshold_ms?: number;
  recovery_threshold?: number;
  cooldown_minutes?: number;
  ssl_expiry_threshold_days?: number;
  notify_on_down?: boolean;
  notify_on_recovery?: boolean;
  notify_on_ssl?: boolean;
  notify_on_slow?: boolean;

  status: 'up' | 'down' | 'degraded' | 'pending' | 'paused';
  last_status_code: number | null;
  last_response_time_ms: number | null;
  uptime_percentage: number;
  total_checks: number;
  successful_checks: number;
  ssl_days_remaining?: number | null;
  last_error_message?: string | null;
  last_checked_at?: string | null;
  last_successful_check_at?: string | null;
  last_failed_check_at?: string | null;
  created_at: string;
  recent_checks: SiteCheckLog[];
}

export interface SiteMonitorCreateInput {
  name: string;
  url: string;
  protocol?: string;
  monitoring_node?: string;
  request_method?: string;
  check_interval?: number;
  timeout_seconds?: number;
  expected_status_code?: number;
  keyword_check?: string;
  follow_redirects?: boolean;
  ssl_monitoring_enabled?: boolean;
  custom_headers?: string;
  auth_type?: string;
  auth_credentials?: string;
  consecutive_failure_threshold?: number;
  slow_threshold_ms?: number;
  recovery_threshold?: number;
  cooldown_minutes?: number;
  ssl_expiry_threshold_days?: number;
  notify_on_down?: boolean;
  notify_on_recovery?: boolean;
  notify_on_ssl?: boolean;
  notify_on_slow?: boolean;
}

export interface SiteBatchAlertsInput {
  site_ids?: number[];
  all_alerts_enabled?: boolean;
  notify_on_down?: boolean;
  notify_on_recovery?: boolean;
  notify_on_ssl?: boolean;
  notify_on_slow?: boolean;
  consecutive_failure_threshold?: number;
  slow_threshold_ms?: number;
  ssl_expiry_threshold_days?: number;
  cooldown_minutes?: number;
}

export interface SiteMonitorUpdateInput {
  name?: string;
  url?: string;
  protocol?: string;
  monitoring_node?: string;
  request_method?: string;
  check_interval?: number;
  timeout_seconds?: number;
  expected_status_code?: number;
  keyword_check?: string;
  follow_redirects?: boolean;
  ssl_monitoring_enabled?: boolean;
  custom_headers?: string;
  auth_type?: string;
  auth_credentials?: string;
  is_active?: boolean;
  consecutive_failure_threshold?: number;
  slow_threshold_ms?: number;
  recovery_threshold?: number;
  cooldown_minutes?: number;
  ssl_expiry_threshold_days?: number;
  notify_on_down?: boolean;
  notify_on_recovery?: boolean;
  notify_on_ssl?: boolean;
  notify_on_slow?: boolean;
}

export interface SiteBatchAlertsInput {
  site_ids?: number[];
  all_alerts_enabled?: boolean;
  notify_on_down?: boolean;
  notify_on_recovery?: boolean;
  notify_on_ssl?: boolean;
  notify_on_slow?: boolean;
  consecutive_failure_threshold?: number;
  slow_threshold_ms?: number;
  ssl_expiry_threshold_days?: number;
  cooldown_minutes?: number;
}

export interface SiteStats {
  total_sites: number;
  up_sites: number;
  down_sites: number;
  degraded_sites?: number;
  paused_sites: number;
  avg_response_time_ms: number;
  overall_uptime_percentage: number;
  active_alerts_count?: number;
}

export interface SiteTestProbeResult {
  is_up: boolean;
  status_code: number | null;
  response_time_ms: number;
  dns_lookup_ms?: number | null;
  tcp_connect_ms?: number | null;
  tls_handshake_ms?: number | null;
  redirect_count?: number;
  ssl_days_remaining: number | null;
  ssl_valid?: boolean | null;
  ssl_issuer?: string | null;
  error_message: string | null;
}

export interface LatencyPoint {
  timestamp: string;
  latency: number;
  is_up: boolean;
  status_code: number | null;
}

export interface SiteDetailResponse {
  site: SiteMonitor;
  uptime_24h: number;
  uptime_7d: number;
  uptime_30d: number;
  avg_latency_24h: number;
  recent_logs: SiteCheckLog[];
  latency_series_1h: LatencyPoint[];
  latency_series_24h: LatencyPoint[];
  latency_series_7d: LatencyPoint[];
}

// 14. 1-Click App Store Marketplace
export interface EnvVarDefinition {
  name: string;
  label: string;
  default_value: string;
  is_secret?: boolean;
  description?: string | null;
}

export interface AppTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  version: string;
  default_port: number;
  env_vars: EnvVarDefinition[];
  docker_compose_yaml: string;
}

export interface AppDeployRequest {
  server_id: number;
  template_id: string;
  app_name: string;
  port: number;
  env_values: Record<string, string>;
}

export interface AppDeployResponse {
  success: boolean;
  app_name: string;
  port: number;
  output: string;
  duration_ms: number;
}

// 15. Live Process Explorer
export interface ProcessItem {
  pid: number;
  user: string;
  cpu_percent: number;
  mem_percent: number;
  vsz_mb: number;
  rss_mb: number;
  stat: string;
  start_time: string;
  command: string;
}

export interface ProcessKillResponse {
  success: boolean;
  message: string;
}

// 16. Linux Packages & Security Updates
export interface PackageItem {
  package_name: string;
  current_version: string;
  candidate_version: string;
  is_security: boolean;
}

export interface PackageUpgradeCheckResponse {
  total_upgrades: number;
  security_upgrades: number;
  packages: PackageItem[];
}

export interface PackageUpgradeRunResponse {
  success: boolean;
  output: string;
  duration_ms: number;
}

// 17. Network & DNS Diagnostics
export interface DiagnosticRunRequest {
  diag_type: 'ping' | 'dns' | 'traceroute' | 'curl';
  target: string;
  count?: number;
}

export interface DiagnosticRunResponse {
  diag_type: string;
  target: string;
  success: boolean;
  output: string;
  duration_ms: number;
}

// 18. Database Inspector
export interface DbInspectRequest {
  db_type: 'postgres' | 'mysql' | 'redis';
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  database?: string;
}

export interface DbInspectResponse {
  success: boolean;
  db_type: string;
  version?: string | null;
  uptime?: string | null;
  active_connections?: number | null;
  storage_usage?: string | null;
  raw_details?: string | null;
  error?: string | null;
}

// 20. Network Monitoring
export interface NetworkInterface {
  name: string;
  status: string;
  speed_mbps?: number | null;
  mtu?: number | null;
  mac_address?: string | null;
  ipv4_addresses: string[];
  ipv6_addresses: string[];
  rx_bytes: number;
  tx_bytes: number;
  rx_packets: number;
  tx_packets: number;
  rx_errors: number;
  tx_errors: number;
  rx_drops: number;
  tx_drops: number;
  rx_rate_kbps: number;
  tx_rate_kbps: number;
}

export interface NetworkConnection {
  protocol: string;
  local_address: string;
  local_port: number;
  remote_address?: string | null;
  remote_port?: number | null;
  state: string;
  pid?: number | null;
  process_name?: string | null;
}

export interface ListeningPort {
  port: number;
  protocol: string;
  address: string;
  process_name?: string | null;
  pid?: number | null;
  is_public: boolean;
}

export interface RouteEntry {
  destination: string;
  gateway: string;
  genmask?: string | null;
  flags?: string | null;
  interface: string;
}

export interface DnsConfig {
  nameservers: string[];
  search_domains: string[];
}

export interface PingPacket {
  seq: number;
  bytes?: number | null;
  time_ms?: number | null;
  ttl?: number | null;
  status: 'success' | 'timeout' | 'unreachable' | 'error';
}

export interface PingProbeResult {
  target: string;
  label: string;
  is_alive: boolean;
  rtt_avg_ms?: number | null;
  rtt_min_ms?: number | null;
  rtt_max_ms?: number | null;
  jitter_ms?: number | null;
  packet_loss_percent: number;
  packets_transmitted?: number;
  packets_received?: number;
  raw_output?: string | null;
  packets?: PingPacket[];
  timestamp?: string | null;
}

export interface PingCustomRequest {
  target: string;
  count?: number;
  packet_size?: number;
  timeout_sec?: number;
}

export interface PingMultiRequest {
  targets: string[];
  count?: number;
}

export interface PingMultiResponse {
  server_id: number;
  results: PingProbeResult[];
  timestamp: string;
}

export interface PingAlertRule {
  id: number;
  target: string;
  label?: string | null;
  loss_threshold_percent: number;
  latency_threshold_ms?: number | null;
  consecutive_failures: number;
  level: 'warning' | 'critical';
  is_enabled: boolean;
  notify_channels: boolean;
  created_at: string;
}

export interface PingTriggerPayload {
  target: string;
  label?: string | null;
  packet_loss_percent: number;
  rtt_avg_ms?: number | null;
  server_id?: number | null;
  server_name?: string | null;
  is_test?: boolean;
}

export interface NetworkOverviewResponse {
  server_id: number;
  server_name: string;
  is_local: boolean;
  total_rx_bytes: number;
  total_tx_bytes: number;
  current_rx_rate_kbps: number;
  current_tx_rate_kbps: number;
  interfaces: NetworkInterface[];
  active_connections_count: number;
  connections_by_state: Record<string, number>;
  listening_ports: ListeningPort[];
  connections: NetworkConnection[];
  routes: RouteEntry[];
  dns: DnsConfig;
  ping_probes: PingProbeResult[];
  timestamp: string;
}

// 21. DevOps Studio & CI/CD Generator
export interface AnalyzeRepoRequest {
  repo_url: string;
  branch?: string;
}

export interface AnalyzeRepoResponse {
  repo_name: string;
  framework: string;
  framework_name: string;
  version: string;
  detected_port: number;
  detected_databases: string[];
  build_command: string;
  start_command: string;
  detected_files: string[];
  confidence_reason: string;
}

export interface GenerateConfigRequest {
  repo_url?: string;
  app_name: string;
  framework: string;
  version?: string;
  port: number;
  domain?: string;
  enable_ssl: boolean;
  enable_websocket: boolean;
  databases: string[];
  registry_image?: string;
  target_branch: string;
  env_vars?: Record<string, string>;
}

export interface GenerateConfigResponse {
  app_name: string;
  framework: string;
  dockerfile: string;
  docker_compose: string;
  nginx_conf: string;
  jenkinsfile: string;
  dockerignore: string;
  env_example: string;
  readme: string;
}

export interface DeployToServerRequest {
  server_id: number;
  destination_path: string;
  run_compose_up: boolean;
  config_bundle: GenerateConfigResponse;
}

export interface DeployToServerResponse {
  success: boolean;
  message: string;
  deployed_files: string[];
  command_output?: string | null;
  duration_ms: number;
}

// 22. Ansible Automation & Management
export interface PlaybookItem {
  id: number;
  name: string;
  description?: string | null;
  category: string;
  yaml_content: string;
  variables: string;
  is_builtin: boolean;
  created_at: string;
  updated_at: string;
}

export interface PlaybookCreateInput {
  name: string;
  description?: string;
  category?: string;
  yaml_content: string;
  variables?: string;
}

export interface PlaybookUpdateInput {
  name?: string;
  description?: string;
  category?: string;
  yaml_content?: string;
  variables?: string;
}

export interface PlaybookRunRequest {
  playbook_id: number;
  target_server_ids?: number[];
  check_mode?: boolean;
  extra_vars?: Record<string, any>;
}

export interface AdHocRunRequest {
  module: string;
  args?: string;
  target_server_ids?: number[];
}

export interface AdHocHostResult {
  server_id: number;
  server_name: string;
  host: string;
  success: boolean;
  changed: boolean;
  output: string;
  duration_ms: number;
}

export interface AdHocRunResponse {
  module: string;
  args: string;
  results: AdHocHostResult[];
  summary: string;
}

export interface AnsibleJobItem {
  id: number;
  playbook_id?: number | null;
  playbook_name: string;
  target_type: string;
  target_summary: string;
  status: 'running' | 'success' | 'failed' | 'canceled';
  check_mode: boolean;
  started_at: string;
  completed_at?: string | null;
  duration_seconds: number;
  recap_ok: number;
  recap_changed: number;
  recap_unreachable: number;
  recap_failed: number;
  recap_skipped: number;
  output_log: string;
}

export interface AnsibleStats {
  total_playbooks: number;
  total_jobs: number;
  successful_jobs: number;
  failed_jobs: number;
  success_rate_percent: number;
  total_managed_hosts: number;
}

// 23. Centralized Fleet Log Aggregator
export interface FleetLogEntry {
  id: string;
  timestamp: string;
  server_id?: number | null;
  server_name: string;
  source_type: 'docker' | 'system' | 'nginx' | 'app';
  source_name: string;
  level: 'ERROR' | 'WARNING' | 'INFO' | 'CRITICAL';
  message: string;
  raw_data?: Record<string, any> | null;
}

export interface CentralLogSearchRequest {
  query?: string;
  server_id?: number;
  source_type?: string;
  level?: string;
  container_name?: string;
  since_minutes?: number;
  limit?: number;
}

export interface CentralLogSearchResponse {
  total_matched: number;
  errors_count: number;
  warnings_count: number;
  info_count: number;
  logs: FleetLogEntry[];
  active_sources: string[];
  duration_ms: number;
}

// 24. Kubernetes (K8s) Cluster Navigator
export interface K8sClusterItem {
  id: number;
  name: string;
  environment: string;
  api_server_url: string;
  status: string;
  status_message: string;
  k8s_version: string;
  nodes_count: number;
  namespaces_count: number;
  pods_count: number;
  deployments_count: number;
  last_synced_at: string;
  created_at: string;
}

export interface K8sClusterCreateInput {
  name: string;
  environment?: string;
  kubeconfig_yaml?: string;
  api_server_url?: string;
}

export interface K8sPod {
  name: string;
  namespace: string;
  status: string;
  restarts: number;
  node: string;
  ip?: string | null;
  cpu_usage?: string | null;
  mem_usage?: string | null;
  age: string;
  containers: string[];
}

export interface K8sDeployment {
  name: string;
  namespace: string;
  replicas_desired: number;
  replicas_available: number;
  replicas_updated: number;
  image: string;
  age: string;
}

export interface K8sNode {
  name: string;
  role: string;
  status: string;
  k8s_version: string;
  cpu_cores: number;
  cpu_usage_percent: number;
  mem_total_gb: number;
  mem_usage_percent: number;
  pods_count: number;
  pods_capacity: number;
  internal_ip: string;
  external_ip?: string | null;
}

export interface K8sService {
  name: string;
  namespace: string;
  type: string;
  cluster_ip: string;
  external_ip?: string | null;
  ports: string;
  age: string;
}

export interface K8sIngress {
  name: string;
  namespace: string;
  hosts: string[];
  paths: string[];
  tls: boolean;
  age: string;
}

export interface K8sEvent {
  type: string;
  reason: string;
  object: string;
  message: string;
  age: string;
}

export interface K8sClusterOverview {
  cluster: K8sClusterItem;
  namespaces: string[];
  pods: K8sPod[];
  deployments: K8sDeployment[];
  nodes: K8sNode[];
  services: K8sService[];
  ingresses: K8sIngress[];
  events: K8sEvent[];
}

// 25. CI/CD Pipeline Monitoring
export interface PipelineStage {
  name: string;
  status: string; // SUCCESS, IN_PROGRESS, FAILED, ABORTED, SKIPPED, PAUSED
  duration_ms?: number;
}

export interface BranchInfo {
  name: string;
  status: string;
  last_build_number?: number | null;
  last_duration_seconds?: number | null;
  last_build_url?: string | null;
  last_run_at?: string | null;
  is_primary: boolean;
}

export interface CicdPipeline {
  id: number;
  name: string;
  jenkins_url: string;
  job_name: string;
  organization?: string | null;
  username?: string | null;
  branch: string;
  status: string; // SUCCESS, BUILDING, FAILURE, UNSTABLE, ABORTED, UNKNOWN, NOT_BUILT
  last_build_number?: number | null;
  last_build_url?: string | null;
  last_duration_seconds?: number | null;
  last_run_at?: string | null;
  git_commit?: string | null;
  stages: PipelineStage[];
  branches?: BranchInfo[];
  health_score?: number | null;
  error_message?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CicdSummary {
  total: number;
  success: number;
  building: number;
  failed: number;
  unstable: number;
  aborted: number;
  unknown: number;
}

export interface PipelineCreateInput {
  name: string;
  jenkins_url: string;
  job_name: string;
  organization?: string;
  username?: string;
  api_token?: string;
  branch?: string;
}

export interface JenkinsTestResult {
  success: boolean;
  status: string;
  message: string;
  last_build_number?: number | null;
  last_build_status?: string | null;
}

export interface DiscoveredRepo {
  name: string;
  job_path: string;
  status: string;
  branch?: string;
  active_branches?: string[];
  last_build_number?: number | null;
  last_duration_seconds?: number | null;
  health_score?: number | null;
}

export interface JenkinsDiscoverRequest {
  jenkins_url: string;
  username?: string;
  api_token?: string;
  folder?: string;
}

export interface JenkinsDiscoverResponse {
  success: boolean;
  message: string;
  organization?: string | null;
  total_found: number;
  top_level_folders: string[];
  repositories: DiscoveredRepo[];
}

export interface BatchImportRequest {
  jenkins_url: string;
  username?: string;
  api_token?: string;
  pipelines: PipelineCreateInput[];
}

export type PermissionLevel = 'no_access' | 'read_only' | 'read_write' | 'execute' | 'full_access';

export interface UserPermission {
  module: string;
  access_level: PermissionLevel;
  allowed_resource_ids?: string[];
}

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  full_name?: string | null;
  role: 'admin' | 'user';
  is_active: boolean;
  is_admin: boolean;
  failed_login_attempts: number;
  is_locked: boolean;
  locked_until?: string | null;
  mfa_enabled: boolean;
  expires_at?: string | null;
  last_login_at?: string | null;
  last_login_ip?: string | null;
  created_at: string;
  permissions: UserPermission[];
}

export interface UserSessionItem {
  session_id: string;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: string;
  last_activity_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface UserStats {
  total_users: number;
  active_users: number;
  disabled_users: number;
  admin_users: number;
  standard_users: number;
  recent_logins_count: number;
  locked_users_count: number;
}

export interface ModuleMetadata {
  id: string;
  name: string;
  category: string;
  description: string;
}

export interface ModulePermissionOption {
  id: PermissionLevel;
  label: string;
  description: string;
}

export interface ModuleDefinitionResponse {
  modules: ModuleMetadata[];
  levels: ModulePermissionOption[];
}

// ----------------------------------------------------
// Self-Healing & Service Watchdog (Auto-Recovery) Types
// ----------------------------------------------------
export interface WatchdogSettings {
  id: number;
  is_enabled: boolean;
  check_interval_seconds: number;
  notify_on_recovery: boolean;
  notify_on_failure: boolean;
  created_at: string;
  updated_at: string;
}

export interface AutoRecoveryRule {
  id: number;
  name: string;
  target_type: 'docker' | 'systemd' | 'http_site';
  target_name: string;
  server_id?: number | null;
  server_name?: string | null;
  docker_host_id?: number | null;
  site_monitor_id?: number | null;
  health_url?: string | null;
  expected_status_code: number;
  failure_threshold: number;
  cooldown_seconds: number;
  max_restart_attempts: number;
  action_type: 'restart' | 'start' | 'custom_command';
  custom_command?: string | null;
  is_enabled: boolean;
  consecutive_failures: number;
  last_status: string;
  last_checked_at?: string | null;
  last_restart_at?: string | null;
  last_error_message?: string | null;
  restart_count_window: number;
  created_at: string;
  updated_at: string;
}

export interface AutoRecoveryRuleInput {
  name: string;
  target_type: 'docker' | 'systemd' | 'http_site';
  target_name: string;
  server_id?: number | null;
  server_name?: string | null;
  docker_host_id?: number | null;
  site_monitor_id?: number | null;
  health_url?: string | null;
  expected_status_code?: number;
  failure_threshold: number;
  cooldown_seconds: number;
  max_restart_attempts: number;
  action_type: 'restart' | 'start' | 'custom_command';
  custom_command?: string | null;
  is_enabled: boolean;
}

export interface AutoRecoveryIncident {
  id: number;
  rule_id?: number | null;
  rule_name: string;
  target_type: string;
  target_name: string;
  server_id?: number | null;
  server_name?: string | null;
  trigger_reason: string;
  action_taken: string;
  status: 'restarted_healthy' | 'restarted_unhealthy' | 'failed' | 'in_progress';
  recovery_duration_seconds?: number | null;
  summary_message?: string | null;
  log_details?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface WatchdogStatusOverview {
  is_enabled: boolean;
  total_rules: number;
  active_rules: number;
  incidents_today: number;
  healthy_recoveries: number;
  failed_recoveries: number;
  last_cycle_at?: string | null;
  active_recovering_count: number;
}
