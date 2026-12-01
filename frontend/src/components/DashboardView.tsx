import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Server as ServerIcon,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Cpu,
  HardDrive,
  Activity,
  BarChart3,
  Terminal,
  MoreHorizontal,
  Bell,
  CheckCircle,
  Info,
  Settings,
  Zap,
  Play,
  FileText,
  Lock,
  ShieldCheck,
  ArrowRight,
  Boxes,
  Database,
  Flame,
  RefreshCw,
  Copy,
  Check,
  Clock,
  Wifi,
  Radio,
  GitBranch,
  SlidersHorizontal,
  Pin,
  Bot,
  LayoutGrid
} from 'lucide-react';
import {
  Server as ServerType,
  DockerContainer,
  AuditLog,
  SystemHealth,
  DashboardSummary,
  ResourceHistoryResponse,
  ResourceHistoryPoint,
  WatchdogStatusOverview
} from '../types';
import { api } from '../services/api';
import { formatISTTime, formatISTDate, formatISTDateTime } from '../utils/timeUtils';
import { DashboardCustomizerModal, DashboardWidgetConfig } from './DashboardCustomizerModal';

interface DashboardViewProps {
  servers: ServerType[];
  containers: DockerContainer[];
  auditLogs: AuditLog[];
  health?: SystemHealth | null;
  onSelectServer: (server: ServerType) => void;
  onOpenTerminal: (server: ServerType) => void;
  onNavigateTab: (tab: string) => void;
  onTestConnection: (id: number) => void;
  testingServerId: number | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

const DEFAULT_DASHBOARD_WIDGETS: DashboardWidgetConfig[] = [
  {
    id: 'kpi_cards',
    title: 'KPI Metric Counters',
    description: '6 live metric cards for servers, memory, and CPU utilization',
    enabled: true,
    pinned: false,
    order: 0
  },
  {
    id: 'watchdog_widget',
    title: 'Self-Healing Watchdog',
    description: 'Auto-recovery health, active remediation rules & recovery success rate',
    enabled: true,
    pinned: false,
    order: 1
  },
  {
    id: 'infra_health_resources',
    title: 'Infrastructure Health & Telemetry Timeline',
    description: 'Composite health donut gauge & multi-metric historical area charts',
    enabled: true,
    pinned: false,
    order: 2
  },
  {
    id: 'servers_alerts',
    title: 'Servers Overview & Live Alerts',
    description: 'Active server nodes table with direct SSH & recent alert feed',
    enabled: true,
    pinned: false,
    order: 3
  },
  {
    id: 'services_actions_ssl',
    title: 'Key Services, Quick Actions & SSL Tracker',
    description: 'Systemd service status, healthcheck launcher & SSL certificate expiration',
    enabled: true,
    pinned: false,
    order: 4
  }
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  servers,
  containers,
  auditLogs,
  health,
  onSelectServer,
  onOpenTerminal,
  onNavigateTab,
  onTestConnection,
  testingServerId,
  onRefresh,
  isRefreshing = false
}) => {
  const [timeFilter, setTimeFilter] = useState<'15m' | '1h' | '6h' | '24h' | '7d' | '30d'>('1h');
  const [selectedServerId, setSelectedServerId] = useState<number | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [history, setHistory] = useState<ResourceHistoryResponse | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [copiedTokenServerId, setCopiedTokenServerId] = useState<number | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<ResourceHistoryPoint | null>(null);
  const [pollInterval, setPollInterval] = useState<number>(() => {
    const saved = localStorage.getItem('dvh_poll_interval');
    return saved !== null ? Number(saved) : 10;
  });

  // Customizable Dashboard Widgets
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => {
    try {
      const saved = localStorage.getItem('devopshub_dashboard_config');
      if (saved) {
        const parsed: DashboardWidgetConfig[] = JSON.parse(saved);
        const existingIds = new Set(parsed.map((w) => w.id));
        const missing = DEFAULT_DASHBOARD_WIDGETS.filter((w) => !existingIds.has(w.id));
        return [...parsed, ...missing];
      }
    } catch {
      // fallback
    }
    return DEFAULT_DASHBOARD_WIDGETS;
  });

  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [watchdogStatus, setWatchdogStatus] = useState<WatchdogStatusOverview | null>(null);

  const saveWidgets = (newWidgets: DashboardWidgetConfig[]) => {
    setWidgets(newWidgets);
    try {
      localStorage.setItem('devopshub_dashboard_config', JSON.stringify(newWidgets));
    } catch {
      // ignore
    }
  };

  const handleToggleWidget = (id: string) => {
    const updated = widgets.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w));
    saveWidgets(updated);
  };

  const handleTogglePin = (id: string) => {
    const updated = widgets.map((w) => (w.id === id ? { ...w, pinned: !w.pinned } : w));
    saveWidgets(updated);
  };

  const handleMoveWidget = (id: string, direction: 'up' | 'down') => {
    const list = [...widgets].sort((a, b) => a.order - b.order);
    const index = list.findIndex((w) => w.id === id);
    if (index === -1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;

    const reordered = list.map((w, idx) => ({ ...w, order: idx }));
    saveWidgets(reordered);
  };

  const handleApplyPreset = (preset: 'default' | 'sre' | 'minimal' | 'infra') => {
    let next: DashboardWidgetConfig[] = [];
    if (preset === 'default') {
      next = DEFAULT_DASHBOARD_WIDGETS.map((w, idx) => ({ ...w, order: idx, pinned: false, enabled: true }));
    } else if (preset === 'sre') {
      next = [
        { ...DEFAULT_DASHBOARD_WIDGETS[1], order: 0, pinned: true, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[3], order: 1, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[2], order: 2, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[0], order: 3, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[4], order: 4, pinned: false, enabled: true }
      ];
    } else if (preset === 'minimal') {
      next = DEFAULT_DASHBOARD_WIDGETS.map((w) => ({
        ...w,
        enabled: w.id === 'kpi_cards' || w.id === 'servers_alerts',
        pinned: false
      }));
    } else if (preset === 'infra') {
      next = [
        { ...DEFAULT_DASHBOARD_WIDGETS[2], order: 0, pinned: true, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[0], order: 1, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[3], order: 2, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[4], order: 3, pinned: false, enabled: true },
        { ...DEFAULT_DASHBOARD_WIDGETS[1], order: 4, pinned: false, enabled: true }
      ];
    }
    saveWidgets(next);
  };

  const handleResetWidgets = () => {
    saveWidgets(DEFAULT_DASHBOARD_WIDGETS);
  };

  const sortedWidgets = useMemo(() => {
    return [...widgets].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return a.order - b.order;
    });
  }, [widgets]);

  const handleSetPollInterval = (sec: number) => {
    setPollInterval(sec);
    localStorage.setItem('dvh_poll_interval', String(sec));
  };

  // 1. Fetch real dashboard summary and watchdog status
  const fetchSummary = useCallback(async () => {
    setIsLoadingSummary(true);
    try {
      const [data, wd] = await Promise.allSettled([
        api.getDashboardSummary(),
        api.getWatchdogStatus()
      ]);
      if (data.status === 'fulfilled') setSummary(data.value);
      if (wd.status === 'fulfilled') setWatchdogStatus(wd.value);
    } catch (err) {
      console.error('Failed to fetch dashboard summary:', err);
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  // 2. Fetch real resource history for the active time filter and server
  const fetchHistory = useCallback(async (filter: string, srvId?: number | null) => {
    setIsLoadingHistory(true);
    try {
      const data = await api.getResourceHistory(filter, srvId || undefined);
      setHistory(data);
    } catch (err) {
      console.error('Failed to fetch resource history:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    fetchHistory(timeFilter, selectedServerId);
  }, [timeFilter, selectedServerId, fetchHistory]);

  // Dynamic customizable auto-refresh
  useEffect(() => {
    if (pollInterval <= 0) return;
    const timer = setInterval(() => {
      fetchSummary();
      fetchHistory(timeFilter, selectedServerId);
    }, pollInterval * 1000);
    return () => clearInterval(timer);
  }, [fetchSummary, fetchHistory, timeFilter, selectedServerId, pollInterval]);

  // Real data metrics extracted from summary
  const srvStats = summary?.servers || {
    total: servers.length,
    online: servers.filter((s) => s.status === 'online').length,
    offline: servers.filter((s) => s.status !== 'online').length,
    warning: 0,
    unknown: 0,
    availability_percentage: servers.length > 0
      ? Math.round((servers.filter((s) => s.status === 'online').length / servers.length) * 100)
      : 100
  };

  const resStats = summary?.resources || {
    avg_cpu_percent: 0.0,
    avg_ram_percent: 0.0,
    avg_disk_percent: 0.0,
    total_ram_gb: 0.0,
    used_ram_gb: 0.0,
    available_ram_gb: 0.0,
    total_disk_gb: 0.0,
    used_disk_gb: 0.0,
    available_disk_gb: 0.0,
    net_in_kbps: 0.0,
    net_out_kbps: 0.0,
    load_1m_avg: 0.0
  };

  const infraHealth = summary?.infrastructure_health || {
    score_percent: 100,
    status_label: 'Healthy' as const,
    servers_online: srvStats.online,
    servers_total: srvStats.total,
    sites_up: 0,
    sites_total: 0,
    ssl_valid: 0,
    ssl_total: 0,
    docker_running: 0,
    docker_total: 0,
    endpoints_ok: 0,
    endpoints_total: 0
  };

  const serverRows = summary?.server_rows || servers.map((s) => ({
    id: s.id,
    name: s.name,
    ip_address: s.ip_address,
    ssh_port: s.ssh_port,
    status: s.status,
    status_message: s.status_message,
    os_info: s.os_info,
    cpu_percent: s.last_cpu_percent,
    ram_percent: s.last_ram_percent,
    disk_percent: s.last_disk_percent,
    uptime_seconds: s.uptime_seconds,
    agent_token: s.agent_token,
    last_heartbeat_at: s.last_heartbeat_at,
    has_credential: s.has_credential
  }));

  const recentAlerts = summary?.recent_alerts || [];
  const keyServices = summary?.key_services || [];
  const sslSummary = summary?.ssl_summary || { total: 0, valid: 0, expiring_soon: 0 };

  // Format relative timestamp
  const formatRelativeTime = (isoString?: string | null) => {
    if (!isoString) return 'Never';
    try {
      const date = new Date(isoString);
      const diffMs = Date.now() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins === 1) return '1m ago';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours === 1) return '1h ago';
      if (diffHours < 24) return `${diffHours}h ago`;
      return `${Math.floor(diffHours / 24)}d ago`;
    } catch {
      return 'Recently';
    }
  };

  // Format uptime duration
  const formatUptimeDuration = (seconds?: number | null) => {
    if (!seconds || seconds <= 0) return '—';
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${mins}m`;
    return `${mins}m`;
  };

  // Copy agent install command to clipboard
  const handleCopyInstallCmd = async (serverId: number) => {
    try {
      const res = await api.getAgentInstallCommand(serverId);
      await navigator.clipboard.writeText(res.install_command);
      setCopiedTokenServerId(serverId);
      setTimeout(() => setCopiedTokenServerId(null), 3000);
    } catch (err) {
      console.error('Failed to get install command:', err);
    }
  };

  // Manual Health Check
  const handleRunHealthCheck = () => {
    if (onRefresh) onRefresh();
    fetchSummary();
    fetchHistory(timeFilter, selectedServerId);
    servers.forEach((s) => onTestConnection(s.id));
  };

  // Open SSH Terminal on first online server
  const handleOpenAnySsh = () => {
    const firstOnline = servers.find((s) => s.status === 'online');
    if (firstOnline) onOpenTerminal(firstOnline);
    else if (servers.length > 0) onOpenTerminal(servers[0]);
    else onNavigateTab('servers');
  };

  // Dynamic SVG Area Chart Curves based on history.points
  const chartPoints = history?.points || [];
  const svgWidth = 500;
  const svgHeight = 160;
  const paddingX = 40;
  const paddingYTop = 15;
  const paddingYBottom = 15;
  const graphW = svgWidth - paddingX - 10;
  const graphH = svgHeight - paddingYTop - paddingYBottom;

  const getCoord = (index: number, total: number, value: number) => {
    const x = paddingX + (index / Math.max(1, total - 1)) * graphW;
    const clampedVal = Math.max(0, Math.min(100, value));
    const y = paddingYTop + (1.0 - clampedVal / 100.0) * graphH;
    return { x, y };
  };

  // Generate SVG path strings for CPU, RAM, Disk
  const generatePaths = (key: 'cpu_percent' | 'ram_percent' | 'disk_percent') => {
    if (chartPoints.length === 0) {
      return { line: '', area: '' };
    }
    const coords = chartPoints.map((pt, i) => getCoord(i, chartPoints.length, pt[key]));
    if (coords.length === 1) {
      const { x, y } = coords[0];
      return {
        line: `M ${paddingX} ${y} L ${svgWidth - 10} ${y}`,
        area: `M ${paddingX} ${y} L ${svgWidth - 10} ${y} L ${svgWidth - 10} ${svgHeight - paddingYBottom} L ${paddingX} ${svgHeight - paddingYBottom} Z`
      };
    }

    let line = `M ${coords[0].x} ${coords[0].y}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i === 0 ? 0 : i - 1];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[i + 2] || p2;

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      line += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
    }

    const lastX = coords[coords.length - 1].x;
    const baseY = svgHeight - paddingYBottom;
    const area = `${line} L ${lastX} ${baseY} L ${coords[0].x} ${baseY} Z`;
    return { line, area };
  };

  const cpuPaths = useMemo(() => generatePaths('cpu_percent'), [chartPoints]);
  const ramPaths = useMemo(() => generatePaths('ram_percent'), [chartPoints]);
  const diskPaths = useMemo(() => generatePaths('disk_percent'), [chartPoints]);

  const activeServer = selectedServerId ? servers.find((s) => s.id === selectedServerId) : null;
  const currentDisplayCpu = activeServer ? (activeServer.last_cpu_percent ?? 0) : resStats.avg_cpu_percent;
  const currentDisplayRam = activeServer ? (activeServer.last_ram_percent ?? 0) : resStats.avg_ram_percent;
  const currentDisplayDisk = activeServer ? (activeServer.last_disk_percent ?? 0) : resStats.avg_disk_percent;

  // 1. KPI Metric Cards
  const renderKpiCards = (isPinned: boolean) => (
    <div className="relative">
      {isPinned && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Pin className="w-2.5 h-2.5" /> Pinned: KPI Metric Counters
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* 1. Total Servers */}
        <div
          onClick={() => onNavigateTab('servers')}
          className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-blue-500/50 cursor-pointer transition"
          title="View all registered servers"
        >
          <div className="flex items-start justify-between">
            <div className="p-2.5 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/20 group-hover:bg-blue-600/30 transition">
              <ServerIcon className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-white tracking-tight">{srvStats.total}</div>
              <div className="text-xs text-slate-400">Total Servers</div>
              <div className="text-[11px] text-emerald-400 font-medium mt-0.5 flex items-center justify-end gap-0.5">
                <span>&uarr;</span> {srvStats.online} Online
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="blueSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,24 C20,28 35,16 60,20 C85,24 100,10 120,14 L120,32 L0,32 Z" fill="url(#blueSpark)" />
              <path d="M0,24 C20,28 35,16 60,20 C85,24 100,10 120,14" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* 2. Online Servers */}
        <div
          onClick={() => onNavigateTab('servers')}
          className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-emerald-500/50 cursor-pointer transition"
          title="Filter online healthy servers"
        >
          <div className="flex items-start justify-between">
            <div className="p-2.5 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/20 group-hover:bg-emerald-600/30 transition">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-white tracking-tight">{srvStats.online}</div>
              <div className="text-xs text-slate-400">Online Servers</div>
              <div className="text-[11px] text-emerald-400 font-medium mt-0.5">
                {srvStats.availability_percentage}% Healthy
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="emeraldSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,22 C25,26 40,12 65,18 C90,22 105,8 120,12 L120,32 L0,32 Z" fill="url(#emeraldSpark)" />
              <path d="M0,22 C25,26 40,12 65,18 C90,22 105,8 120,12" fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* 3. Offline Server */}
        <div
          onClick={() => onNavigateTab('servers')}
          className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-rose-500/50 cursor-pointer transition"
          title="Inspect offline or unreachable hosts"
        >
          <div className="flex items-start justify-between">
            <div className={`p-2.5 rounded-xl border ${srvStats.offline > 0 ? 'bg-rose-600/20 text-rose-400 border-rose-500/20' : 'bg-[#172033] text-slate-400 border-[#263449]'}`}>
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className={`text-2xl font-bold tracking-tight ${srvStats.offline > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                {srvStats.offline}
              </div>
              <div className="text-xs text-slate-400">Offline Server</div>
              <div className={`text-[11px] font-medium mt-0.5 ${srvStats.offline > 0 ? 'text-rose-400' : 'text-slate-500'}`}>
                {srvStats.total > 0 ? Math.round((srvStats.offline / srvStats.total) * 100) : 0}% Down
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="roseSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,28 C30,26 50,22 75,25 C95,27 110,18 120,20 L120,32 L0,32 Z" fill="url(#roseSpark)" />
              <path d="M0,28 C30,26 50,22 75,25 C95,27 110,18 120,20" fill="none" stroke={srvStats.offline > 0 ? '#f43f5e' : '#475569'} strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* 4. Avg CPU Usage */}
        <div className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-[#38BDF8]/50 transition">
          <div className="flex items-start justify-between">
            <div className="p-2.5 rounded-xl bg-[#38BDF8]/10 text-[#38BDF8] border border-[#38BDF8]/20">
              <Cpu className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-white tracking-tight">{resStats.avg_cpu_percent}%</div>
              <div className="text-xs text-slate-400">Avg CPU Usage</div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                Load: {resStats.load_1m_avg}
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="cpuSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,20 C25,16 45,26 70,18 C90,12 105,24 120,16 L120,32 L0,32 Z" fill="url(#cpuSpark)" />
              <path d="M0,20 C25,16 45,26 70,18 C90,12 105,24 120,16" fill="none" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* 5. Avg Memory (RAM) */}
        <div className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-[#A78BFA]/50 transition">
          <div className="flex items-start justify-between">
            <div className="p-2.5 rounded-xl bg-[#A78BFA]/10 text-[#A78BFA] border border-[#A78BFA]/20">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-white tracking-tight">{resStats.avg_ram_percent}%</div>
              <div className="text-xs text-slate-400">Avg Memory</div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5" title="Used / Total RAM in cluster">
                {resStats.used_ram_gb}G / {resStats.total_ram_gb}G
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="ramSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,18 C30,22 50,14 75,20 C95,24 110,12 120,14 L120,32 L0,32 Z" fill="url(#ramSpark)" />
              <path d="M0,18 C30,22 50,14 75,20 C95,24 110,12 120,14" fill="none" stroke="#A78BFA" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>

        {/* 6. Avg Disk Storage Usage */}
        <div className="bg-[#111827] border border-[#263449] rounded-2xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group hover:border-[#22D3EE]/50 transition">
          <div className="flex items-start justify-between">
            <div className="p-2.5 rounded-xl bg-[#22D3EE]/10 text-[#22D3EE] border border-[#22D3EE]/20">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="text-right">
              <div className="text-2xl font-bold text-white tracking-tight">{resStats.avg_disk_percent}%</div>
              <div className="text-xs text-slate-400">Avg Disk Storage</div>
              <div className="text-[11px] text-slate-400 font-medium mt-0.5" title="Used / Total Storage Pool">
                {resStats.used_disk_gb}G / {resStats.total_disk_gb}G
              </div>
            </div>
          </div>
          <div className="mt-3 -mx-4 -mb-4 overflow-hidden rounded-b-2xl">
            <svg className="w-full h-9" viewBox="0 0 120 32" preserveAspectRatio="none">
              <defs>
                <linearGradient id="diskSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,24 C20,18 40,24 65,16 C90,12 105,20 120,15 L120,32 L0,32 Z" fill="url(#diskSpark)" />
              <path d="M0,24 C20,18 40,24 65,16 C90,12 105,20 120,15" fill="none" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );

  // 2. Self-Healing & Service Watchdog
  const renderWatchdogWidget = (isPinned: boolean) => {
    const isEnabled = watchdogStatus?.is_enabled ?? true;
    const activeRules = watchdogStatus?.active_rules ?? 0;
    const totalRules = watchdogStatus?.total_rules ?? 0;
    const healthyRecov = watchdogStatus?.healthy_recoveries ?? 0;
    const incidents = watchdogStatus?.incidents_today ?? 0;
    const successRate = incidents > 0 ? Math.round((healthyRecov / incidents) * 100) : 100;

    return (
      <div className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm relative overflow-hidden group hover:border-amber-500/30 transition">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white tracking-tight">Self-Healing & Service Watchdog</h3>
                {isPinned && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1">
                    <Pin className="w-2.5 h-2.5" /> Pinned
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Automated crash detection, auto-restart triggers & service health remediation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${isEnabled
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-[#172033] text-slate-400 border-[#263449]'
                }`}
            >
              <span className={`w-2 h-2 rounded-full ${isEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
              <span>{isEnabled ? 'Auto-Recovery Active' : 'Engine Inactive'}</span>
            </span>
            <button
              onClick={() => onNavigateTab('watchdog')}
              className="flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 text-xs font-semibold transition cursor-pointer"
            >
              <span>Manage Rules</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-[#172033] border border-[#263449]">
            <div className="text-xs text-slate-400">Active Rules</div>
            <div className="text-xl font-bold text-white tracking-tight mt-0.5">
              {activeRules} <span className="text-xs font-normal text-slate-500">/ {totalRules} total</span>
            </div>
            <div className="text-[11px] text-emerald-400 mt-1">Continuous health checks</div>
          </div>

          <div className="p-3 rounded-xl bg-[#172033] border border-[#263449]">
            <div className="text-xs text-slate-400">Incidents Today</div>
            <div className="text-xl font-bold text-amber-400 tracking-tight mt-0.5">{incidents}</div>
            <div className="text-[11px] text-slate-400 mt-1">Automatic restart triggers</div>
          </div>

          <div className="p-3 rounded-xl bg-[#172033] border border-[#263449]">
            <div className="text-xs text-slate-400">Healthy Recoveries</div>
            <div className="text-xl font-bold text-emerald-400 tracking-tight mt-0.5">{healthyRecov}</div>
            <div className="text-[11px] text-emerald-400 mt-1">Services auto-restored</div>
          </div>

          <div className="p-3 rounded-xl bg-[#172033] border border-[#263449]">
            <div className="text-xs text-slate-400">Recovery Rate</div>
            <div className="text-xl font-bold text-purple-400 tracking-tight mt-0.5">{successRate}%</div>
            <div className="text-[11px] text-purple-300 mt-1">Zero-downtime target</div>
          </div>
        </div>
      </div>
    );
  };

  // 3. Infrastructure Health & Resource Utilization
  const renderInfraHealthAndResources = (isPinned: boolean) => (
    <div className="relative">
      {isPinned && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Pin className="w-2.5 h-2.5" /> Pinned: Infrastructure Health & Telemetry Timeline
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Infrastructure Health (Real Composite Donut + Checklist) */}
        <div className="lg:col-span-5 bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm relative overflow-hidden flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400">
                  <Activity className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold text-white tracking-tight">Infrastructure Health</h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                {infraHealth.status_label} Status
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              {/* Radial Donut Gauge */}
              <div className="relative w-36 h-36 flex items-center justify-center shrink-0">
                <svg className="w-36 h-36 -rotate-90 transform" viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="48" stroke="#1e293b" strokeWidth="10" fill="transparent" />
                  <circle
                    cx="60"
                    cy="60"
                    r="48"
                    stroke={infraHealth.score_percent >= 80 ? '#10b981' : infraHealth.score_percent >= 50 ? '#f59e0b' : '#ef4444'}
                    strokeWidth="10"
                    fill="transparent"
                    strokeDasharray="301.59"
                    strokeDashoffset={301.59 * (1 - infraHealth.score_percent / 100)}
                    strokeLinecap="round"
                    className="transition-all duration-1000 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-3xl font-extrabold text-white tracking-tight">{infraHealth.score_percent}%</span>
                  <span
                    className={`text-xs font-semibold uppercase tracking-wider ${infraHealth.score_percent >= 80 ? 'text-emerald-400' : infraHealth.score_percent >= 50 ? 'text-amber-400' : 'text-rose-400'
                      }`}
                  >
                    {infraHealth.status_label}
                  </span>
                </div>
              </div>

              {/* Checklist Breakdown */}
              <div className="flex-1 w-full space-y-2.5 text-xs">
                {/* Servers Online */}
                <div
                  onClick={() => onNavigateTab('servers')}
                  className="flex items-center justify-between hover:text-white cursor-pointer transition"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <CheckCircle className={`w-3.5 h-3.5 ${infraHealth.servers_online === infraHealth.servers_total && infraHealth.servers_total > 0 ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span>Servers Online</span>
                  </span>
                  <span className="font-semibold text-white font-mono">
                    {infraHealth.servers_online} / {infraHealth.servers_total}
                  </span>
                </div>

                {/* Sites Up */}
                <div
                  onClick={() => onNavigateTab('sites')}
                  className="flex items-center justify-between hover:text-white cursor-pointer transition"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <CheckCircle className={`w-3.5 h-3.5 ${infraHealth.sites_up === infraHealth.sites_total && infraHealth.sites_total > 0 ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span>Sites Up</span>
                  </span>
                  <span className="font-semibold text-white font-mono">
                    {infraHealth.sites_up} / {infraHealth.sites_total}
                  </span>
                </div>

                {/* SSL Valid */}
                <div
                  onClick={() => onNavigateTab('ssl')}
                  className="flex items-center justify-between hover:text-white cursor-pointer transition"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <CheckCircle className={`w-3.5 h-3.5 ${infraHealth.ssl_valid === infraHealth.ssl_total && infraHealth.ssl_total > 0 ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span>SSL Valid</span>
                  </span>
                  <span className="font-semibold text-white font-mono">
                    {infraHealth.ssl_valid} / {infraHealth.ssl_total}
                  </span>
                </div>

                {/* Docker Containers */}
                <div
                  onClick={() => onNavigateTab('docker')}
                  className="flex items-center justify-between hover:text-white cursor-pointer transition"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    {infraHealth.docker_running === infraHealth.docker_total && infraHealth.docker_total > 0 ? (
                      <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    <span>Docker Running</span>
                  </span>
                  <span className="font-semibold text-white font-mono">
                    {infraHealth.docker_running} / {infraHealth.docker_total}
                  </span>
                </div>

                {/* Endpoints Active */}
                <div
                  onClick={() => onNavigateTab('sites')}
                  className="flex items-center justify-between hover:text-white cursor-pointer transition"
                >
                  <span className="flex items-center gap-2 text-slate-300">
                    <CheckCircle className={`w-3.5 h-3.5 ${infraHealth.endpoints_ok === infraHealth.endpoints_total && infraHealth.endpoints_total > 0 ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span>Endpoints Active</span>
                  </span>
                  <span className="font-semibold text-white font-mono">
                    {infraHealth.endpoints_ok} / {infraHealth.endpoints_total}
                  </span>
                </div>

                {/* CI/CD Pipelines */}
                {(infraHealth as any).pipelines_total !== undefined && (infraHealth as any).pipelines_total > 0 && (
                  <div
                    onClick={() => onNavigateTab('pipelines')}
                    className="flex items-center justify-between hover:text-white cursor-pointer transition"
                  >
                    <span className="flex items-center gap-2 text-slate-300">
                      <GitBranch className={`w-3.5 h-3.5 ${(infraHealth as any).pipelines_passing === (infraHealth as any).pipelines_total ? 'text-emerald-400' : 'text-blue-400'}`} />
                      <span>Pipelines Passing</span>
                    </span>
                    <span className="font-semibold text-white font-mono">
                      {(infraHealth as any).pipelines_passing} / {(infraHealth as any).pipelines_total}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Glowing bottom green wave */}
          <div className="mt-4 -mx-5 -mb-5 overflow-hidden">
            <svg className="w-full h-10" viewBox="0 0 300 40" preserveAspectRatio="none">
              <defs>
                <linearGradient id="healthWaveGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <path d="M0,28 Q75,10 150,28 T300,20 L300,40 L0,40 Z" fill="url(#healthWaveGrad)" />
              <path d="M0,28 Q75,10 150,28 T300,20" fill="none" stroke="#10b981" strokeWidth="2" />
            </svg>
          </div>
        </div>

        {/* Right: Real Resource Utilization History Graph */}
        <div className="lg:col-span-7 bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            {/* Header + Server Selector + Time Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-[#3B82F6]/10 text-[#38BDF8]">
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white tracking-tight flex items-center gap-2">
                    <span>Resource Utilization Overview</span>
                    {isLoadingHistory && <RefreshCw className="w-3 h-3 text-slate-500 animate-spin" />}
                  </h3>
                  <p className="text-[11px] text-[#94A3B8]">
                    Live CPU, RAM & Disk telemetry across registered servers
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Registered Server Selector Dropdown */}
                <select
                  value={selectedServerId ?? ''}
                  onChange={(e) => setSelectedServerId(e.target.value ? Number(e.target.value) : null)}
                  className="px-2.5 py-1 bg-[#0F172A] border border-[#263449] rounded-lg text-xs font-medium text-[#94A3B8] hover:text-white focus:outline-none focus:border-[#3B82F6] cursor-pointer"
                  title="Filter resource utilization by registered server"
                >
                  <option value="">All Registered Servers ({servers.length})</option>
                  {servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.ip_address})
                    </option>
                  ))}
                </select>

                {/* Real Time Filter Buttons: 15m, 1h, 6h, 24h, 7d, 30d */}
                <div className="flex items-center bg-[#0F172A] border border-[#263449] rounded-lg p-0.5 text-xs">
                  {(['15m', '1h', '6h', '24h', '7d', '30d'] as const).map((filter) => (
                    <button
                      key={filter}
                      onClick={() => setTimeFilter(filter)}
                      className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${timeFilter === filter
                        ? 'bg-[#3B82F6] text-white shadow-sm font-semibold'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                    >
                      {filter}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Legend: CPU, RAM (Memory), Disk */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8] mb-4 pl-1">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#38BDF8]" />
                <span className="text-[#94A3B8]">
                  CPU: <span className="font-mono text-[#F8FAFC] font-semibold">{hoveredPoint ? `${hoveredPoint.cpu_percent}%` : `${currentDisplayCpu}%`}</span>
                </span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#A78BFA]" />
                <span className="text-[#94A3B8]">
                  RAM (Memory): <span className="font-mono text-[#F8FAFC] font-semibold">{hoveredPoint ? `${hoveredPoint.ram_percent}%` : `${currentDisplayRam}%`}</span>
                </span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#22D3EE]" />
                <span className="text-[#94A3B8]">
                  Disk: <span className="font-mono text-[#F8FAFC] font-semibold">{hoveredPoint ? `${hoveredPoint.disk_percent}%` : `${currentDisplayDisk}%`}</span>
                </span>
              </span>
              {hoveredPoint ? (
                <span className="ml-auto font-mono text-[11px] text-[#22D3EE]">
                  [{hoveredPoint.label}]
                </span>
              ) : (
                <span className="ml-auto text-[11px] text-[#64748B] font-mono">
                  {selectedServerId
                    ? activeServer?.name || 'Selected Server'
                    : `Cluster Average (${servers.filter((s) => s.status === 'online').length}/${servers.length} Online)`}
                </span>
              )}
            </div>

            {/* Multi-Line Area Graph plotting CPU, RAM & Disk */}
            <div className="relative w-full h-48 select-none">
              <svg className="w-full h-full" viewBox="0 0 500 160" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="diskArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.18" />
                    <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="memArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.2" />
                    <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="cpuArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.25" />
                    <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Guide Lines */}
                {[15, 47, 80, 112, 145].map((y, i) => (
                  <line
                    key={i}
                    x1="40"
                    y1={y}
                    x2="495"
                    y2={y}
                    stroke="#263449"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />
                ))}

                {/* Y-Axis Labels */}
                <text x="32" y="19" fill="#64748B" fontSize="10" textAnchor="end">100%</text>
                <text x="32" y="51" fill="#64748B" fontSize="10" textAnchor="end">75%</text>
                <text x="32" y="84" fill="#64748B" fontSize="10" textAnchor="end">50%</text>
                <text x="32" y="116" fill="#64748B" fontSize="10" textAnchor="end">25%</text>
                <text x="32" y="149" fill="#64748B" fontSize="10" textAnchor="end">0%</text>

                {/* 1. DISK CURVE */}
                {diskPaths.area && <path d={diskPaths.area} fill="url(#diskArea)" />}
                {diskPaths.line && <path d={diskPaths.line} fill="none" stroke="#22D3EE" strokeWidth="2" strokeLinecap="round" />}

                {/* 2. MEMORY (RAM) CURVE */}
                {ramPaths.area && <path d={ramPaths.area} fill="url(#memArea)" />}
                {ramPaths.line && <path d={ramPaths.line} fill="none" stroke="#A78BFA" strokeWidth="2.5" strokeLinecap="round" />}

                {/* 3. CPU CURVE */}
                {cpuPaths.area && <path d={cpuPaths.area} fill="url(#cpuArea)" />}
                {cpuPaths.line && <path d={cpuPaths.line} fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />}

                {/* Interactive Points on Hover */}
                {chartPoints.map((pt, i) => {
                  const cpuCoord = getCoord(i, chartPoints.length, pt.cpu_percent);
                  const ramCoord = getCoord(i, chartPoints.length, pt.ram_percent);
                  const diskCoord = getCoord(i, chartPoints.length, pt.disk_percent);
                  return (
                    <g key={i}>
                      {/* Disk Point */}
                      <circle
                        cx={diskCoord.x}
                        cy={diskCoord.y}
                        r="3"
                        className="cursor-pointer transition-all"
                        fill="#22D3EE"
                        onMouseEnter={() => setHoveredPoint(pt)}
                        onMouseLeave={() => setHoveredPoint(null)}
                      />
                      {/* CPU Point */}
                      <circle
                        cx={cpuCoord.x}
                        cy={cpuCoord.y}
                        r="3.5"
                        className="cursor-pointer transition-all"
                        fill="#38BDF8"
                        onMouseEnter={() => setHoveredPoint(pt)}
                        onMouseLeave={() => setHoveredPoint(null)}
                      />
                      {/* RAM Point */}
                      <circle
                        cx={ramCoord.x}
                        cy={ramCoord.y}
                        r="3.5"
                        className="cursor-pointer transition-all"
                        fill="#A78BFA"
                        onMouseEnter={() => setHoveredPoint(pt)}
                        onMouseLeave={() => setHoveredPoint(null)}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* X-Axis Real Labels from History */}
              <div className="flex justify-between pl-10 pr-2 text-[10px] text-slate-500 font-mono mt-1">
                {chartPoints.length > 0 ? (
                  <>
                    <span>{chartPoints[0].label}</span>
                    {chartPoints.length > 4 && <span>{chartPoints[Math.floor(chartPoints.length / 4)].label}</span>}
                    {chartPoints.length > 2 && <span>{chartPoints[Math.floor(chartPoints.length / 2)].label}</span>}
                    {chartPoints.length > 4 && <span>{chartPoints[Math.floor((chartPoints.length * 3) / 4)].label}</span>}
                    <span>{chartPoints[chartPoints.length - 1].label}</span>
                  </>
                ) : (
                  <span>Gathering time-series telemetry...</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // 4. Servers Overview & Live Alerts
  const renderServersAndAlerts = (isPinned: boolean) => (
    <div className="relative">
      {isPinned && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Pin className="w-2.5 h-2.5" /> Pinned: Servers Overview & Live Alerts
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Real Servers Overview Table */}
        <div className="lg:col-span-7 bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
                <ServerIcon className="w-4 h-4" />
              </div>
              <h3 className="text-base font-semibold text-white tracking-tight">Servers Overview</h3>
              <span className="text-xs text-slate-400 font-mono">({serverRows.length} registered)</span>
            </div>
            <button
              onClick={() => onNavigateTab('servers')}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
            >
              <span>Manage Servers</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-[#263449] text-[11px] font-medium uppercase tracking-wider">
                <tr>
                  <th className="pb-3 font-medium">Server</th>
                  <th className="pb-3 font-medium">Status</th>
                  <th className="pb-3 font-medium">CPU</th>
                  <th className="pb-3 font-medium">Memory</th>
                  <th className="pb-3 font-medium">Disk</th>
                  <th className="pb-3 font-medium">Uptime</th>
                  <th className="pb-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-slate-300">
                {serverRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No Linux servers registered yet. Click &quot;Manage Servers&quot; to add your first node.
                    </td>
                  </tr>
                ) : (
                  serverRows.map((srv) => {
                    const isOnline = srv.status === 'online';
                    const isTesting = testingServerId === srv.id;
                    const cpuStr = isOnline && srv.cpu_percent !== null && srv.cpu_percent !== undefined
                      ? `${srv.cpu_percent.toFixed(1)}%`
                      : 'N/A';
                    const ramStr = isOnline && srv.ram_percent !== null && srv.ram_percent !== undefined
                      ? `${srv.ram_percent.toFixed(1)}%`
                      : 'N/A';
                    const diskStr = isOnline && srv.disk_percent !== null && srv.disk_percent !== undefined
                      ? `${srv.disk_percent.toFixed(1)}%`
                      : 'N/A';
                    const uptimeStr = isOnline ? formatUptimeDuration(srv.uptime_seconds) : '—';
                    const isCopied = copiedTokenServerId === srv.id;

                    const rawServerObj = servers.find((s) => s.id === srv.id);

                    return (
                      <tr key={srv.id} className="hover:bg-slate-800/30 transition">
                        {/* Name & IP */}
                        <td className="py-3 font-medium text-white">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full ${isOnline
                                ? 'bg-emerald-400 ring-2 ring-emerald-500/20'
                                : 'bg-rose-500 ring-2 ring-rose-500/20'
                                }`}
                            />
                            <span className="font-mono text-xs">{srv.name}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 font-mono ml-4">
                            {srv.ip_address}:{srv.ssh_port}
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${isOnline
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              }`}
                          >
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                        </td>

                        {/* CPU */}
                        <td className="py-3 font-mono text-slate-300">{cpuStr}</td>

                        {/* Memory */}
                        <td className="py-3 font-mono text-slate-300">{ramStr}</td>

                        {/* Disk */}
                        <td className="py-3 font-mono text-slate-300">{diskStr}</td>

                        {/* Uptime */}
                        <td className="py-3 font-mono text-slate-400">{uptimeStr}</td>

                        {/* Actions: Terminal, Chart, Agent Install Command */}
                        <td className="py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Copy Agent Install Command */}
                            <button
                              onClick={() => handleCopyInstallCmd(srv.id)}
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title={isCopied ? 'Command copied to clipboard!' : 'Copy one-line agent install command for this node'}
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-cyan-400" />}
                            </button>

                            {/* Direct Web SSH Terminal */}
                            <button
                              onClick={() => {
                                if (rawServerObj) onOpenTerminal(rawServerObj);
                                else onNavigateTab('servers');
                              }}
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title="Open Direct Web SSH Terminal"
                            >
                              <Terminal className="w-3.5 h-3.5" />
                            </button>

                            {/* Telemetry Modal */}
                            <button
                              onClick={() => {
                                if (rawServerObj) onSelectServer(rawServerObj);
                                else onNavigateTab('servers');
                              }}
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                              title="View Telemetry Metrics"
                            >
                              <BarChart3 className="w-3.5 h-3.5" />
                            </button>

                            {/* Connectivity Test */}
                            <button
                              onClick={() => onTestConnection(srv.id)}
                              disabled={isTesting}
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition disabled:opacity-50"
                              title="Test Connectivity"
                            >
                              <MoreHorizontal className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Real Recent Alerts */}
        <div className="lg:col-span-5 bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-rose-500/10 text-rose-400">
                <Bell className="w-4 h-4" />
              </div>
              <h3 className="text-base font-semibold text-white tracking-tight">Recent Alerts</h3>
              <span className="text-xs text-slate-400 font-mono">({recentAlerts.length} recorded)</span>
            </div>
            <button
              onClick={() => onNavigateTab('alerts')}
              className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {recentAlerts.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs flex flex-col items-center gap-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400/60" />
                <span>All systems normal. No active or recent alert triggers recorded.</span>
              </div>
            ) : (
              recentAlerts.map((al) => {
                const levelUpper = (al.level || 'INFO').toUpperCase();
                const isCritical = levelUpper === 'CRITICAL';
                const isWarning = levelUpper === 'WARNING';
                const isResolved = al.is_resolved;

                return (
                  <div
                    key={al.id}
                    onClick={() => onNavigateTab('alerts')}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#172033] border border-[#263449] text-xs hover:border-[#3B82F6]/50 hover:bg-[#1E293B] cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2.5 truncate min-w-0 pr-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${isResolved
                          ? 'bg-emerald-500'
                          : isCritical
                            ? 'bg-rose-500'
                            : isWarning
                              ? 'bg-amber-500'
                              : 'bg-blue-500'
                          }`}
                      />
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wider shrink-0 border ${isResolved
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : isCritical
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            : isWarning
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                          }`}
                      >
                        {isResolved ? 'RESOLVED' : levelUpper}
                      </span>
                      <span className="text-slate-200 font-medium truncate" title={al.message}>
                        {al.message}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0 font-mono">
                      {formatRelativeTime(al.created_at)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // 5. Key Services, Quick Actions & SSL Certificate Monitor
  const renderServicesActionsSsl = (isPinned: boolean) => (
    <div className="relative">
      {isPinned && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1">
            <Pin className="w-2.5 h-2.5" /> Pinned: Key Services, Quick Actions & SSL Tracker
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 1. Key Services Status */}
        <div
          onClick={() => onNavigateTab('servers')}
          className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm flex flex-col justify-between group hover:border-[#3B82F6]/40 transition cursor-pointer"
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400">
                  <Settings className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold text-white tracking-tight">Key Services Status</h3>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateTab('servers');
                }}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
              >
                <span>Servers & Services</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 5 Services Row */}
            <div className="grid grid-cols-5 gap-2 text-center pt-2">
              {/* Nginx */}
              <div className="flex flex-col items-center p-2 rounded-xl bg-[#172033] border border-[#263449] hover:bg-[#1E293B] transition">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-sm mb-1.5">
                  N
                </div>
                <span className="text-xs font-semibold text-white">Nginx</span>
                <span className="text-[10px] text-emerald-400 font-medium mt-0.5">Running</span>
              </div>

              {/* Apache */}
              <div className="flex flex-col items-center p-2 rounded-xl bg-[#172033] border border-[#263449] hover:bg-[#1E293B] transition">
                <div className="w-9 h-9 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center justify-center mb-1.5">
                  <Flame className="w-5 h-5" />
                </div>
                <span className="text-xs font-semibold text-white">Apache</span>
                <span className="text-[10px] text-emerald-400 font-medium mt-0.5">Running</span>
              </div>

              {/* MySQL */}
              <div className="flex flex-col items-center p-2 rounded-xl bg-[#172033] border border-[#263449] hover:bg-[#1E293B] transition">
                <div className="w-9 h-9 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center mb-1.5">
                  <Database className="w-5 h-5" />
                </div>
                <span className="text-xs font-semibold text-white">MySQL</span>
                <span className="text-[10px] text-emerald-400 font-medium mt-0.5">Running</span>
              </div>

              {/* Docker */}
              <div className="flex flex-col items-center p-2 rounded-xl bg-[#172033] border border-[#263449] hover:bg-[#1E293B] transition">
                <div className="w-9 h-9 rounded-lg bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 flex items-center justify-center mb-1.5">
                  <Boxes className="w-5 h-5" />
                </div>
                <span className="text-xs font-semibold text-white">Docker</span>
                <span className="text-[10px] text-emerald-400 font-medium mt-0.5">
                  {(summary?.docker_summary?.running_containers ?? 0) > 0 ? 'Running' : 'Idle'}
                </span>
              </div>

              {/* Kubernetes */}
              <div className="flex flex-col items-center p-2 rounded-xl bg-[#172033] border border-[#263449] hover:bg-[#1E293B] transition">
                <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center font-bold text-sm mb-1.5">
                  ☸
                </div>
                <span className="text-xs font-semibold text-white">Kubernetes</span>
                <span className="text-[10px] text-emerald-400 font-medium mt-0.5">Healthy</span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Quick Actions */}
        <div className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
              <Zap className="w-4 h-4" />
            </div>
            <h3 className="text-base font-semibold text-white tracking-tight">Quick Actions</h3>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              onClick={handleRunHealthCheck}
              disabled={isLoadingSummary || isRefreshing}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#172033] hover:bg-[#1E293B] text-blue-400 border border-[#263449] text-xs font-semibold transition"
            >
              <Play className={`w-4 h-4 shrink-0 text-blue-400 ${isLoadingSummary || isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isLoadingSummary || isRefreshing ? 'Checking...' : 'Run Health Check'}</span>
            </button>

            <button
              onClick={() => onNavigateTab('logs')}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#172033] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#263449] text-xs font-semibold transition"
            >
              <FileText className="w-4 h-4 shrink-0 text-cyan-400" />
              <span>View Logs</span>
            </button>

            <button
              onClick={() => onNavigateTab('servers')}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#172033] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#263449] text-xs font-semibold transition"
            >
              <ServerIcon className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>Manage Server</span>
            </button>

            <button
              onClick={handleOpenAnySsh}
              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#172033] hover:bg-[#1E293B] text-[#F8FAFC] border border-[#263449] text-xs font-semibold transition"
            >
              <Terminal className="w-4 h-4 shrink-0 text-purple-400" />
              <span>Open SSH</span>
            </button>
          </div>
        </div>

        {/* 3. Real SSL Certificate Monitor */}
        <div
          onClick={() => onNavigateTab('ssl')}
          className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm flex flex-col justify-between group hover:border-[#3B82F6]/40 cursor-pointer transition"
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-base font-semibold text-white tracking-tight">SSL Certificate Monitor</h3>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateTab('ssl');
                }}
                className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              {/* Left: Shield + Valid count */}
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">
                  <ShieldCheck className="w-7 h-7" />
                </div>
                <div>
                  <div className="text-lg font-bold text-white tracking-tight">
                    <span className="text-emerald-400">{sslSummary.valid}</span> Valid
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {sslSummary.expiring_soon > 0 ? `${sslSummary.expiring_soon} Expiring Soon` : '0 Expiring Soon'}
                  </div>
                </div>
              </div>

              {/* Right: Next Expiry from real certs */}
              <div className="text-right">
                <div className="text-xs text-slate-400">Next Expiry</div>
                <div className="text-sm font-bold text-white tracking-tight">
                  {sslSummary.next_expiry_date
                    ? formatISTDate(sslSummary.next_expiry_date)
                    : (sslSummary.total > 0 ? 'All Valid' : 'No Certs Tracked')}
                </div>
                <div className="text-xs text-cyan-400 font-medium">
                  {sslSummary.next_expiry_days !== null && sslSummary.next_expiry_days !== undefined
                    ? `in ${sslSummary.next_expiry_days} days`
                    : (sslSummary.next_expiry_domain || '—')}
                </div>
              </div>
            </div>
          </div>

          {/* Progress Bar (Percentage valid) */}
          <div className="mt-5">
            <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
              <div
                className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                style={{
                  width: `${sslSummary.total > 0 ? Math.round((sslSummary.valid / sslSummary.total) * 100) : 100}%`
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // Widget Dispatcher
  const renderWidget = (id: string, isPinned: boolean) => {
    switch (id) {
      case 'kpi_cards':
        return renderKpiCards(isPinned);
      case 'watchdog_widget':
        return renderWatchdogWidget(isPinned);
      case 'infra_health_resources':
        return renderInfraHealthAndResources(isPinned);
      case 'servers_alerts':
        return renderServersAndAlerts(isPinned);
      case 'services_actions_ssl':
        return renderServicesActionsSsl(isPinned);
      default:
        return null;
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-[1600px] mx-auto text-slate-200">
      {/* Real-time sync banner with last updated timestamp */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-400 pb-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="relative flex h-2 w-2">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${pollInterval > 0 ? 'bg-emerald-400' : 'bg-slate-500'}`} />
            <span className={`relative inline-flex rounded-full h-2 w-2 ${pollInterval > 0 ? 'bg-emerald-500' : 'bg-slate-500'}`} />
          </span>
          <span className="font-medium text-slate-300">Live Central Monitoring Engine</span>
          <span className="text-slate-600">•</span>
          <div className="flex items-center gap-1.5 bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-0.5">
            <Clock className="w-3 h-3 text-cyan-400 shrink-0" />
            <select
              value={pollInterval}
              onChange={(e) => handleSetPollInterval(Number(e.target.value))}
              className="bg-transparent text-slate-300 font-mono text-[11px] focus:outline-none cursor-pointer"
            >
              <option value={5} className="bg-slate-900 text-slate-200">5s (Realtime)</option>
              <option value={10} className="bg-slate-900 text-slate-200">10s (Fast)</option>
              <option value={15} className="bg-slate-900 text-slate-200">15s (Normal)</option>
              <option value={30} className="bg-slate-900 text-slate-200">30s (Eco)</option>
              <option value={60} className="bg-slate-900 text-slate-200">60s (Slow)</option>
              <option value={0} className="bg-slate-900 text-slate-200">⏸ Paused</option>
            </select>
          </div>
          {summary?.timestamp && (
            <>
              <span className="text-slate-600">•</span>
              <span>Updated: {formatISTTime(summary.timestamp)} IST</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsCustomizerOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 hover:text-white transition shadow-sm cursor-pointer"
            title="Customize which widgets are visible, pin favorites, and reorder"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400" />
            <span>Customize Layout</span>
          </button>

          <button
            onClick={handleRunHealthCheck}
            disabled={isLoadingSummary || isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSummary || isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Dynamic Customizable Widget Grid */}
      {sortedWidgets.filter((w) => w.enabled).length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-[#111827] border border-[#263449] text-[#94A3B8]">
          <LayoutGrid className="w-12 h-12 text-slate-600 mx-auto mb-3" />
          <h4 className="text-base font-semibold text-white">All Dashboard Widgets Hidden</h4>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            You have hidden all widgets in your customized layout. Click Customize Layout to re-enable them.
          </p>
          <button
            onClick={() => setIsCustomizerOpen(true)}
            className="mt-4 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-500/20 transition cursor-pointer"
          >
            Customize Layout
          </button>
        </div>
      ) : (
        sortedWidgets
          .filter((w) => w.enabled)
          .map((widget) => (
            <div key={widget.id} className="relative">
              {renderWidget(widget.id, widget.pinned)}
            </div>
          ))
      )}

      {/* Dashboard Layout Customizer Modal */}
      <DashboardCustomizerModal
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        widgets={widgets}
        onToggleEnabled={handleToggleWidget}
        onTogglePin={handleTogglePin}
        onMove={handleMoveWidget}
        onApplyPreset={handleApplyPreset}
        onReset={handleResetWidgets}
      />
    </div>
  );
};