import React, { useState, useEffect } from 'react';
import { Server, BackupRecordItem } from '../types';
import { api } from '../services/api';
import { formatISTDateTime } from '../utils/timeUtils';
import {
  Archive,
  Plus,
  RefreshCw,
  X,
  Trash2,
  Download,
  AlertCircle,
  CheckCircle2,
  HardDrive
} from 'lucide-react';

interface ServerBackupModalProps {
  server: Server;
  onClose: () => void;
}

export const ServerBackupModal: React.FC<ServerBackupModalProps> = ({ server, onClose }) => {
  const [backups, setBackups] = useState<BackupRecordItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New Backup form
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [name, setName] = useState('nginx-config');
  const [sourcePath, setSourcePath] = useState('/etc/nginx');
  const [backupType, setBackupType] = useState('directory');
  const [isCreating, setIsCreating] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fetchBackups = async () => {
    setIsLoading(true);
    try {
      const data = await api.getServerBackups(server.id);
      setBackups(data);
    } catch (err: any) {
      setError(err.message || 'Failed to list backups');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBackups();
  }, [server.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !sourcePath.trim()) return;

    setIsCreating(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.createServerBackup(server.id, {
        name: name.trim(),
        source_path: sourcePath.trim(),
        backup_type: backupType
      });
      setSuccessMsg(`Backup archive '${res.name}' created successfully (${formatSize(res.size_bytes)}).`);
      setIsAddOpen(false);
      await fetchBackups();
    } catch (err: any) {
      setError(err.message || 'Backup creation failed');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (backupId: number) => {
    if (!confirm('Permanently delete this backup archive?')) return;
    try {
      await api.deleteServerBackup(server.id, backupId);
      await fetchBackups();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[750px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-teal-600/20 border border-teal-500/30 flex items-center justify-center text-teal-400">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Server Directory & Database Backup Manager</h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {server.name} ({server.ip_address})
                </span>
              </div>
              <p className="text-xs text-slate-400">Create compressed `.tar.gz` archives of directories & configuration files</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAddOpen(!isAddOpen)}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-medium text-xs flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Backup</span>
            </button>
            <button
              onClick={fetchBackups}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-teal-400' : ''}`} />
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xs font-mono">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Create Backup Form */}
        {isAddOpen && (
          <form onSubmit={handleCreate} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
            <div className="font-semibold text-white">Archive Directory or Configuration</div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Archive Name Label *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. nginx-configs"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Source Path on Server *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. /etc/nginx or /var/www"
                  value={sourcePath}
                  onChange={(e) => setSourcePath(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Backup Type</label>
                <select
                  value={backupType}
                  onChange={(e) => setBackupType(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200"
                >
                  <option value="directory">Directory Archive</option>
                  <option value="postgres">PostgreSQL Dump</option>
                  <option value="mysql">MySQL Dump</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="px-3 py-1 rounded bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="px-4 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white font-medium disabled:opacity-50 flex items-center gap-1.5"
              >
                {isCreating && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isCreating ? 'Archiving...' : 'Start Backup'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Backups List */}
        <div className="flex-1 bg-slate-950/70 border border-slate-800 rounded-lg overflow-y-auto divide-y divide-slate-800/60 text-xs">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin text-teal-400" />
              <span>Scanning backup archives...</span>
            </div>
          ) : backups.length === 0 ? (
            <div className="py-20 text-center text-slate-500 font-mono">
              No backups created yet. Click &quot;Create Backup&quot; above to archive a directory or database.
            </div>
          ) : (
            backups.map((b) => (
              <div key={b.id} className="p-4 flex items-center justify-between hover:bg-slate-800/30 transition">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white font-mono">{b.name}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-900 border border-slate-800 text-teal-300">
                      {formatSize(b.size_bytes)}
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      {formatISTDateTime(b.created_at)} IST
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Source: <span className="text-slate-300">{b.source_path}</span> →{' '}
                    <span className="text-slate-500">{b.archive_path}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <a
                    href={`/api/servers/${server.id}/files/download?path=${encodeURIComponent(b.archive_path)}`}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs flex items-center gap-1.5 transition"
                    title="Download archive"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                  <button
                    onClick={() => handleDelete(b.id)}
                    className="p-1 rounded text-slate-500 hover:text-rose-400 transition"
                    title="Delete backup"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
