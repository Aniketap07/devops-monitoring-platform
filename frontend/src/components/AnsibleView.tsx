import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Play,
  Terminal,
  FileCode,
  Layers,
  Server as ServerIcon,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  Plus,
  Eye,
  Trash2,
  Edit2,
  Copy,
  Check,
  Shield,
  Activity,
  Send,
  Zap,
  HelpCircle,
  ListFilter
} from 'lucide-react';
import {
  Server,
  PlaybookItem,
  AnsibleJobItem,
  AnsibleStats,
  AdHocHostResult
} from '../types';
import { api } from '../services/api';
import { formatISTTime } from '../utils/timeUtils';

interface AnsibleViewProps {
  servers: Server[];
}

export const AnsibleView: React.FC<AnsibleViewProps> = ({ servers }) => {
  const [playbooks, setPlaybooks] = useState<PlaybookItem[]>([]);
  const [jobs, setJobs] = useState<AnsibleJobItem[]>([]);
  const [stats, setStats] = useState<AnsibleStats | null>(null);
  const [inventory, setInventory] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Active view tab
  const [activeTab, setActiveTab] = useState<'playbooks' | 'jobs' | 'adhoc' | 'inventory'>('playbooks');

  // Playbook Category filter
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Run Playbook modal
  const [runningPlaybook, setRunningPlaybook] = useState<PlaybookItem | null>(null);
  const [selectedServerIds, setSelectedServerIds] = useState<number[]>([]);
  const [targetMode, setTargetMode] = useState<'all' | 'custom'>('all');
  const [checkMode, setCheckMode] = useState<boolean>(false);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [latestJobResult, setLatestJobResult] = useState<AnsibleJobItem | null>(null);

  // View / Edit / Create Playbook modal
  const [activeModalPlaybook, setActiveModalPlaybook] = useState<PlaybookItem | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [formName, setFormName] = useState<string>('');
  const [formDesc, setFormDesc] = useState<string>('');
  const [formCategory, setFormCategory] = useState<string>('General');
  const [formYaml, setFormYaml] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Job Details Modal
  const [inspectedJob, setInspectedJob] = useState<AnsibleJobItem | null>(null);

  // Ad-Hoc Runner State
  const [adHocModule, setAdHocModule] = useState<string>('ping');
  const [adHocArgs, setAdHocArgs] = useState<string>('');
  const [adHocTargetIds, setAdHocTargetIds] = useState<number[]>([]);
  const [adHocLoading, setAdHocLoading] = useState<boolean>(false);
  const [adHocResults, setAdHocResults] = useState<AdHocHostResult[]>([]);

  // Copied indicator
  const [copiedInventory, setCopiedInventory] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pbs, jobList, st, inv] = await Promise.all([
        api.getAnsiblePlaybooks(),
        api.getAnsibleJobs(30),
        api.getAnsibleStats(),
        api.getAnsibleInventory()
      ]);
      setPlaybooks(pbs);
      setJobs(jobList);
      setStats(st);
      setInventory(inv.inventory);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Failed to load Ansible data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Open Run Modal
  const handleOpenRunModal = (pb: PlaybookItem) => {
    setRunningPlaybook(pb);
    setTargetMode('all');
    setSelectedServerIds(servers.map(s => s.id));
    setCheckMode(false);
    setLatestJobResult(null);
  };

  // Execute Playbook
  const handleExecutePlaybook = async () => {
    if (!runningPlaybook) return;
    setIsExecuting(true);
    try {
      const job = await api.runAnsiblePlaybook({
        playbook_id: runningPlaybook.id,
        target_server_ids: targetMode === 'all' ? [] : selectedServerIds,
        check_mode: checkMode
      });
      setLatestJobResult(job);
      // Reload jobs and stats
      const [updatedJobs, updatedStats] = await Promise.all([
        api.getAnsibleJobs(30),
        api.getAnsibleStats()
      ]);
      setJobs(updatedJobs);
      setStats(updatedStats);
    } catch (err: any) {
      alert(`Playbook run failed: ${err?.message || err}`);
    } finally {
      setIsExecuting(false);
    }
  };

  // Run Ad-Hoc Command
  const handleRunAdHoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdHocLoading(true);
    try {
      const res = await api.runAnsibleAdHoc({
        module: adHocModule,
        args: adHocArgs,
        target_server_ids: adHocTargetIds
      });
      setAdHocResults(res.results);
    } catch (err: any) {
      alert(`Ad-hoc execution error: ${err?.message || err}`);
    } finally {
      setAdHocLoading(false);
    }
  };

  // Save Playbook (Create or Edit)
  const handleSavePlaybook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formYaml.trim()) return;
    setIsSaving(true);
    try {
      if (isCreatingNew) {
        await api.createAnsiblePlaybook({
          name: formName,
          description: formDesc,
          category: formCategory,
          yaml_content: formYaml
        });
      } else if (activeModalPlaybook) {
        await api.updateAnsiblePlaybook(activeModalPlaybook.id, {
          name: formName,
          description: formDesc,
          category: formCategory,
          yaml_content: formYaml
        });
      }
      setIsCreatingNew(false);
      setActiveModalPlaybook(null);
      await loadData();
    } catch (err: any) {
      alert(`Failed to save playbook: ${err?.message || err}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Delete custom playbook
  const handleDeletePlaybook = async (id: number) => {
    if (!confirm('Are you sure you want to delete this custom playbook?')) return;
    try {
      await api.deleteAnsiblePlaybook(id);
      await loadData();
    } catch (err: any) {
      alert(`Failed to delete: ${err?.message || err}`);
    }
  };

  // Open Create Modal
  const openCreateModal = () => {
    setIsCreatingNew(true);
    setActiveModalPlaybook(null);
    setFormName('');
    setFormDesc('');
    setFormCategory('General');
    setFormYaml(`---
- name: Custom Playbook
  hosts: all
  become: yes
  tasks:
    - name: Ping remote host
      ping:
`);
  };

  // Open Edit Modal
  const openEditModal = (pb: PlaybookItem) => {
    setIsCreatingNew(false);
    setActiveModalPlaybook(pb);
    setFormName(pb.name);
    setFormDesc(pb.description || '');
    setFormCategory(pb.category);
    setFormYaml(pb.yaml_content);
  };

  // Filtered Playbooks
  const filteredPlaybooks = playbooks.filter(pb => {
    if (categoryFilter === 'All') return true;
    return pb.category.toLowerCase() === categoryFilter.toLowerCase();
  });

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">Ansible Automation & Fleet Hub</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-rose-500/10 text-rose-400 border border-rose-500/30">
                  PLAYBOOK RUNNER & AUDIT
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Manage, execute, and monitor automated Ansible playbooks, dynamic inventories & ad-hoc commands across your server fleet
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Create Playbook</span>
            </button>
            <button
              onClick={() => {
                const pingPb = playbooks.find(p => p.name.includes('Ping'));
                if (pingPb) handleOpenRunModal(pingPb);
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 text-cyan-400" />
              <span>Fleet Ping</span>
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
        {/* Card 1: Playbooks */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Playbook Library</span>
            <FileCode className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {stats?.total_playbooks ?? playbooks.length}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center gap-2">
            <span>Built-in: {playbooks.filter(p => p.is_builtin).length}</span>
            <span>•</span>
            <span>Custom: {playbooks.filter(p => !p.is_builtin).length}</span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-rose-500 to-pink-500" />
        </div>

        {/* Card 2: Total Jobs Run */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Job Executions</span>
            <Activity className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {stats?.total_jobs ?? jobs.length}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center gap-2">
            <span className="text-emerald-400">Success: {stats?.successful_jobs ?? 0}</span>
            <span>•</span>
            <span className="text-rose-400">Failed: {stats?.failed_jobs ?? 0}</span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-500 to-blue-500" />
        </div>

        {/* Card 3: Success Rate */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Fleet Success Rate</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400">
            {stats?.success_rate_percent ?? 100}%
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1">
            Across all playbook & ad-hoc runs
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-500" />
        </div>

        {/* Card 4: Managed Hosts */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Managed Fleet Nodes</span>
            <ServerIcon className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {servers.length}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1">
            Dynamic inventory synced
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500" />
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex border-b border-slate-800 space-x-1">
        <button
          onClick={() => setActiveTab('playbooks')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'playbooks'
              ? 'border-rose-500 text-rose-400 bg-rose-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <FileCode className="w-3.5 h-3.5" />
          <span>Playbook Library ({playbooks.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('jobs')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'jobs'
              ? 'border-cyan-500 text-cyan-400 bg-cyan-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Job Monitor & History ({jobs.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('adhoc')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'adhoc'
              ? 'border-amber-500 text-amber-400 bg-amber-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>Ad-Hoc Commands</span>
        </button>

        <button
          onClick={() => setActiveTab('inventory')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'inventory'
              ? 'border-purple-500 text-purple-400 bg-purple-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Dynamic Inventory (hosts.ini)</span>
        </button>
      </div>

      {/* Tab 1: Playbook Library */}
      {activeTab === 'playbooks' && (
        <div className="space-y-4">
          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 mr-1 text-[11px] font-semibold uppercase">Filter Category:</span>
              {['All', 'Security', 'Provisioning', 'Maintenance', 'Application'].map(cat => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-lg transition ${
                    categoryFilter === cat
                      ? 'bg-rose-600 text-white font-semibold'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <span className="text-xs text-slate-500 font-mono">
              Showing {filteredPlaybooks.length} of {playbooks.length} playbooks
            </span>
          </div>

          {/* Playbook Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPlaybooks.map(pb => (
              <div
                key={pb.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm hover:border-slate-700 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                        pb.category === 'Security'
                          ? 'bg-red-500/10 text-red-400 border-red-500/30'
                          : pb.category === 'Provisioning'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                          : pb.category === 'Maintenance'
                          ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30'
                          : 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                      }`}
                    >
                      {pb.category}
                    </span>
                    {pb.is_builtin ? (
                      <span className="text-[10px] text-slate-500 font-mono">Built-in</span>
                    ) : (
                      <span className="text-[10px] text-amber-400 font-mono">Custom</span>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-white mb-1.5">{pb.name}</h3>
                  <p className="text-xs text-slate-400 mb-4 line-clamp-2">
                    {pb.description || 'No description provided.'}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between">
                  <div className="text-[10px] text-slate-500 font-mono">
                    {pb.yaml_content.split('\n').length} lines
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openEditModal(pb)}
                      className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition"
                      title="View / Edit YAML"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    {!pb.is_builtin && (
                      <button
                        onClick={() => handleDeletePlaybook(pb.id)}
                        className="p-1.5 rounded hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition"
                        title="Delete Playbook"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenRunModal(pb)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-sm transition flex items-center gap-1"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>Run</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 2: Job Monitor & Execution History */}
      {activeTab === 'jobs' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Job ID</th>
                    <th className="py-3 px-4">Playbook</th>
                    <th className="py-3 px-4">Targets</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Task Recap</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {jobs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No playbook execution jobs recorded yet. Run a playbook to see live tracking!
                      </td>
                    </tr>
                  ) : (
                    jobs.map(job => (
                      <tr key={job.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-bold text-slate-400">#{job.id}</td>
                        <td className="py-3 px-4 font-semibold text-white">
                          {job.playbook_name}
                          {job.check_mode && (
                            <span className="ml-1.5 px-1.5 py-0.2 rounded text-[9px] bg-cyan-500/10 text-cyan-400 border border-cyan-500/30">
                              DRY-RUN
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-300 truncate max-w-[160px]">{job.target_summary}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                              job.status === 'success'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : job.status === 'running'
                                ? 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30 animate-pulse'
                                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                            }`}
                          >
                            {job.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                              ok: {job.recap_ok}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400">
                              changed: {job.recap_changed}
                            </span>
                            {job.recap_failed > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 font-bold">
                                failed: {job.recap_failed}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-400">{job.duration_seconds}s</td>
                        <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                          {formatISTTime(job.started_at)} IST
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => setInspectedJob(job)}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition"
                          >
                            View Output
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Ad-Hoc Command Runner */}
      {activeTab === 'adhoc' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-2">
              <Terminal className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">Execute Ansible Ad-Hoc Command</h3>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Run ad-hoc Ansible modules across your target fleet simultaneously without writing a playbook.
            </p>

            <form onSubmit={handleRunAdHoc} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Ansible Module (-m)
                  </label>
                  <select
                    value={adHocModule}
                    onChange={e => setAdHocModule(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-amber-500 font-mono"
                  >
                    <option value="ping">ping (Connectivity check)</option>
                    <option value="command">command (Run arbitrary binary)</option>
                    <option value="shell">shell (Execute shell script / pipes)</option>
                    <option value="service">service (Manage daemon state)</option>
                    <option value="apt">apt (Check package installations)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                    Arguments (-a)
                  </label>
                  <input
                    type="text"
                    placeholder={
                      adHocModule === 'ping'
                        ? 'No arguments needed'
                        : adHocModule === 'command'
                        ? 'e.g. uptime, df -h, free -m'
                        : adHocModule === 'service'
                        ? 'name=nginx state=restarted'
                        : 'e.g. htop'
                    }
                    value={adHocArgs}
                    onChange={e => setAdHocArgs(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Target Hosts (-i)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdHocTargetIds([])}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition ${
                      adHocTargetIds.length === 0
                        ? 'bg-amber-600 text-white font-semibold'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    all ({servers.length} servers)
                  </button>
                  {servers.map(s => {
                    const isSelected = adHocTargetIds.includes(s.id);
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() => {
                          setAdHocTargetIds(prev =>
                            isSelected ? prev.filter(id => id !== s.id) : [...prev, s.id]
                          );
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono transition ${
                          isSelected
                            ? 'bg-amber-600/30 text-amber-300 border border-amber-500/50 font-semibold'
                            : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {s.name} ({s.ip_address})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={adHocLoading}
                  className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-2 disabled:opacity-50"
                >
                  {adHocLoading ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Executing Ad-Hoc Module...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Run Ansible Ad-Hoc</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Ad-Hoc Host Results */}
            {adHocResults.length > 0 && (
              <div className="mt-5 space-y-3 pt-4 border-t border-slate-800">
                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  Execution Results:
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {adHocResults.map((r, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-1.5">
                          <ServerIcon className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-bold text-white">{r.server_name}</span>
                          <span className="text-[10px] text-slate-500">({r.host})</span>
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            r.success
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                          }`}
                        >
                          {r.success ? 'SUCCESS' : 'FAILED'}
                        </span>
                      </div>
                      <pre className="p-2 rounded bg-black/50 text-slate-300 text-[11px] overflow-auto max-h-36 whitespace-pre-wrap">
                        {r.output}
                      </pre>
                      <div className="mt-1.5 text-right text-[10px] text-slate-500">
                        {r.duration_ms} ms
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Dynamic Inventory (hosts.ini) */}
      {activeTab === 'inventory' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              <h3 className="text-sm font-semibold text-white">Dynamic Ansible Inventory</h3>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(inventory);
                setCopiedInventory(true);
                setTimeout(() => setCopiedInventory(false), 2000);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
            >
              {copiedInventory ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Copied hosts.ini!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Inventory</span>
                </>
              )}
            </button>
          </div>

          <p className="text-xs text-slate-400">
            Automatically synchronized with your DevOpsHub servers list. You can use this file directly with the Ansible CLI (<code>ansible-playbook -i hosts.ini playbook.yml</code>).
          </p>

          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80 font-mono text-xs text-slate-300 leading-relaxed overflow-x-auto">
            <pre>{inventory}</pre>
          </div>
        </div>
      )}

      {/* Run Playbook Modal */}
      {runningPlaybook && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <Play className="w-4 h-4 text-rose-400 fill-rose-400" />
                <span>Launch Ansible Playbook: {runningPlaybook.name}</span>
              </div>
              <button
                onClick={() => {
                  setRunningPlaybook(null);
                  setLatestJobResult(null);
                }}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <p className="text-xs text-slate-400">{runningPlaybook.description}</p>

            <div className="space-y-3">
              {/* Target Servers */}
              <div>
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider block mb-1">
                  Target Servers
                </label>
                <div className="flex items-center gap-3 mb-2 text-xs">
                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                    <input
                      type="radio"
                      name="targetMode"
                      checked={targetMode === 'all'}
                      onChange={() => setTargetMode('all')}
                      className="text-rose-500"
                    />
                    <span>All Servers ({servers.length})</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-200">
                    <input
                      type="radio"
                      name="targetMode"
                      checked={targetMode === 'custom'}
                      onChange={() => setTargetMode('custom')}
                      className="text-rose-500"
                    />
                    <span>Select Specific Hosts</span>
                  </label>
                </div>

                {targetMode === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 bg-slate-950 p-3 rounded-lg border border-slate-800 max-h-36 overflow-y-auto text-xs">
                    {servers.map(s => {
                      const isChecked = selectedServerIds.includes(s.id);
                      return (
                        <label key={s.id} className="flex items-center gap-2 cursor-pointer text-slate-300">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedServerIds(prev =>
                                isChecked ? prev.filter(id => id !== s.id) : [...prev, s.id]
                              );
                            }}
                            className="rounded bg-slate-900 border-slate-700 text-rose-500"
                          />
                          <span>{s.name} ({s.ip_address})</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Dry Run / Check Mode Toggle */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                <div>
                  <span className="font-semibold text-white block">Ansible Check Mode (--check / dry-run)</span>
                  <span className="text-[11px] text-slate-400">Simulate changes without making actual modifications</span>
                </div>
                <input
                  type="checkbox"
                  checked={checkMode}
                  onChange={e => setCheckMode(e.target.checked)}
                  className="rounded bg-slate-900 border-slate-700 text-rose-500 w-4 h-4"
                />
              </div>
            </div>

            {/* Live execution output if running / finished */}
            {latestJobResult && (
              <div className="space-y-2">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="text-white font-bold">Execution Output (Job #{latestJobResult.id}):</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      latestJobResult.status === 'success'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    {latestJobResult.status} ({latestJobResult.duration_seconds}s)
                  </span>
                </div>
                <div className="bg-black/80 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-300 max-h-52 overflow-y-auto whitespace-pre leading-relaxed">
                  {latestJobResult.output_log}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRunningPlaybook(null);
                  setLatestJobResult(null);
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleExecutePlaybook}
                disabled={isExecuting || (targetMode === 'custom' && selectedServerIds.length === 0)}
                className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {isExecuting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Executing Playbook...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Launch Playbook</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Job Details Output Modal */}
      {inspectedJob && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>Ansible Job Output #{inspectedJob.id}: {inspectedJob.playbook_name}</span>
              </div>
              <button
                onClick={() => setInspectedJob(null)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-slate-400 bg-slate-950 p-3 rounded-lg border border-slate-800">
              <div>
                <span>Target: </span>
                <strong className="text-white">{inspectedJob.target_summary}</strong>
              </div>
              <div>
                <span>Duration: </span>
                <strong className="text-white">{inspectedJob.duration_seconds}s</strong>
              </div>
              <div>
                <span>Status: </span>
                <strong className={inspectedJob.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>
                  {inspectedJob.status.toUpperCase()}
                </strong>
              </div>
            </div>

            <div className="bg-black/80 border border-slate-800 rounded-lg p-4 font-mono text-xs text-slate-300 max-h-96 overflow-y-auto whitespace-pre leading-relaxed">
              {inspectedJob.output_log}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setInspectedJob(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium"
              >
                Close Output
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Playbook Modal */}
      {(isCreatingNew || activeModalPlaybook) && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <FileCode className="w-4 h-4 text-rose-400" />
                <span>{isCreatingNew ? 'Create New YAML Playbook' : `Edit Playbook: ${formName}`}</span>
              </div>
              <button
                onClick={() => {
                  setIsCreatingNew(false);
                  setActiveModalPlaybook(null);
                }}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleSavePlaybook} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Playbook Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    placeholder="e.g. Install Redis Server"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-300 block mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={e => setFormCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500"
                  >
                    <option value="Security">Security</option>
                    <option value="Provisioning">Provisioning</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Application">Application</option>
                    <option value="General">General</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Description</label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={e => setFormDesc(e.target.value)}
                  placeholder="Short explanation of what tasks this playbook performs..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1 font-mono">
                  YAML Content (playbook.yml)
                </label>
                <textarea
                  rows={12}
                  value={formYaml}
                  onChange={e => setFormYaml(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200 outline-none focus:border-rose-500 leading-relaxed"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingNew(false);
                    setActiveModalPlaybook(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-md transition disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Playbook'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
