import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileText,
  Search,
  Filter,
  RefreshCw,
  Download,
  AlertTriangle,
  AlertCircle,
  Info,
  Server as ServerIcon,
  Boxes,
  Radio,
  Clock,
  Layers,
  ChevronRight,
  Copy,
  Check,
  Zap,
  Globe,
  Sliders,
  X
} from 'lucide-react';
import {
  Server,
  FleetLogEntry,
  CentralLogSearchResponse
} from '../types';
import { api } from '../services/api';

interface CentralizedLogsViewProps {
  servers: Server[];
}

export const CentralizedLogsView: React.FC<CentralizedLogsViewProps> = ({ servers }) => {
  // Search parameters
  const [query, setQuery] = useState<string>('');
  const [selectedServerId, setSelectedServerId] = useState<number | undefined>(undefined);
  const [sourceType, setSourceType] = useState<string>('all');
  const [level, setLevel] = useState<string>('all');
  const [limit, setLimit] = useState<number>(150);

  // Auto-refresh interval (seconds, 0 = paused)
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(5);

  // Data state
  const [searchResult, setSearchResult] = useState<CentralLogSearchResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Selected log entry for details drawer
  const [selectedLog, setSelectedLog] = useState<FleetLogEntry | null>(null);
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

  const timerRef = useRef<any>(null);

  const fetchLogs = useCallback(
    async (isBackground = false) => {
      if (!isBackground) setLoading(true);
      else setRefreshing(true);

      try {
        const res = await api.searchCentralLogs({
          query: query.trim() || undefined,
          server_id: selectedServerId,
          source_type: sourceType,
          level: level,
          limit: limit
        });
        setSearchResult(res);
        setError(null);
      } catch (err: any) {
        setError(err?.message || 'Failed to search fleet logs');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [query, selectedServerId, sourceType, level, limit]
  );

  // Initial fetch and on filter changes
  useEffect(() => {
    fetchLogs(false);
  }, [fetchLogs]);

  // Auto-refresh timer
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoRefreshInterval > 0) {
      timerRef.current = setInterval(() => {
        fetchLogs(true);
      }, autoRefreshInterval * 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefreshInterval, fetchLogs]);

  // Export logs to CSV
  const handleExportCSV = () => {
    if (!searchResult || searchResult.logs.length === 0) return;
    const headers = ['Timestamp', 'Host', 'Source Type', 'Source Name', 'Severity', 'Message'];
    const rows = searchResult.logs.map(l => [
      `"${l.timestamp}"`,
      `"${l.server_name}"`,
      `"${l.source_type}"`,
      `"${l.source_name}"`,
      `"${l.level}"`,
      `"${l.message.replace(/"/g, '""')}"`
    ]);
    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fleet-logs-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Copy single log message
  const handleCopyLog = (log: FleetLogEntry) => {
    navigator.clipboard.writeText(
      `[${log.timestamp}] [${log.server_name}] [${log.source_name}] [${log.level}]: ${log.message}`
    );
    setCopiedLogId(log.id);
    setTimeout(() => setCopiedLogId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">Centralized Fleet Log Search</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  REAL-TIME AGGREGATOR
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Single query interface searching Linux syslogs (journalctl), Docker container stdout, and Nginx web servers across your fleet
              </p>
            </div>
          </div>

          {/* Controls: Poll interval + Export + Refresh */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Auto-Refresh Toggle */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
              <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span className="text-[11px]">Stream:</span>
              <select
                value={autoRefreshInterval}
                onChange={e => setAutoRefreshInterval(Number(e.target.value))}
                className="bg-transparent text-slate-200 outline-none cursor-pointer text-xs"
              >
                <option value={3} className="bg-slate-900">3s</option>
                <option value={5} className="bg-slate-900">5s</option>
                <option value={10} className="bg-slate-900">10s</option>
                <option value={0} className="bg-slate-900">Paused</option>
              </select>
            </div>

            {/* Export CSV Button */}
            <button
              onClick={handleExportCSV}
              disabled={!searchResult || searchResult.logs.length === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50"
              title="Export matched logs to CSV"
            >
              <Download className="w-3.5 h-3.5 text-slate-400" />
              <span>Export CSV</span>
            </button>

            {/* Manual Refresh Button */}
            <button
              onClick={() => fetchLogs(false)}
              disabled={refreshing || loading}
              className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Logs Scanned */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Matched Log Entries</span>
            <FileText className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {searchResult?.total_matched ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center gap-2">
            <span>Query time: {searchResult?.duration_ms ?? 0} ms</span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-500 to-blue-500" />
        </div>

        {/* Card 2: Errors & Critical Events */}
        <div
          onClick={() => setLevel(level === 'error' ? 'all' : 'error')}
          className={`bg-slate-900 border rounded-xl p-4 shadow-sm relative overflow-hidden cursor-pointer transition ${
            level === 'error' ? 'border-rose-500/60 bg-rose-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Errors & Critical</span>
            <AlertCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-rose-400">
            {searchResult?.errors_count ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center justify-between">
            <span>Click to filter errors</span>
            {level === 'error' && <span className="text-rose-400 font-semibold">[Active]</span>}
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-rose-500 to-red-500" />
        </div>

        {/* Card 3: Warnings */}
        <div
          onClick={() => setLevel(level === 'warning' ? 'all' : 'warning')}
          className={`bg-slate-900 border rounded-xl p-4 shadow-sm relative overflow-hidden cursor-pointer transition ${
            level === 'warning' ? 'border-amber-500/60 bg-amber-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Warnings</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400">
            {searchResult?.warnings_count ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center justify-between">
            <span>Click to filter warnings</span>
            {level === 'warning' && <span className="text-amber-400 font-semibold">[Active]</span>}
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 to-orange-500" />
        </div>

        {/* Card 4: Active Producers */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Active Log Streams</span>
            <Layers className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {searchResult?.active_sources?.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 truncate">
            {searchResult?.active_sources?.slice(0, 3).join(', ') || 'Connected'}
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500" />
        </div>
      </div>

      {/* Unified Search & Filters Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm space-y-3">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search all fleet logs: error message, exception, status code (e.g. 500, timeout, connection refused)..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-200 outline-none focus:border-cyan-500 font-mono"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-3.5 top-3 text-slate-500 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filter Chips Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Source Type Filter */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] text-slate-400">Source:</span>
              <select
                value={sourceType}
                onChange={e => setSourceType(e.target.value)}
                className="bg-transparent text-slate-200 outline-none cursor-pointer font-medium"
              >
                <option value="all" className="bg-slate-900">All Sources</option>
                <option value="docker" className="bg-slate-900">Docker Containers</option>
                <option value="system" className="bg-slate-900">Linux System (journalctl)</option>
                <option value="nginx" className="bg-slate-900">Nginx Web Server</option>
              </select>
            </div>

            {/* Target Server Filter */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <ServerIcon className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] text-slate-400">Host:</span>
              <select
                value={selectedServerId ?? ''}
                onChange={e => setSelectedServerId(e.target.value ? Number(e.target.value) : undefined)}
                className="bg-transparent text-slate-200 outline-none cursor-pointer font-medium"
              >
                <option value="" className="bg-slate-900">All Servers</option>
                {servers.map(s => (
                  <option key={s.id} value={s.id} className="bg-slate-900">
                    {s.name} ({s.ip_address})
                  </option>
                ))}
              </select>
            </div>

            {/* Severity Level Filter */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <Sliders className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-[11px] text-slate-400">Level:</span>
              <select
                value={level}
                onChange={e => setLevel(e.target.value)}
                className="bg-transparent text-slate-200 outline-none cursor-pointer font-medium"
              >
                <option value="all" className="bg-slate-900">All Levels</option>
                <option value="error" className="bg-slate-900">ERROR & CRITICAL</option>
                <option value="warning" className="bg-slate-900">WARNING</option>
                <option value="info" className="bg-slate-900">INFO</option>
              </select>
            </div>
          </div>

          {/* Limit selector */}
          <div className="flex items-center gap-1.5 text-slate-400 font-mono text-[11px]">
            <span>Limit:</span>
            <select
              value={limit}
              onChange={e => setLimit(Number(e.target.value))}
              className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 outline-none"
            >
              <option value={50}>50</option>
              <option value={150}>150</option>
              <option value={300}>300</option>
              <option value={500}>500</option>
            </select>
          </div>
        </div>
      </div>

      {/* Log Entries Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-xs">
            <thead>
              <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4 w-44">Timestamp</th>
                <th className="py-3 px-4 w-32">Host</th>
                <th className="py-3 px-4 w-36">Source</th>
                <th className="py-3 px-4 w-24">Level</th>
                <th className="py-3 px-4">Message</th>
                <th className="py-3 px-4 text-right w-20">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {!searchResult || searchResult.logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    {loading ? (
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
                        <span>Searching logs across fleet...</span>
                      </div>
                    ) : (
                      'No log entries matched your filter criteria. Try clearing search filters.'
                    )}
                  </td>
                </tr>
              ) : (
                searchResult.logs.map(log => {
                  const isErr = log.level === 'ERROR' || log.level === 'CRITICAL';
                  const isWarn = log.level === 'WARNING';

                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className={`cursor-pointer transition hover:bg-slate-800/50 ${
                        isErr ? 'bg-rose-950/10' : isWarn ? 'bg-amber-950/10' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap text-[11px]">
                        {log.timestamp.replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-4 text-slate-300 font-semibold whitespace-nowrap">
                        {log.server_name}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            log.source_type === 'docker'
                              ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                              : log.source_type === 'nginx'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                          }`}
                        >
                          {log.source_name}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            isErr
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                              : isWarn
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/40'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {log.level}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-200 break-all line-clamp-1 max-w-xl">
                        {log.message}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => handleCopyLog(log)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                          title="Copy log entry"
                        >
                          {copiedLogId === log.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Details Slide-over / Modal */}
      {selectedLog && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-cyan-400" />
                <span className="text-sm font-bold text-white">Log Entry Inspection</span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    selectedLog.level === 'ERROR' || selectedLog.level === 'CRITICAL'
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : selectedLog.level === 'WARNING'
                      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {selectedLog.level}
                </span>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-slate-950 rounded-lg border border-slate-800 font-mono text-xs text-slate-400">
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Host Server:</span>
                <strong className="text-white">{selectedLog.server_name}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Source:</span>
                <strong className="text-cyan-400">{selectedLog.source_name}</strong> ({selectedLog.source_type})
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Timestamp:</span>
                <strong className="text-slate-300">{selectedLog.timestamp}</strong>
              </div>
            </div>

            <div>
              <span className="text-xs font-bold text-slate-300 uppercase font-mono block mb-1">
                Log Message:
              </span>
              <div className="bg-black/90 p-4 rounded-xl border border-slate-800 text-slate-200 font-mono text-xs overflow-auto max-h-72 whitespace-pre-wrap leading-relaxed select-text">
                {selectedLog.message}
              </div>
            </div>

            {selectedLog.raw_data && (
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase font-mono block mb-1">
                  Metadata:
                </span>
                <pre className="bg-slate-950 p-2.5 rounded border border-slate-800 text-[11px] text-slate-400 font-mono">
                  {JSON.stringify(selectedLog.raw_data, null, 2)}
                </pre>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                onClick={() => handleCopyLog(selectedLog)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition flex items-center gap-1.5"
              >
                {copiedLogId === selectedLog.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Full Log</span>
                  </>
                )}
              </button>
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
