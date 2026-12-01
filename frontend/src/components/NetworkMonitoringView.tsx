import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Network,
  Activity,
  ArrowDownCircle,
  ArrowUpCircle,
  Radio,
  Server as ServerIcon,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Search,
  Filter,
  Globe,
  Wifi,
  ExternalLink,
  Cpu,
  Layers,
  ArrowRight,
  Send,
  Zap,
  Info,
  Copy,
  Check,
  Plus,
  Trash2,
  Play,
  Square,
  Terminal,
  Gauge,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  LineChart
} from 'lucide-react';
import {
  Server,
  NetworkOverviewResponse,
  NetworkInterface,
  ListeningPort,
  NetworkConnection,
  PingProbeResult
} from '../types';
import { formatISTTime } from '../utils/timeUtils';
import { api } from '../services/api';
import { ContinuousPingGraph } from './ContinuousPingGraph';

interface NetworkMonitoringViewProps {
  servers: Server[];
  initialServerId?: number | null;
}

export const NetworkMonitoringView: React.FC<NetworkMonitoringViewProps> = ({
  servers,
  initialServerId
}) => {
  const [selectedServerId, setSelectedServerId] = useState<number>(() => {
    if (initialServerId && servers.some(s => s.id === initialServerId)) {
      return initialServerId;
    }
    // Always default to server where site is hosted (127.0.0.1 / localhost)
    const local = servers.find(
      s => s.ip_address === '127.0.0.1' || s.ip_address.toLowerCase() === 'localhost' || s.name.toLowerCase().includes('localhost')
    );
    if (local) return local.id;
    const online = servers.find(s => s.status === 'online');
    if (online) return online.id;
    return servers.length > 0 ? servers[0].id : 1;
  });

  const [overview, setOverview] = useState<NetworkOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Active sub-tab
  const [activeTab, setActiveTab] = useState<'interfaces' | 'ports' | 'connections' | 'latency' | 'routes'>('interfaces');

  // Filter states
  const [portFilter, setPortFilter] = useState<'all' | 'public' | 'local'>('all');
  const [portSearch, setPortSearch] = useState<string>('');
  const [connStateFilter, setConnStateFilter] = useState<string>('ALL');
  const [connSearch, setConnSearch] = useState<string>('');

  // Auto-refresh interval (in seconds: 5, 10, 15, 30, or 0=off)
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(10);

  // History buffer for rolling throughput graph
  const [throughputHistory, setThroughputHistory] = useState<Array<{ time: string; rx: number; tx: number }>>([]);

  // Custom ping probe state
  const [customTarget, setCustomTarget] = useState<string>('1.1.1.1');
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
      { label: 'Cloudflare DNS', target: '1.1.1.1' },
      { label: 'Google Public DNS', target: '8.8.8.8' },
      { label: 'Quad9 Secure DNS', target: '9.9.9.9' }
    ];
  });
  const [newTargetInput, setNewTargetInput] = useState<string>('');
  const [newLabelInput, setNewLabelInput] = useState<string>('');
  const [isAddingTarget, setIsAddingTarget] = useState<boolean>(false);
  const [copiedRawOutput, setCopiedRawOutput] = useState<boolean>(false);

  const timerRef = useRef<any>(null);

  const fetchOverview = useCallback(async (isBackground = false) => {
    if (!selectedServerId) return;
    if (!isBackground) setLoading(true);
    else setRefreshing(true);

    try {
      const data = await api.getServerNetworkOverview(selectedServerId);
      setOverview(data);
      setError(null);

      // Append to rolling throughput history (keep last 20 points)
      const nowStr = formatISTTime(new Date(), true);
      setThroughputHistory(prev => {
        const next = [...prev, { time: nowStr, rx: data.current_rx_rate_kbps, tx: data.current_tx_rate_kbps }];
        return next.slice(-20);
      });
    } catch (err: any) {
      if (!isBackground) {
        setError(err?.message || 'Failed to fetch network overview');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedServerId]);

  // Initial fetch and on server change
  useEffect(() => {
    setThroughputHistory([]);
    setTargetResults({});
    setCustomPingResult(null);
    setWatchHistory([]);
    fetchOverview(false);
  }, [selectedServerId, fetchOverview]);

  // Sync overview ping probes into targetResults
  useEffect(() => {
    if (overview?.ping_probes) {
      setTargetResults(prev => {
        const next = { ...prev };
        overview.ping_probes.forEach(p => {
          next[p.target] = p;
        });
        return next;
      });
    }
  }, [overview]);

  // Auto-refresh timer
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoRefreshInterval > 0) {
      timerRef.current = setInterval(() => {
        fetchOverview(true);
      }, autoRefreshInterval * 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefreshInterval, fetchOverview]);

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
          const nowStr = formatISTTime(new Date(), true);
          return [...prev, { time: nowStr, rtt: res.rtt_avg_ms!, status: res.is_alive ? 'ok' : 'loss' }].slice(-24);
        });
      }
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

  // Single target ping
  const handlePingTarget = async (target: string, label: string) => {
    if (!selectedServerId) return;
    setPingingTargets(prev => ({ ...prev, [target]: true }));
    try {
      const res = await api.runServerNetworkPingProbe(selectedServerId, target, 3);
      setTargetResults(prev => ({ ...prev, [target]: { ...res, label } }));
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
    if (!selectedServerId) return;
    setIsPingingAll(true);
    const targetsToPing = savedTargets.map(t => t.target);
    try {
      const res = await api.runServerMultiPing(selectedServerId, targetsToPing, 3);
      const nextMap: Record<string, PingProbeResult> = {};
      res.results.forEach(r => {
        const matching = savedTargets.find(t => t.target === r.target);
        nextMap[r.target] = { ...r, label: matching?.label || r.label || r.target };
      });
      setTargetResults(prev => ({ ...prev, ...nextMap }));
    } catch (err) {
      console.error('Batch ping failed:', err);
    } finally {
      setIsPingingAll(false);
    }
  };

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

  const handleRestoreDefaults = () => {
    const defaults = [
      { label: 'Cloudflare DNS', target: '1.1.1.1' },
      { label: 'Google Public DNS', target: '8.8.8.8' },
      { label: 'Quad9 Secure DNS', target: '9.9.9.9' }
    ];
    setSavedTargets(defaults);
    try {
      localStorage.setItem('devopshub_ping_targets', JSON.stringify(defaults));
    } catch {}
  };

  const handleCopyRawOutput = () => {
    if (customPingResult?.raw_output) {
      navigator.clipboard.writeText(customPingResult.raw_output);
      setCopiedRawOutput(true);
      setTimeout(() => setCopiedRawOutput(false), 2000);
    }
  };

  const selectedServer = servers.find(s => s.id === selectedServerId);
  const hostingServer = servers.find(
    s => s.ip_address === '127.0.0.1' || s.ip_address.toLowerCase() === 'localhost' || s.name.toLowerCase().includes('localhost')
  ) || servers.find(s => s.status === 'online') || servers[0];

  // Format bytes helper
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  };

  // Format rate helper (KB/s to MB/s if large)
  const formatRate = (rateKbps: number) => {
    if (rateKbps >= 1024) {
      return `${(rateKbps / 1024).toFixed(2)} MB/s`;
    }
    return `${rateKbps.toFixed(1)} KB/s`;
  };

  // Filtered Listening Ports
  const filteredPorts = (overview?.listening_ports || []).filter(lp => {
    if (portFilter === 'public' && !lp.is_public) return false;
    if (portFilter === 'local' && lp.is_public) return false;
    if (portSearch) {
      const q = portSearch.toLowerCase();
      const matchPort = lp.port.toString().includes(q);
      const matchProto = lp.protocol.toLowerCase().includes(q);
      const matchProc = (lp.process_name || '').toLowerCase().includes(q);
      const matchAddr = lp.address.toLowerCase().includes(q);
      return matchPort || matchProto || matchProc || matchAddr;
    }
    return true;
  });

  // Filtered Active Connections
  const filteredConnections = (overview?.connections || []).filter(c => {
    if (connStateFilter !== 'ALL' && c.state.toUpperCase() !== connStateFilter) return false;
    if (connSearch) {
      const q = connSearch.toLowerCase();
      const matchLocal = `${c.local_address}:${c.local_port}`.includes(q);
      const matchRemote = `${c.remote_address || ''}:${c.remote_port || ''}`.includes(q);
      const matchProc = (c.process_name || '').toLowerCase().includes(q);
      const matchState = c.state.toLowerCase().includes(q);
      return matchLocal || matchRemote || matchProc || matchState;
    }
    return true;
  });

  const publicPortsCount = (overview?.listening_ports || []).filter(lp => lp.is_public).length;

  return (
    <div className="space-y-6">
      {/* Top Banner / Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">Network Telemetry & Monitoring</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  REAL-TIME
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Interface throughput, active TCP/UDP sockets, listening port exposures & latency matrix
              </p>
            </div>
          </div>

          {/* Controls: Server Selector + Interval + Refresh */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Server Selector */}
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
              <ServerIcon className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={selectedServerId}
                onChange={e => setSelectedServerId(Number(e.target.value))}
                className="bg-transparent text-slate-200 outline-none cursor-pointer pr-1"
              >
                {servers.map(s => (
                  <option key={s.id} value={s.id} className="bg-slate-900 text-slate-200">
                    {s.status === 'online' ? '● ' : '○ '} {s.name} ({s.ip_address}) — {s.status.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {/* Auto-Refresh Toggle */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
              <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span className="text-[11px]">Poll:</span>
              <select
                value={autoRefreshInterval}
                onChange={e => setAutoRefreshInterval(Number(e.target.value))}
                className="bg-transparent text-slate-200 outline-none cursor-pointer"
              >
                <option value={5} className="bg-slate-900">5s</option>
                <option value={10} className="bg-slate-900">10s</option>
                <option value={15} className="bg-slate-900">15s</option>
                <option value={30} className="bg-slate-900">30s</option>
                <option value={0} className="bg-slate-900">Paused</option>
              </select>
            </div>

            {/* Quick Ping Check Action */}
            <button
              onClick={() => setActiveTab('latency')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
                activeTab === 'latency'
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30 shadow-sm'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-emerald-500/40 hover:text-emerald-300'
              }`}
              title="Open Ping Check & Latency Monitor"
            >
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <span>Ping Check</span>
            </button>

            {/* Manual Refresh Button */}
            <button
              onClick={() => fetchOverview(false)}
              disabled={refreshing || loading}
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50"
              title="Refresh now"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Download Throughput */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">RX Download Rate</span>
            <ArrowDownCircle className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white flex items-baseline gap-1.5">
            {formatRate(overview?.current_rx_rate_kbps || 0)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center justify-between">
            <span>Total Recv:</span>
            <strong className="text-slate-300 font-semibold">{formatBytes(overview?.total_rx_bytes || 0)}</strong>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-500 to-blue-500" />
        </div>

        {/* Card 2: Upload Throughput */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">TX Upload Rate</span>
            <ArrowUpCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white flex items-baseline gap-1.5">
            {formatRate(overview?.current_tx_rate_kbps || 0)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center justify-between">
            <span>Total Sent:</span>
            <strong className="text-slate-300 font-semibold">{formatBytes(overview?.total_tx_bytes || 0)}</strong>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-500" />
        </div>

        {/* Card 3: Active Sockets */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Active Sockets</span>
            <Activity className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {overview?.active_connections_count ?? overview?.connections?.length ?? (overview?.connections_by_state?.ESTABLISHED || 0)}
          </div>
          <div className="flex items-center gap-1.5 mt-2 flex-wrap">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
              ESTAB: {overview?.connections_by_state?.ESTABLISHED || 0}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-mono">
              LISTEN: {overview?.connections_by_state?.LISTEN || overview?.listening_ports?.length || 0}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-mono">
              TIME_WAIT: {overview?.connections_by_state?.TIME_WAIT || 0}
            </span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 to-orange-500" />
        </div>

        {/* Card 4: Open Ports & Exposure */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Listening Ports</span>
            <Shield className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white flex items-baseline gap-2">
            <span>{overview?.listening_ports?.length ?? 0}</span>
            <span className="text-xs font-normal text-slate-400">services</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            {publicPortsCount > 0 ? (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3 text-amber-400" />
                <span>{publicPortsCount} Publicly Exposed</span>
              </span>
            ) : (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span>All Ports Local Only</span>
              </span>
            )}
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-pink-500" />
        </div>
      </div>

      {/* Rolling Bandwidth Sparkline / Graph */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Live Bandwidth Activity Stream</h3>
            <span className="text-[11px] text-slate-500">(Last 20 Samples)</span>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400" />
              <span className="text-slate-400">Download (RX):</span>
              <span className="text-white font-semibold">{formatRate(overview?.current_rx_rate_kbps || 0)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              <span className="text-slate-400">Upload (TX):</span>
              <span className="text-white font-semibold">{formatRate(overview?.current_tx_rate_kbps || 0)}</span>
            </div>
          </div>
        </div>

        {/* Visual Bar Graph */}
        <div className="h-32 bg-slate-950/70 border border-slate-800/80 rounded-lg p-3 flex items-end gap-1.5 overflow-hidden">
          {throughputHistory.length === 0 ? (
            <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs font-mono">
              Collecting throughput samples...
            </div>
          ) : (
            throughputHistory.map((item, idx) => {
              const maxRate = Math.max(
                ...throughputHistory.map(h => Math.max(h.rx, h.tx, 10))
              );
              const rxHeight = Math.min(100, Math.max(6, (item.rx / maxRate) * 100));
              const txHeight = Math.min(100, Math.max(6, (item.tx / maxRate) * 100));

              return (
                <div key={idx} className="flex-1 flex flex-col justify-end items-center gap-1 group relative h-full">
                  {/* Tooltip on hover */}
                  <div className="absolute -top-10 bg-slate-800 border border-slate-700 text-[10px] text-white px-2 py-1 rounded shadow-lg opacity-0 group-hover:opacity-100 transition pointer-events-none whitespace-nowrap z-20 font-mono">
                    RX: {item.rx.toFixed(1)} KB/s | TX: {item.tx.toFixed(1)} KB/s
                  </div>
                  <div className="w-full flex items-end justify-center gap-0.5 h-full">
                    {/* RX bar */}
                    <div
                      className="w-1/2 bg-cyan-500/80 hover:bg-cyan-400 rounded-t transition-all"
                      style={{ height: `${rxHeight}%` }}
                    />
                    {/* TX bar */}
                    <div
                      className="w-1/2 bg-emerald-500/80 hover:bg-emerald-400 rounded-t transition-all"
                      style={{ height: `${txHeight}%` }}
                    />
                  </div>
                  <span className="text-[9px] text-slate-600 font-mono scale-90 truncate max-w-full">
                    {item.time.split(' ')[0]}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-slate-800 space-x-1">
        <button
          onClick={() => setActiveTab('interfaces')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'interfaces'
              ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Network Interfaces ({overview?.interfaces?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('ports')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'ports'
              ? 'border-purple-500 text-purple-400 bg-purple-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Listening Ports ({overview?.listening_ports?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('connections')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'connections'
              ? 'border-blue-500 text-blue-400 bg-blue-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Active Connections ({overview?.connections?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('latency')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'latency'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Ping Check & Latency</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-mono">
            {savedTargets.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('routes')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'routes'
              ? 'border-amber-500 text-amber-400 bg-amber-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Routes & DNS</span>
        </button>
      </div>

      {/* Tab 1: Network Interfaces */}
      {activeTab === 'interfaces' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(overview?.interfaces || []).map((iface, idx) => (
            <div
              key={idx}
              className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-slate-700 transition"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-cyan-400">
                    <Network className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white font-mono">{iface.name}</h4>
                    <span className="text-[10px] text-slate-500">
                      MTU: {iface.mtu ?? 'Default'} {iface.speed_mbps ? `| ${iface.speed_mbps} Mbps` : ''}
                    </span>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    iface.status.toUpperCase() === 'UP'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {iface.status}
                </span>
              </div>

              {/* IP / MAC Addresses */}
              <div className="space-y-1.5 text-xs mb-3.5 font-mono">
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-[11px] text-slate-500">IPv4 Address:</span>
                  <span className="text-slate-200 font-semibold truncate max-w-[170px]" title={iface.ipv4_addresses.join(', ') || 'None'}>
                    {iface.ipv4_addresses.join(', ') || 'None'}
                  </span>
                </div>
                {iface.mac_address && (
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="text-[11px] text-slate-500">MAC:</span>
                    <span className="text-slate-400 text-[11px]">{iface.mac_address}</span>
                  </div>
                )}
              </div>

              {/* Real-Time Rates */}
              <div className="grid grid-cols-2 gap-2 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 mb-3 text-xs font-mono">
                <div>
                  <div className="text-[10px] text-cyan-400 flex items-center gap-1">
                    <ArrowDownCircle className="w-3 h-3" />
                    <span>RX Rate</span>
                  </div>
                  <div className="text-white font-semibold mt-0.5">{formatRate(iface.rx_rate_kbps)}</div>
                  <div className="text-[10px] text-slate-500">{formatBytes(iface.rx_bytes)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-emerald-400 flex items-center gap-1">
                    <ArrowUpCircle className="w-3 h-3" />
                    <span>TX Rate</span>
                  </div>
                  <div className="text-white font-semibold mt-0.5">{formatRate(iface.tx_rate_kbps)}</div>
                  <div className="text-[10px] text-slate-500">{formatBytes(iface.tx_bytes)}</div>
                </div>
              </div>

              {/* Packet Stats & Drops */}
              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800/60 font-mono">
                <div>
                  <span className="text-slate-500">Packets:</span> {iface.rx_packets + iface.tx_packets}
                </div>
                <div>
                  <span className="text-slate-500">Drops/Err:</span>{' '}
                  <span className={iface.rx_drops + iface.tx_drops > 0 ? 'text-amber-400' : 'text-slate-400'}>
                    {iface.rx_drops + iface.tx_drops}/{iface.rx_errors + iface.tx_errors}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Listening Ports & Services */}
      {activeTab === 'ports' && (
        <div className="space-y-4">
          {/* Sub Filters */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Filter by port, process or IP..."
                  value={portSearch}
                  onChange={e => setPortSearch(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 outline-none w-64 focus:border-purple-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
              <button
                onClick={() => setPortFilter('all')}
                className={`px-3 py-1 rounded text-xs transition ${
                  portFilter === 'all' ? 'bg-purple-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({overview?.listening_ports?.length ?? 0})
              </button>
              <button
                onClick={() => setPortFilter('public')}
                className={`px-3 py-1 rounded text-xs transition ${
                  portFilter === 'public' ? 'bg-amber-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Public ({publicPortsCount})
              </button>
              <button
                onClick={() => setPortFilter('local')}
                className={`px-3 py-1 rounded text-xs transition ${
                  portFilter === 'local' ? 'bg-emerald-600 text-white font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Local Only ({(overview?.listening_ports?.length ?? 0) - publicPortsCount})
              </button>
            </div>
          </div>

          {/* Table Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400 font-mono">
                    <th className="py-3 px-4">Port</th>
                    <th className="py-3 px-4">Protocol</th>
                    <th className="py-3 px-4">Binding Address</th>
                    <th className="py-3 px-4">Process / Daemon</th>
                    <th className="py-3 px-4">PID</th>
                    <th className="py-3 px-4 text-right">Exposure / Security</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                  {filteredPorts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No listening ports match filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPorts.map((lp, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-bold text-white">
                          <span className="text-cyan-400">:{lp.port}</span>
                        </td>
                        <td className="py-3 px-4 uppercase text-slate-400">{lp.protocol}</td>
                        <td className="py-3 px-4 text-slate-300">{lp.address}</td>
                        <td className="py-3 px-4 text-slate-200">
                          {lp.process_name ? (
                            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-semibold text-purple-300">
                              {lp.process_name}
                            </span>
                          ) : (
                            <span className="text-slate-500">system/kernel</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-400">{lp.pid ?? '-'}</td>
                        <td className="py-3 px-4 text-right">
                          {lp.is_public ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/30">
                              <ShieldAlert className="w-3 h-3" />
                              <span>Public (0.0.0.0 / ::)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Localhost Only</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Active Sockets (Netstat / ss) */}
      {activeTab === 'connections' && (
        <div className="space-y-4">
          {/* Sub Filters */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search IP, port or process..."
                  value={connSearch}
                  onChange={e => setConnSearch(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 outline-none w-64 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">State:</span>
              <select
                value={connStateFilter}
                onChange={e => setConnStateFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 outline-none font-mono text-xs"
              >
                <option value="ALL">ALL STATES</option>
                <option value="ESTABLISHED">ESTABLISHED</option>
                <option value="LISTEN">LISTEN</option>
                <option value="TIME_WAIT">TIME_WAIT</option>
                <option value="CLOSE_WAIT">CLOSE_WAIT</option>
                <option value="SYN_SENT">SYN_SENT</option>
              </select>
            </div>
          </div>

          {/* Table Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-950 border-b border-slate-800">
                  <tr className="text-[11px] uppercase tracking-wider text-slate-400 font-mono">
                    <th className="py-3 px-4">Protocol</th>
                    <th className="py-3 px-4">Local Address</th>
                    <th className="py-3 px-4">Remote Address</th>
                    <th className="py-3 px-4">State</th>
                    <th className="py-3 px-4 text-right">Process (PID)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs font-mono">
                  {filteredConnections.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No active socket connections match criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredConnections.map((conn, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/40 transition">
                        <td className="py-2.5 px-4 uppercase text-slate-400 font-semibold">{conn.protocol}</td>
                        <td className="py-2.5 px-4 text-slate-200">
                          {conn.local_address}:{conn.local_port}
                        </td>
                        <td className="py-2.5 px-4 text-slate-400">
                          {conn.remote_address ? (
                            <span className="text-cyan-300">
                              {conn.remote_address}:{conn.remote_port}
                            </span>
                          ) : (
                            <span className="text-slate-600">* : *</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              conn.state === 'ESTABLISHED'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : conn.state === 'LISTEN'
                                ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                                : conn.state === 'TIME_WAIT'
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {conn.state}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-300">
                          {conn.process_name ? (
                            <span>
                              {conn.process_name} <span className="text-slate-500">({conn.pid})</span>
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Ping Check & Latency Monitor */}
      {activeTab === 'latency' && (
        <div className="space-y-6">
          {/* Offline Server Alert */}
          {selectedServer?.status === 'offline' && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <strong className="font-semibold text-white">Notice: &ldquo;{selectedServer.name}&rdquo; ({selectedServer.ip_address}) is currently Offline.</strong>
                  <p className="text-slate-300 text-[11px] mt-0.5">
                    Ping checks in Network Monitoring are executed <em>directly from the selected server&rsquo;s network interface</em>. Since this server is offline (SSH unreachable), outgoing ICMP packets cannot be sent from it.
                  </p>
                </div>
              </div>
              {servers.some(s => s.status === 'online') && (
                <button
                  type="button"
                  onClick={() => {
                    const onlineServer = servers.find(s => s.status === 'online');
                    if (onlineServer) setSelectedServerId(onlineServer.id);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shrink-0 self-start sm:self-auto shadow-sm"
                >
                  Switch to Online Host (Localhost)
                </button>
              )}
            </div>
          )}

          {/* Top KPI Metrics Bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono block">Configured Targets</span>
              <div className="text-2xl font-bold font-mono text-white mt-1 flex items-baseline gap-1.5">
                <span>{savedTargets.length}</span>
                <span className="text-xs text-slate-400 font-normal">endpoints</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono block">Reachable Targets</span>
              <div className="text-2xl font-bold font-mono text-emerald-400 mt-1 flex items-baseline gap-1.5">
                <span>
                  {Object.values(targetResults).filter(r => r.is_alive).length} / {savedTargets.length}
                </span>
                <span className="text-xs text-slate-400 font-normal">online</span>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono block">Average Latency</span>
              <div className="text-2xl font-bold font-mono text-cyan-400 mt-1 flex items-baseline gap-1.5">
                {(() => {
                  const aliveProbes = Object.values(targetResults).filter(r => r.is_alive && r.rtt_avg_ms !== null && r.rtt_avg_ms !== undefined);
                  if (aliveProbes.length === 0) return <span>-</span>;
                  const avg = aliveProbes.reduce((acc, p) => acc + (p.rtt_avg_ms || 0), 0) / aliveProbes.length;
                  return <span>{avg.toFixed(1)} ms</span>;
                })()}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
              <span className="text-[10px] text-slate-500 uppercase font-mono block">Connection Quality</span>
              <div className="text-sm font-bold font-mono text-white mt-2 flex items-center gap-1.5">
                {(() => {
                  const aliveProbes = Object.values(targetResults).filter(r => r.is_alive && r.rtt_avg_ms !== null);
                  if (aliveProbes.length === 0) {
                    return <span className="text-slate-500">Awaiting checks</span>;
                  }
                  const avg = aliveProbes.reduce((acc, p) => acc + (p.rtt_avg_ms || 0), 0) / aliveProbes.length;
                  if (avg < 30) {
                    return (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        <span>EXCELLENT (&lt; 30ms)</span>
                      </span>
                    );
                  } else if (avg < 80) {
                    return (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-cyan-400" />
                        <span>GOOD (30 - 80ms)</span>
                      </span>
                    );
                  } else {
                    return (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-400" />
                        <span>MODERATE LATENCY</span>
                      </span>
                    );
                  }
                })()}
              </div>
            </div>
          </div>

          {/* Section 1: Monitored Baseline Targets Matrix */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-white">Monitored Targets Latency Matrix</h3>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pre-configured gateway and DNS targets tested directly from <strong>{selectedServer?.name}</strong>.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddingTarget(!isAddingTarget)}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Add Target</span>
                </button>

                <button
                  type="button"
                  onClick={handleRestoreDefaults}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
                  title="Reset list to default DNS targets (1.1.1.1, 8.8.8.8, 9.9.9.9)"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                  <span>Defaults</span>
                </button>

                <button
                  type="button"
                  onClick={handlePingAll}
                  disabled={isPingingAll || !selectedServerId || savedTargets.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isPingingAll ? 'animate-spin' : ''}`} />
                  <span>{isPingingAll ? 'Testing All...' : 'Ping All Targets'}</span>
                </button>
              </div>
            </div>

            {/* Add Custom Target Form */}
            {isAddingTarget && (
              <form onSubmit={handleSaveCustomTarget} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Add New Ping Target</span>
                  </h4>
                  <span className="text-[11px] text-slate-500">Target will be saved for this dashboard</span>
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
                      placeholder="e.g. 8.8.8.8, api.myservice.com, 10.0.0.5..."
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
                      placeholder="e.g. Google Public DNS, Production Database..."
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
                    Save & Ping Target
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

                  return (
                    <div
                      key={idx}
                      className="bg-slate-950 border border-slate-800/80 rounded-xl p-4 shadow-sm hover:border-slate-700 transition flex flex-col justify-between group"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1.5">
                              <h4 className="text-sm font-semibold text-white truncate" title={item.label}>
                                {item.label}
                              </h4>
                              {/* Remove button available on ALL targets */}
                              <button
                                type="button"
                                onClick={() => handleRemoveTarget(item.target)}
                                className="text-slate-600 hover:text-rose-400 p-1 rounded hover:bg-rose-500/10 transition"
                                title={`Remove ${item.label} (${item.target})`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span className="text-xs text-slate-400 font-mono block mt-0.5">{item.target}</span>
                          </div>

                          <span
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-full border shrink-0 ${
                              res?.is_alive
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : res
                                ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {res?.is_alive ? 'REACHABLE' : res ? 'UNREACHABLE' : 'UNCHECKED'}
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
                              res && res.packet_loss_percent > 0 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {res ? `${res.packet_loss_percent}%` : '-'}
                          </strong>
                        </div>
                      </div>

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
                          const el = document.getElementById('network-continuous-ping-card');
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
              }))}
            </div>
          </div>

          {/* Section 2: Real-Time Continuous Ping Graph & Telemetry Stream */}
          <div id="network-continuous-ping-card">
            <ContinuousPingGraph
              servers={servers}
              initialTarget={customTarget}
              selectedServerId={selectedServerId}
              onServerChange={setSelectedServerId}
              hostingServer={hostingServer}
            />
          </div>
        </div>
      )}

      {/* Tab 5: Routes & DNS */}
      {activeTab === 'routes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* DNS Configuration */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">DNS Nameservers & Resolvers</h3>
            </div>
            <p className="text-xs text-slate-400">
              Active DNS resolver addresses configured in host resolver configuration (/etc/resolv.conf).
            </p>

            <div className="space-y-2">
              {(overview?.dns?.nameservers || []).map((ns, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-xs"
                >
                  <span className="text-slate-200 font-semibold">{ns}</span>
                  <span className="text-[10px] text-slate-500">Nameserver #{idx + 1}</span>
                </div>
              ))}
            </div>

            {overview?.dns?.search_domains && overview.dns.search_domains.length > 0 && (
              <div className="pt-2">
                <span className="text-xs font-semibold text-slate-400 block mb-1.5">Search Domains:</span>
                <div className="flex flex-wrap gap-1.5">
                  {overview.dns.search_domains.map((dom, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[11px]">
                      {dom}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Kernel Routing Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">Kernel Routing Table</h3>
            </div>
            <p className="text-xs text-slate-400">
              Network route rules directing packets between interfaces and gateways.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] text-slate-500 uppercase tracking-wider">
                    <th className="py-2 px-3">Destination</th>
                    <th className="py-2 px-3">Gateway</th>
                    <th className="py-2 px-3">Interface</th>
                    <th className="py-2 px-3 text-right">Flags</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(overview?.routes || []).map((r, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-semibold text-white">{r.destination}</td>
                      <td className="py-2.5 px-3 text-cyan-300">{r.gateway}</td>
                      <td className="py-2.5 px-3 text-slate-400">{r.interface}</td>
                      <td className="py-2.5 px-3 text-right text-slate-500">{r.flags ?? 'U'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
