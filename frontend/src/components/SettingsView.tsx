import React, { useState, useEffect } from 'react';
import {
  Settings,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Clock,
  Terminal,
  Database,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Server,
  Info,
  Bell,
  Send
} from 'lucide-react';
import { AuditLog, AppSettings, SystemHealth, AlertSettings, AlertItem } from '../types';
import { api } from '../services/api';
import { formatISTDateTime } from '../utils/timeUtils';

interface SettingsViewProps {
  settings: AppSettings | null;
  health: SystemHealth | null;
  auditLogs: AuditLog[];
  onRefreshSettings: () => void;
  onRefreshAudit: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  health,
  auditLogs,
  onRefreshSettings,
  onRefreshAudit
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isTogglingDemo, setIsTogglingDemo] = useState(false);

  // Alert Settings state
  const [alertSettings, setAlertSettings] = useState<AlertSettings>({
    cpu_threshold: 85,
    ram_threshold: 90,
    disk_threshold: 85,
    cpu_duration_seconds: 60,
    ram_duration_seconds: 60,
    disk_duration_seconds: 120,
    cooldown_minutes: 15,
    consecutive_failure_threshold: 1,
    notify_recovery: true,
    alert_severity: 'warning',
    webhook_url: '',
    telegram_bot_token: '',
    telegram_chat_id: '',
    discord_webhook_url: '',
    slack_webhook_url: '',
    google_chat_webhook_url: '',
    is_enabled: true
  });
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [isSavingAlerts, setIsSavingAlerts] = useState(false);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);
  const [testingChannel, setTestingChannel] = useState<string | null>(null);
  const [alertStatusMsg, setAlertStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    api.getAlertSettings().then((s) => {
      if (s) {
        setAlertSettings({
          ...s,
          webhook_url: s.webhook_url || '',
          telegram_bot_token: s.telegram_bot_token || '',
          telegram_chat_id: s.telegram_chat_id || '',
          discord_webhook_url: s.discord_webhook_url || '',
          slack_webhook_url: s.slack_webhook_url || '',
          google_chat_webhook_url: s.google_chat_webhook_url || ''
        });
      }
    }).catch(console.error);

    api.getAlerts().then(setAlerts).catch(console.error);
  }, []);

  const handleTestChannel = async (channel: 'discord' | 'telegram' | 'slack' | 'google_chat') => {
    setTestingChannel(channel);
    setAlertStatusMsg(null);
    try {
      if (channel === 'discord') {
        if (!alertSettings.discord_webhook_url) throw new Error('Enter a Discord Webhook URL first.');
        await api.testNotificationChannel({ channel: 'discord', url: alertSettings.discord_webhook_url });
        setAlertStatusMsg({ text: 'Discord test embed dispatched successfully!' });
      } else if (channel === 'telegram') {
        if (!alertSettings.telegram_bot_token || !alertSettings.telegram_chat_id) throw new Error('Enter Telegram Bot Token and Chat ID.');
        await api.testNotificationChannel({ channel: 'telegram', token: alertSettings.telegram_bot_token, chat_id: alertSettings.telegram_chat_id });
        setAlertStatusMsg({ text: 'Telegram test notification delivered!' });
      } else if (channel === 'slack') {
        if (!alertSettings.slack_webhook_url) throw new Error('Enter a Slack Webhook URL first.');
        await api.testNotificationChannel({ channel: 'slack', url: alertSettings.slack_webhook_url });
        setAlertStatusMsg({ text: 'Slack test message delivered!' });
      } else if (channel === 'google_chat') {
        if (!alertSettings.google_chat_webhook_url) throw new Error('Enter a Google Chat Webhook URL first.');
        await api.testNotificationChannel({ channel: 'google_chat', url: alertSettings.google_chat_webhook_url });
        setAlertStatusMsg({ text: 'Google Chat test message delivered!' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Channel test failed';
      setAlertStatusMsg({ text: msg, isError: true });
    } finally {
      setTestingChannel(null);
    }
  };

  const handleSaveAlerts = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingAlerts(true);
    setAlertStatusMsg(null);
    try {
      const updated = await api.updateAlertSettings({
        ...alertSettings,
        webhook_url: alertSettings.webhook_url?.trim() || null,
        google_chat_webhook_url: alertSettings.google_chat_webhook_url?.trim() || null
      });
      setAlertSettings({
        ...updated,
        webhook_url: updated.webhook_url || '',
        google_chat_webhook_url: updated.google_chat_webhook_url || ''
      });
      setAlertStatusMsg({ text: 'Threshold rules & webhook saved successfully.' });
    } catch (err: any) {
      setAlertStatusMsg({ text: err.message || 'Failed to save alert settings', isError: true });
    } finally {
      setIsSavingAlerts(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!alertSettings.webhook_url?.trim()) {
      setAlertStatusMsg({ text: 'Please enter a webhook URL first.', isError: true });
      return;
    }
    setIsTestingWebhook(true);
    setAlertStatusMsg(null);
    try {
      await api.testAlertWebhook();
      setAlertStatusMsg({ text: 'Test alert notification sent to webhook!' });
    } catch (err: any) {
      setAlertStatusMsg({ text: `Webhook test failed: ${err.message}`, isError: true });
    } finally {
      setIsTestingWebhook(false);
    }
  };

  const handleToggleDemo = async () => {
    setIsTogglingDemo(true);
    try {
      await api.toggleDemo();
      onRefreshSettings();
      onRefreshAudit();
    } catch (err: any) {
      alert(`Failed to toggle demo mode: ${err.message}`);
    } finally {
      setIsTogglingDemo(false);
    }
  };

  const filteredLogs = auditLogs.filter((log) =>
    log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
    log.resource_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (log.details && log.details.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="p-8 space-y-8 max-w-7xl mx-auto">
      {/* Settings Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Environment & Demo Mode */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <Settings className="w-5 h-5 text-blue-400" />
              <div>
                <h3 className="text-sm font-semibold text-white">Environment Configuration</h3>
                <p className="text-xs text-slate-400">Runtime toggles and operational mode</p>
              </div>
            </div>
            <button
              onClick={onRefreshSettings}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition"
              title="Refresh Settings"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Demo Mode Toggle Card */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-white flex items-center gap-2">
                <span>Demo & Telemetry Simulation</span>
                {settings?.demo_mode ? (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                    ACTIVE
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">
                    STRICT SSH
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 max-w-sm">
                When enabled, unreachable test nodes fallback to realistic telemetry so all dashboards remain functional during evaluations.
              </p>
            </div>

            <button
              onClick={handleToggleDemo}
              disabled={isTogglingDemo}
              className={`p-2 rounded-lg text-xs font-semibold transition flex items-center gap-2 ${
                settings?.demo_mode
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {isTogglingDemo ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : settings?.demo_mode ? (
                <ToggleRight className="w-6 h-6 text-amber-400" />
              ) : (
                <ToggleLeft className="w-6 h-6 text-slate-500" />
              )}
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded bg-slate-950/40 border border-slate-800/80">
              <span className="text-slate-400">SSH Connect Timeout</span>
              <span className="font-mono text-slate-200">{settings?.ssh_timeout_seconds || 5} seconds</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-slate-950/40 border border-slate-800/80">
              <span className="text-slate-400">Docker Proxy Timeout</span>
              <span className="font-mono text-slate-200">{settings?.docker_timeout_seconds || 5} seconds</span>
            </div>
          </div>
        </div>

        {/* Security & Cryptography */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              <div>
                <h3 className="text-sm font-semibold text-white">Security & Zero-Exposure Policy</h3>
                <p className="text-xs text-slate-400">Cryptographic protection for credentials</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Fernet AES-256 Active Encryption</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              All stored SSH passwords and private keys are encrypted at rest using Fernet symmetric encryption.
              Backend schemas explicitly exclude credential fields from all serialization models to guarantee credentials never reach the browser.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded bg-slate-950/40 border border-slate-800/80">
              <span className="text-slate-400">Database Storage</span>
              <span className="font-mono text-slate-200">SQLite (devopshub.db)</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded bg-slate-950/40 border border-slate-800/80">
              <span className="text-slate-400">Host OS Environment</span>
              <span className="font-mono text-slate-200">{settings?.host_os || 'Linux'}</span>
            </div>
          </div>
        </div>

        {/* Proactive Resource Alerts & Webhook Integration */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-4 md:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-white">Resource Threshold Alerts & Webhooks</h3>
                <p className="text-xs text-slate-400">Configure automated utilization limits and notification endpoints</p>
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs select-none">
              <input
                type="checkbox"
                checked={alertSettings.is_enabled}
                onChange={(e) => setAlertSettings({ ...alertSettings, is_enabled: e.target.checked })}
                className="rounded border-slate-700 text-amber-500 focus:ring-0 bg-slate-950"
              />
              <span className="text-slate-300 font-medium">Alerts Active</span>
            </label>
          </div>

          {alertStatusMsg && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                alertStatusMsg.isError
                  ? 'bg-rose-950/40 border border-rose-500/30 text-rose-300'
                  : 'bg-emerald-950/40 border border-emerald-500/30 text-emerald-300'
              }`}
            >
              {alertStatusMsg.isError ? (
                <AlertCircle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{alertStatusMsg.text}</span>
            </div>
          )}

          <form onSubmit={handleSaveAlerts} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* CPU Alert Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-300 font-semibold text-xs">CPU Threshold (%)</label>
                    <span className="font-mono text-amber-400 font-bold text-xs">{alertSettings.cpu_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={alertSettings.cpu_threshold}
                    onChange={(e) => setAlertSettings({ ...alertSettings, cpu_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block">Trigger when CPU exceeds limit</span>
                </div>

                <div className="space-y-1.5 pt-2.5 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1 font-medium text-[11px]">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Sustained Duration</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">
                      {(alertSettings.cpu_duration_seconds ?? 60) === 0 ? 'Instant' : `${alertSettings.cpu_duration_seconds ?? 60}s`}
                    </span>
                  </div>
                  <select
                    value={alertSettings.cpu_duration_seconds ?? 60}
                    onChange={(e) => setAlertSettings({ ...alertSettings, cpu_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-cyan-500 text-xs cursor-pointer"
                  >
                    <option value={0}>0s (Immediate / No Delay)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 minute)</option>
                    <option value={120}>120 seconds (2 minutes)</option>
                    <option value={300}>300 seconds (5 minutes)</option>
                    <option value={600}>600 seconds (10 minutes)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block">Alert only if CPU stays high for duration</span>
                </div>
              </div>

              {/* RAM Alert Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-300 font-semibold text-xs">RAM Threshold (%)</label>
                    <span className="font-mono text-amber-400 font-bold text-xs">{alertSettings.ram_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={alertSettings.ram_threshold}
                    onChange={(e) => setAlertSettings({ ...alertSettings, ram_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block">Trigger when Memory exceeds limit</span>
                </div>

                <div className="space-y-1.5 pt-2.5 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1 font-medium text-[11px]">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Sustained Duration</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">
                      {(alertSettings.ram_duration_seconds ?? 60) === 0 ? 'Instant' : `${alertSettings.ram_duration_seconds ?? 60}s`}
                    </span>
                  </div>
                  <select
                    value={alertSettings.ram_duration_seconds ?? 60}
                    onChange={(e) => setAlertSettings({ ...alertSettings, ram_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-cyan-500 text-xs cursor-pointer"
                  >
                    <option value={0}>0s (Immediate / No Delay)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 minute)</option>
                    <option value={120}>120 seconds (2 minutes)</option>
                    <option value={300}>300 seconds (5 minutes)</option>
                    <option value={600}>600 seconds (10 minutes)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block">Alert only if Memory stays high for duration</span>
                </div>
              </div>

              {/* Disk Alert Box */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-slate-300 font-semibold text-xs">Disk Threshold (%)</label>
                    <span className="font-mono text-amber-400 font-bold text-xs">{alertSettings.disk_threshold}%</span>
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={alertSettings.disk_threshold}
                    onChange={(e) => setAlertSettings({ ...alertSettings, disk_threshold: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-[10px] text-slate-500 block">Trigger when Root Disk exceeds limit</span>
                </div>

                <div className="space-y-1.5 pt-2.5 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="flex items-center gap-1 font-medium text-[11px]">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Sustained Duration</span>
                    </span>
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">
                      {(alertSettings.disk_duration_seconds ?? 120) === 0 ? 'Instant' : `${alertSettings.disk_duration_seconds ?? 120}s`}
                    </span>
                  </div>
                  <select
                    value={alertSettings.disk_duration_seconds ?? 120}
                    onChange={(e) => setAlertSettings({ ...alertSettings, disk_duration_seconds: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono focus:outline-none focus:border-cyan-500 text-xs cursor-pointer"
                  >
                    <option value={0}>0s (Immediate / No Delay)</option>
                    <option value={30}>30 seconds</option>
                    <option value={60}>60 seconds (1 minute)</option>
                    <option value={120}>120 seconds (2 minutes)</option>
                    <option value={300}>300 seconds (5 minutes)</option>
                    <option value={600}>600 seconds (10 minutes)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block">Alert only if Disk stays full for duration</span>
                </div>
              </div>
            </div>

            {/* Smart Incident Policy & Cooldown Section */}
            <div className="pt-2 border-t border-slate-800 space-y-3">
              <span className="text-white font-semibold text-xs block">
                Smart Incident Triggering & Recovery Policies
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Alert Cooldown */}
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                  <label className="block text-slate-300 font-medium text-xs">Alert Cooldown Period</label>
                  <select
                    value={alertSettings.cooldown_minutes ?? 15}
                    onChange={(e) => setAlertSettings({ ...alertSettings, cooldown_minutes: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono text-xs focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes (1 hour)</option>
                    <option value={120}>120 minutes (2 hours)</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block">Prevents repeated notification spam during ongoing incidents</span>
                </div>

                {/* Default Severity */}
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
                  <label className="block text-slate-300 font-medium text-xs">Default Incident Severity</label>
                  <select
                    value={alertSettings.alert_severity || 'warning'}
                    onChange={(e) => setAlertSettings({ ...alertSettings, alert_severity: e.target.value as any })}
                    className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-slate-200 font-mono text-xs focus:outline-none focus:border-amber-500 cursor-pointer"
                  >
                    <option value="info">INFO - Informational notice</option>
                    <option value="warning">WARNING - Attention required</option>
                    <option value="critical">CRITICAL - Immediate intervention</option>
                  </select>
                  <span className="text-[10px] text-slate-500 block">Classification level assigned to threshold breaches</span>
                </div>

                {/* Recovery Notifications */}
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex flex-col justify-between">
                  <div>
                    <label className="block text-slate-300 font-medium text-xs mb-1">Recovery Alerts</label>
                    <p className="text-[10px] text-slate-400">Dispatch confirmation when metrics return below thresholds.</p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer mt-2">
                    <input
                      type="checkbox"
                      checked={alertSettings.notify_recovery !== false}
                      onChange={(e) => setAlertSettings({ ...alertSettings, notify_recovery: e.target.checked })}
                      className="rounded border-slate-700 text-emerald-500 focus:ring-0 bg-slate-900"
                    />
                    <span className="text-xs text-emerald-400 font-medium">Send Recovery Notification</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Multi-Channel Alerts Section */}
            <div className="pt-2 border-t border-slate-800 space-y-4">
              <span className="text-white font-semibold text-xs block">
                Multi-Channel Incident Dispatchers
              </span>

              {/* Discord */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Discord Webhook URL</span>
                  <button
                    type="button"
                    onClick={() => handleTestChannel('discord')}
                    disabled={testingChannel === 'discord' || !alertSettings.discord_webhook_url}
                    className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 text-[11px] font-medium transition disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    {testingChannel === 'discord' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    <span>Test Discord</span>
                  </button>
                </div>
                <input
                  type="url"
                  placeholder="https://discord.com/api/webhooks/..."
                  value={alertSettings.discord_webhook_url || ''}
                  onChange={(e) => setAlertSettings({ ...alertSettings, discord_webhook_url: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Telegram */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Telegram Bot Token & Chat ID</span>
                  <button
                    type="button"
                    onClick={() => handleTestChannel('telegram')}
                    disabled={testingChannel === 'telegram' || !alertSettings.telegram_bot_token || !alertSettings.telegram_chat_id}
                    className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-medium transition disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    {testingChannel === 'telegram' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    <span>Test Telegram</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    placeholder="Bot Token (e.g. 123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11)"
                    value={alertSettings.telegram_bot_token || ''}
                    onChange={(e) => setAlertSettings({ ...alertSettings, telegram_bot_token: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500"
                  />
                  <input
                    type="text"
                    placeholder="Chat ID (e.g. -100123456789 or @channelname)"
                    value={alertSettings.telegram_chat_id || ''}
                    onChange={(e) => setAlertSettings({ ...alertSettings, telegram_chat_id: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Slack */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Slack Incoming Webhook URL</span>
                  <button
                    type="button"
                    onClick={() => handleTestChannel('slack')}
                    disabled={testingChannel === 'slack' || !alertSettings.slack_webhook_url}
                    className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-[11px] font-medium transition disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    {testingChannel === 'slack' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    <span>Test Slack</span>
                  </button>
                </div>
                <input
                  type="url"
                  placeholder="https://hooks.slack.com/services/..."
                  value={alertSettings.slack_webhook_url || ''}
                  onChange={(e) => setAlertSettings({ ...alertSettings, slack_webhook_url: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Google Chat Webhook */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    <span className="text-slate-300 font-medium">Google Chat Webhook</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTestChannel('google_chat')}
                    disabled={testingChannel === 'google_chat' || !alertSettings.google_chat_webhook_url}
                    className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-medium transition disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {testingChannel === 'google_chat' ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    <span>Test Google Chat</span>
                  </button>
                </div>
                <input
                  type="url"
                  placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=..."
                  value={alertSettings.google_chat_webhook_url || ''}
                  onChange={(e) => setAlertSettings({ ...alertSettings, google_chat_webhook_url: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Custom Webhook */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">Generic Custom Webhook</span>
                  <button
                    type="button"
                    onClick={handleTestWebhook}
                    disabled={isTestingWebhook || !alertSettings.webhook_url}
                    className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    {isTestingWebhook ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                    <span>Test Webhook</span>
                  </button>
                </div>
                <input
                  type="url"
                  placeholder="https://my-webhook-listener.com/alerts"
                  value={alertSettings.webhook_url || ''}
                  onChange={(e) => setAlertSettings({ ...alertSettings, webhook_url: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={isSavingAlerts}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1.5"
              >
                {isSavingAlerts && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Alert Rules</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-400" />
              Operational Audit Trail
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">Comprehensive audit log of operational actions and security events</p>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search audit trail..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
              />
            </div>
            <button
              onClick={onRefreshAudit}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              title="Refresh audit trail"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
              <tr>
                <th className="py-3 px-5 font-medium">Timestamp</th>
                <th className="py-3 px-5 font-medium">Action</th>
                <th className="py-3 px-5 font-medium">Resource Type</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500">
                    No operational audit logs found.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isSuccess = log.status === 'success';

                  return (
                    <tr key={log.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-5 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {formatISTDateTime(log.timestamp)} IST
                      </td>
                      <td className="py-3 px-5 font-mono font-semibold text-white">
                        {log.action}
                      </td>
                      <td className="py-3 px-5 capitalize text-slate-400">
                        {log.resource_type} {log.resource_id ? `#${log.resource_id}` : ''}
                      </td>
                      <td className="py-3 px-5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            isSuccess
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-slate-300 max-w-md truncate" title={log.details || ''}>
                        {log.details || '—'}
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
  );
};
