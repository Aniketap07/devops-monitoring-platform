import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bot,
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Plus,
  Trash2,
  Edit2,
  Search,
  Filter,
  Check,
  Zap,
  Server as ServerIcon,
  Globe,
  Boxes,
  Cog,
  ShieldCheck,
  Activity,
  Layers,
  ChevronDown,
  ChevronRight,
  Sliders,
  ExternalLink,
  Power
} from 'lucide-react';
import {
  AutoRecoveryRule,
  AutoRecoveryRuleInput,
  AutoRecoveryIncident,
  WatchdogSettings,
  WatchdogStatusOverview,
  Server
} from '../types';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { formatISTTime, formatISTDate } from '../utils/timeUtils';

interface WatchdogViewProps {
  servers?: Server[];
}

export const WatchdogView: React.FC<WatchdogViewProps> = ({ servers: propServers }) => {
  const { hasPermission, isAdmin } = useAuth();
  const canExecute = isAdmin || hasPermission('watchdog', 'execute') || hasPermission('alerts', 'execute');

  // Core State
  const [activeTab, setActiveTab] = useState<'rules' | 'incidents'>('rules');
  const [rules, setRules] = useState<AutoRecoveryRule[]>([]);
  const [incidents, setIncidents] = useState<AutoRecoveryIncident[]>([]);
  const [statusOverview, setStatusOverview] = useState<WatchdogStatusOverview | null>(null);
  const [settings, setSettings] = useState<WatchdogSettings | null>(null);
  const [servers, setServers] = useState<Server[]>(propServers || []);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'docker' | 'systemd' | 'http_site'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'healthy' | 'unhealthy' | 'paused' | 'cooldown'>('all');

  // Actions & Modals State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutoRecoveryRule | null>(null);
  const [isTestingRuleId, setIsTestingRuleId] = useState<number | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ id: number; message: string; success: boolean } | null>(null);
  const [expandedIncidentIds, setExpandedIncidentIds] = useState<Set<number>>(new Set());

  // Form State
  const initialForm: AutoRecoveryRuleInput = {
    name: '',
    target_type: 'docker',
    target_name: '',
    server_id: undefined,
    server_name: '',
    health_url: '',
    expected_status_code: 200,
    failure_threshold: 3,
    cooldown_seconds: 60,
    max_restart_attempts: 5,
    action_type: 'restart',
    custom_command: '',
    is_enabled: true
  };
  const [formData, setFormData] = useState<AutoRecoveryRuleInput>(initialForm);

  // Load Data
  const loadData = useCallback(async () => {
    try {
      const [rulesData, incidentsData, overviewData, settingsData] = await Promise.all([
        api.getWatchdogRules().catch(() => []),
        api.getWatchdogIncidents({ limit: 100 }).catch(() => []),
        api.getWatchdogStatus().catch(() => null),
        api.getWatchdogSettings().catch(() => null)
      ]);

      setRules(rulesData);
      setIncidents(incidentsData);
      setStatusOverview(overviewData);
      setSettings(settingsData);

      if (!propServers || propServers.length === 0) {
        api.getServers().then(setServers).catch(() => {});
      }
    } catch (err) {
      console.error('Failed to load Watchdog data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [propServers]);

  useEffect(() => {
    loadData();
    const interval = setInterval(() => {
      loadData();
    }, 15000);
    return () => clearInterval(interval);
  }, [loadData]);

  // Master Global Toggle
  const handleToggleGlobal = async () => {
    if (!canExecute) return;
    try {
      const updated = await api.toggleGlobalWatchdog();
      setSettings(updated);
      if (statusOverview) {
        setStatusOverview({ ...statusOverview, is_enabled: updated.is_enabled });
      }
    } catch (err: any) {
      alert(`Failed to toggle global Watchdog: ${err.message}`);
    }
  };

  // Rule Toggle ON/OFF
  const handleToggleRule = async (ruleId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canExecute) return;
    try {
      const updated = await api.toggleWatchdogRule(ruleId);
      setRules((prev) => prev.map((r) => (r.id === ruleId ? updated : r)));
    } catch (err: any) {
      alert(`Failed to toggle rule: ${err.message}`);
    }
  };

  // Test / Manual Trigger Recovery
  const handleTestRecovery = async (rule: AutoRecoveryRule, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canExecute) return;
    setIsTestingRuleId(rule.id);
    setActionFeedback(null);
    try {
      const incident = await api.triggerWatchdogRecovery(rule.id);
      setActionFeedback({
        id: rule.id,
        message: incident.summary_message || `Triggered recovery: ${incident.status}`,
        success: incident.status === 'restarted_healthy'
      });
      setTimeout(() => setActionFeedback(null), 8000);
      loadData();
    } catch (err: any) {
      setActionFeedback({
        id: rule.id,
        message: `Recovery test failed: ${err.message}`,
        success: false
      });
      setTimeout(() => setActionFeedback(null), 8000);
    } finally {
      setIsTestingRuleId(null);
    }
  };

  // Reset Cooldown
  const handleResetCooldown = async (ruleId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canExecute) return;
    try {
      const updated = await api.resetWatchdogCooldown(ruleId);
      setRules((prev) => prev.map((r) => (r.id === ruleId ? updated : r)));
      setActionFeedback({
        id: ruleId,
        message: 'Cooldown reset! Watchdog will evaluate and recover immediately.',
        success: true
      });
      setTimeout(() => setActionFeedback(null), 6000);
      loadData();
    } catch (err: any) {
      alert(`Failed to reset cooldown: ${err.message}`);
    }
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingRule(null);
    setFormData(initialForm);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (rule: AutoRecoveryRule) => {
    setEditingRule(rule);
    setFormData({
      name: rule.name,
      target_type: rule.target_type,
      target_name: rule.target_name,
      server_id: rule.server_id,
      server_name: rule.server_name,
      health_url: rule.health_url || '',
      expected_status_code: rule.expected_status_code || 200,
      failure_threshold: rule.failure_threshold || 3,
      cooldown_seconds: rule.cooldown_seconds || 300,
      max_restart_attempts: rule.max_restart_attempts || 3,
      action_type: rule.action_type || 'restart',
      custom_command: rule.custom_command || '',
      is_enabled: rule.is_enabled
    });
    setIsModalOpen(true);
  };

  // Save Rule
  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canExecute) return;
    try {
      const payload: AutoRecoveryRuleInput = {
        ...formData,
        health_url: formData.health_url?.trim() ? formData.health_url.trim() : null,
        custom_command: formData.custom_command?.trim() ? formData.custom_command.trim() : null,
        server_id: formData.server_id ? Number(formData.server_id) : null,
        server_name: formData.server_id
          ? servers.find((s) => s.id === Number(formData.server_id))?.name || null
          : null
      };

      if (editingRule) {
        const updated = await api.updateWatchdogRule(editingRule.id, payload);
        setRules((prev) => prev.map((r) => (r.id === editingRule.id ? updated : r)));
      } else {
        const created = await api.createWatchdogRule(payload);
        setRules((prev) => [created, ...prev]);
      }
      setIsModalOpen(false);
      loadData();
    } catch (err: any) {
      alert(`Error saving rule: ${err.message}`);
    }
  };

  // Delete Rule
  const handleDeleteRule = async (ruleId: number, ruleName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canExecute) return;
    if (!window.confirm(`Are you sure you want to delete rule "${ruleName}"?`)) return;
    try {
      await api.deleteWatchdogRule(ruleId);
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      loadData();
    } catch (err: any) {
      alert(`Failed to delete rule: ${err.message}`);
    }
  };

  // Clear Incidents
  const handleClearIncidents = async () => {
    if (!canExecute) return;
    if (!window.confirm('Clear all auto-recovery incident logs?')) return;
    try {
      await api.clearWatchdogIncidents();
      setIncidents([]);
      loadData();
    } catch (err: any) {
      alert(`Failed to clear incidents: ${err.message}`);
    }
  };

  // Toggle Log Expansion
  const toggleIncidentLog = (id: number) => {
    setExpandedIncidentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Filtered Rules
  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (typeFilter !== 'all' && r.target_type !== typeFilter) return false;
      if (statusFilter !== 'all') {
        if (statusFilter === 'paused' && r.is_enabled) return false;
        if (statusFilter !== 'paused' && r.last_status !== statusFilter) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = r.name.toLowerCase().includes(q);
        const matchTarget = r.target_name.toLowerCase().includes(q);
        const matchServer = (r.server_name || '').toLowerCase().includes(q);
        if (!matchName && !matchTarget && !matchServer) return false;
      }
      return true;
    });
  }, [rules, typeFilter, statusFilter, searchQuery]);

  // Filtered Incidents
  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTarget = inc.target_name.toLowerCase().includes(q);
        const matchRule = inc.rule_name.toLowerCase().includes(q);
        const matchMsg = (inc.summary_message || '').toLowerCase().includes(q);
        if (!matchTarget && !matchRule && !matchMsg) return false;
      }
      return true;
    });
  }, [incidents, searchQuery]);

  const isGlobalActive = settings?.is_enabled ?? true;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 animate-fadeIn font-sans">
      {/* 1. Header & Master Control Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-500 via-indigo-600 to-purple-600 flex items-center justify-center shadow-lg shadow-cyan-500/25 shrink-0">
            <Bot className="w-8 h-8 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                Self-Healing & Service Watchdog
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
                  isGlobalActive
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isGlobalActive ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
                  }`}
                />
                {isGlobalActive ? 'Auto-Recovery Active' : 'Watchdog Paused'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Continuously monitors healthchecks and automatically recovers crashed Docker containers and systemd services after 3 consecutive failures.
            </p>
          </div>
        </div>

        {/* Global Action Controls */}
        <div className="flex items-center gap-3 self-end md:self-center">
          <button
            onClick={() => {
              setIsRefreshing(true);
              loadData();
            }}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700/80 transition-all cursor-pointer"
            title="Refresh Status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {/* Master Toggle Button */}
          <button
            onClick={handleToggleGlobal}
            disabled={!canExecute}
            className={`flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer ${
              isGlobalActive
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {isGlobalActive ? 'Engine: ON' : 'Engine: OFF'}
          </button>

          {/* Add Rule Button */}
          {canExecute && (
            <button
              onClick={handleOpenCreate}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-blue-600/25 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Rule
            </button>
          )}
        </div>
      </div>

      {/* 2. Metric Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800/80 shadow-md">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Active Rules</span>
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {statusOverview?.active_rules ?? 0}
            <span className="text-xs text-slate-500 font-normal ml-1.5">
              / {statusOverview?.total_rules ?? 0} total
            </span>
          </div>
          <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Monitored every 30s
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800/80 shadow-md">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Incidents Today</span>
            <Activity className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {statusOverview?.incidents_today ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Automatic recovery triggers</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800/80 shadow-md">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Healthy Recoveries</span>
            <RotateCcw className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">
            {statusOverview?.healthy_recoveries ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Services automatically restored</div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800/80 shadow-md">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Recovery Success Rate</span>
            <Zap className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold text-white">
            {statusOverview && (statusOverview.healthy_recoveries + statusOverview.failed_recoveries) > 0
              ? `${Math.round(
                  (statusOverview.healthy_recoveries /
                    (statusOverview.healthy_recoveries + statusOverview.failed_recoveries)) *
                    100
                )}%`
              : '100%'}
          </div>
          <div className="text-[11px] text-purple-400 mt-1">Zero-downtime target</div>
        </div>
      </div>

      {/* 3. Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setActiveTab('rules')}
            className={`pb-3 text-xs font-bold transition-all relative flex items-center gap-2 cursor-pointer ${
              activeTab === 'rules' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Auto-Restart Rules
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300 font-semibold">
              {rules.length}
            </span>
            {activeTab === 'rules' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-full" />
            )}
          </button>

          <button
            onClick={() => setActiveTab('incidents')}
            className={`pb-3 text-xs font-bold transition-all relative flex items-center gap-2 cursor-pointer ${
              activeTab === 'incidents' ? 'text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Clock className="w-4 h-4" />
            Auto-Healing Incident Log
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-300 font-semibold">
              {incidents.length}
            </span>
            {activeTab === 'incidents' && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500 rounded-full" />
            )}
          </button>
        </div>

        {/* Clear log button when viewing incidents */}
        {activeTab === 'incidents' && incidents.length > 0 && canExecute && (
          <button
            onClick={handleClearIncidents}
            className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1.5 pb-2 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Incident History
          </button>
        )}
      </div>

      {/* 4. TAB 1: Auto-Restart Rules View */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search rule or service name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Type Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-300 px-3 py-1.5 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Targets</option>
                <option value="docker">Docker Container</option>
                <option value="systemd">Systemd Service</option>
                <option value="http_site">HTTP Endpoint</option>
              </select>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-slate-300 px-3 py-1.5 focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Statuses</option>
                <option value="healthy">Healthy</option>
                <option value="unhealthy">Unhealthy</option>
                <option value="cooldown">Cooldown</option>
                <option value="paused">Paused</option>
              </select>
            </div>
          </div>

          {/* Rules Grid */}
          {filteredRules.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
              <Bot className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-white">No auto-recovery rules configured</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Configure auto-restart rules for your mission-critical Docker containers or systemd services to recover automatically from crashes.
              </p>
              {canExecute && (
                <button
                  onClick={handleOpenCreate}
                  className="mt-4 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Create First Rule
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredRules.map((rule) => {
                const isTesting = isTestingRuleId === rule.id;
                const feedback = actionFeedback?.id === rule.id ? actionFeedback : null;

                return (
                  <div
                    key={rule.id}
                    className={`p-5 rounded-2xl bg-slate-900/90 border transition-all shadow-lg flex flex-col justify-between ${
                      rule.is_enabled
                        ? rule.last_status === 'healthy'
                          ? 'border-slate-800 hover:border-slate-700'
                          : 'border-red-900/50 bg-red-950/10'
                        : 'border-slate-800/40 opacity-75'
                    }`}
                  >
                    <div>
                      {/* Top Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              rule.target_type === 'docker'
                                ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                                : rule.target_type === 'systemd'
                                ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20'
                                : 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                            }`}
                          >
                            {rule.target_type === 'docker' ? (
                              <Boxes className="w-5 h-5" />
                            ) : rule.target_type === 'systemd' ? (
                              <Cog className="w-5 h-5" />
                            ) : (
                              <Globe className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              {rule.name}
                            </h3>
                            <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                              <span className="font-mono text-cyan-400 font-semibold">
                                {rule.target_name}
                              </span>
                              {rule.server_name && (
                                <span className="text-slate-500 flex items-center gap-1">
                                  &bull; <ServerIcon className="w-3 h-3" /> {rule.server_name}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Status Badge & Toggle Switch */}
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
                              !rule.is_enabled
                                ? 'bg-slate-800 text-slate-400'
                                : rule.last_status === 'healthy'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                : rule.last_status === 'cooldown'
                                ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                                : 'bg-red-500/10 text-red-400 border border-red-500/30'
                            }`}
                          >
                            {rule.is_enabled ? (
                              rule.last_status === 'healthy' ? (
                                <>
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                  Healthy
                                </>
                              ) : rule.last_status === 'cooldown' ? (
                                <span className="inline-flex items-center gap-1">
                                  <span>Cooldown</span>
                                  {canExecute && (
                                    <button
                                      type="button"
                                      onClick={(e) => handleResetCooldown(rule.id, e)}
                                      className="ml-1 text-[10px] underline hover:text-amber-200 cursor-pointer"
                                      title="Click to reset cooldown period and evaluate auto-recovery immediately"
                                    >
                                      (Reset)
                                    </button>
                                  )}
                                </span>
                              ) : (
                                <>
                                  <AlertTriangle className="w-3 h-3" /> Fail (
                                  {rule.consecutive_failures}/{rule.failure_threshold})
                                </>
                              )
                            ) : (
                              'Disabled'
                            )}
                          </span>

                          {/* Individual ON/OFF Switch */}
                          <button
                            onClick={(e) => handleToggleRule(rule.id, e)}
                            disabled={!canExecute}
                            className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                              rule.is_enabled ? 'bg-blue-600' : 'bg-slate-800 border border-slate-700'
                            }`}
                            title={rule.is_enabled ? 'Click to disable rule' : 'Click to enable rule'}
                          >
                            <div
                              className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                                rule.is_enabled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Rule Policy Details */}
                      <div className="grid grid-cols-3 gap-2 mt-4 p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs text-slate-400">
                        <div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                            Threshold
                          </div>
                          <div className="font-semibold text-slate-200 mt-0.5">
                            {rule.failure_threshold} fails
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                            Cooldown
                          </div>
                          <div className="font-semibold text-slate-200 mt-0.5">
                            {Math.round(rule.cooldown_seconds / 60)} mins
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wider">
                            Action
                          </div>
                          <div className="font-semibold text-slate-200 mt-0.5 capitalize">
                            {rule.action_type.replace('_', ' ')}
                          </div>
                        </div>
                      </div>

                      {/* Health Check Probe Details */}
                      {rule.health_url && (
                        <div className="mt-2 text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                          <Globe className="w-3 h-3 text-cyan-400 shrink-0" />
                          <span className="truncate">{rule.health_url}</span>
                        </div>
                      )}

                      {/* Last error if exists */}
                      {rule.last_error_message && rule.is_enabled && rule.last_status !== 'healthy' && (
                        <div
                          className={`mt-2 p-2 rounded-lg text-[11px] font-mono flex items-start justify-between gap-2 ${
                            rule.last_status === 'cooldown'
                              ? 'bg-amber-950/40 border border-amber-800/50 text-amber-300'
                              : 'bg-red-950/40 border border-red-800/50 text-red-300'
                          }`}
                        >
                          <div className="flex-1">{rule.last_error_message}</div>
                          {rule.last_status === 'cooldown' && canExecute && (
                            <button
                              type="button"
                              onClick={(e) => handleResetCooldown(rule.id, e)}
                              className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[10px] font-sans font-bold border border-amber-500/40 shrink-0 cursor-pointer"
                              title="Reset cooldown timer and evaluate auto-recovery immediately"
                            >
                              Restart Now
                            </button>
                          )}
                        </div>
                      )}

                      {/* Inline feedback if tested */}
                      {feedback && (
                        <div
                          className={`mt-2 p-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 animate-fadeIn ${
                            feedback.success
                              ? 'bg-emerald-950/40 text-emerald-300 border border-emerald-800/50'
                              : 'bg-red-950/40 text-red-300 border border-red-800/50'
                          }`}
                        >
                          {feedback.success ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                          )}
                          <span>{feedback.message}</span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 mt-4">
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {rule.last_checked_at
                          ? `Checked ${formatISTTime(rule.last_checked_at)} IST`
                          : 'Pending first check'}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Reset Cooldown Button (if in cooldown) */}
                        {rule.last_status === 'cooldown' && canExecute && (
                          <button
                            onClick={(e) => handleResetCooldown(rule.id, e)}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-1.5 border border-amber-500/30 transition-all cursor-pointer"
                            title="Reset cooldown period and evaluate auto-recovery immediately"
                          >
                            <RotateCcw className="w-3 h-3 text-amber-400" />
                            <span>Reset Cooldown</span>
                          </button>
                        )}

                        {/* Test Recovery Button */}
                        <button
                          onClick={(e) => handleTestRecovery(rule, e)}
                          disabled={isTesting || !canExecute}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700/80 transition-all cursor-pointer"
                          title="Manually execute recovery action to test"
                        >
                          {isTesting ? (
                            <RefreshCw className="w-3 h-3 animate-spin text-cyan-400" />
                          ) : (
                            <Zap className="w-3 h-3 text-cyan-400" />
                          )}
                          <span>{isTesting ? 'Testing...' : 'Test Recovery'}</span>
                        </button>

                        {/* Edit Button */}
                        {canExecute && (
                          <button
                            onClick={() => handleOpenEdit(rule)}
                            className="p-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
                            title="Edit Rule"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}

                        {/* Delete Button */}
                        {canExecute && (
                          <button
                            onClick={(e) => handleDeleteRule(rule.id, rule.name, e)}
                            className="p-1.5 rounded-lg bg-slate-800/60 hover:bg-red-950/60 text-slate-400 hover:text-red-400 transition-all cursor-pointer"
                            title="Delete Rule"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. TAB 2: Auto-Healing Incident Log View */}
      {activeTab === 'incidents' && (
        <div className="space-y-4">
          {/* Incident Search */}
          <div className="flex items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search incident summary or service..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-950/80 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <span className="text-xs text-slate-400">
              Showing {filteredIncidents.length} incident record{filteredIncidents.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Incidents Feed */}
          {filteredIncidents.length === 0 ? (
            <div className="p-12 text-center border border-dashed border-slate-800 rounded-2xl bg-slate-900/30">
              <CheckCircle2 className="w-10 h-10 text-emerald-500/60 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-white">No auto-healing incidents recorded</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                All monitored services are currently healthy. When a service crashes and is automatically restarted, the event timeline will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIncidents.map((incident) => {
                const isExpanded = expandedIncidentIds.has(incident.id);
                const isHealthy = incident.status === 'restarted_healthy';

                return (
                  <div
                    key={incident.id}
                    className="p-4 rounded-xl bg-slate-900/90 border border-slate-800/80 hover:border-slate-700/80 transition-all shadow-md"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                            isHealthy
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-red-500/10 text-red-400 border border-red-500/20'
                          }`}
                        >
                          {isHealthy ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <XCircle className="w-5 h-5" />
                          )}
                        </div>

                        <div>
                          {/* Highlighted Incident Headline */}
                          <div className="text-sm font-bold text-white tracking-tight">
                            {incident.summary_message ||
                              `Service ${incident.target_name} restarted — ${incident.status}`}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1.5">
                            <span className="flex items-center gap-1 font-mono text-cyan-400">
                              <Boxes className="w-3 h-3" /> {incident.target_name}
                            </span>
                            {incident.server_name && (
                              <span className="flex items-center gap-1">
                                <ServerIcon className="w-3 h-3" /> {incident.server_name}
                              </span>
                            )}
                            <span className="text-slate-500">&bull;</span>
                            <span className="text-slate-400">
                              Action: <span className="text-slate-200">{incident.action_taken}</span>
                            </span>
                          </div>

                          <div className="text-xs text-slate-400 mt-1">
                            <span className="text-red-400 font-medium">Trigger Reason:</span>{' '}
                            {incident.trigger_reason}
                          </div>
                        </div>
                      </div>

                      {/* Status Badge & Timestamp */}
                      <div className="flex items-center gap-3 self-end md:self-center">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold border ${
                            isHealthy
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/10 text-red-400 border-red-500/30'
                          }`}
                        >
                          {isHealthy
                            ? `Healthy in ${incident.recovery_duration_seconds || 12}s`
                            : 'Failed Recovery'}
                        </span>

                        <div className="text-right text-xs text-slate-500">
                          <div className="font-medium text-slate-300">{formatISTTime(incident.created_at)} IST</div>
                          <div className="text-[10px]">
                            {formatISTDate(incident.created_at)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Collapsible Execution Logs */}
                    {incident.log_details && (
                      <div className="mt-3 pt-3 border-t border-slate-800/80">
                        <button
                          onClick={() => toggleIncidentLog(incident.id)}
                          className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          {isExpanded ? 'Hide Diagnostics Log' : 'View Diagnostics & Recovery Log'}
                        </button>

                        {isExpanded && (
                          <pre className="mt-2 p-3 rounded-lg bg-black/60 border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap">
                            {incident.log_details}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 6. Create / Edit Rule Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#0e1526] border border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl custom-scrollbar">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center border border-blue-500/20">
                  <Bot className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-white">
                  {editingRule ? 'Edit Auto-Recovery Rule' : 'New Auto-Recovery Rule'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-6 space-y-4 text-xs">
              {/* Rule Name */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Rule Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Billing API Auto-Recovery"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Target Type Selector */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Target Type</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, target_type: 'docker' })}
                    className={`py-2 px-3 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      formData.target_type === 'docker'
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Boxes className="w-4 h-4" />
                    Docker Container
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, target_type: 'systemd' })}
                    className={`py-2 px-3 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      formData.target_type === 'systemd'
                        ? 'bg-purple-600/20 border-purple-500 text-purple-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Cog className="w-4 h-4" />
                    Systemd Service
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, target_type: 'http_site' })}
                    className={`py-2 px-3 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      formData.target_type === 'http_site'
                        ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300 font-bold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    HTTP Site
                  </button>
                </div>
              </div>

              {/* Target Name & Server */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    {formData.target_type === 'docker'
                      ? 'Container Name'
                      : formData.target_type === 'systemd'
                      ? 'Service Unit Name'
                      : 'Endpoint Identifier'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={
                      formData.target_type === 'docker'
                        ? 'e.g. billing-api'
                        : formData.target_type === 'systemd'
                        ? 'e.g. nginx or redis'
                        : 'e.g. my-app'
                    }
                    value={formData.target_name}
                    onChange={(e) => setFormData({ ...formData, target_name: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Target Server</label>
                  <select
                    value={formData.server_id || ''}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        server_id: e.target.value ? Number(e.target.value) : undefined
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Host Machine (Local / Auto-detect across servers)</option>
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.ip_address})
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Auto-probes local machine and all connected servers if left default.
                  </p>
                </div>
              </div>

              {/* Failure Threshold & Action */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Failure Threshold (Consecutive Fails)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formData.failure_threshold}
                    onChange={(e) =>
                      setFormData({ ...formData, failure_threshold: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Triggers auto-restart after failing this many consecutive healthchecks.
                  </p>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Action Type</label>
                  <select
                    value={formData.action_type}
                    onChange={(e) => setFormData({ ...formData, action_type: e.target.value as any })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 focus:outline-none focus:border-blue-500"
                  >
                    <option value="restart">Automatic Restart</option>
                    <option value="start">Start Container / Service</option>
                    <option value="custom_command">Custom Shell Command</option>
                  </select>
                </div>
              </div>

              {/* Optional Health Check Probe URL */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Optional HTTP Healthcheck URL
                </label>
                <input
                  type="url"
                  placeholder="e.g. http://localhost:8080/health"
                  value={formData.health_url || ''}
                  onChange={(e) => setFormData({ ...formData, health_url: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white placeholder-slate-500 font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Custom Command if selected */}
              {formData.action_type === 'custom_command' && (
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Custom Recovery Command
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. systemctl restart billing-api && docker restart worker"
                    value={formData.custom_command || ''}
                    onChange={(e) => setFormData({ ...formData, custom_command: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

              {/* Cooldown & Limits */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Cooldown (Seconds)
                  </label>
                  <input
                    type="number"
                    min={30}
                    max={3600}
                    value={formData.cooldown_seconds}
                    onChange={(e) =>
                      setFormData({ ...formData, cooldown_seconds: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Prevents restart storms (e.g. 300s = 5m).
                  </p>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Max Restarts / Hour
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={formData.max_restart_attempts}
                    onChange={(e) =>
                      setFormData({ ...formData, max_restart_attempts: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-white focus:outline-none focus:border-blue-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Stops if failing continuously.</p>
                </div>
              </div>

              {/* Enable Rule Switch */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 mt-2">
                <div>
                  <div className="text-xs font-semibold text-white">Enable Rule Immediately</div>
                  <div className="text-[10px] text-slate-400">
                    Watchdog will immediately start evaluating this service.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, is_enabled: !formData.is_enabled })}
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors cursor-pointer ${
                    formData.is_enabled ? 'bg-blue-600' : 'bg-slate-800 border border-slate-700'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      formData.is_enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold shadow-lg shadow-blue-600/30 transition-all cursor-pointer"
                >
                  {editingRule ? 'Update Rule' : 'Create Auto-Recovery Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
