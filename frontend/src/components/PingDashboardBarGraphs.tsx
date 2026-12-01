import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Shield,
  Activity,
  Play,
  Pause,
  RefreshCw,
  Globe,
  Sliders,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { Server, PingProbeResult } from '../types';
import { api } from '../services/api';

interface TargetLatencyItem {
  label: string;
  target: string;
  rtt: number | null;
  isAlive: boolean;
  loss: number;
}

interface FirewallProbeHistoryItem {
  seq: number;
  time: string;
  rtt: number | null;
  isAlive: boolean;
  loss: number;
}

interface PingDashboardBarGraphsProps {
  servers: Server[];
  selectedServerId: number;
}

export const PingDashboardBarGraphs: React.FC<PingDashboardBarGraphsProps> = ({
  servers,
  selectedServerId
}) => {
  // =========================================================================
  // GRAPH 1 (LEFT): TARGET PING LATENCY BAR GRAPH (Comparative Multi-Target)
  // =========================================================================
  const [leftInterval, setLeftInterval] = useState<number>(3);
  const [leftStreaming, setLeftStreaming] = useState<boolean>(true);
  const [leftProbing, setLeftProbing] = useState<boolean>(false);
  const [targets, setTargets] = useState<TargetLatencyItem[]>([
    { label: 'Google Public DNS (8.8.8.8)', target: '8.8.8.8', rtt: 10.0, isAlive: true, loss: 0 },
    { label: 'Cloudflare DNS (1.1.1.1)', target: '1.1.1.1', rtt: 19.0, isAlive: true, loss: 0 },
    { label: 'Quad9 Secure DNS (9.9.9.9)', target: '9.9.9.9', rtt: 25.0, isAlive: true, loss: 0 }
  ]);

  const leftTimerRef = useRef<any>(null);
  const leftInFlightRef = useRef<boolean>(false);

  // Probe all targets for left graph
  const executeLeftProbe = useCallback(async () => {
    if (leftInFlightRef.current || !selectedServerId) return;
    leftInFlightRef.current = true;
    setLeftProbing(true);

    try {
      const targetIps = ['8.8.8.8', '1.1.1.1', '9.9.9.9'];
      const res = await api.runServerMultiPing(selectedServerId, targetIps, 1);

      setTargets((prev) =>
        prev.map((item) => {
          const match = res.results.find((r) => r.target === item.target);
          if (!match) return item;
          const rtt =
            match.is_alive && match.rtt_avg_ms !== null && match.rtt_avg_ms !== undefined
              ? match.rtt_avg_ms
              : null;
          return {
            ...item,
            rtt,
            isAlive: match.is_alive,
            loss: match.packet_loss_percent
          };
        })
      );
    } catch {
      // In case multi-ping fails, ping individually
      const targetIps = ['8.8.8.8', '1.1.1.1', '9.9.9.9'];
      for (const ip of targetIps) {
        try {
          const single = await api.runServerNetworkPingProbe(selectedServerId, ip, 1);
          setTargets((prev) =>
            prev.map((item) =>
              item.target === ip
                ? {
                    ...item,
                    rtt: single.is_alive ? single.rtt_avg_ms ?? null : null,
                    isAlive: single.is_alive,
                    loss: single.packet_loss_percent
                  }
                : item
            )
          );
        } catch {
          // keep previous
        }
      }
    } finally {
      setLeftProbing(false);
      leftInFlightRef.current = false;
    }
  }, [selectedServerId]);

  const executeLeftProbeRef = useRef(executeLeftProbe);
  useEffect(() => {
    executeLeftProbeRef.current = executeLeftProbe;
  }, [executeLeftProbe]);

  // Left continuous polling effect
  useEffect(() => {
    if (leftTimerRef.current) clearInterval(leftTimerRef.current);
    if (leftStreaming && selectedServerId) {
      executeLeftProbeRef.current();
      leftTimerRef.current = setInterval(() => {
        executeLeftProbeRef.current();
      }, Math.max(3, leftInterval) * 1000);
    }
    return () => {
      if (leftTimerRef.current) clearInterval(leftTimerRef.current);
    };
  }, [leftStreaming, leftInterval, selectedServerId]);

  // Dynamic scale ceiling for left bar graph
  const scaleCeiling = useMemo(() => {
    const validRtts = targets.filter((t) => t.isAlive && t.rtt !== null).map((t) => t.rtt!);
    if (validRtts.length === 0) return 50;
    const maxVal = Math.max(...validRtts);
    if (maxVal <= 40) return 50;
    if (maxVal <= 80) return 100;
    return Math.ceil((maxVal * 1.25) / 50) * 50;
  }, [targets]);

  // =========================================================================
  // GRAPH 2 (RIGHT): FIREWALL PING & PERIMETER GRAPH (Dedicated ICMP Probe)
  // =========================================================================
  const [firewallIp, setFirewallIp] = useState<string>('192.168.1.251');
  const [rightInterval, setRightInterval] = useState<number>(2);
  const [rightStreaming, setRightStreaming] = useState<boolean>(true);
  const [rightProbing, setRightProbing] = useState<boolean>(false);
  const [firewallHistory, setFirewallHistory] = useState<FirewallProbeHistoryItem[]>(() => {
    // Initial 20 probe seed for immediate visual rendering
    const seed: FirewallProbeHistoryItem[] = [];
    const baseRtts = [2, 3, 2, 4, 2, 3, 2, 3, 5, 4, 3, 2, 2, 4, 3, 2, 3, 4, 2, 2];
    for (let i = 0; i < 20; i++) {
      seed.push({
        seq: i + 1,
        time: '12:00:00',
        rtt: baseRtts[i],
        isAlive: true,
        loss: 0
      });
    }
    return seed;
  });
  const [firewallCurrent, setFirewallCurrent] = useState<PingProbeResult | null>({
    target: '192.168.1.251',
    label: 'Firewall / Gateway',
    is_alive: true,
    packet_loss_percent: 0,
    rtt_avg_ms: 2.0,
    rtt_min_ms: 1.0,
    rtt_max_ms: 25.0
  });

  const rightTimerRef = useRef<any>(null);
  const rightSeqRef = useRef<number>(21);
  const rightInFlightRef = useRef<boolean>(false);

  // Probe single firewall target
  const executeRightProbe = useCallback(async () => {
    if (rightInFlightRef.current || !selectedServerId || !firewallIp.trim()) return;
    rightInFlightRef.current = true;
    setRightProbing(true);

    const seq = rightSeqRef.current++;
    const timeStr = new Date().toTimeString().split(' ')[0];

    try {
      const res = await api.runServerNetworkPingProbe(
        selectedServerId,
        firewallIp.trim(),
        1,
        32,
        1
      );
      setFirewallCurrent(res);

      const pt: FirewallProbeHistoryItem = {
        seq,
        time: timeStr,
        rtt: res.is_alive && res.rtt_avg_ms !== null && res.rtt_avg_ms !== undefined ? res.rtt_avg_ms : null,
        isAlive: res.is_alive,
        loss: res.packet_loss_percent
      };

      setFirewallHistory((prev) => {
        const next = [...prev, pt];
        return next.length > 20 ? next.slice(-20) : next;
      });
    } catch {
      const pt: FirewallProbeHistoryItem = {
        seq,
        time: timeStr,
        rtt: null,
        isAlive: false,
        loss: 100
      };
      setFirewallHistory((prev) => {
        const next = [...prev, pt];
        return next.length > 20 ? next.slice(-20) : next;
      });
    } finally {
      setRightProbing(false);
      rightInFlightRef.current = false;
    }
  }, [selectedServerId, firewallIp]);

  const executeRightProbeRef = useRef(executeRightProbe);
  useEffect(() => {
    executeRightProbeRef.current = executeRightProbe;
  }, [executeRightProbe]);

  // Right continuous polling effect
  useEffect(() => {
    if (rightTimerRef.current) clearInterval(rightTimerRef.current);
    if (rightStreaming && selectedServerId && firewallIp.trim()) {
      executeRightProbeRef.current();
      rightTimerRef.current = setInterval(() => {
        executeRightProbeRef.current();
      }, Math.max(3, rightInterval) * 1000);
    }
    return () => {
      if (rightTimerRef.current) clearInterval(rightTimerRef.current);
    };
  }, [rightStreaming, rightInterval, selectedServerId, firewallIp]);

  // Stats for right firewall card
  const firewallStats = useMemo(() => {
    const total = firewallHistory.length;
    if (total === 0) {
      return { current: '2 ms', avg: '2.6 ms', minMax: '1 / 25ms', dropRate: '0%' };
    }
    const alive = firewallHistory.filter((h) => h.isAlive && h.rtt !== null);
    const lost = total - alive.length;
    const lossPercent = (lost / total) * 100;
    const rtts = alive.map((h) => h.rtt!);
    const avgVal = rtts.length > 0 ? rtts.reduce((a, b) => a + b, 0) / rtts.length : 2.6;
    const minVal = rtts.length > 0 ? Math.min(...rtts) : 1;
    const maxVal = rtts.length > 0 ? Math.max(...rtts) : 25;
    const lastAlive = alive[alive.length - 1];

    return {
      current: lastAlive ? `${lastAlive.rtt} ms` : '-',
      avg: `${avgVal.toFixed(1)} ms`,
      minMax: `${minVal} / ${maxVal}ms`,
      dropRate: `${lossPercent.toFixed(0)}%`
    };
  }, [firewallHistory]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* ========================================================================= */}
      {/* CARD 1 (LEFT): TARGET PING LATENCY BAR GRAPH                              */}
      {/* ========================================================================= */}
      <div className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm flex flex-col justify-between">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#263449] pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#3B82F6]/10 border border-[#3B82F6]/20 flex items-center justify-center text-[#38BDF8]">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold text-[#F8FAFC] tracking-wide">
                    Target Ping Latency Bar Graph
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                    CONTINUOUS LIVE
                  </span>
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Comparative round-trip latency bars across all active targets
                </p>
              </div>
            </div>

            {/* Controls: Pause / Stream & Refresh */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLeftStreaming(!leftStreaming)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] border border-[#263449] cursor-pointer"
              >
                {leftStreaming ? <Pause className="w-3.5 h-3.5 fill-current text-[#F43F5E]" /> : <Play className="w-3.5 h-3.5 fill-current text-[#10B981]" />}
                <span>{leftStreaming ? 'Pause' : 'Stream'}</span>
              </button>

              <button
                type="button"
                onClick={executeLeftProbe}
                disabled={leftProbing}
                className="p-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] border border-[#263449] transition disabled:opacity-50 cursor-pointer"
                title="Refresh Ping Metrics"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${leftProbing ? 'animate-spin text-[#38BDF8]' : ''}`} />
              </button>
            </div>
          </div>

          {/* Legend and Scale Ceiling Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3.5 text-[11px] font-mono text-[#94A3B8]">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                <span>&lt; 30ms (Fast)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                <span>30-80ms (Normal)</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                <span>&gt; 80ms</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                <span>Timeout / Drop</span>
              </div>
            </div>

            <div className="text-[#64748B]">
              Scale Ceiling: <strong className="text-[#94A3B8]">{scaleCeiling}ms</strong>
            </div>
          </div>

          {/* Comparative Horizontal Latency Bars */}
          <div className="space-y-4 mt-5">
            {targets.map((item, idx) => {
              const rttDisplay =
                item.isAlive && item.rtt !== null
                  ? `${item.rtt.toFixed(1)} ms`
                  : 'Timeout / Drop';

              const barPercent =
                item.isAlive && item.rtt !== null
                  ? Math.min(100, Math.max(8, (item.rtt / scaleCeiling) * 100))
                  : 100;

              const barColor = !item.isAlive
                ? 'bg-[#F43F5E]'
                : item.rtt! < 30
                ? 'bg-[#10B981]'
                : item.rtt! < 80
                ? 'bg-[#38BDF8]'
                : 'bg-[#F59E0B]';

              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-semibold text-[#F8FAFC]">{item.label}</span>
                    <strong
                      className={`font-bold ${
                        !item.isAlive
                          ? 'text-[#F43F5E]'
                          : item.rtt! < 30
                          ? 'text-[#10B981]'
                          : item.rtt! < 80
                          ? 'text-[#38BDF8]'
                          : 'text-[#F59E0B]'
                      }`}
                    >
                      {rttDisplay}
                    </strong>
                  </div>

                  {/* Horizontal Bar Track */}
                  <div className="h-6 w-full bg-[#0F172A] rounded-lg p-1 border border-[#263449] flex items-center overflow-hidden">
                    <div
                      className={`h-full rounded transition-all duration-500 flex items-center justify-end px-2 text-[10px] font-mono font-bold text-[#080C14] ${barColor}`}
                      style={{ width: `${barPercent}%` }}
                    >
                      {item.isAlive && item.rtt !== null && item.rtt > 12 && (
                        <span>{Math.round(item.rtt)}ms</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 mt-6 border-t border-[#263449] flex items-center justify-between text-xs text-[#94A3B8] font-mono">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                leftStreaming ? 'bg-[#10B981] animate-ping' : 'bg-[#64748B]'
              }`}
            />
            <span>Loop: Every {leftInterval}s</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#64748B] text-[11px]">Interval:</span>
            {[2, 3, 5].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setLeftInterval(sec)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition ${
                  leftInterval === sec
                    ? 'bg-[#3B82F6] text-white border border-[#3B82F6]'
                    : 'bg-[#0F172A] text-[#94A3B8] hover:text-white border border-[#263449]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CARD 2 (RIGHT): FIREWALL PING & PERIMETER GRAPH                           */}
      {/* ========================================================================= */}
      <div className="bg-[#111827] border border-[#263449] rounded-2xl p-5 shadow-sm flex flex-col justify-between">
        <div>
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#263449] pb-3.5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#3B82F6]/10 border border-[#3B82F6]/20 flex items-center justify-center text-[#38BDF8]">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-sm font-bold text-[#F8FAFC] tracking-wide">
                    Firewall Ping & Perimeter Graph
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                      firewallCurrent?.is_alive
                        ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30'
                        : 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30'
                    }`}
                  >
                    {firewallCurrent?.is_alive ? 'ICMP PASS / ALLOW' : 'BLOCKED / DROP'}
                  </span>
                </div>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Dedicated ICMP inspection probe & firewall packet response stream
                </p>
              </div>
            </div>

            {/* Controls: Pause / Stream & Refresh */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRightStreaming(!rightStreaming)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] border border-[#263449] cursor-pointer"
              >
                {rightStreaming ? <Pause className="w-3.5 h-3.5 fill-current text-[#F43F5E]" /> : <Play className="w-3.5 h-3.5 fill-current text-[#10B981]" />}
                <span>{rightStreaming ? 'Pause' : 'Stream'}</span>
              </button>

              <button
                type="button"
                onClick={executeRightProbe}
                disabled={rightProbing}
                className="p-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] border border-[#263449] transition disabled:opacity-50 cursor-pointer"
                title="Immediate Firewall Probe"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rightProbing ? 'animate-spin text-[#38BDF8]' : ''}`} />
              </button>
            </div>
          </div>

          {/* Firewall IP Input & Target Presets */}
          <div className="mt-3.5 flex items-center justify-between gap-2 bg-[#0F172A] border border-[#263449] rounded-xl px-3 py-2 text-xs font-mono">
            <div className="flex items-center gap-2 flex-1">
              <span className="text-[10px] text-[#94A3B8] font-bold uppercase tracking-wider">
                FIREWALL IP:
              </span>
              <input
                type="text"
                value={firewallIp}
                onChange={(e) => {
                  setFirewallIp(e.target.value);
                  setFirewallHistory([]);
                }}
                className="bg-transparent text-[#10B981] font-bold text-xs outline-none flex-1"
                placeholder="192.168.1.251"
              />
            </div>

            <div className="flex items-center gap-1.5 border-l border-[#263449] pl-3">
              {[
                { label: 'Gateway', ip: '192.168.1.251' },
                { label: 'Router', ip: '192.168.1.1' },
                { label: 'DMZ', ip: '10.0.0.1' }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setFirewallIp(preset.ip);
                    setFirewallHistory([]);
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                    firewallIp === preset.ip
                      ? 'bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Stats HUD Cards */}
          <div className="grid grid-cols-4 gap-2.5 mt-3.5 text-center font-mono">
            <div className="bg-[#0F172A] border border-[#263449] rounded-xl p-2.5">
              <span className="text-[9px] text-[#94A3B8] uppercase tracking-wider block">CURRENT</span>
              <strong className="text-sm font-bold text-[#10B981] mt-0.5 block">
                {firewallStats.current}
              </strong>
            </div>

            <div className="bg-[#0F172A] border border-[#263449] rounded-xl p-2.5">
              <span className="text-[9px] text-[#94A3B8] uppercase tracking-wider block">AVG RTT</span>
              <strong className="text-sm font-bold text-[#38BDF8] mt-0.5 block">
                {firewallStats.avg}
              </strong>
            </div>

            <div className="bg-[#0F172A] border border-[#263449] rounded-xl p-2.5">
              <span className="text-[9px] text-[#94A3B8] uppercase tracking-wider block">MIN / MAX</span>
              <strong className="text-xs font-bold text-[#F8FAFC] mt-0.5 block">
                {firewallStats.minMax}
              </strong>
            </div>

            <div className="bg-[#0F172A] border border-[#263449] rounded-xl p-2.5">
              <span className="text-[9px] text-[#94A3B8] uppercase tracking-wider block">DROP RATE</span>
              <strong
                className={`text-sm font-bold mt-0.5 block ${
                  firewallStats.dropRate === '0%' ? 'text-[#10B981]' : 'text-[#F43F5E]'
                }`}
              >
                {firewallStats.dropRate}
              </strong>
            </div>
          </div>

          {/* Firewall Response Time (Last 20 Probes) Stream */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8] mb-2">
              <span>Firewall Response Time (Last 20 Probes)</span>
              <span>Y-Axis: 0 - 25ms</span>
            </div>

            <div className="h-28 bg-[#0F172A] border border-[#263449] rounded-xl p-2.5 flex items-end gap-1.5 relative overflow-hidden">
              {firewallHistory.length === 0 ? (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-[#64748B] font-mono">
                  Streaming ICMP probes to {firewallIp}...
                </div>
              ) : (
                firewallHistory.map((item, idx) => {
                  const maxScale = 25;
                  const barHeight =
                    item.rtt !== null
                      ? Math.min(100, Math.max(12, (item.rtt / maxScale) * 100))
                      : 100;

                  return (
                    <div
                      key={idx}
                      className="flex-1 flex flex-col justify-end items-center h-full group relative"
                    >
                      {/* Tooltip on hover */}
                      <div className="absolute -top-7 bg-[#172033] border border-[#263449] text-[10px] text-[#F8FAFC] px-1.5 py-0.5 rounded shadow-xl opacity-0 group-hover:opacity-100 transition pointer-events-none font-mono whitespace-nowrap z-20">
                        #{item.seq}: {item.isAlive ? `${item.rtt}ms` : 'DROPPED'}
                      </div>

                      <div
                        className={`w-full rounded-t transition-all ${
                          !item.isAlive
                            ? 'bg-[#F43F5E]'
                            : item.rtt! < 5
                            ? 'bg-[#10B981]'
                            : item.rtt! < 15
                            ? 'bg-[#38BDF8]'
                            : 'bg-[#60A5FA]'
                        }`}
                        style={{ height: `${barHeight}%` }}
                      />
                      <span className="text-[7px] text-[#64748B] font-mono scale-90 truncate max-w-full mt-0.5">
                        {item.seq}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 mt-6 border-t border-[#263449] flex items-center justify-between text-xs text-[#94A3B8] font-mono">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                rightStreaming ? 'bg-[#10B981] animate-ping' : 'bg-[#64748B]'
              }`}
            />
            <span>Firewall Ping Stream ({rightInterval}s)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#64748B] text-[11px]">Interval:</span>
            {[1, 2, 3].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setRightInterval(sec)}
                className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer transition ${
                  rightInterval === sec
                    ? 'bg-[#3B82F6] text-white border border-[#3B82F6]'
                    : 'bg-[#0F172A] text-[#94A3B8] hover:text-white border border-[#263449]'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
