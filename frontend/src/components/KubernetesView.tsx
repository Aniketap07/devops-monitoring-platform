import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Boxes,
  Layers,
  Server as ServerIcon,
  RefreshCw,
  Plus,
  Play,
  Activity,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Sliders,
  Terminal,
  FileText,
  Copy,
  Check,
  Globe,
  Radio,
  Search,
  ChevronRight,
  Shield,
  Zap,
  Clock,
  ArrowUpRight,
  Cpu,
  Trash2
} from 'lucide-react';
import {
  K8sClusterItem,
  K8sClusterOverview,
  K8sPod,
  K8sDeployment,
  K8sNode,
  K8sService,
  K8sIngress,
  K8sEvent
} from '../types';
import { api } from '../services/api';

export const KubernetesView: React.FC = () => {
  const [clusters, setClusters] = useState<K8sClusterItem[]>([]);
  const [selectedClusterId, setSelectedClusterId] = useState<number | null>(null);
  const [overview, setOverview] = useState<K8sClusterOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Sub-tabs
  const [activeTab, setActiveTab] = useState<'pods' | 'deployments' | 'nodes' | 'networking' | 'events'>('pods');

  // Namespace filter
  const [selectedNamespace, setSelectedNamespace] = useState<string>('all');

  // Search filter
  const [podSearch, setPodSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Scale deployment state
  const [scalingDeployment, setScalingDeployment] = useState<K8sDeployment | null>(null);
  const [targetReplicas, setTargetReplicas] = useState<number>(3);
  const [isScaling, setIsScaling] = useState<boolean>(false);

  // Pod Logs modal
  const [activeLogPod, setActiveLogPod] = useState<K8sPod | null>(null);
  const [podLogs, setPodLogs] = useState<string>('');
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [copiedLogs, setCopiedLogs] = useState<boolean>(false);

  // Connect Cluster modal
  const [isConnectModalOpen, setIsConnectModalOpen] = useState<boolean>(false);
  const [newClusterName, setNewClusterName] = useState<string>('');
  const [newClusterEnv, setNewClusterEnv] = useState<string>('production');
  const [newKubeconfig, setNewKubeconfig] = useState<string>('');
  const [isConnecting, setIsConnecting] = useState<boolean>(false);

  // Auto-refresh interval
  const [autoRefreshInterval, setAutoRefreshInterval] = useState<number>(5);
  const timerRef = useRef<any>(null);

  // Fetch cluster list
  const loadClusters = useCallback(async () => {
    try {
      const list = await api.getK8sClusters();
      setClusters(list);
      if (list.length > 0 && !selectedClusterId) {
        const local = list.find(c => c.name.toLowerCase().includes('local') || c.name.toLowerCase().includes('desktop'));
        setSelectedClusterId(local ? local.id : list[0].id);
      }
    } catch (err: any) {
      console.error('Failed to load k8s clusters:', err);
    }
  }, [selectedClusterId]);

  // Fetch overview of selected cluster
  const fetchOverview = useCallback(
    async (isBackground = false) => {
      if (!selectedClusterId) return;
      if (!isBackground) setLoading(true);
      else setRefreshing(true);

      try {
        const data = await api.getK8sClusterOverview(selectedClusterId);
        setOverview(data);
        setError(null);
      } catch (err: any) {
        setError(err?.message || 'Failed to fetch cluster topology');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedClusterId]
  );

  useEffect(() => {
    loadClusters();
  }, [loadClusters]);

  useEffect(() => {
    if (selectedClusterId) {
      fetchOverview(false);
    }
  }, [selectedClusterId, fetchOverview]);

  // Auto-refresh timer
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (autoRefreshInterval > 0) {
      timerRef.current = setInterval(() => {
        fetchOverview(true);
      }, autoRefreshInterval * 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefreshInterval, fetchOverview]);

  // Handle Scale Deployment
  const handleScaleDeployment = async () => {
    if (!selectedClusterId || !scalingDeployment) return;
    setIsScaling(true);
    try {
      await api.scaleK8sDeployment(
        selectedClusterId,
        scalingDeployment.namespace,
        scalingDeployment.name,
        targetReplicas
      );
      setScalingDeployment(null);
      await fetchOverview(true);
    } catch (err: any) {
      alert(`Scale failed: ${err?.message || err}`);
    } finally {
      setIsScaling(false);
    }
  };

  // Handle Rolling Restart Deployment
  const handleRestartDeployment = async (dep: K8sDeployment) => {
    if (!selectedClusterId) return;
    if (!confirm(`Trigger rolling restart for deployment ${dep.name}?`)) return;
    try {
      await api.restartK8sDeployment(selectedClusterId, dep.namespace, dep.name);
      await fetchOverview(true);
    } catch (err: any) {
      alert(`Restart failed: ${err?.message || err}`);
    }
  };

  // Handle Restart Pod
  const handleRestartPod = async (pod: K8sPod) => {
    if (!selectedClusterId) return;
    try {
      await api.restartK8sPod(selectedClusterId, pod.namespace, pod.name);
      await fetchOverview(true);
    } catch (err: any) {
      alert(`Pod restart failed: ${err?.message || err}`);
    }
  };

  // Open Pod Logs
  const handleOpenPodLogs = async (pod: K8sPod) => {
    if (!selectedClusterId) return;
    setActiveLogPod(pod);
    setLoadingLogs(true);
    try {
      const res = await api.getK8sPodLogs(selectedClusterId, pod.namespace, pod.name);
      setPodLogs(res.logs);
    } catch (err: any) {
      setPodLogs(`// Failed to fetch pod logs: ${err?.message || err}`);
    } finally {
      setLoadingLogs(false);
    }
  };

  // Handle Connect New Cluster
  const handleConnectCluster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClusterName.trim()) return;
    setIsConnecting(true);
    try {
      const c = await api.createK8sCluster({
        name: newClusterName.trim(),
        environment: newClusterEnv,
        kubeconfig_yaml: newKubeconfig.trim() || undefined
      });
      setIsConnectModalOpen(false);
      setNewClusterName('');
      setNewKubeconfig('');
      await loadClusters();
      setSelectedClusterId(c.id);
    } catch (err: any) {
      alert(`Failed to register cluster: ${err?.message || err}`);
    } finally {
      setIsConnecting(false);
    }
  };

  // Filtered Pods
  const filteredPods = (overview?.pods || []).filter(p => {
    if (selectedNamespace !== 'all' && p.namespace !== selectedNamespace) return false;
    if (statusFilter !== 'all' && p.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
    if (podSearch) {
      const q = podSearch.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.namespace.toLowerCase().includes(q) || p.node.toLowerCase().includes(q);
    }
    return true;
  });

  // Filtered Deployments
  const filteredDeployments = (overview?.deployments || []).filter(d => {
    if (selectedNamespace !== 'all' && d.namespace !== selectedNamespace) return false;
    return true;
  });

  const selectedCluster = clusters.find(c => c.id === selectedClusterId);
  const crashLoopCount = (overview?.pods || []).filter(p => p.status === 'CrashLoopBackOff').length;
  const runningCount = (overview?.pods || []).filter(p => p.status === 'Running').length;
  const warningEventsCount = (overview?.events || []).filter(e => e.type === 'Warning').length;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">Kubernetes Cluster Navigator</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-blue-500/10 text-blue-400 border border-blue-500/30">
                  {selectedCluster?.k8s_version || 'v1.30'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {selectedCluster?.environment || 'PROD'}
                </span>
                {selectedCluster?.name.toLowerCase().includes('demo') && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    SIMULATED PREVIEW
                  </span>
                )}
                {selectedCluster?.name.toLowerCase().includes('local') && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    LIVE KUBECTL
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Workload topology, deployment scaling, pod logs, nodes telemetry & cluster event monitoring
              </p>
            </div>
          </div>

          {/* Controls: Cluster Selector + Connect Modal + Polling */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Cluster Selector */}
            <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs">
              <Boxes className="w-3.5 h-3.5 text-blue-400" />
              <select
                value={selectedClusterId ?? ''}
                onChange={e => setSelectedClusterId(Number(e.target.value))}
                className="bg-transparent text-slate-200 outline-none cursor-pointer pr-1"
              >
                {clusters.map(c => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-slate-200">
                    {c.name} ({c.environment})
                  </option>
                ))}
              </select>
            </div>

            {/* Poll interval */}
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-400">
              <Radio className="w-3.5 h-3.5 text-blue-400 animate-pulse" />
              <span className="text-[11px]">Sync:</span>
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

            {/* Connect Cluster Button */}
            <button
              onClick={() => setIsConnectModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Connect K8s</span>
            </button>

            {/* Refresh */}
            <button
              onClick={() => fetchOverview(false)}
              disabled={refreshing || loading}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
              title="Refresh topology"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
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
        {/* Card 1: Pods */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Pods Running</span>
            <Boxes className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white flex items-baseline gap-2">
            <span>{runningCount}</span>
            <span className="text-xs font-normal text-slate-400">/ {overview?.pods?.length ?? 0} total</span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1 flex items-center gap-2">
            {crashLoopCount > 0 ? (
              <span className="text-rose-400 font-bold flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {crashLoopCount} CrashLoopBackOff
              </span>
            ) : (
              <span className="text-emerald-400">All Pods Healthy</span>
            )}
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-emerald-500 to-teal-500" />
        </div>

        {/* Card 2: Deployments */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Active Deployments</span>
            <Layers className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {overview?.deployments?.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1">
            Zero-downtime rolling scaling active
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-500 to-indigo-500" />
        </div>

        {/* Card 3: Cluster Nodes */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Cluster Nodes</span>
            <ServerIcon className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-white">
            {overview?.nodes?.length ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1">
            Control-plane + Worker pool Ready
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-pink-500" />
        </div>

        {/* Card 4: Warning Events */}
        <div
          onClick={() => setActiveTab('events')}
          className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-xl p-4 shadow-sm relative overflow-hidden cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-medium uppercase tracking-wider">Cluster Warnings</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-amber-400">
            {warningEventsCount}
          </div>
          <div className="text-[11px] text-slate-500 font-mono mt-1">
            Click to inspect cluster events log
          </div>
          <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-500 to-orange-500" />
        </div>
      </div>

      {/* Namespace Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500 mr-1 text-[11px] font-semibold uppercase">Namespace:</span>
          {(overview?.namespaces || ['all', 'production', 'kube-system']).map(ns => (
            <button
              key={ns}
              onClick={() => setSelectedNamespace(ns)}
              className={`px-3 py-1 rounded-lg transition font-mono ${
                selectedNamespace === ns
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {ns}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate-400 font-mono">
          API Server: <span className="text-slate-200">{selectedCluster?.api_server_url}</span>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-slate-800 space-x-1">
        <button
          onClick={() => setActiveTab('pods')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'pods'
              ? 'border-blue-500 text-blue-400 bg-blue-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" />
          <span>Pods ({overview?.pods?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('deployments')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'deployments'
              ? 'border-indigo-500 text-indigo-400 bg-indigo-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Deployments ({overview?.deployments?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('nodes')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'nodes'
              ? 'border-purple-500 text-purple-400 bg-purple-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <ServerIcon className="w-3.5 h-3.5" />
          <span>Cluster Nodes ({overview?.nodes?.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('networking')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'networking'
              ? 'border-emerald-500 text-emerald-400 bg-emerald-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Services & Ingresses</span>
        </button>

        <button
          onClick={() => setActiveTab('events')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
            activeTab === 'events'
              ? 'border-amber-500 text-amber-400 bg-amber-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>Events & Warnings ({overview?.events?.length ?? 0})</span>
        </button>
      </div>

      {/* Tab 1: Pods Navigator */}
      {activeTab === 'pods' && (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter pods by name or node..."
                value={podSearch}
                onChange={e => setPodSearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">Status:</span>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 outline-none font-mono text-xs"
              >
                <option value="all">ALL STATUSES</option>
                <option value="Running">Running</option>
                <option value="CrashLoopBackOff">CrashLoopBackOff</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>

          {/* Pods Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Pod Name</th>
                    <th className="py-3 px-4">Namespace</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Restarts</th>
                    <th className="py-3 px-4">Node</th>
                    <th className="py-3 px-4">CPU / RAM</th>
                    <th className="py-3 px-4">Age</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredPods.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No pods match filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredPods.map(pod => (
                      <tr key={pod.name} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-bold text-white flex items-center gap-1.5">
                          <Boxes className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          <span className="truncate max-w-[220px]" title={pod.name}>{pod.name}</span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px]">
                            {pod.namespace}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              pod.status === 'Running'
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : pod.status === 'CrashLoopBackOff'
                                ? 'bg-rose-500/10 text-rose-400 border-rose-500/30 animate-pulse'
                                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            }`}
                          >
                            {pod.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400">
                          <span className={pod.restarts > 0 ? 'text-amber-400 font-bold' : ''}>
                            {pod.restarts}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400 truncate max-w-[140px]">{pod.node}</td>
                        <td className="py-3 px-4 text-slate-300">
                          {pod.cpu_usage ?? '-'} / {pod.mem_usage ?? '-'}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{pod.age}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleOpenPodLogs(pod)}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition mr-1.5"
                            title="View container logs"
                          >
                            Logs
                          </button>
                          <button
                            onClick={() => handleRestartPod(pod)}
                            className="px-2.5 py-1 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-400 border border-rose-500/30 text-[11px] font-medium transition"
                            title="Restart pod"
                          >
                            Restart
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

      {/* Tab 2: Deployments & Scaling */}
      {activeTab === 'deployments' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDeployments.map(dep => (
            <div
              key={dep.name}
              className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm hover:border-slate-700 transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {dep.namespace}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">Age: {dep.age}</span>
                </div>

                <h3 className="text-base font-bold text-white mb-1 font-mono">{dep.name}</h3>
                <p className="text-xs text-slate-400 font-mono mb-4 truncate" title={dep.image}>
                  Image: <span className="text-cyan-400">{dep.image}</span>
                </p>

                {/* Replicas status */}
                <div className="bg-slate-950 p-3 rounded-lg border border-slate-800/80 mb-4 font-mono text-xs">
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span>Replicas Available:</span>
                    <strong className="text-white text-sm">
                      {dep.replicas_available} / {dep.replicas_desired}
                    </strong>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-500 h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, (dep.replicas_available / Math.max(1, dep.replicas_desired)) * 100)}%`
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-800/80">
                <button
                  onClick={() => handleRestartDeployment(dep)}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-medium transition flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Rollout Restart</span>
                </button>
                <button
                  onClick={() => {
                    setScalingDeployment(dep);
                    setTargetReplicas(dep.replicas_desired);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition flex items-center gap-1.5"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Scale Pods</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Nodes & Hardware Telemetry */}
      {activeTab === 'nodes' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(overview?.nodes || []).map(node => (
            <div
              key={node.name}
              className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <ServerIcon className="w-4 h-4 text-purple-400" />
                  <div>
                    <h4 className="text-sm font-bold text-white font-mono">{node.name}</h4>
                    <span className="text-[10px] text-slate-500 font-mono uppercase">{node.role}</span>
                  </div>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {node.status}
                </span>
              </div>

              {/* Telemetry Progress Bars */}
              <div className="space-y-3 font-mono text-xs">
                <div>
                  <div className="flex items-center justify-between text-slate-400 mb-1 text-[11px]">
                    <span>CPU Usage ({node.cpu_cores} Cores):</span>
                    <strong className="text-white">{node.cpu_usage_percent}%</strong>
                  </div>
                  <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="bg-cyan-500 h-full rounded-full transition-all"
                      style={{ width: `${node.cpu_usage_percent}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-slate-400 mb-1 text-[11px]">
                    <span>RAM Usage ({node.mem_total_gb} GB):</span>
                    <strong className="text-white">{node.mem_usage_percent}%</strong>
                  </div>
                  <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="bg-purple-500 h-full rounded-full transition-all"
                      style={{ width: `${node.mem_usage_percent}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-slate-400 mb-1 text-[11px]">
                    <span>Pods Capacity:</span>
                    <strong className="text-white">{node.pods_count} / {node.pods_capacity}</strong>
                  </div>
                  <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all"
                      style={{ width: `${(node.pods_count / node.pods_capacity) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* IPs & Version */}
              <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono text-slate-400 space-y-1">
                <div className="flex items-center justify-between">
                  <span>Internal IP:</span>
                  <span className="text-slate-200">{node.internal_ip}</span>
                </div>
                {node.external_ip && (
                  <div className="flex items-center justify-between">
                    <span>External IP:</span>
                    <span className="text-cyan-400">{node.external_ip}</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span>Version:</span>
                  <span className="text-slate-500">{node.k8s_version}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: Networking & Ingress */}
      {activeTab === 'networking' && (
        <div className="space-y-6">
          {/* Services Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="bg-slate-950 p-3.5 border-b border-slate-800">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Kubernetes Services
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Service Name</th>
                    <th className="py-3 px-4">Namespace</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Cluster IP</th>
                    <th className="py-3 px-4">External IP / Host</th>
                    <th className="py-3 px-4">Ports</th>
                    <th className="py-3 px-4 text-right">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(overview?.services || []).map(svc => (
                    <tr key={svc.name} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-bold text-white">{svc.name}</td>
                      <td className="py-2.5 px-4 text-slate-400">{svc.namespace}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                            svc.type === 'LoadBalancer'
                              ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {svc.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-300">{svc.cluster_ip}</td>
                      <td className="py-2.5 px-4 text-cyan-400 truncate max-w-xs">{svc.external_ip || '-'}</td>
                      <td className="py-2.5 px-4 text-slate-200">{svc.ports}</td>
                      <td className="py-2.5 px-4 text-right text-slate-500">{svc.age}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Ingresses Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="bg-slate-950 p-3.5 border-b border-slate-800">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                Ingress Routes
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-4">Ingress Name</th>
                    <th className="py-3 px-4">Namespace</th>
                    <th className="py-3 px-4">Hosts</th>
                    <th className="py-3 px-4">Paths</th>
                    <th className="py-3 px-4">TLS SSL</th>
                    <th className="py-3 px-4 text-right">Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(overview?.ingresses || []).map(ing => (
                    <tr key={ing.name} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-bold text-white">{ing.name}</td>
                      <td className="py-2.5 px-4 text-slate-400">{ing.namespace}</td>
                      <td className="py-2.5 px-4 text-cyan-300">{ing.hosts.join(', ')}</td>
                      <td className="py-2.5 px-4 text-slate-300">{ing.paths.join(', ')}</td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          TLS Enabled
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-500">{ing.age}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Cluster Events */}
      {activeTab === 'events' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono text-xs">
              <thead>
                <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4 w-28">Type</th>
                  <th className="py-3 px-4 w-44">Reason</th>
                  <th className="py-3 px-4 w-64">Object</th>
                  <th className="py-3 px-4">Message</th>
                  <th className="py-3 px-4 text-right w-24">Age</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(overview?.events || []).map((ev, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          ev.type === 'Warning'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/40'
                            : 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                        }`}
                      >
                        {ev.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-bold text-white">{ev.reason}</td>
                    <td className="py-2.5 px-4 text-slate-300 truncate max-w-xs">{ev.object}</td>
                    <td className="py-2.5 px-4 text-slate-400">{ev.message}</td>
                    <td className="py-2.5 px-4 text-right text-slate-500">{ev.age}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scale Deployment Modal */}
      {scalingDeployment && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <Sliders className="w-4 h-4 text-blue-400" />
                <span>Scale Deployment: {scalingDeployment.name}</span>
              </div>
              <button
                onClick={() => setScalingDeployment(null)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Adjust the desired replica count for <strong>{scalingDeployment.namespace}/{scalingDeployment.name}</strong>. Kubernetes will perform zero-downtime scaling.
            </p>

            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-sm font-mono">
                <span className="text-slate-400">Desired Replicas:</span>
                <span className="text-2xl font-bold text-blue-400">{targetReplicas} pods</span>
              </div>

              {/* Slider */}
              <input
                type="range"
                min="0"
                max="10"
                value={targetReplicas}
                onChange={e => setTargetReplicas(Number(e.target.value))}
                className="w-full accent-blue-500 cursor-pointer"
              />

              <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                <span>0 (Stopped)</span>
                <span>5 Replicas</span>
                <span>10 Max</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setScalingDeployment(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleScaleDeployment}
                disabled={isScaling}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {isScaling ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Scaling...</span>
                  </>
                ) : (
                  <span>Apply New Scale ({targetReplicas})</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pod Logs Modal */}
      {activeLogPod && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <FileText className="w-4 h-4 text-blue-400" />
                <span>Live Pod Logs: {activeLogPod.name}</span>
              </div>
              <button
                onClick={() => setActiveLogPod(null)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-slate-400 bg-slate-950 p-2.5 rounded-lg border border-slate-800">
              <div>
                Namespace: <strong className="text-white">{activeLogPod.namespace}</strong>
              </div>
              <div>
                Node: <strong className="text-cyan-400">{activeLogPod.node}</strong>
              </div>
              <div>
                Status: <strong className="text-emerald-400">{activeLogPod.status}</strong>
              </div>
            </div>

            <div className="bg-black/90 p-4 rounded-xl border border-slate-800 text-slate-200 font-mono text-xs overflow-auto max-h-96 whitespace-pre leading-relaxed select-text">
              {loadingLogs ? (
                <div className="flex items-center gap-2 text-slate-400">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Connecting to pod stdout/stderr stream...</span>
                </div>
              ) : (
                podLogs
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(podLogs);
                  setCopiedLogs(true);
                  setTimeout(() => setCopiedLogs(false), 2000);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition flex items-center gap-1.5"
              >
                {copiedLogs ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Logs</span>
                  </>
                )}
              </button>
              <button
                onClick={() => setActiveLogPod(null)}
                className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Connect Cluster Modal */}
      {isConnectModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-xl w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <Boxes className="w-5 h-5 text-blue-400" />
                <span>Connect Kubernetes Cluster</span>
              </div>
              <button
                onClick={() => setIsConnectModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleConnectCluster} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Cluster Display Name</label>
                <input
                  type="text"
                  placeholder="e.g. AWS EKS Production, Staging GKE, Minikube"
                  value={newClusterName}
                  onChange={e => setNewClusterName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-blue-500"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Environment Tier</label>
                <select
                  value={newClusterEnv}
                  onChange={e => setNewClusterEnv(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-blue-500"
                >
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1 font-mono">
                  Kubeconfig YAML Content (Encrypted AES-256)
                </label>
                <textarea
                  rows={8}
                  placeholder="Paste your ~/.kube/config content here..."
                  value={newKubeconfig}
                  onChange={e => setNewKubeconfig(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 font-mono text-xs text-slate-200 outline-none focus:border-blue-500 leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsConnectModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition disabled:opacity-50"
                >
                  {isConnecting ? 'Connecting...' : 'Connect Cluster'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
