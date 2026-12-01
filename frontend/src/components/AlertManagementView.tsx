import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Filter,
  Check,
  RotateCcw,
  ExternalLink,
  ShieldAlert,
  Send,
  Sliders,
  Settings,
  Mail,
  MessageSquare,
  Globe,
  Server as ServerIcon,
  Eye,
  X,
  Bot,
  Zap,
  Box,
  Layers,
  Cpu,
  HardDrive,
  Activity,
  Terminal,
  Lock,
  Database
} from 'lucide-react';
import { AlertItem, AlertStats, AlertSettings } from '../types';
import { api } from '../services/api';
import { formatISTDateTime, formatISTTime } from '../utils/timeUtils';

interface AlertManagementViewProps {
  onNavigateToWatchdog?: () => void;
}

export const AlertManagementView: React.FC<AlertManagementViewProps> = ({ onNavigateToWatchdog }) => {
  // Global State
  const [activeTab, setActiveTab] = useState<'alerts' | 'channels'>('alerts');
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [stats, setStats] = useState<AlertStats | null>(null);
  const [settings, setSettings] = useState<AlertSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved' | 'unacknowledged'>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Modals & Action States
  const [selectedAlert, setSelectedAlert] = useState<AlertItem | null>(null);
  const [isResolvingId, setIsResolvingId] = useState<number | null>(null);
  const [isAcknowledgingId, setIsAcknowledgingId] = useState<number | null>(null);
  const [isRetryingId, setIsRetryingId] = useState<number | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Channel Testing State
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [channelFeedback, setChannelFeedback] = useState<{ channel: string; success: boolean; message: string } | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Functionality Alert Testing Modal State
  const [showTestModal, setShowTestModal] = useState<boolean>(false);
  const [triggeringFunc, setTriggeringFunc] = useState<string | null>(null);
  const [testFeedback, setTestFeedback] = useState<string | null>(null);

  // Settings Form State
  const [formSettings, setFormSettings] = useState<AlertSettings>({
    cpu_threshold: 85,
    ram_threshold: 90,
    disk_threshold: 85,
    cpu_duration_seconds: 60,
    ram_duration_seconds: 60,
    disk_duration_seconds: 120,
    smtp_host: '',
    smtp_port: 587,
    smtp_username: '',
    smtp_password: '',
    smtp_sender: 'alerts@devopshub.local',
    smtp_use_tls: true,
    email_recipient: '',
    email_enabled: false,
    telegram_bot_token: '',
    telegram_chat_id: '',
    telegram_enabled: true,
    google_chat_webhook_url: '',
    google_chat_enabled: true,
    discord_webhook_url: '',
    discord_enabled: true,
    slack_webhook_url: '',
    slack_enabled: true,
    webhook_url: '',
    webhook_method: 'POST',
    webhook_headers: '',
    webhook_enabled: true,
    is_enabled: true
  });

  const loadData = useCallback(async () => {
    try {
      const [alertsData, statsData, settingsData] = await Promise.all([
        api.getAlerts(undefined, 100).catch(() => []),
        api.getAlertStats().catch(() => null),
        api.getAlertSettings().catch(() => null)
      ]);
      setAlerts(alertsData);
      setStats(statsData);
      if (settingsData) {
        setSettings(settingsData);
        setFormSettings(settingsData);
      }
    } catch (err) {
      console.error('Failed to load alert management data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 15000);
    return () => clearInterval(timer);
  }, [loadData]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadData();
  };

  const showFeedback = (msg: string) => {
    setActionFeedback(msg);
    setTimeout(() => setActionFeedback(null), 5000);
  };

  // Alert Actions
  const handleAcknowledge = async (alertItem: AlertItem) => {
    setIsAcknowledgingId(alertItem.id);
    try {
      await api.acknowledgeAlert(alertItem.id, 'Operator');
      showFeedback(`Alert #${alertItem.id} acknowledged.`);
      loadData();
    } catch (err: any) {
      alert(`Acknowledge failed: ${err.message}`);
    } finally {
      setIsAcknowledgingId(null);
    }
  };

  const handleResolve = async (alertItem: AlertItem) => {
    setIsResolvingId(alertItem.id);
    try {
      await api.resolveAlert(alertItem.id, 'Operator', 'Resolved manually via Alert Dashboard');
      showFeedback(`Alert #${alertItem.id} marked as resolved.`);
      loadData();
    } catch (err: any) {
      alert(`Resolve failed: ${err.message}`);
    } finally {
      setIsResolvingId(null);
    }
  };

  const handleRetryNotification = async (alertItem: AlertItem) => {
    setIsRetryingId(alertItem.id);
    try {
      const res = await api.retryAlertNotification(alertItem.id);
      showFeedback(res.message || `Notification retry dispatched for Alert #${alertItem.id}`);
      loadData();
    } catch (err: any) {
      alert(`Retry failed: ${err.message}`);
    } finally {
      setIsRetryingId(null);
    }
  };

  // Test Notification Channels
  const handleTestChannel = async (channel: string) => {
    setTestingChannel(channel);
    setChannelFeedback(null);
    try {
      let payload: any = { channel };
      if (channel === 'google_chat') {
        payload.url = formSettings.google_chat_webhook_url;
      } else if (channel === 'discord') {
        payload.url = formSettings.discord_webhook_url;
      } else if (channel === 'slack') {
        payload.url = formSettings.slack_webhook_url;
      } else if (channel === 'telegram') {
        payload.token = formSettings.telegram_bot_token;
        payload.chat_id = formSettings.telegram_chat_id;
      } else if (channel === 'email') {
        payload.smtp_host = formSettings.smtp_host;
        payload.smtp_port = formSettings.smtp_port;
        payload.smtp_username = formSettings.smtp_username;
        payload.smtp_password = formSettings.smtp_password;
        payload.smtp_sender = formSettings.smtp_sender;
        payload.email_recipient = formSettings.email_recipient;
        payload.smtp_use_tls = formSettings.smtp_use_tls;
      } else if (channel === 'webhook') {
        payload.url = formSettings.webhook_url;
        payload.method = formSettings.webhook_method || 'POST';
        payload.headers = formSettings.webhook_headers;
      }

      const res = await api.testChannel(payload);
      if (res.success || res.status_code === 200 || res.ok) {
        setChannelFeedback({
          channel,
          success: true,
          message: `Delivery test succeeded for ${channel.replace('_', ' ').toUpperCase()}!`
        });
      } else {
        setChannelFeedback({
          channel,
          success: false,
          message: res.error || `Channel returned status ${res.status_code || 'error'}`
        });
      }
    } catch (err: any) {
      setChannelFeedback({
        channel,
        success: false,
        message: err.message || 'Delivery request failed'
      });
    } finally {
      setTestingChannel(null);
    }
  };

  // Test Functionality Alert Trigger
  const handleTriggerFunctionalityTest = async (funcKey: string) => {
    setTriggeringFunc(funcKey);
    setTestFeedback(null);
    try {
      const res = await api.testFunctionalityAlert({ functionality: funcKey });
      setTestFeedback(res.message || `Test alert for '${funcKey.replace(/_/g, ' ').toUpperCase()}' fired & dispatched!`);
      await loadData();
    } catch (err: any) {
      setTestFeedback(`Failed: ${err.message || 'Trigger failed'}`);
    } finally {
      setTriggeringFunc(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const updated = await api.updateAlertSettings(formSettings);
      setSettings(updated);
      setFormSettings(updated);
      showFeedback('Alert thresholds & notification channels saved successfully!');
    } catch (err: any) {
      alert(`Failed to save settings: ${err.message}`);
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Filtered Alerts List
  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      // Status Filter
      if (statusFilter === 'active' && a.is_resolved) return false;
      if (statusFilter === 'resolved' && !a.is_resolved) return false;
      if (statusFilter === 'unacknowledged' && (a.is_resolved || a.is_acknowledged)) return false;

      // Severity Filter
      if (severityFilter !== 'all' && a.level !== severityFilter) return false;

      // Type Filter
      if (typeFilter !== 'all' && a.alert_type !== typeFilter) return false;

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          (a.server_name && a.server_name.toLowerCase().includes(q)) ||
          (a.site_url && a.site_url.toLowerCase().includes(q)) ||
          a.message.toLowerCase().includes(q) ||
          a.alert_type.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [alerts, statusFilter, severityFilter, typeFilter, searchQuery]);

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Navigation Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-rose-500/20 via-amber-500/20 to-blue-500/20 text-rose-400 border border-rose-500/30 shadow-sm">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-xl font-bold text-white tracking-tight">Alert & Notification Center</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-rose-500/10 text-rose-300 border border-rose-500/30">
                LIVE ENGINE
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Incident management, acknowledgment, automated resolution audit, and multi-channel notification dispatch
            </p>
          </div>
        </div>

        {/* Global Controls & Tabs */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="bg-slate-900 border border-slate-800 p-1 rounded-xl flex items-center gap-1 text-xs">
            <button
              onClick={() => setActiveTab('alerts')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'alerts'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Incident Alerts</span>
              {stats?.total_active ? (
                <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-white text-rose-600 font-extrabold font-mono">
                  {stats.total_active}
                </span>
              ) : null}
            </button>
            <button
              onClick={() => setActiveTab('channels')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'channels'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Notification Channels</span>
            </button>
            {onNavigateToWatchdog && (
              <button
                onClick={onNavigateToWatchdog}
                className="px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 hover:bg-cyan-950/40 border border-cyan-800/40 cursor-pointer"
                title="Go to Self-Healing & Service Watchdog"
              >
                <Bot className="w-3.5 h-3.5 text-cyan-400" />
                <span>Auto-Recovery Watchdog</span>
              </button>
            )}
          </div>

          <button
            onClick={() => setShowTestModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 text-white text-xs font-bold transition shadow-sm cursor-pointer"
            title="Test alert triggering across all system functionalities"
          >
            <Zap className="w-3.5 h-3.5 text-amber-200" />
            <span>Test Functionality Alerts</span>
          </button>

          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold transition disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-rose-400' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Action Notification Banner */}
      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-blue-950/60 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between shadow-lg animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{actionFeedback}</span>
          </div>
          <button onClick={() => setActionFeedback(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: INCIDENT ALERTS DASHBOARD                                      */}
      {/* ===================================================================== */}
      {activeTab === 'alerts' && (
        <div className="space-y-6">
          {/* Summary HUD (6 Cards) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {/* Active Alerts */}
            <div
              onClick={() => setStatusFilter('active')}
              className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm hover:border-rose-500/40 cursor-pointer transition"
            >
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Active</span>
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
              </div>
              <div className="text-2xl font-bold text-rose-400 font-mono">{stats?.total_active ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Unresolved incidents</div>
            </div>

            {/* Critical */}
            <div
              onClick={() => { setSeverityFilter('critical'); setStatusFilter('active'); }}
              className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm hover:border-red-500/40 cursor-pointer transition"
            >
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Critical</span>
                <ShieldAlert className="w-3.5 h-3.5 text-red-500" />
              </div>
              <div className="text-2xl font-bold text-red-500 font-mono">{stats?.critical_count ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">High severity issues</div>
            </div>

            {/* Warning */}
            <div
              onClick={() => { setSeverityFilter('warning'); setStatusFilter('active'); }}
              className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm hover:border-amber-500/40 cursor-pointer transition"
            >
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Warning</span>
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="text-2xl font-bold text-amber-400 font-mono">{stats?.warning_count ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Approaching limits</div>
            </div>

            {/* Unacknowledged */}
            <div
              onClick={() => setStatusFilter('unacknowledged')}
              className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm hover:border-purple-500/40 cursor-pointer transition"
            >
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Pending Ack</span>
                <Clock className="w-3.5 h-3.5 text-purple-400" />
              </div>
              <div className="text-2xl font-bold text-purple-400 font-mono">{stats?.unacknowledged_count ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Awaiting operator</div>
            </div>

            {/* Resolved */}
            <div
              onClick={() => setStatusFilter('resolved')}
              className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm hover:border-emerald-500/40 cursor-pointer transition"
            >
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Resolved</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="text-2xl font-bold text-emerald-400 font-mono">{stats?.resolved_count ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Recovered & closed</div>
            </div>

            {/* Generated Today */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 shadow-sm">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
                <span>Today's Total</span>
                <Bell className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <div className="text-2xl font-bold text-blue-400 font-mono">{stats?.generated_today_count ?? 0}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Created since 00:00 UTC</div>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900/80 p-3.5 rounded-xl border border-slate-800">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="Search alerts by website, server, URL or message..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 transition font-mono"
              />
            </div>

            {/* Status Pills */}
            <div className="flex items-center gap-1.5 text-xs flex-wrap">
              <button
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-slate-700 text-white font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                All Status
              </button>
              <button
                onClick={() => setStatusFilter('active')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === 'active'
                    ? 'bg-rose-600/30 text-rose-300 border border-rose-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Active Only
              </button>
              <button
                onClick={() => setStatusFilter('unacknowledged')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === 'unacknowledged'
                    ? 'bg-purple-600/30 text-purple-300 border border-purple-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Unacknowledged
              </button>
              <button
                onClick={() => setStatusFilter('resolved')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  statusFilter === 'resolved'
                    ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Resolved
              </button>

              {/* Severity Dropdown */}
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value as any)}
                className="bg-slate-950 border border-slate-800 text-slate-300 px-2.5 py-1.5 rounded-lg focus:outline-none focus:border-rose-500 text-xs font-mono"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </select>

              {/* Type Dropdown */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-300 px-2.5 py-1.5 rounded-lg focus:outline-none focus:border-rose-500 text-xs font-mono"
              >
                <option value="all">All Alert Types</option>
                <option value="site_down">Website Down</option>
                <option value="site_recovered">Website Recovered</option>
                <option value="site_slow">Website Slow Latency</option>
                <option value="ssl_expiring">SSL Expiring</option>
                <option value="cpu">Host High CPU</option>
                <option value="ram">Host High RAM</option>
                <option value="disk">Host High Disk</option>
                <option value="server_offline">Server Offline</option>
                <option value="ping_loss">ICMP Ping Loss</option>
                <option value="docker_container_down">Docker Container Crash</option>
                <option value="k8s_pod_crash">Kubernetes CrashLoop</option>
                <option value="pipeline_failed">CI/CD Pipeline Failed</option>
                <option value="ansible_failed">Ansible Playbook Failed</option>
                <option value="service_failed">System Service Failed</option>
                <option value="self_healing_watchdog">Watchdog Self-Healing</option>
                <option value="backup_failed">Database Backup Failed</option>
                <option value="security_breach">Security Incident</option>
              </select>
            </div>
          </div>

          {/* Alerts Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
                  <tr>
                    <th className="py-3 px-4 font-medium">ID & Severity</th>
                    <th className="py-3 px-4 font-medium">Target Entity</th>
                    <th className="py-3 px-4 font-medium">Incident Message</th>
                    <th className="py-3 px-4 font-medium">Triggered Time</th>
                    <th className="py-3 px-4 font-medium">Status & Delivery</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {filteredAlerts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-500">
                        {isLoading ? (
                          <div className="flex items-center justify-center gap-2">
                            <RefreshCw className="w-4 h-4 animate-spin text-rose-400" />
                            <span>Loading active alerts...</span>
                          </div>
                        ) : searchQuery ? (
                          'No alerts match your filter criteria.'
                        ) : (
                          <div className="space-y-1">
                            <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
                            <p className="text-white font-semibold">No Active Alerts</p>
                            <p className="text-[11px] text-slate-500">All systems and monitored endpoints are operating normally.</p>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredAlerts.map((alert) => {
                      const isCritical = alert.level === 'critical';
                      const isWarning = alert.level === 'warning';
                      const isAck = alert.is_acknowledged;
                      const isResolved = alert.is_resolved;

                      return (
                        <tr key={alert.id} className="hover:bg-slate-800/30 transition">
                          {/* ID & Severity */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-500">#{alert.id}</span>
                              <span
                                className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] border ${
                                  isCritical
                                    ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                    : isWarning
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                    : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                }`}
                              >
                                {alert.level}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-wider flex items-center gap-1">
                              {alert.alert_type.includes('docker') ? (
                                <Box className="w-3 h-3 text-cyan-400 inline shrink-0" />
                              ) : alert.alert_type.includes('k8s') ? (
                                <Layers className="w-3 h-3 text-indigo-400 inline shrink-0" />
                              ) : alert.alert_type.includes('pipeline') ? (
                                <Send className="w-3 h-3 text-emerald-400 inline shrink-0" />
                              ) : alert.alert_type.includes('ansible') ? (
                                <Terminal className="w-3 h-3 text-rose-400 inline shrink-0" />
                              ) : alert.alert_type.includes('service') ? (
                                <Sliders className="w-3 h-3 text-amber-400 inline shrink-0" />
                              ) : alert.alert_type.includes('security') ? (
                                <Lock className="w-3 h-3 text-red-400 inline shrink-0" />
                              ) : alert.alert_type.includes('backup') ? (
                                <Database className="w-3 h-3 text-blue-400 inline shrink-0" />
                              ) : alert.alert_type.includes('ping') ? (
                                <Activity className="w-3 h-3 text-sky-400 inline shrink-0" />
                              ) : alert.alert_type.includes('cpu') ? (
                                <Cpu className="w-3 h-3 text-sky-400 inline shrink-0" />
                              ) : alert.alert_type.includes('ram') ? (
                                <Activity className="w-3 h-3 text-purple-400 inline shrink-0" />
                              ) : alert.alert_type.includes('disk') ? (
                                <HardDrive className="w-3 h-3 text-teal-400 inline shrink-0" />
                              ) : alert.alert_type.includes('site') ? (
                                <Globe className="w-3 h-3 text-cyan-400 inline shrink-0" />
                              ) : (
                                <ServerIcon className="w-3 h-3 text-slate-400 inline shrink-0" />
                              )}
                              <span>{alert.alert_type.replace(/_/g, ' ')}</span>
                            </div>
                          </td>

                          {/* Target Entity */}
                          <td className="py-3.5 px-4">
                            <div className="flex flex-col max-w-xs">
                              <div className="flex items-center gap-1.5 font-bold text-white truncate">
                                {alert.site_url ? (
                                  <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                ) : alert.alert_type.includes('docker') ? (
                                  <Box className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                                ) : alert.alert_type.includes('k8s') ? (
                                  <Layers className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                ) : alert.alert_type.includes('pipeline') ? (
                                  <Send className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : alert.alert_type.includes('ansible') ? (
                                  <Terminal className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                ) : alert.alert_type.includes('backup') ? (
                                  <Database className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                ) : alert.alert_type.includes('security') ? (
                                  <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />
                                ) : alert.alert_type.includes('ping') ? (
                                  <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                ) : (
                                  <ServerIcon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                )}
                                <span className="truncate">{alert.server_name || 'System Resource'}</span>
                              </div>
                              {alert.site_url && (
                                <a
                                  href={alert.site_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] text-blue-400 hover:text-blue-300 truncate inline-flex items-center gap-1 mt-0.5"
                                >
                                  <span className="truncate">{alert.site_url}</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                                </a>
                              )}
                            </div>
                          </td>

                          {/* Incident Message */}
                          <td className="py-3.5 px-4 max-w-md">
                            <p className="text-xs text-slate-200 line-clamp-2 leading-relaxed">
                              {alert.message}
                            </p>
                          </td>

                          {/* Triggered Time */}
                          <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-slate-400">
                            <div>{alert.created_at ? `${formatISTDateTime(alert.created_at)} IST` : 'Just now'}</div>
                            {alert.resolved_at && (
                              <div className="text-emerald-400 text-[10px] mt-0.5">
                                Resolved: {formatISTTime(alert.resolved_at)} IST
                              </div>
                            )}
                          </td>

                          {/* Status & Delivery */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              {isResolved ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 w-fit">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Resolved
                                </span>
                              ) : isAck ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20 w-fit">
                                  <Check className="w-3 h-3" />
                                  Acknowledged
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 w-fit animate-pulse">
                                  <AlertTriangle className="w-3 h-3" />
                                  Open Incident
                                </span>
                              )}

                              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                                <span>Google Chat:</span>
                                <span className="text-emerald-400 font-bold">Dispatched</span>
                              </div>
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-4 text-right space-x-1 whitespace-nowrap">
                            {/* Acknowledge Button */}
                            {!isResolved && !isAck && (
                              <button
                                onClick={() => handleAcknowledge(alert)}
                                disabled={isAcknowledgingId === alert.id}
                                className="px-2 py-1 rounded bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-[11px] font-bold transition cursor-pointer"
                                title="Acknowledge alert"
                              >
                                {isAcknowledgingId === alert.id ? 'Acking...' : 'Acknowledge'}
                              </button>
                            )}

                            {/* Resolve Button */}
                            {!isResolved && (
                              <button
                                onClick={() => handleResolve(alert)}
                                disabled={isResolvingId === alert.id}
                                className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition cursor-pointer"
                                title="Mark as resolved"
                              >
                                {isResolvingId === alert.id ? 'Closing...' : 'Resolve'}
                              </button>
                            )}

                            {/* Retry Notification */}
                            <button
                              onClick={() => handleRetryNotification(alert)}
                              disabled={isRetryingId === alert.id}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer inline-flex items-center"
                              title="Resend notification to Google Chat & webhooks"
                            >
                              <RotateCcw className={`w-3.5 h-3.5 ${isRetryingId === alert.id ? 'animate-spin text-cyan-400' : ''}`} />
                            </button>

                            {/* Details Modal Trigger */}
                            <button
                              onClick={() => setSelectedAlert(alert)}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer inline-flex items-center"
                              title="View full alert details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: CENTRALIZED NOTIFICATION CHANNELS SETTINGS                     */}
      {/* ===================================================================== */}
      {activeTab === 'channels' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {channelFeedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                channelFeedback.success
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {channelFeedback.success ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <AlertCircle className="w-4 h-4 text-rose-400" />}
                <span>{channelFeedback.message}</span>
              </div>
              <button onClick={() => setChannelFeedback(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
          )}

          {/* Server Resource Thresholds & Duration Limits */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Resource Thresholds & Sustained Duration Limits</h3>
                  <p className="text-[11px] text-slate-400">Trigger incident alerts only after utilization remains continuously high for the configured duration</p>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={formSettings.is_enabled}
                  onChange={(e) => setFormSettings({ ...formSettings, is_enabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* CPU Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3 font-mono">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold">CPU Threshold (%)</span>
                    <span className="text-amber-400 font-bold">{formSettings.cpu_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={formSettings.cpu_threshold}
                    onChange={(e) => setFormSettings({ ...formSettings, cpu_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block font-sans">Trigger when CPU exceeds limit</span>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Duration</span>
                    </span>
                    <span className="text-cyan-300 font-bold text-[10px]">
                      {(formSettings.cpu_duration_seconds ?? 60) === 0 ? 'Instant' : `${formSettings.cpu_duration_seconds ?? 60}s`}
                    </span>
                  </div>
                  <select
                    value={formSettings.cpu_duration_seconds ?? 60}
                    onChange={(e) => setFormSettings({ ...formSettings, cpu_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value={0}>0s (Immediate)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 min)</option>
                    <option value={120}>120 seconds (2 mins)</option>
                    <option value={300}>300 seconds (5 mins)</option>
                    <option value={600}>600 seconds (10 mins)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block font-sans">Must stay high for duration</span>
                </div>
              </div>

              {/* RAM Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3 font-mono">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold">RAM Threshold (%)</span>
                    <span className="text-amber-400 font-bold">{formSettings.ram_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={formSettings.ram_threshold}
                    onChange={(e) => setFormSettings({ ...formSettings, ram_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block font-sans">Trigger when Memory exceeds limit</span>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Duration</span>
                    </span>
                    <span className="text-cyan-300 font-bold text-[10px]">
                      {(formSettings.ram_duration_seconds ?? 60) === 0 ? 'Instant' : `${formSettings.ram_duration_seconds ?? 60}s`}
                    </span>
                  </div>
                  <select
                    value={formSettings.ram_duration_seconds ?? 60}
                    onChange={(e) => setFormSettings({ ...formSettings, ram_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value={0}>0s (Immediate)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 min)</option>
                    <option value={120}>120 seconds (2 mins)</option>
                    <option value={300}>300 seconds (5 mins)</option>
                    <option value={600}>600 seconds (10 mins)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block font-sans">Must stay high for duration</span>
                </div>
              </div>

              {/* Disk Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3 font-mono">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold">Disk Threshold (%)</span>
                    <span className="text-amber-400 font-bold">{formSettings.disk_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={formSettings.disk_threshold}
                    onChange={(e) => setFormSettings({ ...formSettings, disk_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block font-sans">Trigger when Disk exceeds limit</span>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Duration</span>
                    </span>
                    <span className="text-cyan-300 font-bold text-[10px]">
                      {(formSettings.disk_duration_seconds ?? 120) === 0 ? 'Instant' : `${formSettings.disk_duration_seconds ?? 120}s`}
                    </span>
                  </div>
                  <select
                    value={formSettings.disk_duration_seconds ?? 120}
                    onChange={(e) => setFormSettings({ ...formSettings, disk_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 text-xs focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value={0}>0s (Immediate)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 min)</option>
                    <option value={120}>120 seconds (2 mins)</option>
                    <option value={300}>300 seconds (5 mins)</option>
                    <option value={600}>600 seconds (10 mins)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block font-sans">Must stay full for duration</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 1. Google Chat Webhook (Active User Preference) */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Google Chat Incoming Webhook</h3>
                    <p className="text-[11px] text-slate-400">Direct space notifications with bold alert formatting</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSettings.google_chat_enabled}
                    onChange={(e) => setFormSettings({ ...formSettings, google_chat_enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1 font-mono">Webhook URL</label>
                <input
                  type="text"
                  placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=..."
                  value={formSettings.google_chat_webhook_url || ''}
                  onChange={(e) => setFormSettings({ ...formSettings, google_chat_webhook_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={testingChannel === 'google_chat' || !formSettings.google_chat_webhook_url}
                  onClick={() => handleTestChannel('google_chat')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Send className={`w-3 h-3 ${testingChannel === 'google_chat' ? 'animate-bounce text-emerald-400' : ''}`} />
                  <span>{testingChannel === 'google_chat' ? 'Sending...' : 'Test Google Chat'}</span>
                </button>
              </div>
            </div>

            {/* 2. SMTP Email Notifications */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">SMTP Email Alerts</h3>
                    <p className="text-[11px] text-slate-400">Automated HTML incident notification emails</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSettings.email_enabled}
                    onChange={(e) => setFormSettings({ ...formSettings, email_enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <label className="block text-slate-400 mb-1">SMTP Host</label>
                  <input
                    type="text"
                    placeholder="smtp.gmail.com"
                    value={formSettings.smtp_host || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, smtp_host: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Port</label>
                  <input
                    type="number"
                    placeholder="587"
                    value={formSettings.smtp_port || 587}
                    onChange={(e) => setFormSettings({ ...formSettings, smtp_port: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <label className="block text-slate-400 mb-1">Username</label>
                  <input
                    type="text"
                    placeholder="admin@mycompany.com"
                    value={formSettings.smtp_username || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, smtp_username: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={formSettings.smtp_password || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, smtp_password: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="text-xs font-mono">
                <label className="block text-slate-400 mb-1">Recipient Email(s)</label>
                <input
                  type="text"
                  placeholder="devops@mycompany.com, oncall@mycompany.com"
                  value={formSettings.email_recipient || ''}
                  onChange={(e) => setFormSettings({ ...formSettings, email_recipient: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={testingChannel === 'email' || !formSettings.smtp_host || !formSettings.email_recipient}
                  onClick={() => handleTestChannel('email')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Send className={`w-3 h-3 ${testingChannel === 'email' ? 'animate-bounce text-blue-400' : ''}`} />
                  <span>{testingChannel === 'email' ? 'Sending...' : 'Test SMTP Email'}</span>
                </button>
              </div>
            </div>

            {/* 3. Telegram Bot */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20">
                    <Send className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Telegram Bot Alerts</h3>
                    <p className="text-[11px] text-slate-400">Instant push notifications via Telegram Bot API</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSettings.telegram_enabled}
                    onChange={(e) => setFormSettings({ ...formSettings, telegram_enabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-600"></div>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <label className="block text-slate-400 mb-1">Bot Token</label>
                  <input
                    type="text"
                    placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
                    value={formSettings.telegram_bot_token || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, telegram_bot_token: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Chat ID</label>
                  <input
                    type="text"
                    placeholder="-100123456789 or @channel"
                    value={formSettings.telegram_chat_id || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, telegram_chat_id: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={testingChannel === 'telegram' || !formSettings.telegram_bot_token || !formSettings.telegram_chat_id}
                  onClick={() => handleTestChannel('telegram')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Send className={`w-3 h-3 ${testingChannel === 'telegram' ? 'animate-bounce text-sky-400' : ''}`} />
                  <span>{testingChannel === 'telegram' ? 'Sending...' : 'Test Telegram'}</span>
                </button>
              </div>
            </div>

            {/* 4. Discord & Slack Webhooks */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    <Sliders className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Discord & Slack Webhooks</h3>
                    <p className="text-[11px] text-slate-400">Rich embeds and incident channel alerts</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-xs font-mono">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-400">Discord Webhook</label>
                    <button
                      type="button"
                      disabled={testingChannel === 'discord' || !formSettings.discord_webhook_url}
                      onClick={() => handleTestChannel('discord')}
                      className="text-[10px] text-indigo-400 hover:underline cursor-pointer disabled:opacity-40"
                    >
                      {testingChannel === 'discord' ? 'Testing...' : 'Test Discord'}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={formSettings.discord_webhook_url || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, discord_webhook_url: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-400">Slack Webhook</label>
                    <button
                      type="button"
                      disabled={testingChannel === 'slack' || !formSettings.slack_webhook_url}
                      onClick={() => handleTestChannel('slack')}
                      className="text-[10px] text-amber-400 hover:underline cursor-pointer disabled:opacity-40"
                    >
                      {testingChannel === 'slack' ? 'Testing...' : 'Test Slack'}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="https://hooks.slack.com/services/..."
                    value={formSettings.slack_webhook_url || ''}
                    onChange={(e) => setFormSettings({ ...formSettings, slack_webhook_url: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <div className="flex justify-end pt-4 border-t border-slate-800">
            <button
              type="submit"
              disabled={isSavingSettings}
              className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold transition disabled:opacity-50 cursor-pointer shadow-md text-xs inline-flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>{isSavingSettings ? 'Saving Configuration...' : 'Save All Notification Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Alert Details Modal */}
      {selectedAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
                    selectedAlert.level === 'critical'
                      ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                      : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                  }`}
                >
                  {selectedAlert.level}
                </span>
                <h3 className="text-sm font-bold text-white">Alert Incident #{selectedAlert.id}</h3>
              </div>
              <button onClick={() => setSelectedAlert(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-0.5">Target Entity</label>
                <div className="font-semibold text-white">{selectedAlert.server_name || 'System Resource'}</div>
                {selectedAlert.site_url && <div className="text-cyan-400">{selectedAlert.site_url}</div>}
              </div>

              <div>
                <label className="text-slate-400 block mb-0.5">Alert Type</label>
                <div className="text-slate-200 uppercase">{selectedAlert.alert_type}</div>
              </div>

              <div>
                <label className="text-slate-400 block mb-0.5">Incident Message</label>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 whitespace-pre-line leading-relaxed">
                  {selectedAlert.message}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-0.5">First Triggered</label>
                  <div className="text-slate-300">{selectedAlert.created_at ? `${formatISTDateTime(selectedAlert.created_at)} IST` : '-'}</div>
                </div>
                <div>
                  <label className="text-slate-400 block mb-0.5">Status</label>
                  <div className={selectedAlert.is_resolved ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {selectedAlert.is_resolved ? 'RESOLVED' : 'ACTIVE INCIDENT'}
                  </div>
                </div>
              </div>

              {selectedAlert.acknowledged_by && (
                <div>
                  <label className="text-slate-400 block mb-0.5">Acknowledged By</label>
                  <div className="text-purple-400">
                    {selectedAlert.acknowledged_by} at {selectedAlert.acknowledged_at ? `${formatISTDateTime(selectedAlert.acknowledged_at)} IST` : ''}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
              <button
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* FUNCTIONALITY ALERT TESTING MODAL                                     */}
      {/* ===================================================================== */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500/20 to-rose-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Zap className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white">Platform Functionality Alert Simulator</h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/10 text-amber-300 border border-amber-500/30">
                      LIVE BROADCAST
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Trigger simulated incident alerts for any subsystem to verify in-app tracking and multi-channel webhook dispatch.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowTestModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Test Feedback banner */}
            {testFeedback && (
              <div className="px-6 py-2.5 text-xs font-mono font-medium border-b bg-emerald-500/10 border-emerald-500/30 text-emerald-300 flex items-center justify-between">
                <span>{testFeedback}</span>
                <button
                  type="button"
                  onClick={() => setTestFeedback(null)}
                  className="text-slate-400 hover:text-white"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-slate-400">Choose a platform subsystem to simulate:</span>
                <button
                  type="button"
                  disabled={triggeringFunc !== null}
                  onClick={() => handleTriggerFunctionalityTest('all')}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-rose-600 via-amber-600 to-blue-600 hover:opacity-90 text-white text-xs font-bold font-mono transition shadow-md disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-200" />
                  <span>{triggeringFunc === 'all' ? 'Broadcasting All...' : '⚡ Broadcast All 16 Tests'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { key: 'cpu', label: 'Host High CPU', desc: '96.8% sustained load', icon: Cpu, color: 'text-sky-400', badge: 'Telemetry' },
                  { key: 'ram', label: 'Host High RAM', desc: '94.2% memory critical', icon: Activity, color: 'text-purple-400', badge: 'Telemetry' },
                  { key: 'disk', label: 'Host Disk Space', desc: '91.5% disk exhausted', icon: HardDrive, color: 'text-teal-400', badge: 'Storage' },
                  { key: 'server_offline', label: 'Server Offline', desc: 'Ping & SSH unreachable', icon: ServerIcon, color: 'text-red-400', badge: 'Infra' },
                  { key: 'site_down', label: 'Website Down', desc: 'HTTP 503 outage', icon: Globe, color: 'text-rose-400', badge: 'Sites' },
                  { key: 'site_slow', label: 'Website Latency', desc: '4210ms slow SLA breach', icon: Clock, color: 'text-amber-400', badge: 'Sites' },
                  { key: 'ssl_expiring', label: 'SSL Expiring', desc: 'Certificate expires in 3d', icon: Lock, color: 'text-yellow-400', badge: 'SSL' },
                  { key: 'ping_loss', label: 'ICMP Ping Loss', desc: '100% loss across checks', icon: Activity, color: 'text-cyan-400', badge: 'Network' },
                  { key: 'docker_container_down', label: 'Docker Container', desc: 'ExitCode 137 (OOM)', icon: Box, color: 'text-cyan-400', badge: 'Docker' },
                  { key: 'k8s_pod_crash', label: 'Kubernetes Pod', desc: 'CrashLoopBackOff (9x)', icon: Layers, color: 'text-indigo-400', badge: 'K8s' },
                  { key: 'pipeline_failed', label: 'CI/CD Pipeline', desc: 'Build failed on tests', icon: Send, color: 'text-emerald-400', badge: 'CI/CD' },
                  { key: 'ansible_failed', label: 'Ansible Playbook', desc: 'Task failed on hosts', icon: Terminal, color: 'text-rose-400', badge: 'Ansible' },
                  { key: 'service_failed', label: 'System Service', desc: 'nginx.service dead/failed', icon: Sliders, color: 'text-amber-400', badge: 'Systemd' },
                  { key: 'self_healing_watchdog', label: 'Watchdog Auto-Recovery', desc: 'Threshold breach recovery', icon: Bot, color: 'text-cyan-400', badge: 'Self-Heal' },
                  { key: 'backup_failed', label: 'Database Backup', desc: 'Storage volume quota error', icon: Database, color: 'text-blue-400', badge: 'Backup' },
                  { key: 'security_breach', label: 'Security Breach', desc: 'SSH Brute-force blocked', icon: ShieldAlert, color: 'text-red-400', badge: 'Security' }
                ].map((item) => {
                  const Icon = item.icon;
                  const isFiring = triggeringFunc === item.key;
                  return (
                    <div
                      key={item.key}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <Icon className={`w-4 h-4 ${item.color}`} />
                          <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                            {item.badge}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-white mt-1">{item.label}</h4>
                        <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">{item.desc}</p>
                      </div>

                      <button
                        type="button"
                        disabled={triggeringFunc !== null}
                        onClick={() => handleTriggerFunctionalityTest(item.key)}
                        className="mt-3 w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 hover:border-slate-700 text-[11px] font-mono font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Zap className={`w-3 h-3 text-amber-400 ${isFiring ? 'animate-spin' : ''}`} />
                        <span>{isFiring ? 'Firing...' : 'Fire Alert'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs font-mono text-slate-400">
              <span>Dispatches live to active Google Chat, Discord, Telegram, Slack &amp; Webhooks.</span>
              <button
                type="button"
                onClick={() => setShowTestModal(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
