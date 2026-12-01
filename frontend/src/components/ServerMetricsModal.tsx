import React, { useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  Cpu,
  HardDrive,
  Activity,
  Layers,
  Clock,
  Info,
  Server as ServerIcon,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { Server, ServerMetrics } from '../types';
import { api } from '../services/api';
import { formatISTTime } from '../utils/timeUtils';

interface ServerMetricsModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerMetricsModal: React.FC<ServerMetricsModalProps> = ({ server, onClose }) => {
  const [metrics, setMetrics] = useState<ServerMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isLivePolling, setIsLivePolling] = useState(true);

  const fetchMetrics = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.getServerMetrics(server.id);
      setMetrics(data);
    } catch (err: any) {
      setError(err.message || 'Failed to collect server metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();
    if (!isLivePolling) return;
    const interval = setInterval(() => {
      fetchMetrics();
    }, 5000);
    return () => clearInterval(interval);
  }, [server.id, isLivePolling]);

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-2xl relative space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-400">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">{server.name}</h3>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {server.username}@{server.ip_address}:{server.ssh_port}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Live Telemetry & Resource Diagnostics</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsLivePolling(!isLivePolling)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition ${
                isLivePolling
                  ? 'bg-emerald-950/50 text-emerald-400 border-emerald-800'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              {isLivePolling ? 'Polling (5s)' : 'Paused'}
            </button>
            <button
              onClick={fetchMetrics}
              disabled={loading}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition"
              title="Refresh telemetry"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Error notification */}
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Diagnostic origin banner */}
        {metrics && (
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${metrics.status === 'online' ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              <span className="text-slate-200 font-medium">{metrics.details || 'Remote Telemetry Feed'}</span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span>{formatISTTime(metrics.timestamp)} IST</span>
            </div>
          </div>
        )}

        {/* Metrics Grid */}
        {metrics && (
          <div className="grid grid-cols-2 gap-4">
            {/* CPU */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <Cpu className="w-4 h-4 text-cyan-400" />
                  CPU Utilization
                </span>
                <span className="font-mono text-white text-sm font-bold">{metrics.cpu_percent}%</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    metrics.cpu_percent > 80 ? 'bg-rose-500' : metrics.cpu_percent > 60 ? 'bg-amber-500' : 'bg-cyan-500'
                  }`}
                  style={{ width: `${Math.min(100, metrics.cpu_percent)}%` }}
                />
              </div>
              {metrics.load_average && (
                <div className="text-[11px] text-slate-500 font-mono">
                  Load avg: {metrics.load_average.map((v) => v.toFixed(2)).join(', ')}
                </div>
              )}
            </div>

            {/* RAM */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <HardDrive className="w-4 h-4 text-purple-400" />
                  Memory (RAM)
                </span>
                <span className="font-mono text-white text-sm font-bold">{metrics.ram_percent}%</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    metrics.ram_percent > 85 ? 'bg-rose-500' : metrics.ram_percent > 70 ? 'bg-amber-500' : 'bg-purple-500'
                  }`}
                  style={{ width: `${Math.min(100, metrics.ram_percent)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {metrics.ram_used_mb.toFixed(0)} MB / {metrics.ram_total_mb.toFixed(0)} MB
              </div>
            </div>

            {/* Disk */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  Disk Root (/)
                </span>
                <span className="font-mono text-white text-sm font-bold">{metrics.disk_percent}%</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, metrics.disk_percent)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {metrics.disk_used_gb.toFixed(1)} GB / {metrics.disk_total_gb.toFixed(1)} GB
              </div>
            </div>

            {/* Swap */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800/80 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 font-medium">
                  <Activity className="w-4 h-4 text-emerald-400" />
                  Swap Space
                </span>
                <span className="font-mono text-white text-sm font-bold">{metrics.swap_percent}%</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.min(100, metrics.swap_percent)}%` }}
                />
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {metrics.swap_used_mb.toFixed(0)} MB / {metrics.swap_total_mb.toFixed(0)} MB
              </div>
            </div>
          </div>
        )}

        {/* System Specs Overview */}
        {metrics && (
          <div className="p-3.5 rounded-lg bg-slate-950/60 border border-slate-800 grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Operating System</span>
              <span className="text-slate-200 font-medium truncate block">{metrics.os_info}</span>
            </div>
            <div>
              <span className="text-slate-500 block">System Uptime</span>
              <span className="text-slate-200 font-medium font-mono block">{metrics.uptime_formatted}</span>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition"
          >
            Close Telemetry
          </button>
        </div>
      </div>
    </div>
  );
};
