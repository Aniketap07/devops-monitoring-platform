import React, { useState } from 'react';
import {
  X,
  Database,
  Zap,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Play,
  Cpu,
  HardDrive,
  Users,
  Clock,
  Terminal
} from 'lucide-react';
import { Server, DbInspectResponse } from '../types';
import { api } from '../services/api';

interface ServerDatabaseModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerDatabaseModal: React.FC<ServerDatabaseModalProps> = ({ server, onClose }) => {
  const [dbType, setDbType] = useState<'redis' | 'postgres' | 'mysql'>('redis');
  const [host, setHost] = useState('127.0.0.1');
  const [port, setPort] = useState<number>(6379);
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<DbInspectResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDbTypeChange = (type: 'redis' | 'postgres' | 'mysql') => {
    setDbType(type);
    setResult(null);
    setError(null);
    if (type === 'redis') {
      setPort(6379);
      setUsername('');
    } else if (type === 'postgres') {
      setPort(5432);
      setUsername('postgres');
    } else if (type === 'mysql') {
      setPort(3306);
      setUsername('root');
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await api.inspectServerDatabase(server.id, {
        db_type: dbType,
        host: host.trim(),
        port: Number(port),
        username: username.trim() || undefined,
        password: password.trim() || undefined
      });
      setResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database inspection failed';
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full shadow-2xl flex flex-col overflow-hidden max-h-[85vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Database Quick Inspector</h3>
              <p className="text-xs text-slate-400">
                {server.name} ({server.ip_address}) &bull; Health, version, active connections, and memory usage
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Engine Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-800 bg-slate-950/40 flex items-center gap-2">
          <button
            onClick={() => handleDbTypeChange('redis')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              dbType === 'redis'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Redis</span>
          </button>
          <button
            onClick={() => handleDbTypeChange('postgres')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              dbType === 'postgres'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>PostgreSQL</span>
          </button>
          <button
            onClick={() => handleDbTypeChange('mysql')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              dbType === 'mysql'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>MySQL</span>
          </button>
        </div>

        {/* Connection Form */}
        <form onSubmit={handleInspect} className="p-6 border-b border-slate-800 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Host / Bind IP</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-500"
                required
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Port</label>
              <input
                type="number"
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-500"
                required
              />
            </div>
            {dbType !== 'redis' && (
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Username</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            )}
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Password (optional)</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Database password"
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isLoading}
              className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition disabled:opacity-50 inline-flex items-center gap-1.5 shadow-sm"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Inspecting {dbType.toUpperCase()}...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Inspect Database</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
              {error}
            </div>
          )}
        </form>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {result ? (
            <>
              {/* Stat Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">Status</div>
                  <div className="flex items-center gap-1.5 font-bold font-mono">
                    {result.success ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-400">ONLINE</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-rose-400" />
                        <span className="text-rose-400">UNREACHABLE</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">Engine Version</div>
                  <div className="font-bold font-mono text-white truncate">
                    {result.version || 'Unknown'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">Active Connections</div>
                  <div className="font-bold font-mono text-white">
                    {result.active_connections !== null && result.active_connections !== undefined
                      ? result.active_connections
                      : '--'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">Memory / Storage</div>
                  <div className="font-bold font-mono text-amber-400 truncate">
                    {result.storage_usage || '--'}
                  </div>
                </div>
              </div>

              {/* Raw Details Console */}
              {result.raw_details && (
                <div className="space-y-1.5 font-mono text-xs">
                  <div className="text-slate-500 text-[11px] flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-amber-400" />
                    <span>Diagnostics Log</span>
                  </div>
                  <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap text-[10px]">
                    {result.raw_details}
                  </pre>
                </div>
              )}
            </>
          ) : isLoading ? (
            <div className="py-16 text-center text-slate-500 flex items-center justify-center gap-2 text-xs">
              <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
              <span>Querying database engine over SSH...</span>
            </div>
          ) : (
            <div className="py-16 text-center text-slate-600 text-xs">
              Configure parameters above and click &quot;Inspect Database&quot;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
