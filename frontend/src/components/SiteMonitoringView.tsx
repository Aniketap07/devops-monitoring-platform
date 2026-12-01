import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Globe,
  Plus,
  RefreshCw,
  Search,
  ExternalLink,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  Lock,
  Pause,
  Play,
  Trash2,
  Edit2,
  Activity,
  Zap,
  TrendingUp,
  ShieldCheck,
  ShieldAlert,
  FileText,
  Sliders,
  Server as ServerIcon,
  Check,
  AlertCircle,
  Bell,
  BellOff,
  SlidersHorizontal,
  Eye,
  BarChart2,
  X
} from 'lucide-react';
import {
  SiteMonitor,
  SiteCheckLog,
  SiteStats,
  SiteMonitorCreateInput,
  SiteTestProbeResult,
  SSLCertificateItem,
  Server,
  SiteDetailResponse
} from '../types';
import { api } from '../services/api';
import { formatISTTime, formatISTDate } from '../utils/timeUtils';

interface SiteMonitoringViewProps {
  servers?: Server[];
  initialTab?: 'sites' | 'ssl' | 'matrix';
}

export const SiteMonitoringView: React.FC<SiteMonitoringViewProps> = ({
  servers = [],
  initialTab = 'sites'
}) => {
  // Navigation Sub-tab
  const [activeSubTab, setActiveSubTab] = useState<'sites' | 'ssl' | 'matrix'>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveSubTab(initialTab);
    }
  }, [initialTab]);

  // Global State
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // =========================================================================
  // 1. SITE MONITORING STATE
  // =========================================================================
  const [sites, setSites] = useState<SiteMonitor[]>([]);
  const [stats, setStats] = useState<SiteStats | null>(null);
  const [siteSearchQuery, setSiteSearchQuery] = useState('');
  const [siteStatusFilter, setSiteStatusFilter] = useState<'all' | 'up' | 'down' | 'paused'>('all');
  const [checkingSiteId, setCheckingSiteId] = useState<number | null>(null);

  // Modals for Sites
  const [isAddSiteModalOpen, setIsAddSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<SiteMonitor | null>(null);
  const [historySite, setHistorySite] = useState<SiteMonitor | null>(null);
  const [historyLogs, setHistoryLogs] = useState<SiteCheckLog[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [deletingSite, setDeletingSite] = useState<SiteMonitor | null>(null);

  // Site Form State
  const [formModalTab, setFormModalTab] = useState<'general' | 'alerts' | 'headers'>('general');
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formProtocol, setFormProtocol] = useState<'https' | 'http'>('https');
  const [formMonitoringNode, setFormMonitoringNode] = useState('Central Node');
  const [formMethod, setFormMethod] = useState('GET');
  const [formInterval, setFormInterval] = useState(60);
  const [formTimeout, setFormTimeout] = useState(10);
  const [formExpectedCode, setFormExpectedCode] = useState(200);
  const [formKeyword, setFormKeyword] = useState('');
  const [formFollowRedirects, setFormFollowRedirects] = useState(true);
  const [formSslMonitoringEnabled, setFormSslMonitoringEnabled] = useState(true);
  const [formCustomHeaders, setFormCustomHeaders] = useState('');
  const [formAuthType, setFormAuthType] = useState('none');
  const [formAuthCredentials, setFormAuthCredentials] = useState('');

  // Smart Alert Form Rules
  const [formNotifyOnDown, setFormNotifyOnDown] = useState(true);
  const [formConsecutiveFailureThreshold, setFormConsecutiveFailureThreshold] = useState(1);
  const [formRecoveryThreshold, setFormRecoveryThreshold] = useState(1);
  const [formNotifyOnRecovery, setFormNotifyOnRecovery] = useState(true);
  const [formSlowThresholdMs, setFormSlowThresholdMs] = useState(1500);
  const [formNotifyOnSlow, setFormNotifyOnSlow] = useState(false);
  const [formSslExpiryThresholdDays, setFormSslExpiryThresholdDays] = useState(30);
  const [formNotifyOnSsl, setFormNotifyOnSsl] = useState(true);
  const [formCooldownMinutes, setFormCooldownMinutes] = useState(15);

  const [isSubmittingSite, setIsSubmittingSite] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Analytics & Performance Graph Modal
  const [selectedSiteAnalytics, setSelectedSiteAnalytics] = useState<SiteDetailResponse | null>(null);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [analyticsTimeRange, setAnalyticsTimeRange] = useState<'1h' | '24h' | '7d'>('24h');

  // Alert Trigger State & Notification Feedback
  const [testingAlertSiteId, setTestingAlertSiteId] = useState<number | null>(null);
  const [alertBannerMsg, setAlertBannerMsg] = useState<string | null>(null);

  // Global Alert Customization & Bulk On/Off State
  const [isAlertCustomizationOpen, setIsAlertCustomizationOpen] = useState(false);
  const [isBatchOperating, setIsBatchOperating] = useState(false);

  // Customization Form Parameters
  const [customAllAlertsActive, setCustomAllAlertsActive] = useState(true);
  const [customNotifyOnDown, setCustomNotifyOnDown] = useState(true);
  const [customNotifyOnRecovery, setCustomNotifyOnRecovery] = useState(true);
  const [customNotifyOnSsl, setCustomNotifyOnSsl] = useState(true);
  const [customNotifyOnSlow, setCustomNotifyOnSlow] = useState(false);
  const [customFailThreshold, setCustomFailThreshold] = useState(1);
  const [customSlowThreshold, setCustomSlowThreshold] = useState(1500);
  const [customSslDays, setCustomSslDays] = useState(30);
  const [customCooldownMins, setCustomCooldownMins] = useState(15);

  // Live URL Probe Test inside Modal
  const [probeResult, setProbeResult] = useState<SiteTestProbeResult | null>(null);
  const [isTestingProbe, setIsTestingProbe] = useState(false);

  // =========================================================================
  // 2. SSL CERTIFICATE TRACKER STATE
  // =========================================================================
  const [certs, setCerts] = useState<SSLCertificateItem[]>([]);
  const [sslSearchQuery, setSslSearchQuery] = useState('');
  const [sslStatusFilter, setSslStatusFilter] = useState<'all' | 'valid' | 'warning' | 'expired'>('all');
  const [sslDomainInput, setSslDomainInput] = useState('');
  const [sslPortInput, setSslPortInput] = useState<number>(443);
  const [isCheckingSsl, setIsCheckingSsl] = useState(false);
  const [sslError, setSslError] = useState<string | null>(null);
  const [recheckingCertId, setRecheckingCertId] = useState<number | null>(null);

  // Certbot Renewal State
  const [selectedCertbotServerId, setSelectedCertbotServerId] = useState<number>(() => {
    const firstOnline = servers.find((s) => s.status === 'online');
    return firstOnline ? firstOnline.id : servers[0]?.id || 1;
  });
  const [isRenewingCertbot, setIsRenewingCertbot] = useState(false);
  const [renewResultOutput, setRenewResultOutput] = useState<string | null>(null);
  const [isCertbotModalOpen, setIsCertbotModalOpen] = useState(false);

  // =========================================================================
  // DATA FETCHING
  // =========================================================================
  const loadData = useCallback(async () => {
    try {
      const [sitesData, statsData, certsData] = await Promise.all([
        api.getSites().catch(() => []),
        api.getSiteStats().catch(() => null),
        api.getSslCertificates().catch(() => [])
      ]);
      setSites(sitesData);
      setStats(statsData);
      setCerts(certsData);
    } catch (err) {
      console.error('Failed to load unified Site & SSL data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-refresh interval (15s)
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      loadData();
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadData]);

  // Load deep probe history on modal open
  useEffect(() => {
    if (!historySite) {
      setHistoryLogs([]);
      return;
    }
    setHistoryLoading(true);
    api.getSiteHistory(historySite.id, 50)
      .then((logs) => setHistoryLogs(logs))
      .catch(() => setHistoryLogs(historySite.recent_checks || []))
      .finally(() => setHistoryLoading(false));
  }, [historySite]);

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    loadData();
  };

  // =========================================================================
  // SITE HANDLERS
  // =========================================================================
  const handleCheckSiteNow = async (siteId: number) => {
    setCheckingSiteId(siteId);
    try {
      const updated = await api.checkSiteNow(siteId);
      setSites((prev) => prev.map((s) => (s.id === siteId ? updated : s)));
      const newStats = await api.getSiteStats();
      setStats(newStats);
    } catch (err) {
      console.error('Check now failed:', err);
    } finally {
      setCheckingSiteId(null);
    }
  };

  const handleToggleSite = async (siteId: number) => {
    try {
      const updated = await api.toggleSite(siteId);
      setSites((prev) => prev.map((s) => (s.id === siteId ? updated : s)));
      const newStats = await api.getSiteStats();
      setStats(newStats);
    } catch (err) {
      console.error('Toggle failed:', err);
    }
  };

  const handleTriggerSiteAlert = async (site: SiteMonitor) => {
    setTestingAlertSiteId(site.id);
    try {
      const res = await api.testSiteAlert(site.id);
      setAlertBannerMsg(res.message || `Test outage alert dispatched for ${site.name}`);
      setTimeout(() => setAlertBannerMsg(null), 6000);
    } catch (err: any) {
      alert(`Failed to trigger alert: ${err.message}`);
    } finally {
      setTestingAlertSiteId(null);
    }
  };

  const handleOpenAnalytics = async (siteId: number) => {
    setIsLoadingAnalytics(true);
    setSelectedSiteAnalytics(null);
    try {
      const data = await api.getSiteAnalytics(siteId);
      setSelectedSiteAnalytics(data);
    } catch (err: any) {
      alert(`Failed to load site analytics: ${err.message}`);
    } finally {
      setIsLoadingAnalytics(false);
    }
  };

  const openAddSiteModal = () => {
    setFormModalTab('general');
    setFormName('');
    setFormUrl('');
    setFormProtocol('https');
    setFormMonitoringNode('Central Node');
    setFormMethod('GET');
    setFormInterval(60);
    setFormTimeout(10);
    setFormExpectedCode(200);
    setFormKeyword('');
    setFormFollowRedirects(true);
    setFormSslMonitoringEnabled(true);
    setFormCustomHeaders('');
    setFormAuthType('none');
    setFormAuthCredentials('');

    setFormNotifyOnDown(true);
    setFormConsecutiveFailureThreshold(1);
    setFormRecoveryThreshold(1);
    setFormNotifyOnRecovery(true);
    setFormSlowThresholdMs(1500);
    setFormNotifyOnSlow(false);
    setFormSslExpiryThresholdDays(30);
    setFormNotifyOnSsl(true);
    setFormCooldownMinutes(15);

    setFormError(null);
    setProbeResult(null);
    setIsAddSiteModalOpen(true);
  };

  const openEditSiteModal = (s: SiteMonitor) => {
    setEditingSite(s);
    setFormModalTab('general');
    setFormName(s.name);
    setFormUrl(s.url);
    setFormProtocol((s.protocol as any) || (s.url.startsWith('https://') ? 'https' : 'http'));
    setFormMonitoringNode(s.monitoring_node || 'Central Node');
    setFormMethod(s.request_method);
    setFormInterval(s.check_interval);
    setFormTimeout(s.timeout_seconds);
    setFormExpectedCode(s.expected_status_code);
    setFormKeyword(s.keyword_check || '');
    setFormFollowRedirects(s.follow_redirects !== false);
    setFormSslMonitoringEnabled(s.ssl_monitoring_enabled !== false);
    setFormCustomHeaders(s.custom_headers || '');
    setFormAuthType(s.auth_type || 'none');
    setFormAuthCredentials(s.auth_credentials || '');

    setFormNotifyOnDown(s.notify_on_down !== false);
    setFormConsecutiveFailureThreshold(s.consecutive_failure_threshold || 1);
    setFormRecoveryThreshold(s.recovery_threshold || 1);
    setFormNotifyOnRecovery(s.notify_on_recovery !== false);
    setFormSlowThresholdMs(s.slow_threshold_ms || 1500);
    setFormNotifyOnSlow(Boolean(s.notify_on_slow));
    setFormSslExpiryThresholdDays(s.ssl_expiry_threshold_days || 30);
    setFormNotifyOnSsl(s.notify_on_ssl !== false);
    setFormCooldownMinutes(s.cooldown_minutes || 15);

    setFormError(null);
    setProbeResult(null);
  };

  const handleTestProbe = async () => {
    if (!formUrl.trim()) {
      setFormError('Please enter a target URL to test.');
      return;
    }
    setIsTestingProbe(true);
    setFormError(null);
    try {
      const res = await api.probeTestUrl({
        url: formUrl.trim(),
        request_method: formMethod,
        timeout_seconds: formTimeout
      });
      setProbeResult(res);
    } catch {
      setProbeResult({
        is_up: false,
        status_code: null,
        response_time_ms: 0,
        ssl_days_remaining: null,
        error_message: 'Probe test request failed'
      });
    } finally {
      setIsTestingProbe(false);
    }
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formUrl.trim()) {
      setFormError('Site Name and Target URL are required.');
      return;
    }

    setIsSubmittingSite(true);
    setFormError(null);

    try {
      const payload: SiteMonitorCreateInput = {
        name: formName.trim(),
        url: formUrl.trim(),
        protocol: formProtocol,
        monitoring_node: formMonitoringNode,
        request_method: formMethod,
        check_interval: Number(formInterval),
        timeout_seconds: Number(formTimeout),
        expected_status_code: Number(formExpectedCode),
        keyword_check: formKeyword.trim() || undefined,
        follow_redirects: formFollowRedirects,
        ssl_monitoring_enabled: formSslMonitoringEnabled,
        custom_headers: formCustomHeaders.trim() || undefined,
        auth_type: formAuthType,
        auth_credentials: formAuthCredentials.trim() || undefined,
        consecutive_failure_threshold: Number(formConsecutiveFailureThreshold),
        slow_threshold_ms: Number(formSlowThresholdMs),
        recovery_threshold: Number(formRecoveryThreshold),
        cooldown_minutes: Number(formCooldownMinutes),
        ssl_expiry_threshold_days: Number(formSslExpiryThresholdDays),
        notify_on_down: formNotifyOnDown,
        notify_on_recovery: formNotifyOnRecovery,
        notify_on_ssl: formNotifyOnSsl,
        notify_on_slow: formNotifyOnSlow
      };

      if (editingSite) {
        const updated = await api.updateSite(editingSite.id, payload);
        setSites((prev) => prev.map((s) => (s.id === editingSite.id ? updated : s)));
        setEditingSite(null);
      } else {
        const created = await api.createSite(payload);
        setSites((prev) => [created, ...prev]);
        setIsAddSiteModalOpen(false);

        // Also automatically track SSL if HTTPS
        if (payload.url.startsWith('https://')) {
          try {
            const domain = new URL(payload.url).hostname;
            if (domain && !certs.some((c) => c.domain === domain)) {
              api.checkSslCertificate(domain, 443).then(loadData).catch(() => {});
            }
          } catch {
            // ignore
          }
        }
      }
      const newStats = await api.getSiteStats();
      setStats(newStats);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save site monitor';
      setFormError(msg);
    } finally {
      setIsSubmittingSite(false);
    }
  };

  const handleDeleteSite = async () => {
    if (!deletingSite) return;
    setIsSubmittingSite(true);
    try {
      await api.deleteSite(deletingSite.id);
      setSites((prev) => prev.filter((s) => s.id !== deletingSite.id));
      setDeletingSite(null);
      const newStats = await api.getSiteStats();
      setStats(newStats);
    } catch (err) {
      console.error('Delete failed:', err);
    } finally {
      setIsSubmittingSite(false);
    }
  };

  // =========================================================================
  // BATCH & ALERT CUSTOMIZATION HANDLERS
  // =========================================================================
  const allSitesActive = sites.length > 0 && sites.every((s) => s.is_active);
  const anySiteActive = sites.some((s) => s.is_active);
  const anyAlertActive = sites.some((s) => s.notify_on_down || s.notify_on_ssl);
  const allAlertsActive = sites.length > 0 && sites.every((s) => s.notify_on_down || s.notify_on_ssl);

  const handleBatchToggleSites = async (targetState?: boolean) => {
    setIsBatchOperating(true);
    try {
      const res = await api.batchToggleSites(targetState);
      setAlertBannerMsg(res.message);
      await loadData();
    } catch (err: any) {
      setAlertBannerMsg(`Failed to toggle all sites: ${err?.message || 'Server error'}`);
    } finally {
      setIsBatchOperating(false);
    }
  };

  const handleBatchConfigureAlerts = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsBatchOperating(true);
    try {
      const res = await api.batchAlertsSites({
        all_alerts_enabled: customAllAlertsActive,
        notify_on_down: customNotifyOnDown,
        notify_on_recovery: customNotifyOnRecovery,
        notify_on_ssl: customNotifyOnSsl,
        notify_on_slow: customNotifyOnSlow,
        consecutive_failure_threshold: Number(customFailThreshold),
        slow_threshold_ms: Number(customSlowThreshold),
        ssl_expiry_threshold_days: Number(customSslDays),
        cooldown_minutes: Number(customCooldownMins)
      });
      setAlertBannerMsg(res.message);
      setIsAlertCustomizationOpen(false);
      await loadData();
    } catch (err: any) {
      setAlertBannerMsg(`Failed to apply alert settings: ${err?.message || 'Server error'}`);
    } finally {
      setIsBatchOperating(false);
    }
  };

  const handleToggleSingleSiteAlerts = async (siteId: number) => {
    try {
      const updated = await api.toggleSiteAlerts(siteId);
      setSites((prev) => prev.map((s) => (s.id === siteId ? updated : s)));
      const isNowActive = updated.notify_on_down || updated.notify_on_ssl;
      setAlertBannerMsg(`Alerts for ${updated.name} are now ${isNowActive ? 'ACTIVE (Enabled)' : 'MUTED (Disabled)'}.`);
    } catch (err: any) {
      setAlertBannerMsg(`Failed to toggle alerts for site: ${err?.message}`);
    }
  };

  // =========================================================================
  // SSL HANDLERS
  // =========================================================================
  const handleTrackSslDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sslDomainInput.trim()) return;

    setIsCheckingSsl(true);
    setSslError(null);
    try {
      let cleanDomain = sslDomainInput.trim();
      if (cleanDomain.startsWith('http://') || cleanDomain.startsWith('https://')) {
        try {
          cleanDomain = new URL(cleanDomain).hostname;
        } catch {
          // ignore
        }
      }
      await api.checkSslCertificate(cleanDomain, Number(sslPortInput) || 443);
      setSslDomainInput('');
      const updatedCerts = await api.getSslCertificates();
      setCerts(updatedCerts);
    } catch (err: any) {
      setSslError(err?.message || 'SSL validation failed for domain');
    } finally {
      setIsCheckingSsl(false);
    }
  };

  const handleRecheckSsl = async (cert: SSLCertificateItem) => {
    setRecheckingCertId(cert.id);
    try {
      await api.checkSslCertificate(cert.domain, cert.port || 443);
      const updatedCerts = await api.getSslCertificates();
      setCerts(updatedCerts);
    } catch (err: any) {
      alert(`Re-check failed: ${err?.message || 'Could not reach domain'}`);
    } finally {
      setRecheckingCertId(null);
    }
  };

  const handleDeleteSsl = async (id: number) => {
    try {
      await api.deleteSslCertificate(id);
      setCerts((prev) => prev.filter((c) => c.id !== id));
    } catch (err: any) {
      alert(`Failed to delete SSL tracker: ${err?.message}`);
    }
  };

  const handleTriggerCertbot = async () => {
    if (!selectedCertbotServerId) return;
    setIsRenewingCertbot(true);
    setRenewResultOutput(null);
    setIsCertbotModalOpen(true);
    try {
      const res = await api.runCertbotRenew(selectedCertbotServerId, false);
      setRenewResultOutput(res.output || 'Certbot SSL renewal completed successfully.');
      const updatedCerts = await api.getSslCertificates();
      setCerts(updatedCerts);
    } catch (err: any) {
      setRenewResultOutput(`Error executing Certbot: ${err?.message || 'Process failed'}`);
    } finally {
      setIsRenewingCertbot(false);
    }
  };

  // =========================================================================
  // DERIVED DATA & FILTERS
  // =========================================================================
  const filteredSites = useMemo(() => {
    return sites.filter((s) => {
      const matchesSearch =
        s.name.toLowerCase().includes(siteSearchQuery.toLowerCase()) ||
        s.url.toLowerCase().includes(siteSearchQuery.toLowerCase());
      if (!matchesSearch) return false;

      if (siteStatusFilter === 'up') return s.status === 'up' || s.status === 'degraded';
      if (siteStatusFilter === 'down') return s.status === 'down';
      if (siteStatusFilter === 'paused') return !s.is_active || s.status === 'paused';
      return true;
    });
  }, [sites, siteSearchQuery, siteStatusFilter]);

  const filteredCerts = useMemo(() => {
    return certs.filter((c) => {
      const matchesSearch =
        c.domain.toLowerCase().includes(sslSearchQuery.toLowerCase()) ||
        (c.issuer && c.issuer.toLowerCase().includes(sslSearchQuery.toLowerCase()));
      if (!matchesSearch) return false;

      if (sslStatusFilter === 'valid') return c.status === 'valid' && (c.days_remaining ?? 999) > 30;
      if (sslStatusFilter === 'warning')
        return c.status === 'warning' || (c.days_remaining !== null && c.days_remaining <= 30 && c.days_remaining >= 0);
      if (sslStatusFilter === 'expired')
        return c.status === 'expired' || c.status === 'error' || (c.days_remaining !== null && c.days_remaining < 0);
      return true;
    });
  }, [certs, sslSearchQuery, sslStatusFilter]);

  // Overall Counts
  const validSslCount = certs.filter(
    (c) => c.status === 'valid' && (c.days_remaining === null || c.days_remaining > 30)
  ).length;
  const warningSslCount = certs.filter(
    (c) =>
      c.status === 'warning' ||
      (c.days_remaining !== null && c.days_remaining <= 30 && c.days_remaining >= 0)
  ).length;
  const expiredSslCount = certs.filter(
    (c) => c.status === 'expired' || c.status === 'error' || (c.days_remaining !== null && c.days_remaining < 0)
  ).length;

  return (
    <div className="p-8 space-y-6 max-w-7xl mx-auto">
      {/* Top Banner & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-cyan-500/20 via-blue-500/20 to-indigo-500/20 text-cyan-400 border border-cyan-500/30 shadow-sm">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-xl font-bold text-white tracking-tight">Site & SSL Manager</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                  UNIFIED CONTROL
                </span>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  Google Chat Alerts Active
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Centralized HTTP/HTTPS uptime monitoring, response analytics, and automated SSL/TLS certificate expiry tracking
              </p>
            </div>
          </div>
        </div>

        {/* Global Controls & Actions */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Toggle All Sites Monitoring On/Off */}
          <button
            onClick={() => handleBatchToggleSites()}
            disabled={isBatchOperating}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer shadow-sm ${
              allSitesActive
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                : anySiteActive
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                : 'bg-slate-800 border-slate-700 text-slate-400 hover:bg-slate-700'
            }`}
            title={
              allSitesActive
                ? `All ${sites.length} sites active. Click to Pause monitoring for all sites.`
                : `Click to Resume monitoring for all ${sites.length} sites.`
            }
          >
            {isBatchOperating ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />
            ) : allSitesActive ? (
              <Pause className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Play className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span>
              All Sites: {allSitesActive ? 'Monitoring ON' : anySiteActive ? 'Partial ON' : 'Paused OFF'}
            </span>
          </button>

          {/* Alert Customization & Global On/Off Modal Trigger */}
          <button
            onClick={() => setIsAlertCustomizationOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 transition shadow-sm cursor-pointer"
            title="Open Alert Customization: Configure notification triggers, thresholds, and on/off master switch across all sites"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
            <span>Alert Customization</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[10px] font-mono ${
                anyAlertActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {anyAlertActive ? 'Active' : 'Muted'}
            </span>
          </button>

          {/* Auto Refresh Toggle */}
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              autoRefresh
                ? 'bg-blue-600/15 border-blue-500/40 text-blue-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                autoRefresh ? 'bg-blue-400 animate-pulse' : 'bg-slate-600'
              }`}
            />
            <span>Auto ({autoRefresh ? '15s' : 'Off'})</span>
          </button>

          {/* Refresh All */}
          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold transition disabled:opacity-50 cursor-pointer shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
            <span>Refresh</span>
          </button>

          {/* Add Site Monitor */}
          <button
            onClick={openAddSiteModal}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Site</span>
          </button>

          {/* Certbot Let's Encrypt Runner */}
          {servers.length > 0 && (
            <button
              onClick={() => setIsCertbotModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 transition cursor-pointer shadow-sm"
              title="Run Certbot renewal script on a registered server"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Certbot Renew</span>
            </button>
          )}
        </div>
      </div>

      {/* Alert Dispatch Toast/Banner */}
      {alertBannerMsg && (
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-cyan-950/60 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between shadow-lg animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-400">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <span className="font-semibold text-white">Google Chat Webhook Dispatched: </span>
              <span>{alertBannerMsg}</span>
            </div>
          </div>
          <button
            onClick={() => setAlertBannerMsg(null)}
            className="text-slate-400 hover:text-white font-mono text-xs px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Overview Statistics HUD Cards (Unified 5 Cards) */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        {/* 1. Total Sites */}
        <div
          onClick={() => setActiveSubTab('sites')}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-blue-500/40 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
            <span>Sites Monitored</span>
            <Globe className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{stats?.total_sites ?? sites.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Active web probes</div>
        </div>

        {/* 2. Operational Sites */}
        <div
          onClick={() => setActiveSubTab('sites')}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-emerald-500/40 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
            <span>Sites Online</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 font-mono flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping inline-block" />
            {stats?.up_sites ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Avg {stats?.avg_response_time_ms ?? 0}ms latency
          </div>
        </div>

        {/* 3. Down / Incidents */}
        <div
          onClick={() => setActiveSubTab('sites')}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-rose-500/40 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
            <span>Sites Down</span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              (stats?.down_sites ?? 0) > 0 ? 'text-rose-400' : 'text-slate-400'
            }`}
          >
            {stats?.down_sites ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Uptime: {stats?.overall_uptime_percentage ?? 100}%</div>
        </div>

        {/* 4. Tracked SSL Domains */}
        <div
          onClick={() => setActiveSubTab('ssl')}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-cyan-500/40 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
            <span>Tracked SSL Certs</span>
            <Lock className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-bold text-white font-mono">{certs.length}</div>
          <div className="text-[11px] text-emerald-400 mt-0.5 font-medium">{validSslCount} Valid SSL</div>
        </div>

        {/* 5. SSL Expiry Warnings */}
        <div
          onClick={() => setActiveSubTab('ssl')}
          className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 shadow-sm hover:border-amber-500/40 cursor-pointer transition"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1 font-mono">
            <span>SSL Expiry Alert</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div
            className={`text-2xl font-bold font-mono ${
              warningSslCount > 0
                ? 'text-amber-400'
                : expiredSslCount > 0
                ? 'text-rose-400'
                : 'text-emerald-400'
            }`}
          >
            {warningSslCount + expiredSslCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {warningSslCount > 0 ? `${warningSslCount} expiring <=30d` : 'No imminent expiries'}
          </div>
        </div>
      </div>

      {/* Sub-Navigation Switcher Tabs */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          {/* Subtab 1: Sites & Endpoints */}
          <button
            onClick={() => setActiveSubTab('sites')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'sites'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>Sites & Endpoints</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === 'sites' ? 'bg-blue-700 text-white' : 'bg-slate-800 text-slate-300'
              }`}
            >
              {sites.length}
            </span>
          </button>

          {/* Subtab 2: SSL / TLS Certificates */}
          <button
            onClick={() => setActiveSubTab('ssl')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'ssl'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>SSL / TLS Certificates</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === 'ssl'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {certs.length}
            </span>
            {warningSslCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" title="Expiries pending" />
            )}
          </button>

          {/* Subtab 3: Combined Health Matrix */}
          <button
            onClick={() => setActiveSubTab('matrix')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeSubTab === 'matrix'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>Combined Health Matrix</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeSubTab === 'matrix'
                  ? 'bg-indigo-700 text-white'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {sites.length + certs.length}
            </span>
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VIEW 1: SITES & ENDPOINTS                                                 */}
      {/* ========================================================================= */}
      {activeSubTab === 'sites' && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="Search site name or target URL..."
                value={siteSearchQuery}
                onChange={(e) => setSiteSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition font-mono"
              />
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
              <button
                onClick={() => setSiteStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  siteStatusFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                All ({sites.length})
              </button>
              <button
                onClick={() => setSiteStatusFilter('up')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  siteStatusFilter === 'up'
                    ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Operational ({stats?.up_sites ?? 0})
              </button>
              <button
                onClick={() => setSiteStatusFilter('down')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  siteStatusFilter === 'down'
                    ? 'bg-rose-600/30 text-rose-300 border border-rose-500/40'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Down ({stats?.down_sites ?? 0})
              </button>
              <button
                onClick={() => setSiteStatusFilter('paused')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  siteStatusFilter === 'paused'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Paused
              </button>
            </div>
          </div>

          {/* Sites Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none font-mono">
                  <tr>
                    <th className="py-3 px-5 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium">Site Endpoint</th>
                    <th className="py-3 px-5 font-medium">HTTP Code</th>
                    <th className="py-3 px-5 font-medium">Latency</th>
                    <th className="py-3 px-5 font-medium">Check History (15x)</th>
                    <th className="py-3 px-5 font-medium">Uptime</th>
                    <th className="py-3 px-5 font-medium">SSL Expiry</th>
                    <th className="py-3 px-5 font-medium">Alerts</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {filteredSites.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-500 font-mono">
                        {isLoading ? (
                          <div className="flex items-center justify-center gap-2">
                            <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
                            <span>Loading site monitors...</span>
                          </div>
                        ) : siteSearchQuery ? (
                          'No sites match your search criteria.'
                        ) : (
                          <div className="space-y-2">
                            <p>No site monitors configured yet.</p>
                            <button
                              onClick={openAddSiteModal}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Your First Site</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredSites.map((site) => {
                      const isChecking = checkingSiteId === site.id;
                      const isUp = site.status === 'up';
                      const isDegraded = site.status === 'degraded';
                      const isDown = site.status === 'down';
                      const isPaused = !site.is_active || site.status === 'paused';

                      return (
                        <tr key={site.id} className="hover:bg-slate-800/30 transition">
                          {/* Status */}
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            {isPaused ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                                Paused
                              </span>
                            ) : isDown ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                                Down
                              </span>
                            ) : isDegraded ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                                Slow
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                Operational
                              </span>
                            )}
                          </td>

                          {/* Site Endpoint */}
                          <td className="py-3.5 px-5">
                            <div className="flex flex-col">
                              <div className="flex items-center gap-1.5">
                                <span
                                  onClick={() => handleOpenAnalytics(site.id)}
                                  className="font-semibold text-white hover:text-cyan-400 cursor-pointer transition flex items-center gap-1"
                                  title="Click to view full performance analytics & uptime history"
                                >
                                  {site.name}
                                </span>
                                <span className="text-[10px] uppercase font-mono px-1 py-0.2 rounded bg-slate-800 text-slate-400 border border-slate-700">
                                  {site.request_method}
                                </span>
                              </div>
                              <a
                                href={site.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] text-blue-400 hover:text-blue-300 font-mono inline-flex items-center gap-1 truncate max-w-xs transition"
                                title={site.url}
                              >
                                <span className="truncate">{site.url}</span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                              </a>
                            </div>
                          </td>

                          {/* HTTP Status Code */}
                          <td className="py-3.5 px-5 font-mono text-[11px]">
                            {site.last_status_code ? (
                              <span
                                className={`px-2 py-0.5 rounded font-semibold ${
                                  site.last_status_code >= 200 && site.last_status_code < 400
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                }`}
                              >
                                {site.last_status_code}
                              </span>
                            ) : (
                              <span className="text-slate-500">None</span>
                            )}
                          </td>

                          {/* Latency */}
                          <td className="py-3.5 px-5 font-mono text-[11px]">
                            {site.last_response_time_ms !== null ? (
                              <span
                                className={`font-semibold ${
                                  site.last_response_time_ms < 300
                                    ? 'text-emerald-400'
                                    : site.last_response_time_ms < 800
                                    ? 'text-amber-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {site.last_response_time_ms} ms
                              </span>
                            ) : (
                              <span className="text-slate-500">--</span>
                            )}
                          </td>

                          {/* Check History Sparkline */}
                          <td className="py-3.5 px-5">
                            <div className="flex items-end gap-1 h-5 w-32" title="Recent check latency bars">
                              {site.recent_checks.length === 0 ? (
                                <span className="text-[10px] text-slate-500 font-mono">No checks yet</span>
                              ) : (
                                site.recent_checks.map((chk, i) => {
                                  const heightPct = Math.min(
                                    100,
                                    Math.max(15, (chk.response_time_ms / 1000) * 100)
                                  );
                                  return (
                                    <div
                                      key={chk.id || i}
                                      className={`w-1.5 rounded-t transition-all ${
                                        chk.is_up ? 'bg-emerald-500 hover:bg-emerald-400' : 'bg-rose-500 hover:bg-rose-400'
                                      }`}
                                      style={{ height: `${heightPct}%` }}
                                      title={`${formatISTTime(chk.checked_at)} IST: ${chk.response_time_ms}ms (${chk.status_code || 'error'})`}
                                    />
                                  );
                                })
                              )}
                            </div>
                          </td>

                          {/* Uptime % */}
                          <td className="py-3.5 px-5 font-mono text-[11px]">
                            <span
                              className={`font-semibold ${
                                site.uptime_percentage >= 99
                                  ? 'text-emerald-400'
                                  : site.uptime_percentage >= 95
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {site.uptime_percentage}%
                            </span>
                          </td>

                          {/* SSL Expiry */}
                          <td className="py-3.5 px-5">
                            {site.ssl_days_remaining !== null && site.ssl_days_remaining !== undefined ? (
                              <button
                                onClick={() => setActiveSubTab('ssl')}
                                className={`inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded cursor-pointer transition ${
                                  site.ssl_days_remaining > 30
                                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20'
                                    : site.ssl_days_remaining > 7
                                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20'
                                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20'
                                }`}
                                title="View in SSL Certificate Tracker"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                <span>{site.ssl_days_remaining}d</span>
                              </button>
                            ) : (
                              <span className="text-slate-600 text-[11px] font-mono">N/A</span>
                            )}
                          </td>

                          {/* Quick Alert Toggle */}
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <button
                              onClick={() => handleToggleSingleSiteAlerts(site.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border transition cursor-pointer ${
                                site.notify_on_down || site.notify_on_ssl
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700 hover:text-slate-200'
                              }`}
                              title={
                                site.notify_on_down || site.notify_on_ssl
                                  ? 'Alert notifications are active. Click to mute alerts for this site.'
                                  : 'Alert notifications are muted. Click to enable alerts for this site.'
                              }
                            >
                              {site.notify_on_down || site.notify_on_ssl ? (
                                <>
                                  <Bell className="w-3 h-3 text-emerald-400" />
                                  <span>Alerts ON</span>
                                </>
                              ) : (
                                <>
                                  <BellOff className="w-3 h-3 text-slate-500" />
                                  <span>Muted</span>
                                </>
                              )}
                            </button>
                          </td>

                          {/* Operations */}
                          <td className="py-3.5 px-5 text-right space-x-1.5 whitespace-nowrap">
                            {/* Check Now */}
                            <button
                              onClick={() => handleCheckSiteNow(site.id)}
                              disabled={isChecking}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                              title="Instant health probe"
                            >
                              <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
                              <span>Check</span>
                            </button>

                            {/* Pause / Resume */}
                            <button
                              onClick={() => handleToggleSite(site.id)}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                              title={site.is_active ? 'Pause monitoring' : 'Resume monitoring'}
                            >
                              {site.is_active ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
                            </button>

                            {/* History / Logs */}
                            <button
                              onClick={() => setHistorySite(site)}
                              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
                              title="View probe history & latency"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>

                            {/* Analytics & Performance Graph */}
                            <button
                              onClick={() => handleOpenAnalytics(site.id)}
                              className="p-1 rounded bg-slate-800 hover:bg-cyan-950/40 text-slate-300 hover:text-cyan-400 border border-slate-700 transition cursor-pointer"
                              title="View performance graph & uptime analytics"
                            >
                              <BarChart2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Test Alert to Google Chat */}
                            <button
                              onClick={() => handleTriggerSiteAlert(site)}
                              disabled={testingAlertSiteId === site.id}
                              className="p-1 rounded bg-slate-800 hover:bg-amber-950/40 text-slate-300 hover:text-amber-400 border border-slate-700 transition cursor-pointer"
                              title="Test Alert: send outage notification to Google Chat"
                            >
                              <Bell className={`w-3.5 h-3.5 ${testingAlertSiteId === site.id ? 'animate-bounce text-amber-400' : ''}`} />
                            </button>

                            {/* Edit */}
                            <button
                              onClick={() => openEditSiteModal(site)}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition cursor-pointer"
                              title="Edit configuration"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* Delete */}
                            <button
                              onClick={() => setDeletingSite(site)}
                              className="p-1 rounded hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                              title="Delete monitor"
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
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 2: SSL / TLS CERTIFICATES TRACKER                                    */}
      {/* ========================================================================= */}
      {activeSubTab === 'ssl' && (
        <div className="space-y-4">
          {/* Track Domain Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Track Domain SSL / TLS Expiration</h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Checks TLS handshakes, certificate authority chains & valid date bounds
              </span>
            </div>

            {sslError && (
              <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{sslError}</span>
              </div>
            )}

            <form onSubmit={handleTrackSslDomain} className="flex flex-col sm:flex-row gap-2 text-xs font-mono">
              <input
                type="text"
                required
                placeholder="Domain e.g. api.mydomain.com, devopshub.io, google.com"
                value={sslDomainInput}
                onChange={(e) => setSslDomainInput(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
              />
              <input
                type="number"
                value={sslPortInput}
                onChange={(e) => setSslPortInput(Number(e.target.value))}
                className="w-24 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 text-center focus:outline-none focus:border-emerald-500"
                placeholder="443"
                title="TLS / HTTPS Port"
              />
              <button
                type="submit"
                disabled={isCheckingSsl}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {isCheckingSsl ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>{isCheckingSsl ? 'Validating...' : 'Track Domain'}</span>
              </button>
            </form>
          </div>

          {/* SSL Search and Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                placeholder="Search domain or certificate issuer..."
                value={sslSearchQuery}
                onChange={(e) => setSslSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition font-mono"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-1.5 text-xs">
              <button
                onClick={() => setSslStatusFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  sslStatusFilter === 'all'
                    ? 'bg-emerald-600 text-white font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                All ({certs.length})
              </button>
              <button
                onClick={() => setSslStatusFilter('valid')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  sslStatusFilter === 'valid'
                    ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Valid ({validSslCount})
              </button>
              <button
                onClick={() => setSslStatusFilter('warning')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  sslStatusFilter === 'warning'
                    ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Expiring Soon ({warningSslCount})
              </button>
              <button
                onClick={() => setSslStatusFilter('expired')}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  sslStatusFilter === 'expired'
                    ? 'bg-rose-600/30 text-rose-300 border border-rose-500/40 font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                Expired / Alert ({expiredSslCount})
              </button>
            </div>
          </div>

          {/* SSL Certificates Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
                  <tr>
                    <th className="py-3 px-5 font-medium">Domain & Port</th>
                    <th className="py-3 px-5 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium">Certificate Issuer</th>
                    <th className="py-3 px-5 font-medium">Valid Dates</th>
                    <th className="py-3 px-5 font-medium">Days Remaining</th>
                    <th className="py-3 px-5 font-medium">Last Probed</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {filteredCerts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        {isLoading ? (
                          <div className="flex items-center justify-center gap-2">
                            <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                            <span>Loading SSL certificate telemetry...</span>
                          </div>
                        ) : sslSearchQuery ? (
                          'No SSL certificates match your filter.'
                        ) : (
                          <div className="space-y-2">
                            <p>No SSL certificates tracked yet.</p>
                            <p className="text-[11px] text-slate-600">
                              Enter a domain above to monitor its TLS validity and auto-track certificate expirations.
                            </p>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredCerts.map((cert) => {
                      const isRechecking = recheckingCertId === cert.id;
                      const isExpired =
                        cert.status === 'expired' || (cert.days_remaining !== null && cert.days_remaining <= 0);
                      const isWarning =
                        cert.status === 'warning' ||
                        (cert.days_remaining !== null && cert.days_remaining <= 30 && !isExpired);
                      const isValid = cert.status === 'valid' && !isWarning && !isExpired;

                      return (
                        <tr key={cert.id} className="hover:bg-slate-800/30 transition">
                          {/* Domain */}
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-2">
                              <Lock
                                className={`w-3.5 h-3.5 ${
                                  isValid ? 'text-emerald-400' : isWarning ? 'text-amber-400' : 'text-rose-400'
                                }`}
                              />
                              <span className="font-bold text-white">{cert.domain}</span>
                              <span className="text-[10px] text-slate-500">:{cert.port}</span>
                            </div>
                          </td>

                          {/* Status Badge */}
                          <td className="py-3.5 px-5">
                            {isValid ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                <span>VALID</span>
                              </span>
                            ) : isWarning ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/10 text-amber-300 border border-amber-500/30">
                                <AlertTriangle className="w-3 h-3 text-amber-400" />
                                <span>EXPIRING SOON</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-500/10 text-rose-300 border border-rose-500/30">
                                <XCircle className="w-3 h-3 text-rose-400" />
                                <span>EXPIRED / ALERT</span>
                              </span>
                            )}
                          </td>

                          {/* Issuer */}
                          <td className="py-3.5 px-5 text-slate-300 text-[11px]">
                            {cert.issuer || 'Unknown Issuer'}
                          </td>

                          {/* Valid Dates */}
                          <td className="py-3.5 px-5 text-[11px] text-slate-400">
                            <div>
                              From: {cert.valid_from ? formatISTDate(cert.valid_from) : '—'}
                            </div>
                            <div className="text-slate-200">
                              To: {cert.valid_to ? formatISTDate(cert.valid_to) : '—'}
                            </div>
                          </td>

                          {/* Days Remaining with Meter */}
                          <td className="py-3.5 px-5">
                            <div className="space-y-1">
                              <span
                                className={`font-bold ${
                                  isValid ? 'text-emerald-400' : isWarning ? 'text-amber-400' : 'text-rose-400'
                                }`}
                              >
                                {cert.days_remaining !== null ? `${cert.days_remaining} days` : 'N/A'}
                              </span>
                              <div className="w-24 h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                                <div
                                  className={`h-full rounded-full ${
                                    isValid ? 'bg-emerald-400' : isWarning ? 'bg-amber-400' : 'bg-rose-500'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, Math.max(5, ((cert.days_remaining ?? 0) / 90) * 100))}%`
                                  }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* Last Probed */}
                          <td className="py-3.5 px-5 text-[11px] text-slate-500">
                            {cert.last_checked_at
                              ? `${formatISTTime(cert.last_checked_at)} IST`
                              : 'Pending'}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-5 text-right space-x-1.5 whitespace-nowrap">
                            {/* Check Now */}
                            <button
                              onClick={() => handleRecheckSsl(cert)}
                              disabled={isRechecking}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-medium transition disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                              title="Re-check SSL Certificate"
                            >
                              <RefreshCw className={`w-3 h-3 ${isRechecking ? 'animate-spin text-emerald-400' : ''}`} />
                              <span>Validate</span>
                            </button>

                            {/* Delete */}
                            <button
                              onClick={() => handleDeleteSsl(cert.id)}
                              className="p-1 rounded hover:bg-rose-950/40 text-slate-400 hover:text-rose-400 transition cursor-pointer"
                              title="Delete SSL tracker"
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
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW 3: COMBINED HEALTH MATRIX                                            */}
      {/* ========================================================================= */}
      {activeSubTab === 'matrix' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-400" />
                <span>Unified Infrastructure Perimeter & TLS Matrix</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Side-by-side composite evaluation of HTTP service uptime, response time, and TLS encryption health
              </p>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-950/70 text-slate-400 border-b border-slate-800 select-none">
                  <tr>
                    <th className="py-3 px-5 font-medium">Target Host / URL</th>
                    <th className="py-3 px-5 font-medium">Type</th>
                    <th className="py-3 px-5 font-medium">HTTP Status</th>
                    <th className="py-3 px-5 font-medium">Probe Latency</th>
                    <th className="py-3 px-5 font-medium">SSL / TLS Security</th>
                    <th className="py-3 px-5 font-medium">Expiry Countdown</th>
                    <th className="py-3 px-5 font-medium">Health Grade</th>
                    <th className="py-3 px-5 font-medium text-right">Quick Probe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {/* 1. Sites Rows */}
                  {sites.map((site) => {
                    const isUp = site.status === 'up';
                    const hasSsl = site.ssl_days_remaining !== null && site.ssl_days_remaining !== undefined;
                    const sslDays = site.ssl_days_remaining ?? 0;
                    const grade = isUp && hasSsl && sslDays > 30 ? 'A+' : isUp ? 'B' : 'F';

                    return (
                      <tr key={`site-${site.id}`} className="hover:bg-slate-800/30 transition">
                        <td className="py-3.5 px-5">
                          <div className="flex flex-col">
                            <span className="font-bold text-white">{site.name}</span>
                            <span className="text-[11px] text-blue-400 truncate max-w-xs">{site.url}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                            HTTP/S SITE
                          </span>
                        </td>

                        <td className="py-3.5 px-5">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                              isUp
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {site.last_status_code ? `HTTP ${site.last_status_code}` : isUp ? 'UP' : 'DOWN'}
                          </span>
                        </td>

                        <td className="py-3.5 px-5">
                          <span className="text-slate-200">
                            {site.last_response_time_ms ? `${site.last_response_time_ms} ms` : '—'}
                          </span>
                        </td>

                        <td className="py-3.5 px-5">
                          {hasSsl ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <Lock className="w-3 h-3" />
                              <span>HTTPS / TLS</span>
                            </span>
                          ) : (
                            <span className="text-slate-500">Unencrypted / HTTP</span>
                          )}
                        </td>

                        <td className="py-3.5 px-5">
                          {hasSsl ? (
                            <span
                              className={`font-bold ${
                                sslDays > 30 ? 'text-emerald-400' : sslDays > 7 ? 'text-amber-400' : 'text-rose-400'
                              }`}
                            >
                              {sslDays} days
                            </span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-5">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-black ${
                              grade === 'A+'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : grade === 'B'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                            }`}
                          >
                            {grade}
                          </span>
                        </td>

                        <td className="py-3.5 px-5 text-right">
                          <button
                            onClick={() => handleCheckSiteNow(site.id)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] transition cursor-pointer"
                          >
                            Probe
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {/* 2. Standalone SSL Certs Rows (only if not already listed as a site URL) */}
                  {certs
                    .filter((c) => !sites.some((s) => s.url.includes(c.domain)))
                    .map((cert) => {
                      const isValid = cert.status === 'valid' && (cert.days_remaining ?? 0) > 30;
                      const grade = isValid ? 'A' : (cert.days_remaining ?? 0) > 0 ? 'B' : 'F';

                      return (
                        <tr key={`cert-${cert.id}`} className="hover:bg-slate-800/30 transition">
                          <td className="py-3.5 px-5">
                            <div className="flex flex-col">
                              <span className="font-bold text-white">{cert.domain}</span>
                              <span className="text-[11px] text-slate-500">Port {cert.port}</span>
                            </div>
                          </td>

                          <td className="py-3.5 px-5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              SSL TARGET
                            </span>
                          </td>

                          <td className="py-3.5 px-5 text-slate-400">
                            <span>TLS Active</span>
                          </td>

                          <td className="py-3.5 px-5 text-slate-500">
                            <span>Handshake OK</span>
                          </td>

                          <td className="py-3.5 px-5 text-emerald-400">
                            <span className="inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              <span>{cert.issuer || 'Valid SSL'}</span>
                            </span>
                          </td>

                          <td className="py-3.5 px-5">
                            <span
                              className={`font-bold ${
                                isValid
                                  ? 'text-emerald-400'
                                  : (cert.days_remaining ?? 0) > 7
                                  ? 'text-amber-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {cert.days_remaining !== null ? `${cert.days_remaining} days` : '—'}
                            </span>
                          </td>

                          <td className="py-3.5 px-5">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-black ${
                                grade === 'A'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : grade === 'B'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                              }`}
                            >
                              {grade}
                            </span>
                          </td>

                          <td className="py-3.5 px-5 text-right">
                            <button
                              onClick={() => handleRecheckSsl(cert)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] transition cursor-pointer"
                            >
                              Probe
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: ADD / EDIT SITE MONITOR (MULTI-TABBED)                           */}
      {/* ========================================================================= */}
      {(isAddSiteModalOpen || editingSite) && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col font-mono text-xs">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-blue-400 font-bold text-sm">
                <Globe className="w-4 h-4" />
                <span>{editingSite ? `Edit Monitor: ${editingSite.name}` : 'Configure New Website Monitor'}</span>
              </div>
              <button
                onClick={() => {
                  setIsAddSiteModalOpen(false);
                  setEditingSite(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-tab Navigation */}
            <div className="flex items-center gap-1.5 border-b border-slate-800 pb-2">
              <button
                type="button"
                onClick={() => setFormModalTab('general')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  formModalTab === 'general'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                1. Target & HTTP Probing
              </button>
              <button
                type="button"
                onClick={() => setFormModalTab('alerts')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  formModalTab === 'alerts'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                2. Smart Alert Rules
              </button>
              <button
                type="button"
                onClick={() => setFormModalTab('headers')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  formModalTab === 'headers'
                    ? 'bg-purple-600 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                3. Headers & Auth
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveSite} className="flex-1 overflow-y-auto space-y-4 pr-1">
              {/* TAB 1: TARGET & PROBING */}
              {formModalTab === 'general' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Friendly Site Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Production Frontend, API Gateway, Customer Portal"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Target URL *</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="https://api.mycompany.com/health"
                        value={formUrl}
                        onChange={(e) => setFormUrl(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                        required
                      />
                      <button
                        type="button"
                        onClick={handleTestProbe}
                        disabled={isTestingProbe}
                        className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium transition disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Zap className={`w-3.5 h-3.5 ${isTestingProbe ? 'animate-bounce' : 'text-amber-400'}`} />
                        <span>{isTestingProbe ? 'Testing...' : 'Test URL'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Probe Test Result Card */}
                  {probeResult && (
                    <div
                      className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                        probeResult.is_up
                          ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/20 text-rose-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {probeResult.is_up ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400" />
                        )}
                        <div>
                          <div className="font-semibold">
                            {probeResult.is_up ? 'Accessible & Healthy' : 'Probe Failed'}
                          </div>
                          <div className="text-[11px] opacity-80">
                            {probeResult.error_message || `HTTP ${probeResult.status_code || 200} OK`}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px]">
                        <div>Latency: {probeResult.response_time_ms} ms</div>
                        {probeResult.ssl_days_remaining !== null && (
                          <div className="text-slate-400">SSL: {probeResult.ssl_days_remaining}d remaining</div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Monitoring Node / Location</label>
                      <select
                        value={formMonitoringNode}
                        onChange={(e) => setFormMonitoringNode(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="Central Node">Central Node (Primary Daemon)</option>
                        {servers.map((s) => (
                          <option key={s.id} value={s.name}>
                            Server: {s.name} ({s.ip_address})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">HTTP Method</label>
                      <select
                        value={formMethod}
                        onChange={(e) => setFormMethod(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="GET">GET (Standard)</option>
                        <option value="HEAD">HEAD (Lightweight)</option>
                        <option value="POST">POST (Health Endpoint)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Check Interval</label>
                      <select
                        value={formInterval}
                        onChange={(e) => setFormInterval(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value={30}>Every 30 seconds</option>
                        <option value={60}>Every 1 minute</option>
                        <option value={120}>Every 2 minutes</option>
                        <option value={300}>Every 5 minutes</option>
                        <option value={600}>Every 10 minutes</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Expected Status</label>
                      <input
                        type="number"
                        value={formExpectedCode}
                        onChange={(e) => setFormExpectedCode(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                        placeholder="200"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Timeout (sec)</label>
                      <input
                        type="number"
                        value={formTimeout}
                        onChange={(e) => setFormTimeout(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                        placeholder="10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Expected Response Keyword (Optional)</label>
                    <input
                      type="text"
                      placeholder='e.g. "status": "ok", "healthy", or "UP"'
                      value={formKeyword}
                      onChange={(e) => setFormKeyword(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <label className="flex items-center gap-2 text-slate-300 font-sans cursor-pointer p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <input
                        type="checkbox"
                        checked={formFollowRedirects}
                        onChange={(e) => setFormFollowRedirects(e.target.checked)}
                        className="rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-0"
                      />
                      <span>Follow Redirects (3xx)</span>
                    </label>

                    <label className="flex items-center gap-2 text-slate-300 font-sans cursor-pointer p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                      <input
                        type="checkbox"
                        checked={formSslMonitoringEnabled}
                        onChange={(e) => setFormSslMonitoringEnabled(e.target.checked)}
                        className="rounded bg-slate-800 border-slate-700 text-blue-600 focus:ring-0"
                      />
                      <span>Enable SSL / TLS Expiry Tracking</span>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 2: SMART ALERT RULES */}
              {formModalTab === 'alerts' && (
                <div className="space-y-4">
                  {/* Down Alert & Consecutive Failures */}
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="font-sans font-bold text-white text-xs flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5 text-rose-400" />
                          <span>Website Down Alert</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Dispatches critical outage notification to Google Chat and webhooks.
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formNotifyOnDown}
                          onChange={(e) => setFormNotifyOnDown(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-600"></div>
                      </label>
                    </div>

                    {formNotifyOnDown && (
                      <div className="flex items-center gap-3 pt-2 border-t border-slate-800/80">
                        <label className="text-slate-400 text-[11px] font-sans">
                          Trigger alert after consecutive failed checks:
                        </label>
                        <select
                          value={formConsecutiveFailureThreshold}
                          onChange={(e) => setFormConsecutiveFailureThreshold(Number(e.target.value))}
                          className="bg-slate-900 border border-slate-800 text-white px-2.5 py-1 rounded-lg text-xs"
                        >
                          <option value={1}>1 Check (Immediate)</option>
                          <option value={2}>2 Consecutive Checks</option>
                          <option value={3}>3 Consecutive Checks (Prevents Flapping)</option>
                          <option value={5}>5 Consecutive Checks</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Recovery Alert */}
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="font-sans font-bold text-white text-xs flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Website Recovery Alert</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Notifies when a previously down site recovers and closes active incidents.
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formNotifyOnRecovery}
                          onChange={(e) => setFormNotifyOnRecovery(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                      </label>
                    </div>

                    {formNotifyOnRecovery && (
                      <div className="flex items-center gap-3 pt-2 border-t border-slate-800/80">
                        <label className="text-slate-400 text-[11px] font-sans">
                          Confirm recovery after healthy checks:
                        </label>
                        <select
                          value={formRecoveryThreshold}
                          onChange={(e) => setFormRecoveryThreshold(Number(e.target.value))}
                          className="bg-slate-900 border border-slate-800 text-white px-2.5 py-1 rounded-lg text-xs"
                        >
                          <option value={1}>1 Successful Check</option>
                          <option value={2}>2 Consecutive Successful Checks</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Slow Response Alert */}
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <div className="font-sans font-bold text-white text-xs flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          <span>Slow Response Time Alert</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Warns when response latency exceeds acceptable performance bounds.
                        </div>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formNotifyOnSlow}
                          onChange={(e) => setFormNotifyOnSlow(e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-600"></div>
                      </label>
                    </div>

                    {formNotifyOnSlow && (
                      <div className="flex items-center gap-3 pt-2 border-t border-slate-800/80">
                        <label className="text-slate-400 text-[11px] font-sans">
                          Latency Threshold (ms):
                        </label>
                        <input
                          type="number"
                          value={formSlowThresholdMs}
                          onChange={(e) => setFormSlowThresholdMs(Number(e.target.value))}
                          className="w-28 bg-slate-900 border border-slate-800 text-white px-2 py-1 rounded-lg text-xs"
                          placeholder="1500"
                        />
                      </div>
                    )}
                  </div>

                  {/* SSL Expiry Warning & Cooldown */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                      <label className="block text-slate-300 font-sans font-medium text-xs">
                        SSL Expiry Warning Threshold
                      </label>
                      <select
                        value={formSslExpiryThresholdDays}
                        onChange={(e) => setFormSslExpiryThresholdDays(Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-800 text-white px-2.5 py-1.5 rounded-lg text-xs"
                      >
                        <option value={30}>30 Days Before Expiration</option>
                        <option value={15}>15 Days Before Expiration</option>
                        <option value={7}>7 Days Before Expiration</option>
                        <option value={3}>3 Days Before Expiration</option>
                        <option value={1}>1 Day Before Expiration</option>
                      </select>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                      <label className="block text-slate-300 font-sans font-medium text-xs">
                        Alert Cooldown (Anti-Flood)
                      </label>
                      <select
                        value={formCooldownMinutes}
                        onChange={(e) => setFormCooldownMinutes(Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-800 text-white px-2.5 py-1.5 rounded-lg text-xs"
                      >
                        <option value={5}>5 Minutes</option>
                        <option value={15}>15 Minutes (Default)</option>
                        <option value={30}>30 Minutes</option>
                        <option value={60}>60 Minutes</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: HEADERS & AUTHENTICATION */}
              {formModalTab === 'headers' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-sans font-medium">Custom HTTP Headers (JSON)</label>
                    <textarea
                      rows={4}
                      placeholder='{\n  "X-Custom-Auth": "SecretToken",\n  "User-Agent": "DevOpsBot"\n}'
                      value={formCustomHeaders}
                      onChange={(e) => setFormCustomHeaders(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white placeholder-slate-600 focus:outline-none focus:border-purple-500 font-mono text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">Authentication Type</label>
                      <select
                        value={formAuthType}
                        onChange={(e) => setFormAuthType(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-purple-500"
                      >
                        <option value="none">None (Public)</option>
                        <option value="basic">HTTP Basic Auth</option>
                        <option value="bearer">Bearer Token</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-medium">
                        {formAuthType === 'basic' ? 'Username : Password' : formAuthType === 'bearer' ? 'Bearer Token' : 'Credentials'}
                      </label>
                      <input
                        type="text"
                        disabled={formAuthType === 'none'}
                        placeholder={formAuthType === 'basic' ? 'admin:supersecret' : formAuthType === 'bearer' ? 'eyJhbGciOi...' : 'N/A'}
                        value={formAuthCredentials}
                        onChange={(e) => setFormAuthCredentials(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-purple-500 disabled:opacity-40"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Form Action Buttons */}
              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddSiteModalOpen(false);
                    setEditingSite(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSite}
                  className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold transition disabled:opacity-50 cursor-pointer shadow-md inline-flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSubmittingSite ? 'Saving Monitor...' : editingSite ? 'Update Monitor' : 'Save & Start Monitoring'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: DETAILED WEBSITE PERFORMANCE ANALYTICS & LOGS                    */}
      {/* ========================================================================= */}
      {selectedSiteAnalytics && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col font-mono">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white">{selectedSiteAnalytics.site.name}</h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        selectedSiteAnalytics.site.status === 'up'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                          : selectedSiteAnalytics.site.status === 'down'
                          ? 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                          : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                      }`}
                    >
                      {selectedSiteAnalytics.site.status}
                    </span>
                  </div>
                  <a
                    href={selectedSiteAnalytics.site.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 mt-0.5"
                  >
                    <span>{selectedSiteAnalytics.site.url}</span>
                    <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                  </a>
                </div>
              </div>

              <button
                onClick={() => setSelectedSiteAnalytics(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto space-y-5 pr-1 text-xs">
              {/* 4 Health & Uptime Summary Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">24h Availability</div>
                  <div className="text-xl font-bold text-emerald-400">{selectedSiteAnalytics.uptime_24h}%</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Uptime past 24 hours</div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">7d Availability</div>
                  <div className="text-xl font-bold text-emerald-400">{selectedSiteAnalytics.uptime_7d}%</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Rolling 7 days uptime</div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">30d Availability</div>
                  <div className="text-xl font-bold text-emerald-400">{selectedSiteAnalytics.uptime_30d}%</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Rolling 30 days uptime</div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <div className="text-slate-400 text-[11px] mb-1">Average Latency (24h)</div>
                  <div className="text-xl font-bold text-cyan-400">{selectedSiteAnalytics.avg_latency_24h} ms</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Response round-trip time</div>
                </div>
              </div>

              {/* Response Time Interactive SVG Graph */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart2 className="w-4 h-4 text-cyan-400" />
                    <span className="font-bold text-white text-xs">Response Time Telemetry</span>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-[11px]">
                    <button
                      onClick={() => setAnalyticsTimeRange('1h')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        analyticsTimeRange === '1h' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      1 Hour
                    </button>
                    <button
                      onClick={() => setAnalyticsTimeRange('24h')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        analyticsTimeRange === '24h' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      24 Hours
                    </button>
                    <button
                      onClick={() => setAnalyticsTimeRange('7d')}
                      className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                        analyticsTimeRange === '7d' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      7 Days
                    </button>
                  </div>
                </div>

                {/* SVG Latency Graph Canvas */}
                {(() => {
                  const points =
                    analyticsTimeRange === '1h'
                      ? selectedSiteAnalytics.latency_series_1h
                      : analyticsTimeRange === '24h'
                      ? selectedSiteAnalytics.latency_series_24h
                      : selectedSiteAnalytics.latency_series_7d;

                  if (points.length === 0) {
                    return (
                      <div className="py-12 text-center text-slate-500 text-xs">
                        No latency telemetry recorded for this timeframe yet.
                      </div>
                    );
                  }

                  const maxLat = Math.max(...points.map((p) => p.latency), 50);
                  const minLat = Math.min(...points.map((p) => p.latency));
                  const avgLat = Math.round(points.reduce((acc, p) => acc + p.latency, 0) / points.length);

                  const width = 800;
                  const height = 150;
                  const padding = 20;

                  const polyPoints = points
                    .map((p, idx) => {
                      const x = padding + (idx / Math.max(1, points.length - 1)) * (width - padding * 2);
                      const y = height - padding - (p.latency / maxLat) * (height - padding * 2);
                      return `${x},${y}`;
                    })
                    .join(' ');

                  return (
                    <div className="space-y-2">
                      <div className="w-full h-36 bg-slate-900/40 rounded-lg overflow-hidden relative">
                        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full">
                          {/* Horizontal Gridlines */}
                          <line x1={padding} y1={padding} x2={width - padding} y2={padding} stroke="#334155" strokeDasharray="3 3" opacity={0.5} />
                          <line x1={padding} y1={height / 2} x2={width - padding} y2={height / 2} stroke="#334155" strokeDasharray="3 3" opacity={0.3} />
                          <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#334155" opacity={0.5} />

                          {/* Polyline Latency Trend */}
                          <polyline
                            fill="none"
                            stroke="#06b6d4"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={polyPoints}
                          />

                          {/* Data points */}
                          {points.map((p, idx) => {
                            const x = padding + (idx / Math.max(1, points.length - 1)) * (width - padding * 2);
                            const y = height - padding - (p.latency / maxLat) * (height - padding * 2);
                            return (
                              <circle
                                key={idx}
                                cx={x}
                                cy={y}
                                r={points.length > 30 ? 2 : 3.5}
                                fill={p.is_up ? '#06b6d4' : '#ef4444'}
                                stroke="#0f172a"
                                strokeWidth="1"
                              >
                                <title>{`${formatISTTime(p.timestamp)} IST: ${p.latency}ms (HTTP ${p.status_code || 200})`}</title>
                              </circle>
                            );
                          })}
                        </svg>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                        <div>Min: <span className="text-emerald-400 font-bold">{minLat}ms</span></div>
                        <div>Avg: <span className="text-cyan-400 font-bold">{avgLat}ms</span></div>
                        <div>Max: <span className="text-rose-400 font-bold">{maxLat}ms</span></div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* SSL Information Card if HTTPS */}
              {selectedSiteAnalytics.site.url.startsWith('https://') && (
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-white text-xs">SSL / TLS Certificate Health</span>
                    </div>
                    {selectedSiteAnalytics.site.ssl_days_remaining != null && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          (selectedSiteAnalytics.site.ssl_days_remaining ?? 0) > 30
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                        }`}
                      >
                        {selectedSiteAnalytics.site.ssl_days_remaining} Days Remaining
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[11px] pt-1">
                    <div>
                      <span className="text-slate-500 block">Monitored Protocol</span>
                      <span className="text-slate-200">HTTPS (TLS 1.2 / TLS 1.3)</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Verification Status</span>
                      <span className="text-emerald-400 font-bold">Valid Certificate Authority Chain</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Chronological Check Logs Table with Network Breakdown */}
              <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
                <div className="p-3 bg-slate-900/60 border-b border-slate-800 font-bold text-slate-300 text-xs flex items-center justify-between">
                  <span>Chronological Health Probes (Recent 50)</span>
                  <span className="text-[11px] text-slate-500 font-normal">Real-time network timing telemetry</span>
                </div>
                <div className="overflow-x-auto max-h-60">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 select-none">
                      <tr>
                        <th className="py-2.5 px-3">Timestamp</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">HTTP Code</th>
                        <th className="py-2.5 px-3">Total Latency</th>
                        <th className="py-2.5 px-3">DNS Lookup</th>
                        <th className="py-2.5 px-3">TCP Connect</th>
                        <th className="py-2.5 px-3">TLS Handshake</th>
                        <th className="py-2.5 px-3">Error / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/40 text-slate-300 font-mono">
                      {selectedSiteAnalytics.recent_logs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-800/20">
                          <td className="py-2 px-3 text-slate-400 whitespace-nowrap">
                            {formatISTTime(log.checked_at)} IST
                          </td>
                          <td className="py-2 px-3">
                            {log.is_up ? (
                              <span className="text-emerald-400 font-bold">UP</span>
                            ) : (
                              <span className="text-rose-400 font-bold">DOWN</span>
                            )}
                          </td>
                          <td className="py-2 px-3">{log.status_code || 'None'}</td>
                          <td className="py-2 px-3 text-cyan-400 font-semibold">{log.response_time_ms} ms</td>
                          <td className="py-2 px-3 text-slate-400">{log.dns_lookup_ms !== null && log.dns_lookup_ms !== undefined ? `${log.dns_lookup_ms} ms` : '—'}</td>
                          <td className="py-2 px-3 text-slate-400">{log.tcp_connect_ms !== null && log.tcp_connect_ms !== undefined ? `${log.tcp_connect_ms} ms` : '—'}</td>
                          <td className="py-2 px-3 text-slate-400">{log.tls_handshake_ms !== null && log.tls_handshake_ms !== undefined ? `${log.tls_handshake_ms} ms` : '—'}</td>
                          <td className="py-2 px-3 text-slate-400 truncate max-w-xs">{log.error_message || 'OK'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setSelectedSiteAnalytics(null)}
                className="px-5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Close Diagnostics
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: PROBE HISTORY & DIAGNOSTICS                                      */}
      {/* ========================================================================= */}
      {historySite && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[85vh] flex flex-col font-mono">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-blue-400 font-bold text-sm">
                <FileText className="w-4 h-4" />
                <span>Probe History: {historySite.name}</span>
              </div>
              <button
                onClick={() => setHistorySite(null)}
                className="text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="truncate max-w-md">{historySite.url}</span>
              <span className="text-emerald-400 font-bold">Uptime: {historySite.uptime_percentage}%</span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {historyLoading ? (
                <div className="py-8 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-blue-400" />
                  <span>Loading telemetry history logs...</span>
                </div>
              ) : historyLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-500 text-xs">
                  No checks recorded yet for this endpoint.
                </div>
              ) : (
                historyLogs.map((chk) => (
                  <div
                    key={chk.id}
                    className="p-3 rounded-lg bg-slate-950/70 border border-slate-800/80 flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      {chk.is_up ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                      <div>
                        <div className="text-white font-bold">
                          {chk.is_up ? 'HEALTHY' : 'DOWN'}{' '}
                          <span className="text-slate-400 font-normal">
                            (HTTP {chk.status_code ?? 'Err'})
                          </span>
                        </div>
                        {chk.error_message && (
                          <div className="text-[11px] text-rose-400 mt-0.5 font-normal">
                            {chk.error_message}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right text-[11px]">
                      <div className="font-bold text-slate-300">{chk.response_time_ms} ms</div>
                      <div className="text-slate-500">
                        {formatISTTime(chk.checked_at)} IST
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setHistorySite(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: DELETE SITE CONFIRMATION                                         */}
      {/* ========================================================================= */}
      {deletingSite && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">Delete Site Monitor</h3>
            </div>
            <p className="text-xs text-slate-300">
              Are you sure you want to delete <strong className="text-white">{deletingSite.name}</strong>?
              All historical latency data and check logs will be permanently deleted.
            </p>
            <div className="pt-2 flex justify-end gap-2 text-xs">
              <button
                onClick={() => setDeletingSite(null)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSite}
                disabled={isSubmittingSite}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold transition disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingSite ? 'Deleting...' : 'Delete Monitor'}
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: CERTBOT SSL RENEWAL RUNNER                                       */}
      {/* ========================================================================= */}
      {isCertbotModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-4 font-mono">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <ShieldCheck className="w-5 h-5" />
                <span>Certbot SSL / Let&apos;s Encrypt Renewal</span>
              </div>
              <button
                onClick={() => setIsCertbotModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs cursor-pointer"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-slate-300 font-sans">
              Executes <code className="text-emerald-400 bg-slate-950 px-1 py-0.5 rounded">certbot renew</code> directly on the selected remote Linux server to refresh expiring SSL certificates.
            </p>

            <div>
              <label className="block text-slate-400 text-xs mb-1 font-sans font-medium">Select Target Server</label>
              <select
                value={selectedCertbotServerId}
                onChange={(e) => setSelectedCertbotServerId(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-200 text-xs outline-none"
              >
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.ip_address}) — {s.status.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {renewResultOutput && (
              <div className="p-3 bg-slate-950 rounded-lg border border-slate-800 text-[11px] text-slate-300 max-h-48 overflow-y-auto whitespace-pre-wrap">
                {renewResultOutput}
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 flex justify-end gap-2 text-xs">
              <button
                onClick={() => setIsCertbotModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition cursor-pointer"
              >
                Done
              </button>
              <button
                onClick={handleTriggerCertbot}
                disabled={isRenewingCertbot || !selectedCertbotServerId}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRenewingCertbot ? 'animate-spin' : ''}`} />
                <span>{isRenewingCertbot ? 'Renewing via Certbot...' : 'Run Certbot Renew'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: ALERT CUSTOMIZATION & GLOBAL ON/OFF                              */}
      {/* ========================================================================= */}
      {isAlertCustomizationOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                    <span>Site & SSL Alert Customization</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase bg-blue-500/10 text-blue-400 border border-blue-500/30">
                      Bulk Config
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize automated alerting triggers, outage rules, and on/off master switch across all {sites.length} sites
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsAlertCustomizationOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Master Alert Switch Banner */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`p-2 rounded-lg ${customAllAlertsActive ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-800 text-slate-500'}`}>
                  {customAllAlertsActive ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Master Alert Notifications</div>
                  <div className="text-[11px] text-slate-400">
                    {customAllAlertsActive
                      ? 'Outage & SSL alerts enabled across all configured notification channels'
                      : 'All alert notifications muted globally across all sites'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomAllAlertsActive(!customAllAlertsActive)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  customAllAlertsActive ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    customAllAlertsActive ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Notification Trigger Checkboxes */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Active Notification Triggers
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* 1. Down Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnDown}
                    onChange={(e) => setCustomNotifyOnDown(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Site Outage / Down Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Trigger alert when an endpoint is unreachable or returns 4xx/5xx status
                    </div>
                  </div>
                </label>

                {/* 2. Recovery Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnRecovery}
                    onChange={(e) => setCustomNotifyOnRecovery(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Recovery Notification</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Dispatch notification as soon as an outage is resolved and site is back online
                    </div>
                  </div>
                </label>

                {/* 3. SSL Expiry Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSsl}
                    onChange={(e) => setCustomNotifyOnSsl(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                      <span>SSL Expiration & TLS Alert</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Warn in advance when certificates are expiring or TLS handshakes fail
                    </div>
                  </div>
                </label>

                {/* 4. Slow Response Alert */}
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 hover:border-slate-700 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={customNotifyOnSlow}
                    onChange={(e) => setCustomNotifyOnSlow(e.target.checked)}
                    disabled={!customAllAlertsActive}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-blue-600 focus:ring-0"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span>High Latency / Slow Response</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Alert when response latency exceeds threshold for 2 consecutive checks
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Threshold & Timing Settings */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider font-mono">
                Threshold & Cooldown Tuning
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Consecutive Failure Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Consecutive Failures Before Alert
                  </label>
                  <select
                    value={customFailThreshold}
                    onChange={(e) => setCustomFailThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1}>1 check (Immediate Alert)</option>
                    <option value={2}>2 checks (Avoid transient blips)</option>
                    <option value={3}>3 checks (Standard production)</option>
                    <option value={5}>5 checks (High tolerance)</option>
                  </select>
                </div>

                {/* SSL Expiry Warning Window */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SSL Expiry Warning Threshold
                  </label>
                  <select
                    value={customSslDays}
                    onChange={(e) => setCustomSslDays(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={7}>7 days before expiration</option>
                    <option value={15}>15 days before expiration</option>
                    <option value={30}>30 days before expiration (Recommended)</option>
                    <option value={60}>60 days before expiration</option>
                  </select>
                </div>

                {/* Slow Latency Threshold */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Latency Degradation Threshold
                  </label>
                  <select
                    value={customSlowThreshold}
                    onChange={(e) => setCustomSlowThreshold(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={1000}>&gt; 1000ms (Strict)</option>
                    <option value={1500}>&gt; 1500ms (Recommended)</option>
                    <option value={2500}>&gt; 2500ms (Standard)</option>
                    <option value={5000}>&gt; 5000ms (Relaxed)</option>
                  </select>
                </div>

                {/* Alert Notification Cooldown */}
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Alert Notification Cooldown
                  </label>
                  <select
                    value={customCooldownMins}
                    onChange={(e) => setCustomCooldownMins(Number(e.target.value))}
                    disabled={!customAllAlertsActive}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white outline-none focus:border-blue-500"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes (Standard)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Scope Badge & Footer Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                <span>Scope: Will update all {sites.length} site monitors & tracked certificates</span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsAlertCustomizationOpen(false)}
                  className="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBatchConfigureAlerts}
                  disabled={isBatchOperating}
                  className="flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-blue-600/20 disabled:opacity-50"
                >
                  {isBatchOperating && <RefreshCw className="w-3.5 h-3.5 animate-spin text-cyan-400" />}
                  <span>Save & Apply to All ({sites.length}) Sites</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
