import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  GitBranch,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Plus,
  Search,
  ExternalLink,
  Trash2,
  Clock,
  Layers,
  Activity,
  ShieldAlert,
  Server,
  Zap,
  Check,
  X,
  Radio,
  Timer,
  FolderGit2,
  ListFilter,
  CheckSquare,
  Square,
  KeyRound,
  Sparkles,
  Building2,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  LayoutGrid
} from 'lucide-react';
import { api } from '../services/api';
import {
  CicdPipeline,
  CicdSummary,
  PipelineStage,
  PipelineCreateInput,
  DiscoveredRepo,
  JenkinsDiscoverResponse
} from '../types';

export const PipelineStatusView: React.FC = () => {
  const [pipelines, setPipelines] = useState<CicdPipeline[]>([]);
  const [summary, setSummary] = useState<CicdSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshingAll, setRefreshingAll] = useState<boolean>(false);
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'BUILDING' | 'FAILED' | 'OTHER'>('ALL');

  // Organization Grouping & Filter State
  const [selectedOrgFilter, setSelectedOrgFilter] = useState<string>('ALL');
  const [isGroupedByOrg, setIsGroupedByOrg] = useState<boolean>(true);
  const [collapsedOrgs, setCollapsedOrgs] = useState<Set<string>>(new Set());
  const [refreshingOrgName, setRefreshingOrgName] = useState<string | null>(null);
  const [deletingOrgName, setDeletingOrgName] = useState<string | null>(null);

  // Branch Switcher State
  const [switchingBranchId, setSwitchingBranchId] = useState<number | null>(null);
  const [targetBranch, setTargetBranch] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [modalTab, setModalTab] = useState<'scan' | 'single'>('scan');

  // Single Job Form
  const [formData, setFormData] = useState<PipelineCreateInput>({
    name: '',
    jenkins_url: 'https://jenkins.toshalinternal.com',
    job_name: '',
    branch: 'master',
    username: '',
    api_token: ''
  });
  const [testStatus, setTestStatus] = useState<{ testing: boolean; result: any | null }>({
    testing: false,
    result: null
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Scan & Auto-Import State
  const [scanConfig, setScanConfig] = useState({
    jenkins_url: 'https://jenkins.toshalinternal.com',
    folder: 'toshal dash organization',
    username: '',
    api_token: ''
  });
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanResult, setScanResult] = useState<JenkinsDiscoverResponse | null>(null);
  const [selectedRepos, setSelectedRepos] = useState<Set<string>>(new Set());
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Auto-refresh interval (15s)
  const [autoPolling, setAutoPolling] = useState<boolean>(true);

  const fetchPipelines = useCallback(async (background = false) => {
    if (!background) setLoading(true);
    try {
      const [pipeData, sumData] = await Promise.all([
        api.getCicdPipelines(),
        api.getCicdSummary()
      ]);
      setPipelines(pipeData);
      setSummary(sumData);
    } catch (err) {
      console.error('Failed to load CI/CD pipelines:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPipelines();
  }, [fetchPipelines]);

  // Polling loop
  useEffect(() => {
    if (!autoPolling) return;
    const interval = setInterval(() => {
      fetchPipelines(true);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoPolling, fetchPipelines]);

  const handleRefreshSingle = async (id: number) => {
    setRefreshingId(id);
    try {
      const updated = await api.refreshCicdPipeline(id);
      setPipelines(prev => prev.map(p => (p.id === id ? updated : p)));
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error(`Failed to refresh pipeline ${id}:`, err);
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRefreshAll = async () => {
    setRefreshingAll(true);
    try {
      const updatedList = await api.refreshAllCicdPipelines();
      setPipelines(updatedList);
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error('Failed to refresh all pipelines:', err);
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Are you sure you want to remove '${name}' from monitoring?`)) return;
    try {
      await api.deleteCicdPipeline(id);
      setPipelines(prev => prev.filter(p => p.id !== id));
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error(`Failed to delete pipeline ${id}:`, err);
    }
  };

  const handleSwitchBranch = async (pipelineId: number, branchName: string) => {
    setSwitchingBranchId(pipelineId);
    setTargetBranch(branchName);
    try {
      const updated = await api.switchPipelineBranch(pipelineId, branchName);
      setPipelines(prev => prev.map(p => (p.id === pipelineId ? updated : p)));
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error(`Failed to switch branch to ${branchName}:`, err);
    } finally {
      setSwitchingBranchId(null);
      setTargetBranch(null);
    }
  };

  const handleRefreshOrg = async (orgName: string) => {
    setRefreshingOrgName(orgName);
    try {
      const orgPipelines = pipelines.filter(p => (p.organization || 'Root / Standalone') === orgName);
      await Promise.all(
        orgPipelines.map(async p => {
          try {
            const updated = await api.refreshCicdPipeline(p.id);
            setPipelines(prev => prev.map(item => item.id === p.id ? updated : item));
          } catch (e) {
            console.error(`Failed to refresh ${p.name}:`, e);
          }
        })
      );
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error(`Failed to refresh organization ${orgName}:`, err);
    } finally {
      setRefreshingOrgName(null);
    }
  };

  const handleDeleteOrg = async (rawOrg: string, friendlyName: string, count: number) => {
    if (!window.confirm(`Are you sure you want to remove all ${count} pipelines in '${friendlyName}' from monitoring?`)) {
      return;
    }
    setDeletingOrgName(rawOrg);
    try {
      await api.deleteCicdOrganization(rawOrg);
      setPipelines(prev => prev.filter(p => {
        const pOrg = (p.organization || 'Root / Standalone').toLowerCase();
        const pFolder = (p.job_name.split('/')[0] || '').toLowerCase();
        const target = rawOrg.toLowerCase();
        return pOrg !== target && pFolder !== target && pOrg.replace(/_/g, ' ') !== target.replace(/_/g, ' ');
      }));
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } catch (err) {
      console.error(`Failed to remove organization ${rawOrg}:`, err);
      // Fallback: delete individually
      const orgPipes = pipelines.filter(p => (p.organization || 'Root / Standalone') === rawOrg);
      await Promise.all(orgPipes.map(p => api.deleteCicdPipeline(p.id).catch(() => null)));
      setPipelines(prev => prev.filter(p => (p.organization || 'Root / Standalone') !== rawOrg));
      const sumData = await api.getCicdSummary();
      setSummary(sumData);
    } finally {
      setDeletingOrgName(null);
    }
  };

  const toggleOrgCollapse = (orgName: string) => {
    setCollapsedOrgs(prev => {
      const next = new Set(prev);
      if (next.has(orgName)) next.delete(orgName);
      else next.add(orgName);
      return next;
    });
  };

  const getFriendlyOrgName = (rawOrg?: string | null): string => {
    if (!rawOrg || rawOrg === 'Root / Standalone') return 'Root / Standalone Pipelines';
    if (rawOrg === 'Toshal_Common_Libraries' || rawOrg === 'Toshal Comman') return 'Toshal Common Libraries';
    if (rawOrg === 'ProjectQ_gitea_organization') return 'Project Q Organization';
    if (rawOrg.toLowerCase() === 'toshal dash organization') return 'Toshal Dash Organization';
    return rawOrg.replace(/_/g, ' ');
  };

  const handleTestConnection = async () => {
    if (!formData.jenkins_url || !formData.job_name) {
      setFormError('Please enter both Jenkins URL and Job Name to test connection.');
      return;
    }
    setFormError(null);
    setTestStatus({ testing: true, result: null });
    try {
      const res = await api.testJenkinsConnection({
        jenkins_url: formData.jenkins_url,
        job_name: formData.job_name,
        username: formData.username || undefined,
        api_token: formData.api_token || undefined
      });
      setTestStatus({ testing: false, result: res });
    } catch (err: any) {
      setTestStatus({
        testing: false,
        result: { success: false, message: err?.message || 'Connection test failed' }
      });
    }
  };

  const handleCreatePipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.jenkins_url.trim() || !formData.job_name.trim()) {
      setFormError('Pipeline name, Jenkins URL, and Job name are required.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await api.createCicdPipeline(formData);
      setIsModalOpen(false);
      setFormData({
        name: '',
        jenkins_url: 'https://jenkins.toshalinternal.com',
        job_name: '',
        branch: 'master',
        username: '',
        api_token: ''
      });
      setTestStatus({ testing: false, result: null });
      fetchPipelines();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create pipeline.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScanFolder = async (folderOverride?: string) => {
    if (!scanConfig.jenkins_url) {
      setScanError('Jenkins Server URL is required.');
      return;
    }
    setIsScanning(true);
    setScanError(null);
    setScanResult(null);
    setSelectedRepos(new Set());
    const targetFolder = folderOverride !== undefined ? folderOverride : scanConfig.folder;
    const cleanFolder = (targetFolder || '').trim().replace(/\s+/g, ' ');
    try {
      const res = await api.discoverJenkins({
        jenkins_url: scanConfig.jenkins_url.trim(),
        folder: cleanFolder || undefined,
        username: scanConfig.username?.trim() || undefined,
        api_token: scanConfig.api_token?.trim() || undefined
      });
      if (res.success) {
        setScanResult(res);
        const allPaths = new Set(res.repositories.map(r => r.job_path));
        setSelectedRepos(allPaths);
      } else {
        setScanError(res.message || 'Discovery failed.');
      }
    } catch (err: any) {
      setScanError(err?.message || 'Failed to connect to Jenkins.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleToggleRepo = (jobPath: string) => {
    setSelectedRepos(prev => {
      const next = new Set(prev);
      if (next.has(jobPath)) {
        next.delete(jobPath);
      } else {
        next.add(jobPath);
      }
      return next;
    });
  };

  const handleToggleAllRepos = () => {
    if (!scanResult) return;
    if (selectedRepos.size === scanResult.repositories.length) {
      setSelectedRepos(new Set());
    } else {
      setSelectedRepos(new Set(scanResult.repositories.map(r => r.job_path)));
    }
  };

  const handleBatchImport = async () => {
    if (!scanResult || selectedRepos.size === 0) return;
    setIsImporting(true);
    setScanError(null);
    try {
      const toImport = scanResult.repositories
        .filter(r => selectedRepos.has(r.job_path))
        .map(r => ({
          name: r.name,
          jenkins_url: scanConfig.jenkins_url,
          job_name: r.job_path,
          organization: scanResult.organization || undefined,
          branch: r.branch || 'master',
          username: scanConfig.username || undefined,
          api_token: scanConfig.api_token || undefined
        }));

      await api.batchImportPipelines({
        jenkins_url: scanConfig.jenkins_url,
        username: scanConfig.username || undefined,
        api_token: scanConfig.api_token || undefined,
        pipelines: toImport
      });

      setIsModalOpen(false);
      setScanResult(null);
      setSelectedRepos(new Set());
      await fetchPipelines();
    } catch (err: any) {
      setScanError(err?.message || 'Failed to batch import pipelines.');
    } finally {
      setIsImporting(false);
    }
  };

  const formatDuration = (seconds?: number | null) => {
    if (!seconds || seconds <= 0) return '0s';
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  };

  const formatRelativeTime = (isoString?: string | null) => {
    if (!isoString) return 'Never run';
    try {
      const date = new Date(isoString);
      const diffMs = Date.now() - date.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHours = Math.floor(diffMins / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return isoString;
    }
  };

  // Organizations Summary List
  const organizationsList = useMemo(() => {
    const map = new Map<string, { count: number; passing: number; building: number; failed: number }>();
    pipelines.forEach(p => {
      const org = p.organization || 'Root / Standalone';
      if (!map.has(org)) {
        map.set(org, { count: 0, passing: 0, building: 0, failed: 0 });
      }
      const item = map.get(org)!;
      item.count++;
      if (p.status === 'SUCCESS') item.passing++;
      else if (p.status === 'BUILDING') item.building++;
      else if (p.status === 'FAILURE' || p.status === 'FAILED') item.failed++;
    });
    return Array.from(map.entries()).map(([rawName, stats]) => ({
      rawName,
      friendlyName: getFriendlyOrgName(rawName),
      ...stats
    }));
  }, [pipelines]);

  // Filtered List
  const filteredPipelines = useMemo(() => {
    return pipelines.filter(p => {
      const org = p.organization || 'Root / Standalone';
      const matchesOrg = selectedOrgFilter === 'ALL' || org === selectedOrgFilter;

      const matchesSearch =
        searchQuery === '' ||
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.job_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        org.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.branch && p.branch.toLowerCase().includes(searchQuery.toLowerCase()));

      let matchesStatus = true;
      if (statusFilter === 'SUCCESS') matchesStatus = p.status === 'SUCCESS';
      else if (statusFilter === 'BUILDING') matchesStatus = p.status === 'BUILDING';
      else if (statusFilter === 'FAILED') matchesStatus = p.status === 'FAILURE' || p.status === 'FAILED';
      else if (statusFilter === 'OTHER')
        matchesStatus = !['SUCCESS', 'BUILDING', 'FAILURE', 'FAILED'].includes(p.status);

      return matchesOrg && matchesSearch && matchesStatus;
    });
  }, [pipelines, selectedOrgFilter, searchQuery, statusFilter]);

  // Grouped by Organization
  const groupedPipelines = useMemo(() => {
    const groups: { [key: string]: CicdPipeline[] } = {};
    filteredPipelines.forEach(p => {
      const org = p.organization || 'Root / Standalone';
      if (!groups[org]) groups[org] = [];
      groups[org].push(p);
    });
    return groups;
  }, [filteredPipelines]);

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'SUCCESS':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5" />
            SUCCESS
          </span>
        );
      case 'BUILDING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-cyan-400 border border-cyan-500/30 animate-pulse">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            BUILDING
          </span>
        );
      case 'FAILURE':
      case 'FAILED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-400 border border-rose-500/30">
            <XCircle className="w-3.5 h-3.5" />
            FAILURE
          </span>
        );
      case 'UNSTABLE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
            <AlertTriangle className="w-3.5 h-3.5" />
            UNSTABLE
          </span>
        );
      case 'ABORTED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-500/15 text-slate-400 border border-slate-500/30">
            <X className="w-3.5 h-3.5" />
            ABORTED
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700">
            <Clock className="w-3.5 h-3.5" />
            {status || 'UNKNOWN'}
          </span>
        );
    }
  };

  const renderStagePill = (stage: PipelineStage, idx: number) => {
    let icon = <Check className="w-2.5 h-2.5 text-emerald-400" />;
    let pillStyle = 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300';

    if (stage.status === 'IN_PROGRESS' || stage.status === 'RUNNING') {
      icon = <RefreshCw className="w-2.5 h-2.5 text-cyan-400 animate-spin" />;
      pillStyle = 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300 animate-pulse';
    } else if (stage.status === 'FAILED' || stage.status === 'FAILURE') {
      icon = <X className="w-2.5 h-2.5 text-rose-400" />;
      pillStyle = 'bg-rose-500/10 border-rose-500/30 text-rose-300';
    } else if (stage.status === 'ABORTED' || stage.status === 'SKIPPED') {
      icon = <Clock className="w-2.5 h-2.5 text-slate-400" />;
      pillStyle = 'bg-slate-800/80 border-slate-700 text-slate-400';
    }

    return (
      <div key={idx} className="flex items-center gap-1">
        <div
          className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border ${pillStyle}`}
          title={`${stage.name}: ${stage.status} (${stage.duration_ms ? Math.round(stage.duration_ms / 1000) + 's' : '0s'})`}
        >
          {icon}
          <span>{stage.name}</span>
          {stage.duration_ms ? (
            <span className="text-[10px] opacity-70">
              {Math.round(stage.duration_ms / 1000)}s
            </span>
          ) : null}
        </div>
        {idx < 3 ? <span className="text-slate-600 text-xs">&rarr;</span> : null}
      </div>
    );
  };

  const renderPipelineCard = (p: CicdPipeline) => {
    return (
      <div
        key={p.id}
        className={`bg-slate-900/90 border rounded-2xl p-5 shadow-sm transition hover:border-slate-700 relative overflow-hidden ${
          p.status === 'BUILDING'
            ? 'border-blue-500/40 bg-blue-950/10'
            : p.status === 'FAILURE' || p.status === 'FAILED'
            ? 'border-rose-500/30'
            : 'border-slate-800/80'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left Column: Name & Metadata */}
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                p.status === 'SUCCESS'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : p.status === 'BUILDING'
                  ? 'bg-blue-500/15 border-blue-500/40 text-cyan-400'
                  : p.status === 'FAILURE' || p.status === 'FAILED'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              <GitBranch className="w-5 h-5" />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-white tracking-tight">{p.name}</h3>
                {renderStatusBadge(p.status)}
                <span className="text-[11px] px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300 border border-slate-700">
                  {p.branch || 'main'}
                </span>
                {p.organization && (
                  <span className="text-[11px] px-2 py-0.5 rounded font-medium bg-blue-500/10 text-blue-300 border border-blue-500/20 flex items-center gap-1">
                    <FolderOpen className="w-3 h-3 text-blue-400" />
                    <span>{getFriendlyOrgName(p.organization)}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400 font-mono mt-1.5 flex-wrap">
                <span className="text-slate-300">Job: {p.job_name}</span>
                <span>&bull;</span>
                <span className="flex items-center gap-1">
                  <span className="text-slate-500 font-sans">Build:</span>
                  <strong className="text-white">#{p.last_build_number || 'N/A'}</strong>
                </span>
                <span>&bull;</span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-500" />
                  <span>{formatDuration(p.last_duration_seconds)}</span>
                </span>
                <span>&bull;</span>
                <span>{formatRelativeTime(p.last_run_at)}</span>
                {p.git_commit && (
                  <>
                    <span>&bull;</span>
                    <span className="text-slate-400 truncate max-w-xs">{p.git_commit}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Actions */}
          <div className="flex items-center gap-2 self-end lg:self-center">
            {p.last_build_url && (
              <a
                href={p.last_build_url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
                title="Open build in Jenkins"
              >
                <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
                <span>Open Jenkins</span>
              </a>
            )}

            <button
              onClick={() => handleRefreshSingle(p.id)}
              disabled={refreshingId === p.id}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs transition disabled:opacity-50 cursor-pointer"
              title="Poll fresh status now"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingId === p.id ? 'animate-spin text-blue-400' : ''}`} />
            </button>

            <button
              onClick={() => handleDelete(p.id, p.name)}
              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs transition cursor-pointer"
              title="Delete pipeline from monitoring"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Error Banner if Jenkins is unreachable */}
        {p.error_message && (
          <div className="mt-3.5 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{p.error_message}</span>
          </div>
        )}

        {/* Active Branches Selector (Auto-finds all active branches) */}
        {p.branches && p.branches.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-blue-400" />
                Active Branches ({p.branches.length}):
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {p.branches.map(br => {
                  const isCurrent = (p.branch || '').toLowerCase() === br.name.toLowerCase() || br.is_primary;
                  const isSwitching = switchingBranchId === p.id && targetBranch === br.name;
                  return (
                    <button
                      key={br.name}
                      type="button"
                      onClick={() => handleSwitchBranch(p.id, br.name)}
                      disabled={isCurrent || switchingBranchId === p.id}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono transition flex items-center gap-1.5 ${
                        isCurrent
                          ? 'bg-blue-600/30 border border-blue-500 text-white font-bold shadow-sm'
                          : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer'
                      }`}
                      title={`Switch view to branch '${br.name}'`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          br.status === 'SUCCESS'
                            ? 'bg-emerald-400'
                            : br.status === 'BUILDING'
                            ? 'bg-cyan-400 animate-ping'
                            : br.status === 'FAILURE'
                            ? 'bg-rose-400'
                            : 'bg-slate-400'
                        }`}
                      />
                      <span>{br.name}</span>
                      {br.last_build_number && (
                        <span className="text-[10px] text-slate-400 font-sans">#{br.last_build_number}</span>
                      )}
                      {isSwitching && <RefreshCw className="w-3 h-3 animate-spin text-blue-400 ml-0.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <span className="text-[11px] text-slate-500 hidden sm:inline">Click branch to toggle build stats &amp; stages</span>
          </div>
        )}

        {/* Stages Visual Workflow */}
        {p.stages && p.stages.length > 0 && (
          <div className="mt-4 pt-3.5 border-t border-slate-800/80">
            <div className="flex items-center gap-2 mb-2">
              <Layers className="w-3 h-3 text-slate-500" />
              <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                Pipeline Execution Stages:
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {p.stages.map((st, sIdx) => renderStagePill(st, sIdx))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* View Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <GitBranch className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                CI/CD Pipeline Status
                <span className="text-xs px-2 py-0.5 rounded-full font-mono font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  Jenkins
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Live build telemetry, branch tracking, and stage execution metrics organized by organization
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Polling Toggle */}
          <button
            onClick={() => setAutoPolling(!autoPolling)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition flex items-center gap-1.5 cursor-pointer ${
              autoPolling
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title="Auto-refresh status every 15 seconds"
          >
            <Radio className={`w-3.5 h-3.5 ${autoPolling ? 'animate-pulse text-emerald-400' : ''}`} />
            <span>{autoPolling ? 'Live Polling: 15s' : 'Polling: Paused'}</span>
          </button>

          {/* Refresh All */}
          <button
            onClick={handleRefreshAll}
            disabled={refreshingAll}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin text-blue-400' : ''}`} />
            <span>{refreshingAll ? 'Refreshing...' : 'Refresh All'}</span>
          </button>

          {/* Add Pipeline Button */}
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Pipeline</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Pipelines */}
        <div className="bg-slate-900/90 border border-slate-800/80 rounded-2xl p-4.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Total Pipelines</span>
            <GitBranch className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-3xl font-extrabold font-mono text-white">
            {summary?.total ?? pipelines.length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Across {organizationsList.length} Organizations</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 to-indigo-500" />
        </div>

        {/* Passing / Success */}
        <div className="bg-slate-900/90 border border-slate-800/80 rounded-2xl p-4.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Passing Builds</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-3xl font-extrabold font-mono text-emerald-400">
            {summary?.success ?? pipelines.filter(p => p.status === 'SUCCESS').length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Healthy pipelines</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-500" />
        </div>

        {/* In Progress / Building */}
        <div className="bg-slate-900/90 border border-slate-800/80 rounded-2xl p-4.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">In Progress</span>
            <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin" />
          </div>
          <div className="text-3xl font-extrabold font-mono text-cyan-400">
            {summary?.building ?? pipelines.filter(p => p.status === 'BUILDING').length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Currently building</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-500 to-blue-500" />
        </div>

        {/* Failed / Unstable */}
        <div className="bg-slate-900/90 border border-slate-800/80 rounded-2xl p-4.5 relative overflow-hidden shadow-sm">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Failed / Issues</span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-3xl font-extrabold font-mono text-rose-400">
            {(summary?.failed ?? 0) + (summary?.unstable ?? 0)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Action required</p>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-rose-500 to-amber-500" />
        </div>
      </div>

      {/* Organization Navigator Bar */}
      <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-3.5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold text-white uppercase tracking-wider">Organizations</span>
              <span className="text-[11px] text-slate-400 ml-2">({organizationsList.length} Active Folders)</span>
            </div>
          </div>

          {/* View Mode Toggle: Grouped vs Flat */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setIsGroupedByOrg(true)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                isGroupedByOrg
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Grouped by Organization</span>
            </button>
            <button
              type="button"
              onClick={() => setIsGroupedByOrg(false)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                !isGroupedByOrg
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Flat Grid</span>
            </button>
          </div>
        </div>

        {/* Organization Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-0.5">
          <button
            type="button"
            onClick={() => setSelectedOrgFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 flex items-center gap-2 ${
              selectedOrgFilter === 'ALL'
                ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/30 font-semibold'
                : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>All Organizations</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/15">
              {pipelines.length}
            </span>
          </button>

          {organizationsList.map(org => {
            const isSelected = selectedOrgFilter === org.rawName;
            return (
              <button
                key={org.rawName}
                type="button"
                onClick={() => setSelectedOrgFilter(org.rawName)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 flex items-center gap-2 ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30 font-semibold border border-blue-500'
                    : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 border border-slate-800'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
                <span>{org.friendlyName}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                  {org.count}
                </span>
                {org.passing === org.count && org.count > 0 && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400" title="100% Passing" />
                )}
                {org.failed > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" title={`${org.failed} Failed`} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900/60 border border-slate-800/80 p-3 rounded-xl">
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search pipelines, jobs, branches..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
          {(['ALL', 'SUCCESS', 'BUILDING', 'FAILED', 'OTHER'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                statusFilter === tab
                  ? 'bg-blue-600 text-white shadow-sm font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              {tab === 'ALL'
                ? `All (${pipelines.length})`
                : tab === 'SUCCESS'
                ? `Passing (${pipelines.filter(p => p.status === 'SUCCESS').length})`
                : tab === 'BUILDING'
                ? `Building (${pipelines.filter(p => p.status === 'BUILDING').length})`
                : tab === 'FAILED'
                ? `Failed (${pipelines.filter(p => p.status === 'FAILURE' || p.status === 'FAILED').length})`
                : 'Other'}
            </button>
          ))}
        </div>
      </div>

      {/* Pipelines List */}
      {loading && pipelines.length === 0 ? (
        <div className="py-16 text-center text-slate-400 bg-slate-900/40 border border-slate-800/80 rounded-2xl">
          <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-500 mb-3" />
          <p className="text-sm font-medium text-slate-300">Loading CI/CD pipeline telemetry...</p>
        </div>
      ) : filteredPipelines.length === 0 ? (
        <div className="py-12 px-6 bg-slate-900/40 border border-slate-800/80 rounded-2xl">
          <div className="max-w-xl mx-auto text-center">
            <div className="w-14 h-14 rounded-2xl bg-blue-950/40 border border-blue-800/50 flex items-center justify-center mx-auto mb-4 text-blue-400">
              <GitBranch className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-white mb-1.5">
              {pipelines.length === 0 ? 'No CI/CD Pipelines Configured' : 'No Pipelines Match Filter'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto mb-6">
              {pipelines.length === 0
                ? 'Integrate Jenkins multibranch jobs or Git repositories to track real-time build states, pipeline stages, duration trends, and automated deployment logs in one unified SRE view.'
                : 'Try clearing your search query or switching to the "All" status filter.'}
            </p>

            {pipelines.length === 0 && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => {
                      setModalTab('scan');
                      setIsModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition inline-flex items-center gap-2 cursor-pointer"
                  >
                    <FolderGit2 className="w-4 h-4" />
                    <span>Auto-Scan Jenkins Organizations</span>
                  </button>
                  <button
                    onClick={() => {
                      setModalTab('single');
                      setIsModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-cyan-400" />
                    <span>Add Single Pipeline Job</span>
                  </button>
                </div>

                {/* 3-Step Integration Guidance */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left pt-4 border-t border-slate-800/80">
                  <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
                    <span className="text-[10px] font-bold text-blue-400 uppercase tracking-wider block mb-1">Step 1</span>
                    <h4 className="text-xs font-semibold text-white">Connect Jenkins</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">Provide Jenkins base URL and user API token credentials.</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
                    <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider block mb-1">Step 2</span>
                    <h4 className="text-xs font-semibold text-white">Scan Repositories</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">Auto-discover multibranch pipelines across all organizations.</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/60">
                    <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block mb-1">Step 3</span>
                    <h4 className="text-xs font-semibold text-white">Live Monitoring</h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">Track stages, execution times, failure alerts, and branch status.</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : isGroupedByOrg ? (
        /* GROUPED BY ORGANIZATION VIEW */
        <div className="space-y-6">
          {Object.entries(groupedPipelines).map(([rawOrg, orgPipes]) => {
            const isCollapsed = collapsedOrgs.has(rawOrg);
            const friendlyName = getFriendlyOrgName(rawOrg);
            const passingCount = orgPipes.filter(p => p.status === 'SUCCESS').length;
            const buildingCount = orgPipes.filter(p => p.status === 'BUILDING').length;
            const failedCount = orgPipes.filter(p => p.status === 'FAILURE' || p.status === 'FAILED').length;
            const isRefreshingThisOrg = refreshingOrgName === rawOrg;

            return (
              <div
                key={rawOrg}
                className="bg-slate-900/60 border border-slate-800 rounded-2xl overflow-hidden shadow-sm transition hover:border-slate-700"
              >
                {/* Organization Header Banner */}
                <div className="p-4 bg-gradient-to-r from-slate-900 via-slate-900/90 to-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80">
                  <div
                    onClick={() => toggleOrgCollapse(rawOrg)}
                    className="flex items-center gap-3 cursor-pointer select-none group"
                  >
                    <button
                      type="button"
                      className="p-1 rounded-lg bg-slate-800 text-slate-400 group-hover:text-white transition"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <div className="w-8 h-8 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
                      <FolderOpen className="w-4 h-4" />
                    </div>

                    <div>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className="text-sm font-bold text-white tracking-tight group-hover:text-blue-300 transition">
                          {friendlyName}
                        </h2>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-mono font-medium">
                          {orgPipes.length} {orgPipes.length === 1 ? 'Repository' : 'Repositories'}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                        Jenkins Folder: {rawOrg}
                      </p>
                    </div>
                  </div>

                  {/* Org Health Stats & Org Refresh */}
                  <div className="flex items-center gap-3 self-end sm:self-auto">
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{passingCount}/{orgPipes.length} Passing</span>
                      </span>

                      {buildingCount > 0 && (
                        <span className="text-xs px-2 py-1 rounded-lg bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 font-semibold flex items-center gap-1">
                          <RefreshCw className="w-3 h-3 animate-spin" />
                          <span>{buildingCount} Building</span>
                        </span>
                      )}

                      {failedCount > 0 && (
                        <span className="text-xs px-2 py-1 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 font-semibold flex items-center gap-1">
                          <XCircle className="w-3 h-3" />
                          <span>{failedCount} Issues</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRefreshOrg(rawOrg)}
                      disabled={isRefreshingThisOrg}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      title={`Refresh all pipelines in ${friendlyName}`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingThisOrg ? 'animate-spin text-blue-400' : ''}`} />
                      <span className="hidden md:inline">{isRefreshingThisOrg ? 'Polling...' : 'Refresh Org'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteOrg(rawOrg, friendlyName, orgPipes.length)}
                      disabled={deletingOrgName === rawOrg}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/20 hover:border-rose-500/40 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      title={`Remove entire ${friendlyName} organization from monitoring`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{deletingOrgName === rawOrg ? 'Removing...' : 'Remove Org'}</span>
                    </button>
                  </div>
                </div>

                {/* Org Pipelines Grid (Collapsible) */}
                {!isCollapsed && (
                  <div className="p-4 bg-slate-950/40">
                    <div className="grid grid-cols-1 gap-4">
                      {orgPipes.map(p => renderPipelineCard(p))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* FLAT LIST VIEW */
        <div className="grid grid-cols-1 gap-4">
          {filteredPipelines.map(p => renderPipelineCard(p))}
        </div>
      )}

      {/* Add / Import Pipeline Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl p-6 relative animate-scaleUp max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
                  <GitBranch className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white">Track Jenkins CI/CD Pipelines</h2>
                  <p className="text-xs text-slate-400">Monitor live build statuses, stages & execution duration</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switch Tabs */}
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800/80 mb-4 shrink-0">
              <button
                type="button"
                onClick={() => setModalTab('scan')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  modalTab === 'scan'
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FolderGit2 className="w-3.5 h-3.5" />
                <span>Auto-Scan Organization / Folder</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-blue-400/20 text-blue-200">Recommended</span>
              </button>
              <button
                type="button"
                onClick={() => setModalTab('single')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                  modalTab === 'single'
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Single Job</span>
              </button>
            </div>

            {/* TAB 1: Auto-Scan Organization / Folder */}
            {modalTab === 'scan' && (
              <div className="flex-1 overflow-y-auto space-y-4 pr-1">
                {scanError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{scanError}</span>
                  </div>
                )}

                <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/80 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Jenkins Server URL <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="https://jenkins.toshalinternal.com"
                      value={scanConfig.jenkins_url}
                      onChange={e => setScanConfig({ ...scanConfig, jenkins_url: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-300">
                        Organization or Folder Name <span className="text-slate-500 text-[11px]">(Leave blank for root level)</span>
                      </label>
                      <div className="flex items-center gap-1.5 text-[10px] flex-wrap">
                        <span className="text-slate-500">Quick Select Org:</span>
                        {[
                          { name: 'toshal dash organization', color: 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20' },
                          { name: 'Toshal Comman', color: 'bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20' },
                          { name: 'Project Q Organization', color: 'bg-purple-500/10 text-purple-400 hover:bg-purple-500/20' },
                          { name: 'Toshalinfotech organization', color: 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20' },
                          { name: 'Dheer Org', color: 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20' },
                          { name: 'youthnet Organization', color: 'bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20' }
                        ].map((org, oIdx) => (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => setScanConfig({ ...scanConfig, folder: org.name })}
                            className={`px-1.5 py-0.5 rounded font-mono transition cursor-pointer ${org.color}`}
                          >
                            {org.name}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setScanConfig({ ...scanConfig, folder: '' })}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 transition cursor-pointer"
                        >
                          Clear (All / Root)
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. toshal dash organization or Toshal Comman (or leave blank)"
                      value={scanConfig.folder}
                      onChange={e => setScanConfig({ ...scanConfig, folder: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Jenkins Username</label>
                      <input
                        type="text"
                        placeholder="e.g. admin"
                        value={scanConfig.username}
                        onChange={e => setScanConfig({ ...scanConfig, username: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Jenkins API Token / Password</label>
                      <input
                        type="password"
                        placeholder="API Token from Jenkins Profile"
                        value={scanConfig.api_token}
                        onChange={e => setScanConfig({ ...scanConfig, api_token: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                      Tip: Get token from Jenkins &gt; Profile &gt; Configure &gt; API Token
                    </span>
                    <button
                      type="button"
                      onClick={() => handleScanFolder()}
                      disabled={isScanning || !scanConfig.jenkins_url}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold transition flex items-center gap-2 shadow-lg shadow-blue-500/20 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                      <span>{isScanning ? 'Scanning Jenkins...' : 'Scan Repositories'}</span>
                    </button>
                  </div>
                </div>

                {/* Discovered Repositories Table / List */}
                {scanResult && (
                  <div className="space-y-3 pt-1">
                    {/* Top-Level Folders Quick Navigation if scanning Root */}
                    {scanResult.top_level_folders && scanResult.top_level_folders.length > 0 && (
                      <div className="bg-slate-950/70 p-2.5 rounded-xl border border-slate-800 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                            <FolderGit2 className="w-3.5 h-3.5 text-blue-400" />
                            <span>Available Organizations on Jenkins Server:</span>
                          </span>
                          <span className="text-slate-500 font-mono text-[10px]">Click to scan repos inside</span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {scanResult.top_level_folders.map((f, fIdx) => (
                            <button
                              key={fIdx}
                              type="button"
                              onClick={() => {
                                setScanConfig({ ...scanConfig, folder: f });
                                handleScanFolder(f);
                              }}
                              className="px-2 py-1 rounded-lg text-[11px] font-mono bg-blue-600/15 border border-blue-500/30 text-blue-300 hover:bg-blue-600/30 hover:border-blue-400 transition cursor-pointer flex items-center gap-1"
                            >
                              <span>📁 {f}</span>
                              <span className="text-[10px] text-blue-400">&rarr;</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between bg-slate-800/40 p-2.5 rounded-xl border border-slate-800">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs font-bold text-white">
                          Discovered {scanResult.repositories.length} Repositories
                        </span>
                        {scanResult.organization && (
                          <span className="text-[11px] text-slate-400">
                            in <strong className="text-blue-400 font-mono">{scanResult.organization}</strong>
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleAllRepos}
                        className="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1.5 transition cursor-pointer"
                      >
                        {selectedRepos.size === scanResult.repositories.length ? (
                          <>
                            <Square className="w-3.5 h-3.5" />
                            <span>Deselect All</span>
                          </>
                        ) : (
                          <>
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>Select All ({scanResult.repositories.length})</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {scanResult.repositories.map(repo => {
                        const isSelected = selectedRepos.has(repo.job_path);
                        return (
                          <div
                            key={repo.job_path}
                            onClick={() => handleToggleRepo(repo.job_path)}
                            className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                              isSelected
                                ? 'bg-blue-600/15 border-blue-500/40 text-white'
                                : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}} // handled by parent onClick
                                className="w-4 h-4 rounded text-blue-600 bg-slate-900 border-slate-700 focus:ring-0 cursor-pointer"
                              />
                              <div className="truncate">
                                <span className="text-xs font-semibold text-slate-200 block truncate">
                                  {repo.name}
                                </span>
                                <span className="text-[10px] text-slate-500 font-mono truncate block">
                                  {repo.job_path}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {repo.active_branches && repo.active_branches.length > 0 ? (
                                <div className="flex items-center gap-1 flex-wrap max-w-xs justify-end">
                                  {repo.active_branches.map(b => (
                                    <span
                                      key={b}
                                      className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono"
                                    >
                                      {b}
                                    </span>
                                  ))}
                                </div>
                              ) : repo.branch ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                                  {repo.branch}
                                </span>
                              ) : null}
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                  repo.status === 'SUCCESS'
                                    ? 'bg-emerald-500/20 text-emerald-400'
                                    : repo.status === 'FAILURE'
                                    ? 'bg-rose-500/20 text-rose-400'
                                    : 'bg-slate-700 text-slate-300'
                                }`}
                              >
                                {repo.status}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Batch Import Action */}
                    <div className="pt-2 flex items-center justify-between border-t border-slate-800">
                      <span className="text-xs text-slate-400">
                        Selected: <strong className="text-white">{selectedRepos.size}</strong> of {scanResult.repositories.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsModalOpen(false)}
                          className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleBatchImport}
                          disabled={isImporting || selectedRepos.size === 0}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition flex items-center gap-1.5 shadow-lg shadow-blue-600/30 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {isImporting
                              ? 'Importing Repositories...'
                              : `Import & Track Selected (${selectedRepos.size})`}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Single Job Form */}
            {modalTab === 'single' && (
              <form onSubmit={handleCreatePipeline} className="space-y-4 flex-1 overflow-y-auto pr-1">
                {formError && (
                  <div className="p-3 mb-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Pipeline Display Name */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Pipeline Display Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Toshal.Dash.Angular"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-medium"
                  />
                </div>

                {/* Jenkins Server URL */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Jenkins Server URL <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. https://jenkins.toshalinternal.com"
                    value={formData.jenkins_url}
                    onChange={e => setFormData({ ...formData, jenkins_url: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                {/* Jenkins Job Name & Branch */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Job / Pipeline Name <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. toshal dash organization/Toshal.Dash.Angular"
                      value={formData.job_name}
                      onChange={e => setFormData({ ...formData, job_name: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    />
                    <span className="text-[10px] text-slate-500 mt-0.5 block">Nested: folder/job or browser URL</span>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">Target Branch</label>
                    <input
                      type="text"
                      placeholder="master"
                      value={formData.branch || 'master'}
                      onChange={e => setFormData({ ...formData, branch: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                </div>

                {/* Optional Authentication */}
                <div className="pt-2 border-t border-slate-800/80">
                  <span className="text-xs font-semibold text-slate-300 block mb-2">
                    Authentication (Username & API Token)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Username</label>
                      <input
                        type="text"
                        placeholder="Jenkins username"
                        value={formData.username || ''}
                        onChange={e => setFormData({ ...formData, username: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">API Token / Password</label>
                      <input
                        type="password"
                        placeholder="API Token or Password"
                        value={formData.api_token || ''}
                        onChange={e => setFormData({ ...formData, api_token: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Test Connection Result */}
                {testStatus.result && (
                  <div
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                      testStatus.result.success
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {testStatus.result.success ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{testStatus.result.message}</span>
                    </div>
                    {testStatus.result.last_build_number && (
                      <span className="font-mono font-bold">Build #{testStatus.result.last_build_number}</span>
                    )}
                  </div>
                )}

                {/* Form Buttons */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testStatus.testing}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testStatus.testing ? 'animate-spin text-blue-400' : ''}`} />
                    <span>{testStatus.testing ? 'Testing...' : 'Test Connection'}</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Connecting...' : 'Save & Monitor'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
