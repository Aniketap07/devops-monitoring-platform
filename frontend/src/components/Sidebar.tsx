import React from 'react';
import {
  Home,
  Server,
  Globe,
  Wifi,
  ShieldCheck,
  Boxes,
  Layers,
  Activity,
  Sparkles,
  GitBranch,
  Terminal,
  FileText,
  Bell,
  FileBarChart,
  Settings,
  RefreshCw,
  PlusCircle,
  Users,
  LogOut,
  UserCheck,
  Bot
} from 'lucide-react';
import { SystemHealth } from '../types';
import { useAuth } from '../context/AuthContext';
import { formatISTDateTime } from '../utils/timeUtils';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  health: SystemHealth | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onOpenProfile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  health,
  onRefresh,
  isRefreshing = false,
  onOpenProfile
}) => {
  const { user, hasPermission, isAdmin, logout } = useAuth();

  const allNavItems = [
    { id: 'overview', label: 'Dashboard', icon: Home, module: 'overview' },
    { id: 'servers', label: 'Servers & Services', icon: Server, module: 'servers' },
    { id: 'sites', label: 'Site & SSL Manager', icon: Globe, module: 'servers' },
    { id: 'ping', label: 'Ping Monitor', icon: Wifi, module: 'network' },
    { id: 'docker', label: 'Docker', icon: Boxes, module: 'docker' },
    { id: 'k8s', label: 'Kubernetes', icon: Layers, module: 'k8s' },
    { id: 'pipelines', label: 'Pipeline Status', icon: GitBranch, module: 'pipelines' },
    { id: 'studio', label: 'CI/CD Studio', icon: Sparkles, module: 'pipelines' },
    { id: 'ansible', label: 'Ansible Hub', icon: Terminal, module: 'ansible' },
    { id: 'logs', label: 'Logs & Analytics', icon: FileText, module: 'audit' },
    { id: 'alerts', label: 'Alerts & Notifications', icon: Bell, module: 'alerts', badge: 3 },
    { id: 'watchdog', label: 'Self-Healing Watchdog', icon: Bot, module: 'alerts' },
    { id: 'reports', label: 'Reports', icon: FileBarChart, module: 'overview' },
    { id: 'users', label: 'User Management', icon: Users, module: 'users', adminOnly: true },
    { id: 'settings', label: 'Settings & Audit', icon: Settings, module: 'settings' }
  ];

  const visibleNavItems = allNavItems.filter((item) => {
    if (isAdmin) return true;
    if (item.adminOnly) return false;
    return hasPermission(item.module || item.id, 'read_only');
  });

  return (
    <aside className="w-64 bg-[#0B1120] border-r border-[#263449] flex flex-col h-screen select-none shrink-0 font-sans">
      {/* Brand Header */}
      <div className="h-18 flex items-center px-5 border-b border-[#263449] gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 via-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25 shrink-0">
          <svg className="w-6 h-6 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2z" opacity="0.3"/>
            <path d="M7 12c1.5-2 3.5-3 5-3s3.5 1 5 3-3.5 3-5 3-3.5-1-5-3z"/>
            <circle cx="9" cy="12" r="1.5"/>
            <circle cx="15" cy="12" r="1.5"/>
          </svg>
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight text-white flex items-center gap-1.5 leading-tight">
            DevOpsHub
          </h1>
          <p className="text-[11px] text-[#94A3B8] font-medium">Monitor &bull; Manage &bull; Automate</p>
        </div>
      </div>

      {/* Navigation List */}
      <div className="p-3.5 flex-1 space-y-1 overflow-y-auto custom-scrollbar">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setCurrentTab(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'bg-[#1E293B] text-[#F8FAFC] border border-[#263449] font-bold shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B]/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#38BDF8]' : 'text-[#94A3B8]'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge !== undefined && (
                <span className="w-5 h-5 flex items-center justify-center text-[10px] font-bold rounded-full bg-[#F43F5E] text-white shadow-sm">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* User Session Bar */}
      {user && (
        <div className="px-3.5 py-2.5 border-t border-[#263449] bg-[#0B1120] flex items-center justify-between">
          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-2.5 min-w-0 hover:opacity-80 transition cursor-pointer text-left"
            title="Open user profile settings"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">
              {user.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <span className="text-xs font-semibold text-[#F8FAFC] block truncate leading-tight">
                {user.full_name || user.username}
              </span>
              <span className={`text-[10px] font-medium capitalize ${user.role === 'admin' ? 'text-[#A78BFA]' : 'text-[#38BDF8]'}`}>
                {user.role === 'admin' ? 'Administrator' : 'Standard User'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={logout}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F43F5E] hover:bg-[#1E293B] transition"
            title="Sign out of DevOpsHub"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bottom Status Card */}
      <div className="p-4 border-t border-[#263449] bg-[#0B1120] space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="w-6 h-6 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
          </div>
          <div>
            <span className="text-[11px] font-medium text-[#94A3B8] block leading-tight">System Status</span>
            <span className="text-xs font-bold text-[#10B981] block">All Systems Operational</span>
          </div>
        </div>

        <div className="text-[10px] font-mono">
          <span className="block text-[#94A3B8]">Last Updated</span>
          <span className="text-[#F8FAFC]">{formatISTDateTime(new Date(), false)} IST</span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="w-full py-2.5 px-4 rounded-xl bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-semibold transition flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>

        {/* Developer Credit Tag */}
        <div className="pt-2 border-t border-[#263449]/40 flex items-center justify-center gap-1.5 text-[10.5px] text-[#94A3B8] select-none">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
          <span>Develop &amp; Design by <strong className="text-[#38BDF8] font-semibold">Aniket Pandav</strong></span>
        </div>
      </div>
    </aside>
  );
};
