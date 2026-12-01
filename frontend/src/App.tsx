import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { LoginPage } from './components/LoginPage';
import { UserProfileModal } from './components/UserProfileModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { AuthProvider, useAuth } from './context/AuthContext';

// Dynamic Code-Split Lazy Imports
const DashboardView = lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const ServersView = lazy(() => import('./components/ServersView').then(m => ({ default: m.ServersView })));
const ServerMetricsModal = lazy(() => import('./components/ServerMetricsModal').then(m => ({ default: m.ServerMetricsModal })));
const WebTerminalModal = lazy(() => import('./components/WebTerminalModal').then(m => ({ default: m.WebTerminalModal })));
const DockerView = lazy(() => import('./components/DockerView').then(m => ({ default: m.DockerView })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const SiteMonitoringView = lazy(() => import('./components/SiteMonitoringView').then(m => ({ default: m.SiteMonitoringView })));
const NetworkMonitoringView = lazy(() => import('./components/NetworkMonitoringView').then(m => ({ default: m.NetworkMonitoringView })));
const PingMonitorView = lazy(() => import('./components/PingMonitorView').then(m => ({ default: m.PingMonitorView })));
const DevOpsStudioView = lazy(() => import('./components/DevOpsStudioView').then(m => ({ default: m.DevOpsStudioView })));
const AnsibleView = lazy(() => import('./components/AnsibleView').then(m => ({ default: m.AnsibleView })));
const CentralizedLogsView = lazy(() => import('./components/CentralizedLogsView').then(m => ({ default: m.CentralizedLogsView })));
const KubernetesView = lazy(() => import('./components/KubernetesView').then(m => ({ default: m.KubernetesView })));
const AlertManagementView = lazy(() => import('./components/AlertManagementView').then(m => ({ default: m.AlertManagementView })));
const WatchdogView = lazy(() => import('./components/WatchdogView').then(m => ({ default: m.WatchdogView })));
const PipelineStatusView = lazy(() => import('./components/PipelineStatusView').then(m => ({ default: m.PipelineStatusView })));
const UserManagementView = lazy(() => import('./components/UserManagementView').then(m => ({ default: m.UserManagementView })));
const ReportsView = lazy(() => import('./components/ReportsView').then(m => ({ default: m.ReportsView })));

const ViewFallback = () => (
  <div className="py-24 flex flex-col items-center justify-center text-slate-400 gap-3">
    <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    <span className="text-xs font-mono text-slate-400">Loading module...</span>
  </div>
);
import {
  Server,
  DockerContainer,
  DockerHost,
  AuditLog,
  SystemHealth,
  AppSettings,
  ConnectionTestResult
} from './types';
import { api } from './services/api';
import { ShieldAlert } from 'lucide-react';

function AuthenticatedApp() {
  const { user, hasPermission, isAdmin } = useAuth();

  const [currentTab, setCurrentTab] = useState<
    | 'overview'
    | 'servers'
    | 'network'
    | 'ping'
    | 'ssl'
    | 'docker'
    | 'k8s'
    | 'services'
    | 'pipelines'
    | 'sites'
    | 'studio'
    | 'ansible'
    | 'logs'
    | 'alerts'
    | 'watchdog'
    | 'reports'
    | 'users'
    | 'settings'
  >('overview');

  const [networkTargetServerId, setNetworkTargetServerId] = useState<number | null>(null);
  const [userProfileOpen, setUserProfileOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Application Data
  const [servers, setServers] = useState<Server[]>([]);
  const [dockerHosts, setDockerHosts] = useState<DockerHost[]>([]);
  const [selectedHost, setSelectedHost] = useState<DockerHost | null>(null);
  const [containers, setContainers] = useState<DockerContainer[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  // States
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isAutoRefresh, setIsAutoRefresh] = useState(true);
  const [activeMetricsServer, setActiveMetricsServer] = useState<Server | null>(null);
  const [activeTerminalServer, setActiveTerminalServer] = useState<Server | null>(null);
  const [testingServerId, setTestingServerId] = useState<number | null>(null);

  // Global keyboard shortcuts (Ctrl+K / Cmd+K for Command Palette)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Fetch all initial data
  const loadData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [healthData, serversData, hostsData, auditData, settingsData] = await Promise.allSettled([
        api.getHealth(),
        api.getServers(),
        api.getDockerHosts(),
        api.getAuditLogs(50),
        api.getSettings()
      ]);

      if (healthData.status === 'fulfilled') setHealth(healthData.value);
      if (serversData.status === 'fulfilled') setServers(serversData.value);
      if (auditData.status === 'fulfilled') setAuditLogs(auditData.value);
      if (settingsData.status === 'fulfilled') setSettings(settingsData.value);

      if (hostsData.status === 'fulfilled' && hostsData.value.length > 0) {
        setDockerHosts(hostsData.value);
        try {
          const containerList = selectedHost
            ? await api.getContainers(selectedHost.id)
            : await api.getAllContainers();
          setContainers(containerList);
        } catch {
          // host might be offline
        }
      }
    } catch (err) {
      console.error('Failed to load application data:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [selectedHost]);

  // Initial load
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Refresh containers only
  const refreshContainers = async () => {
    try {
      const containerList = selectedHost
        ? await api.getContainers(selectedHost.id)
        : await api.getAllContainers();
      setContainers(containerList);
    } catch {
      // offline
    }
  };

  // Test connection handler
  const handleTestConnection = async (serverId: number): Promise<ConnectionTestResult> => {
    setTestingServerId(serverId);
    try {
      const result = await api.testConnection(serverId);
      setServers((prev) =>
        prev.map((s) =>
          s.id === serverId
            ? {
                ...s,
                status: result.success ? 'online' : 'error',
                status_message: result.message
              }
            : s
        )
      );
      return result;
    } catch (err: any) {
      const failResult: ConnectionTestResult = {
        success: false,
        message: err.message || 'Connection failed',
        tested_at: new Date().toISOString()
      };
      setServers((prev) =>
        prev.map((s) =>
          s.id === serverId ? { ...s, status: 'error', status_message: failResult.message } : s
        )
      );
      return failResult;
    } finally {
      setTestingServerId(null);
    }
  };

  // Auto-refresh interval (every 15s)
  useEffect(() => {
    if (!isAutoRefresh) return;
    const interval = setInterval(() => {
      loadData();
    }, 15000);
    return () => clearInterval(interval);
  }, [isAutoRefresh, loadData]);

  // When selected host changes, load its containers
  useEffect(() => {
    if (selectedHost) {
      refreshContainers();
    }
  }, [selectedHost?.id]);

  return (
    <div className="flex h-screen bg-[#080C14] text-[#F8FAFC] overflow-hidden font-sans app-canvas">
      {/* Sidebar */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={(tab) => setCurrentTab(tab as any)}
        health={health}
        onOpenProfile={() => setUserProfileOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          currentTab={currentTab}
          health={health}
          isAutoRefresh={isAutoRefresh}
          setIsAutoRefresh={setIsAutoRefresh}
          onRefresh={loadData}
          isRefreshing={isRefreshing}
          onNavigateTab={(tab) => setCurrentTab(tab as any)}
          onOpenProfile={() => setUserProfileOpen(true)}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />

        <main className="flex-1 overflow-y-auto">
          <Suspense fallback={<ViewFallback />}>
          {currentTab === 'overview' && (
            <DashboardView
              servers={servers}
              containers={containers}
              auditLogs={auditLogs}
              health={health}
              onSelectServer={(server) => setActiveMetricsServer(server)}
              onOpenTerminal={(server) => setActiveTerminalServer(server)}
              onNavigateTab={(tab) => setCurrentTab(tab as any)}
              onTestConnection={handleTestConnection}
              testingServerId={testingServerId}
              onRefresh={loadData}
              isRefreshing={isRefreshing}
            />
          )}

          {(currentTab === 'servers' || currentTab === 'services') && (
            <ServersView
              servers={servers}
              onRefresh={loadData}
              onOpenMetrics={(server) => setActiveMetricsServer(server)}
              onOpenTerminal={(server) => setActiveTerminalServer(server)}
              onNavigateToNetwork={(serverId) => {
                setNetworkTargetServerId(serverId);
                setCurrentTab('network');
              }}
              onTestConnection={handleTestConnection}
              testingServerId={testingServerId}
            />
          )}

          {currentTab === 'network' && (
            <NetworkMonitoringView
              servers={servers}
              initialServerId={networkTargetServerId}
            />
          )}

          {currentTab === 'ping' && (
            <PingMonitorView
              servers={servers}
            />
          )}

          {currentTab === 'docker' && (
            <DockerView
              hosts={dockerHosts}
              selectedHost={selectedHost}
              setSelectedHost={setSelectedHost}
              containers={containers}
              onRefreshContainers={refreshContainers}
              isRefreshing={isRefreshing}
            />
          )}

          {currentTab === 'k8s' && (
            <KubernetesView />
          )}

          {(currentTab === 'sites' || currentTab === 'ssl') && (
            <SiteMonitoringView
              servers={servers}
              initialTab={currentTab === 'ssl' ? 'ssl' : 'sites'}
            />
          )}

          {currentTab === 'pipelines' && (
            <PipelineStatusView />
          )}

          {currentTab === 'studio' && (
            <DevOpsStudioView servers={servers} />
          )}

          {currentTab === 'ansible' && (
            <AnsibleView servers={servers} />
          )}

          {currentTab === 'logs' && (
            <CentralizedLogsView servers={servers} />
          )}

          {currentTab === 'reports' && (
            <ReportsView servers={servers} />
          )}

          {currentTab === 'alerts' && (
            <AlertManagementView onNavigateToWatchdog={() => setCurrentTab('watchdog')} />
          )}

          {currentTab === 'watchdog' && (
            <WatchdogView servers={servers} />
          )}

          {currentTab === 'users' && (
            isAdmin || hasPermission('users', 'read_only') ? (
              <div className="p-6">
                <UserManagementView />
              </div>
            ) : (
              <div className="p-12 text-center">
                <div className="inline-flex p-3 rounded-2xl bg-red-950/40 text-red-400 border border-red-800/60 mb-3">
                  <ShieldAlert className="w-8 h-8" />
                </div>
                <h2 className="text-base font-bold text-white">Access Denied</h2>
                <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
                  Your account does not possess sufficient administrative privileges to access User Management.
                </p>
              </div>
            )
          )}

          {currentTab === 'settings' && (
            <SettingsView
              settings={settings}
              health={health}
              auditLogs={auditLogs}
              onRefreshSettings={loadData}
              onRefreshAudit={loadData}
            />
          )}
          </Suspense>
        </main>
      </div>

      {/* User Profile & Security Modal */}
      <UserProfileModal
        isOpen={userProfileOpen}
        onClose={() => setUserProfileOpen(false)}
      />

      {/* Global Command Palette & Quick Search Modal */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigateTab={(tab) => setCurrentTab(tab as any)}
        servers={servers}
        containers={containers}
        onOpenTerminal={(server) => setActiveTerminalServer(server)}
        onSelectServer={(server) => setActiveMetricsServer(server)}
        onRunHealthCheck={loadData}
      />

      {/* Server Telemetry Metrics Modal */}
      <Suspense fallback={null}>
        {activeMetricsServer && (
          <ServerMetricsModal
            server={activeMetricsServer}
            onClose={() => setActiveMetricsServer(null)}
          />
        )}

        {/* Web SSH Terminal Modal */}
        {activeTerminalServer && (
          <WebTerminalModal
            server={activeTerminalServer}
            onClose={() => setActiveTerminalServer(null)}
          />
        )}
      </Suspense>
    </div>
  );
}

function AppRoot() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-300">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white mb-4 shadow-xl shadow-blue-500/30">
          <svg className="w-7 h-7 text-white animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2z" opacity="0.3"/>
            <path d="M7 12c1.5-2 3.5-3 5-3s3.5 1 5 3-3.5 3-5 3-3.5-1-5-3z"/>
          </svg>
        </div>
        <div className="text-sm font-semibold text-white tracking-wide">DevOpsHub</div>
        <div className="text-xs text-slate-500 mt-2 flex items-center gap-2">
          <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <span>Validating cryptographic session & permissions...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return <AuthenticatedApp />;
}

export function App() {
  return (
    <AuthProvider>
      <AppRoot />
    </AuthProvider>
  );
}

export default App;
