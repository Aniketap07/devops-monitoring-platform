import React, { useState, useEffect } from 'react';
import { Server } from '../types';
import { api } from '../services/api';
import { FileText, RefreshCw, X, AlertCircle, Search, Download } from 'lucide-react';

interface ServerLogsModalProps {
  server: Server;
  onClose: () => void;
}

const COMMON_LOG_PRESETS = [
  { label: 'System Syslog', path: '/var/log/syslog' },
  { label: 'SSH & Auth Log', path: '/var/log/auth.log' },
  { label: 'Nginx Access Log', path: '/var/log/nginx/access.log' },
  { label: 'Nginx Error Log', path: '/var/log/nginx/error.log' },
  { label: 'Package Dpkg Log', path: '/var/log/dpkg.log' },
  { label: 'Kernel Messages', path: '/var/log/dmesg' },
  { label: 'Nginx Config', path: '/etc/nginx/nginx.conf' },
  { label: 'Network Hosts', path: '/etc/hosts' }
];

export const ServerLogsModal: React.FC<ServerLogsModalProps> = ({ server, onClose }) => {
  const [filePath, setFilePath] = useState('/var/log/syslog');
  const [lines, setLines] = useState(150);
  const [logContent, setLogContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  const fetchLog = async (path: string, numLines: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.getServerLogs(server.id, path, numLines);
      if (res.error) {
        setError(res.error);
        setLogContent('');
      } else {
        setLogContent(res.content || '(File is empty)');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch remote log file.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchLog(filePath, lines);
  }, [server.id, filePath, lines]);

  const filteredLines = logContent
    .split('\n')
    .filter((line) => !filterText.trim() || line.toLowerCase().includes(filterText.toLowerCase()))
    .join('\n');

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-5xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Remote File & Log Viewer</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.name} ({server.ip_address})
                </span>
              </div>
              <p className="text-xs text-slate-400">Tail and inspect system logs and configurations in real time</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchLog(filePath, lines)}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh logs"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-emerald-400' : ''}`} />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preset Pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] text-slate-500 mr-1">Presets:</span>
          {COMMON_LOG_PRESETS.map((p) => (
            <button
              key={p.path}
              onClick={() => setFilePath(p.path)}
              className={`px-2 py-1 rounded text-[10px] font-mono border transition ${
                filePath === p.path
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Inputs Bar */}
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-6">
            <input
              type="text"
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              placeholder="e.g. /var/log/syslog or /etc/nginx/nginx.conf"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="col-span-2">
            <select
              value={lines}
              onChange={(e) => setLines(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 text-slate-300 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-emerald-500 font-mono"
            >
              <option value={50}>Tail 50 lines</option>
              <option value={100}>Tail 100 lines</option>
              <option value={200}>Tail 200 lines</option>
              <option value={500}>Tail 500 lines</option>
            </select>
          </div>

          <div className="col-span-4 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search in log output..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        {/* Error Notification */}
        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Log Viewer Content */}
        <div className="flex-1 bg-[#090d16] border border-slate-800 rounded-lg p-4 font-mono text-[11px] text-slate-300 overflow-auto whitespace-pre leading-relaxed select-text">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-500">
              <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
              <span>Streaming remote log lines...</span>
            </div>
          ) : (
            filteredLines || 'No matching log entries found.'
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono border-t border-slate-800 pt-2">
          <span>Path: {filePath}</span>
          <span>Showing {filteredLines.split('\n').filter(Boolean).length} lines</span>
        </div>
      </div>
    </div>
  );
};
