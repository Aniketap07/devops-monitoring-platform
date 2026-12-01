import {
  Server,
  ServerCreateInput,
  ServerUpdateInput,
  ConnectionTestResult,
  ServerMetrics,
  DockerHost,
  DockerContainer,
  ContainerLogsResponse,
  AuditLog,
  SystemHealth,
  AppSettings,
  DeployContainerRequest,
  DockerComposeStack,
  SystemServicesResponse,
  ServerLogResponse,
  BatchExecResponse,
  AlertSettings,
  AlertItem,
  AlertStats,
  PingAlertRule,
  PingTriggerPayload,
  FileListResponse,
  FileContentResponse,
  FirewallStatusResponse,
  UfwRule,
  CrontabResponse,
  CronJobItem,
  CronRunNowResponse,
  SSLCertificateItem,
  DeployPipelineItem,
  DashboardSummary,
  ResourceHistoryResponse,
  DeployRunResponse,
  BackupRecordItem,
  SiteMonitor,
  SiteCheckLog,
  SiteMonitorCreateInput,
  SiteMonitorUpdateInput,
  SiteStats,
  SiteDetailResponse,
  SiteTestProbeResult,
  SiteBatchAlertsInput,
  AppTemplate,
  AppDeployRequest,
  AppDeployResponse,
  ProcessItem,
  ProcessKillResponse,
  PackageUpgradeCheckResponse,
  PackageUpgradeRunResponse,
  DiagnosticRunRequest,
  DiagnosticRunResponse,
  DbInspectRequest,
  DbInspectResponse,
  NetworkOverviewResponse,
  NetworkConnection,
  PingProbeResult,
  PingMultiResponse,
  AnalyzeRepoRequest,
  AnalyzeRepoResponse,
  GenerateConfigRequest,
  GenerateConfigResponse,
  DeployToServerRequest,
  DeployToServerResponse,
  PlaybookItem,
  PlaybookCreateInput,
  PlaybookUpdateInput,
  PlaybookRunRequest,
  AdHocRunRequest,
  AdHocRunResponse,
  AnsibleJobItem,
  AnsibleStats,
  CentralLogSearchRequest,
  CentralLogSearchResponse,
  FleetLogEntry,
  K8sClusterItem,
  K8sClusterCreateInput,
  K8sClusterOverview,
  K8sDeployment,
  CicdPipeline,
  CicdSummary,
  PipelineCreateInput,
  JenkinsTestResult,
  JenkinsDiscoverRequest,
  JenkinsDiscoverResponse,
  BatchImportRequest,
  AuthUser,
  UserPermission,
  UserSessionItem,
  UserStats,
  ModuleDefinitionResponse,
  WatchdogSettings,
  AutoRecoveryRule,
  AutoRecoveryRuleInput,
  AutoRecoveryIncident,
  WatchdogStatusOverview
} from '../types';

const API_BASE = '/api';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('devopshub_access_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {})
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${url}`, {
    credentials: 'include',
    ...options,
    headers
  });

  if (!res.ok) {
    let errorDetail = `HTTP Error ${res.status}`;
    try {
      const errJson = await res.json();
      errorDetail = errJson.detail || errJson.message || errorDetail;
    } catch {
      // fallback to status text
    }
    throw new ApiError(errorDetail, res.status);
  }

  return res.json();
}

export const api = {
  // Real-Time Central Dashboard
  getDashboardSummary: () => fetchJson<DashboardSummary>('/dashboard/summary'),
  getResourceHistory: (range: string = '1h', serverId?: number) =>
    fetchJson<ResourceHistoryResponse>(`/dashboard/resource-history?range=${range}${serverId ? `&server_id=${serverId}` : ''}`),
  getAgentInstallCommand: (serverId: number) =>
    fetchJson<{ server_id: number; server_name: string; agent_token: string; install_command: string }>(`/servers/${serverId}/agent-install-command`),

  // Health & System
  getHealth: () => fetchJson<SystemHealth>('/health'),
  getSettings: () => fetchJson<AppSettings>('/settings'),
  toggleDemo: () => fetchJson<{ demo_mode: boolean; message: string }>('/settings/toggle-demo', { method: 'POST' }),

  // Servers
  getServers: () => fetchJson<Server[]>('/servers'),
  getServer: (id: number) => fetchJson<Server>(`/servers/${id}`),
  createServer: (data: ServerCreateInput) => fetchJson<Server>('/servers', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  updateServer: (id: number, data: ServerUpdateInput) => fetchJson<Server>(`/servers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  deleteServer: (id: number) => fetchJson<{ success: boolean; message: string }>(`/servers/${id}`, {
    method: 'DELETE'
  }),
  testConnection: (id: number) => fetchJson<ConnectionTestResult>(`/servers/${id}/test-connection`, {
    method: 'POST'
  }),
  getServerMetrics: (id: number) => fetchJson<ServerMetrics>(`/servers/${id}/metrics`),

  // Docker
  getDockerHosts: () => fetchJson<DockerHost[]>('/docker/hosts'),
  getAllContainers: () => fetchJson<DockerContainer[]>('/docker/containers'),
  createDockerHost: (data: { name: string; host_url: string; is_local?: boolean; server_id?: number }) =>
    fetchJson<DockerHost>('/docker/hosts', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  quickConnectDocker: (data: { name: string; ip_address: string; username: string; ssh_port: number; auth_type: 'password' | 'key'; credential?: string }) =>
    fetchJson<DockerHost>('/docker/quick-connect', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getContainers: (hostId: number) => fetchJson<DockerContainer[]>(`/docker/hosts/${hostId}/containers`),
  startContainer: (id: string, hostId?: number) =>
    fetchJson<{ success: boolean; message: string }>(`/docker/containers/${id}/start${hostId ? `?host_id=${hostId}` : ''}`, {
      method: 'POST'
    }),
  stopContainer: (id: string, hostId?: number) =>
    fetchJson<{ success: boolean; message: string }>(`/docker/containers/${id}/stop${hostId ? `?host_id=${hostId}` : ''}`, {
      method: 'POST'
    }),
  restartContainer: (id: string, hostId?: number) =>
    fetchJson<{ success: boolean; message: string }>(`/docker/containers/${id}/restart${hostId ? `?host_id=${hostId}` : ''}`, {
      method: 'POST'
    }),
  getContainerLogs: (id: string, hostId?: number, tail: number = 150) =>
    fetchJson<ContainerLogsResponse>(`/docker/containers/${id}/logs?tail=${tail}${hostId ? `&host_id=${hostId}` : ''}`),
  deployContainer: (data: DeployContainerRequest) =>
    fetchJson<{ id: string; name: string; image: string; message: string }>('/docker/deploy', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getComposeStacks: () => fetchJson<DockerComposeStack[]>('/docker/stacks'),

  // Systemd Services
  getServerServices: (serverId: number) => fetchJson<SystemServicesResponse>(`/servers/${serverId}/services`),
  controlServerService: (serverId: number, serviceName: string, action: string) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/services/${serviceName}/action`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),

  // Server Remote File & Log Viewer
  getServerLogs: (serverId: number, filePath: string, lines: number = 100) =>
    fetchJson<ServerLogResponse>(`/servers/${serverId}/logs?file_path=${encodeURIComponent(filePath)}&lines=${lines}`),

  // Batch Script Runner
  runBatchCommand: (serverIds: number[], command: string) =>
    fetchJson<BatchExecResponse>('/servers/batch-exec', {
      method: 'POST',
      body: JSON.stringify({ server_ids: serverIds, command })
    }),

  // Alerts & Thresholds
  getAlerts: (resolved?: boolean, limit: number = 50) =>
    fetchJson<AlertItem[]>(`/alerts?limit=${limit}${resolved !== undefined ? `&resolved=${resolved}` : ''}`),
  getAlertStats: () => fetchJson<AlertStats>('/alerts/stats'),
  getFilteredAlerts: (params: {
    resolved?: boolean;
    acknowledged?: boolean;
    level?: string;
    alert_type?: string;
    site_id?: number;
    search?: string;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params.resolved !== undefined) query.set('resolved', String(params.resolved));
    if (params.acknowledged !== undefined) query.set('acknowledged', String(params.acknowledged));
    if (params.level && params.level !== 'all') query.set('level', params.level);
    if (params.alert_type && params.alert_type !== 'all') query.set('alert_type', params.alert_type);
    if (params.site_id) query.set('site_id', String(params.site_id));
    if (params.search) query.set('search', params.search);
    if (params.limit) query.set('limit', String(params.limit));
    return fetchJson<AlertItem[]>(`/alerts?${query.toString()}`);
  },
  getAlertSettings: () => fetchJson<AlertSettings>('/alerts/settings'),
  updateAlertSettings: (data: AlertSettings) =>
    fetchJson<AlertSettings>('/alerts/settings', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  evaluateAlerts: () => fetchJson<{ evaluated: number; new_alerts: number }>('/alerts/evaluate', { method: 'POST' }),
  testAlertWebhook: () => fetchJson<{ success: boolean; message: string }>('/alerts/test-webhook', { method: 'POST' }),
  testFunctionalityAlert: (payload: { functionality: string; target_name?: string; level?: string; custom_message?: string }) =>
    fetchJson<{ success: boolean; functionality: string; alert?: any; delivery?: any; count?: number; message?: string }>('/alerts/test-functionality', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  testChannel: (payload: { channel: string; [key: string]: any }) =>
    fetchJson<any>('/alerts/test-channel', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  resolveAlert: (alertId: number, resolvedBy: string = 'Admin', note?: string) =>
    fetchJson<{ success: boolean; message: string }>(`/alerts/${alertId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolved_by: resolvedBy, note })
    }),
  acknowledgeAlert: (alertId: number, acknowledgedBy: string = 'Admin') =>
    fetchJson<{ success: boolean; message: string }>(`/alerts/${alertId}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ acknowledged_by: acknowledgedBy })
    }),
  retryAlertNotification: (alertId: number) =>
    fetchJson<{ success: boolean; message: string }>(`/alerts/${alertId}/retry`, {
      method: 'POST'
    }),

  // Ping Loss Alert Rules & Evaluation
  getPingAlertRules: () => fetchJson<PingAlertRule[]>('/alerts/ping-rules'),
  createPingAlertRule: (rule: Partial<PingAlertRule>) =>
    fetchJson<PingAlertRule>('/alerts/ping-rules', {
      method: 'POST',
      body: JSON.stringify(rule)
    }),
  updatePingAlertRule: (ruleId: number, rule: Partial<PingAlertRule>) =>
    fetchJson<PingAlertRule>(`/alerts/ping-rules/${ruleId}`, {
      method: 'PUT',
      body: JSON.stringify(rule)
    }),
  deletePingAlertRule: (ruleId: number) =>
    fetchJson<{ success: boolean; message: string }>(`/alerts/ping-rules/${ruleId}`, {
      method: 'DELETE'
    }),
  triggerPingAlert: (payload: PingTriggerPayload) =>
    fetchJson<{ matched_rules: number; alert_triggered: boolean; created_alert_ids: number[]; recovered_count: number }>(
      '/alerts/ping-trigger',
      {
        method: 'POST',
        body: JSON.stringify(payload)
      }
    ),

  // Audit
  getAuditLogs: (limit: number = 50) => fetchJson<AuditLog[]>(`/audit-logs?limit=${limit}`),

  // 7. SFTP File Manager
  getServerFiles: (serverId: number, path: string = '/home') =>
    fetchJson<FileListResponse>(`/servers/${serverId}/files?path=${encodeURIComponent(path)}`),
  readServerFile: (serverId: number, path: string) =>
    fetchJson<FileContentResponse>(`/servers/${serverId}/files/read?path=${encodeURIComponent(path)}`),
  writeServerFile: (serverId: number, path: string, content: string) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/files/write`, {
      method: 'POST',
      body: JSON.stringify({ path, content })
    }),

  // 8. Firewall & Open Ports Security
  getServerSecurity: (serverId: number) => fetchJson<FirewallStatusResponse>(`/servers/${serverId}/security`),
  manageUfwRule: (serverId: number, port: string, action: string, proto: string = 'tcp') =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/security/ufw/rule`, {
      method: 'POST',
      body: JSON.stringify({ port, action, proto })
    }),
  toggleUfw: (serverId: number, enable: boolean) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/security/ufw/toggle?enable=${enable}`, {
      method: 'POST'
    }),

  // 9. Crontab Manager
  getServerCron: (serverId: number) => fetchJson<CrontabResponse>(`/servers/${serverId}/cron`),
  createCronJob: (serverId: number, data: { minute: string; hour: string; day_of_month: string; month: string; day_of_week: string; command: string }) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/cron`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  deleteCronJob: (serverId: number, jobId: number, rawLine: string) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/cron/${jobId}?raw_line=${encodeURIComponent(rawLine)}`, {
      method: 'DELETE'
    }),
  runCronNow: (serverId: number, command: string) =>
    fetchJson<CronRunNowResponse>(`/servers/${serverId}/cron/run-now?command=${encodeURIComponent(command)}`, {
      method: 'POST'
    }),

  // 10. SSL Certificate Tracker
  getSslCertificates: () => fetchJson<SSLCertificateItem[]>('/ssl'),
  checkSslCertificate: (domain: string, port: number = 443, serverId?: number) =>
    fetchJson<SSLCertificateItem>('/ssl/check', {
      method: 'POST',
      body: JSON.stringify({ domain, port, server_id: serverId })
    }),
  deleteSslCertificate: (id: number) => fetchJson<{ success: boolean; message: string }>(`/ssl/${id}`, { method: 'DELETE' }),
  runCertbotRenew: (serverId: number, dryRun: boolean = true) =>
    fetchJson<{ exit_code: number; output: string }>(`/ssl/${serverId}/certbot-renew?dry_run=${dryRun}`, { method: 'POST' }),

  // 11. CI/CD Deploy Pipelines
  getDeployPipelines: () => fetchJson<DeployPipelineItem[]>('/deploy/pipelines'),
  createDeployPipeline: (data: { server_id: number; name: string; repo_url: string; branch?: string; target_dir?: string; deploy_script: string }) =>
    fetchJson<DeployPipelineItem>('/deploy/pipelines', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  runDeployPipeline: (id: number) => fetchJson<DeployRunResponse>(`/deploy/pipelines/${id}/run`, { method: 'POST' }),
  deleteDeployPipeline: (id: number) => fetchJson<{ success: boolean; message: string }>(`/deploy/pipelines/${id}`, { method: 'DELETE' }),

  // 12. Backup Manager
  getServerBackups: (serverId: number) => fetchJson<BackupRecordItem[]>(`/servers/${serverId}/backups`),
  createServerBackup: (serverId: number, data: { name: string; source_path: string; backup_type: string }) =>
    fetchJson<BackupRecordItem>(`/servers/${serverId}/backups`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  deleteServerBackup: (serverId: number, backupId: number) =>
    fetchJson<{ success: boolean; message: string }>(`/servers/${serverId}/backups/${backupId}`, { method: 'DELETE' }),

  // 13. Site & Uptime Monitoring
  getSites: (limit?: number, offset?: number) =>
    fetchJson<SiteMonitor[]>(limit ? `/sites?limit=${limit}&offset=${offset || 0}` : '/sites'),
  getSite: (id: number) => fetchJson<SiteMonitor>(`/sites/${id}`),
  getSiteHistory: (id: number, limit: number = 50) => fetchJson<SiteCheckLog[]>(`/sites/${id}/history?limit=${limit}`),
  getSiteAnalytics: (id: number) => fetchJson<SiteDetailResponse>(`/sites/${id}/analytics`),
  getSiteStats: () => fetchJson<SiteStats>('/sites/stats'),
  createSite: (data: SiteMonitorCreateInput) =>
    fetchJson<SiteMonitor>('/sites', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateSite: (id: number, data: SiteMonitorUpdateInput) =>
    fetchJson<SiteMonitor>(`/sites/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteSite: (id: number) => fetchJson<{ message: string }>(`/sites/${id}`, { method: 'DELETE' }),
  checkSiteNow: (id: number) => fetchJson<SiteMonitor>(`/sites/${id}/check`, { method: 'POST' }),
  toggleSite: (id: number) => fetchJson<SiteMonitor>(`/sites/${id}/toggle`, { method: 'POST' }),
  toggleSiteAlerts: (id: number) => fetchJson<SiteMonitor>(`/sites/${id}/toggle-alerts`, { method: 'POST' }),
  batchToggleSites: (isActive?: boolean, siteIds?: number[]) =>
    fetchJson<{ success: boolean; updated_count: number; is_active: boolean; message: string }>('/sites/batch-toggle', {
      method: 'POST',
      body: JSON.stringify({ is_active: isActive, site_ids: siteIds })
    }),
  batchAlertsSites: (data: SiteBatchAlertsInput) =>
    fetchJson<{ success: boolean; updated_count: number; message: string }>('/sites/batch-alerts', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  testSiteAlert: (id: number) =>
    fetchJson<{ success: boolean; message: string }>(`/sites/${id}/test-alert`, { method: 'POST' }),
  probeTestUrl: (data: { url: string; request_method?: string; timeout_seconds?: number }) =>
    fetchJson<SiteTestProbeResult>('/sites/probe-test', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 14. 1-Click App Store Marketplace
  getAppTemplates: () => fetchJson<AppTemplate[]>('/app-store/templates'),
  deployApp: (data: AppDeployRequest) =>
    fetchJson<AppDeployResponse>('/app-store/deploy', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 15. Live Process Explorer
  getServerProcesses: (serverId: number) => fetchJson<ProcessItem[]>(`/servers/${serverId}/processes`),
  killServerProcess: (serverId: number, pid: number, signal: number = 15) =>
    fetchJson<ProcessKillResponse>(`/servers/${serverId}/processes/${pid}/kill`, {
      method: 'POST',
      body: JSON.stringify({ signal })
    }),

  // 16. Linux Packages & Security Updates
  getServerPackageUpgrades: (serverId: number) => fetchJson<PackageUpgradeCheckResponse>(`/servers/${serverId}/packages/upgrades`),
  runServerPackageUpgrade: (serverId: number) =>
    fetchJson<PackageUpgradeRunResponse>(`/servers/${serverId}/packages/upgrade`, {
      method: 'POST'
    }),

  // 17. Network & DNS Diagnostics
  runServerDiagnostic: (serverId: number, data: DiagnosticRunRequest) =>
    fetchJson<DiagnosticRunResponse>(`/servers/${serverId}/diagnostics/run`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 18. Database Inspector
  inspectServerDatabase: (serverId: number, data: DbInspectRequest) =>
    fetchJson<DbInspectResponse>(`/servers/${serverId}/db/inspect`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 19. Multi-Channel Alert Testing
  testNotificationChannel: (data: { channel: string; url?: string; token?: string; chat_id?: string }) =>
    fetchJson<{ success: boolean; error?: string }>('/alerts/test-channel', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 20. Network Monitoring
  getServerNetworkOverview: (serverId: number) =>
    fetchJson<NetworkOverviewResponse>(`/servers/${serverId}/network/overview`),
  getServerNetworkConnections: (serverId: number, state?: string, limit: number = 100) => {
    const params = new URLSearchParams();
    if (state) params.set('state', state);
    params.set('limit', limit.toString());
    return fetchJson<NetworkConnection[]>(`/servers/${serverId}/network/connections?${params.toString()}`);
  },
  runServerNetworkPingProbe: (serverId: number, target: string, count: number = 4, packet_size: number = 32, timeout_sec: number = 2) =>
    fetchJson<PingProbeResult>(`/servers/${serverId}/network/ping-probe`, {
      method: 'POST',
      body: JSON.stringify({ target, count, packet_size, timeout_sec })
    }),
  runServerMultiPing: (serverId: number, targets: string[], count: number = 3) =>
    fetchJson<PingMultiResponse>(`/servers/${serverId}/network/ping-multi`, {
      method: 'POST',
      body: JSON.stringify({ targets, count })
    }),

  // 21. DevOps Studio & CI/CD Generator
  analyzeGitRepo: (data: AnalyzeRepoRequest) =>
    fetchJson<AnalyzeRepoResponse>('/devops-studio/analyze-repo', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  generateDevOpsConfig: (data: GenerateConfigRequest) =>
    fetchJson<GenerateConfigResponse>('/devops-studio/generate', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  deployDevOpsBundleToServer: (data: DeployToServerRequest) =>
    fetchJson<DeployToServerResponse>('/devops-studio/deploy', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 22. Ansible Automation & Management
  getAnsiblePlaybooks: () => fetchJson<PlaybookItem[]>('/ansible/playbooks'),
  createAnsiblePlaybook: (data: PlaybookCreateInput) =>
    fetchJson<PlaybookItem>('/ansible/playbooks', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateAnsiblePlaybook: (id: number, data: PlaybookUpdateInput) =>
    fetchJson<PlaybookItem>(`/ansible/playbooks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteAnsiblePlaybook: (id: number) =>
    fetchJson<{ success: boolean; message: string }>(`/ansible/playbooks/${id}`, {
      method: 'DELETE'
    }),
  getAnsibleInventory: () => fetchJson<{ inventory: string }>('/ansible/inventory'),
  runAnsiblePlaybook: (data: PlaybookRunRequest) =>
    fetchJson<AnsibleJobItem>('/ansible/run', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  runAnsibleAdHoc: (data: AdHocRunRequest) =>
    fetchJson<AdHocRunResponse>('/ansible/adhoc', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getAnsibleJobs: (limit: number = 50) => fetchJson<AnsibleJobItem[]>(`/ansible/jobs?limit=${limit}`),
  getAnsibleJobDetails: (id: number) => fetchJson<AnsibleJobItem>(`/ansible/jobs/${id}`),
  getAnsibleStats: () => fetchJson<AnsibleStats>('/ansible/stats'),

  // 23. Centralized Fleet Log Aggregator
  searchCentralLogs: (data: CentralLogSearchRequest) =>
    fetchJson<CentralLogSearchResponse>('/logs/search', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // 24. Kubernetes (K8s) Cluster Navigator
  getK8sClusters: () => fetchJson<K8sClusterItem[]>('/kubernetes/clusters'),
  createK8sCluster: (data: K8sClusterCreateInput) =>
    fetchJson<K8sClusterItem>('/kubernetes/clusters', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getK8sClusterOverview: (clusterId: number) =>
    fetchJson<K8sClusterOverview>(`/kubernetes/${clusterId}/overview`),
  scaleK8sDeployment: (clusterId: number, namespace: string, name: string, replicas: number) =>
    fetchJson<K8sDeployment>(`/kubernetes/${clusterId}/deployments/${namespace}/${name}/scale`, {
      method: 'POST',
      body: JSON.stringify({ replicas })
    }),
  restartK8sDeployment: (clusterId: number, namespace: string, name: string) =>
    fetchJson<{ success: boolean; message: string }>(`/kubernetes/${clusterId}/deployments/${namespace}/${name}/restart`, {
      method: 'POST'
    }),
  restartK8sPod: (clusterId: number, namespace: string, name: string) =>
    fetchJson<{ success: boolean; message: string }>(`/kubernetes/${clusterId}/pods/${namespace}/${name}/restart`, {
      method: 'POST'
    }),
  getK8sPodLogs: (clusterId: number, namespace: string, name: string) =>
    fetchJson<{ pod: string; namespace: string; logs: string }>(`/kubernetes/${clusterId}/pods/${namespace}/${name}/logs`),
  deleteK8sCluster: (clusterId: number) =>
    fetchJson<{ success: boolean; message: string }>(`/kubernetes/clusters/${clusterId}`, {
      method: 'DELETE'
    }),

  // 25. CI/CD Pipeline Monitoring (Jenkins)
  getCicdPipelines: () => fetchJson<CicdPipeline[]>('/cicd/pipelines'),
  getCicdSummary: () => fetchJson<CicdSummary>('/cicd/summary'),
  createCicdPipeline: (data: PipelineCreateInput) =>
    fetchJson<CicdPipeline>('/cicd/pipelines', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  updateCicdPipeline: (id: number, data: Partial<PipelineCreateInput>) =>
    fetchJson<CicdPipeline>(`/cicd/pipelines/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  deleteCicdPipeline: (id: number) =>
    fetchJson<void>(`/cicd/pipelines/${id}`, {
      method: 'DELETE'
    }),
  deleteCicdOrganization: (orgName: string) =>
    fetchJson<{ success: boolean; deleted_count: number; organization: string }>(`/cicd/organizations/${encodeURIComponent(orgName)}`, {
      method: 'DELETE'
    }),
  refreshCicdPipeline: (id: number) =>
    fetchJson<CicdPipeline>(`/cicd/pipelines/${id}/refresh`, {
      method: 'POST'
    }),
  refreshAllCicdPipelines: () =>
    fetchJson<CicdPipeline[]>('/cicd/pipelines/refresh-all', {
      method: 'POST'
    }),
  testJenkinsConnection: (data: { jenkins_url: string; job_name: string; username?: string; api_token?: string }) =>
    fetchJson<JenkinsTestResult>('/cicd/test-connection', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  discoverJenkins: (data: JenkinsDiscoverRequest) =>
    fetchJson<JenkinsDiscoverResponse>('/cicd/discover', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  batchImportPipelines: (data: BatchImportRequest) =>
    fetchJson<CicdPipeline[]>('/cicd/batch-import', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  switchPipelineBranch: (id: number, branch: string) =>
    fetchJson<CicdPipeline>(`/cicd/pipelines/${id}/switch-branch`, {
      method: 'POST',
      body: JSON.stringify({ branch })
    }),

  // Authentication & Session Endpoints
  login: (data: { username_or_email: string; password: string; mfa_code?: string }) =>
    fetchJson<{ access_token: string; refresh_token: string; token_type: string; expires_in: number; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  logout: () => fetchJson<{ message: string }>('/auth/logout', { method: 'POST' }),
  getMe: () => fetchJson<AuthUser>('/auth/me'),
  refreshToken: (refresh_token?: string) =>
    fetchJson<{ access_token: string; refresh_token: string; token_type: string; expires_in: number; user: AuthUser }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh_token })
    }),
  changePassword: (data: { current_password: string; new_password: string }) =>
    fetchJson<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  forgotPassword: (email_or_username: string) =>
    fetchJson<{ message: string; reset_token?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email_or_username })
    }),
  resetPassword: (data: { token: string; new_password: string }) =>
    fetchJson<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getSessions: () => fetchJson<UserSessionItem[]>('/auth/sessions'),
  revokeSession: (sessionId: string) =>
    fetchJson<{ message: string }>(`/auth/sessions/${sessionId}`, { method: 'DELETE' }),

  // User Management (Admin)
  getUserStats: () => fetchJson<UserStats>('/users/stats'),
  getUsers: (params?: { search?: string; role?: string; status?: string; skip?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.role) q.set('role', params.role);
    if (params?.status) q.set('status', params.status);
    if (params?.skip !== undefined) q.set('skip', String(params.skip));
    if (params?.limit !== undefined) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return fetchJson<{ total: number; skip: number; limit: number; users: AuthUser[] }>(`/users${qs}`);
  },
  createUser: (data: any) =>
    fetchJson<AuthUser>('/users', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  getUser: (id: number) => fetchJson<AuthUser>(`/users/${id}`),
  updateUser: (id: number, data: any) =>
    fetchJson<AuthUser>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  toggleUserStatus: (id: number, is_active: boolean) =>
    fetchJson<{ message: string }>(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active })
    }),
  unlockUser: (id: number) =>
    fetchJson<{ message: string }>(`/users/${id}/unlock`, { method: 'POST' }),
  adminResetPassword: (id: number, new_password: string) =>
    fetchJson<{ message: string }>(`/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password })
    }),
  deleteUser: (id: number) =>
    fetchJson<{ message: string }>(`/users/${id}`, { method: 'DELETE' }),
  getUserPermissions: (id: number) =>
    fetchJson<UserPermission[]>(`/users/${id}/permissions`),
  updateUserPermissions: (id: number, permissions: UserPermission[]) =>
    fetchJson<{ message: string }>(`/users/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions })
    }),
  getModuleDefinitions: () =>
    fetchJson<ModuleDefinitionResponse>('/permissions/modules'),

  // Self-Healing Watchdog & Auto-Recovery
  getWatchdogStatus: () => fetchJson<WatchdogStatusOverview>('/watchdog/status'),
  getWatchdogSettings: () => fetchJson<WatchdogSettings>('/watchdog/settings'),
  updateWatchdogSettings: (payload: Partial<WatchdogSettings>) =>
    fetchJson<WatchdogSettings>('/watchdog/settings', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  toggleGlobalWatchdog: () =>
    fetchJson<WatchdogSettings>('/watchdog/toggle-global', { method: 'POST' }),
  getWatchdogRules: (params?: { target_type?: string; server_id?: number }) => {
    const q = new URLSearchParams();
    if (params?.target_type) q.set('target_type', params.target_type);
    if (params?.server_id) q.set('server_id', String(params.server_id));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return fetchJson<AutoRecoveryRule[]>(`/watchdog/rules${qs}`);
  },
  createWatchdogRule: (payload: AutoRecoveryRuleInput) =>
    fetchJson<AutoRecoveryRule>('/watchdog/rules', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getWatchdogRule: (id: number) =>
    fetchJson<AutoRecoveryRule>(`/watchdog/rules/${id}`),
  updateWatchdogRule: (id: number, payload: Partial<AutoRecoveryRuleInput>) =>
    fetchJson<AutoRecoveryRule>(`/watchdog/rules/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  toggleWatchdogRule: (id: number) =>
    fetchJson<AutoRecoveryRule>(`/watchdog/rules/${id}/toggle`, { method: 'PATCH' }),
  deleteWatchdogRule: (id: number) =>
    fetchJson<{ message: string }>(`/watchdog/rules/${id}`, { method: 'DELETE' }),
  triggerWatchdogRecovery: (id: number) =>
    fetchJson<AutoRecoveryIncident>(`/watchdog/rules/${id}/trigger`, { method: 'POST' }),
  resetWatchdogCooldown: (id: number) =>
    fetchJson<AutoRecoveryRule>(`/watchdog/rules/${id}/reset-cooldown`, { method: 'POST' }),
  getWatchdogIncidents: (params?: { rule_id?: number; target_type?: string; status?: string; skip?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.rule_id) q.set('rule_id', String(params.rule_id));
    if (params?.target_type) q.set('target_type', params.target_type);
    if (params?.status) q.set('status', params.status);
    if (params?.skip !== undefined) q.set('skip', String(params.skip));
    if (params?.limit !== undefined) q.set('limit', String(params.limit));
    const qs = q.toString() ? `?${q.toString()}` : '';
    return fetchJson<AutoRecoveryIncident[]>(`/watchdog/incidents${qs}`);
  },
  clearWatchdogIncidents: () =>
    fetchJson<{ message: string }>('/watchdog/incidents', { method: 'DELETE' })
};
