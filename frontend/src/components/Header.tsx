import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  ChevronDown,
  Sun,
  Moon,
  Bell,
  RefreshCw,
  Server,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Check,
  ShieldCheck,
  ArrowRight,
  ExternalLink,
  Clock,
  Search
} from 'lucide-react';
import { SystemHealth, AlertItem } from '../types';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatISTTime, formatUTCTime } from '../utils/timeUtils';

interface HeaderProps {
  currentTab: string;
  health: SystemHealth | null;
  isAutoRefresh: boolean;
  setIsAutoRefresh: (val: boolean) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onNavigateTab?: (tab: string) => void;
  onOpenProfile?: () => void;
  onOpenCommandPalette?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  health,
  isAutoRefresh,
  setIsAutoRefresh,
  onRefresh,
  isRefreshing,
  onNavigateTab,
  onOpenProfile,
  onOpenCommandPalette
}) => {
  const { user } = useAuth();
  const [timeRange, setTimeRange] = useState('Last 1 Hour');
  const [showTimeDropdown, setShowTimeDropdown] = useState(false);
  const [liveISTTime, setLiveISTTime] = useState(() => formatISTTime(new Date(), true));
  const [liveUTCTime, setLiveUTCTime] = useState(() => formatUTCTime(new Date(), true));

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setLiveISTTime(formatISTTime(now, true));
      setLiveUTCTime(formatUTCTime(now, true));
    }, 1000);
    return () => clearInterval(timer);
  }, []);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('devopshub_theme') !== 'light';
    } catch {
      return true;
    }
  });

  // Alerts State
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [showAlertsDropdown, setShowAlertsDropdown] = useState(false);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [isResolvingAll, setIsResolvingAll] = useState(false);
  const alertsDropdownRef = useRef<HTMLDivElement>(null);

  // Apply theme class on mount & changes
  const applyTheme = (dark: boolean) => {
    setIsDarkMode(dark);
    try {
      if (dark) {
        document.documentElement.classList.remove('light');
        document.documentElement.classList.add('dark');
        localStorage.setItem('devopshub_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.classList.add('light');
        localStorage.setItem('devopshub_theme', 'light');
      }
    } catch {
      // ignore localStorage quota errors
    }
  };

  useEffect(() => {
    const saved = localStorage.getItem('devopshub_theme');
    if (saved === 'light') {
      applyTheme(false);
    } else {
      applyTheme(true);
    }
  }, []);

  // Fetch active alerts
  const loadActiveAlerts = async () => {
    try {
      const active = await api.getAlerts(false, 15);
      setAlerts(active || []);
    } catch (e) {
      console.warn('Failed to fetch active alerts for header:', e);
    }
  };

  useEffect(() => {
    loadActiveAlerts();
    const interval = setInterval(loadActiveAlerts, 20000);
    return () => clearInterval(interval);
  }, []);

  // Close alerts dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (alertsDropdownRef.current && !alertsDropdownRef.current.contains(e.target as Node)) {
        setShowAlertsDropdown(false);
      }
    };
    if (showAlertsDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showAlertsDropdown]);

  const handleResolveAlert = async (alertId: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setResolvingId(alertId);
    try {
      await api.resolveAlert(alertId, 'Admin');
      setAlerts(prev => prev.filter(a => a.id !== alertId));
    } catch (err) {
      console.error('Failed to resolve alert:', err);
    } finally {
      setResolvingId(null);
    }
  };

  const handleResolveAll = async () => {
    if (alerts.length === 0) return;
    setIsResolvingAll(true);
    try {
      await Promise.all(alerts.map(a => api.resolveAlert(a.id, 'Admin')));
      setAlerts([]);
    } catch (err) {
      console.error('Failed to resolve all alerts:', err);
    } finally {
      setIsResolvingAll(false);
    }
  };

  const getTabTitle = () => {
    switch (currentTab) {
      case 'overview':
        return {
          title: 'Welcome back, Aniket!',
          subtitle: "Here's your DevOps infrastructure overview"
        };
      case 'servers':
        return { title: 'Servers & Services', subtitle: 'Manage SSH configurations, systemd daemons & telemetry' };
      case 'sites':
      case 'ssl':
        return {
          title: 'Site & SSL Manager',
          subtitle: 'Unified HTTP/S uptime probes, SSL certificates & expiry tracking'
        };
      case 'ping':
        return { title: 'Ping Monitor', subtitle: 'Real-time ICMP reachability & packet round-trip matrix' };
      case 'docker':
        return { title: 'Docker Containers', subtitle: 'Manage container lifecycles, states & inspect logs' };
      case 'k8s':
        return { title: 'Kubernetes Cluster', subtitle: 'Pods, deployments, nodes & cluster orchestrator' };
      case 'pipelines':
        return { title: 'CI/CD Pipeline Status', subtitle: 'Live Jenkins build telemetry, multibranch tracking & stage progress' };
      case 'studio':
        return { title: 'CI/CD Studio', subtitle: 'Pipeline workflows, stages & continuous delivery runs' };
      case 'ansible':
        return { title: 'Ansible Hub', subtitle: 'Automated playbooks, ad-hoc execution & node config' };
      case 'logs':
        return { title: 'Logs & Analytics', subtitle: 'Centralized syslog, container streams & telemetry filters' };
      case 'alerts':
        return { title: 'Alerts & Notifications', subtitle: 'Active incident triggers, thresholds & multi-channel alerts' };
      case 'reports':
        return { title: 'System Reports', subtitle: 'Cluster performance audits, resource summaries & uptime reports' };
      case 'settings':
        return { title: 'Settings & Audit Log', subtitle: 'Operational trail, cryptography & environment configuration' };
      default:
        return { title: 'DevOpsHub', subtitle: 'DevOps Control Plane' };
    }
  };

  const { title, subtitle } = getTabTitle();

  const timeRanges = ['Last 15 Minutes', 'Last 1 Hour', 'Last 6 Hours', 'Last 24 Hours', 'Last 7 Days'];

  return (
    <header className="h-16 border-b border-[#263449] bg-[#0B1120]/90 backdrop-blur-md px-6 lg:px-8 flex items-center justify-between shrink-0 z-20">
      {/* Title & Greeting */}
      <div>
        <h2 className="text-lg lg:text-xl font-bold text-white tracking-tight flex items-center gap-2">
          {title}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
      </div>

      {/* Right Controls: Time Range, Theme, Notifications, Avatar */}
      <div className="flex items-center gap-3">
        {/* Quick server health status (visible on large screens) */}
        {health && (
          <div className="hidden xl:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#0F172A] border border-[#263449] text-xs font-mono">
            <span className="flex items-center gap-1.5 text-[#94A3B8]">
              <Server className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{health.servers_total} Total</span>
            </span>
            <span className="text-[#263449]">|</span>
            <span className="flex items-center gap-1 text-[#10B981] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{health.servers_online} Online</span>
            </span>
            {health.servers_total - health.servers_online > 0 && (
              <>
                <span className="text-[#263449]">|</span>
                <span className="flex items-center gap-1 text-[#F43F5E] font-medium">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{health.servers_total - health.servers_online} Down</span>
                </span>
              </>
            )}
          </div>
        )}

        {/* Quick Command Palette Search Button */}
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0F172A] border border-[#263449] text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] hover:border-[#3B82F6]/50 hover:bg-[#1E293B] transition shadow-sm cursor-pointer group"
            title="Search entire system (Ctrl + K)"
          >
            <Search className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#38BDF8] transition" />
            <span className="hidden md:inline">Quick Search...</span>
            <kbd className="text-[10px] bg-[#1E293B] text-[#94A3B8] group-hover:text-[#F8FAFC] px-1.5 py-0.5 rounded border border-[#263449] font-mono">
              Ctrl K
            </kbd>
          </button>
        )}

        {/* Time Filter Dropdown */}
        <div className="relative">
          <button
            onClick={() => setShowTimeDropdown(!showTimeDropdown)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0F172A] border border-[#263449] text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] transition shadow-sm cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>{timeRange}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
          </button>

          {showTimeDropdown && (
            <div className="absolute right-0 mt-1.5 w-44 bg-[#172033] border border-[#263449] rounded-xl shadow-2xl py-1.5 z-50 text-xs">
              {timeRanges.map((range) => (
                <button
                  key={range}
                  onClick={() => {
                    setTimeRange(range);
                    setShowTimeDropdown(false);
                  }}
                  className={`w-full text-left px-3.5 py-1.5 transition cursor-pointer ${timeRange === range
                      ? 'bg-[#3B82F6]/20 text-[#60A5FA] font-medium'
                      : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F8FAFC]'
                    }`}
                >
                  {range}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Live IST & UTC 12-Hour Dual Clocks */}
        <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#0F172A] border border-[#263449] text-xs font-mono font-medium shadow-sm">
          <Clock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
          <span className="text-[#38BDF8] flex items-center gap-1" title="Indian Standard Time (UTC+05:30)">
            <span>{liveISTTime}</span>
            <span className="text-[10px] px-1 py-0.2 rounded bg-[#38BDF8]/10 text-[#38BDF8] font-sans border border-[#38BDF8]/30">IST</span>
          </span>
          <span className="text-[#263449]">|</span>
          <span className="text-[#94A3B8] flex items-center gap-1 hover:text-[#F8FAFC] transition" title="Coordinated Universal Time (UTC+00:00)">
            <span>{liveUTCTime}</span>
            <span className="text-[10px] px-1 py-0.2 rounded bg-[#1E293B] text-[#94A3B8] font-sans border border-[#263449]">UTC</span>
          </span>
        </div>

        {/* Day & Night UI Theme Toggle Capsule */}
        <div className="flex items-center bg-[#0F172A] border border-[#263449] rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => applyTheme(false)}
            className={`p-1.5 rounded-md transition cursor-pointer ${!isDarkMode
                ? 'bg-amber-500 text-slate-950 shadow-sm font-semibold'
                : 'text-[#94A3B8] hover:text-amber-400'
              }`}
            title="Switch to Day / Light Mode"
          >
            <Sun className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyTheme(true)}
            className={`p-1.5 rounded-md transition cursor-pointer ${isDarkMode
                ? 'bg-[#3B82F6] text-white shadow-sm font-semibold'
                : 'text-[#94A3B8] hover:text-[#38BDF8]'
              }`}
            title="Switch to Night / Dark Mode"
          >
            <Moon className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Notifications Alert Bell & Incident Popover */}
        <div className="relative" ref={alertsDropdownRef}>
          <button
            type="button"
            onClick={() => setShowAlertsDropdown(!showAlertsDropdown)}
            className={`p-2 rounded-lg border transition relative cursor-pointer ${showAlertsDropdown
                ? 'bg-[#3B82F6]/20 border-[#3B82F6]/50 text-[#60A5FA]'
                : 'bg-[#0F172A] border-[#263449] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B]'
              }`}
            title="Notifications & Active Alerts"
          >
            <Bell className="w-4 h-4" />
            {alerts.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#F43F5E] text-white text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-[#0B1120] shadow-sm animate-pulse">
                {alerts.length}
              </span>
            )}
          </button>

          {/* Interactive Alerts Popover */}
          {showAlertsDropdown && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#172033] border border-[#263449] rounded-2xl shadow-2xl overflow-hidden z-50 text-xs animate-in fade-in zoom-in-95 duration-150">
              {/* Popover Header */}
              <div className="p-3.5 border-b border-[#263449] flex items-center justify-between bg-[#0F172A]">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-[#F43F5E]/10 text-[#F43F5E]">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-white">Active Alerts</h4>
                    <p className="text-[10px] text-slate-400">
                      {alerts.length === 0 ? 'No active incidents' : `${alerts.length} require attention`}
                    </p>
                  </div>
                </div>

                {alerts.length > 0 && (
                  <button
                    onClick={handleResolveAll}
                    disabled={isResolvingAll}
                    className="text-[11px] text-slate-400 hover:text-white px-2 py-1 rounded bg-[#1E293B] hover:bg-[#263449] transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {isResolvingAll ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3 text-[#10B981]" />}
                    <span>Resolve All</span>
                  </button>
                )}
              </div>

              {/* Alerts List */}
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/60">
                {alerts.length === 0 ? (
                  <div className="p-6 text-center text-slate-400 space-y-2">
                    <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
                    <p className="font-medium text-slate-300">All Systems Nominal</p>
                    <p className="text-[11px] text-slate-500">There are no active triggers or unacknowledged issues.</p>
                  </div>
                ) : (
                  alerts.map(item => {
                    const isCrit = item.level === 'critical';
                    const isWarn = item.level === 'warning';
                    return (
                      <div
                        key={item.id}
                        className="p-3 hover:bg-slate-800/40 transition flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 p-1 rounded-md shrink-0 ${isCrit
                                ? 'bg-rose-500/10 text-rose-400'
                                : isWarn
                                  ? 'bg-amber-500/10 text-amber-400'
                                  : 'bg-blue-500/10 text-blue-400'
                              }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-slate-200 font-medium leading-snug line-clamp-2">
                              {item.message}
                            </p>
                            <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                              {item.server_name && (
                                <span className="text-slate-400 font-mono">
                                  {item.server_name}
                                </span>
                              )}
                              {item.site_url && (
                                <span className="text-slate-400 font-mono">
                                  {item.site_url.replace(/https?:\/\//, '')}
                                </span>
                              )}
                              <span>&bull;</span>
                              <span className="uppercase font-semibold tracking-wider text-[9px] text-slate-400">
                                {item.alert_type.replace(/_/g, ' ')}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleResolveAlert(item.id, e)}
                          disabled={resolvingId === item.id}
                          className="shrink-0 p-1.5 rounded-lg bg-slate-800/80 hover:bg-emerald-500/20 text-slate-400 hover:text-emerald-400 border border-slate-700/60 transition cursor-pointer"
                          title="Acknowledge & Resolve Alert"
                        >
                          {resolvingId === item.id ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Popover Footer */}
              <div className="p-2.5 border-t border-slate-800 bg-slate-950/80 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowAlertsDropdown(false);
                    onNavigateTab?.('alerts');
                  }}
                  className="w-full py-1.5 px-3 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 font-semibold text-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Open Alerts & Notification Hub</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User Avatar Circle */}
        <div className="flex items-center">
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 text-white font-bold text-xs flex items-center justify-center shadow-md ring-2 ring-blue-500/30 cursor-pointer hover:ring-cyan-400 transition"
            title={`${user?.full_name || user?.username || 'User'} (${user?.role === 'admin' ? 'Administrator' : 'Standard User'}) - Click to view profile`}
          >
            {user?.username ? user.username.slice(0, 2).toUpperCase() : 'U'}
          </button>
        </div>
      </div>
    </header>
  );
};
