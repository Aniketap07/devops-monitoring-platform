import React, { useState, useEffect } from 'react';
import {
  Bell,
  Plus,
  Trash2,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  X,
  Sliders,
  Send,
  Zap,
  Globe,
  Radio,
  ToggleLeft,
  ToggleRight,
  ExternalLink,
  RotateCcw,
  Activity
} from 'lucide-react';
import { PingAlertRule, AlertItem } from '../types';
import { api } from '../services/api';
import { formatISTDateTime } from '../utils/timeUtils';

interface PingAlertManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAlertTriggered?: () => void;
  initialTarget?: { target: string; label?: string } | null;
}

export const PingAlertManagerModal: React.FC<PingAlertManagerModalProps> = ({
  isOpen,
  onClose,
  onAlertTriggered,
  initialTarget
}) => {
  const [rules, setRules] = useState<PingAlertRule[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [testSending, setTestSending] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Form state for creating a new custom ping rule
  const [newTarget, setNewTarget] = useState<string>('8.8.8.8');
  const [newLabel, setNewLabel] = useState<string>('Google DNS');
  const [newLossThreshold, setNewLossThreshold] = useState<number>(20);
  const [newLatencyThreshold, setNewLatencyThreshold] = useState<number>(100);
  const [newConsecutiveFailures, setNewConsecutiveFailures] = useState<number>(3);
  const [newLevel, setNewLevel] = useState<'warning' | 'critical'>('critical');
  const [newNotifyChannels, setNewNotifyChannels] = useState<boolean>(true);

  useEffect(() => {
    if (initialTarget && initialTarget.target) {
      setNewTarget(initialTarget.target);
      setNewLabel(initialTarget.label || initialTarget.target);
    }
  }, [initialTarget]);

  const fetchRulesAndAlerts = async () => {
    setIsLoading(true);
    try {
      const [rulesData, alertsData] = await Promise.all([
        api.getPingAlertRules(),
        api.getAlerts(false, 20)
      ]);
      setRules(rulesData);
      setAlerts(alertsData.filter(a => a.alert_type === 'ping_loss' || a.alert_type.includes('ping')));
    } catch (err: any) {
      console.error('Failed to load ping rules/alerts:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchRulesAndAlerts();
    }
  }, [isOpen]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTarget.trim()) return;
    setIsSaving(true);
    setFeedbackMsg(null);
    try {
      const failuresCount = Math.max(1, Number(newConsecutiveFailures) || 1);
      await api.createPingAlertRule({
        target: newTarget.trim(),
        label: newLabel.trim() || newTarget.trim(),
        loss_threshold_percent: Number(newLossThreshold),
        latency_threshold_ms: newLatencyThreshold > 0 ? Number(newLatencyThreshold) : null,
        consecutive_failures: failuresCount,
        level: newLevel,
        is_enabled: true,
        notify_channels: newNotifyChannels
      });
      setFeedbackMsg({
        text: `Alert rule for '${newTarget}' created with ${failuresCount}x consecutive failure requirement!`,
        type: 'success'
      });
      setNewTarget('');
      setNewLabel('');
      await fetchRulesAndAlerts();
    } catch (err: any) {
      setFeedbackMsg({ text: err?.message || 'Failed to create ping rule', type: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateRuleCount = async (rule: PingAlertRule, delta: number) => {
    const nextCount = Math.max(1, Math.min(50, (rule.consecutive_failures || 1) + delta));
    if (nextCount === rule.consecutive_failures) return;
    try {
      await api.updatePingAlertRule(rule.id, {
        target: rule.target,
        label: rule.label,
        loss_threshold_percent: rule.loss_threshold_percent,
        latency_threshold_ms: rule.latency_threshold_ms,
        consecutive_failures: nextCount,
        level: rule.level,
        is_enabled: rule.is_enabled,
        notify_channels: rule.notify_channels
      });
      setRules(prev => prev.map(r => (r.id === rule.id ? { ...r, consecutive_failures: nextCount } : r)));
    } catch (err) {
      console.error('Failed to update consecutive failure count:', err);
    }
  };

  const handleToggleRule = async (rule: PingAlertRule) => {
    try {
      await api.updatePingAlertRule(rule.id, {
        target: rule.target,
        label: rule.label,
        loss_threshold_percent: rule.loss_threshold_percent,
        latency_threshold_ms: rule.latency_threshold_ms,
        consecutive_failures: rule.consecutive_failures,
        level: rule.level,
        is_enabled: !rule.is_enabled,
        notify_channels: rule.notify_channels
      });
      setRules(prev => prev.map(r => (r.id === rule.id ? { ...r, is_enabled: !r.is_enabled } : r)));
    } catch (err) {
      console.error('Failed to toggle rule:', err);
    }
  };

  const handleDeleteRule = async (ruleId: number) => {
    try {
      await api.deletePingAlertRule(ruleId);
      setRules(prev => prev.filter(r => r.id !== ruleId));
    } catch (err) {
      console.error('Failed to delete rule:', err);
    }
  };

  const handleResolveAlert = async (alertId: number) => {
    try {
      await api.resolveAlert(alertId);
      setAlerts(prev => prev.filter(a => a.id !== alertId));
      if (onAlertTriggered) onAlertTriggered();
    } catch (err) {
      console.error('Failed to resolve alert:', err);
    }
  };

  const handleSendTestPingAlert = async () => {
    setTestSending(true);
    setFeedbackMsg(null);
    try {
      await api.triggerPingAlert({
        target: '8.8.8.8',
        label: 'Google DNS (Test Alert)',
        packet_loss_percent: 100,
        rtt_avg_ms: null,
        server_id: 1,
        server_name: 'DevOpsHub Engine',
        is_test: true
      });
      setFeedbackMsg({ text: '🚨 Test ping loss alert fired and dispatched to notification channels!', type: 'success' });
      await fetchRulesAndAlerts();
      if (onAlertTriggered) onAlertTriggered();
    } catch (err: any) {
      setFeedbackMsg({ text: err?.message || 'Failed to dispatch test alert', type: 'error' });
    } finally {
      setTestSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <Bell className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">ICMP Ping Loss &amp; Latency Alerts</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-rose-500/10 text-rose-300 border border-rose-500/30">
                  INCIDENT AUTOMATION
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Trigger real-time incident notifications when packet loss or latency breaches your thresholds.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSendTestPingAlert}
              disabled={testSending}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition flex items-center gap-1.5 border border-slate-700 disabled:opacity-50 cursor-pointer"
              title="Dispatch simulated ping loss alert"
            >
              <Zap className={`w-3.5 h-3.5 text-amber-400 ${testSending ? 'animate-spin' : ''}`} />
              <span>{testSending ? 'Firing...' : 'Test Alert'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feedback message banner */}
        {feedbackMsg && (
          <div
            className={`px-6 py-2.5 text-xs font-medium border-b flex items-center justify-between ${
              feedbackMsg.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span>{feedbackMsg.text}</span>
            <button
              type="button"
              onClick={() => setFeedbackMsg(null)}
              className="text-slate-400 hover:text-white ml-2"
            >
              &times;
            </button>
          </div>
        )}

        {/* Body (Scrollable) */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Create Alert Rule Form */}
          <form onSubmit={handleCreateRule} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
                  Add Ping Loss Alert Rule
                </h4>
              </div>
              <span className="text-[11px] text-slate-500 font-mono">Dispatches to Slack, Discord &amp; Webhooks</span>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Quick Targets:</span>
              {[
                { label: 'Google DNS', ip: '8.8.8.8', loss: 20, count: 3 },
                { label: 'Firewall Gateway', ip: '192.168.1.251', loss: 10, count: 2 },
                { label: 'Cloudflare', ip: '1.1.1.1', loss: 20, count: 3 },
                { label: 'All Targets (*)', ip: '*', loss: 30, count: 3 }
              ].map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setNewTarget(p.ip);
                    setNewLabel(p.label);
                    setNewLossThreshold(p.loss);
                    setNewConsecutiveFailures(p.count);
                  }}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 border border-slate-800 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300 transition cursor-pointer"
                >
                  + {p.label} ({p.ip})
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              <div className="sm:col-span-4">
                <label className="text-[11px] text-slate-400 block mb-1">Target Host / IP:</label>
                <input
                  type="text"
                  value={newTarget}
                  onChange={e => setNewTarget(e.target.value)}
                  placeholder="e.g. 8.8.8.8, 192.168.1.251, *"
                  required
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] text-slate-400 block mb-1">Display Label:</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={e => setNewLabel(e.target.value)}
                  placeholder="e.g. Firewall Router"
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] text-slate-400 block mb-1">Packet Loss Threshold (%):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    value={newLossThreshold}
                    onChange={e => setNewLossThreshold(Math.max(1, Math.min(100, Number(e.target.value))))}
                    className="w-20 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono outline-none focus:border-cyan-500 text-center"
                  />
                  <select
                    value={[10, 20, 25, 50, 100].includes(newLossThreshold) ? newLossThreshold : 'custom'}
                    onChange={e => {
                      if (e.target.value !== 'custom') {
                        setNewLossThreshold(Number(e.target.value));
                      }
                    }}
                    className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-2 text-xs text-slate-300 outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value={10}>&gt; 10% (Low)</option>
                    <option value={20}>&gt; 20% (Default)</option>
                    <option value={25}>&gt; 25% (Noticeable)</option>
                    <option value={50}>&gt; 50% (High)</option>
                    <option value={100}>100% (Total Timeout)</option>
                    <option value="custom">Custom %</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="text-[11px] text-slate-400 block mb-1">Latency Ceiling (ms):</label>
                <select
                  value={newLatencyThreshold}
                  onChange={e => setNewLatencyThreshold(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2 py-2 text-xs text-white outline-none focus:border-cyan-500 cursor-pointer"
                >
                  <option value={0}>Disabled</option>
                  <option value={50}>&gt; 50 ms</option>
                  <option value={100}>&gt; 100 ms</option>
                  <option value={200}>&gt; 200 ms</option>
                </select>
              </div>

              <div className="sm:col-span-8">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-sky-400" />
                    <span>Consecutive Loss Count (Breaches before alert):</span>
                  </label>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Alert triggers when loss persists for {newConsecutiveFailures}x checks
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    step={1}
                    value={newConsecutiveFailures}
                    onChange={e => setNewConsecutiveFailures(Math.max(1, Math.min(50, Number(e.target.value))))}
                    className="w-16 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-sky-400 font-mono font-bold outline-none focus:border-cyan-500 text-center"
                    title="Required consecutive breaches before sending alert"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap flex-1">
                    {[
                      { label: '1x (Immediate)', count: 1 },
                      { label: '2x (Fast)', count: 2 },
                      { label: '3x (Recommended)', count: 3 },
                      { label: '5x (Strict)', count: 5 }
                    ].map(p => (
                      <button
                        key={p.count}
                        type="button"
                        onClick={() => setNewConsecutiveFailures(p.count)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                          newConsecutiveFailures === p.count
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50 font-bold shadow-sm'
                            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-slate-700'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-900">
              <div className="flex items-center gap-4 text-xs font-mono">
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                  <input
                    type="radio"
                    name="level"
                    value="critical"
                    checked={newLevel === 'critical'}
                    onChange={() => setNewLevel('critical')}
                    className="accent-rose-500"
                  />
                  <span className="text-rose-400 font-bold">Critical</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                  <input
                    type="radio"
                    name="level"
                    value="warning"
                    checked={newLevel === 'warning'}
                    onChange={() => setNewLevel('warning')}
                    className="accent-amber-500"
                  />
                  <span className="text-amber-400 font-bold">Warning</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-slate-400 ml-2">
                  <input
                    type="checkbox"
                    checked={newNotifyChannels}
                    onChange={e => setNewNotifyChannels(e.target.checked)}
                    className="accent-cyan-500 rounded"
                  />
                  <span>Dispatch Webhooks</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={isSaving || !newTarget.trim()}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Saving...' : 'Add Alert Rule'}</span>
              </button>
            </div>
          </form>

          {/* Active Ping Alert Rules List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <span>Active Ping Alert Rules ({rules.length})</span>
              </h4>
              <button
                type="button"
                onClick={fetchRulesAndAlerts}
                className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Refresh</span>
              </button>
            </div>

            {rules.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 bg-slate-950/50 rounded-xl border border-slate-800">
                No custom ping alert rules configured yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {rules.map(rule => (
                  <div
                    key={rule.id}
                    className={`p-3.5 rounded-xl border transition flex flex-col justify-between ${
                      rule.is_enabled
                        ? 'bg-slate-950 border-slate-800'
                        : 'bg-slate-950/40 border-slate-800/50 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              rule.is_enabled ? (rule.level === 'critical' ? 'bg-rose-400' : 'bg-amber-400') : 'bg-slate-600'
                            }`}
                          />
                          <strong className="text-xs font-bold text-white truncate" title={rule.label || rule.target}>
                            {rule.label || rule.target}
                          </strong>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleRule(rule)}
                            className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                            title={rule.is_enabled ? 'Disable rule' : 'Enable rule'}
                          >
                            {rule.is_enabled ? (
                              <ToggleRight className="w-5 h-5 text-emerald-400" />
                            ) : (
                              <ToggleLeft className="w-5 h-5 text-slate-600" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(rule.id)}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                            title="Delete rule"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 text-xs font-mono space-y-1 text-slate-300">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">Target IP:</span>
                          <span className="text-cyan-300 font-bold">{rule.target}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">Trigger Loss:</span>
                          <span className="text-rose-400 font-bold">&gt;= {rule.loss_threshold_percent}%</span>
                        </div>
                        {rule.latency_threshold_ms && (
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-500">Latency Alert:</span>
                            <span className="text-amber-400 font-bold">&gt;= {rule.latency_threshold_ms}ms</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px] pt-0.5">
                          <span className="text-slate-400 flex items-center gap-1">
                            <Activity className="w-3 h-3 text-sky-400" />
                            <span>Consecutive Failures:</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleUpdateRuleCount(rule, -1)}
                              disabled={(rule.consecutive_failures || 1) <= 1}
                              className="w-4 h-4 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center font-bold text-[10px] cursor-pointer"
                              title="Decrease required consecutive failure count"
                            >
                              -
                            </button>
                            <span className="text-sky-300 font-bold px-1.5 py-0.2 rounded bg-sky-500/10 border border-sky-500/20 text-[10px]">
                              &gt;= {rule.consecutive_failures || 1}x {(rule.consecutive_failures || 1) === 1 ? '(Instant)' : 'Drops'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleUpdateRuleCount(rule, 1)}
                              disabled={(rule.consecutive_failures || 1) >= 50}
                              className="w-4 h-4 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 text-white flex items-center justify-center font-bold text-[10px] cursor-pointer"
                              title="Increase required consecutive failure count"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-900 flex items-center justify-between text-[10px] font-mono text-slate-500">
                      <span className={`uppercase font-bold ${rule.level === 'critical' ? 'text-rose-400' : 'text-amber-400'}`}>
                        {rule.level}
                      </span>
                      <span>{rule.notify_channels ? 'Webhooks Active' : 'In-App Only'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Triggered Ping Incidents Log */}
          {alerts.length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400 animate-pulse" />
                  <span>Unresolved Ping Loss Incidents ({alerts.length})</span>
                </h4>
              </div>

              <div className="space-y-2">
                {alerts.map(a => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase bg-rose-500/20 text-rose-300">
                          {a.level}
                        </span>
                        <strong className="text-white font-mono">{a.message}</strong>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono block mt-1">
                        Detected: {formatISTDateTime(a.created_at, true)} IST
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleResolveAlert(a.id)}
                      className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition shrink-0 cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs font-mono text-slate-400">
          <span>Continuous ICMP probe engine monitors target packet drops automatically.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
