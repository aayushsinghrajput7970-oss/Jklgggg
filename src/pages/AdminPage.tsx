import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ShieldCheck,
  Users,
  Activity,
  AlertTriangle,
  Sliders,
  Lock,
  Save,
  RefreshCw,
  Flag,
  LifeBuoy,
  Plug,
  CheckCircle2,
  EyeOff,
  Server,
  Cpu,
  Trash2,
  DollarSign,
  Download,
  FileArchive,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { apiUrl } from '../utils/apiConfig';
import type {
  AbuseReportRecord,
  CacheStats,
  ErrorLogRecord,
  GatewayModelCatalogEntry,
  MediaJobRecord,
  PlatformConfig,
  ProviderDescriptor,
  QueueLaneStats,
  SupportTicketRecord,
  UsageLogRecord,
  UserPublicProfile,
} from '../types/aayush';

interface HealthStatus {
  ok: boolean;
  service: string;
  planMode: string;
  apiConfigured: boolean;
  uptimeSec: number;
}

interface IntegrationItem {
  id: string;
  name: string;
  status: string;
  note: string;
}

interface GatewayOverviewData {
  ownerEmail: string;
  serverPaidEnvEnabled: boolean;
  policy: {
    disabledModels: string[];
    paidServices: {
      imageGen: boolean;
      videoGen: boolean;
      musicGen: boolean;
      proReasoning: boolean;
    };
    maxDailyEstimatedSpendUsd: number;
    cacheEnabled: boolean;
    cacheTtlSec: number;
    ipDailySafetyCap: number;
    ipMinuteSafetyCap: number;
    laneConcurrency: {
      chat: number;
      voice: number;
      image: number;
      video: number;
      audio: number;
    };
    updatedBy: string;
    updatedAt: string;
  };
  telemetry: {
    instanceId: string;
    totalRequests: number;
    successCount: number;
    errorCount: number;
    blockedPaidCount: number;
    queueRejectedCount: number;
    estimatedSpendUsdToday: number;
    spendDate: string;
    byModule: Record<string, { total: number; success: number; error: number; avgLatencyMs: number }>;
  };
  queues: QueueLaneStats[];
  cache: CacheStats;
  providers: ProviderDescriptor[];
  catalog: GatewayModelCatalogEntry[];
  jobsSummary: { total: number; queued: number; processing: number; completed: number; failed: number };
  recentJobs: MediaJobRecord[];
}

export const AdminPage: React.FC = () => {
  const { user, isAdmin, platformConfig, refreshGatewayStatus } = useApp();

  const [tab, setTab] = useState<'overview' | 'gateway' | 'users' | 'features' | 'moderation' | 'tickets' | 'logs'>('overview');
  const [usersList, setUsersList] = useState<UserPublicProfile[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLogRecord[]>([]);
  const [errorLogs, setErrorLogs] = useState<ErrorLogRecord[]>([]);
  const [reports, setReports] = useState<AbuseReportRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [gatewayData, setGatewayData] = useState<GatewayOverviewData | null>(null);
  const [gwLoading, setGwLoading] = useState(false);
  const [gwSaving, setGwSaving] = useState(false);
  const [gwError, setGwError] = useState<string | null>(null);

  const [draftConfig, setDraftConfig] = useState<PlatformConfig>(platformConfig);
  const [savingConfig, setSavingConfig] = useState(false);
  const [downloadingSourceZip, setDownloadingSourceZip] = useState(false);
  const [directZipUrl, setDirectZipUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraftConfig(platformConfig);
  }, [platformConfig]);

  const fetchGatewayOverview = async () => {
    if (!auth.currentUser) return;
    setGwLoading(true);
    setGwError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch(apiUrl('/api/admin/gateway-overview'), {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Gateway status returned HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as GatewayOverviewData;
      setGatewayData(data);
    } catch (err) {
      setGwError(err instanceof Error ? err.message : 'Unable to load gateway telemetry.');
    } finally {
      setGwLoading(false);
    }
  };

  const fetchServerStatus = async () => {
    try {
      const [healthResp, cfgResp] = await Promise.all([
        fetch(apiUrl('/api/health')),
        fetch(apiUrl('/api/config/options')),
      ]);
      if (healthResp.ok) {
        setHealth((await healthResp.json().catch(() => null)) as HealthStatus | null);
      } else {
        setHealth(null);
      }
      if (cfgResp.ok) {
        const cfg = (await cfgResp.json().catch(() => null)) as { integrations?: IntegrationItem[] } | null;
        setIntegrations(cfg && Array.isArray(cfg.integrations) ? cfg.integrations : []);
      }
    } catch {
      setHealth(null);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    void fetchServerStatus();
    void fetchGatewayOverview();

    const unsubUsers = onSnapshot(
      query(collection(db, 'users_public'), orderBy('updatedAt', 'desc'), limit(100)),
      (snap) => setUsersList(snap.docs.map((d) => d.data() as UserPublicProfile)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'users_public')
    );

    const unsubUsage = onSnapshot(
      query(collection(db, 'usage_logs'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => setUsageLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UsageLogRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'usage_logs')
    );

    const unsubErrors = onSnapshot(
      query(collection(db, 'error_logs'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setErrorLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ErrorLogRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'error_logs')
    );

    const unsubReports = onSnapshot(
      query(collection(db, 'abuse_reports'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AbuseReportRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'abuse_reports')
    );

    const unsubTickets = onSnapshot(
      query(collection(db, 'support_tickets'), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setTickets(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketRecord, 'id'>) }))),
      (err) => handleFirestoreError(err, OperationType.LIST, 'support_tickets')
    );

    return () => {
      unsubUsers();
      unsubUsage();
      unsubErrors();
      unsubReports();
      unsubTickets();
    };
  }, [isAdmin]);

  if (!isAdmin || !user) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center space-y-3">
        <Lock className="w-9 h-9 mx-auto text-rose-500" />
        <h2 className="text-lg font-bold">Owner Authorization Required</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
          The Admin Console is restricted exclusively to verified platform owners and authorized administrators.
        </p>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setNotice(null);
    try {
      await setDoc(doc(db, 'platform_config', 'features'), {
        freeDailyChatLimit: Math.max(1, Math.min(10000, Number(draftConfig.freeDailyChatLimit) || 40)),
        freeDailyVoiceLimit: Math.max(1, Math.min(1000, Number(draftConfig.freeDailyVoiceLimit) || 15)),
        freeDailyTtsLimit: Math.max(1, Math.min(1000, Number(draftConfig.freeDailyTtsLimit) || 20)),
        freeDailyResearchLimit: Math.max(1, Math.min(1000, Number(draftConfig.freeDailyResearchLimit) || 15)),
        paidImageGenEnabled: Boolean(draftConfig.paidImageGenEnabled),
        paidVideoGenEnabled: Boolean(draftConfig.paidVideoGenEnabled),
        paidMusicGenEnabled: Boolean(draftConfig.paidMusicGenEnabled),
        maintenanceMode: Boolean(draftConfig.maintenanceMode),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setNotice('Platform configuration saved to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_config/features');
    } finally {
      setSavingConfig(false);
    }
  };

  const toggleUserStatus = async (u: UserPublicProfile) => {
    const nextStatus = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    try {
      await updateDoc(doc(db, 'users_public', u.uid), {
        accountStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${u.uid}`);
    }
  };

  const updateUserQuota = async (u: UserPublicProfile, delta: number) => {
    const nextLimit = Math.max(0, Math.min(10000, (u.dailyQuotaLimit || 40) + delta));
    try {
      await updateDoc(doc(db, 'users_public', u.uid), {
        dailyQuotaLimit: nextLimit,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users_public/${u.uid}`);
    }
  };

  const updateReportStatus = async (r: AbuseReportRecord, nextStatus: 'resolved' | 'dismissed') => {
    try {
      await updateDoc(doc(db, 'abuse_reports', r.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `abuse_reports/${r.id}`);
    }
  };

  const hideReportedPost = async (r: AbuseReportRecord) => {
    if (r.targetType !== 'community_post') return;
    try {
      await updateDoc(doc(db, 'community_posts', r.targetId), {
        status: 'hidden',
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'abuse_reports', r.id), {
        status: 'resolved',
        updatedAt: serverTimestamp(),
      });
      setNotice(`Post ${r.targetId} hidden and report marked resolved.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `community_posts/${r.targetId}`);
    }
  };

  const markTicketReviewed = async (t: SupportTicketRecord) => {
    try {
      await updateDoc(doc(db, 'support_tickets', t.id), {
        status: 'reviewed',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `support_tickets/${t.id}`);
    }
  };

  const handleSaveGatewayPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gatewayData || !auth.currentUser) return;
    setGwSaving(true);
    setNotice(null);
    setGwError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch(apiUrl('/api/admin/gateway-config'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(gatewayData.policy),
      });
      const body = (await resp.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!resp.ok || !body?.ok) {
        throw new Error(body?.error || 'Failed to update gateway policy.');
      }
      await Promise.all([fetchGatewayOverview(), refreshGatewayStatus()]);
      setNotice('Gateway routing, queues, cache & billing gates saved on backend.');
    } catch (err) {
      setGwError(err instanceof Error ? err.message : 'Unable to save gateway policy.');
    } finally {
      setGwSaving(false);
    }
  };

  const handleClearGatewayCache = async () => {
    if (!auth.currentUser) return;
    try {
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch(apiUrl('/api/admin/cache/clear'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = (await resp.json().catch(() => null)) as { clearedEntries?: number } | null;
      if (resp.ok) {
        setNotice(`Cleared ${data?.clearedEntries ?? 0} cached AI responses.`);
        await Promise.all([fetchGatewayOverview(), refreshGatewayStatus()]);
      }
    } catch {
      setGwError('Unable to clear response cache.');
    }
  };

  const handleDownloadSourceZip = async () => {
    if (!auth.currentUser) return;
    setDownloadingSourceZip(true);
    setNotice(null);
    setGwError(null);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const tokenResp = await fetch(apiUrl('/api/admin/source-zip-token'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (tokenResp.ok) {
        const tokenData = (await tokenResp.json().catch(() => null)) as { downloadPath?: string } | null;
        if (tokenData?.downloadPath) {
          const signedUrl = apiUrl(tokenData.downloadPath);
          setDirectZipUrl(signedUrl);
          const link = document.createElement('a');
          link.href = signedUrl;
          link.download = 'AAYUSH-AI-FULL-SOURCE.zip';
          link.rel = 'noopener noreferrer';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setNotice('Started download for AAYUSH-AI-FULL-SOURCE.zip (or tap the direct link below if your browser prompts).');
          return;
        }
      }

      const resp = await fetch(apiUrl('/api/admin/source-zip'), {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Download failed (HTTP ${resp.status})`);
      }
      const blob = await resp.blob();
      if (!blob || blob.size === 0) {
        throw new Error('Downloaded archive was empty.');
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'AAYUSH-AI-FULL-SOURCE.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice(`Downloaded AAYUSH-AI-FULL-SOURCE.zip (${(blob.size / (1024 * 1024)).toFixed(2)} MB).`);
    } catch (err) {
      setGwError(err instanceof Error ? err.message : 'Unable to download source ZIP.');
    } finally {
      setDownloadingSourceZip(false);
    }
  };

  const toggleDisabledModel = (modelId: string) => {
    setGatewayData((prev) => {
      if (!prev) return prev;
      const exists = prev.policy.disabledModels.includes(modelId);
      const nextDisabled = exists
        ? prev.policy.disabledModels.filter((m) => m !== modelId)
        : [...prev.policy.disabledModels, modelId];
      return {
        ...prev,
        policy: { ...prev.policy, disabledModels: nextDisabled },
      };
    });
  };

  const successCount = usageLogs.filter((l) => l.status === 'success').length;
  const avgLatency = usageLogs.length
    ? Math.round(usageLogs.reduce((acc, l) => acc + (l.latencyMs || 0), 0) / usageLogs.length)
    : 0;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const openTicketsCount = tickets.filter((t) => t.status === 'open').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-violet-500" />
          <div>
            <h2 className="text-xl font-bold">Owner Admin Console</h2>
            <p className="text-xs text-slate-500">Signed in as {user.email}</p>
          </div>
        </div>

        <div className="inline-flex flex-wrap p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 gap-1">
          {[
            { id: 'overview' as const, label: 'API & Stats' },
            { id: 'gateway' as const, label: 'AI Gateway & Billing' },
            { id: 'users' as const, label: `Users (${usersList.length})` },
            { id: 'features' as const, label: 'Features & Limits' },
            { id: 'moderation' as const, label: `Moderation (${openReportsCount})` },
            { id: 'tickets' as const, label: `Tickets (${openTicketsCount})` },
            { id: 'logs' as const, label: `Logs (${errorLogs.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                tab === item.id
                  ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white'
                  : 'text-slate-500'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Registered Users</span>
                <Users className="w-4 h-4 text-violet-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{usersList.length}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Recent AI Calls</span>
                <Activity className="w-4 h-4 text-violet-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{usageLogs.length}</div>
              <div className="mt-1 text-xs text-emerald-500 tabular-nums">{successCount} succeeded</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Avg Latency</span>
                <Sliders className="w-4 h-4 text-violet-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">{avgLatency} ms</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Error / Open Reports</span>
                <AlertTriangle className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums">
                {errorLogs.length} / {openReportsCount}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Server & Gemini API Status</h3>
              <button
                type="button"
                onClick={() => void fetchServerStatus()}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
            {health ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                  <div className="text-slate-500">Service Health</div>
                  <div className="mt-1 font-bold text-emerald-500">{health.ok ? 'Operational' : 'Degraded'}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                  <div className="text-slate-500">Gemini Server Key</div>
                  <div className={`mt-1 font-bold ${health.apiConfigured ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {health.apiConfigured ? 'Configured Server-Side' : 'Missing GEMINI_API_KEY'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                  <div className="text-slate-500">Plan & Uptime</div>
                  <div className="mt-1 font-bold tabular-nums">
                    {health.planMode} · {health.uptimeSec}s
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">Unable to reach /api/health endpoint.</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <FileArchive className="w-4 h-4 text-violet-500" />
                <h3 className="text-base font-bold">Full Source Code Package (AAYUSH-AI-FULL-SOURCE.zip)</h3>
              </div>
              <p className="text-xs text-slate-500">
                Includes complete React Frontend, Node.js Backend (`server.ts` &amp; `server/`), Firebase config, Firestore Rules &amp; `DEPLOYMENT.md`. Excludes `node_modules/`, build outputs, and API secrets.
              </p>
              {directZipUrl && (
                <div className="pt-1">
                  <a
                    href={directZipUrl}
                    download="AAYUSH-AI-FULL-SOURCE.zip"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-violet-600 dark:text-violet-400 underline"
                  >
                    Tap here for Direct Browser Download (valid 2 min)
                  </a>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadSourceZip()}
              disabled={downloadingSourceZip}
              className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingSourceZip ? 'Preparing ZIP...' : 'Download AAYUSH-AI-FULL-SOURCE.zip'}</span>
            </button>
          </div>

          {integrations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-3">
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-violet-500" />
                <h3 className="text-base font-bold">Live Integrations Matrix</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {integrations.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-slate-500 mt-0.5">{item.note}</div>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        item.status === 'connected'
                          ? 'text-emerald-500'
                          : item.status === 'disabled_free_first'
                            ? 'text-amber-500'
                            : 'text-slate-400'
                      }`}
                    >
                      {item.status === 'connected'
                        ? 'Connected'
                        : item.status === 'disabled_free_first'
                          ? 'Disabled (Free-First)'
                          : 'Not Connected'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'gateway' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold">High-Capacity AI Gateway, Providers & Billing Control</h3>
              <p className="text-xs text-slate-500">
                Server API secrets are strictly configured in environment variables and never entered or exposed in browser UI.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchGatewayOverview()}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${gwLoading ? 'animate-spin' : ''}`} />
              <span>Refresh Gateway</span>
            </button>
          </div>

          {gwError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              {gwError}
            </div>
          )}

          {gatewayData && (
            <form onSubmit={(e) => void handleSaveGatewayPolicy(e)} className="space-y-6">
              {/* Telemetry & Spend KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Gateway Requests</span>
                    <Server className="w-4 h-4 text-violet-500" />
                  </div>
                  <div className="mt-1.5 text-xl font-bold tabular-nums">{gatewayData.telemetry.totalRequests}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {gatewayData.telemetry.successCount} ok · {gatewayData.telemetry.errorCount} err ·{' '}
                    {gatewayData.telemetry.instanceId}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>LRU Response Cache</span>
                    <Cpu className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="mt-1.5 text-xl font-bold tabular-nums">{gatewayData.cache.hitRatePct}% Hit</div>
                  <div className="text-[11px] text-slate-500">
                    {gatewayData.cache.entries}/{gatewayData.cache.maxEntries} entries · {gatewayData.cache.hits} hits
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Active & Queued Jobs</span>
                    <Activity className="w-4 h-4 text-violet-500" />
                  </div>
                  <div className="mt-1.5 text-xl font-bold tabular-nums">
                    {gatewayData.jobsSummary.queued + gatewayData.jobsSummary.processing} Active
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {gatewayData.jobsSummary.completed} completed · {gatewayData.telemetry.blockedPaidCount} paid blocked
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Estimated Spend Today</span>
                    <DollarSign className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="mt-1.5 text-xl font-bold tabular-nums">
                    ${gatewayData.telemetry.estimatedSpendUsdToday.toFixed(3)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Cap: ${gatewayData.policy.maxDailyEstimatedSpendUsd.toFixed(2)}/day
                  </div>
                </div>
              </div>

              {/* Providers Env Readiness Matrix (Read-only) */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
                <h4 className="text-sm font-bold">Configured Server Providers (Environment Variables Only)</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  {gatewayData.providers.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{p.name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase ${
                            p.configured
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                          }`}
                        >
                          {p.configured ? 'Configured' : 'Unset'}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">{p.envVarHint}</div>
                      <div className="text-[11px] text-slate-500">{p.modalities.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Billing Protection & Paid Service Approvals */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold">Billing Protection & Paid Service Gates</h4>
                    <p className="text-xs text-slate-500">
                      Both <code>AAYUSH_ENABLE_PAID_MODELS=true</code> on the server AND owner approval below are required before any paid model runs.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold ${
                      gatewayData.serverPaidEnvEnabled
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    Server Env: {gatewayData.serverPaidEnvEnabled ? 'ENABLED' : 'LOCKED (false)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      { key: 'imageGen', label: 'Cloud Image Generation (Gemini Image / Nano Banana)', est: '~$0.02–$0.04/img' },
                      { key: 'videoGen', label: 'Cloud Video Generation (Gemini Omni Flash)', est: '~$0.15/clip' },
                      { key: 'musicGen', label: 'Cloud Music Generation (Lyria 3)', est: '~$0.04–$0.08/track' },
                      { key: 'proReasoning', label: 'Pro Reasoning Models (Gemini Neon/Carbon)', est: '~$0.005–$0.01/req' },
                    ] as const
                  ).map((svc) => (
                    <label
                      key={svc.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] cursor-pointer"
                    >
                      <div>
                        <div className="font-semibold">{svc.label}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{svc.est}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={gatewayData.policy.paidServices[svc.key]}
                        onChange={(e) =>
                          setGatewayData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  policy: {
                                    ...prev.policy,
                                    paidServices: {
                                      ...prev.policy.paidServices,
                                      [svc.key]: e.target.checked,
                                    },
                                  },
                                }
                              : prev
                          )
                        }
                        className="accent-violet-600 w-4 h-4"
                      />
                    </label>
                  ))}
                </div>

                <label className="block max-w-xs">
                  <span className="text-xs text-slate-500">Max Daily Estimated Paid Spend Cap (USD, 0 = blocked)</span>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step={0.5}
                    value={gatewayData.policy.maxDailyEstimatedSpendUsd}
                    onChange={(e) =>
                      setGatewayData((prev) =>
                        prev
                          ? {
                              ...prev,
                              policy: { ...prev.policy, maxDailyEstimatedSpendUsd: Number(e.target.value) },
                            }
                          : prev
                      )
                    }
                    className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                  />
                </label>
              </div>

              {/* Models Catalog Enable / Disable */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
                <h4 className="text-sm font-bold">Model Catalog Enable / Disable</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {gatewayData.catalog.map((m) => {
                    const isDisabled = gatewayData.policy.disabledModels.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{m.label}</div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {m.provider} · {m.modality} · {m.billingClass}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={!isDisabled}
                          onChange={() => toggleDisabledModel(m.id)}
                          className="accent-violet-600 shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Queue Concurrency, Fair-Use Safety Caps & Cache Controls */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold">Queue Concurrency, IP Rate Limits & Cache</h4>
                  <button
                    type="button"
                    onClick={() => void handleClearGatewayCache()}
                    className="h-8 px-3 rounded-lg border border-rose-500/30 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Response Cache</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {(['chat', 'voice', 'image', 'video', 'audio'] as const).map((lane) => (
                    <label key={lane} className="block">
                      <span className="text-xs text-slate-500 capitalize">{lane} Concurrency</span>
                      <input
                        type="number"
                        min={1}
                        max={64}
                        value={gatewayData.policy.laneConcurrency[lane]}
                        onChange={(e) =>
                          setGatewayData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  policy: {
                                    ...prev.policy,
                                    laneConcurrency: {
                                      ...prev.policy.laneConcurrency,
                                      [lane]: Number(e.target.value),
                                    },
                                  },
                                }
                              : prev
                          )
                        }
                        className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                      />
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <label className="flex items-center gap-2 text-xs font-medium cursor-pointer h-[38px]">
                    <input
                      type="checkbox"
                      checked={gatewayData.policy.cacheEnabled}
                      onChange={(e) =>
                        setGatewayData((prev) =>
                          prev ? { ...prev, policy: { ...prev.policy, cacheEnabled: e.target.checked } } : prev
                        )
                      }
                      className="accent-violet-600"
                    />
                    <span>Enable LRU Response Cache</span>
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-500">Cache TTL (seconds)</span>
                    <input
                      type="number"
                      min={10}
                      max={3600}
                      value={gatewayData.policy.cacheTtlSec}
                      onChange={(e) =>
                        setGatewayData((prev) =>
                          prev
                            ? { ...prev, policy: { ...prev.policy, cacheTtlSec: Number(e.target.value) } }
                            : prev
                        )
                      }
                      className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-slate-500">IP Daily Safety Cap</span>
                    <input
                      type="number"
                      min={10}
                      max={5000}
                      value={gatewayData.policy.ipDailySafetyCap}
                      onChange={(e) =>
                        setGatewayData((prev) =>
                          prev
                            ? { ...prev, policy: { ...prev.policy, ipDailySafetyCap: Number(e.target.value) } }
                            : prev
                        )
                      }
                      className="mt-1 w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={gwSaving}
                  className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{gwSaving ? 'Saving Gateway Policy…' : 'Save Gateway & Billing Settings'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-white/10 text-slate-500">
              <tr>
                <th className="p-4">User</th>
                <th className="p-4">Role</th>
                <th className="p-4">Status</th>
                <th className="p-4">Daily Quota</th>
                <th className="p-4 text-right">Abuse Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {usersList.map((u) => (
                <tr key={u.uid}>
                  <td className="p-4">
                    <div className="font-semibold">{u.displayName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{u.uid}</div>
                  </td>
                  <td className="p-4 uppercase font-semibold">{u.role}</td>
                  <td className="p-4">
                    <span className={u.accountStatus === 'suspended' ? 'text-rose-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                      {u.accountStatus}
                    </span>
                  </td>
                  <td className="p-4 font-mono tabular-nums">{u.dailyQuotaLimit}</td>
                  <td className="p-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => void updateUserQuota(u, 20)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 font-semibold"
                    >
                      +20 Quota
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleUserStatus(u)}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${
                        u.accountStatus === 'suspended'
                          ? 'bg-emerald-600/15 text-emerald-500'
                          : 'bg-rose-600/15 text-rose-500'
                      }`}
                    >
                      {u.accountStatus === 'suspended' ? 'Activate' : 'Suspend'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'features' && (
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-5 max-w-2xl"
        >
          <h3 className="text-base font-bold">Rate Limits, Quotas & Feature Gates</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs text-slate-500">Daily Free Chat Limit</span>
              <input
                type="number"
                value={draftConfig.freeDailyChatLimit}
                onChange={(e) => setDraftConfig((p) => ({ ...p, freeDailyChatLimit: Number(e.target.value) }))}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Daily Voice Limit</span>
              <input
                type="number"
                value={draftConfig.freeDailyVoiceLimit}
                onChange={(e) => setDraftConfig((p) => ({ ...p, freeDailyVoiceLimit: Number(e.target.value) }))}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Daily TTS Limit</span>
              <input
                type="number"
                value={draftConfig.freeDailyTtsLimit}
                onChange={(e) => setDraftConfig((p) => ({ ...p, freeDailyTtsLimit: Number(e.target.value) }))}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Daily Research Limit</span>
              <input
                type="number"
                value={draftConfig.freeDailyResearchLimit}
                onChange={(e) => setDraftConfig((p) => ({ ...p, freeDailyResearchLimit: Number(e.target.value) }))}
                className="mt-1 w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
          </div>

          <div className="space-y-2.5 pt-2">
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={draftConfig.maintenanceMode}
                onChange={(e) => setDraftConfig((p) => ({ ...p, maintenanceMode: e.target.checked }))}
                className="accent-violet-600"
              />
              <span>Maintenance Mode (blocks non-admin AI calls)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={draftConfig.paidImageGenEnabled}
                onChange={(e) => setDraftConfig((p) => ({ ...p, paidImageGenEnabled: e.target.checked }))}
                className="accent-violet-600"
              />
              <span>Paid Image Generation Gate Flag (keep off in Free-First Spark mode)</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{savingConfig ? 'Saving…' : 'Save Platform Config'}</span>
          </button>
        </form>
      )}

      {tab === 'moderation' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Flag className="w-5 h-5 text-amber-500" />
            <h3 className="text-base font-bold">Community Moderation & Abuse Reports</h3>
          </div>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500">No abuse reports have been filed.</p>
          ) : (
            <div className="space-y-3">
              {reports.map((r) => (
                <div
                  key={r.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="font-bold">
                      {r.targetType} · <span className="font-mono text-slate-500">{r.targetId}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{r.reason}</p>
                    <div className="text-[11px] text-slate-500">
                      Reporter: <span className="font-mono">{r.reporterId}</span> · Status:{' '}
                      <span className={r.status === 'open' ? 'text-amber-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                        {r.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {r.targetType === 'community_post' && r.status === 'open' && (
                      <button
                        type="button"
                        onClick={() => void hideReportedPost(r)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold inline-flex items-center gap-1"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide Post & Resolve</span>
                      </button>
                    )}
                    {r.status === 'open' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void updateReportStatus(r, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/15 text-emerald-500 font-semibold"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => void updateReportStatus(r, 'dismissed')}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 font-semibold"
                        >
                          Dismiss
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'tickets' && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <LifeBuoy className="w-5 h-5 text-violet-500" />
            <h3 className="text-base font-bold">Support Tickets</h3>
          </div>
          {tickets.length === 0 ? (
            <p className="text-xs text-slate-500">No Firestore support tickets submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex flex-wrap items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="font-bold">
                      {t.topic} — {t.name} ({t.email})
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{t.message}</p>
                    <div className="text-[11px] text-slate-500">
                      Status:{' '}
                      <span className={t.status === 'open' ? 'text-amber-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                        {t.status}
                      </span>
                    </div>
                  </div>
                  {t.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => void markTicketReviewed(t)}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
                    >
                      Mark Reviewed
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
            <h3 className="text-base font-bold">Recent Usage Logs</h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {usageLogs.map((l) => (
                <div key={l.id} className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-bold uppercase">{l.module}</span> · <span className="font-mono">{l.model}</span>
                  </div>
                  <span className={l.status === 'success' ? 'text-emerald-500 font-semibold tabular-nums' : 'text-rose-500 font-semibold tabular-nums'}>
                    {l.status} · {l.latencyMs}ms
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
            <h3 className="text-base font-bold">Error Logs</h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {errorLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No error logs recorded.</p>
              ) : (
                errorLogs.map((err) => (
                  <div key={err.id} className="p-3 rounded-xl bg-rose-500/5 border border-rose-500/20 text-xs space-y-1">
                    <div className="font-bold text-rose-500">
                      {err.module} · {err.errorCode}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{err.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
