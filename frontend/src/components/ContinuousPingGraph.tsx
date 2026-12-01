import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Play,
  Square,
  Pause,
  RotateCcw,
  Wifi,
  Activity,
  Zap,
  Clock,
  ArrowDownRight,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  Sliders,
  Globe,
  Radio,
  Trash2,
  Download,
  Copy,
  Check
} from 'lucide-react';
import { Server, PingProbeResult } from '../types';
import { api } from '../services/api';
import { formatISTTime } from '../utils/timeUtils';

export interface PingDataPoint {
  seq: number;
  time: string;
  timestamp: number;
  target: string;
  rtt: number | null;
  isAlive: boolean;
  jitter: number;
  packetLoss: number;
  ttl?: number | null;
}

interface ContinuousPingGraphProps {
  servers: Server[];
  initialTarget?: string;
  selectedServerId: number;
  onServerChange?: (serverId: number) => void;
  hostingServer?: Server;
}

export const ContinuousPingGraph: React.FC<ContinuousPingGraphProps> = ({
  servers,
  initialTarget = '8.8.8.8',
  selectedServerId,
  onServerChange,
  hostingServer
}) => {
  // Config state
  const [target, setTarget] = useState<string>(initialTarget);
  const [intervalSec, setIntervalSec] = useState<number>(1);
  const [historyLimit, setHistoryLimit] = useState<number>(40);
  const [packetSize, setPacketSize] = useState<number>(32);

  // Execution state
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isPingingNow, setIsPingingNow] = useState<boolean>(false);
  const [history, setHistory] = useState<PingDataPoint[]>([]);
  const [hoveredPoint, setHoveredPoint] = useState<PingDataPoint | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [copiedRaw, setCopiedRaw] = useState<boolean>(false);
  const [lastRawOutput, setLastRawOutput] = useState<string>('');

  // Sequence counter and loop refs
  const seqCounterRef = useRef<number>(1);
  const intervalTimerRef = useRef<any>(null);
  const inFlightRef = useRef<boolean>(false);

  // Sync initialTarget if changed externally
  useEffect(() => {
    if (initialTarget && initialTarget !== target) {
      setTarget(initialTarget);
    }
  }, [initialTarget]);

  const selectedServer = servers.find(s => s.id === selectedServerId);
  const isHostingServer = selectedServer?.id === hostingServer?.id;

  // Single ping probe execution
  const executeProbe = useCallback(async () => {
    if (inFlightRef.current || !selectedServerId || !target.trim()) return;
    inFlightRef.current = true;
    setIsPingingNow(true);

    const currentSeq = seqCounterRef.current++;
    const now = new Date();
    const timeStr = formatISTTime(now, true);

    try {
      // For continuous streaming, 1 packet per interval gives lowest latency and best responsiveness
      const res: PingProbeResult = await api.runServerNetworkPingProbe(
        selectedServerId,
        target.trim(),
        1,
        packetSize,
        1
      );

      if (res.raw_output) {
        setLastRawOutput(res.raw_output);
      }

      const point: PingDataPoint = {
        seq: currentSeq,
        time: timeStr,
        timestamp: now.getTime(),
        target: target.trim(),
        rtt: res.is_alive && res.rtt_avg_ms !== null && res.rtt_avg_ms !== undefined ? res.rtt_avg_ms : null,
        isAlive: res.is_alive,
        jitter: res.jitter_ms || 0,
        packetLoss: res.packet_loss_percent,
        ttl: res.packets?.[0]?.ttl
      };

      setHistory(prev => {
        const next = [...prev, point];
        return next.length > historyLimit ? next.slice(-historyLimit) : next;
      });

      // Evaluate ping loss alert rule
      api.triggerPingAlert({
        target: target.trim(),
        packet_loss_percent: res.packet_loss_percent,
        rtt_avg_ms: res.rtt_avg_ms,
        server_id: selectedServerId
      }).catch(() => {});
    } catch (err: any) {
      const point: PingDataPoint = {
        seq: currentSeq,
        time: timeStr,
        timestamp: now.getTime(),
        target: target.trim(),
        rtt: null,
        isAlive: false,
        jitter: 0,
        packetLoss: 100
      };

      setHistory(prev => {
        const next = [...prev, point];
        return next.length > historyLimit ? next.slice(-historyLimit) : next;
      });
      setLastRawOutput(err?.message || 'Ping probe network error');
    } finally {
      setIsPingingNow(false);
      inFlightRef.current = false;
    }
  }, [selectedServerId, target, packetSize, historyLimit]);

  // Main continuous ping interval effect
  useEffect(() => {
    if (intervalTimerRef.current) {
      clearInterval(intervalTimerRef.current);
      intervalTimerRef.current = null;
    }

    if (isRunning && !isPaused && selectedServerId && target.trim()) {
      // Fire immediately
      executeProbe();

      // Loop on selected interval
      intervalTimerRef.current = setInterval(() => {
        executeProbe();
      }, intervalSec * 1000);
    }

    return () => {
      if (intervalTimerRef.current) {
        clearInterval(intervalTimerRef.current);
        intervalTimerRef.current = null;
      }
    };
  }, [isRunning, isPaused, intervalSec, selectedServerId, target, executeProbe]);

  // Reset or target switch
  const handleClearHistory = () => {
    setHistory([]);
    seqCounterRef.current = 1;
    setHoveredPoint(null);
  };

  const handleStart = () => {
    if (!target.trim() || !selectedServerId) return;
    setIsPaused(false);
    setIsRunning(true);
  };

  const handleStop = () => {
    setIsRunning(false);
    setIsPaused(false);
    if (intervalTimerRef.current) {
      clearInterval(intervalTimerRef.current);
      intervalTimerRef.current = null;
    }
  };

  const handleTogglePause = () => {
    setIsPaused(prev => !prev);
  };

  const handleQuickTarget = (ip: string) => {
    setTarget(ip);
    handleClearHistory();
  };

  // Aggregated Telemetry Statistics
  const stats = useMemo(() => {
    const total = history.length;
    if (total === 0) {
      return {
        total: 0,
        received: 0,
        lost: 0,
        lossRate: 0,
        currentRtt: null,
        minRtt: null,
        maxRtt: null,
        avgRtt: null,
        jitter: 0
      };
    }

    const alivePoints = history.filter(p => p.isAlive && p.rtt !== null);
    const received = alivePoints.length;
    const lost = total - received;
    const lossRate = (lost / total) * 100;

    const rtts = alivePoints.map(p => p.rtt!);
    const minRtt = rtts.length > 0 ? Math.min(...rtts) : null;
    const maxRtt = rtts.length > 0 ? Math.max(...rtts) : null;
    const avgRtt = rtts.length > 0 ? rtts.reduce((a, b) => a + b, 0) / rtts.length : null;

    const latest = history[history.length - 1];
    const currentRtt = latest?.isAlive ? latest.rtt : null;
    const jitter = latest?.jitter || 0;

    return {
      total,
      received,
      lost,
      lossRate,
      currentRtt,
      minRtt,
      maxRtt,
      avgRtt,
      jitter
    };
  }, [history]);

  // SVG Chart Geometry Calculations
  const chartWidth = 840;
  const chartHeight = 220;
  const paddingLeft = 50;
  const paddingRight = 20;
  const paddingTop = 25;
  const paddingBottom = 35;

  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  // Compute dynamic Y scale ceiling
  const yCeiling = useMemo(() => {
    const alivePoints = history.filter(p => p.isAlive && p.rtt !== null);
    if (alivePoints.length === 0) return 40;
    const maxVal = Math.max(...alivePoints.map(p => p.rtt!));
    if (maxVal <= 20) return 25;
    if (maxVal <= 45) return 50;
    if (maxVal <= 90) return 100;
    if (maxVal <= 180) return 200;
    if (maxVal <= 450) return 500;
    return Math.ceil((maxVal * 1.25) / 50) * 50;
  }, [history]);

  // Map data points to SVG coordinates
  const pointsWithCoords = useMemo(() => {
    if (history.length === 0) return [];
    const count = history.length;
    const stepX = count > 1 ? innerWidth / (count - 1) : innerWidth / 2;

    return history.map((pt, idx) => {
      const x = paddingLeft + (count === 1 ? innerWidth / 2 : idx * stepX);
      let y = paddingTop + innerHeight; // default baseline for lost packets

      if (pt.isAlive && pt.rtt !== null) {
        const normalized = Math.min(1, Math.max(0, pt.rtt / yCeiling));
        y = paddingTop + innerHeight - normalized * innerHeight;
      }

      return {
        ...pt,
        x,
        y
      };
    });
  }, [history, innerWidth, innerHeight, paddingLeft, paddingTop, yCeiling]);

  // Build SVG Path strings (Line & Area)
  const { linePath, areaPath } = useMemo(() => {
    if (pointsWithCoords.length === 0) return { linePath: '', areaPath: '' };

    const baselineY = paddingTop + innerHeight;
    const points = pointsWithCoords;

    // Filter to segments that are alive, or draw through baseline
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      // Smooth curve or polyline
      d += ` L ${points[i].x} ${points[i].y}`;
    }

    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    const area = `${d} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z`;

    return { linePath: d, areaPath: area };
  }, [pointsWithCoords, paddingTop, innerHeight]);

  // Y-Axis tick values
  const yTicks = [
    { val: yCeiling, y: paddingTop },
    { val: Math.round(yCeiling * 0.75), y: paddingTop + innerHeight * 0.25 },
    { val: Math.round(yCeiling * 0.5), y: paddingTop + innerHeight * 0.5 },
    { val: Math.round(yCeiling * 0.25), y: paddingTop + innerHeight * 0.75 },
    { val: 0, y: paddingTop + innerHeight }
  ];

  // Avg reference line Y coordinate
  const avgY = stats.avgRtt !== null
    ? paddingTop + innerHeight - Math.min(1, stats.avgRtt / yCeiling) * innerHeight
    : null;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center transition-all ${
                isRunning && !isPaused
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.25)]'
                  : isPaused
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              <Activity className={`w-5 h-5 ${isRunning && !isPaused ? 'animate-pulse' : ''}`} />
            </div>
            {isRunning && !isPaused && (
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-semibold text-white">Continuous ICMP Latency Graph</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase border ${
                  isRunning && !isPaused
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : isPaused
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {isRunning && !isPaused ? 'STREAMING ACTIVE' : isPaused ? 'PAUSED' : 'STANDBY'}
              </span>

              {isHostingServer && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono text-cyan-300 bg-cyan-500/10 border border-cyan-500/30">
                  PING FROM SITE HOST
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Continuously probe <strong className="text-slate-200 font-mono">{target || 'target IP'}</strong> and plot high-resolution round-trip time, jitter, and packet loss in real-time.
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          {!isRunning ? (
            <button
              type="button"
              onClick={handleStart}
              disabled={!target.trim() || !selectedServerId}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Start Continuous Ping</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 border ${
                  isPaused
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/30 hover:bg-emerald-600/30'
                    : 'bg-amber-600/20 text-amber-300 border-amber-500/30 hover:bg-amber-600/30'
                }`}
              >
                {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={handleStop}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-sm"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleClearHistory}
            disabled={history.length === 0}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700 transition disabled:opacity-40"
            title="Clear Graph History"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Target & Parameters Configuration Toolbar */}
      <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          {/* Target IP Input */}
          <div className="sm:col-span-5 relative">
            <Globe className="w-4 h-4 text-cyan-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={target}
              onChange={e => setTarget(e.target.value)}
              placeholder="Enter IP or Hostname (e.g. 8.8.8.8, 1.1.1.1, example.com)..."
              disabled={isRunning && !isPaused}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white font-mono outline-none focus:border-cyan-500 disabled:opacity-60"
            />
          </div>

          {/* Source Server Selector */}
          <div className="sm:col-span-3">
            <select
              value={selectedServerId}
              onChange={e => onServerChange && onServerChange(Number(e.target.value))}
              disabled={isRunning}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500 cursor-pointer disabled:opacity-60"
            >
              {servers.map(s => (
                <option key={s.id} value={s.id} className="bg-slate-900">
                  {s.id === hostingServer?.id ? '★ Site Host: ' : ''}
                  {s.name} ({s.ip_address})
                </option>
              ))}
            </select>
          </div>

          {/* Interval Selector */}
          <div className="sm:col-span-2">
            <select
              value={intervalSec}
              onChange={e => setIntervalSec(Number(e.target.value))}
              disabled={isRunning && !isPaused}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500 cursor-pointer disabled:opacity-60"
              title="Ping Dispatch Interval"
            >
              <option value={1} className="bg-slate-900">1s (High Speed)</option>
              <option value={2} className="bg-slate-900">2s (Standard)</option>
              <option value={3} className="bg-slate-900">3s (Low Bandwidth)</option>
              <option value={5} className="bg-slate-900">5s (Relaxed)</option>
            </select>
          </div>

          {/* History Buffer Size */}
          <div className="sm:col-span-2">
            <select
              value={historyLimit}
              onChange={e => setHistoryLimit(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500 cursor-pointer"
              title="Graph History Points"
            >
              <option value={30} className="bg-slate-900">30 Probes</option>
              <option value={50} className="bg-slate-900">50 Probes</option>
              <option value={80} className="bg-slate-900">80 Probes</option>
              <option value={120} className="bg-slate-900">120 Probes</option>
            </select>
          </div>
        </div>

        {/* Quick Presets Pills */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-900">
          <span className="text-[10px] text-slate-500 uppercase font-mono tracking-wider">Quick Targets:</span>
          {[
            { label: 'Google DNS', ip: '8.8.8.8' },
            { label: 'Cloudflare', ip: '1.1.1.1' },
            { label: 'Quad9 DNS', ip: '9.9.9.9' },
            { label: 'Localhost', ip: '127.0.0.1' },
            { label: 'Gateway', ip: '192.168.1.1' },
            { label: 'GitHub', ip: 'github.com' }
          ].map((preset, idx) => (
            <button
              key={idx}
              type="button"
              disabled={isRunning && !isPaused}
              onClick={() => handleQuickTarget(preset.ip)}
              className={`px-2 py-0.5 rounded text-[11px] font-mono transition border ${
                target === preset.ip
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-semibold'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
              } disabled:opacity-50`}
            >
              {preset.label} ({preset.ip})
            </button>
          ))}
        </div>
      </div>

      {/* Live HUD Telemetry Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Current Latency */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] uppercase font-mono">Current RTT</span>
            <span className={`w-2 h-2 rounded-full ${isPingingNow ? 'bg-cyan-400 animate-ping' : 'bg-slate-700'}`} />
          </div>
          <div className="text-xl font-bold font-mono">
            {stats.currentRtt !== null ? (
              <span
                className={
                  stats.currentRtt < 30
                    ? 'text-emerald-400'
                    : stats.currentRtt < 80
                    ? 'text-cyan-400'
                    : 'text-amber-400'
                }
              >
                {stats.currentRtt.toFixed(1)} <span className="text-xs font-normal">ms</span>
              </span>
            ) : history.length > 0 && !history[history.length - 1].isAlive ? (
              <span className="text-rose-400 text-sm">TIMEOUT</span>
            ) : (
              <span className="text-slate-500">-</span>
            )}
          </div>
        </div>

        {/* Avg Latency */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">Average RTT</span>
          <div className="text-xl font-bold font-mono text-cyan-400">
            {stats.avgRtt !== null ? (
              <span>
                {stats.avgRtt.toFixed(1)} <span className="text-xs font-normal">ms</span>
              </span>
            ) : (
              <span className="text-slate-500">-</span>
            )}
          </div>
        </div>

        {/* Min / Max Range */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">Min / Max</span>
          <div className="text-sm font-bold font-mono text-slate-200 mt-1">
            {stats.minRtt !== null ? (
              <span>
                {stats.minRtt.toFixed(0)} <span className="text-slate-500">/</span> {stats.maxRtt?.toFixed(0)} ms
              </span>
            ) : (
              <span className="text-slate-500">-</span>
            )}
          </div>
        </div>

        {/* Jitter */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">Jitter Variance</span>
          <div className="text-xl font-bold font-mono text-amber-400">
            {stats.jitter > 0 ? (
              <span>
                ±{stats.jitter.toFixed(1)} <span className="text-xs font-normal">ms</span>
              </span>
            ) : (
              <span className="text-slate-500">0.0 ms</span>
            )}
          </div>
        </div>

        {/* Packets Transmitted & Loss */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">Packet Loss</span>
          <div className="text-xl font-bold font-mono">
            <span className={stats.lossRate > 0 ? 'text-rose-400' : 'text-emerald-400'}>
              {stats.lossRate.toFixed(1)}%
            </span>
          </div>
          <span className="text-[10px] text-slate-500 font-mono block">
            {stats.lost} lost / {stats.total} sent
          </span>
        </div>

        {/* Packets Received */}
        <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 shadow-inner">
          <span className="text-[10px] text-slate-500 uppercase font-mono block mb-1">Packets Received</span>
          <div className="text-xl font-bold font-mono text-emerald-400">
            {stats.received} <span className="text-xs text-slate-500 font-normal">pkts</span>
          </div>
          <div className="w-full bg-slate-900 rounded-full h-1 mt-1.5 overflow-hidden">
            <div
              className={`h-full transition-all ${stats.lossRate > 0 ? 'bg-amber-400' : 'bg-emerald-400'}`}
              style={{ width: `${stats.total > 0 ? (stats.received / stats.total) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* SVG Real-Time Latency Graph Canvas */}
      <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 relative overflow-hidden">
        {/* Graph Legend & Status Header */}
        <div className="flex items-center justify-between text-xs mb-2">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-cyan-400 rounded-full" />
              <span className="text-slate-300 font-medium">Round-Trip Time (RTT)</span>
            </div>
            {stats.avgRtt !== null && (
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-500 border-t border-dashed border-slate-400" />
                <span className="text-slate-400 font-mono text-[11px]">Avg: {stats.avgRtt.toFixed(1)} ms</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span className="text-slate-400 text-[11px]">Packet Loss</span>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 font-mono">
            Showing last {history.length} / {historyLimit} probes
          </div>
        </div>

        {/* Interactive SVG Canvas */}
        <div className="relative w-full h-64 select-none">
          {history.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-slate-950/80">
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-3">
                <Radio className="w-6 h-6 animate-pulse" />
              </div>
              <h4 className="text-sm font-semibold text-white">Live Latency Graph Ready</h4>
              <p className="text-xs text-slate-400 max-w-sm mt-1 mb-4">
                Click <strong>&ldquo;Start Continuous Ping&rdquo;</strong> to stream real-time ICMP packets from{' '}
                <strong className="text-slate-200">{selectedServer?.name}</strong> to{' '}
                <strong className="text-cyan-300 font-mono">{target}</strong>.
              </p>
              <button
                type="button"
                onClick={handleStart}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition flex items-center gap-2 shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Streaming to {target}</span>
              </button>
            </div>
          ) : (
            <svg
              className="w-full h-full overflow-visible"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              preserveAspectRatio="none"
              onMouseLeave={() => {
                setHoveredPoint(null);
                setHoverPos(null);
              }}
            >
              <defs>
                {/* Gradient area fill */}
                <linearGradient id="latencyAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F472B6" stopOpacity="0.35" />
                  <stop offset="65%" stopColor="#F472B6" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="#F472B6" stopOpacity="0.0" />
                </linearGradient>

                {/* Drop shadow for current point */}
                <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Grid Lines and Y-Axis Labels */}
              {yTicks.map((tick, tIdx) => (
                <g key={tIdx}>
                  <line
                    x1={paddingLeft}
                    y1={tick.y}
                    x2={chartWidth - paddingRight}
                    y2={tick.y}
                    stroke="#263449"
                    strokeWidth="1"
                    strokeDasharray={tIdx === yTicks.length - 1 ? undefined : '2 4'}
                  />
                  <text
                    x={paddingLeft - 8}
                    y={tick.y + 4}
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="monospace"
                    textAnchor="end"
                  >
                    {tick.val}ms
                  </text>
                </g>
              ))}

              {/* Average Latency Reference Line */}
              {avgY !== null && (
                <g>
                  <line
                    x1={paddingLeft}
                    y1={avgY}
                    x2={chartWidth - paddingRight}
                    y2={avgY}
                    stroke="#0284c7"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                    opacity="0.7"
                  />
                  <text
                    x={chartWidth - paddingRight}
                    y={avgY - 4}
                    fill="#38bdf8"
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor="end"
                  >
                    AVG {stats.avgRtt?.toFixed(1)}ms
                  </text>
                </g>
              )}

              {/* Area Gradient Fill */}
              {areaPath && <path d={areaPath} fill="url(#latencyAreaGrad)" />}

              {/* Latency Curve Line */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#F472B6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* Data Point Circles */}
              {pointsWithCoords.map((pt, idx) => {
                const isHovered = hoveredPoint?.seq === pt.seq;

                if (!pt.isAlive || pt.rtt === null) {
                  // Packet Loss marker
                  return (
                    <g key={pt.seq}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isHovered ? 6 : 4}
                        fill="#f43f5e"
                        stroke="#fff"
                        strokeWidth="1.5"
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => {
                          setHoveredPoint(pt);
                          setHoverPos({ x: pt.x, y: pt.y });
                        }}
                      />
                      <line
                        x1={pt.x}
                        y1={paddingTop}
                        x2={pt.x}
                        y2={pt.y}
                        stroke="#f43f5e"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                        opacity="0.5"
                      />
                    </g>
                  );
                }

                return (
                  <circle
                    key={pt.seq}
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 6 : idx === pointsWithCoords.length - 1 ? 5 : 3.5}
                    fill={pt.rtt < 30 ? '#10b981' : pt.rtt < 80 ? '#06b6d4' : '#f59e0b'}
                    stroke="#0f172a"
                    strokeWidth="1.5"
                    filter={idx === pointsWithCoords.length - 1 ? 'url(#glow)' : undefined}
                    className="cursor-pointer hover:r-6 transition-all"
                    onMouseEnter={() => {
                      setHoveredPoint(pt);
                      setHoverPos({ x: pt.x, y: pt.y });
                    }}
                  />
                );
              })}

              {/* Hover Crosshair */}
              {hoveredPoint && hoverPos && (
                <g>
                  <line
                    x1={hoverPos.x}
                    y1={paddingTop}
                    x2={hoverPos.x}
                    y2={paddingTop + innerHeight}
                    stroke="#94a3b8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.8"
                  />
                  <line
                    x1={paddingLeft}
                    y1={hoverPos.y}
                    x2={chartWidth - paddingRight}
                    y2={hoverPos.y}
                    stroke="#94a3b8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.4"
                  />
                </g>
              )}
            </svg>
          )}

          {/* Interactive Floating Hover Tooltip */}
          {hoveredPoint && hoverPos && (
            <div
              className="absolute z-20 pointer-events-none bg-slate-900/95 border border-slate-700/80 rounded-lg p-2.5 shadow-xl text-xs font-mono text-slate-200 backdrop-blur-sm transform -translate-x-1/2 -translate-y-full"
              style={{
                left: `${(hoverPos.x / chartWidth) * 100}%`,
                top: `${Math.max(35, (hoverPos.y / chartHeight) * 100)}%`
              }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1 mb-1">
                <span className="text-slate-400 text-[10px]">Probe #{hoveredPoint.seq}</span>
                <span className="text-[10px] text-slate-400">{hoveredPoint.time}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-slate-400">RTT:</span>
                <strong
                  className={`text-sm ${
                    hoveredPoint.isAlive
                      ? hoveredPoint.rtt! < 30
                        ? 'text-emerald-400'
                        : hoveredPoint.rtt! < 80
                        ? 'text-cyan-400'
                        : 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {hoveredPoint.isAlive ? `${hoveredPoint.rtt?.toFixed(1)} ms` : 'REQUEST TIMED OUT'}
                </strong>
              </div>
              {hoveredPoint.ttl && (
                <div className="text-[10px] text-slate-400 mt-0.5">TTL: {hoveredPoint.ttl} hops</div>
              )}
              <div className="text-[10px] text-slate-400 mt-0.5">
                Target: <span className="text-slate-300">{hoveredPoint.target}</span>
              </div>
            </div>
          )}
        </div>

        {/* Timeline Bottom Time Labels */}
        {pointsWithCoords.length > 0 && (
          <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono pt-2 border-t border-slate-900 px-2">
            <span>{pointsWithCoords[0]?.time} (Start)</span>
            <span>{pointsWithCoords[Math.floor(pointsWithCoords.length / 2)]?.time}</span>
            <span>{pointsWithCoords[pointsWithCoords.length - 1]?.time} (Latest)</span>
          </div>
        )}
      </div>

      {/* Raw Output Terminal Box */}
      {lastRawOutput && (
        <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs space-y-1">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
            <span className="uppercase tracking-wider">Live ICMP Echo Reply (STDOUT)</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(lastRawOutput);
                setCopiedRaw(true);
                setTimeout(() => setCopiedRaw(false), 2000);
              }}
              className="text-slate-400 hover:text-white flex items-center gap-1 transition"
            >
              {copiedRaw ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedRaw ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed max-h-24 overflow-y-auto">
            {lastRawOutput}
          </pre>
        </div>
      )}
    </div>
  );
};
