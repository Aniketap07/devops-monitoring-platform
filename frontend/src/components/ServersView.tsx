import React, { useState } from 'react';
import {
  Server as ServerIcon,
  Plus,
  Search,
  Key,
  Lock,
  Edit2,
  Trash2,
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Cpu,
  HardDrive,
  Info,
  Clock,
  Terminal,
  Cog,
  FileText,
  FolderOpen,
  Shield,
  Archive,
  GitBranch,
  Layers,
  Radio,
  Package,
  Network,
  Database,
  ChevronDown,
  Sliders
} from 'lucide-react';
import {
  Server,
  ServerCreateInput,
  ServerUpdateInput,
  ServerMetrics,
  ConnectionTestResult
} from '../types';
import { api } from '../services/api';
import { formatISTTime } from '../utils/timeUtils';
import { ServerServicesModal } from './ServerServicesModal';
import { ServerLogsModal } from './ServerLogsModal';
import { BatchExecModal } from './BatchExecModal';
import { ServerFileManagerModal } from './ServerFileManagerModal';
import { ServerFirewallModal } from './ServerFirewallModal';
import { ServerCronModal } from './ServerCronModal';
import { SSLTrackerModal } from './SSLTrackerModal';
import { DeployPipelinesModal } from './DeployPipelinesModal';
import { ServerBackupModal } from './ServerBackupModal';
import { AppStoreModal } from './AppStoreModal';
import { ServerProcessesModal } from './ServerProcessesModal';
import { ServerPackagesModal } from './ServerPackagesModal';
import { ServerDiagnosticsModal } from './ServerDiagnosticsModal';
import { ServerDatabaseModal } from './ServerDatabaseModal';

interface ServersViewProps {
  servers: Server[];
  onRefresh: () => void;
  onOpenMetrics: (server: Server) => void;
  onOpenTerminal: (server: Server) => void;
  onNavigateToNetwork?: (serverId: number) => void;
  onTestConnection: (id: number) => Promise<ConnectionTestResult | null>;
  testingServerId: number | null;
}

export const ServersView: React.FC<ServersViewProps> = ({
  servers,
  onRefresh,
  onOpenMetrics,
  onOpenTerminal,
  onNavigateToNetwork,
  onTestConnection,
  testingServerId
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');

  // Modals state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<Server | null>(null);
  const [deletingServer, setDeletingServer] = useState<Server | null>(null);

  // Form state
  const [formName, setFormName] = useState('');
  const [formIp, setFormIp] = useState('');
  const [formPort, setFormPort] = useState(22);
  const [formUsername, setFormUsername] = useState('root');
  const [formAuthType, setFormAuthType] = useState<'password' | 'key'>('password');
  const [formCredential, setFormCredential] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Connection test result toast
  const [testResult, setTestResult] = useState<{ id: number; result: ConnectionTestResult } | null>(null);

  // Modals for services, remote logs, and batch exec
  const [activeServicesServer, setActiveServicesServer] = useState<Server | null>(null);
  const [activeLogsServer, setActiveLogsServer] = useState<Server | null>(null);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);

  // Next-Gen Modals: Files (SFTP), Firewall, Cron, SSL, CI/CD, Backups
  const [activeFilesServer, setActiveFilesServer] = useState<Server | null>(null);
  const [activeFirewallServer, setActiveFirewallServer] = useState<Server | null>(null);
  const [activeCronServer, setActiveCronServer] = useState<Server | null>(null);
  const [activeBackupServer, setActiveBackupServer] = useState<Server | null>(null);
  const [isSslModalOpen, setIsSslModalOpen] = useState(false);
  const [isPipelinesModalOpen, setIsPipelinesModalOpen] = useState(false);

  // Enterprise Modals: App Store, Processes, Packages, Diagnostics, Database
  const [isAppStoreOpen, setIsAppStoreOpen] = useState(false);
  const [activeProcessesServer, setActiveProcessesServer] = useState<Server | null>(null);
  const [activePackagesServer, setActivePackagesServer] = useState<Server | null>(null);
  const [activeDiagnosticsServer, setActiveDiagnosticsServer] = useState<Server | null>(null);
  const [activeDatabaseServer, setActiveDatabaseServer] = useState<Server | null>(null);

  // Dropdown Tools menu state (fixed viewport-relative positioning to prevent overflow clipping)
  const [toolsMenuState, setToolsMenuState] = useState<{
    serverId: number;
    server: Server;
    top?: number;
    bottom?: number;
    right: number;
  } | null>(null);

  const openAddModal = () => {
    setFormName('');
    setFormIp('');
    setFormPort(22);
    setFormUsername('root');
    setFormAuthType('password');
    setFormCredential('');
    setFormError(null);
    setIsAddModalOpen(true);
  };

  const openEditModal = (s: Server) => {
    setEditingServer(s);
    setFormName(s.name);
    setFormIp(s.ip_address);
    setFormPort(s.ssh_port);
    setFormUsername(s.username);
    setFormAuthType(s.auth_type);
    setFormCredential(''); // Do not display credential
    setFormError(null);
  };

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formName.trim() || !formIp.trim() || !formUsername.trim()) {
      setFormError('Please fill in all required server connection fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.createServer({
        name: formName.trim(),
        ip_address: formIp.trim(),
        ssh_port: Number(formPort),
        username: formUsername.trim(),
        auth_type: formAuthType,
        credential: formCredential.trim() || undefined
      });
      setIsAddModalOpen(false);
      onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Failed to register server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingServer) return;
    setFormError(null);

    setIsSubmitting(true);
    try {
      await api.updateServer(editingServer.id, {
        name: formName.trim(),
        ip_address: formIp.trim(),
        ssh_port: Number(formPort),
        username: formUsername.trim(),
        auth_type: formAuthType,
        credential: formCredential.trim() ? formCredential.trim() : undefined
      });
      setEditingServer(null);
      onRefresh();
    } catch (err: any) {
      setFormError(err.message || 'Failed to update server.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteServer = async () => {
    if (!deletingServer) return;
    setIsSubmitting(true);
    try {
      await api.deleteServer(deletingServer.id);
      setDeletingServer(null);
      onRefresh();
    } catch (err: any) {
      alert(`Delete error: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunTest = async (server: Server) => {
    const res = await onTestConnection(server.id);
    if (res) {
      setTestResult({ id: server.id, result: res });
      setTimeout(() => setTestResult(null), 8000);
    }
  };

  const filteredServers = servers.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.ip_address.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.username.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus =
      statusFilter === 'all' ? true : statusFilter === 'online' ? s.status === 'online' : s.status !== 'online';
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Test Connection Banner Alert */}
      {testResult && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between shadow-lg transition-all ${testResult.result.success
            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
            : testResult.result.ping_success || testResult.result.port_open
              ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
            }`}
        >
          <div className="flex items-start gap-3">
            {testResult.result.success ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 mt-0.5 shrink-0" />
            ) : testResult.result.ping_success || testResult.result.port_open ? (
              <Activity className="w-5 h-5 text-amber-400 mt-0.5 shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-400 mt-0.5 shrink-0" />
            )}
            <div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <span>
                  {testResult.result.success
                    ? 'Dual Probe Verified: Ping & SSH Online'
                    : testResult.result.ping_success || testResult.result.port_open
                      ? 'Host Reachable (Ping/Port Open) • SSH Requires Attention'
                      : 'Host Completely Unreachable (Ping & SSH Failed)'}
                </span>
              </div>
              <div className="text-xs opacity-90 mt-1">{testResult.result.message}</div>
              
              {/* Diagnostic badges for Ping, Port 22, and SSH */}
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    testResult.result.ping_success
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  📡 ICMP Ping: {testResult.result.ping_success ? `${testResult.result.ping_latency_ms ?? 0} ms` : 'Failed'}
                </span>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    testResult.result.port_open
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  🚪 TCP Port 22: {testResult.result.port_open ? 'Open' : 'Closed / Filtered'}
                </span>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    testResult.result.ssh_success ?? testResult.result.success
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  }`}
                >
                  🔐 SSH Auth: {testResult.result.ssh_success ?? testResult.result.success ? `Connected (${testResult.result.ssh_latency_ms ?? testResult.result.latency_ms ?? 0} ms)` : 'Failed'}
                </span>

                {testResult.result.server_os && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                    🐧 {testResult.result.server_os}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => setTestResult(null)}
            className="text-xs opacity-60 hover:opacity-100 px-2 py-1 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1 max-w-lg">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by hostname, IP address, or user..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 transition"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-slate-900 border border-slate-800 text-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Status</option>
            <option value="online">Online Only</option>
            <option value="offline">Offline Only</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsBatchModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition shadow-sm"
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Batch Command</span>
          </button>

          <button
            onClick={() => setIsAppStoreOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white transition shadow-sm"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>App Store</span>
          </button>

          <button
            onClick={() => setIsSslModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-green-600 hover:bg-green-500 text-white transition shadow-sm"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>SSL Tracker</span>
          </button>

          <button
            onClick={() => setIsPipelinesModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>CI/CD Deploy</span>
          </button>

          <button
            onClick={openAddModal}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Linux Server</span>
          </button>
        </div>
      </div>

      {/* Server List Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
              <tr>
                <th className="py-3 px-5 font-medium">Server Hostname</th>
                <th className="py-3 px-5 font-medium">Network / Port</th>
                <th className="py-3 px-5 font-medium">Authentication</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium">Utilization</th>
                <th className="py-3 px-5 font-medium">Last Audited</th>
                <th className="py-3 px-5 font-medium text-right">Operations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-300">
              {filteredServers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No servers registered yet. Click &quot;Add Linux Server&quot; to configure your first host.
                  </td>
                </tr>
              ) : (
                filteredServers.map((server) => {
                  const isOnline = server.status === 'online';
                  const isTesting = testingServerId === server.id;

                  return (
                    <tr key={server.id} className="hover:bg-slate-800/40 transition">
                      {/* Hostname */}
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-white flex items-center gap-2">
                          <ServerIcon className="w-4 h-4 text-blue-400" />
                          <span>{server.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{server.os_info || 'Linux'}</div>
                      </td>

                      {/* Network & Port */}
                      <td className="py-3.5 px-5 font-mono text-[11px]">
                        <span className="text-slate-300">{server.ip_address}</span>
                        <span className="text-slate-500">:{server.ssh_port}</span>
                      </td>

                      {/* Authentication */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-1.5 text-slate-300">
                          {server.auth_type === 'key' ? (
                            <Key className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-blue-400" />
                          )}
                          <span className="capitalize">{server.auth_type}</span>
                          <span className="text-slate-500 font-mono text-[11px]">({server.username})</span>
                        </div>
                        <div className="text-[10px] text-emerald-400 flex items-center gap-1 mt-0.5">
                          <ShieldCheck className="w-3 h-3" />
                          <span>Encrypted</span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-5">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${isOnline
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                              }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-rose-400'
                                }`}
                            />
                            {isOnline ? 'Online' : 'Offline'}
                          </span>
                          {server.status_message && (
                            <span
                              className="text-[10px] text-slate-400 font-mono max-w-[220px] truncate"
                              title={server.status_message}
                            >
                              {server.status_message}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Utilization */}
                      <td className="py-3.5 px-5">
                        {isOnline ? (
                          server.last_cpu_percent !== null && server.last_cpu_percent !== undefined ? (
                            <div className="flex items-center gap-2 text-[11px] font-mono">
                              <span title="CPU Utilization" className="text-slate-300">
                                CPU <strong className="text-white">{server.last_cpu_percent}%</strong>
                              </span>
                              <span className="text-slate-600">/</span>
                              <span title="RAM Utilization" className="text-slate-300">
                                RAM <strong className="text-white">{server.last_ram_percent ?? 0}%</strong>
                              </span>
                              <span className="text-slate-600">/</span>
                              <span title="Disk Utilization" className="text-slate-300">
                                Disk <strong className="text-cyan-400">{server.last_disk_percent ?? 0}%</strong>
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400/90">
                              <Activity className="w-3 h-3 text-emerald-400 animate-pulse" />
                              <span>Host Alive (Ping & Port 22)</span>
                            </div>
                          )
                        ) : (
                          <span className="text-slate-500 font-mono text-[11px]" title={server.status_message || 'Unreachable'}>
                            Unreachable
                          </span>
                        )}
                      </td>

                      {/* Last Checked */}
                      <td className="py-3.5 px-5 text-slate-500 font-mono text-[11px]">
                        {server.last_checked_at
                          ? `${formatISTTime(server.last_checked_at)} IST`
                          : 'Never'}
                      </td>

                      {/* Operations */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-1.5">
                        <button
                          onClick={() => handleRunTest(server)}
                          disabled={isTesting}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition disabled:opacity-50"
                          title="Test SSH connection"
                        >
                          {isTesting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : 'Test'}
                        </button>
                        <button
                          onClick={() => onOpenMetrics(server)}
                          className="px-2.5 py-1 rounded bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-[11px] font-medium transition"
                          title="Inspect live metrics"
                        >
                          Metrics
                        </button>
                        <button
                          onClick={() => onOpenTerminal(server)}
                          className="px-2.5 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-[11px] font-medium transition inline-flex items-center gap-1"
                          title="Open Web SSH Terminal"
                        >
                          <Terminal className="w-3 h-3" />
                          <span>SSH</span>
                        </button>

                        {/* Dropdown Tools Menu Button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (toolsMenuState?.serverId === server.id) {
                              setToolsMenuState(null);
                            } else {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const spaceBelow = window.innerHeight - rect.bottom;
                              const openUp = spaceBelow < 440;
                              setToolsMenuState({
                                serverId: server.id,
                                server,
                                top: openUp ? undefined : rect.bottom + 6,
                                bottom: openUp ? window.innerHeight - rect.top + 6 : undefined,
                                right: window.innerWidth - rect.right
                              });
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold transition inline-flex items-center gap-1.5 border shadow-sm ${
                            toolsMenuState?.serverId === server.id
                              ? 'bg-indigo-600 text-white border-indigo-500'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                          }`}
                          title="Server Operations & Tools"
                        >
                          <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Tools</span>
                          <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${toolsMenuState?.serverId === server.id ? 'rotate-180 text-white' : ''}`} />
                        </button>

                        <button
                          onClick={() => openEditModal(server)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition"
                          title="Edit server"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingServer(server)}
                          className="p-1 rounded hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition"
                          title="Delete server"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Floating Viewport-Positioned Tools Menu (Escapes All Table Overflow Boundaries) */}
      {toolsMenuState && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setToolsMenuState(null)}
          />
          <div
            className="fixed z-50 w-72 bg-slate-900 border border-slate-700/90 rounded-xl shadow-2xl p-2 text-xs divide-y divide-slate-800 font-sans text-left max-h-[85vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
            style={{
              top: toolsMenuState.top,
              bottom: toolsMenuState.bottom,
              right: toolsMenuState.right
            }}
          >
            {/* Storage & Files */}
            <div className="pb-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold px-2 py-1 select-none">
                Files & Storage
              </div>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveFilesServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">File Manager & Editor</div>
                  <div className="text-[10px] text-slate-400 font-normal">Remote SFTP browser & editor</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveBackupServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Archive className="w-4 h-4 text-purple-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Backup Manager</div>
                  <div className="text-[10px] text-slate-400 font-normal">Archive directories & databases</div>
                </div>
              </button>
            </div>

            {/* Tasks & Performance */}
            <div className="py-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold px-2 py-1 select-none">
                Tasks & Performance
              </div>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveProcessesServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Activity className="w-4 h-4 text-rose-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Process Explorer (htop)</div>
                  <div className="text-[10px] text-slate-400 font-normal">Task monitor & process killer</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveServicesServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Cog className="w-4 h-4 text-indigo-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Systemd Services</div>
                  <div className="text-[10px] text-slate-400 font-normal">Manage system daemon lifecycles</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveLogsServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">System Logs</div>
                  <div className="text-[10px] text-slate-400 font-normal">Real-time journalctl syslog stream</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveCronServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Clock className="w-4 h-4 text-teal-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Crontab Jobs</div>
                  <div className="text-[10px] text-slate-400 font-normal">Scheduled cron job manager</div>
                </div>
              </button>
            </div>

            {/* Security & Network */}
            <div className="pt-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold px-2 py-1 select-none">
                Security & Network
              </div>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveFirewallServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Shield className="w-4 h-4 text-red-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Firewall & Ports</div>
                  <div className="text-[10px] text-slate-400 font-normal">UFW rules & listening sockets</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActivePackagesServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Package className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Package Updates</div>
                  <div className="text-[10px] text-slate-400 font-normal">Check & install security patches</div>
                </div>
              </button>
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveDiagnosticsServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Network className="w-4 h-4 text-cyan-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Network Diagnostics</div>
                  <div className="text-[10px] text-slate-400 font-normal">Ping, DNS (dig), Traceroute, Curl</div>
                </div>
              </button>
              {onNavigateToNetwork && (
                <button
                  onClick={() => {
                    const s = toolsMenuState.server;
                    setToolsMenuState(null);
                    onNavigateToNetwork(s.id);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
                >
                  <Activity className="w-4 h-4 text-teal-400 shrink-0" />
                  <div className="text-left leading-tight">
                    <div className="font-medium">Live Network Monitor</div>
                    <div className="text-[10px] text-slate-400 font-normal">Throughput, sockets, ports & routes</div>
                  </div>
                </button>
              )}
              <button
                onClick={() => {
                  const s = toolsMenuState.server;
                  setToolsMenuState(null);
                  setActiveDatabaseServer(s);
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition text-xs"
              >
                <Database className="w-4 h-4 text-yellow-400 shrink-0" />
                <div className="text-left leading-tight">
                  <div className="font-medium">Database Inspector</div>
                  <div className="text-[10px] text-slate-400 font-normal">Redis, PostgreSQL & MySQL health</div>
                </div>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Server Modal */}
      {(isAddModalOpen || editingServer) && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <ServerIcon className="w-4 h-4 text-blue-400" />
                <span>{editingServer ? 'Edit Linux Server' : 'Register New Linux Server'}</span>
              </h3>
              <button
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingServer(null);
                }}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={editingServer ? handleUpdateServer : handleCreateServer} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Server Friendly Name / Hostname *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. prod-api-cluster-01"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-slate-300 font-medium mb-1">IP Address or FQDN *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 192.168.1.150 or srv.corp.io"
                    value={formIp}
                    onChange={(e) => setFormIp(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">SSH Port *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={65535}
                    value={formPort}
                    onChange={(e) => setFormPort(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">SSH Username *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ubuntu or root"
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1.5">Authentication Method</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormAuthType('password')}
                    className={`py-2 px-3 rounded-lg border text-center font-medium transition flex items-center justify-center gap-2 ${formAuthType === 'password'
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormAuthType('key')}
                    className={`py-2 px-3 rounded-lg border text-center font-medium transition flex items-center justify-center gap-2 ${formAuthType === 'key'
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>SSH Private Key</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  {formAuthType === 'password' ? 'SSH Password' : 'SSH Private Key (PEM/OpenSSH)'}
                  {editingServer && <span className="text-slate-500 font-normal ml-2">(leave blank to keep existing)</span>}
                </label>
                {formAuthType === 'password' ? (
                  <input
                    type="password"
                    placeholder="Enter password..."
                    value={formCredential}
                    onChange={(e) => setFormCredential(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono"
                  />
                ) : (
                  <textarea
                    rows={4}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----..."
                    value={formCredential}
                    onChange={(e) => setFormCredential(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-blue-500 font-mono text-[11px]"
                  />
                )}
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Encrypted at rest with AES-256 Fernet. Never exposed through API.</span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingServer(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium transition disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmitting && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingServer ? 'Save Changes' : 'Register Server'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingServer && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-semibold text-white">Delete Server</h3>
            </div>
            <p className="text-xs text-slate-300">
              Are you sure you want to delete server <strong className="text-white">{deletingServer.name}</strong> ({deletingServer.ip_address})?
              All associated telemetry caches and configuration will be removed.
            </p>
            <div className="pt-2 flex justify-end gap-2 text-xs">
              <button
                onClick={() => setDeletingServer(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteServer}
                disabled={isSubmitting}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-medium transition disabled:opacity-50"
              >
                {isSubmitting ? 'Deleting...' : 'Delete Server'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Systemd Services Modal */}
      {activeServicesServer && (
        <ServerServicesModal
          server={activeServicesServer}
          onClose={() => setActiveServicesServer(null)}
        />
      )}

      {/* Remote Server Logs Modal */}
      {activeLogsServer && (
        <ServerLogsModal
          server={activeLogsServer}
          onClose={() => setActiveLogsServer(null)}
        />
      )}

      {/* Multi-Server Batch Script Runner Modal */}
      {isBatchModalOpen && (
        <BatchExecModal
          servers={servers}
          onClose={() => setIsBatchModalOpen(false)}
        />
      )}

      {/* SFTP File Manager & Code Editor Modal */}
      {activeFilesServer && (
        <ServerFileManagerModal
          server={activeFilesServer}
          onClose={() => setActiveFilesServer(null)}
        />
      )}

      {/* Firewall & Open Ports Security Modal */}
      {activeFirewallServer && (
        <ServerFirewallModal
          server={activeFirewallServer}
          onClose={() => setActiveFirewallServer(null)}
        />
      )}

      {/* Crontab & Scheduled Jobs Modal */}
      {activeCronServer && (
        <ServerCronModal
          server={activeCronServer}
          onClose={() => setActiveCronServer(null)}
        />
      )}

      {/* Server Backups Manager Modal */}
      {activeBackupServer && (
        <ServerBackupModal
          server={activeBackupServer}
          onClose={() => setActiveBackupServer(null)}
        />
      )}

      {/* SSL / TLS Expiry Tracker Modal */}
      {isSslModalOpen && (
        <SSLTrackerModal
          servers={servers}
          onClose={() => setIsSslModalOpen(false)}
        />
      )}

      {/* Git Webhook CI/CD Pipelines Modal */}
      {isPipelinesModalOpen && (
        <DeployPipelinesModal
          servers={servers}
          onClose={() => setIsPipelinesModalOpen(false)}
        />
      )}

      {/* 1-Click App Store Modal */}
      {isAppStoreOpen && (
        <AppStoreModal
          servers={servers}
          onClose={() => setIsAppStoreOpen(false)}
        />
      )}

      {/* Live Process Explorer Modal */}
      {activeProcessesServer && (
        <ServerProcessesModal
          server={activeProcessesServer}
          onClose={() => setActiveProcessesServer(null)}
        />
      )}

      {/* Linux Packages & Updates Modal */}
      {activePackagesServer && (
        <ServerPackagesModal
          server={activePackagesServer}
          onClose={() => setActivePackagesServer(null)}
        />
      )}

      {/* Network Diagnostics Modal */}
      {activeDiagnosticsServer && (
        <ServerDiagnosticsModal
          server={activeDiagnosticsServer}
          onClose={() => setActiveDiagnosticsServer(null)}
        />
      )}

      {/* Database Quick Inspector Modal */}
      {activeDatabaseServer && (
        <ServerDatabaseModal
          server={activeDatabaseServer}
          onClose={() => setActiveDatabaseServer(null)}
        />
      )}
    </div>
  );
};
