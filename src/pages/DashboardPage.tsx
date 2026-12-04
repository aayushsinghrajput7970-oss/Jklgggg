import React, { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  MessageSquare,
  Mic,
  Video,
  Globe,
  Code2,
  FileText,
  GraduationCap,
  Bot,
  Brain,
  FolderOpen,
  ArrowUpRight,
  Lock,
  BarChart3,
  Workflow,
  Briefcase,
  Sparkles,
  Users,
  Plug,
  Bell,
  Layers,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import type { ConversationRecord, PageRoute, UserFileRecord } from '../types/aayush';

export const DashboardPage: React.FC = () => {
  const {
    user,
    publicProfile,
    platformConfig,
    quotaRemaining,
    quotaLimit,
    quotaUsedToday,
    quotaDataAvailable,
    serverQuota,
    providers,
    queues,
    cacheStats,
    paidGates,
    memories,
    assistants,
    unreadNotificationsCount,
    navigate,
    setActiveConversationId,
    setAuthModalOpen,
  } = useApp();

  const [recentChats, setRecentChats] = useState<ConversationRecord[]>([]);
  const [recentFiles, setRecentFiles] = useState<UserFileRecord[]>([]);

  useEffect(() => {
    if (!user) {
      setRecentChats([]);
      setRecentFiles([]);
      return;
    }

    const getSec = (ts: unknown) => (ts as { seconds?: number } | undefined)?.seconds || 0;

    const chatsQ = query(collection(db, 'conversations'), where('userId', '==', user.uid), limit(20));
    const unsubChats = onSnapshot(
      chatsQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>) }));
        list.sort((a, b) => getSec(b.updatedAt) - getSec(a.updatedAt));
        setRecentChats(list.slice(0, 5));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );

    const filesQ = query(collection(db, 'user_files'), where('userId', '==', user.uid), limit(20));
    const unsubFiles = onSnapshot(
      filesQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserFileRecord, 'id'>) }));
        list.sort((a, b) => getSec(b.updatedAt) - getSec(a.updatedAt));
        setRecentFiles(list.slice(0, 5));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'user_files')
    );

    return () => {
      unsubChats();
      unsubFiles();
    };
  }, [user]);

  const quickActions: Array<{
    route: PageRoute;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { route: 'chat', title: 'New AI Chat', subtitle: 'Streaming · EN / HI / BHO', icon: MessageSquare },
    { route: 'voice', title: 'Live Voice', subtitle: 'Gemini Live 24kHz', icon: Mic },
    { route: 'video-call', title: 'AI Video Call', subtitle: 'Camera + History', icon: Video },
    { route: 'research', title: 'Web Research', subtitle: 'Search & Fact Check', icon: Globe },
    { route: 'coding-studio', title: 'Coding & 3D', subtitle: 'Apps, Games & Three.js', icon: Code2 },
    { route: 'document-studio', title: 'Document Studio', subtitle: 'PDF / DOCX / XLSX / OCR', icon: FileText },
    { route: 'data-analyst', title: 'Data Analyst', subtitle: 'CSV / XLSX Charts & AI', icon: BarChart3 },
    { route: 'learning', title: 'AI Learning', subtitle: 'Math, Science & Quiz', icon: GraduationCap },
    { route: 'business-tools', title: 'Business Tools', subtitle: 'Plans, SEO & Budget', icon: Briefcase },
    { route: 'creator-tools', title: 'Creator Tools', subtitle: 'Mind Map, Slides & Flow', icon: Sparkles },
    { route: 'workflows', title: 'Workflows', subtitle: 'Tasks, Reminders & .ICS', icon: Workflow },
    { route: 'assistants', title: 'AI Agents', subtitle: `${assistants.length} saved`, icon: Bot },
    { route: 'community', title: 'Community Hub', subtitle: 'Prompts & Templates', icon: Users },
    { route: 'plugins', title: 'Plugin Store', subtitle: 'Live Integrations', icon: Plug },
    { route: 'projects', title: 'My Projects', subtitle: 'Web, Game & 3D Exports', icon: Layers },
    { route: 'notifications', title: 'Notifications', subtitle: `${unreadNotificationsCount} unread`, icon: Bell },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome & Free-First Quota Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <p className="text-xs font-medium text-violet-600 dark:text-violet-400">
            AI Workspace Hub · Free-First Spark Plan
          </p>
          <h2 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            Welcome{publicProfile?.displayName ? `, ${publicProfile.displayName}` : ' to AAYUSH AI'}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            All active features use genuinely available free Gemini quotas with real-time rate limiting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {quotaDataAvailable ? (
            <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] min-w-[190px]">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Workspace Usage</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {quotaUsedToday} / {quotaLimit}
                </span>
              </div>
              <div className="mt-2 h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-violet-600 transition-all"
                  style={{ width: `${Math.min(100, Math.round((quotaUsedToday / Math.max(1, quotaLimit)) * 100))}%` }}
                />
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {quotaRemaining} workspace requests left today
              </div>
            </div>
          ) : (
            <div className="px-4 py-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] min-w-[190px] text-xs text-slate-500 dark:text-slate-400">
              Live quota data unavailable until profile/server syncs.
            </div>
          )}

          {!user && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Sign In for Cloud Sync
            </button>
          )}
        </div>
      </section>

      {/* Per-Modality Fair-Use Limits & Gateway Capacity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transparent Per-Modality Fair-Use Quotas
            </h3>
            {serverQuota && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                Session RPM: {serverQuota.minuteRemaining}/{serverQuota.minuteLimit}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {[
              { label: 'AI Chat', limit: `${platformConfig.freeDailyChatLimit}/day`, note: 'Smart Routing' },
              { label: 'Live Voice', limit: `${platformConfig.freeDailyVoiceLimit}/day`, note: '16k/24k WS' },
              { label: 'Neural TTS', limit: `${platformConfig.freeDailyTtsLimit}/day`, note: 'WAV + Fallback' },
              { label: 'Web Research', limit: `${platformConfig.freeDailyResearchLimit}/day`, note: 'LRU Cached' },
            ].map((mod) => (
              <div
                key={mod.label}
                className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03]"
              >
                <div className="text-slate-500 dark:text-slate-400">{mod.label}</div>
                <div className="mt-1 font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {mod.limit}
                </div>
                <div className="mt-0.5 text-[10px] text-violet-600 dark:text-violet-400">{mod.note}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Multi-Provider Gateway & Queues
            </h3>
            {cacheStats && (
              <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                Cache {cacheStats.enabled ? `${cacheStats.hitRatePct}% hit` : 'OFF'}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {providers
              .filter((p) => p.configured)
              .map((p) => (
                <span
                  key={p.id}
                  className="px-2 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
                >
                  {p.name}
                </span>
              ))}
          </div>
          {queues.length > 0 && (
            <div className="grid grid-cols-5 gap-1.5 text-center text-[10px] font-mono tabular-nums">
              {queues.map((q) => (
                <div
                  key={q.lane}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02]"
                >
                  <div className="uppercase text-slate-500">{q.lane}</div>
                  <div className="font-bold text-slate-900 dark:text-white">
                    {q.active}/{q.maxConcurrency}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Quick Launch Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {quickActions.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => navigate(item.route)}
              className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] hover:border-violet-500/40 p-4 transition-colors group"
            >
              <div className="flex items-center justify-between">
                <Icon className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-violet-500 transition-colors" />
              </div>
              <div className="mt-3 text-sm font-bold text-slate-900 dark:text-white">{item.title}</div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.subtitle}</div>
            </button>
          );
        })}
      </section>

      {/* Recent Activity & Workspace Stats */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Recent Conversations</h3>
            <button
              type="button"
              onClick={() => navigate('history')}
              className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline"
            >
              View All
            </button>
          </div>

          {!user ? (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Sign in to sync and view your conversation history across devices.
            </div>
          ) : recentChats.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">No conversations yet.</p>
              <button
                type="button"
                onClick={() => navigate('chat')}
                className="mt-3 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold"
              >
                Start First Chat
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10">
              {recentChats.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveConversationId(c.id);
                    navigate('chat');
                  }}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-white/[0.02] px-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {c.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {c.channel.toUpperCase()} · {c.language.toUpperCase()} · {c.lastMessagePreview || 'Conversation'}
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {c.messageCount} msgs
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          {/* Memory & Files Summary */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">Memory & Library</h3>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => navigate('memory')}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-sm font-medium">
                  <Brain className="w-4 h-4 text-violet-500" />
                  <span>Saved Memories</span>
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold">{memories.length}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('files')}
                className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 transition-colors"
              >
                <span className="flex items-center gap-2.5 text-sm font-medium">
                  <FolderOpen className="w-4 h-4 text-violet-500" />
                  <span>My Files</span>
                </span>
                <span className="font-mono tabular-nums text-xs font-semibold">{recentFiles.length}</span>
              </button>
            </div>
          </div>

          {/* Paid Feature Gate Transparency */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Lock className="w-4 h-4 text-amber-500" />
              <span>Free-First Billing Guard</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Paid-only endpoints are disabled so you never incur unexpected charges:
            </p>
            <ul className="mt-2.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex justify-between">
                <span>Cloud Image Gen</span>
                <span className="font-mono text-amber-600 dark:text-amber-400">
                  {paidGates.imageGeneration ? 'Owner Approved' : 'Gated (~$0.02/img)'}
                </span>
              </li>
              <li className="flex justify-between">
                <span>Cloud Video Gen</span>
                <span className="font-mono text-amber-600 dark:text-amber-400">
                  {paidGates.videoGeneration ? 'Owner Approved' : 'Gated (~$0.15/clip)'}
                </span>
              </li>
              <li className="flex justify-between">
                <span>Lyria Music Gen</span>
                <span className="font-mono text-amber-600 dark:text-amber-400">
                  {paidGates.musicGeneration ? 'Owner Approved' : 'Gated (~$0.04/clip)'}
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
