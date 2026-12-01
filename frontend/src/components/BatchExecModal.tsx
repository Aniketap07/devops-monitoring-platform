import React, { useState } from 'react';
import { Server, BatchExecResponse } from '../types';
import { api } from '../services/api';
import { Play, RefreshCw, X, AlertCircle, CheckCircle2, Terminal, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';

interface BatchExecModalProps {
  servers: Server[];
  onClose: () => void;
}

const QUICK_RECIPES = [
  { label: 'System & Kernel', cmd: 'uname -a && uptime' },
  { label: 'Disk Storage', cmd: 'df -h /' },
  { label: 'Memory & Swap', cmd: 'free -m' },
  { label: 'Docker Version', cmd: 'docker --version 2>/dev/null || echo "No docker"' },
  { label: 'Top 5 CPU Procs', cmd: 'ps -eo pid,user,%cpu,%mem,comm --sort=-%cpu | head -n 6' },
  { label: 'Check OS Release', cmd: 'cat /etc/os-release | grep PRETTY_NAME' }
];

export const BatchExecModal: React.FC<BatchExecModalProps> = ({ servers, onClose }) => {
  const [selectedServerIds, setSelectedServerIds] = useState<number[]>(servers.map((s) => s.id));
  const [command, setCommand] = useState('uname -a && uptime');
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<BatchExecResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedServerIds, setExpandedServerIds] = useState<Record<number, boolean>>({});

  const toggleServer = (id: number) => {
    setSelectedServerIds((prev) =>
      prev.includes(id) ? prev.filter((sid) => sid !== id) : [...prev, id]
    );
  };

  const selectAll = () => setSelectedServerIds(servers.map((s) => s.id));
  const deselectAll = () => setSelectedServerIds([]);

  const toggleExpand = (id: number) => {
    setExpandedServerIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedServerIds.length === 0) {
      setError('Please select at least one server.');
      return;
    }
    if (!command.trim()) {
      setError('Please enter a command to execute.');
      return;
    }

    setIsRunning(true);
    setError(null);
    setResult(null);

    try {
      const res = await api.runBatchCommand(selectedServerIds, command.trim());
      setResult(res);
      // Auto-expand all results
      const expandMap: Record<number, boolean> = {};
      res.results.forEach((r) => {
        expandMap[r.server_id] = true;
      });
      setExpandedServerIds(expandMap);
    } catch (err: any) {
      setError(err.message || 'Batch execution failed.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-600/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Multi-Server Batch Script Runner</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-950/40 text-amber-300 border border-amber-800">
                  Ansible-Lite
                </span>
              </div>
              <p className="text-xs text-slate-400">Execute commands and scripts concurrently across multiple Linux servers</p>
            </div>
          </div>

          <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Server Selection & Recipes */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">
              Target Nodes ({selectedServerIds.length} of {servers.length} selected):
            </span>
            <div className="space-x-2">
              <button
                type="button"
                onClick={selectAll}
                className="text-cyan-400 hover:underline text-[11px]"
              >
                Select All
              </button>
              <span className="text-slate-600">•</span>
              <button
                type="button"
                onClick={deselectAll}
                className="text-slate-400 hover:underline text-[11px]"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Server Checkbox Chips */}
          <div className="flex flex-wrap gap-2">
            {servers.map((s) => {
              const isSelected = selectedServerIds.includes(s.id);
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => toggleServer(s.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono flex items-center gap-2 transition ${
                    isSelected
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300 font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${isSelected ? 'bg-blue-400' : 'bg-slate-600'}`}
                  />
                  <span>{s.name}</span>
                  <span className="text-[10px] text-slate-500">({s.ip_address})</span>
                </button>
              );
            })}
          </div>

          {/* Quick Recipes */}
          <div>
            <div className="text-[11px] text-slate-400 mb-1 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Quick Recipe Presets:</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_RECIPES.map((recipe) => (
                <button
                  type="button"
                  key={recipe.cmd}
                  onClick={() => setCommand(recipe.cmd)}
                  className={`px-2 py-1 rounded text-[11px] font-mono border transition ${
                    command === recipe.cmd
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {recipe.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Command Form */}
        <form onSubmit={handleRun} className="flex gap-2">
          <div className="flex-1 relative">
            <span className="absolute left-3 top-2.5 text-slate-500 font-mono text-xs">$</span>
            <input
              type="text"
              required
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Enter shell command (e.g. uname -r && uptime)..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-3 py-2 text-xs text-slate-200 font-mono focus:outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="submit"
            disabled={isRunning || selectedServerIds.length === 0}
            className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-medium text-xs transition disabled:opacity-50 flex items-center gap-2 shrink-0 shadow"
          >
            {isRunning ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4 fill-white" />
            )}
            <span>{isRunning ? 'Executing...' : `Run on ${selectedServerIds.length} Nodes`}</span>
          </button>
        </form>

        {/* Results Stream */}
        <div className="flex-1 bg-slate-950/70 border border-slate-800 rounded-lg p-3 overflow-y-auto space-y-3">
          {isRunning ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
              <span>Executing concurrently across selected nodes...</span>
            </div>
          ) : !result ? (
            <div className="py-20 text-center text-slate-500 text-xs font-mono">
              Select servers, pick or enter a bash command, and click Run.
            </div>
          ) : (
            <div>
              {/* Summary Pill */}
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900 border border-slate-800 mb-3 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-white">Execution Complete:</span>
                  <span className="text-emerald-400 flex items-center gap-1 font-mono">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {result.successful_count} Succeeded
                  </span>
                  {result.failed_count > 0 && (
                    <span className="text-rose-400 flex items-center gap-1 font-mono">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {result.failed_count} Failed
                    </span>
                  )}
                </div>
                <div className="text-slate-400 font-mono text-[11px]">Command: {result.command}</div>
              </div>

              {/* Per-Server Outputs */}
              <div className="space-y-2">
                {result.results.map((r) => {
                  const isExpanded = expandedServerIds[r.server_id] !== false;
                  const isSuccess = r.status === 'success';

                  return (
                    <div
                      key={r.server_id}
                      className="border border-slate-800 rounded-lg overflow-hidden bg-slate-900/60"
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpand(r.server_id)}
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-slate-800/40 transition select-none"
                      >
                        <div className="flex items-center gap-2">
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          )}
                          <span className="font-semibold text-white text-xs font-mono">{r.server_name}</span>
                          <span className="text-slate-500 text-xs font-mono">({r.ip_address})</span>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="text-slate-500 text-[11px]">{r.duration_ms}ms</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              isSuccess
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            exit {r.exit_code}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-3 pb-3 pt-1 border-t border-slate-800/60 bg-[#090d16]">
                          <pre className="font-mono text-[11px] text-slate-300 whitespace-pre-wrap select-text leading-relaxed">
                            {r.output}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
