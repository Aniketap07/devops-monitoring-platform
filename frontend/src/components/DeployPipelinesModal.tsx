import React, { useState, useEffect } from 'react';
import { Server, DeployPipelineItem, DeployRunResponse } from '../types';
import { api } from '../services/api';
import {
  GitBranch,
  Play,
  Plus,
  RefreshCw,
  X,
  Trash2,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  Terminal,
  ExternalLink,
  Layers
} from 'lucide-react';

interface DeployPipelinesModalProps {
  servers: Server[];
  onClose: () => void;
}

export const DeployPipelinesModal: React.FC<DeployPipelinesModalProps> = ({ servers, onClose }) => {
  const [pipelines, setPipelines] = useState<DeployPipelineItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New Pipeline form
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedServerId, setSelectedServerId] = useState<number>(servers[0]?.id || 1);
  const [name, setName] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [targetDir, setTargetDir] = useState('/var/www/my-app');
  const [deployScript, setDeployScript] = useState('git pull origin main && docker compose up -d --build');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Deploy execution
  const [runningPipelineId, setRunningPipelineId] = useState<number | null>(null);
  const [runLog, setRunLog] = useState<{ pipelineName: string; res: DeployRunResponse } | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const fetchPipelines = async () => {
    setIsLoading(true);
    try {
      const data = await api.getDeployPipelines();
      setPipelines(data);
    } catch (err: any) {
      setError(err.message || 'Failed to list pipelines');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPipelines();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !repoUrl.trim()) return;

    setIsSubmitting(true);
    try {
      await api.createDeployPipeline({
        server_id: selectedServerId,
        name: name.trim(),
        repo_url: repoUrl.trim(),
        branch: branch.trim() || 'main',
        target_dir: targetDir.trim() || '/var/www/app',
        deploy_script: deployScript.trim()
      });
      setIsAddOpen(false);
      setName('');
      setRepoUrl('');
      await fetchPipelines();
    } catch (err: any) {
      alert(`Create failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunNow = async (p: DeployPipelineItem) => {
    setRunningPipelineId(p.id);
    setRunLog(null);
    try {
      const res = await api.runDeployPipeline(p.id);
      setRunLog({ pipelineName: p.name, res });
      await fetchPipelines();
    } catch (err: any) {
      alert(`Deployment failed: ${err.message}`);
    } finally {
      setRunningPipelineId(null);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this deployment pipeline?')) return;
    try {
      await api.deleteDeployPipeline(id);
      await fetchPipelines();
    } catch (err: any) {
      alert(`Delete failed: ${err.message}`);
    }
  };

  const copyWebhookUrl = (token: string) => {
    const url = `${window.location.origin}/api/deploy/webhook/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 3000);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-5xl w-full h-[780px] flex flex-col p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <GitBranch className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">CI/CD Pipelines & Git Webhook Deployer</h3>
              <p className="text-xs text-slate-400">Automate code deployments from GitHub/GitLab pushes or trigger one-click builds</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsAddOpen(!isAddOpen)}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Pipeline</span>
            </button>
            <button
              onClick={fetchPipelines}
              disabled={isLoading}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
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

        {/* Add Pipeline Drawer */}
        {isAddOpen && (
          <form onSubmit={handleCreate} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
            <div className="font-semibold text-white">Create New CI/CD Pipeline</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Pipeline Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. backend-production"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Target Server Node *</label>
                <select
                  value={selectedServerId}
                  onChange={(e) => setSelectedServerId(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200"
                >
                  {servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.ip_address})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1">Git Repository URL *</label>
                <input
                  type="text"
                  required
                  placeholder="https://github.com/owner/repo.git"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Target Directory on Server</label>
                <input
                  type="text"
                  value={targetDir}
                  onChange={(e) => setTargetDir(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono text-[11px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">Deployment Script *</label>
              <textarea
                rows={2}
                value={deployScript}
                onChange={(e) => setDeployScript(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded px-3 py-1.5 text-slate-200 font-mono text-[11px]"
              />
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
                disabled={isSubmitting}
                className="px-4 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium disabled:opacity-50"
              >
                {isSubmitting ? 'Saving...' : 'Create Pipeline'}
              </button>
            </div>
          </form>
        )}

        {/* Pipelines List */}
        <div className="flex-1 bg-slate-950/70 border border-slate-800 rounded-lg overflow-y-auto divide-y divide-slate-800/60 text-xs">
          {isLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
              <span>Loading pipelines...</span>
            </div>
          ) : pipelines.length === 0 ? (
            <div className="py-20 text-center text-slate-500 font-mono">
              No CI/CD pipelines configured. Click &quot;New Pipeline&quot; above to connect a Git repository.
            </div>
          ) : (
            pipelines.map((p) => {
              const isRunning = runningPipelineId === p.id;
              const isSuccess = p.last_status === 'success';
              const isFailed = p.last_status === 'failed';
              const isCopied = copiedToken === p.webhook_token;

              return (
                <div key={p.id} className="p-4 space-y-2.5 hover:bg-slate-800/30 transition">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white text-sm">{p.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                          isSuccess
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : isFailed
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        {p.last_status.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRunNow(p)}
                        disabled={isRunning}
                        className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs flex items-center gap-1.5 transition disabled:opacity-50"
                      >
                        {isRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{isRunning ? 'Deploying...' : 'Deploy Now'}</span>
                      </button>
                      <button
                        onClick={() => handleDelete(p.id)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 transition"
                        title="Delete pipeline"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-400">
                    <div>Repo: <span className="text-slate-300">{p.repo_url}</span> ({p.branch})</div>
                    <div>Target: <span className="text-slate-300">{p.target_dir}</span></div>
                  </div>

                  {/* Webhook URL bar */}
                  <div className="flex items-center gap-2 p-2 rounded bg-slate-900 border border-slate-800/80 text-[11px] font-mono text-slate-400">
                    <span className="text-slate-500 shrink-0">Webhook URL:</span>
                    <span className="truncate flex-1 text-blue-300">
                      {window.location.origin}/api/deploy/webhook/{p.webhook_token}
                    </span>
                    <button
                      onClick={() => copyWebhookUrl(p.webhook_token)}
                      className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] flex items-center gap-1 shrink-0 transition"
                    >
                      {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Deploy Output Log Drawer */}
        {runLog && (
          <div className="p-3.5 bg-[#090d16] border border-slate-800 rounded-lg text-xs space-y-1.5 select-text">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5 font-mono text-[11px]">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                Build Output for &apos;{runLog.pipelineName}&apos; ({runLog.res.duration_ms}ms, exit {runLog.res.exit_code}):
              </span>
              <button onClick={() => setRunLog(null)} className="text-slate-500 hover:text-white text-xs">
                ✕
              </button>
            </div>
            <pre className="font-mono text-[11px] text-slate-300 whitespace-pre-wrap max-h-36 overflow-y-auto leading-relaxed">
              {runLog.res.log}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
