import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Activity,
  Search,
  RefreshCw,
  AlertTriangle,
  Flame,
  Cpu,
  HardDrive,
  Trash2,
  CheckCircle2,
  Clock
} from 'lucide-react';
import { Server, ProcessItem } from '../types';
import { api } from '../services/api';

interface ServerProcessesModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerProcessesModal: React.FC<ServerProcessesModalProps> = ({ server, onClose }) => {
  const [processes, setProcesses] = useState<ProcessItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'cpu' | 'mem' | 'pid'>('cpu');
  const [killingProcess, setKillingProcess] = useState<{ proc: ProcessItem; sig: number } | null>(null);
  const [actionMessage, setActionMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  const loadProcesses = useCallback(async () => {
    try {
      const data = await api.getServerProcesses(server.id);
      setProcesses(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to query processes';
      setActionMessage({ text: msg, isError: true });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [server.id]);

  useEffect(() => {
    loadProcesses();
  }, [loadProcesses]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      loadProcesses();
    }, 4000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadProcesses]);

  const handleKill = async () => {
    if (!killingProcess) return;
    const { proc, sig } = killingProcess;
    try {
      const res = await api.killServerProcess(server.id, proc.pid, sig);
      setActionMessage({ text: res.message, isError: !res.success });
      setKillingProcess(null);
      loadProcesses();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Kill command failed';
      setActionMessage({ text: msg, isError: true });
    }
  };

  const filtered = processes
    .filter((p) => {
      const q = searchQuery.toLowerCase();
      return p.pid.toString().includes(q) ||
             p.user.toLowerCase().includes(q) ||
             p.command.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sortBy === 'cpu') return b.cpu_percent - a.cpu_percent;
      if (sortBy === 'mem') return b.mem_percent - a.mem_percent;
      return a.pid - b.pid;
    });

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">
                Live Process Explorer & Task Manager
              </h3>
              <p className="text-xs text-slate-400">
                {server.name} ({server.ip_address}) &bull; Active task tree, memory consumption & process termination
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-6 py-3 border-b border-slate-800/80 bg-slate-950/40 flex items-center justify-between gap-4 flex-wrap">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search by PID, user, or command..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 font-mono"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400 text-[11px]">Sort:</span>
            <button
              onClick={() => setSortBy('cpu')}
              className={`px-2.5 py-1 rounded font-medium transition ${
                sortBy === 'cpu' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              % CPU
            </button>
            <button
              onClick={() => setSortBy('mem')}
              className={`px-2.5 py-1 rounded font-medium transition ${
                sortBy === 'mem' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              % RAM
            </button>
            <button
              onClick={() => setSortBy('pid')}
              className={`px-2.5 py-1 rounded font-medium transition ${
                sortBy === 'pid' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              PID
            </button>

            <span className="h-4 w-px bg-slate-800 mx-1" />

            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-2.5 py-1 rounded border text-[11px] font-medium transition flex items-center gap-1.5 ${
                autoRefresh
                  ? 'bg-rose-600/10 border-rose-500/30 text-rose-400'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${autoRefresh ? 'bg-rose-400 animate-pulse' : 'bg-slate-600'}`} />
              Auto ({autoRefresh ? '4s' : 'Off'})
            </button>

            <button
              onClick={() => {
                setIsRefreshing(true);
                loadProcesses();
              }}
              disabled={isRefreshing}
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
              title="Refresh processes"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Action Alert Banner */}
        {actionMessage && (
          <div
            className={`px-6 py-2 text-xs flex items-center justify-between ${
              actionMessage.isError
                ? 'bg-rose-500/10 text-rose-400 border-b border-rose-500/20'
                : 'bg-emerald-500/10 text-emerald-400 border-b border-emerald-500/20'
            }`}
          >
            <span>{actionMessage.text}</span>
            <button onClick={() => setActionMessage(null)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Process Table */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 sticky top-0 select-none">
              <tr>
                <th className="py-2.5 px-4 font-mono font-medium">PID</th>
                <th className="py-2.5 px-4 font-medium">User</th>
                <th className="py-2.5 px-4 font-medium text-right">% CPU</th>
                <th className="py-2.5 px-4 font-medium text-right">% RAM</th>
                <th className="py-2.5 px-4 font-medium text-right">RSS (MB)</th>
                <th className="py-2.5 px-4 font-medium">Started</th>
                <th className="py-2.5 px-4 font-medium">Command</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] text-slate-300">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-4 h-4 animate-spin inline-block mr-2 text-rose-400" />
                    Inspecting server processes...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    No active processes matching filter.
                  </td>
                </tr>
              ) : (
                filtered.map((proc) => {
                  const isHighCpu = proc.cpu_percent > 10;
                  const isHighMem = proc.mem_percent > 10;
                  return (
                    <tr key={proc.pid} className="hover:bg-slate-800/30 transition">
                      <td className="py-2 px-4 text-white font-semibold">{proc.pid}</td>
                      <td className="py-2 px-4 text-slate-400">{proc.user}</td>
                      <td className={`py-2 px-4 text-right font-semibold ${isHighCpu ? 'text-rose-400' : 'text-slate-300'}`}>
                        {proc.cpu_percent}%
                      </td>
                      <td className={`py-2 px-4 text-right font-semibold ${isHighMem ? 'text-purple-400' : 'text-slate-300'}`}>
                        {proc.mem_percent}%
                      </td>
                      <td className="py-2 px-4 text-right text-slate-400">{proc.rss_mb}</td>
                      <td className="py-2 px-4 text-slate-500">{proc.start_time}</td>
                      <td className="py-2 px-4 text-slate-200 truncate max-w-xs" title={proc.command}>
                        {proc.command}
                      </td>
                      <td className="py-2 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setKillingProcess({ proc, sig: 15 })}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] transition"
                          title="Gracefully terminate (SIGTERM 15)"
                        >
                          Term
                        </button>
                        <button
                          onClick={() => setKillingProcess({ proc, sig: 9 })}
                          className="px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-500/30 text-[10px] transition"
                          title="Force kill immediately (SIGKILL 9)"
                        >
                          Kill -9
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Kill Confirmation Modal */}
        {killingProcess && (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-sm w-full p-5 shadow-2xl space-y-3">
              <div className="flex items-center gap-2.5 text-rose-400">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h4 className="text-sm font-semibold text-white">
                  Send {killingProcess.sig === 9 ? 'SIGKILL (9)' : 'SIGTERM (15)'}
                </h4>
              </div>
              <p className="text-xs text-slate-300">
                Are you sure you want to terminate PID <strong className="text-white">{killingProcess.proc.pid}</strong> ({killingProcess.proc.command.slice(0, 40)}...)?
              </p>
              <div className="pt-2 flex justify-end gap-2 text-xs">
                <button
                  onClick={() => setKillingProcess(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  onClick={handleKill}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium transition"
                >
                  Confirm Kill
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
