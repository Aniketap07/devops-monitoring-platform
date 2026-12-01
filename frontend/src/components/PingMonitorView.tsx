import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Wifi,
  Server as ServerIcon,
  RefreshCw,
  Plus,
  Trash2,
  Play,
  Square,
  Terminal,
  Copy,
  Check,
  Send,
  Zap,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Globe,
  Sliders,
  ShieldCheck,
  Activity,
  LineChart,
  Bell
} from 'lucide-react';
import { Server, PingProbeResult, PingAlertRule } from '../types';
import { api } from '../services/api';
import { formatISTTime } from '../utils/timeUtils';
import { ContinuousPingGraph } from './ContinuousPingGraph';
import { PingDashboardBarGraphs } from './PingDashboardBarGraphs';
import { PingAlertManagerModal } from './PingAlertManagerModal';

interface PingMonitorViewProps {
  servers: Server[];
}

const getHostingServer = (servers: Server[]): Server | undefined => {
  const local = servers.find(
    s => s.ip_address === '127.0.0.1' || s.ip_address.toLowerCase() === 'localhost' || s.name.toLowerCase().includes('localhost')
  );
  if (local) return local;
  const online = servers.find(s => s.status === 'online');
  if (online) return online;
  return servers[0];
};

export const PingMonitorView: React.FC<PingMonitorViewProps> = ({ servers }) => {
  // Always default to the server where the site is hosted (Localhost / local host)
  const [selectedServerId, setSelectedServerId] = useState<number>(() => {
    const hostServer = getHostingServer(servers);
    return hostServer ? hostServer.id : 1;
  });

  // Custom ping probe state
  const [customTarget, setCustomTarget] = useState<string>('8.8.8.8');
  const [customPacketCount, setCustomPacketCount] = useState<number>(4);
  const [customPacketSize, setCustomPacketSize] = useState<number>(32);
  const [customTimeoutSec, setCustomTimeoutSec] = useState<number>(2);
  const [customPingLoading, setCustomPingLoading] = useState<boolean>(false);
  const [customPingResult, setCustomPingResult] = useState<PingProbeResult | null>(null);

  // Continuous Ping Watcher
  const [isWatchMode, setIsWatchMode] = useState<boolean>(false);
  const [watchHistory, setWatchHistory] = useState<Array<{ time: string; rtt: number; status: string }>>([]);
  const watchTimerRef = useRef<any>(null);

  // Multi-target latency state
  const [targetResults, setTargetResults] = useState<Record<string, PingProbeResult>>({});
  const [pingingTargets, setPingingTargets] = useState<Record<string, boolean>>({});
  const [isPingingAll, setIsPingingAll] = useState<boolean>(false);

  // Custom saved ping targets (persisted in localStorage)
  const [savedTargets, setSavedTargets] = useState<Array<{ label: string; target: string }>>(() => {
    try {
      const stored = localStorage.getItem('devopshub_ping_targets');
      if (stored) return JSON.parse(stored);
    } catch {
      // ignore
    }
    return [
      { label: 'Google Public DNS', target: '8.8.8.8' },
      { label: 'Cloudflare DNS', target: '1.1.1.1' },
      { label: 'Quad9 Secure DNS', target: '9.9.9.9' }
    ];
  });

  const [newTargetInput, setNewTargetInput] = useState<string>('');
  const [newLabelInput, setNewLabelInput] = useState<string>('');
  const [isAddingTarget, setIsAddingTarget] = useState<boolean>(false);
  const [copiedRawOutput, setCopiedRawOutput] = useState<boolean>(false);
  const [isAlertModalOpen, setIsAlertModalOpen] = useState<boolean>(false);
  const [rules, setRules] = useState<PingAlertRule[]>([]);
  const [targetForAlertModal, setTargetForAlertModal] = useState<{ target: string; label?: string } | null>(null);

  const loadPingRules = useCallback(async () => {
    try {
      const data = await api.getPingAlertRules();
      setRules(data);
    } catch (e) {
      console.error('Failed to load ping rules:', e);
    }
  }, []);

  useEffect(() => {
    loadPingRules();
  }, [loadPingRules]);

  const selectedServer = servers.find(s => s.id === selectedServerId);
  const hostingServer = getHostingServer(servers);
  const isHostingServerSelected = selectedServer?.id === hostingServer?.id;

  // Single target ping
  const handlePingTarget = async (target: string, label: string) => {
    if (!selectedServerId) return;
    setPingingTargets(prev => ({ ...prev, [target]: true }));
    try {
      const res = await api.runServerNetworkPingProbe(selectedServerId, target, 3);
      setTargetResults(prev => ({ ...prev, [target]: { ...res, label } }));

      // Evaluate and trigger ping loss alert if loss threshold exceeded
      api.triggerPingAlert({
        target,
        label,
        packet_loss_percent: res.packet_loss_percent,
        rtt_avg_ms: res.rtt_avg_ms,
        server_id: selectedServerId,
        server_name: selectedServer?.name
      }).catch(() => {});
    } catch (err: any) {
      setTargetResults(prev => ({
        ...prev,
        [target]: {
          target,
          label,
          is_alive: false,
          packet_loss_percent: 100,
          raw_output: err?.message || 'Ping failed'
        }
      }));
    } finally {
      setPingingTargets(prev => ({ ...prev, [target]: false }));
    }
  };

  // Multi-target ping all
  const handlePingAll = async () => {
    if (!selectedServerId || savedTargets.length === 0) return;
    setIsPingingAll(true);
    const targetsToPing = savedTargets.map(t => t.target);
    try {
      const res = await api.runServerMultiPing(selectedServerId, targetsToPing, 3);
      const nextMap: Record<string, PingProbeResult> = {};
      res.results.forEach(r => {
        const matching = savedTargets.find(t => t.target === r.target);
        const lName = matching?.label || r.label || r.target;
        nextMap[r.target] = { ...r, label: lName };

        // Evaluate ping loss alert rule for each target in batch
        api.triggerPingAlert({
          target: r.target,
          label: lName,
          packet_loss_percent: r.packet_loss_percent,
          rtt_avg_ms: r.rtt_avg_ms,
          server_id: selectedServerId,
          server_name: selectedServer?.name
        }).catch(() => {});
      });
      setTargetResults(prev => ({ ...prev, ...nextMap }));
    } catch (err) {
      console.error('Batch ping failed:', err);
    } finally {
      setIsPingingAll(false);
    }
  };

  // Handle custom ping probe
  const handleRunCustomPing = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!customTarget.trim() || !selectedServerId) return;
    setCustomPingLoading(true);
    try {
      const res = await api.runServerNetworkPingProbe(
        selectedServerId,
        customTarget.trim(),
        customPacketCount,
        customPacketSize,
        customTimeoutSec
      );
      setCustomPingResult(res);

      if (res.rtt_avg_ms !== null && res.rtt_avg_ms !== undefined) {
        setWatchHistory(prev => {
          const nowStr = `${formatISTTime(new Date(), true)} IST`;
          return [...prev, { time: nowStr, rtt: res.rtt_avg_ms!, status: res.is_alive ? 'ok' : 'loss' }].slice(-24);
        });
      }

      // Check ping loss alert rule for custom probe
      api.triggerPingAlert({
        target: customTarget.trim(),
        label: 'Custom Probe',
        packet_loss_percent: res.packet_loss_percent,
        rtt_avg_ms: res.rtt_avg_ms,
        server_id: selectedServerId,
        server_name: selectedServer?.name
      }).catch(() => {});
    } catch (err: any) {
      setCustomPingResult({
        target: customTarget,
        label: 'Custom Probe',
        is_alive: false,
        packet_loss_percent: 100,
        raw_output: err?.message || 'Ping probe execution failed'
      });
    } finally {
      setCustomPingLoading(false);
    }
  };

  // Continuous watch mode effect
  useEffect(() => {
    if (watchTimerRef.current) clearInterval(watchTimerRef.current);
    if (isWatchMode && selectedServerId && customTarget.trim()) {
      handleRunCustomPing();
      watchTimerRef.current = setInterval(() => {
        handleRunCustomPing();
      }, 2500);
    }
    return () => {
      if (watchTimerRef.current) clearInterval(watchTimerRef.current);
    };
  }, [isWatchMode, selectedServerId, customTarget, customPacketCount, customPacketSize, customTimeoutSec]);

  // Initial auto-ping for baseline on mount
  useEffect(() => {
    if (selectedServerId && Object.keys(targetResults).length === 0) {
      handlePingAll();
    }
  }, [selectedServerId]);

  // When server changes, reset runner result & watch history
  useEffect(() => {
    setCustomPingResult(null);
    setWatchHistory([]);
  }, [selectedServerId]);

  // Add custom target to list
  const handleSaveCustomTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTargetInput.trim()) return;
    const item = {
      label: newLabelInput.trim() || newTargetInput.trim(),
      target: newTargetInput.trim()
    };
    const updated = [...savedTargets.filter(t => t.target !== item.target), item];
    setSavedTargets(updated);
    try {
      localStorage.setItem('devopshub_ping_targets', JSON.stringify(updated));
    } catch {}
    setNewTargetInput('');
    setNewLabelInput('');
    setIsAddingTarget(false);
    handlePingTarget(item.target, item.label);
  };

  // Remove ANY target from list
  const handleRemoveTarget = (targetToRemove: string) => {
    const updated = savedTargets.filter(t => t.target !== targetToRemove);
    setSavedTargets(updated);
    try {
      localStorage.setItem('devopshub_ping_targets', JSON.stringify(updated));
    } catch {}
    setTargetResults(prev => {
      const next = { ...prev };
      delete next[targetToRemove];
      return next;
    });
  };

  // Reset to default targets
  const handleRestoreDefaults = () => {
    const defaults = [
      { label: 'Google Public DNS', target: '8.8.8.8' },
      { label: 'Cloudflare DNS', target: '1.1.1.1' },
      { label: 'Quad9 Secure DNS', target: '9.9.9.9' }
    ];
    setSavedTargets(defaults);
    try {
      localStorage.setItem('devopshub_ping_targets', JSON.stringify(defaults));
    } catch {}
    handlePingAll();
  };

  const handleCopyRawOutput = () => {
    if (customPingResult?.raw_output) {
      navigator.clipboard.writeText(customPingResult.raw_output);
      setCopiedRawOutput(true);
      setTimeout(() => setCopiedRawOutput(false), 2000);
    }
  };

  const onlineTargetsCount = Object.values(targetResults).filter(r => r.is_alive).length;
  const aliveProbes = Object.values(targetResults).filter(r => r.is_alive && r.rtt_avg_ms !== null);
  const avgFleetLatency = aliveProbes.length > 0
    ? aliveProbes.reduce((acc, p) => acc + (p.rtt_avg_ms || 0), 0) / aliveProbes.length
    : null;

  return (
    <div className="space-y-6">
      {/* Top Banner & Source Server Selector */}
      <div className="bg-[#111827] border border-[#263449] rounded-xl p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#3B82F6]/10 border border-[#3B82F6]/20 flex items-center justify-center text-[#38BDF8]">
              <Wifi className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-[#F8FAFC]">Ping Monitor &amp; Latency Center</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                  ICMP LIVE
                </span>
                {isHostingServerSelected && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-[#38BDF8]/10 text-[#38BDF8] border border-[#38BDF8]/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#38BDF8]" />
                    <span>HOSTING SERVER (Default)</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-[#94A3B8]">
                End-to-end packet reachability, round-trip latency, jitter &amp; continuous ICMP packet stream
              </p>
            </div>
          </div>

          {/* Controls: Source Server Selector (Defaults to Hosting Server) */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-[#0F172A] border border-[#263449] rounded-lg px-3 py-1.5 text-xs">
              <ServerIcon className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span className="text-[11px] text-[#94A3B8]">Ping From Server:</span>
              <select
                value={selectedServerId}
                onChange={e => setSelectedServerId(Number(e.target.value))}
                className="bg-transparent text-[#F8FAFC] outline-none cursor-pointer font-medium font-mono"
              >
                {servers.map(s => {
                  const isHost = s.id === hostingServer?.id;
                  return (
                    <option key={s.id} value={s.id} className="bg-[#111827] text-[#F8FAFC]">
                      {s.status === 'online' ? '● ' : '○ '} {s.name} ({s.ip_address}) {isHost ? '[Site Host]' : ''} — {s.status.toUpperCase()}
                    </option>
                  );
                })}
              </select>
            </div>

            {!isHostingServerSelected && hostingServer && (
              <button
                type="button"
                onClick={() => setSelectedServerId(hostingServer.id)}
                className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#38BDF8] border border-[#263449] text-xs font-semibold transition"
                title="Switch back to the server hosting DevOpsHub"
              >
                Reset to Site Host
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTargetForAlertModal(null);
                setIsAlertModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] border border-[#263449] text-xs font-semibold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
              title="Configure ICMP Packet Loss Alerts & Webhooks"
            >
              <Bell className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Ping Alerts {rules.length > 0 && `(${rules.filter(r => r.is_enabled).length})`}</span>
            </button>

            <button
              onClick={handlePingAll}
              disabled={isPingingAll || !selectedServerId || savedTargets.length === 0}
              className="px-3.5 py-1.5 rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50 shadow-sm cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isPingingAll ? 'animate-spin' : ''}`} />
              <span>{isPingingAll ? 'Testing All...' : 'Ping All Targets'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Offline Alert if remote server is selected and offline */}
      {selectedServer?.status === 'offline' && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <strong className="font-semibold text-white">Notice: &ldquo;{selectedServer.name}&rdquo; ({selectedServer.ip_address}) is currently Offline.</strong>
              <p className="text-slate-300 text-[11px] mt-0.5">
                Ping checks are routed <em>directly through the selected server</em>. Because this remote server is offline (SSH unreachable), outgoing ping packets cannot be dispatched from it.
              </p>
            </div>
          </div>
          {hostingServer && (
            <button
              type="button"
              onClick={() => setSelectedServerId(hostingServer.id)}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shrink-0 self-start sm:self-auto shadow-sm"
            >
              Switch to Site Host ({hostingServer.name})
            </button>
          )}
        </div>
      )}

      {/* Top KPI Metrics Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#111827] border border-[#263449] rounded-xl p-4 shadow-sm">
          <span className="text-[10px] text-[#94A3B8] uppercase font-mono block">Configured Targets</span>
          <div className="text-2xl font-bold font-mono text-[#F8FAFC] mt-1 flex items-baseline gap-1.5">
            <span>{savedTargets.length}</span>
            <span className="text-xs text-[#94A3B8] font-normal">endpoints</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-[#263449] rounded-xl p-4 shadow-sm">
          <span className="text-[10px] text-[#94A3B8] uppercase font-mono block">Reachable Targets</span>
          <div className="text-2xl font-bold font-mono text-[#10B981] mt-1 flex items-baseline gap-1.5">
            <span>{onlineTargetsCount} / {savedTargets.length}</span>
            <span className="text-xs text-[#94A3B8] font-normal">online</span>
          </div>
        </div>

        <div className="bg-[#111827] border border-[#263449] rounded-xl p-4 shadow-sm">
          <span className="text-[10px] text-[#94A3B8] uppercase font-mono block">Average Latency</span>
          <div className="text-2xl font-bold font-mono text-[#38BDF8] mt-1 flex items-baseline gap-1.5">
            {avgFleetLatency !== null ? <span>{avgFleetLatency.toFixed(1)} ms</span> : <span>-</span>}
          </div>
        </div>

        <div className="bg-[#111827] border border-[#263449] rounded-xl p-4 shadow-sm">
          <span className="text-[10px] text-[#94A3B8] uppercase font-mono block">Connection Quality</span>
          <div className="text-sm font-bold font-mono text-white mt-2 flex items-center gap-1.5">
            {avgFleetLatency === null ? (
              <span className="text-[#64748B]">Awaiting checks</span>
            ) : avgFleetLatency < 30 ? (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#10B981]" />
                <span>EXCELLENT (&lt; 30ms)</span>
              </span>
            ) : avgFleetLatency < 80 ? (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#38BDF8]" />
                <span>GOOD (30 - 80ms)</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-[#F59E0B]" />
                <span>MODERATE LATENCY</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Top Bar Graphs: 8.8.8.8 (Internet) & 192.168.1.251 (Firewall) */}
      <PingDashboardBarGraphs
        servers={servers}
        selectedServerId={selectedServerId}
      />

      {/* Section 1: Monitored Targets Latency Matrix */}
      <div className="bg-[#111827] border border-[#263449] rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#263449] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-[#38BDF8]" />
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Monitored Targets Latency Matrix</h3>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Tested directly from source server: <strong className="text-slate-200">{selectedServer?.name}</strong> ({selectedServer?.ip_address})
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAddingTarget(!isAddingTarget)}
              className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#60A5FA] border border-[#263449] text-xs font-semibold transition flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>Add Target</span>
            </button>

            <button
              type="button"
              onClick={handleRestoreDefaults}
              className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] border border-[#263449] text-xs font-medium transition flex items-center gap-1.5"
              title="Reset list to default DNS targets (8.8.8.8, 1.1.1.1, 9.9.9.9)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8]" />
              <span>Defaults</span>
            </button>
          </div>
        </div>

        {/* Add Custom Target Form */}
        {isAddingTarget && (
          <form onSubmit={handleSaveCustomTarget} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-cyan-400" />
                <span>Add New Target to Ping Matrix</span>
              </h4>
              <span className="text-[11px] text-slate-500">Persisted in local storage</span>
            </div>

            {/* Quick Presets inside form */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] text-slate-500 uppercase font-mono">Quick Presets:</span>
              {[
                { label: 'Google DNS', target: '8.8.8.8' },
                { label: 'Cloudflare', target: '1.1.1.1' },
                { label: 'Quad9 DNS', target: '9.9.9.9' },
                { label: 'GitHub CDN', target: 'github.com' },
                ...servers.filter(s => s.id !== selectedServerId).map(s => ({ label: `${s.name} Fleet`, target: s.ip_address }))
              ].map((p, pIdx) => (
                <button
                  key={pIdx}
                  type="button"
                  onClick={() => {
                    setNewTargetInput(p.target);
                    setNewLabelInput(p.label);
                  }}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-900 border border-slate-800 text-slate-400 hover:text-cyan-300 hover:border-cyan-500/40 transition"
                >
                  + {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Target Hostname or IP:</label>
                <input
                  type="text"
                  placeholder="e.g. 8.8.8.8, api.myservice.com, 10.0.0.1..."
                  value={newTargetInput}
                  onChange={e => setNewTargetInput(e.target.value)}
                  required
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 font-mono outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Display Label (Optional):</label>
                <input
                  type="text"
                  placeholder="e.g. Google Public DNS, Database Cluster..."
                  value={newLabelInput}
                  onChange={e => setNewLabelInput(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-900">
              <button
                type="button"
                onClick={() => setIsAddingTarget(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition"
              >
                Save &amp; Ping Target
              </button>
            </div>
          </form>
        )}

        {/* Target Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {savedTargets.length === 0 ? (
            <div className="col-span-full py-10 text-center rounded-xl bg-slate-950/60 border border-dashed border-slate-800 p-6">
              <Wifi className="w-8 h-8 text-slate-600 mx-auto mb-2" />
              <h4 className="text-sm font-semibold text-slate-300">No Ping Targets Configured</h4>
              <p className="text-xs text-slate-500 mt-1 mb-4">You have removed all targets. Add your custom servers or restore default DNS probes.</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingTarget(true)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold"
                >
                  + Add Target
                </button>
                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Restore Defaults
                </button>
              </div>
            </div>
          ) : (
            savedTargets.map((item, idx) => {
              const res = targetResults[item.target];
              const isTesting = !!pingingTargets[item.target];
              const matchingRule = rules.find(
                r => r.is_enabled && (r.target === item.target || r.target === '*' || item.target.startsWith(r.target))
              );
              const hasHighLoss = res && matchingRule && res.packet_loss_percent >= matchingRule.loss_threshold_percent;

              return (
                <div
                  key={idx}
                  className={`bg-[#0F172A] border rounded-xl p-4 shadow-sm hover:border-[#3B82F6]/50 transition flex flex-col justify-between group ${
                    hasHighLoss ? 'border-[#F43F5E]/50 bg-[#F43F5E]/5' : 'border-[#263449]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <h4 className="text-sm font-semibold text-[#F8FAFC] truncate" title={item.label}>
                            {item.label}
                          </h4>
                          {/* Remove button on ALL targets */}
                          <button
                            type="button"
                            onClick={() => handleRemoveTarget(item.target)}
                            className="text-[#64748B] hover:text-[#F43F5E] p-1 rounded hover:bg-[#F43F5E]/10 transition"
                            title={`Remove ${item.label} (${item.target})`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-[#94A3B8] font-mono">{item.target}</span>
                          {matchingRule ? (
                            <button
                              type="button"
                              onClick={() => {
                                setTargetForAlertModal({ target: item.target, label: item.label });
                                setIsAlertModalOpen(true);
                              }}
                              className={`text-[10px] font-mono px-2 py-0.5 rounded-full border transition flex items-center gap-1 cursor-pointer ${
                                hasHighLoss
                                  ? 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30 font-semibold'
                                  : 'bg-[#1E293B] text-[#94A3B8] border-[#263449] hover:text-[#F8FAFC]'
                              }`}
                              title={`Loss threshold: >${matchingRule.loss_threshold_percent}%. Click to modify.`}
                            >
                              <Bell className="w-2.5 h-2.5 text-[#38BDF8]" />
                              <span>Loss &gt;{matchingRule.loss_threshold_percent}%</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setTargetForAlertModal({ target: item.target, label: item.label });
                                setIsAlertModalOpen(true);
                              }}
                              className="text-[10px] text-[#64748B] hover:text-[#94A3B8] transition flex items-center gap-1 cursor-pointer"
                              title="Set custom packet loss alert threshold"
                            >
                              <Bell className="w-2.5 h-2.5" />
                              <span>Set Alert</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border shrink-0 ${
                          hasHighLoss
                            ? 'bg-[#F43F5E]/20 text-[#F43F5E] border-[#F43F5E]/40 font-bold'
                            : res?.is_alive
                            ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30'
                            : res
                            ? 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30'
                            : 'bg-[#1E293B] text-[#64748B] border-[#263449]'
                        }`}
                      >
                        {hasHighLoss ? 'LOSS ALERT' : res?.is_alive ? 'REACHABLE' : res ? 'UNREACHABLE' : 'UNCHECKED'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 my-3 pt-2 border-t border-slate-900 font-mono text-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Round-Trip Avg</span>
                        <strong className="text-lg font-bold text-white">
                          {res?.rtt_avg_ms != null ? `${res.rtt_avg_ms} ms` : '-'}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 block">Packet Loss</span>
                        <strong
                          className={`text-sm font-bold ${
                            hasHighLoss ? 'text-rose-400 font-black' : res && res.packet_loss_percent > 0 ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {res ? `${res.packet_loss_percent}%` : '-'}
                        </strong>
                      </div>
                    </div>

                    {/* Prominent High Loss Alert Banner if breached */}
                    {hasHighLoss && (
                      <div className="my-2 p-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                          <span className="text-[11px] font-medium">
                            Loss exceeded {matchingRule?.loss_threshold_percent}% ({res?.packet_loss_percent}%)
                          </span>
                        </div>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-200">
                          Dispatched
                        </span>
                      </div>
                    )}

                    {res && (
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono border-t border-slate-900 pt-2">
                        <span>Min/Max: {res.rtt_min_ms ?? '-'}/{res.rtt_max_ms ?? '-'}ms</span>
                        <span>Jitter: {res.jitter_ms ?? 0}ms</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-900 flex items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        setCustomTarget(item.target);
                        const el = document.getElementById('continuous-ping-graph-card');
                        if (el) el.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="text-xs text-cyan-400 hover:text-cyan-300 font-medium transition flex items-center gap-1.5"
                      title={`Stream live latency graph for ${item.label}`}
                    >
                      <LineChart className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Stream in Graph</span>
                    </button>

                    <button
                      onClick={() => handlePingTarget(item.target, item.label)}
                      disabled={isTesting}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition flex items-center gap-1 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${isTesting ? 'animate-spin' : ''}`} />
                      <span>{isTesting ? 'Pinging...' : 'Ping'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Section 2: Real-Time Continuous Ping Graph & Telemetry Stream */}
      <div id="continuous-ping-graph-card">
        <ContinuousPingGraph
          servers={servers}
          initialTarget={customTarget}
          selectedServerId={selectedServerId}
          onServerChange={setSelectedServerId}
          hostingServer={hostingServer}
        />
      </div>

      {/* Ping Alert Configuration & Incident Manager Modal */}
      <PingAlertManagerModal
        isOpen={isAlertModalOpen}
        onClose={() => setIsAlertModalOpen(false)}
        initialTarget={targetForAlertModal}
        onAlertTriggered={loadPingRules}
      />
    </div>
  );
};
