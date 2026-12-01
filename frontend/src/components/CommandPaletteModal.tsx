import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Server as ServerIcon,
  Box,
  Globe,
  Bot,
  Zap,
  LayoutDashboard,
  Radio,
  Cpu,
  Layers,
  FileText,
  Bell,
  GitBranch,
  ShieldCheck,
  Settings,
  Users,
  Terminal,
  RefreshCw,
  Sun,
  Moon,
  ArrowRight,
  CornerDownLeft,
  X,
  Play
} from 'lucide-react';
import { Server, DockerContainer, SiteMonitor, AutoRecoveryRule } from '../types';
import { api } from '../services/api';

export type CommandCategory = 'all' | 'nav' | 'servers' | 'containers' | 'sites' | 'watchdog' | 'actions';

export interface CommandItem {
  id: string;
  category: 'nav' | 'servers' | 'containers' | 'sites' | 'watchdog' | 'actions';
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ReactNode;
  keywords?: string[];
  action: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tab: string, extra?: any) => void;
  servers?: Server[];
  containers?: DockerContainer[];
  onOpenTerminal?: (server: Server) => void;
  onSelectServer?: (server: Server) => void;
  onRunHealthCheck?: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onNavigateTab,
  servers = [],
  containers = [],
  onOpenTerminal,
  onSelectServer,
  onRunHealthCheck
}) => {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CommandCategory>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Dynamic extra entities
  const [sites, setSites] = useState<SiteMonitor[]>([]);
  const [watchdogRules, setWatchdogRules] = useState<AutoRecoveryRule[]>([]);
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load sites and watchdog rules when opened
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }

    // Auto focus
    setTimeout(() => {
      inputRef.current?.focus();
    }, 50);

    let isMounted = true;
    setIsLoadingEntities(true);

    Promise.allSettled([
      api.getSites(),
      api.getWatchdogRules()
    ]).then(([sitesRes, wdRes]) => {
      if (!isMounted) return;
      if (sitesRes.status === 'fulfilled') setSites(sitesRes.value || []);
      if (wdRes.status === 'fulfilled') setWatchdogRules(wdRes.value || []);
      setIsLoadingEntities(false);
    });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Build command item index
  const allItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];

    // 1. Navigation items
    const navs: { id: string; tab: string; title: string; subtitle: string; icon: React.ReactNode; keywords: string[] }[] = [
      { id: 'nav-overview', tab: 'overview', title: 'Dashboard & Infrastructure Overview', subtitle: 'Live telemetry, system health, resource utilization', icon: <LayoutDashboard className="w-4 h-4 text-blue-400" />, keywords: ['home', 'main', 'summary', 'metrics'] },
      { id: 'nav-servers', tab: 'servers', title: 'Servers & Linux Services', subtitle: 'Manage SSH configs, systemd daemons, remote nodes', icon: <ServerIcon className="w-4 h-4 text-emerald-400" />, keywords: ['nodes', 'hosts', 'linux', 'vps', 'ec2', 'ssh'] },
      { id: 'nav-watchdog', tab: 'watchdog', title: 'Self-Healing & Service Watchdog', subtitle: 'Auto-recovery rules, daemon watchdog, crash remediation', icon: <Bot className="w-4 h-4 text-amber-400" />, keywords: ['auto restart', 'recovery', 'heal', 'watchdog', 'crash'] },
      { id: 'nav-docker', tab: 'docker', title: 'Docker Containers & Images', subtitle: 'Inspect containers, inspect logs, container terminal', icon: <Box className="w-4 h-4 text-cyan-400" />, keywords: ['docker', 'containers', 'images', 'compose', 'docker-compose'] },
      { id: 'nav-sites', tab: 'sites', title: 'Site Monitoring & Uptime Probes', subtitle: 'HTTP/HTTPS health probes, response latency, status codes', icon: <Globe className="w-4 h-4 text-emerald-400" />, keywords: ['urls', 'endpoints', 'healthcheck', 'uptime', 'http'] },
      { id: 'nav-ssl', tab: 'ssl', title: 'SSL Certificate Tracker', subtitle: 'Certificate expiry dates, SAN domains, TLS validation', icon: <ShieldCheck className="w-4 h-4 text-purple-400" />, keywords: ['tls', 'https', 'certs', 'expiry', 'letsencrypt'] },
      { id: 'nav-network', tab: 'network', title: 'Network Telemetry & Connections', subtitle: 'Throughput rx/tx, active TCP connections, listening ports', icon: <Radio className="w-4 h-4 text-indigo-400" />, keywords: ['bandwidth', 'traffic', 'sockets', 'ports', 'firewall'] },
      { id: 'nav-ping', tab: 'ping', title: 'Ping & Latency Matrix', subtitle: 'Real-time ICMP packet loss and round-trip latency graphs', icon: <Cpu className="w-4 h-4 text-rose-400" />, keywords: ['icmp', 'loss', 'packet', 'rtt', 'continuous'] },
      { id: 'nav-k8s', tab: 'k8s', title: 'Kubernetes Cluster Manager', subtitle: 'Pods, deployments, namespaces, cluster nodes', icon: <Layers className="w-4 h-4 text-blue-500" />, keywords: ['k8s', 'kube', 'kubectl', 'pods', 'deployments'] },
      { id: 'nav-pipelines', tab: 'pipelines', title: 'CI/CD Pipeline Telemetry', subtitle: 'Jenkins builds, multibranch jobs, deployment stages', icon: <GitBranch className="w-4 h-4 text-amber-500" />, keywords: ['cicd', 'jenkins', 'builds', 'deploy', 'stages'] },
      { id: 'nav-ansible', tab: 'ansible', title: 'Ansible Hub & Playbooks', subtitle: 'Run ad-hoc playbooks and configure node fleets', icon: <FileText className="w-4 h-4 text-red-400" />, keywords: ['playbook', 'yaml', 'provisioning', 'automation'] },
      { id: 'nav-logs', tab: 'logs', title: 'Centralized Logs & Analytics', subtitle: 'Live syslog, docker logs, server-side log search', icon: <FileText className="w-4 h-4 text-yellow-400" />, keywords: ['syslog', 'errors', 'stream', 'journalctl'] },
      { id: 'nav-alerts', tab: 'alerts', title: 'Alert Management & Notification Channels', subtitle: 'Configure Slack, Telegram, Webhooks, active incidents', icon: <Bell className="w-4 h-4 text-rose-400" />, keywords: ['notifications', 'incidents', 'slack', 'telegram', 'email'] },
      { id: 'nav-users', tab: 'users', title: 'User Management & Roles', subtitle: 'RBAC permissions, developer accounts, activity logs', icon: <Users className="w-4 h-4 text-sky-400" />, keywords: ['accounts', 'team', 'rbac', 'permissions', 'admin'] },
      { id: 'nav-settings', tab: 'settings', title: 'Settings & Security Audit Logs', subtitle: 'System preferences, API keys, audit trail', icon: <Settings className="w-4 h-4 text-slate-400" />, keywords: ['preferences', 'config', 'security', 'audit'] }
    ];

    navs.forEach((n) => {
      items.push({
        id: n.id,
        category: 'nav',
        title: n.title,
        subtitle: n.subtitle,
        badge: 'VIEW',
        icon: n.icon,
        keywords: n.keywords,
        action: () => {
          onNavigateTab(n.tab);
          onClose();
        }
      });
    });

    // 2. Servers
    servers.forEach((s) => {
      items.push({
        id: `server-${s.id}`,
        category: 'servers',
        title: s.name,
        subtitle: `${s.ip_address}:${s.ssh_port} • ${s.status.toUpperCase()} • ${s.os_info || 'Linux'}`,
        badge: 'SERVER',
        icon: <ServerIcon className={`w-4 h-4 ${s.status === 'online' ? 'text-emerald-400' : 'text-rose-400'}`} />,
        keywords: [s.name, s.ip_address, String(s.ssh_port), s.os_info || '', s.status],
        action: () => {
          onNavigateTab('servers');
          if (onSelectServer) onSelectServer(s);
          onClose();
        }
      });

      // Quick SSH Action for online servers
      if (s.status === 'online' && onOpenTerminal) {
        items.push({
          id: `ssh-${s.id}`,
          category: 'actions',
          title: `Open SSH Terminal: ${s.name}`,
          subtitle: `Connect web SSH shell to ${s.ip_address}`,
          badge: 'SSH',
          icon: <Terminal className="w-4 h-4 text-purple-400" />,
          keywords: ['ssh', 'terminal', 'shell', 'bash', s.name, s.ip_address],
          action: () => {
            onOpenTerminal(s);
            onClose();
          }
        });
      }
    });

    // 3. Docker Containers
    containers.forEach((c) => {
      items.push({
        id: `container-${c.id}`,
        category: 'containers',
        title: c.name.replace(/^\//, ''),
        subtitle: `State: ${c.status} • Image: ${c.image}`,
        badge: 'DOCKER',
        icon: <Box className={`w-4 h-4 ${c.status === 'running' ? 'text-cyan-400' : 'text-slate-400'}`} />,
        keywords: [c.name, c.image, c.status, c.id],
        action: () => {
          onNavigateTab('docker');
          onClose();
        }
      });
    });

    // 4. Monitored Sites
    sites.forEach((site) => {
      items.push({
        id: `site-${site.id}`,
        category: 'sites',
        title: site.name || site.url,
        subtitle: `${site.url} • ${(site.status || 'UP').toUpperCase()} • ${site.check_interval}s interval`,
        badge: 'SITE',
        icon: <Globe className={`w-4 h-4 ${site.status === 'up' ? 'text-emerald-400' : 'text-rose-400'}`} />,
        keywords: [site.name, site.url, site.status || ''],
        action: () => {
          onNavigateTab('sites');
          onClose();
        }
      });
    });

    // 5. Watchdog Rules
    watchdogRules.forEach((rule) => {
      items.push({
        id: `rule-${rule.id}`,
        category: 'watchdog',
        title: rule.name,
        subtitle: `Target: ${rule.target_name} (${rule.target_type}) • ${rule.action_type} after ${rule.failure_threshold} fails • ${rule.is_enabled ? 'ENABLED' : 'DISABLED'}`,
        badge: 'WATCHDOG',
        icon: <Bot className={`w-4 h-4 ${rule.is_enabled ? 'text-amber-400' : 'text-slate-500'}`} />,
        keywords: [rule.name, rule.target_name, rule.target_type, rule.action_type],
        action: () => {
          onNavigateTab('watchdog');
          onClose();
        }
      });
    });

    // 6. Global Actions
    items.push({
      id: 'action-healthcheck',
      category: 'actions',
      title: 'Run Global Health Check',
      subtitle: 'Trigger full connectivity check across all registered servers and services',
      badge: 'ACTION',
      icon: <Play className="w-4 h-4 text-blue-400" />,
      keywords: ['health', 'check', 'ping', 'test', 'run'],
      action: () => {
        if (onRunHealthCheck) onRunHealthCheck();
        onClose();
      }
    });

    items.push({
      id: 'action-toggle-theme',
      category: 'actions',
      title: 'Toggle Theme (Dark / Light Mode)',
      subtitle: 'Switch application color palette',
      badge: 'THEME',
      icon: <Sun className="w-4 h-4 text-amber-400" />,
      keywords: ['theme', 'dark', 'light', 'mode', 'color'],
      action: () => {
        const isDark = document.documentElement.classList.contains('dark');
        if (isDark) {
          document.documentElement.classList.remove('dark');
          document.documentElement.classList.add('light');
          localStorage.setItem('devopshub_theme', 'light');
        } else {
          document.documentElement.classList.remove('light');
          document.documentElement.classList.add('dark');
          localStorage.setItem('devopshub_theme', 'dark');
        }
        onClose();
      }
    });

    return items;
  }, [servers, containers, sites, watchdogRules, onNavigateTab, onOpenTerminal, onSelectServer, onRunHealthCheck, onClose]);

  // Filter items based on query & category
  const filteredItems = useMemo(() => {
    let list = allItems;

    // Filter by Category
    if (categoryFilter !== 'all') {
      list = list.filter((item) => item.category === categoryFilter);
    }

    const q = query.trim().toLowerCase();
    if (!q) {
      return list.slice(0, 40); // show top items when query is empty
    }

    // Fuzzy substring match
    return list.filter((item) => {
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchSub = item.subtitle ? item.subtitle.toLowerCase().includes(q) : false;
      const matchKeywords = item.keywords ? item.keywords.some((k) => k.toLowerCase().includes(q)) : false;
      return matchTitle || matchSub || matchKeywords;
    }).slice(0, 40);
  }, [allItems, categoryFilter, query]);

  // Reset selected index when filtered list changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, categoryFilter]);

  // Keep selected item scrolled into view
  useEffect(() => {
    if (!listRef.current) return;
    const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
    if (selectedElement) {
      selectedElement.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1 < filteredItems.length ? prev + 1 : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 >= 0 ? prev - 1 : filteredItems.length - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredItems[selectedIndex]) {
          filteredItems[selectedIndex].action();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    },
    [filteredItems, selectedIndex, onClose]
  );

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#0b1320] border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] text-slate-200"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800 bg-[#0d1829]">
          <Search className="w-5 h-5 text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search servers, containers, sites, watchdog, or actions..."
            className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-block text-[10px] font-mono font-semibold bg-slate-800 text-slate-400 px-2 py-0.5 rounded border border-slate-700">
            ESC
          </kbd>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b border-slate-800/80 bg-slate-900/40 overflow-x-auto text-xs">
          {(
            [
              { key: 'all', label: 'All' },
              { key: 'nav', label: 'Navigation' },
              { key: 'servers', label: 'Servers' },
              { key: 'containers', label: 'Containers' },
              { key: 'sites', label: 'Sites' },
              { key: 'watchdog', label: 'Watchdog' },
              { key: 'actions', label: 'Actions' }
            ] as { key: CommandCategory; label: string }[]
          ).map((cat) => (
            <button
              key={cat.key}
              onClick={() => setCategoryFilter(cat.key)}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer shrink-0 ${
                categoryFilter === cat.key
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              {cat.label}
            </button>
          ))}
          {isLoadingEntities && (
            <RefreshCw className="w-3 h-3 text-slate-500 animate-spin ml-auto shrink-0" />
          )}
        </div>

        {/* Results List */}
        <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-slate-800/40 p-2">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-slate-500 text-xs">
              No matching commands or entities found for &quot;<span className="text-slate-300">{query}</span>&quot;
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition text-xs ${
                    isSelected
                      ? 'bg-blue-600/20 text-white border border-blue-500/30'
                      : 'text-slate-300 hover:bg-slate-800/40 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 pr-3">
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 shrink-0">
                      {item.icon}
                    </div>
                    <div className="truncate">
                      <div className="font-medium text-white truncate flex items-center gap-2">
                        <span>{item.title}</span>
                        {item.badge && (
                          <span
                            className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold tracking-wider ${
                              item.badge === 'SERVER'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : item.badge === 'DOCKER'
                                ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                                : item.badge === 'WATCHDOG'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : item.badge === 'SITE'
                                ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/30'
                                : item.badge === 'ACTION'
                                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isSelected && (
                      <span className="flex items-center gap-1 text-[11px] text-blue-400 font-mono">
                        <span>Select</span>
                        <CornerDownLeft className="w-3 h-3" />
                      </span>
                    )}
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts info */}
        <div className="px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-mono text-[10px]">
                ↑
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-mono text-[10px]">
                ↓
              </kbd>
              <span>to navigate</span>
            </span>
            <span className="flex items-center gap-1.5">
              <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-400 font-mono text-[10px]">
                ↵
              </kbd>
              <span>to select</span>
            </span>
          </div>
          <span className="font-mono text-slate-400">DevOps Control Plane</span>
        </div>
      </div>
    </div>
  );
};
