import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import type {
  AppNotification,
  CacheStats,
  CustomAssistant,
  CustomPersonality,
  GatewayModelCatalogEntry,
  GatewayPaidGates,
  PageRoute,
  PlatformConfig,
  ProviderDescriptor,
  QueueLaneStats,
  SupportedLanguage,
  SupportedTextModel,
  ThemeMode,
  UsageLogRecord,
  UserMemoryItem,
  UserPrivateProfile,
  UserPublicProfile,
} from '../types/aayush';
import type { ServerQuotaSnapshot } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';

const OWNER_EMAIL = 'aayushsinghrajput7970@gmail.com';

const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  freeDailyChatLimit: 40,
  freeDailyVoiceLimit: 15,
  freeDailyTtsLimit: 20,
  freeDailyResearchLimit: 15,
  paidImageGenEnabled: false,
  paidVideoGenEnabled: false,
  paidMusicGenEnabled: false,
  maintenanceMode: false,
  updatedBy: 'system',
};

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  publicProfile: UserPublicProfile | null;
  privateProfile: UserPrivateProfile | null;
  platformConfig: PlatformConfig;
  isAdmin: boolean;
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  activeRoute: PageRoute;
  navigate: (route: PageRoute) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  selectedAssistantId: string | null;
  setSelectedAssistantId: (id: string | null) => void;
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  memories: UserMemoryItem[];
  assistants: CustomAssistant[];
  customPersonalities: CustomPersonality[];
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  pushNotification: (input: {
    title: string;
    body: string;
    category: AppNotification['category'];
    actionRoute?: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  quotaRemaining: number;
  quotaLimit: number;
  quotaUsedToday: number;
  quotaDataAvailable: boolean;
  serverQuota: ServerQuotaSnapshot | null;
  refreshServerQuota: () => Promise<void>;
  setServerQuota: React.Dispatch<React.SetStateAction<ServerQuotaSnapshot | null>>;
  providers: ProviderDescriptor[];
  gatewayCatalog: GatewayModelCatalogEntry[];
  queues: QueueLaneStats[];
  cacheStats: CacheStats | null;
  paidGates: GatewayPaidGates;
  whatsappConfigured: boolean;
  refreshGatewayStatus: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  updateUserSettings: (updates: {
    displayName?: string;
    photoUrl?: string;
    preferredLanguage?: SupportedLanguage;
    theme?: ThemeMode;
    memoryEnabled?: boolean;
    defaultModel?: SupportedTextModel;
  }) => Promise<void>;
  trackUsage: (
    module: UsageLogRecord['module'],
    model: string,
    status: UsageLogRecord['status'],
    latencyMs: number
  ) => Promise<void>;
  logAppError: (module: string, errorCode: string, message: string) => Promise<void>;
  canMakeFreeAiCall: () => { allowed: boolean; reason?: string };
}

const AppContext = createContext<AppContextValue | null>(null);

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function getInitialRouteFromPath(): PageRoute {
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '') as PageRoute;
  const validRoutes: PageRoute[] = [
    'home',
    'dashboard',
    'chat',
    'voice',
    'video-call',
    'image-studio',
    'video-studio',
    'audio-studio',
    'research',
    'coding-studio',
    'document-studio',
    'learning',
    'data-analyst',
    'assistants',
    'workflows',
    'plugins',
    'community',
    'business-tools',
    'creator-tools',
    'memory',
    'files',
    'history',
    'projects',
    'notifications',
    'profile',
    'settings',
    'admin',
    'about',
    'creator',
    'contact',
    'privacy',
    'terms',
  ];
  return validRoutes.includes(path) ? path : 'home';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [, setAuthRefreshTick] = useState(0);
  const [authLoading, setAuthLoading] = useState(true);
  const [publicProfile, setPublicProfile] = useState<UserPublicProfile | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivateProfile | null>(null);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [isAdminDoc, setIsAdminDoc] = useState(false);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('aayush_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [activeRoute, setActiveRoute] = useState<PageRoute>(getInitialRouteFromPath);
  const [searchQuery, setSearchQuery] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [selectedAssistantId, setSelectedAssistantId] = useState<string | null>(null);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [assistants, setAssistants] = useState<CustomAssistant[]>([]);
  const [customPersonalities, setCustomPersonalities] = useState<CustomPersonality[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [guestDailyCount, setGuestDailyCount] = useState<number>(() => {
    const raw = localStorage.getItem(`aayush_guest_usage_${todayStr()}`);
    return raw ? Number(raw) || 0 : 0;
  });
  const [serverQuota, setServerQuota] = useState<ServerQuotaSnapshot | null>(null);
  const [providers, setProviders] = useState<ProviderDescriptor[]>([]);
  const [gatewayCatalog, setGatewayCatalog] = useState<GatewayModelCatalogEntry[]>([]);
  const [queues, setQueues] = useState<QueueLaneStats[]>([]);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [paidGates, setPaidGates] = useState<GatewayPaidGates>({
    serverEnvEnabled: false,
    imageGeneration: false,
    videoGeneration: false,
    musicGeneration: false,
    proReasoning: false,
  });
  const [whatsappConfigured, setWhatsappConfigured] = useState(false);

  const refreshServerQuota = useCallback(async () => {
    try {
      const resp = await fetch(apiUrl('/api/ai/quota'));
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => null)) as {
        serverSession?: ServerQuotaSnapshot;
        queues?: QueueLaneStats[];
        cache?: CacheStats;
      } | null;
      if (data?.serverSession && typeof data.serverSession.dailyRemaining === 'number') {
        setServerQuota(data.serverSession);
      }
      if (Array.isArray(data?.queues)) setQueues(data.queues);
      if (data?.cache) setCacheStats(data.cache);
    } catch {
      // Non-blocking: omit server quota when unavailable
    }
  }, []);

  const refreshGatewayStatus = useCallback(async () => {
    try {
      const [provResp, optResp] = await Promise.all([
        fetch(apiUrl('/api/ai/providers')),
        fetch(apiUrl('/api/config/options')).catch(() => null),
      ]);
      if (optResp && optResp.ok) {
        const optData = (await optResp.json().catch(() => null)) as { whatsappConfigured?: boolean } | null;
        if (optData) setWhatsappConfigured(Boolean(optData.whatsappConfigured));
      }
      if (!provResp.ok) return;
      const data = (await provResp.json().catch(() => null)) as {
        providers?: ProviderDescriptor[];
        catalog?: GatewayModelCatalogEntry[];
        queues?: QueueLaneStats[];
        cache?: CacheStats;
        policy?: {
          serverPaidEnvEnabled?: boolean;
          paidServices?: {
            imageGen?: boolean;
            videoGen?: boolean;
            musicGen?: boolean;
            proReasoning?: boolean;
          };
        };
      } | null;
      if (!data) return;
      if (Array.isArray(data.providers)) setProviders(data.providers);
      if (Array.isArray(data.catalog)) setGatewayCatalog(data.catalog);
      if (Array.isArray(data.queues)) setQueues(data.queues);
      if (data.cache) setCacheStats(data.cache);
      if (data.policy) {
        const envOn = Boolean(data.policy.serverPaidEnvEnabled);
        setPaidGates({
          serverEnvEnabled: envOn,
          imageGeneration: envOn && Boolean(data.policy.paidServices?.imageGen),
          videoGeneration: envOn && Boolean(data.policy.paidServices?.videoGen),
          musicGeneration: envOn && Boolean(data.policy.paidServices?.musicGen),
          proReasoning: envOn && Boolean(data.policy.paidServices?.proReasoning),
        });
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void refreshServerQuota();
    void refreshGatewayStatus();
  }, [refreshServerQuota, refreshGatewayStatus]);

  // Sync Tailwind .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('aayush_theme', theme);
  }, [theme]);

  // Browser back/forward navigation sync
  useEffect(() => {
    const onPopState = () => {
      setActiveRoute(getInitialRouteFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((route: PageRoute) => {
    setActiveRoute(route);
    const targetPath = route === 'home' ? '/' : `/${route}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Platform config subscription
  useEffect(() => {
    const ref = doc(db, 'platform_config', 'features');
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setPlatformConfig({ ...DEFAULT_PLATFORM_CONFIG, ...(snap.data() as Partial<PlatformConfig>) });
        }
      },
      () => {
        // Public read fallback to defaults if doc doesn't exist yet
      }
    );
    return () => unsub();
  }, []);

  // Auth listener + User Profile bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setPublicProfile(null);
        setPrivateProfile(null);
        setMemories([]);
        setAssistants([]);
        setCustomPersonalities([]);
        setNotifications([]);
        setIsAdminDoc(false);
        setAuthLoading(false);
        return;
      }

      if (nextUser.emailVerified) {
        try {
          const pubRef = doc(db, 'users_public', nextUser.uid);
          const privRef = doc(db, 'users_private', nextUser.uid);
          const [pubSnap, privSnap] = await Promise.all([getDoc(pubRef), getDoc(privRef)]);

          if (!pubSnap.exists()) {
            const payload: UserPublicProfile = {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'User').slice(0, 80),
              ...(nextUser.photoURL ? { photoUrl: nextUser.photoURL.slice(0, 1000) } : {}),
              preferredLanguage: 'auto',
              accountStatus: 'active',
              role: 'user',
              dailyQuotaLimit: 40,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(pubRef, payload);
          }

          if (!privSnap.exists()) {
            const privPayload: UserPrivateProfile = {
              uid: nextUser.uid,
              email: (nextUser.email || 'user@aayushai.local').slice(0, 200),
              theme,
              memoryEnabled: true,
              defaultModel: 'gemini-4-hydrogen',
              dailyUsageCount: 0,
              usageDate: todayStr(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(privRef, privPayload);
          }

          const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
          setIsAdminDoc(adminSnap.exists());
        } catch (err) {
          console.warn('Profile bootstrap notice:', err);
        }
      }
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Realtime subscriptions for signed-in user profiles, memories, and custom assistants
  useEffect(() => {
    if (!user) return;
    const uid = user.uid;

    const unsubPub = onSnapshot(
      doc(db, 'users_public', uid),
      (snap) => {
        if (snap.exists()) {
          setPublicProfile(snap.data() as UserPublicProfile);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users_public/${uid}`);
      }
    );

    const unsubPriv = onSnapshot(
      doc(db, 'users_private', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserPrivateProfile;
          setPrivateProfile(data);
          if (data.theme && data.theme !== theme) {
            setThemeState(data.theme);
          }
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users_private/${uid}`);
      }
    );

    const getSec = (ts: unknown) => (ts as { seconds?: number } | undefined)?.seconds || 0;

    const memQ = query(collection(db, 'user_memories'), where('userId', '==', uid), limit(40));
    const unsubMem = onSnapshot(
      memQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserMemoryItem, 'id'>) }));
        list.sort((a, b) => getSec(b.updatedAt) - getSec(a.updatedAt));
        setMemories(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'user_memories');
      }
    );

    const asstQ = query(collection(db, 'custom_assistants'), where('userId', '==', uid), limit(30));
    const unsubAsst = onSnapshot(
      asstQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomAssistant, 'id'>) }));
        list.sort((a, b) => getSec(b.updatedAt) - getSec(a.updatedAt));
        setAssistants(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'custom_assistants');
      }
    );

    const persQ = query(collection(db, 'custom_personalities'), where('userId', '==', uid), limit(25));
    const unsubPers = onSnapshot(
      persQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomPersonality, 'id'>) }));
        list.sort((a, b) => getSec(b.updatedAt) - getSec(a.updatedAt));
        setCustomPersonalities(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'custom_personalities');
      }
    );

    const notifQ = query(collection(db, 'notifications'), where('userId', '==', uid), limit(40));
    const unsubNotif = onSnapshot(
      notifQ,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }));
        list.sort((a, b) => getSec(b.createdAt) - getSec(a.createdAt));
        setNotifications(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    );

    return () => {
      unsubPub();
      unsubPriv();
      unsubMem();
      unsubAsst();
      unsubPers();
      unsubNotif();
    };
  }, [user]);

  const isAdmin = useMemo(() => {
    if (!user || !user.emailVerified) return false;
    return user.email === OWNER_EMAIL || isAdminDoc || publicProfile?.role === 'admin';
  }, [user, isAdminDoc, publicProfile?.role]);

  const setTheme = useCallback(
    (next: ThemeMode) => {
      setThemeState(next);
      if (user && user.emailVerified) {
        updateDoc(doc(db, 'users_private', user.uid), {
          theme: next,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [user]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);

  const quotaDataAvailable = useMemo(() => {
    if (user && user.emailVerified) {
      return Boolean(privateProfile && publicProfile);
    }
    return serverQuota !== null;
  }, [user, privateProfile, publicProfile, serverQuota]);

  const quotaLimit = useMemo(() => {
    if (user && user.emailVerified) {
      return publicProfile?.dailyQuotaLimit ?? platformConfig.freeDailyChatLimit ?? 40;
    }
    return serverQuota ? Math.min(15, serverQuota.dailyLimit) : 15;
  }, [user, publicProfile?.dailyQuotaLimit, platformConfig.freeDailyChatLimit, serverQuota]);

  const quotaUsedToday = useMemo(() => {
    if (user && user.emailVerified) {
      if (!privateProfile) return 0;
      return privateProfile.usageDate === todayStr() ? privateProfile.dailyUsageCount : 0;
    }
    if (serverQuota) {
      return Math.max(guestDailyCount, serverQuota.dailyUsed);
    }
    return guestDailyCount;
  }, [user, privateProfile, guestDailyCount, serverQuota]);

  const quotaRemaining = Math.max(0, quotaLimit - quotaUsedToday);

  const canMakeFreeAiCall = useCallback(() => {
    if (platformConfig.maintenanceMode && !isAdmin) {
      return { allowed: false, reason: 'Platform is temporarily in maintenance mode.' };
    }
    if (publicProfile?.accountStatus === 'suspended') {
      return { allowed: false, reason: 'Your account is currently suspended. Contact the platform administrator.' };
    }
    if (quotaRemaining <= 0) {
      return {
        allowed: false,
        reason: user
          ? `Daily Free-First limit (${quotaLimit}) reached. Quota resets tomorrow.`
          : 'Guest preview limit (15 calls/day) reached. Sign in with Google for higher free daily limits.',
      };
    }
    return { allowed: true };
  }, [platformConfig.maintenanceMode, isAdmin, publicProfile?.accountStatus, quotaRemaining, quotaLimit, user]);

  const trackUsage = useCallback(
    async (
      module: UsageLogRecord['module'],
      model: string,
      status: UsageLogRecord['status'],
      latencyMs: number
    ) => {
      if (!user || !user.emailVerified) {
        const nextCount = guestDailyCount + 1;
        setGuestDailyCount(nextCount);
        localStorage.setItem(`aayush_guest_usage_${todayStr()}`, String(nextCount));
        return;
      }

      const today = todayStr();
      const nextCount =
        privateProfile?.usageDate === today ? (privateProfile.dailyUsageCount || 0) + 1 : 1;

      try {
        await updateDoc(doc(db, 'users_private', user.uid), {
          dailyUsageCount: nextCount,
          usageDate: today,
          updatedAt: serverTimestamp(),
        });

        const logId = `use_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await setDoc(doc(db, 'usage_logs', logId), {
          userId: user.uid,
          module,
          model: model.slice(0, 64),
          status,
          latencyMs: Math.max(0, Math.min(300000, Math.round(latencyMs))),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Usage log error:', err);
      }
    },
    [user, guestDailyCount, privateProfile]
  );

  const logAppError = useCallback(
    async (module: string, errorCode: string, message: string) => {
      if (!user || !user.emailVerified) return;
      try {
        const errId = `err_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await setDoc(doc(db, 'error_logs', errId), {
          userId: user.uid,
          module: module.slice(0, 60),
          errorCode: errorCode.slice(0, 60),
          message: message.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch {
        // Avoid cascading errors while logging errors
      }
    },
    [user]
  );

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
    setAuthModalOpen(false);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    await signInWithEmailAndPassword(auth, cleanEmail, password);
    setAuthModalOpen(false);
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
    await sendEmailVerification(cred.user);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    await sendPasswordResetEmail(auth, cleanEmail);
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await reload(auth.currentUser);
    setUser(auth.currentUser);
    setAuthRefreshTick((t) => t + 1);
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const updateUserSettings = useCallback(
    async (updates: {
      displayName?: string;
      photoUrl?: string;
      preferredLanguage?: SupportedLanguage;
      theme?: ThemeMode;
      memoryEnabled?: boolean;
      defaultModel?: SupportedTextModel;
    }) => {
      if (!user || !user.emailVerified) {
        throw new Error('Please sign in with a verified account to save settings.');
      }
      const pubUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.displayName !== undefined) {
        pubUpdates.displayName = updates.displayName.trim().slice(0, 80) || 'User';
      }
      if (updates.photoUrl !== undefined) {
        pubUpdates.photoUrl = updates.photoUrl.trim().slice(0, 1000);
      }
      if (updates.preferredLanguage !== undefined) {
        pubUpdates.preferredLanguage = updates.preferredLanguage;
      }

      if (Object.keys(pubUpdates).length > 1) {
        try {
          await updateDoc(doc(db, 'users_public', user.uid), pubUpdates);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users_public/${user.uid}`);
        }
      }

      const privUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.theme !== undefined) {
        privUpdates.theme = updates.theme;
        setThemeState(updates.theme);
      }
      if (updates.memoryEnabled !== undefined) {
        privUpdates.memoryEnabled = updates.memoryEnabled;
      }
      if (updates.defaultModel !== undefined) {
        privUpdates.defaultModel = updates.defaultModel;
      }

      if (Object.keys(privUpdates).length > 1) {
        try {
          await updateDoc(doc(db, 'users_private', user.uid), privUpdates);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users_private/${user.uid}`);
        }
      }

      if (updates.displayName || updates.photoUrl) {
        await updateProfile(user, {
          ...(updates.displayName ? { displayName: updates.displayName.trim().slice(0, 80) } : {}),
          ...(updates.photoUrl ? { photoURL: updates.photoUrl.trim().slice(0, 1000) } : {}),
        });
      }
    },
    [user]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const pushNotification = useCallback(
    async (input: {
      title: string;
      body: string;
      category: AppNotification['category'];
      actionRoute?: string;
    }) => {
      const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const localItem: AppNotification = {
        id,
        userId: user?.uid || 'guest',
        title: input.title.slice(0, 120),
        body: input.body.slice(0, 600),
        category: input.category,
        read: false,
        ...(input.actionRoute ? { actionRoute: input.actionRoute.slice(0, 60) } : {}),
        createdAt: new Date().toISOString(),
      };
      if (!user || !user.emailVerified) {
        setNotifications((prev) => [localItem, ...prev].slice(0, 30));
        return;
      }
      try {
        await setDoc(doc(db, 'notifications', id), {
          userId: user.uid,
          title: localItem.title,
          body: localItem.body,
          category: localItem.category,
          read: false,
          ...(localItem.actionRoute ? { actionRoute: localItem.actionRoute } : {}),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Notification write skipped:', err);
      }
    },
    [user]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!user || !user.emailVerified) {
        setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
        return;
      }
      try {
        await updateDoc(doc(db, 'notifications', id), { read: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
      }
    },
    [user]
  );

  const deleteAccount = useCallback(async () => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    const collectionsToClear = [
      'conversations',
      'user_memories',
      'custom_assistants',
      'custom_personalities',
      'user_files',
      'user_projects',
      'workflows',
      'notifications',
      'installed_plugins',
      'blocked_users',
      'support_tickets',
      'usage_logs',
    ];
    for (const colName of collectionsToClear) {
      const snap = await getDocs(query(collection(db, colName), where('userId', '==', uid), limit(100)));
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await deleteDoc(doc(db, 'users_private', uid)).catch(() => {});
    await deleteDoc(doc(db, 'users_public', uid)).catch(() => {});
    await deleteUser(auth.currentUser);
  }, []);

  const value: AppContextValue = {
    user,
    authLoading,
    publicProfile,
    privateProfile,
    platformConfig,
    isAdmin,
    theme,
    setTheme,
    toggleTheme,
    activeRoute,
    navigate,
    searchQuery,
    setSearchQuery,
    authModalOpen,
    setAuthModalOpen,
    selectedAssistantId,
    setSelectedAssistantId,
    activeConversationId,
    setActiveConversationId,
    activeProjectId,
    setActiveProjectId,
    memories,
    assistants,
    customPersonalities,
    notifications,
    unreadNotificationsCount,
    pushNotification,
    markNotificationRead,
    quotaRemaining,
    quotaLimit,
    quotaUsedToday,
    quotaDataAvailable,
    serverQuota,
    refreshServerQuota,
    setServerQuota,
    providers,
    gatewayCatalog,
    queues,
    cacheStats,
    paidGates,
    whatsappConfigured,
    refreshGatewayStatus,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
    deleteAccount,
    updateUserSettings,
    trackUsage,
    logAppError,
    canMakeFreeAiCall,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
