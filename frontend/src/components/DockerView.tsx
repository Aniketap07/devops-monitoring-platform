import React, { useState } from 'react';
import {
  Boxes,
  Play,
  Square,
  RotateCw,
  FileText,
  Search,
  Server,
  RefreshCw,
  Plus,
  Terminal,
  CheckCircle2,
  AlertCircle,
  Key,
  Lock,
  Sparkles,
  Cloud
} from 'lucide-react';
import { DockerHost, DockerContainer, ContainerLogsResponse, DockerComposeStack } from '../types';
import { api } from '../services/api';
import { ContainerExecModal } from './ContainerExecModal';
import { DeployContainerModal } from './DeployContainerModal';

interface DockerViewProps {
  hosts: DockerHost[];
  selectedHost: DockerHost | null;
  setSelectedHost: (host: DockerHost | null) => void;
  containers: DockerContainer[];
  onRefreshContainers: () => void;
  isRefreshing: boolean;
}

export const DockerView: React.FC<DockerViewProps> = ({
  hosts,
  selectedHost,
  setSelectedHost,
  containers,
  onRefreshContainers,
  isRefreshing
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'exited'>('all');

  // Action states
  const [actingContainerId, setActingContainerId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Logs modal
  const [viewingLogs, setViewingLogs] = useState<ContainerLogsResponse | null>(null);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [activeLogContainerId, setActiveLogContainerId] = useState<string | null>(null);

  // Exec terminal modal
  const [activeExecContainer, setActiveExecContainer] = useState<DockerContainer | null>(null);

  // Deploy container modal
  const [isDeployModalOpen, setIsDeployModalOpen] = useState(false);

  // Compose stacks view
  const [viewMode, setViewMode] = useState<'containers' | 'stacks'>('containers');
  const [stacks, setStacks] = useState<DockerComposeStack[]>([]);
  const [isLoadingStacks, setIsLoadingStacks] = useState(false);

  const loadStacks = async () => {
    setIsLoadingStacks(true);
    try {
      const data = await api.getComposeStacks();
      setStacks(data);
    } catch (e) {
      console.error('Failed to load compose stacks:', e);
    } finally {
      setIsLoadingStacks(false);
    }
  };

  // Quick Connect Modal
  const [isQuickConnectOpen, setIsQuickConnectOpen] = useState(false);
  const [quickName, setQuickName] = useState('aws-ec2');
  const [quickIp, setQuickIp] = useState('');
  const [quickPort, setQuickPort] = useState(22);
  const [quickUsername, setQuickUsername] = useState('ubuntu');
  const [quickAuthType, setQuickAuthType] = useState<'password' | 'key'>('key');
  const [quickCredential, setQuickCredential] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const handleStart = async (c: DockerContainer) => {
    setActingContainerId(c.id);
    setActionMessage(null);
    try {
      const res = await api.startContainer(c.id, c.host_id);
      setActionMessage({ text: res.message });
      onRefreshContainers();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to start container', isError: true });
    } finally {
      setActingContainerId(null);
    }
  };

  const handleStop = async (c: DockerContainer) => {
    setActingContainerId(c.id);
    setActionMessage(null);
    try {
      const res = await api.stopContainer(c.id, c.host_id);
      setActionMessage({ text: res.message });
      onRefreshContainers();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to stop container', isError: true });
    } finally {
      setActingContainerId(null);
    }
  };

  const handleRestart = async (c: DockerContainer) => {
    setActingContainerId(c.id);
    setActionMessage(null);
    try {
      const res = await api.restartContainer(c.id, c.host_id);
      setActionMessage({ text: res.message });
      onRefreshContainers();
    } catch (err: any) {
      setActionMessage({ text: err.message || 'Failed to restart container', isError: true });
    } finally {
      setActingContainerId(null);
    }
  };

  const handleViewLogs = async (c: DockerContainer) => {
    setActiveLogContainerId(c.id);
    setIsLoadingLogs(true);
    try {
      const logsData = await api.getContainerLogs(c.id, c.host_id, 200);
      setViewingLogs(logsData);
    } catch (err: any) {
      alert(`Could not fetch logs: ${err.message}`);
    } finally {
      setIsLoadingLogs(false);
    }
  };

  const handleQuickConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    if (!quickIp.trim() || !quickUsername.trim()) {
      setConnectError('Please provide IP Address and Username.');
      return;
    }

    setIsConnecting(true);
    try {
      const newHost = await api.quickConnectDocker({
        name: quickName.trim() || `server-${quickIp.trim()}`,
        ip_address: quickIp.trim(),
        ssh_port: Number(quickPort),
        username: quickUsername.trim(),
        auth_type: quickAuthType,
        credential: quickCredential.trim() || undefined
      });
      setIsQuickConnectOpen(false);
      setSelectedHost(newHost);
      onRefreshContainers();
      setActionMessage({ text: `Connected to ${newHost.name} - auto-discovered Docker containers!` });
    } catch (err: any) {
      setConnectError(err.message || 'Failed to connect to Docker host.');
    } finally {
      setIsConnecting(false);
    }
  };

  const filteredContainers = containers.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.image.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.host_name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      statusFilter === 'all' ? true : statusFilter === 'running' ? c.status === 'running' : c.status !== 'running';
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Toast Alert Message */}
      {actionMessage && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs transition-all shadow-md ${
            actionMessage.isError
              ? 'bg-rose-950/40 border-rose-500/30 text-rose-300'
              : 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {actionMessage.isError ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button
            onClick={() => setActionMessage(null)}
            className="text-[11px] opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Control Bar: Host Selector, Search & Quick Connect */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {/* Host Filter Dropdown */}
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
            <Server className="w-3.5 h-3.5 text-blue-400" />
            <span className="text-slate-400">View:</span>
            <select
              value={selectedHost ? selectedHost.id : 'all'}
              onChange={(e) => {
                if (e.target.value === 'all') {
                  setSelectedHost(null);
                } else {
                  const h = hosts.find((item) => item.id === Number(e.target.value));
                  if (h) setSelectedHost(h);
                }
              }}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900 text-white">
                🌐 All Connected Servers (Unified Fleet)
              </option>
              {hosts.map((h) => (
                <option key={h.id} value={h.id} className="bg-slate-900 text-white">
                  {h.name} {h.is_local ? '(Local Engine)' : '(Remote EC2/Linux)'}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Connect Button */}
          <button
            onClick={() => setIsQuickConnectOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-200" />
            <span>Connect Server Docker</span>
          </button>

          {/* Deploy Container Button */}
          <button
            onClick={() => setIsDeployModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Deploy Container</span>
          </button>

          {/* Stacks Toggle Button */}
          <button
            onClick={() => {
              const nextMode = viewMode === 'containers' ? 'stacks' : 'containers';
              setViewMode(nextMode);
              if (nextMode === 'stacks') loadStacks();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
              viewMode === 'stacks'
                ? 'bg-purple-600/20 border-purple-500 text-purple-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>{viewMode === 'stacks' ? 'View Containers' : 'Compose Stacks'}</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search container, image, or host..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-slate-900 border border-slate-800 text-slate-300 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-blue-500"
          >
            <option value="all">All States</option>
            <option value="running">Running</option>
            <option value="exited">Stopped</option>
          </select>

          <button
            onClick={onRefreshContainers}
            disabled={isRefreshing}
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white transition disabled:opacity-50"
            title="Refresh containers"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Containers or Compose Stacks View */}
      {viewMode === 'stacks' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Boxes className="w-4 h-4 text-purple-400" />
                <span>Docker Compose Stacks</span>
              </h3>
              <p className="text-xs text-slate-400">Multi-container stacks detected via Docker compose labels</p>
            </div>
            <button
              onClick={loadStacks}
              disabled={isLoadingStacks}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingStacks ? 'animate-spin text-purple-400' : ''}`} />
              <span>Refresh Stacks</span>
            </button>
          </div>

          {isLoadingStacks ? (
            <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
              <RefreshCw className="w-5 h-5 animate-spin text-purple-400" />
              <span>Scanning Docker Compose labels...</span>
            </div>
          ) : stacks.length === 0 ? (
            <div className="py-14 text-center text-slate-500 text-xs font-mono">
              No multi-container Compose projects detected on connected hosts.
              Containers deployed with docker-compose will automatically appear here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {stacks.map((stack) => (
                <div key={`${stack.host_id}-${stack.name}`} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-purple-600/20 border border-purple-500/30 flex items-center justify-center text-purple-400 font-bold text-xs">
                        {stack.name.charAt(0).toUpperCase()}
                      </div>
                      <span className="font-semibold text-white text-sm font-mono">{stack.name}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 font-medium">
                      {stack.service_count} Services
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <Cloud className="w-3.5 h-3.5 text-blue-400" />
                    <span>Host: {stack.host_name}</span>
                  </div>

                  <div>
                    <span className="text-[11px] text-slate-500 block mb-1">Services in stack:</span>
                    <div className="flex flex-wrap gap-1">
                      {stack.services.map((svc) => (
                        <span key={svc} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300 font-mono text-[11px]">
                          {svc}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      /* Containers Table */
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
              <tr>
                <th className="py-3 px-5 font-medium">Container Name</th>
                <th className="py-3 px-5 font-medium">Host / Server Node</th>
                <th className="py-3 px-5 font-medium">Image</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium">Port Mappings</th>
                <th className="py-3 px-5 font-medium text-right">Lifecycle Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filteredContainers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-6 text-center">
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-950/40 border border-amber-800/50 text-amber-400 flex items-center justify-center mx-auto">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <div className="text-sm font-semibold text-white">Docker Daemon Unreachable or No Containers Running</div>
                      <p className="text-xs text-slate-400">
                        No containers detected on the selected host. If running locally, verify that Docker Desktop or the <code className="text-slate-300 bg-slate-950 px-1 py-0.5 rounded font-mono">dockerd</code> daemon is active and responsive.
                      </p>
                      <div className="pt-2 flex items-center justify-center gap-2">
                        <button
                          onClick={onRefreshContainers}
                          disabled={isRefreshing}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                          <span>Retry Docker Connection</span>
                        </button>
                        <button
                          onClick={() => setIsDeployModalOpen(true)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Deploy Container</span>
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredContainers.map((container) => {
                  const isRunning = container.status === 'running';
                  const isActing = actingContainerId === container.id;

                  return (
                    <tr key={`${container.host_id}-${container.id}`} className="hover:bg-slate-800/40 transition">
                      {/* Name */}
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-white flex items-center gap-2">
                          <Boxes className="w-4 h-4 text-cyan-400" />
                          <span>{container.name}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          ID: {container.id.substring(0, 12)}
                        </div>
                      </td>

                      {/* Server Host Node */}
                      <td className="py-3.5 px-5">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-blue-950/50 border border-blue-800/60 text-blue-300 font-mono text-[11px]">
                          <Cloud className="w-3 h-3 text-blue-400" />
                          <span>{container.host_name}</span>
                        </span>
                      </td>

                      {/* Image */}
                      <td className="py-3.5 px-5 font-mono text-[11px] text-slate-300 max-w-[180px] truncate">
                        {container.image}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                            isRunning
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isRunning ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                            }`}
                          />
                          {container.status}
                        </span>
                      </td>

                      {/* Ports */}
                      <td className="py-3.5 px-5 font-mono text-[11px] text-slate-400">
                        {container.ports.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {container.ports.map((p, idx) => (
                              <span key={idx} className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800">
                                {p}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span>—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-5 text-right space-x-1.5">
                        {isRunning ? (
                          <button
                            onClick={() => handleStop(container)}
                            disabled={isActing}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-rose-400 border border-slate-700 text-[11px] font-medium transition disabled:opacity-50 inline-flex items-center gap-1"
                            title="Stop Container"
                          >
                            <Square className="w-3 h-3 fill-rose-400/20" />
                            <span>Stop</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleStart(container)}
                            disabled={isActing}
                            className="px-2.5 py-1 rounded bg-emerald-950/40 hover:bg-emerald-900/60 text-emerald-400 border border-emerald-800 text-[11px] font-medium transition disabled:opacity-50 inline-flex items-center gap-1"
                            title="Start Container"
                          >
                            <Play className="w-3 h-3 fill-emerald-400/20" />
                            <span>Start</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleRestart(container)}
                          disabled={isActing}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[11px] font-medium transition disabled:opacity-50 inline-flex items-center gap-1"
                          title="Restart Container"
                        >
                          <RotateCw className={`w-3 h-3 ${isActing ? 'animate-spin text-blue-400' : ''}`} />
                          <span>Restart</span>
                        </button>

                        <button
                          onClick={() => handleViewLogs(container)}
                          disabled={isLoadingLogs && activeLogContainerId === container.id}
                          className="px-2.5 py-1 rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-[11px] font-medium transition inline-flex items-center gap-1"
                          title="View Live Logs"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Logs</span>
                        </button>

                        {isRunning && (
                          <button
                            onClick={() => setActiveExecContainer(container)}
                            className="px-2.5 py-1 rounded bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-400 border border-cyan-500/30 text-[11px] font-medium transition inline-flex items-center gap-1"
                            title="Interactive Exec Shell"
                          >
                            <Terminal className="w-3 h-3" />
                            <span>Exec</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Container Logs Viewer Modal */}
      {viewingLogs && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full h-[650px] flex flex-col p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Terminal className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-semibold text-white">Container Logs: {viewingLogs.container_name}</h3>
                  <p className="text-[11px] text-slate-500 font-mono">ID: {viewingLogs.container_id}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const c = containers.find((item) => item.id === viewingLogs.container_id);
                    if (c) handleViewLogs(c);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
                <button
                  onClick={() => setViewingLogs(null)}
                  className="text-slate-400 hover:text-white text-xs font-mono px-2 py-1"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 bg-black/90 border border-slate-800 rounded-lg p-4 font-mono text-[11px] text-emerald-400/90 overflow-y-auto leading-relaxed whitespace-pre-wrap select-text">
              {viewingLogs.logs || 'No output recorded for this container.'}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>Streamed via secure Docker execution</span>
              <button
                onClick={() => setViewingLogs(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Connect Server Modal */}
      {isQuickConnectOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <h3 className="text-base font-semibold text-white">Auto-Discover Server Docker</h3>
              </div>
              <button
                onClick={() => setIsQuickConnectOpen(false)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Enter your Linux / AWS server details below. DevOpsHub will connect over SSH and automatically discover all running and stopped Docker containers.
            </p>

            {connectError && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{connectError}</span>
              </div>
            )}

            <form onSubmit={handleQuickConnect} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Server Name / Label *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. aws-production"
                    value={quickName}
                    onChange={(e) => setQuickName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Server IP Address *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 65.2.73.181"
                    value={quickIp}
                    onChange={(e) => setQuickIp(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-slate-300 font-medium mb-1">SSH Username *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ubuntu, ec2-user, root"
                    value={quickUsername}
                    onChange={(e) => setQuickUsername(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">SSH Port</label>
                  <input
                    type="number"
                    value={quickPort}
                    onChange={(e) => setQuickPort(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1.5">Authentication Method</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickAuthType('key')}
                    className={`py-2 px-3 rounded-lg border text-center font-medium transition flex items-center justify-center gap-2 ${
                      quickAuthType === 'key'
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>SSH Private Key (.pem)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickAuthType('password')}
                    className={`py-2 px-3 rounded-lg border text-center font-medium transition flex items-center justify-center gap-2 ${
                      quickAuthType === 'password'
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Password</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  {quickAuthType === 'key' ? 'Paste SSH Private Key Content' : 'SSH Password'}
                </label>
                {quickAuthType === 'key' ? (
                  <textarea
                    rows={4}
                    placeholder="-----BEGIN RSA PRIVATE KEY-----..."
                    value={quickCredential}
                    onChange={(e) => setQuickCredential(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono text-[11px]"
                  />
                ) : (
                  <input
                    type="password"
                    placeholder="Enter password..."
                    value={quickCredential}
                    onChange={(e) => setQuickCredential(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
                  />
                )}
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuickConnectOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isConnecting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isConnecting ? 'Discovering...' : 'Auto-Discover Containers'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Interactive Container Exec Terminal Modal */}
      {activeExecContainer && (
        <ContainerExecModal
          container={activeExecContainer}
          onClose={() => setActiveExecContainer(null)}
        />
      )}

      {/* Deploy Container Modal */}
      {isDeployModalOpen && (
        <DeployContainerModal
          hosts={hosts}
          defaultHostId={selectedHost ? selectedHost.id : undefined}
          onClose={() => setIsDeployModalOpen(false)}
          onSuccess={() => {
            onRefreshContainers();
            setActionMessage({ text: 'Container deployed successfully!' });
          }}
        />
      )}
    </div>
  );
};
