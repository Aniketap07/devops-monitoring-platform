import React, { useState, useEffect, useCallback } from 'react';
import {
  Code,
  GitBranch,
  Layers,
  Box,
  Globe,
  FileText,
  Copy,
  Check,
  Download,
  UploadCloud,
  RefreshCw,
  Sparkles,
  Server as ServerIcon,
  ShieldCheck,
  Terminal,
  ExternalLink,
  ChevronRight,
  Database,
  Radio,
  Sliders,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import {
  Server,
  AnalyzeRepoResponse,
  GenerateConfigResponse,
  DeployToServerResponse
} from '../types';
import { api } from '../services/api';

interface DevOpsStudioViewProps {
  servers: Server[];
}

export const DevOpsStudioView: React.FC<DevOpsStudioViewProps> = ({ servers }) => {
  // Scanner state
  const [repoUrl, setRepoUrl] = useState<string>('https://github.com/facebook/create-react-app');
  const [branch, setBranch] = useState<string>('main');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanResult, setScanResult] = useState<AnalyzeRepoResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Configuration form state
  const [appName, setAppName] = useState<string>('my-service');
  const [framework, setFramework] = useState<string>('nodejs');
  const [version, setVersion] = useState<string>('20');
  const [port, setPort] = useState<number>(3000);
  const [domain, setDomain] = useState<string>('app.example.com');
  const [enableSSL, setEnableSSL] = useState<boolean>(true);
  const [enableWebSocket, setEnableWebSocket] = useState<boolean>(true);
  const [databases, setDatabases] = useState<string[]>(['postgres', 'redis']);
  const [registryImage, setRegistryImage] = useState<string>('username/my-service:latest');
  const [targetBranch, setTargetBranch] = useState<string>('main');

  // Generated config bundle
  const [configBundle, setConfigBundle] = useState<GenerateConfigResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Active file tab
  const [activeTab, setActiveTab] = useState<'dockerfile' | 'docker_compose' | 'nginx_conf' | 'jenkinsfile' | 'env_example' | 'readme'>('dockerfile');
  const [copiedTab, setCopiedTab] = useState<string | null>(null);

  // Deploy modal state
  const [isDeployModalOpen, setIsDeployModalOpen] = useState<boolean>(false);
  const [deployServerId, setDeployServerId] = useState<number>(() => (servers.length > 0 ? servers[0].id : 1));
  const [deployPath, setDeployPath] = useState<string>('/opt/my-service');
  const [runComposeUp, setRunComposeUp] = useState<boolean>(true);
  const [isDeploying, setIsDeploying] = useState<boolean>(false);
  const [deployResult, setDeployResult] = useState<DeployToServerResponse | null>(null);

  // Trigger config generation
  const handleGenerate = useCallback(async () => {
    setIsGenerating(true);
    try {
      const bundle = await api.generateDevOpsConfig({
        repo_url: repoUrl.trim() || undefined,
        app_name: appName.trim() || 'my-service',
        framework,
        version,
        port: Number(port) || 3000,
        domain: domain.trim() || undefined,
        enable_ssl: enableSSL,
        enable_websocket: enableWebSocket,
        databases,
        registry_image: registryImage.trim() || undefined,
        target_branch: targetBranch.trim() || 'main'
      });
      setConfigBundle(bundle);
    } catch (err: any) {
      console.error('Failed to generate configs:', err);
    } finally {
      setIsGenerating(false);
    }
  }, [repoUrl, appName, framework, version, port, domain, enableSSL, enableWebSocket, databases, registryImage, targetBranch]);

  // Initial generation
  useEffect(() => {
    handleGenerate();
  }, [handleGenerate]);

  // Scan repository
  const handleAnalyzeRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim()) return;
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await api.analyzeGitRepo({
        repo_url: repoUrl.trim(),
        branch: branch.trim() || 'main'
      });
      setScanResult(res);

      // Auto-populate form
      if (res.repo_name) {
        setAppName(res.repo_name);
        setDeployPath(`/opt/${res.repo_name}`);
        setRegistryImage(`username/${res.repo_name}:latest`);
      }
      setFramework(res.framework);
      setVersion(res.version);
      setPort(res.detected_port);
      if (res.detected_databases && res.detected_databases.length > 0) {
        setDatabases(res.detected_databases);
      }
    } catch (err: any) {
      setScanError(err?.message || 'Failed to analyze repository. Check if the URL is valid.');
    } finally {
      setIsScanning(false);
    }
  };

  // Copy code to clipboard
  const handleCopy = (content: string, tabName: string) => {
    navigator.clipboard.writeText(content);
    setCopiedTab(tabName);
    setTimeout(() => setCopiedTab(null), 2000);
  };

  // Download individual file
  const handleDownloadFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Download all files as individual downloads or batch
  const handleDownloadAll = () => {
    if (!configBundle) return;
    handleDownloadFile('Dockerfile', configBundle.dockerfile);
    setTimeout(() => handleDownloadFile('docker-compose.yml', configBundle.docker_compose), 100);
    setTimeout(() => handleDownloadFile('nginx.conf', configBundle.nginx_conf), 200);
    setTimeout(() => handleDownloadFile('Jenkinsfile', configBundle.jenkinsfile), 300);
    setTimeout(() => handleDownloadFile('.env.example', configBundle.env_example), 400);
    setTimeout(() => handleDownloadFile('README.md', configBundle.readme), 500);
  };

  // Toggle database dependency
  const toggleDatabase = (db: string) => {
    setDatabases(prev => (prev.includes(db) ? prev.filter(d => d !== db) : [...prev, db]));
  };

  // Handle server deployment
  const handleDeployToServer = async () => {
    if (!configBundle || !deployServerId) return;
    setIsDeploying(true);
    setDeployResult(null);
    try {
      const res = await api.deployDevOpsBundleToServer({
        server_id: deployServerId,
        destination_path: deployPath.trim() || '/opt/my-app',
        run_compose_up: runComposeUp,
        config_bundle: configBundle
      });
      setDeployResult(res);
    } catch (err: any) {
      setDeployResult({
        success: false,
        message: err?.message || 'Deployment execution failed',
        deployed_files: [],
        duration_ms: 0
      });
    } finally {
      setIsDeploying(false);
    }
  };

  // Active code snippet
  const activeCode = configBundle
    ? activeTab === 'dockerfile'
      ? configBundle.dockerfile
      : activeTab === 'docker_compose'
      ? configBundle.docker_compose
      : activeTab === 'nginx_conf'
      ? configBundle.nginx_conf
      : activeTab === 'jenkinsfile'
      ? configBundle.jenkinsfile
      : activeTab === 'env_example'
      ? configBundle.env_example
      : configBundle.readme
    : '// Generating...';

  const activeFilename =
    activeTab === 'dockerfile'
      ? 'Dockerfile'
      : activeTab === 'docker_compose'
      ? 'docker-compose.yml'
      : activeTab === 'nginx_conf'
      ? 'nginx.conf'
      : activeTab === 'jenkinsfile'
      ? 'Jenkinsfile'
      : activeTab === 'env_example'
      ? '.env.example'
      : 'README.md';

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-white">DevOps Blueprint Studio</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-purple-500/10 text-purple-400 border border-purple-500/30">
                  SMART AUTO-GENERATOR
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Auto-generate battle-tested Jenkinsfile, Dockerfile, Docker Compose & Nginx configs directly from your Git repo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDeployModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-2"
            >
              <UploadCloud className="w-4 h-4" />
              <span>1-Click Deploy to Server</span>
            </button>
            <button
              onClick={handleDownloadAll}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
              title="Download all files"
            >
              <Download className="w-4 h-4 text-slate-400" />
              <span>Export All</span>
            </button>
          </div>
        </div>
      </div>

      {/* Step 1: Smart Git Repo Scanner */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <GitBranch className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Step 1: Paste Git Repository Link (Auto-Detection)</h3>
        </div>
        <p className="text-xs text-slate-400 mb-4">
          DevOpsHub scans your repository manifest files (package.json, requirements.txt, go.mod, etc.) to automatically configure the right framework, port, and databases.
        </p>

        <form onSubmit={handleAnalyzeRepo} className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <GitBranch className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="https://github.com/username/project.git"
              value={repoUrl}
              onChange={e => setRepoUrl(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500 font-mono"
            />
          </div>
          <div className="w-full sm:w-32">
            <input
              type="text"
              placeholder="Branch (main)"
              value={branch}
              onChange={e => setBranch(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500 font-mono"
            />
          </div>
          <button
            type="submit"
            disabled={isScanning || !repoUrl.trim()}
            className="w-full sm:w-auto px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isScanning ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Analyzing Repo...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Analyze & Auto-Detect</span>
              </>
            )}
          </button>
        </form>

        {scanError && (
          <div className="mt-3 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{scanError}</span>
          </div>
        )}

        {scanResult && (
          <div className="mt-4 p-4 rounded-xl bg-slate-950 border border-emerald-500/30 font-mono text-xs animate-in fade-in">
            <div className="flex items-center gap-2 text-emerald-400 font-semibold mb-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Auto-Detected {scanResult.framework_name} successfully!</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-slate-400 pt-2 border-t border-slate-800/80">
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">Detected Framework:</span>
                <strong className="text-white">{scanResult.framework_name}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">Default Port:</span>
                <strong className="text-cyan-400">:{scanResult.detected_port}</strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">Detected Databases:</span>
                <strong className="text-purple-400">
                  {scanResult.detected_databases.join(', ') || 'None required'}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 block uppercase">Identified Files:</span>
                <strong className="text-slate-300">
                  {scanResult.detected_files.join(', ') || 'Standard repository'}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Grid: Form Controls (Left) & Code Studio (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Configuration Controls */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sliders className="w-4 h-4 text-purple-400" />
                <span>Project Parameters</span>
              </div>
              <button
                onClick={handleGenerate}
                className="text-xs text-cyan-400 hover:text-cyan-300 font-medium flex items-center gap-1"
                title="Regenerate code"
              >
                <RefreshCw className={`w-3 h-3 ${isGenerating ? 'animate-spin' : ''}`} />
                <span>Update</span>
              </button>
            </div>

            {/* Framework & Runtime */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                Language / Framework
              </label>
              <select
                value={framework}
                onChange={e => {
                  const fw = e.target.value;
                  setFramework(fw);
                  if (fw === 'nodejs') { setPort(3000); setVersion('20'); }
                  else if (fw === 'python') { setPort(8000); setVersion('3.11'); }
                  else if (fw === 'go') { setPort(8080); setVersion('1.22'); }
                  else if (fw === 'java') { setPort(8080); setVersion('17'); }
                  else if (fw === 'php') { setPort(80); setVersion('8.2'); }
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-purple-500 font-medium"
              >
                <option value="nodejs">Node.js (Next.js, Express, NestJS)</option>
                <option value="python">Python (FastAPI, Django, Flask)</option>
                <option value="go">Go (Golang High-Speed Binary)</option>
                <option value="java">Java (Spring Boot / Maven)</option>
                <option value="php">PHP (Laravel / FPM)</option>
                <option value="static">Static HTML / React Vite Nginx</option>
              </select>
            </div>

            {/* App Name & Port */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                  Service Name
                </label>
                <input
                  type="text"
                  value={appName}
                  onChange={e => setAppName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-purple-500 font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                  Container Port
                </label>
                <input
                  type="number"
                  value={port}
                  onChange={e => setPort(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-purple-500 font-mono"
                />
              </div>
            </div>

            {/* Database & Cache Services */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2">
                Attached Databases & Services
              </label>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  { id: 'postgres', label: 'PostgreSQL' },
                  { id: 'redis', label: 'Redis Cache' },
                  { id: 'mysql', label: 'MySQL 8.0' },
                  { id: 'mongodb', label: 'MongoDB' }
                ].map(db => (
                  <button
                    type="button"
                    key={db.id}
                    onClick={() => toggleDatabase(db.id)}
                    className={`flex items-center gap-2 p-2 rounded-lg border text-left transition font-medium ${
                      databases.includes(db.id)
                        ? 'bg-purple-600/15 border-purple-500/40 text-purple-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Database className={`w-3.5 h-3.5 ${databases.includes(db.id) ? 'text-purple-400' : 'text-slate-500'}`} />
                    <span>{db.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Production Domain & Nginx */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                  Public Domain / Hostname
                </label>
                <input
                  type="text"
                  value={domain}
                  onChange={e => setDomain(e.target.value)}
                  placeholder="app.mycompany.com"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-500 font-mono"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Let's Encrypt SSL/TLS</span>
                </span>
                <input
                  type="checkbox"
                  checked={enableSSL}
                  onChange={e => setEnableSSL(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-800 text-cyan-500"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-cyan-400" />
                  <span>WebSocket Support</span>
                </span>
                <input
                  type="checkbox"
                  checked={enableWebSocket}
                  onChange={e => setEnableWebSocket(e.target.checked)}
                  className="rounded bg-slate-950 border-slate-800 text-cyan-500"
                />
              </div>
            </div>

            {/* CI/CD & Registry Settings */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1">
                  Docker Registry Image Tag
                </label>
                <input
                  type="text"
                  value={registryImage}
                  onChange={e => setRegistryImage(e.target.value)}
                  placeholder="username/app:latest"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 outline-none focus:border-purple-500 font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Code Studio & Tabbed Viewer */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm flex flex-col h-[700px]">
            {/* File Tabs Header */}
            <div className="bg-slate-950 border-b border-slate-800 p-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'dockerfile', label: 'Dockerfile', icon: Box, color: 'text-blue-400' },
                  { id: 'docker_compose', label: 'docker-compose.yml', icon: Layers, color: 'text-indigo-400' },
                  { id: 'nginx_conf', label: 'nginx.conf', icon: Globe, color: 'text-emerald-400' },
                  { id: 'jenkinsfile', label: 'Jenkinsfile', icon: GitBranch, color: 'text-amber-400' },
                  { id: 'env_example', label: '.env.example', icon: Code, color: 'text-purple-400' },
                  { id: 'readme', label: 'README.md', icon: FileText, color: 'text-slate-400' }
                ].map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition ${
                        isActive
                          ? 'bg-slate-800 text-white font-semibold border border-slate-700 shadow-sm'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${tab.color}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCopy(activeCode, activeTab)}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1.5"
                  title="Copy code"
                >
                  {copiedTab === activeTab ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => handleDownloadFile(activeFilename, activeCode)}
                  className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition flex items-center gap-1"
                  title="Download file"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            {/* Code Body */}
            <div className="flex-1 bg-slate-950 p-4 overflow-auto font-mono text-xs text-slate-300 leading-relaxed select-text">
              <pre className="whitespace-pre">{activeCode}</pre>
            </div>

            {/* Footer Bar */}
            <div className="bg-slate-950/80 border-t border-slate-800 px-4 py-2.5 flex items-center justify-between text-[11px] text-slate-400 font-mono">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Generated for {appName} ({framework})</span>
              </div>
              <div>
                <span>{activeCode.split('\n').length} lines</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 1-Click Deploy to Server Modal */}
      {isDeployModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-2xl relative space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-base font-semibold text-white">
                <UploadCloud className="w-5 h-5 text-indigo-400" />
                <span>Deploy DevOps Bundle to Server</span>
              </div>
              <button
                onClick={() => {
                  setIsDeployModalOpen(false);
                  setDeployResult(null);
                }}
                className="text-slate-400 hover:text-white text-xs font-mono"
              >
                ✕ Close
              </button>
            </div>

            <p className="text-xs text-slate-400">
              DevOpsHub will connect via SFTP to write the generated Dockerfile, docker-compose.yml, nginx.conf, and Jenkinsfile to the target server, and optionally launch the stack.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Target Linux Server</label>
                <select
                  value={deployServerId}
                  onChange={e => setDeployServerId(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500"
                >
                  {servers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.ip_address})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-300 block mb-1">Destination Directory on Server</label>
                <input
                  type="text"
                  value={deployPath}
                  onChange={e => setDeployPath(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-500 font-mono"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                <div>
                  <span className="font-semibold text-white block">Execute Docker Compose Up</span>
                  <span className="text-[11px] text-slate-400">Run `docker compose up -d` after uploading files</span>
                </div>
                <input
                  type="checkbox"
                  checked={runComposeUp}
                  onChange={e => setRunComposeUp(e.target.checked)}
                  className="rounded bg-slate-900 border-slate-700 text-indigo-500 w-4 h-4"
                />
              </div>
            </div>

            {deployResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs font-mono ${
                  deployResult.success
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  {deployResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                  <span>{deployResult.message}</span>
                </div>
                {deployResult.deployed_files && deployResult.deployed_files.length > 0 && (
                  <div className="text-[11px] text-slate-300 mt-1">
                    Deployed files: {deployResult.deployed_files.join(', ')}
                  </div>
                )}
                {deployResult.command_output && (
                  <pre className="mt-2 p-2 rounded bg-black/60 text-[10px] text-slate-300 max-h-32 overflow-auto whitespace-pre-wrap">
                    {deployResult.command_output}
                  </pre>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsDeployModalOpen(false);
                  setDeployResult(null);
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeployToServer}
                disabled={isDeploying || !deployServerId}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md transition flex items-center gap-1.5 disabled:opacity-50"
              >
                {isDeploying ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Deploying & Launching...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Confirm & Deploy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
