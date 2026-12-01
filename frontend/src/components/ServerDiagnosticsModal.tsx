import React, { useState } from 'react';
import {
  X,
  Network,
  Radio,
  Search,
  Route,
  Globe,
  Play,
  RefreshCw,
  Terminal,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { Server, DiagnosticRunResponse } from '../types';
import { api } from '../services/api';

interface ServerDiagnosticsModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerDiagnosticsModal: React.FC<ServerDiagnosticsModalProps> = ({ server, onClose }) => {
  const [diagType, setDiagType] = useState<'ping' | 'dns' | 'traceroute' | 'curl'>('ping');
  const [target, setTarget] = useState('8.8.8.8');
  const [count, setCount] = useState(4);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<DiagnosticRunResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleTabChange = (type: 'ping' | 'dns' | 'traceroute' | 'curl') => {
    setDiagType(type);
    setResult(null);
    setError(null);
    if (type === 'ping') setTarget('8.8.8.8');
    else if (type === 'dns') setTarget('google.com');
    else if (type === 'traceroute') setTarget('1.1.1.1');
    else if (type === 'curl') setTarget('https://www.google.com');
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target.trim()) return;

    setIsRunning(true);
    setError(null);
    setResult(null);

    try {
      const res = await api.runServerDiagnostic(server.id, {
        diag_type: diagType,
        target: target.trim(),
        count
      });
      setResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Diagnostic command failed';
      setError(msg);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full shadow-2xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Network & DNS Diagnostic Suite</h3>
              <p className="text-xs text-slate-400">
                {server.name} ({server.ip_address}) &bull; Run Ping, DNS queries, Traceroutes, and raw Curl probes
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Diagnostic Type Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-800 bg-slate-950/40 flex items-center gap-2">
          <button
            onClick={() => handleTabChange('ping')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              diagType === 'ping'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Ping & Latency</span>
          </button>
          <button
            onClick={() => handleTabChange('dns')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              diagType === 'dns'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>DNS Lookup (dig)</span>
          </button>
          <button
            onClick={() => handleTabChange('traceroute')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              diagType === 'traceroute'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Route className="w-3.5 h-3.5" />
            <span>Traceroute</span>
          </button>
          <button
            onClick={() => handleTabChange('curl')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              diagType === 'curl'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>HTTP / Curl Probe</span>
          </button>
        </div>

        {/* Input Form */}
        <form onSubmit={handleRun} className="p-6 border-b border-slate-800 space-y-4">
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-slate-400 text-xs mb-1 font-medium">
                {diagType === 'ping' ? 'Target Hostname or IP' :
                 diagType === 'dns' ? 'Domain to Resolve' :
                 diagType === 'traceroute' ? 'Target Destination' : 'Target URL'}
              </label>
              <input
                type="text"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="e.g. 8.8.8.8 or google.com"
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
            {diagType === 'ping' && (
              <div className="w-24">
                <label className="block text-slate-400 text-xs mb-1 font-medium">Count</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}
            <div className="self-end">
              <button
                type="submit"
                disabled={isRunning}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition disabled:opacity-50 inline-flex items-center gap-1.5 shadow-sm"
              >
                {isRunning ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Executing...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Run Diagnostic</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
              {error}
            </div>
          )}
        </form>

        {/* Output Terminal Console */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-950/60 font-mono text-xs">
          <div className="flex items-center justify-between text-slate-500 pb-2 border-b border-slate-800 mb-3 text-[11px]">
            <span className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              <span>Console Output</span>
            </span>
            {result && (
              <span className="flex items-center gap-2">
                <span className={result.success ? 'text-emerald-400' : 'text-rose-400'}>
                  {result.success ? 'Success' : 'Failed'}
                </span>
                <span>&bull;</span>
                <span>{result.duration_ms} ms</span>
              </span>
            )}
          </div>

          {result ? (
            <pre className="text-slate-200 whitespace-pre-wrap leading-relaxed text-[11px]">
              {result.output}
            </pre>
          ) : isRunning ? (
            <div className="py-12 text-center text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Running {diagType.toUpperCase()} test on remote server...</span>
            </div>
          ) : (
            <div className="py-12 text-center text-slate-600">
              Select a tool above, enter a target, and click &quot;Run Diagnostic&quot;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
