import React, { useState, useEffect } from 'react';
import {
  X,
  Layers,
  Search,
  Database,
  Zap,
  Shield,
  Activity,
  HardDrive,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  Play,
  RefreshCw,
  Server as ServerIcon,
  Eye,
  EyeOff
} from 'lucide-react';
import { AppTemplate, Server, AppDeployResponse } from '../types';
import { api } from '../services/api';

interface AppStoreModalProps {
  servers: Server[];
  onClose: () => void;
}

export const AppStoreModal: React.FC<AppStoreModalProps> = ({ servers, onClose }) => {
  const [templates, setTemplates] = useState<AppTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<AppTemplate | null>(null);
  const [selectedServerId, setSelectedServerId] = useState<number>(servers[0]?.id || 1);
  const [appName, setAppName] = useState('');
  const [port, setPort] = useState<number>(5432);
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployResult, setDeployResult] = useState<AppDeployResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getAppTemplates()
      .then((data) => {
        setTemplates(data);
        if (data.length > 0) {
          handleSelectTemplate(data[0]);
        }
      })
      .catch((err) => setError('Failed to load application templates'))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSelectTemplate = (tmpl: AppTemplate) => {
    setSelectedTemplate(tmpl);
    setAppName(`${tmpl.id.split('-')[0]}-app`);
    setPort(tmpl.default_port);
    const defaults: Record<string, string> = {};
    tmpl.env_vars.forEach((ev) => {
      defaults[ev.name] = ev.default_value;
    });
    setEnvValues(defaults);
    setDeployResult(null);
    setError(null);
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate || !selectedServerId || !appName.trim()) return;

    setIsDeploying(true);
    setError(null);
    setDeployResult(null);

    try {
      const res = await api.deployApp({
        server_id: selectedServerId,
        template_id: selectedTemplate.id,
        app_name: appName.trim(),
        port: Number(port),
        env_values: envValues
      });
      setDeployResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Deployment failed';
      setError(msg);
    } finally {
      setIsDeploying(false);
    }
  };

  const getTemplateIcon = (icon: string) => {
    switch (icon) {
      case 'Database': return <Database className="w-5 h-5 text-blue-400" />;
      case 'Zap': return <Zap className="w-5 h-5 text-amber-400" />;
      case 'Shield': return <Shield className="w-5 h-5 text-emerald-400" />;
      case 'Activity': return <Activity className="w-5 h-5 text-cyan-400" />;
      case 'HardDrive': return <HardDrive className="w-5 h-5 text-purple-400" />;
      case 'Cpu': return <Cpu className="w-5 h-5 text-rose-400" />;
      default: return <Layers className="w-5 h-5 text-blue-400" />;
    }
  };

  const filteredTemplates = templates.filter((t) => {
    const matchesSearch = t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          t.description.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Docker Compose App Store</h3>
              <p className="text-xs text-slate-400">1-Click verified production stacks for databases, proxies, and observability</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body: Split Catalog & Deploy Form */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-800">
          {/* Left Column: Template Catalog */}
          <div className="md:col-span-6 p-5 overflow-y-auto space-y-4">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search stacks (e.g. Postgres, Redis)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
              {['all', 'database', 'ingress', 'observability', 'storage', 'messaging'].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md capitalize font-medium transition ${
                    categoryFilter === cat
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800/80 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Template List Cards */}
            <div className="space-y-2.5">
              {filteredTemplates.map((tmpl) => {
                const isSelected = selectedTemplate?.id === tmpl.id;
                return (
                  <div
                    key={tmpl.id}
                    onClick={() => handleSelectTemplate(tmpl)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition ${
                      isSelected
                        ? 'bg-indigo-950/20 border-indigo-500/50 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                        {getTemplateIcon(tmpl.icon)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-semibold text-white">{tmpl.name}</h4>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                            v{tmpl.version}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{tmpl.description}</p>
                        <div className="mt-2 flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                          <span>Default Port: <strong className="text-slate-300">{tmpl.default_port}</strong></span>
                          <span>&bull;</span>
                          <span>Category: <strong className="text-slate-300 capitalize">{tmpl.category}</strong></span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Deployment Configuration */}
          <div className="md:col-span-6 p-5 overflow-y-auto space-y-4 bg-slate-900/40">
            {selectedTemplate ? (
              <form onSubmit={handleDeploy} className="space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                  <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                    {getTemplateIcon(selectedTemplate.icon)}
                    Deploy: {selectedTemplate.name}
                  </h4>
                  <span className="text-[11px] text-indigo-400 font-mono">
                    Compose Template
                  </span>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                    {error}
                  </div>
                )}

                {/* Target Server Selection */}
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Target Node / Host *</label>
                  <select
                    value={selectedServerId}
                    onChange={(e) => setSelectedServerId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-indigo-500"
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.ip_address}) - {s.status.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>

                {/* App Name and Primary Port */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Stack Name *</label>
                    <input
                      type="text"
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Primary Port *</label>
                    <input
                      type="number"
                      value={port}
                      onChange={(e) => setPort(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-indigo-500"
                      required
                    />
                  </div>
                </div>

                {/* Environment Variables Form */}
                {selectedTemplate.env_vars.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-slate-800">
                    <span className="text-slate-400 font-medium block">Environment & Credentials</span>
                    {selectedTemplate.env_vars.map((ev) => {
                      const isSecret = ev.is_secret;
                      const isVisible = showSecrets[ev.name];
                      return (
                        <div key={ev.name}>
                          <label className="block text-slate-400 text-[11px] mb-1">
                            {ev.label} <code className="text-slate-500">({ev.name})</code>
                          </label>
                          <div className="relative">
                            <input
                              type={isSecret && !isVisible ? 'password' : 'text'}
                              value={envValues[ev.name] || ''}
                              onChange={(e) =>
                                setEnvValues({ ...envValues, [ev.name]: e.target.value })
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-indigo-500 pr-9 text-xs"
                            />
                            {isSecret && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShowSecrets({ ...showSecrets, [ev.name]: !isVisible })
                                }
                                className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-300"
                              >
                                {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Deploy Button */}
                <div className="pt-3">
                  <button
                    type="submit"
                    disabled={isDeploying}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
                  >
                    {isDeploying ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Deploying Compose Stack...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Deploy {selectedTemplate.name}</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Deployment Results Output */}
                {deployResult && (
                  <div className="mt-4 p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 font-mono text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-4 h-4" />
                        Deployment {deployResult.success ? 'Successful' : 'Failed'}
                      </span>
                      <span className="text-slate-500">{deployResult.duration_ms} ms</span>
                    </div>
                    <pre className="p-2.5 rounded bg-slate-900 border border-slate-800/80 text-slate-300 overflow-x-auto max-h-40 whitespace-pre-wrap text-[10px]">
                      {deployResult.output}
                    </pre>
                  </div>
                )}
              </form>
            ) : (
              <div className="py-24 text-center text-slate-500">
                Select an application stack from the catalog to configure and deploy.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
