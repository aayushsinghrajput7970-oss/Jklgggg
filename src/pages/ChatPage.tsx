import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Plus,
  Send,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  Pencil,
  Paperclip,
  Search,
  Bot,
  X,
  AlertCircle,
  Loader2,
  ArrowRightLeft,
  Download,
  Sparkles,
  History,
  Activity,
  Clock,
  ShieldCheck,
  Share2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { MarkdownRenderer } from '../components/MarkdownRenderer';
import {
  ALLOWED_FREE_MODELS,
  CHAT_RETRY_DELAYS_MS,
  formatFriendlyChatError,
  FREE_TEXT_MODELS_FALLBACK,
  MAX_CHAT_AUTO_RETRIES,
  MIN_SEND_INTERVAL_MS,
  parseRetryAfterSeconds,
  type ChatApiErrorInfo,
  type ModelAvailabilityStatus,
  type ProviderHealthStatus,
  type ServerQuotaSnapshot,
  type TextModelOption,
} from '../utils/chatDiagnostics';
import { apiUrl, detectStaticHostWithoutBackend } from '../utils/apiConfig';
import type {
  ConversationMessage,
  ConversationRecord,
  PersonalityModeId,
  SupportedLanguage,
  SupportedTextModel,
} from '../types/aayush';

const BUILTIN_PERSONALITIES: Array<{ id: PersonalityModeId; label: string }> = [
  { id: 'bold', label: 'Bold & Direct (Default)' },
  { id: 'friendly', label: 'Friendly' },
  { id: 'professional', label: 'Professional' },
  { id: 'funny', label: 'Funny & Witty' },
  { id: 'confident', label: 'Confident' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'coding_expert', label: 'Coding Expert' },
  { id: 'creative_writer', label: 'Creative Writer' },
  { id: 'storyteller', label: 'Storyteller' },
  { id: 'research_assistant', label: 'Research Assistant' },
  { id: 'debate_assistant', label: 'Debate Assistant' },
];

interface FailedChatRequest {
  historyForApi: Array<{ role: 'user' | 'assistant'; text: string }>;
  convId: string | null;
  attachmentSnapshot: { name: string; data: string; mimeType: string } | null;
}

interface ServerModelStatusPayloadItem {
  id?: string;
  modelId?: string;
  label?: string;
  description?: string;
  status?: ModelAvailabilityStatus;
  lastCheckedAt?: string | null;
  latencyMs?: number | null;
  retryAfterSec?: number | null;
  message?: string | null;
}

class ChatStreamHttpError extends Error {
  status?: number;
  code?: string;
  alternativeModel?: string;
  retryAfterSec?: number;
  providerStatus?: ProviderHealthStatus;
  models?: ServerModelStatusPayloadItem[];

  constructor(
    message: string,
    status?: number,
    code?: string,
    alternativeModel?: string,
    retryAfterSec?: number,
    providerStatus?: ProviderHealthStatus,
    models?: ServerModelStatusPayloadItem[]
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.alternativeModel = alternativeModel;
    this.retryAfterSec = retryAfterSec;
    this.providerStatus = providerStatus;
    this.models = models;
  }
}

function getModelBadgeLabel(status?: ModelAvailabilityStatus): {
  text: string;
  className: string;
} {
  switch (status) {
    case 'available':
      return {
        text: 'Available',
        className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      };
    case 'busy':
      return {
        text: 'Busy (503)',
        className: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'rate_limited':
      return {
        text: 'Rate Limited',
        className: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'quota_exhausted':
      return {
        text: 'Quota Exhausted',
        className: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
      };
    case 'error':
      return {
        text: 'Unavailable',
        className: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
      };
    case 'unconfigured':
      return {
        text: 'Not Configured',
        className: 'border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-300',
      };
    default:
      return {
        text: 'Unchecked',
        className: 'border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300',
      };
  }
}

const LOCAL_CHATS_STORAGE_KEY = 'aayush_local_chats_v1';
const LOCAL_ACTIVE_CONV_KEY = 'aayush_local_active_conv_v1';

interface LocalChatsStore {
  conversations: ConversationRecord[];
  messagesByConv: Record<string, ConversationMessage[]>;
}

function loadLocalChatsStore(): LocalChatsStore {
  try {
    const raw = localStorage.getItem(LOCAL_CHATS_STORAGE_KEY);
    if (!raw) return { conversations: [], messagesByConv: {} };
    const parsed = JSON.parse(raw) as Partial<LocalChatsStore>;
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messagesByConv:
        parsed.messagesByConv && typeof parsed.messagesByConv === 'object'
          ? parsed.messagesByConv
          : {},
    };
  } catch {
    return { conversations: [], messagesByConv: {} };
  }
}

function saveLocalChatsStore(store: LocalChatsStore): void {
  try {
    const trimmedConversations = store.conversations.slice(0, 25);
    const keepIds = new Set(trimmedConversations.map((c) => c.id));
    const trimmedMessages: Record<string, ConversationMessage[]> = {};
    for (const id of keepIds) {
      const msgs = store.messagesByConv[id];
      if (Array.isArray(msgs)) {
        trimmedMessages[id] = msgs.slice(-80);
      }
    }
    localStorage.setItem(
      LOCAL_CHATS_STORAGE_KEY,
      JSON.stringify({ conversations: trimmedConversations, messagesByConv: trimmedMessages })
    );
  } catch {
    // Ignore storage quota issues
  }
}

export const ChatPage: React.FC = () => {
  const {
    user,
    privateProfile,
    assistants,
    customPersonalities,
    memories,
    selectedAssistantId,
    setSelectedAssistantId,
    activeConversationId,
    setActiveConversationId,
    canMakeFreeAiCall,
    trackUsage,
    logAppError,
    setAuthModalOpen,
    quotaRemaining,
    quotaLimit,
    quotaDataAvailable,
    serverQuota,
    setServerQuota,
    refreshServerQuota,
    providers,
    queues,
  } = useApp();

  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [chatSearch, setChatSearch] = useState('');
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [input, setInput] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>('auto');
  const [model, setModel] = useState<SupportedTextModel>('gemini-4-hydrogen');
  const [smartRouting, setSmartRouting] = useState<boolean>(true);
  const [lastRouteNote, setLastRouteNote] = useState<string | null>(null);
  const [personalitySelection, setPersonalitySelection] = useState<string>('bold');
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderHealthStatus>('unchecked');
  const [availableModels, setAvailableModels] = useState<TextModelOption[]>(FREE_TEXT_MODELS_FALLBACK);
  const [checkingModels, setCheckingModels] = useState(false);
  const [modelPanelOpen, setModelPanelOpen] = useState(false);
  const [lastCheckNotice, setLastCheckNotice] = useState<string | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [streaming, setStreaming] = useState(false);
  const [retryStatus, setRetryStatus] = useState<string | null>(null);
  const [chatError, setChatError] = useState<ChatApiErrorInfo | null>(null);
  const [failedRequest, setFailedRequest] = useState<FailedChatRequest | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [attachment, setAttachment] = useState<{ name: string; data: string; mimeType: string } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userAbortedRef = useRef<boolean>(false);
  const pendingLocalMessagesRef = useRef<Map<string, ConversationMessage>>(new Map());
  const lastSendAttemptRef = useRef<number>(0);

  const cooldownSecLeft = cooldownUntilMs > nowMs ? Math.max(1, Math.ceil((cooldownUntilMs - nowMs) / 1000)) : 0;

  useEffect(() => {
    if (cooldownUntilMs <= Date.now()) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= cooldownUntilMs) {
        clearInterval(id);
      }
    }, 500);
    return () => clearInterval(id);
  }, [cooldownUntilMs]);

  const selectedAssistant = useMemo(
    () => assistants.find((a) => a.id === selectedAssistantId) ?? null,
    [assistants, selectedAssistantId]
  );

  const applyServerModelsPayload = (
    modelsPayload?: Array<{
      id?: string;
      modelId?: string;
      label?: string;
      description?: string;
      status?: ModelAvailabilityStatus;
      lastCheckedAt?: string | null;
      latencyMs?: number | null;
      retryAfterSec?: number | null;
      message?: string | null;
    }>
  ) => {
    if (!Array.isArray(modelsPayload) || modelsPayload.length === 0) return;
    const normalized: TextModelOption[] = [];
    for (const item of modelsPayload) {
      const id = (item.modelId || item.id) as SupportedTextModel | undefined;
      if (!id || !ALLOWED_FREE_MODELS.has(id)) continue;
      const fallback = FREE_TEXT_MODELS_FALLBACK.find((f) => f.id === id);
      normalized.push({
        id,
        label: item.label || fallback?.label || id,
        description: item.description || fallback?.description,
        status: item.status || 'unchecked',
        lastCheckedAt: item.lastCheckedAt ?? null,
        latencyMs: item.latencyMs ?? null,
        retryAfterSec: item.retryAfterSec ?? null,
        message: item.message ?? null,
      });
    }
    if (normalized.length > 0) {
      setAvailableModels(normalized);
    }
  };

  // Load configured Free-First text models, real model status, and session quota dynamically from server
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(apiUrl('/api/config/options')).then((r) => (r.ok ? r.json().catch(() => null) : null)),
      fetch(apiUrl('/api/ai/models/status')).then((r) => (r.ok ? r.json().catch(() => null) : null)),
    ])
      .then(([cfgData, statusData]) => {
        if (!active) return;
        const cfg = cfgData as {
          apiConfigured?: boolean;
          providerStatus?: ProviderHealthStatus;
          textModels?: Parameters<typeof applyServerModelsPayload>[0];
        } | null;
        const st = statusData as {
          apiConfigured?: boolean;
          providerStatus?: ProviderHealthStatus;
          models?: Parameters<typeof applyServerModelsPayload>[0];
        } | null;

        const configured = st?.apiConfigured ?? cfg?.apiConfigured;
        if (typeof configured === 'boolean') {
          setApiConfigured(configured);
        }
        const pStatus = st?.providerStatus ?? cfg?.providerStatus;
        if (pStatus) {
          setProviderStatus(pStatus);
        } else if (configured === false) {
          setProviderStatus('unconfigured');
        }
        if (st?.models) {
          applyServerModelsPayload(st.models);
        } else if (cfg?.textModels) {
          applyServerModelsPayload(cfg.textModels);
        }
      })
      .catch(() => {
        if (active) {
          setProviderStatus('error');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCheckModels = async (targetModel?: SupportedTextModel) => {
    if (checkingModels || streaming) return;
    setCheckingModels(true);
    setLastCheckNotice(null);
    try {
      const resp = await fetch(apiUrl('/api/ai/models/check'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetModel ? { model: targetModel } : {}),
      });
      const data = (await resp.json().catch(() => null)) as {
        apiConfigured?: boolean;
        providerStatus?: ProviderHealthStatus;
        models?: Parameters<typeof applyServerModelsPayload>[0];
        error?: string;
        code?: string;
        retryAfterSec?: number;
      } | null;

      if (data) {
        if (typeof data.apiConfigured === 'boolean') setApiConfigured(data.apiConfigured);
        if (data.providerStatus) setProviderStatus(data.providerStatus);
        if (data.models) applyServerModelsPayload(data.models);
        if (!resp.ok) {
          const retrySec = parseRetryAfterSeconds(data.error || '', data.retryAfterSec ?? resp.headers.get('Retry-After'));
          if (retrySec) setCooldownUntilMs(Date.now() + retrySec * 1000);
          setLastCheckNotice(data.error || 'Model check paused due to active rate limit.');
        } else {
          setLastCheckNotice('Live availability updated from server probe.');
        }
      } else if (!resp.ok) {
        setProviderStatus('error');
        setLastCheckNotice('Unable to reach model health check endpoint.');
      }
    } catch {
      setProviderStatus('error');
      setLastCheckNotice('Network error while checking model availability.');
    } finally {
      setCheckingModels(false);
    }
  };

  // Abort any in-flight stream on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Sync defaults from assistant or private profile
  useEffect(() => {
    if (selectedAssistant) {
      setModel(selectedAssistant.model);
      setLanguage(selectedAssistant.language);
    } else if (privateProfile?.defaultModel) {
      setModel(privateProfile.defaultModel);
    }
  }, [selectedAssistant, privateProfile?.defaultModel]);

  const isCloudSynced = Boolean(user && user.emailVerified);

  const persistLocalConversation = (
    convId: string,
    nextMsgs: ConversationMessage[],
    titleHint?: string,
    meta?: { language?: SupportedLanguage; model?: SupportedTextModel }
  ) => {
    const store = loadLocalChatsStore();
    const cleanMsgs = nextMsgs
      .filter((m) => m.role === 'user' || m.text.trim().length > 0)
      .map((m) => ({
        ...m,
        createdAt: typeof m.createdAt === 'string' ? m.createdAt : new Date().toISOString(),
      }));
    store.messagesByConv[convId] = cleanMsgs;
    const nowIso = new Date().toISOString();
    const lastNonEmpty = [...cleanMsgs].reverse().find((m) => m.text.trim().length > 0);
    const existingIdx = store.conversations.findIndex((c) => c.id === convId);
    if (existingIdx >= 0) {
      const existing = store.conversations[existingIdx];
      store.conversations[existingIdx] = {
        ...existing,
        ...(meta?.language ? { language: meta.language } : {}),
        ...(meta?.model ? { model: meta.model } : {}),
        lastMessagePreview: (lastNonEmpty?.text || existing.lastMessagePreview || '').slice(0, 280),
        messageCount: cleanMsgs.length,
        updatedAt: nowIso,
      };
    } else {
      store.conversations.unshift({
        id: convId,
        userId: user?.uid || 'guest',
        title: (titleHint || cleanMsgs[0]?.text || 'New Chat').slice(0, 80),
        channel: 'chat',
        language: meta?.language || language,
        model: meta?.model || model,
        lastMessagePreview: (lastNonEmpty?.text || '').slice(0, 280),
        messageCount: cleanMsgs.length,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    store.conversations.sort((a, b) => {
      const at = typeof a.updatedAt === 'string' ? Date.parse(a.updatedAt) || 0 : 0;
      const bt = typeof b.updatedAt === 'string' ? Date.parse(b.updatedAt) || 0 : 0;
      return bt - at;
    });
    saveLocalChatsStore(store);
    try {
      localStorage.setItem(LOCAL_ACTIVE_CONV_KEY, convId);
    } catch {
      // Ignore
    }
    setConversations([...store.conversations]);
  };

  // Subscribe to user's conversations in Firestore (or restore local browser history for guests/unverified users)
  useEffect(() => {
    if (!isCloudSynced || !user) {
      const store = loadLocalChatsStore();
      setConversations(store.conversations);
      const savedActive = (() => {
        try {
          return localStorage.getItem(LOCAL_ACTIVE_CONV_KEY);
        } catch {
          return null;
        }
      })();
      const targetId =
        activeConversationId && store.messagesByConv[activeConversationId]
          ? activeConversationId
          : savedActive && store.messagesByConv[savedActive]
            ? savedActive
            : null;
      if (targetId) {
        if (targetId !== activeConversationId) {
          setActiveConversationId(targetId);
        }
        setMessages(store.messagesByConv[targetId] || []);
      } else if (!activeConversationId) {
        setMessages([]);
      }
      return;
    }
    const q = query(collection(db, 'conversations'), where('userId', '==', user.uid), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationRecord, 'id'>) }))
          .filter((c) => c.channel === 'chat');
        rows.sort((a, b) => {
          const at = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          const bt = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
          return bt - at;
        });
        setConversations(rows);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
    );
    return () => unsub();
  }, [isCloudSynced, user]);

  const getCreatedAtSortMs = (m: ConversationMessage): number => {
    const ts = m.createdAt as { seconds?: number; nanoseconds?: number } | string | undefined;
    if (ts && typeof ts === 'object' && typeof ts.seconds === 'number' && ts.seconds > 0) {
      return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1_000_000);
    }
    if (typeof ts === 'string') {
      const parsed = Date.parse(ts);
      if (!Number.isNaN(parsed)) return parsed;
    }
    const idMatch = m.id.match(/^msg_(?:ai_)?(\d+)_/);
    if (idMatch && idMatch[1]) {
      return Number(idMatch[1]);
    }
    return Date.now();
  };

  const mergeWithPendingMessages = (rows: ConversationMessage[]): ConversationMessage[] => {
    const seenIds = new Set(rows.map((r) => r.id));
    for (const [pendingId] of pendingLocalMessagesRef.current) {
      if (seenIds.has(pendingId)) {
        pendingLocalMessagesRef.current.delete(pendingId);
      }
    }
    const merged = [...rows];
    for (const pendingMsg of pendingLocalMessagesRef.current.values()) {
      if (!seenIds.has(pendingMsg.id)) {
        merged.push(pendingMsg);
      }
    }
    merged.sort((a, b) => getCreatedAtSortMs(a) - getCreatedAtSortMs(b));
    return merged;
  };

  // Subscribe to messages for active conversation (Firestore for verified users, localStorage for guests/unverified)
  useEffect(() => {
    if (!isCloudSynced || !user) {
      if (!activeConversationId) {
        try {
          localStorage.removeItem(LOCAL_ACTIVE_CONV_KEY);
        } catch {
          // Ignore
        }
        if (pendingLocalMessagesRef.current.size === 0) {
          setMessages([]);
        }
        return;
      }
      try {
        localStorage.setItem(LOCAL_ACTIVE_CONV_KEY, activeConversationId);
      } catch {
        // Ignore
      }
      if (pendingLocalMessagesRef.current.size === 0) {
        const store = loadLocalChatsStore();
        setMessages(store.messagesByConv[activeConversationId] || []);
      }
      return;
    }
    if (!activeConversationId) {
      pendingLocalMessagesRef.current.clear();
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'conversations', activeConversationId, 'messages'),
      where('userId', '==', user.uid),
      limit(120)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationMessage, 'id'>) }));
        setMessages(mergeWithPendingMessages(rows));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `conversations/${activeConversationId}/messages`)
    );
    return () => unsub();
  }, [isCloudSynced, user, activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streaming, retryStatus]);

  const filteredConversations = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
    );
  }, [conversations, chatSearch]);

  const buildMemoryContext = (): string => {
    if (user && privateProfile && !privateProfile.memoryEnabled) return '';
    const activeMems = memories.filter((m) => m.enabled);
    if (activeMems.length === 0) return '';
    return activeMems.map((m) => `- ${m.label}: ${m.content}`).join('\n');
  };

  const handleNewChat = () => {
    userAbortedRef.current = true;
    abortRef.current?.abort();
    pendingLocalMessagesRef.current.clear();
    try {
      localStorage.removeItem(LOCAL_ACTIVE_CONV_KEY);
    } catch {
      // Ignore
    }
    setActiveConversationId(null);
    setMessages([]);
    setChatError(null);
    setFailedRequest(null);
    setRetryStatus(null);
    setAttachment(null);
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!isCloudSynced) {
      const store = loadLocalChatsStore();
      store.conversations = store.conversations.filter((c) => c.id !== convId);
      delete store.messagesByConv[convId];
      saveLocalChatsStore(store);
      setConversations(store.conversations);
      if (activeConversationId === convId) {
        handleNewChat();
      }
      return;
    }
    try {
      const msgSnap = await getDocs(collection(db, 'conversations', convId, 'messages'));
      if (!msgSnap.empty) {
        const batch = writeBatch(db);
        msgSnap.docs.forEach((m) => batch.delete(m.ref));
        await batch.commit();
      }
      await deleteDoc(doc(db, 'conversations', convId));
      if (activeConversationId === convId) {
        handleNewChat();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `conversations/${convId}`);
    }
  };

  const handleRenameConversation = async (convId: string) => {
    const trimmed = renameTitle.trim().slice(0, 120);
    setRenamingConvId(null);
    if (!trimmed) return;
    if (!isCloudSynced) {
      const store = loadLocalChatsStore();
      store.conversations = store.conversations.map((c) =>
        c.id === convId ? { ...c, title: trimmed, updatedAt: new Date().toISOString() } : c
      );
      saveLocalChatsStore(store);
      setConversations(store.conversations);
      return;
    }
    try {
      await updateDoc(doc(db, 'conversations', convId), {
        title: trimmed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
    }
  };

  const handleExportChat = (format: 'md' | 'txt' | 'json') => {
    setExportOpen(false);
    if (messages.length === 0) return;
    const convTitle =
      conversations.find((c) => c.id === activeConversationId)?.title || 'AAYUSH AI Conversation';
    let content = '';
    let mime = 'text/plain;charset=utf-8';
    if (format === 'json') {
      content = JSON.stringify(
        {
          title: convTitle,
          model,
          language,
          exportedAt: new Date().toISOString(),
          messages: messages.map((m) => ({ role: m.role, text: m.text, model: m.model })),
        },
        null,
        2
      );
      mime = 'application/json;charset=utf-8';
    } else if (format === 'md') {
      content = `# ${convTitle}\n\n` + messages.map((m) => `### ${m.role === 'user' ? 'You' : 'AAYUSH AI'}\n${m.text}\n`).join('\n');
      mime = 'text/markdown;charset=utf-8';
    } else {
      content = `${convTitle}\n${'='.repeat(convTitle.length)}\n\n` + messages.map((m) => `${m.role === 'user' ? 'You' : 'AAYUSH AI'}:\n${m.text}\n`).join('\n');
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aayush-ai-chat-${Date.now()}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setChatError(
        formatFriendlyChatError({
          rawMessage: 'Attachment must be under 5 MB.',
          currentModel: model,
          availableModels,
        })
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setAttachment({
        name: file.name,
        data: base64,
        mimeType: file.type || 'application/octet-stream',
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const sleepWithAbort = (ms: number, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });

  const syncQuotaFromResponseHeaders = (headers: Headers) => {
    const dailyLimitRaw = headers.get('X-Free-Daily-Limit');
    const dailyRemainingRaw = headers.get('X-Free-Daily-Remaining');
    const dailyResetRaw = headers.get('X-Free-Daily-Reset');
    const minuteLimitRaw = headers.get('X-RateLimit-Limit');
    const minuteRemainingRaw = headers.get('X-RateLimit-Remaining');
    const minuteResetRaw = headers.get('X-RateLimit-Reset');

    if (dailyRemainingRaw !== null || minuteRemainingRaw !== null) {
      setServerQuota((prev) => {
        const dailyLimit = dailyLimitRaw ? Number(dailyLimitRaw) : prev?.dailyLimit ?? 120;
        const dailyRemaining = dailyRemainingRaw ? Number(dailyRemainingRaw) : prev?.dailyRemaining ?? dailyLimit;
        const minuteLimit = minuteLimitRaw ? Number(minuteLimitRaw) : prev?.minuteLimit ?? 40;
        const minuteRemaining = minuteRemainingRaw ? Number(minuteRemainingRaw) : prev?.minuteRemaining ?? minuteLimit;
        return {
          dailyLimit,
          dailyRemaining,
          dailyUsed: Math.max(0, dailyLimit - dailyRemaining),
          dailyResetAt: dailyResetRaw || prev?.dailyResetAt || new Date().toISOString(),
          minuteLimit,
          minuteRemaining,
          minuteResetAt: minuteResetRaw || prev?.minuteResetAt || new Date().toISOString(),
        };
      });
    }
  };

  const runStreamCompletion = async (
    historyForApi: Array<{ role: 'user' | 'assistant'; text: string }>,
    convId: string | null,
    overrideModel?: SupportedTextModel,
    attachmentOverride?: { name: string; data: string; mimeType: string } | null
  ) => {
    const activeModel = overrideModel ?? model;
    const activeAttachment = attachmentOverride !== undefined ? attachmentOverride : attachment;

    const now = Date.now();
    if (cooldownUntilMs > now) {
      const sec = Math.max(1, Math.ceil((cooldownUntilMs - now) / 1000));
      setChatError({
        status: 429,
        code: 'RATE_LIMITED',
        englishMessage: `Please wait ${sec}s before sending another request to respect free-tier rate limits.`,
        hindiMessage: `फ्री-टियर रेट लिमिट का पालन करने के लिए कृपया ${sec} सेकंड प्रतीक्षा करें।`,
        isServiceUnavailable: false,
        isRetryable: true,
        shouldAutoRetry: false,
        retryAfterSec: sec,
        alternativeModel: availableModels.find((m) => m.id !== activeModel && m.status !== 'quota_exhausted') ?? null,
      });
      setFailedRequest({ historyForApi, convId, attachmentSnapshot: activeAttachment });
      return;
    }

    if (now - lastSendAttemptRef.current < 600) {
      return;
    }
    lastSendAttemptRef.current = now;

    const gate = canMakeFreeAiCall();
    if (!gate.allowed) {
      const isMaintenance = gate.reason?.toLowerCase().includes('maintenance') || gate.reason?.toLowerCase().includes('suspended');
      setChatError(
        formatFriendlyChatError({
          status: isMaintenance ? 403 : 429,
          code: isMaintenance ? 'ACCESS_RESTRICTED' : 'DAILY_FREE_LIMIT',
          rawMessage: gate.reason || 'Daily workspace free usage limit reached.',
          currentModel: activeModel,
          availableModels,
        })
      );
      setFailedRequest({
        historyForApi,
        convId,
        attachmentSnapshot: activeAttachment,
      });
      return;
    }

    userAbortedRef.current = false;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStreaming(true);
    setChatError(null);
    setFailedRequest(null);
    setRetryStatus(null);
    const t0 = performance.now();
    const assistantTempId = `msg_${Date.now()}_ai_${Math.random().toString(36).slice(2, 6)}`;
    const initialAssistantPlaceholder: ConversationMessage = {
      id: assistantTempId,
      userId: user?.uid || 'guest',
      role: 'assistant',
      text: '',
      model: activeModel,
      language,
    };

    pendingLocalMessagesRef.current.set(assistantTempId, initialAssistantPlaceholder);
    setMessages((prev) => [...prev, initialAssistantPlaceholder]);

    const updateAssistantLocalMessage = (nextText: string, resolvedModel: SupportedTextModel) => {
      const updatedMsg: ConversationMessage = {
        ...initialAssistantPlaceholder,
        text: nextText,
        model: resolvedModel,
      };
      pendingLocalMessagesRef.current.set(assistantTempId, updatedMsg);
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === assistantTempId);
        if (!exists) return [...prev, updatedMsg];
        return prev.map((m) => (m.id === assistantTempId ? updatedMsg : m));
      });
    };

    let accumulated = '';
    let modelActuallyUsed: SupportedTextModel = activeModel;
    let lastErr: unknown = null;

    for (let attempt = 0; attempt <= MAX_CHAT_AUTO_RETRIES; attempt += 1) {
      if (controller.signal.aborted) break;

      if (attempt > 0) {
        const delayMs = CHAT_RETRY_DELAYS_MS[attempt - 1] ?? 2000;
        setRetryStatus(
          `Model temporarily busy (503) — retrying automatically (${attempt}/${MAX_CHAT_AUTO_RETRIES})… / मॉडल व्यस्त है — पुनः प्रयास (${attempt}/${MAX_CHAT_AUTO_RETRIES})…`
        );
        try {
          await sleepWithAbort(delayMs, controller.signal);
        } catch {
          break;
        }
      }

      let timedOut = false;
      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      const resetRequestTimeout = () => {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        timeoutHandle = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 45_000);
      };

      try {
        resetRequestTimeout();
        const isCustomPers = personalitySelection.startsWith('custom:');
        const customPers = isCustomPers
          ? customPersonalities.find((p) => `custom:${p.id}` === personalitySelection)
          : undefined;
        const resolvedPersonalityMode: PersonalityModeId = isCustomPers
          ? 'custom'
          : (personalitySelection as PersonalityModeId);
        const mergedInstructions = [
          selectedAssistant?.instructions || '',
          customPers ? `Custom Personality (${customPers.name} - ${customPers.tone}): ${customPers.instructions}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const useAutoRoute = smartRouting && overrideModel === undefined;
        const resp = await fetch(apiUrl('/api/ai/chat/stream'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            messages: historyForApi,
            model: useAutoRoute ? 'auto' : activeModel,
            smartRouting: useAutoRoute,
            allowFallback: overrideModel === undefined,
            language,
            personalityMode: resolvedPersonalityMode,
            customInstructions: mergedInstructions,
            memoryContext: buildMemoryContext(),
            attachment: activeAttachment
              ? { data: activeAttachment.data, mimeType: activeAttachment.mimeType }
              : undefined,
          }),
        });

        syncQuotaFromResponseHeaders(resp.headers);

        if (!resp.ok || !resp.body) {
          const rawErrText = await resp.text().catch(() => '');
          const staticHostMsg = detectStaticHostWithoutBackend(resp, rawErrText);
          if (staticHostMsg) {
            throw new ChatStreamHttpError(staticHostMsg, resp.status, 'BACKEND_UNAVAILABLE');
          }
          let errBody: {
            error?: string;
            code?: string;
            status?: number;
            alternativeModel?: string;
            retryAfterSec?: number;
            providerStatus?: ProviderHealthStatus;
            models?: Parameters<typeof applyServerModelsPayload>[0];
          } = {};
          try {
            errBody = rawErrText ? (JSON.parse(rawErrText) as typeof errBody) : {};
          } catch {
            errBody = {};
          }
          const parsedRetry = parseRetryAfterSeconds(
            errBody.error || rawErrText,
            errBody.retryAfterSec ?? resp.headers.get('Retry-After')
          );
          throw new ChatStreamHttpError(
            errBody.error || `Service responded with status ${resp.status}`,
            errBody.status ?? resp.status,
            errBody.code,
            errBody.alternativeModel,
            parsedRetry,
            errBody.providerStatus,
            errBody.models
          );
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let serverDoneProviderStatus: ProviderHealthStatus | null = null;

        const processSseFrame = (rawFrame: string) => {
          const dataLines = rawFrame
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .filter(Boolean);
          for (const jsonStr of dataLines) {
            const parsed = JSON.parse(jsonStr) as {
              text?: string;
              error?: string;
              code?: string;
              status?: number;
              alternativeModel?: string;
              retryAfterSec?: number;
              providerStatus?: ProviderHealthStatus;
              models?: Parameters<typeof applyServerModelsPayload>[0];
              quota?: ServerQuotaSnapshot;
              done?: boolean;
              model?: string;
              providerUsed?: string;
              queueWaitMs?: number;
              meta?: {
                modelUsed?: string;
                providerUsed?: string;
                routingMode?: string;
                queueWaitMs?: number;
                fallbackFrom?: SupportedTextModel;
              };
            };
            if (parsed.error) {
              throw new ChatStreamHttpError(
                parsed.error,
                parsed.status,
                parsed.code,
                parsed.alternativeModel,
                parsed.retryAfterSec,
                parsed.providerStatus,
                parsed.models
              );
            }
            if (parsed.meta?.modelUsed) {
              if (ALLOWED_FREE_MODELS.has(parsed.meta.modelUsed as SupportedTextModel)) {
                modelActuallyUsed = parsed.meta.modelUsed as SupportedTextModel;
              }
              const prov = parsed.meta.providerUsed || 'gemini';
              const waitPart = typeof parsed.meta.queueWaitMs === 'number' && parsed.meta.queueWaitMs > 0
                ? ` · ${parsed.meta.queueWaitMs}ms queue`
                : '';
              setLastRouteNote(`${parsed.meta.modelUsed} (${prov}${waitPart})`);
            }
            if (parsed.text) {
              resetRequestTimeout();
              setRetryStatus(null);
              accumulated += parsed.text;
              updateAssistantLocalMessage(accumulated, modelActuallyUsed);
            }
            if (parsed.done) {
              if (parsed.model && ALLOWED_FREE_MODELS.has(parsed.model as SupportedTextModel)) {
                modelActuallyUsed = parsed.model as SupportedTextModel;
                if (accumulated) {
                  updateAssistantLocalMessage(accumulated, modelActuallyUsed);
                }
              }
              if (parsed.model) {
                const prov = parsed.providerUsed || 'gemini';
                setLastRouteNote(`${parsed.model} (${prov})`);
              }
              if (parsed.providerStatus) {
                serverDoneProviderStatus = parsed.providerStatus;
              }
              if (parsed.quota) setServerQuota(parsed.quota);
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          resetRequestTimeout();
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split(/\r?\n\r?\n/);
          buffer = events.pop() || '';
          for (const evt of events) {
            processSseFrame(evt);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          processSseFrame(buffer);
        }
        if (timeoutHandle) clearTimeout(timeoutHandle);

        if (!accumulated.trim()) {
          throw new ChatStreamHttpError(
            'The AI model completed without returning any text. Please retry or switch models.',
            502,
            'EMPTY_RESPONSE',
            activeModel === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen'
          );
        }

        // Success path: honestly reflect verified state on the model that actually replied
        const latency = performance.now() - t0;
        setProviderStatus(serverDoneProviderStatus ?? 'connected');
        setAvailableModels((prev) =>
          prev.map((m) =>
            m.id === modelActuallyUsed
              ? { ...m, status: 'available', latencyMs: Math.round(latency), lastCheckedAt: new Date().toISOString() }
              : m
          )
        );
        await trackUsage('chat', modelActuallyUsed, 'success', latency);
        void refreshServerQuota();

        if (isCloudSynced && user && convId) {
          try {
            await setDoc(doc(db, 'conversations', convId, 'messages', assistantTempId), {
              userId: user.uid,
              role: 'assistant',
              text: accumulated.slice(0, 16000),
              language,
              model: modelActuallyUsed,
              createdAt: serverTimestamp(),
            });
            pendingLocalMessagesRef.current.delete(assistantTempId);
            await updateDoc(doc(db, 'conversations', convId), {
              lastMessagePreview: accumulated.slice(0, 280),
              messageCount: historyForApi.length + 1,
              updatedAt: serverTimestamp(),
            });
          } catch (persistErr) {
            console.warn('Firestore assistant message save warning:', persistErr);
          }
        } else {
          pendingLocalMessagesRef.current.delete(assistantTempId);
          if (convId) {
            const store = loadLocalChatsStore();
            const existingMsgs = store.messagesByConv[convId] || [];
            const finalizedAssistant: ConversationMessage = {
              ...initialAssistantPlaceholder,
              text: accumulated.slice(0, 16000),
              model: modelActuallyUsed,
              createdAt: new Date().toISOString(),
            };
            const mergedLocal = existingMsgs.some((m) => m.id === assistantTempId)
              ? existingMsgs.map((m) => (m.id === assistantTempId ? finalizedAssistant : m))
              : [...existingMsgs, finalizedAssistant];
            persistLocalConversation(convId, mergedLocal, undefined, {
              language,
              model: modelActuallyUsed,
            });
          }
        }
        setAttachment(null);
        setRetryStatus(null);
        setStreaming(false);
        return;
      } catch (err) {
        if (timeoutHandle) clearTimeout(timeoutHandle);

        if (userAbortedRef.current) {
          pendingLocalMessagesRef.current.delete(assistantTempId);
          setMessages((prev) => prev.filter((m) => m.id !== assistantTempId || m.text.length > 0));
          setRetryStatus(null);
          setStreaming(false);
          return;
        }

        const effectiveErr = timedOut
          ? new ChatStreamHttpError(
              'AI request timed out waiting for a response.',
              504,
              'AI_TIMEOUT',
              activeModel === 'gemini-4-hydrogen' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen'
            )
          : err;

        if (!timedOut && (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError'))) {
          pendingLocalMessagesRef.current.delete(assistantTempId);
          setMessages((prev) => prev.filter((m) => m.id !== assistantTempId || m.text.length > 0));
          setRetryStatus(null);
          setStreaming(false);
          return;
        }

        lastErr = effectiveErr;
        const streamErr = effectiveErr instanceof ChatStreamHttpError ? effectiveErr : null;
        if (streamErr?.models) {
          applyServerModelsPayload(streamErr.models);
        }
        const friendlyPreview = formatFriendlyChatError({
          status: streamErr?.status,
          code: streamErr?.code,
          retryAfterSec: streamErr?.retryAfterSec,
          rawMessage: effectiveErr instanceof Error ? effectiveErr.message : 'Service unavailable.',
          currentModel: activeModel,
          availableModels,
          serverAlternativeModel: streamErr?.alternativeModel,
        });

        // Honestly update model & provider status on failure — NEVER pretend connected
        const failedModelStatus: ModelAvailabilityStatus =
          friendlyPreview.code === 'SERVICE_UNAVAILABLE' || friendlyPreview.code === 'AI_TIMEOUT'
            ? 'busy'
            : friendlyPreview.code === 'RATE_LIMITED'
              ? 'rate_limited'
              : friendlyPreview.code === 'QUOTA_EXCEEDED' || friendlyPreview.code === 'DAILY_FREE_LIMIT'
                ? 'quota_exhausted'
                : 'error';

        if (!streamErr?.models) {
          setAvailableModels((prev) =>
            prev.map((m) => (m.id === activeModel ? { ...m, status: failedModelStatus, retryAfterSec: friendlyPreview.retryAfterSec ?? null } : m))
          );
        }

        if (streamErr?.providerStatus) {
          setProviderStatus(streamErr.providerStatus);
        } else if (friendlyPreview.code === 'RATE_LIMITED') {
          setProviderStatus('rate_limited');
        } else if (friendlyPreview.code === 'QUOTA_EXCEEDED' || friendlyPreview.code === 'DAILY_FREE_LIMIT') {
          setProviderStatus('quota_exhausted');
        } else if (friendlyPreview.code === 'SERVICE_UNAVAILABLE' || friendlyPreview.code === 'AI_TIMEOUT') {
          setProviderStatus('degraded');
        } else {
          setProviderStatus('error');
        }

        // Stop auto-retrying if partial text arrived or error shouldn't auto-retry (never auto-retry 400/401/403/404/429)
        if (accumulated.length > 0 || !friendlyPreview.shouldAutoRetry || attempt === MAX_CHAT_AUTO_RETRIES) {
          if (
            friendlyPreview.retryAfterSec &&
            friendlyPreview.retryAfterSec <= 180 &&
            (friendlyPreview.code === 'RATE_LIMITED' || friendlyPreview.code === 'SERVICE_UNAVAILABLE')
          ) {
            setCooldownUntilMs(Date.now() + friendlyPreview.retryAfterSec * 1000);
          }
          setChatError(friendlyPreview);
          setFailedRequest({
            historyForApi,
            convId,
            attachmentSnapshot: activeAttachment,
          });
          if (!accumulated.trim()) {
            pendingLocalMessagesRef.current.delete(assistantTempId);
            setMessages((prev) => prev.filter((m) => m.id !== assistantTempId));
          }
          await trackUsage('chat', activeModel, 'error', performance.now() - t0);
          await logAppError(
            'chat',
            friendlyPreview.code || 'STREAM_ERROR',
            friendlyPreview.englishMessage
          );
          break;
        }
      }
    }

    if (lastErr && !accumulated.trim()) {
      pendingLocalMessagesRef.current.delete(assistantTempId);
      setMessages((prev) => prev.filter((m) => m.id !== assistantTempId));
    }
    setRetryStatus(null);
    setStreaming(false);
  };

  const handleRetryFailed = async () => {
    if (!failedRequest || streaming || cooldownSecLeft > 0) return;
    await runStreamCompletion(
      failedRequest.historyForApi,
      failedRequest.convId,
      model,
      failedRequest.attachmentSnapshot
    );
  };

  const handleSwitchAlternativeAndRetry = async (altModelId: SupportedTextModel) => {
    if (!failedRequest || streaming || !ALLOWED_FREE_MODELS.has(altModelId)) return;
    setSmartRouting(false);
    setModel(altModelId);
    setCooldownUntilMs(0);
    await runStreamCompletion(
      failedRequest.historyForApi,
      failedRequest.convId,
      altModelId,
      failedRequest.attachmentSnapshot
    );
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const promptText = input.trim();
    if (!promptText || streaming || cooldownSecLeft > 0) return;
    if (Date.now() - lastSendAttemptRef.current < 600) return;

    setInput('');
    const newMsgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const userMsg: ConversationMessage = {
      id: newMsgId,
      userId: user?.uid || 'guest',
      role: 'user',
      text: promptText,
      language,
      ...(attachment ? { attachmentName: attachment.name } : {}),
    };

    const nextHistory = [...messages, userMsg];
    pendingLocalMessagesRef.current.set(newMsgId, userMsg);
    setMessages(nextHistory);

    let convId = activeConversationId;
    if (isCloudSynced && user) {
      try {
        if (!convId) {
          convId = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          await setDoc(doc(db, 'conversations', convId), {
            userId: user.uid,
            title: promptText.slice(0, 80),
            channel: 'chat',
            language,
            model,
            ...(selectedAssistant ? { assistantId: selectedAssistant.id } : {}),
            lastMessagePreview: promptText.slice(0, 280),
            messageCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setActiveConversationId(convId);
        }
        await setDoc(doc(db, 'conversations', convId, 'messages', newMsgId), {
          userId: user.uid,
          role: 'user',
          text: promptText.slice(0, 16000),
          language,
          ...(attachment ? { attachmentName: attachment.name.slice(0, 160) } : {}),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Firestore save warning:', err);
      }
    } else {
      if (!convId) {
        convId = `local_conv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setActiveConversationId(convId);
      }
      persistLocalConversation(convId, nextHistory, promptText.slice(0, 80), { language, model });
      pendingLocalMessagesRef.current.delete(newMsgId);
    }

    await runStreamCompletion(
      nextHistory.map((m) => ({ role: m.role, text: m.text })),
      convId
    );
  };

  const removeTrailingFirestoreMessages = async (convId: string, trailingIds: string[], lastPreview: string, count: number) => {
    if (!isCloudSynced || !convId) return;
    try {
      if (trailingIds.length > 0) {
        const batch = writeBatch(db);
        trailingIds.forEach((id) => {
          batch.delete(doc(db, 'conversations', convId, 'messages', id));
        });
        await batch.commit();
      }
      await updateDoc(doc(db, 'conversations', convId), {
        lastMessagePreview: lastPreview.slice(0, 280),
        messageCount: count,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Firestore message cleanup warning:', err);
    }
  };

  const handleRegenerate = async () => {
    if (streaming || cooldownSecLeft > 0 || messages.length === 0) return;
    if (Date.now() - lastSendAttemptRef.current < MIN_SEND_INTERVAL_MS) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const cutoff = messages.length - lastUserIdx;
    const trimmed = messages.slice(0, cutoff);
    const trailing = messages.slice(cutoff);
    setMessages(trimmed);
    if (activeConversationId) {
      if (isCloudSynced && trailing.length > 0) {
        const lastMsg = trimmed[trimmed.length - 1];
        await removeTrailingFirestoreMessages(
          activeConversationId,
          trailing.map((m) => m.id),
          lastMsg?.text || '',
          trimmed.length
        );
      } else if (!isCloudSynced) {
        persistLocalConversation(activeConversationId, trimmed);
      }
    }
    await runStreamCompletion(
      trimmed.map((m) => ({ role: m.role, text: m.text })),
      activeConversationId
    );
  };

  const handleSaveEdit = async (msgId: string) => {
    if (!editingText.trim() || streaming || cooldownSecLeft > 0) return;
    if (Date.now() - lastSendAttemptRef.current < MIN_SEND_INTERVAL_MS) return;
    const idx = messages.findIndex((m) => m.id === msgId);
    if (idx === -1) return;
    const trimmedEdit = editingText.trim();
    const updated = messages.slice(0, idx + 1).map((m, i) =>
      i === idx ? { ...m, text: trimmedEdit } : m
    );
    const trailing = messages.slice(idx + 1);
    setEditingMsgId(null);
    setMessages(updated);
    if (activeConversationId) {
      if (isCloudSynced) {
        await updateDoc(doc(db, 'conversations', activeConversationId, 'messages', msgId), {
          text: trimmedEdit.slice(0, 16000),
        }).catch(() => {});
        await removeTrailingFirestoreMessages(
          activeConversationId,
          trailing.map((m) => m.id),
          trimmedEdit,
          updated.length
        );
      } else {
        persistLocalConversation(activeConversationId, updated);
      }
    }
    await runStreamCompletion(
      updated.map((m) => ({ role: m.role, text: m.text })),
      activeConversationId
    );
  };

  return (
    <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-4 h-[calc(100vh-9.5rem)] lg:h-[calc(100vh-7rem)]">
      {/* Mobile Chat History Slide-Over Drawer */}
      {mobileHistoryOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-80 max-w-[85vw] h-full bg-white dark:bg-[#0E0C16] border-r border-slate-200 dark:border-white/10 flex flex-col">
            <div className="p-3 border-b border-slate-200 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Chat History</span>
                <button
                  type="button"
                  onClick={() => setMobileHistoryOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10"
                  aria-label="Close chat history"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleNewChat();
                  setMobileHistoryOpen(false);
                }}
                className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>New Chat</span>
              </button>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={chatSearch}
                  onChange={(e) => setChatSearch(e.target.value)}
                  placeholder="Search chats…"
                  className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredConversations.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center space-y-2">
                  <p>{isCloudSynced ? 'No saved chats found.' : 'No local chats saved yet.'}</p>
                </div>
              ) : (
                filteredConversations.map((conv) => (
                  <div
                    key={conv.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                      activeConversationId === conv.id
                        ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300'
                        : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                    }`}
                    onClick={() => {
                      if (renamingConvId === conv.id) return;
                      userAbortedRef.current = true;
                      abortRef.current?.abort();
                      pendingLocalMessagesRef.current.clear();
                      setChatError(null);
                      setFailedRequest(null);
                      setRetryStatus(null);
                      setActiveConversationId(conv.id);
                      setMobileHistoryOpen(false);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{conv.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{conv.language.toUpperCase()}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteConversation(conv.id);
                      }}
                      className="p-1.5 rounded hover:text-rose-500"
                      aria-label="Delete conversation"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
              {!isCloudSynced && (
                <div className="mt-2 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] text-[11px] text-slate-500 dark:text-slate-400 text-center space-y-2">
                  <p>Saved locally in this browser. Sign in to sync across devices.</p>
                  {!user && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileHistoryOpen(false);
                        setAuthModalOpen(true);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold"
                    >
                      Sign In
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileHistoryOpen(false)} />
        </div>
      )}

      {/* Conversations History Panel */}
      <aside className="hidden lg:flex lg:col-span-3 flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] overflow-hidden">
        <div className="p-3 border-b border-slate-200 dark:border-white/10 space-y-2.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Chat</span>
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Search chats…"
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.length === 0 ? (
            <div className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              {isCloudSynced ? 'No saved chats found.' : 'No local chats saved yet.'}
            </div>
          ) : (
            filteredConversations.map((conv) => (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                  activeConversationId === conv.id
                    ? 'bg-violet-600/15 text-violet-700 dark:text-violet-300'
                    : 'hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                }`}
                onClick={() => {
                  if (renamingConvId === conv.id) return;
                  userAbortedRef.current = true;
                  abortRef.current?.abort();
                  pendingLocalMessagesRef.current.clear();
                  setChatError(null);
                  setFailedRequest(null);
                  setRetryStatus(null);
                  setActiveConversationId(conv.id);
                }}
              >
                <div className="min-w-0 flex-1">
                  {renamingConvId === conv.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleRenameConversation(conv.id);
                        if (e.key === 'Escape') setRenamingConvId(null);
                      }}
                      onBlur={() => void handleRenameConversation(conv.id)}
                      className="w-full px-1.5 py-0.5 rounded border border-violet-500 bg-white dark:bg-[#141122] text-xs"
                    />
                  ) : (
                    <>
                      <div className="text-xs font-semibold truncate">{conv.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{conv.language.toUpperCase()}</div>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingConvId(conv.id);
                      setRenameTitle(conv.title);
                    }}
                    className="p-1 rounded hover:text-violet-500"
                    aria-label="Rename conversation"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteConversation(conv.id);
                    }}
                    className="p-1 rounded hover:text-rose-500"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        {!isCloudSynced && (
          <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02] text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
            <span>Saved locally in browser</span>
            {!user && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-violet-600 text-white font-semibold shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Main Chat Canvas */}
      <section className="lg:col-span-9 flex flex-col rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] overflow-hidden">
        {/* Controls Toolbar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-semibold"
              aria-label="Open chat history"
            >
              <History className="w-3.5 h-3.5" />
              <span>Chats</span>
            </button>
            <button
              type="button"
              onClick={handleNewChat}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>

            <select
              value={smartRouting ? 'auto' : model}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'auto') {
                  setSmartRouting(true);
                } else {
                  setSmartRouting(false);
                  setModel(val as SupportedTextModel);
                }
                setCooldownUntilMs(0);
                setChatError(null);
              }}
              aria-label="Select AI model"
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="auto">Smart Auto (Best Available Free)</option>
              {availableModels.map((m) => {
                const statusSuffix =
                  m.status === 'available'
                    ? ' · Ready'
                    : m.status === 'quota_exhausted'
                      ? ' · Quota Exhausted'
                      : m.status === 'rate_limited'
                        ? ' · Rate Limited'
                        : m.status === 'busy'
                          ? ' · Busy'
                          : '';
                return (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {statusSuffix}
                  </option>
                );
              })}
            </select>

            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              aria-label="Select conversation language"
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
            >
              <option value="auto">Auto (EN · HI · BHO)</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="bho">Bhojpuri (भोजपुरी)</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-500" />
              <select
                value={personalitySelection}
                onChange={(e) => setPersonalitySelection(e.target.value)}
                aria-label="Select AI personality"
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
              >
                {BUILTIN_PERSONALITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {customPersonalities.map((cp) => (
                  <option key={cp.id} value={`custom:${cp.id}`}>
                    Custom: {cp.name}
                  </option>
                ))}
              </select>
            </div>

            {assistants.length > 0 && (
              <select
                value={selectedAssistantId || ''}
                onChange={(e) => setSelectedAssistantId(e.target.value || null)}
                aria-label="Select custom assistant"
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-xs font-medium"
              >
                <option value="">Default AAYUSH AI</option>
                {assistants.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedAssistant && (
              <div className="inline-flex items-center gap-1.5 text-xs text-violet-600 dark:text-violet-400">
                <Bot className="w-3.5 h-3.5" />
                <span>{selectedAssistant.name}</span>
              </div>
            )}

            {/* Honest Provider Status Indicator + Model Checker Trigger */}
            {apiConfigured !== null && (
              <button
                type="button"
                onClick={() => setModelPanelOpen((o) => !o)}
                title="Inspect free model availability & real quota status"
                className={`h-8 inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 rounded-lg border transition-colors ${
                  checkingModels
                    ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                    : providerStatus === 'connected'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : providerStatus === 'degraded' || providerStatus === 'rate_limited'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        : providerStatus === 'quota_exhausted' || providerStatus === 'error'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    checkingModels
                      ? 'bg-violet-500 animate-pulse'
                      : providerStatus === 'connected'
                        ? 'bg-emerald-500'
                        : providerStatus === 'degraded' || providerStatus === 'rate_limited'
                          ? 'bg-amber-500'
                          : providerStatus === 'quota_exhausted' || providerStatus === 'error'
                            ? 'bg-rose-500'
                            : 'bg-slate-400'
                  }`}
                />
                <span>
                  {checkingModels
                    ? 'Checking…'
                    : !apiConfigured || providerStatus === 'unconfigured'
                      ? 'Key Not Configured'
                      : providerStatus === 'connected'
                        ? 'Provider Online'
                        : providerStatus === 'degraded'
                          ? 'Provider Busy'
                          : providerStatus === 'rate_limited'
                            ? 'Rate Limited'
                            : providerStatus === 'quota_exhausted'
                              ? 'Quota Exhausted'
                              : providerStatus === 'error'
                                ? 'Provider Error'
                                : 'Status Unchecked'}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={checkingModels || streaming}
              onClick={() => {
                setModelPanelOpen(true);
                void handleCheckModels();
              }}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50"
              title="Run live availability check on configured free models"
            >
              <Activity className={`w-3.5 h-3.5 text-violet-500 ${checkingModels ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">{checkingModels ? 'Checking…' : 'Check Models'}</span>
            </button>

            <div className="relative">
              <button
                type="button"
                disabled={messages.length === 0}
                onClick={() => setExportOpen((o) => !o)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1 w-32 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#120F1F] shadow-xl py-1 z-30">
                  {(['md', 'txt', 'json'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleExportChat(fmt)}
                      className="w-full px-3 py-1.5 text-left text-xs hover:bg-violet-600/10"
                    >
                      Export .{fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Model Availability & Actual Quota Panel */}
        {modelPanelOpen && (
          <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#120E1D] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-violet-500" />
                <span>Free-First Model Availability &amp; Quota Status</span>
                <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                  (Paid models disabled)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {quotaDataAvailable && (
                  <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-violet-600/10 text-violet-700 dark:text-violet-300">
                    Workspace: {quotaRemaining}/{quotaLimit} left
                  </span>
                )}
                {serverQuota && (
                  <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                    Session: {serverQuota.minuteRemaining}/{serverQuota.minuteLimit} rpm · {serverQuota.dailyRemaining}/{serverQuota.dailyLimit} day
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setModelPanelOpen(false)}
                  aria-label="Close model availability panel"
                  className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-white/10"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availableModels.map((m) => {
                const badge = getModelBadgeLabel(m.status);
                const isSelected = !smartRouting && model === m.id;
                return (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                      isSelected
                        ? 'border-violet-500/50 bg-violet-600/10'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">{m.label}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badge.className}`}>
                          {badge.text}
                        </span>
                        {typeof m.latencyMs === 'number' && m.status === 'available' && (
                          <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {m.latencyMs}ms
                          </span>
                        )}
                        {typeof m.retryAfterSec === 'number' && m.retryAfterSec > 0 && (
                          <span className="text-[10px] font-mono text-amber-600 dark:text-amber-300">
                            Wait {m.retryAfterSec}s
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSelected || streaming}
                      onClick={() => {
                        setSmartRouting(false);
                        setModel(m.id);
                        setCooldownUntilMs(0);
                        setChatError(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-violet-600 text-white'
                          : 'border border-slate-200 dark:border-white/15 hover:bg-violet-600/15 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {isSelected ? 'Active' : 'Use'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {lastRouteNote ? `Last Routed: ${lastRouteNote} · ` : ''}
                {lastCheckNotice ||
                  `${providers.filter((p) => p.configured && p.modalities.includes('chat')).length} chat provider(s) active · Queue: ${
                    queues.find((q) => q.lane === 'chat')?.active ?? 0
                  }/${queues.find((q) => q.lane === 'chat')?.maxConcurrency ?? 12} active`}
              </span>
              <button
                type="button"
                disabled={checkingModels || streaming}
                onClick={() => void handleCheckModels()}
                className="font-semibold text-violet-600 dark:text-violet-400 hover:underline disabled:opacity-50"
              >
                {checkingModels ? 'Probing Free Models…' : 'Refresh Live Check'}
              </button>
            </div>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto">
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                Ask AAYUSH AI anything
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Type in English, Hindi, or Bhojpuri. Attach an image or PDF, or pick a prompt below to begin.
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                {[
                  'Explain quantum computing in simple Hindi',
                  'Bhojpuri mein ek motivational subah ka sandesh likhi',
                  'Write a clean responsive navbar in Tailwind CSS',
                  'Compare REST API vs GraphQL with a table',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setInput(sample)}
                    className="p-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-violet-500/40 text-left text-xs text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === messages.length - 1;
              return (
                <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 ${
                      isUser
                        ? 'bg-violet-600 text-white'
                        : 'border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.attachmentName && (
                      <div className="mb-1.5 text-[11px] opacity-80 font-mono">
                        Attachment: {msg.attachmentName}
                      </div>
                    )}

                    {editingMsgId === msg.id ? (
                      <div className="space-y-2 min-w-[240px]">
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={3}
                          className="w-full rounded-xl p-2 text-sm text-slate-900 bg-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white/20 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={streaming || cooldownSecLeft > 0}
                            onClick={() => void handleSaveEdit(msg.id)}
                            className="px-2.5 py-1 rounded-lg bg-white text-violet-700 text-xs font-semibold disabled:opacity-50"
                          >
                            {cooldownSecLeft > 0 ? `Wait ${cooldownSecLeft}s` : 'Save & Re-run'}
                          </button>
                        </div>
                      </div>
                    ) : isUser ? (
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                    ) : msg.text ? (
                      <MarkdownRenderer content={msg.text} />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-300">
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>{retryStatus || 'Thinking…'}</span>
                      </div>
                    )}

                    {/* Message Actions & Model Attribution */}
                    <div className="mt-2 flex items-center justify-between gap-3 text-[11px] opacity-75">
                      {!isUser && msg.model ? (
                        <span className="font-mono text-[10px] opacity-70 truncate">{msg.model}</span>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        {isUser && !streaming && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingText(msg.text);
                            }}
                            className="inline-flex items-center gap-1 hover:opacity-100"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {!isUser && msg.text && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(msg.text);
                                setCopiedId(msg.id);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 hover:opacity-100"
                            >
                              {copiedId === msg.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const sharePayload = `${msg.text}\n\n— Shared from AAYUSH AI`;
                                try {
                                  if (navigator.share) {
                                    await navigator.share({ title: 'AAYUSH AI Response', text: sharePayload });
                                  } else {
                                    await navigator.clipboard.writeText(sharePayload);
                                  }
                                } catch {
                                  await navigator.clipboard.writeText(sharePayload).catch(() => {});
                                }
                                setSharedId(msg.id);
                                setTimeout(() => setSharedId(null), 1800);
                              }}
                              className="inline-flex items-center gap-1 hover:opacity-100"
                            >
                              {sharedId === msg.id ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                              <span>{sharedId === msg.id ? 'Shared' : 'Share'}</span>
                            </button>
                            {isLastAssistant && !streaming && (
                              <button
                                type="button"
                                disabled={cooldownSecLeft > 0}
                                onClick={() => void handleRegenerate()}
                                className="inline-flex items-center gap-1 hover:opacity-100 disabled:opacity-40"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>{cooldownSecLeft > 0 ? `Wait ${cooldownSecLeft}s` : 'Regenerate'}</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Friendly Bilingual Error Banner with Cooldown, Retry & Alternative Free Model Switch */}
        {chatError && (
          <div
            role="alert"
            className="mx-4 mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                <div className="space-y-1">
                  <p className="font-semibold">{chatError.englishMessage}</p>
                  <p className="opacity-90">{chatError.hindiMessage}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatError(null)}
                aria-label="Dismiss error"
                className="p-1 rounded-lg hover:bg-rose-500/15 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pl-6">
              {failedRequest && chatError.isRetryable && (
                <button
                  type="button"
                  disabled={streaming || cooldownSecLeft > 0}
                  onClick={() => void handleRetryFailed()}
                  className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {cooldownSecLeft > 0 ? <Clock className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  <span>
                    {cooldownSecLeft > 0
                      ? `Retry in ${cooldownSecLeft}s / ${cooldownSecLeft} सेकंड में पुनः प्रयास`
                      : 'Retry / पुनः प्रयास करें'}
                  </span>
                </button>
              )}

              {failedRequest && chatError.alternativeModel && (
                <button
                  type="button"
                  disabled={streaming}
                  onClick={() => void handleSwitchAlternativeAndRetry(chatError.alternativeModel!.id)}
                  className="min-h-[34px] px-3 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  <span>Switch to {chatError.alternativeModel.label}</span>
                </button>
              )}

              <button
                type="button"
                disabled={checkingModels || streaming}
                onClick={() => {
                  setModelPanelOpen(true);
                  void handleCheckModels();
                }}
                className="min-h-[34px] px-3 rounded-lg border border-rose-500/30 hover:bg-rose-500/15 font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Check Models / मॉडल जांचें</span>
              </button>
            </div>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSend} className="p-3 sm:p-4 border-t border-slate-200 dark:border-white/10">
          {attachment && (
            <div className="mb-2 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-violet-600/10 text-violet-700 dark:text-violet-300 text-xs">
              <span>{attachment.name}</span>
              <button type="button" onClick={() => setAttachment(null)}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf,text/plain"
              className="hidden"
              onChange={handleFileSelect}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              aria-label="Attach image or PDF"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              rows={1}
              placeholder={
                cooldownSecLeft > 0
                  ? `Rate-limit cooldown: ${cooldownSecLeft}s remaining…`
                  : 'Message AAYUSH AI (English, हिन्दी, भोजपुरी)…'
              }
              className="flex-1 min-h-[44px] max-h-36 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
            />

            <button
              type="submit"
              disabled={!input.trim() || streaming || cooldownSecLeft > 0}
              className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white inline-flex items-center justify-center gap-1.5 text-sm font-semibold transition-colors"
              aria-label="Send message"
            >
              {streaming ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : cooldownSecLeft > 0 ? (
                <span className="text-xs font-mono tabular-nums">{cooldownSecLeft}s</span>
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};
