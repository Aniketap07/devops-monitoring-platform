import React, { useState } from 'react';
import { Plus, X, Boxes, AlertCircle, RefreshCw, Layers } from 'lucide-react';
import { DockerHost } from '../types';
import { api } from '../services/api';

interface DeployContainerModalProps {
  hosts: DockerHost[];
  defaultHostId?: number;
  onClose: () => void;
  onSuccess: () => void;
}

const PRESET_IMAGES = [
  { label: 'Nginx Alpine', image: 'nginx:alpine', defaultPort: '8080:80' },
  { label: 'Redis Alpine', image: 'redis:alpine', defaultPort: '6379:6379' },
  { label: 'PostgreSQL 16', image: 'postgres:16-alpine', defaultPort: '5432:5432' },
  { label: 'Node 20', image: 'node:20-alpine', defaultPort: '3000:3000' },
  { label: 'Python 3.11', image: 'python:3.11-alpine', defaultPort: '8000:8000' }
];

export const DeployContainerModal: React.FC<DeployContainerModalProps> = ({
  hosts,
  defaultHostId,
  onClose,
  onSuccess
}) => {
  const [selectedHostId, setSelectedHostId] = useState<number>(
    defaultHostId || (hosts.length > 0 ? hosts[0].id : 1)
  );
  const [image, setImage] = useState('nginx:alpine');
  const [name, setName] = useState('');
  const [portInput, setPortInput] = useState('8080:80');
  const [envInput, setEnvInput] = useState('');
  const [volumeInput, setVolumeInput] = useState('');
  const [restartPolicy, setRestartPolicy] = useState('unless-stopped');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!image.trim()) {
      setError('Please provide a Docker image name.');
      return;
    }

    setIsSubmitting(true);
    try {
      const ports = portInput
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const envVars = envInput
        .split('\n')
        .map((e) => e.trim())
        .filter(Boolean);
      const volumes = volumeInput
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean);

      await api.deployContainer({
        host_id: selectedHostId,
        image: image.trim(),
        name: name.trim() || undefined,
        ports,
        env_vars: envVars,
        volumes,
        restart_policy: restartPolicy
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to deploy container.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-cyan-600/20 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Boxes className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Deploy New Container</h3>
              <p className="text-xs text-slate-400">Launch a Docker container to local or remote Linux nodes</p>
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

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* Target Host */}
          <div>
            <label className="block text-slate-300 font-medium mb-1">Target Host / Server *</label>
            <select
              value={selectedHostId}
              onChange={(e) => setSelectedHostId(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
            >
              {hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} {h.is_local ? '(Local Host)' : '(Remote EC2/Linux)'}
                </option>
              ))}
            </select>
          </div>

          {/* Preset Image Pills */}
          <div>
            <label className="block text-slate-400 font-medium mb-1">Quick Image Presets</label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_IMAGES.map((preset) => (
                <button
                  type="button"
                  key={preset.image}
                  onClick={() => {
                    setImage(preset.image);
                    setPortInput(preset.defaultPort);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-mono border transition ${
                    image === preset.image
                      ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Image & Container Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">Image Name / Tag *</label>
              <input
                type="text"
                required
                placeholder="e.g. nginx:alpine"
                value={image}
                onChange={(e) => setImage(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">Container Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. web-app-prod"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
          </div>

          {/* Port Mappings & Restart Policy */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-medium mb-1">Port Mappings (host:container)</label>
              <input
                type="text"
                placeholder="e.g. 8080:80, 8443:443"
                value={portInput}
                onChange={(e) => setPortInput(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-medium mb-1">Restart Policy</label>
              <select
                value={restartPolicy}
                onChange={(e) => setRestartPolicy(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="unless-stopped">Unless Stopped (Recommended)</option>
                <option value="always">Always</option>
                <option value="on-failure">On Failure</option>
                <option value="no">No</option>
              </select>
            </div>
          </div>

          {/* Env Vars */}
          <div>
            <label className="block text-slate-300 font-medium mb-1">Environment Variables (One per line: KEY=VALUE)</label>
            <textarea
              rows={2}
              placeholder="NODE_ENV=production&#10;PORT=3000"
              value={envInput}
              onChange={(e) => setEnvInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono text-[11px]"
            />
          </div>

          {/* Volumes */}
          <div>
            <label className="block text-slate-300 font-medium mb-1">Volume Mounts (One per line: /host:/container)</label>
            <textarea
              rows={2}
              placeholder="/var/data:/data"
              value={volumeInput}
              onChange={(e) => setVolumeInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500 font-mono text-[11px]"
            />
          </div>

          {/* Buttons */}
          <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1.5"
            >
              {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? 'Deploying...' : 'Deploy Container'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
