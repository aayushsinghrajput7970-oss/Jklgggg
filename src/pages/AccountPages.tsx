import React, { useEffect, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  User as UserIcon,
  Mail,
  KeyRound,
  LogOut,
  Trash2,
  Save,
  Sun,
  Moon,
  Download,
  Smartphone,
  Shield,
  CheckCircle2,
  AlertCircle,
  Lock,
  Sparkles,
  Plus,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { apiUrl } from '../utils/apiConfig';
import type { SupportedLanguage, SupportedTextModel } from '../types/aayush';

export const ProfilePage: React.FC = () => {
  const {
    user,
    publicProfile,
    privateProfile,
    updateUserSettings,
    sendPasswordReset,
    logout,
    deleteAccount,
    setAuthModalOpen,
    quotaRemaining,
    quotaLimit,
    quotaDataAvailable,
  } = useApp();

  const [displayName, setDisplayName] = useState(publicProfile?.displayName || user?.displayName || '');
  const [photoUrl, setPhotoUrl] = useState(publicProfile?.photoUrl || user?.photoURL || '');
  const [preferredLanguage, setPreferredLanguage] = useState<SupportedLanguage>(
    publicProfile?.preferredLanguage || 'auto'
  );
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(publicProfile?.displayName || user?.displayName || '');
    setPhotoUrl(publicProfile?.photoUrl || user?.photoURL || '');
    setPreferredLanguage(publicProfile?.preferredLanguage || 'auto');
  }, [publicProfile, user]);

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-8 text-center space-y-4">
        <UserIcon className="w-10 h-10 mx-auto text-violet-500" />
        <h2 className="text-xl font-bold">Sign In to Manage Your Profile</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Register or sign in with Google or Email to sync your profile, custom assistants, files, and higher Free-First quotas.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="min-h-[44px] px-6 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await updateUserSettings({ displayName, photoUrl, preferredLanguage });
      setStatus('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async () => {
    if (!user.email) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      await sendPasswordReset(user.email);
      setStatus(`Password recovery link sent to ${user.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send password reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes('requires-recent-login')
          ? 'For security, please log out and sign in again before deleting your account.'
          : err instanceof Error
            ? err.message
            : 'Account deletion failed.'
      );
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName || 'Profile picture'}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-violet-500/30"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-violet-600 text-white text-2xl font-bold flex items-center justify-center">
              {(displayName || user.email || 'U')[0].toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="text-lg font-bold">{displayName || 'AAYUSH AI User'}</h2>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" />
              <span>{user.email}</span>
            </p>
            <p className="mt-1 text-xs text-violet-600 dark:text-violet-400 font-medium tabular-nums">
              {quotaDataAvailable
                ? `Workspace Spark Quota: ${quotaRemaining} / ${quotaLimit} remaining today · Role: ${publicProfile?.role || 'user'}`
                : `Role: ${publicProfile?.role || 'user'} · Quota data loading…`}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
              <span
                className={`px-2 py-0.5 rounded-md font-semibold ${
                  user.emailVerified
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {user.emailVerified ? 'Email Verified' : 'Email Unverified'}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 font-medium">
                Account: {publicProfile?.accountStatus || 'active'}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-violet-600/10 text-violet-700 dark:text-violet-300 font-medium">
                Rate-Limit & Billing Guard Active
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4"
      >
        <h3 className="text-base font-bold">Profile Details</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-500">Display Name</span>
            <input
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-500">Preferred Language</span>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as SupportedLanguage)}
              className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option value="auto">Auto Detect (EN / HI / BHO)</option>
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="bho">Bhojpuri (भोजपुरी)</option>
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-500">Profile Picture URL (https://)</span>
          <input
            type="url"
            maxLength={1000}
            value={photoUrl}
            onChange={(e) => setPhotoUrl(e.target.value)}
            placeholder="https://…"
            className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
          />
        </label>

        {status && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{status}</span>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetPassword()}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold inline-flex items-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            <span>Send Password Reset Email</span>
          </button>

          <button
            type="submit"
            disabled={busy || !user.emailVerified}
            className="min-h-[42px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>Save Changes</span>
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-6 space-y-3">
        <h3 className="text-base font-bold text-rose-600 dark:text-rose-400">Delete Account</h3>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Permanently removes your conversations, memories, custom assistants, saved files, and Firebase Auth account.
          {privateProfile?.email ? ` (${privateProfile.email})` : ''}
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-[40px] px-4 rounded-xl border border-rose-500/40 text-rose-600 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            <span>Delete My Account</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDeleteAccount()}
              className="min-h-[40px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
            >
              Confirm Permanent Deletion
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    user,
    theme,
    setTheme,
    privateProfile,
    platformConfig,
    updateUserSettings,
    quotaRemaining,
    quotaLimit,
    quotaUsedToday,
    quotaDataAvailable,
    paidGates,
    customPersonalities,
    navigate,
    setAuthModalOpen,
  } = useApp();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [permNotice, setPermNotice] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [persName, setPersName] = useState('');
  const [persTone, setPersTone] = useState('');
  const [persInstructions, setPersInstructions] = useState('');
  const [persBusy, setPersBusy] = useState(false);
  const [persError, setPersError] = useState<string | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipNotice, setZipNotice] = useState<string | null>(null);

  const handleDownloadFullZip = async () => {
    setDownloadingZip(true);
    setZipNotice(null);
    try {
      const resp = await fetch(apiUrl('/api/export/AAYUSH-AI-FULL-SOURCE.zip'));
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `Download failed (HTTP ${resp.status})`);
      }
      const blob = await resp.blob();
      if (!blob || blob.size === 0) {
        throw new Error('Downloaded ZIP archive was empty.');
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'AAYUSH-AI-FULL-SOURCE.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setZipNotice(`AAYUSH-AI-FULL-SOURCE.zip downloaded (${(blob.size / (1024 * 1024)).toFixed(2)} MB).`);
    } catch (err) {
      setZipNotice(err instanceof Error ? err.message : 'Unable to download ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const testPermissions = async () => {
    setPermNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermNotice('Camera/Microphone API is unavailable in this browser or non-HTTPS context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach((t) => t.stop());
      setPermNotice('Camera and Microphone permissions are granted and ready for AI Voice & Video Calls.');
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setPermNotice('Camera or Microphone permission blocked. Enable them in your Android/Desktop browser site settings.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setPermNotice('No camera or microphone hardware detected on this device.');
      } else {
        setPermNotice('Could not access Camera/Microphone. Check browser permissions and try again.');
      }
    }
  };

  const handleModelChange = async (model: SupportedTextModel) => {
    if (!user || !user.emailVerified) return;
    await updateUserSettings({ defaultModel: model });
    setSavedMsg(`Default model updated to ${model}.`);
  };

  const handleCreatePersonality = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) {
      setAuthModalOpen(true);
      return;
    }
    if (!persName.trim() || !persTone.trim() || !persInstructions.trim()) {
      setPersError('Name, tone, and custom personality instructions are required.');
      return;
    }
    setPersBusy(true);
    setPersError(null);
    try {
      const persId = `pers_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'custom_personalities', persId), {
        userId: user.uid,
        name: persName.trim().slice(0, 60),
        tone: persTone.trim().slice(0, 80),
        instructions: persInstructions.trim().slice(0, 1200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPersName('');
      setPersTone('');
      setPersInstructions('');
      setSavedMsg('Custom personality created and available in AI Chat.');
    } catch (err) {
      setPersError(err instanceof Error ? err.message : 'Failed to create personality.');
      handleFirestoreError(err, OperationType.CREATE, 'custom_personalities');
    } finally {
      setPersBusy(false);
    }
  };

  const handleDeletePersonality = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'custom_personalities', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `custom_personalities/${id}`);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <h2 className="text-base font-bold">Appearance & Theme</h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`min-h-[48px] px-4 rounded-xl border flex items-center justify-center gap-2 text-sm font-semibold ${
              theme === 'dark'
                ? 'border-violet-500 bg-violet-600/15 text-violet-300'
                : 'border-slate-200 dark:border-white/10'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark Purple Mode</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`min-h-[48px] px-4 rounded-xl border flex items-center justify-center gap-2 text-sm font-semibold ${
              theme === 'light'
                ? 'border-violet-500 bg-violet-600/15 text-violet-700'
                : 'border-slate-200 dark:border-white/10'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light Mode</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <h2 className="text-base font-bold">AI Model & Memory Preferences</h2>

        <label className="block">
          <span className="text-xs font-medium text-slate-500">Default Free-First Chat Model</span>
          <select
            disabled={!user || !user.emailVerified}
            value={privateProfile?.defaultModel || 'gemini-4-hydrogen'}
            onChange={(e) => void handleModelChange(e.target.value as SupportedTextModel)}
            className="mt-1 w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm disabled:opacity-60"
          >
            <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Balanced Reasoning)</option>
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Fastest)</option>
          </select>
        </label>

        {user && user.emailVerified && (
          <div className="flex items-center justify-between pt-1">
            <div>
              <div className="text-sm font-semibold">Chat Memory</div>
              <div className="text-xs text-slate-500">Allow AAYUSH AI to use your saved preferences</div>
            </div>
            <button
              type="button"
              onClick={() => navigate('memory')}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
            >
              Manage Memory
            </button>
          </div>
        )}

        {savedMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</p>}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-500" />
            <h2 className="text-base font-bold">Custom AI Personalities</h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">{customPersonalities.length} saved</span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          Create your own custom speaking styles alongside AAYUSH AI&apos;s 11 built-in personality modes (Bold, Friendly, Teacher, Coding Expert, Debate, Storyteller, etc.).
        </p>

        {!user || !user.emailVerified ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
            <span>Sign in with a verified account to save custom personalities in Firestore.</span>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-violet-600 text-white font-semibold shrink-0"
            >
              Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleCreatePersonality(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                maxLength={60}
                value={persName}
                onChange={(e) => setPersName(e.target.value)}
                placeholder="Personality name (e.g. Desi Startup Coach)"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
              <input
                type="text"
                maxLength={80}
                value={persTone}
                onChange={(e) => setPersTone(e.target.value)}
                placeholder="Tone tags (e.g. Sharp, Hinglish, No-fluff)"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </div>
            <textarea
              rows={2}
              maxLength={1200}
              value={persInstructions}
              onChange={(e) => setPersInstructions(e.target.value)}
              placeholder="How should AAYUSH AI speak and structure responses in this mode?"
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
            {persError && <p className="text-xs text-rose-500">{persError}</p>}
            <button
              type="submit"
              disabled={persBusy}
              className="min-h-[40px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{persBusy ? 'Saving…' : 'Add Custom Personality'}</span>
            </button>
          </form>
        )}

        {customPersonalities.length > 0 && (
          <div className="space-y-2 pt-2">
            {customPersonalities.map((p) => (
              <div
                key={p.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold">
                    {p.name} <span className="text-xs font-normal text-violet-500">· {p.tone}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">{p.instructions}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeletePersonality(p.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 shrink-0"
                  aria-label={`Delete ${p.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-violet-500" />
          <h2 className="text-base font-bold">Free-First Spark Quotas & Paid Gates</h2>
        </div>

        {quotaDataAvailable ? (
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="text-xs text-slate-500">Used Today</div>
              <div className="mt-1 text-lg font-bold tabular-nums">{quotaUsedToday}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="text-xs text-slate-500">Remaining</div>
              <div className="mt-1 text-lg font-bold text-violet-600 dark:text-violet-400 tabular-nums">{quotaRemaining}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
              <div className="text-xs text-slate-500">Daily Limit</div>
              <div className="mt-1 text-lg font-bold tabular-nums">{quotaLimit}</div>
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
            Workspace usage metrics will appear once verified account or server session quota data is available.
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
            <div className="text-slate-500">Chat Cap</div>
            <div className="font-mono font-bold tabular-nums">{platformConfig.freeDailyChatLimit}/day</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
            <div className="text-slate-500">Voice Cap</div>
            <div className="font-mono font-bold tabular-nums">{platformConfig.freeDailyVoiceLimit}/day</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
            <div className="text-slate-500">TTS Cap</div>
            <div className="font-mono font-bold tabular-nums">{platformConfig.freeDailyTtsLimit}/day</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
            <div className="text-slate-500">Research Cap</div>
            <div className="font-mono font-bold tabular-nums">{platformConfig.freeDailyResearchLimit}/day</div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Paid-tier media generation (Image Gen, Video Gen, Lyria Music) is{' '}
            <strong>
              {paidGates.imageGeneration || paidGates.videoGeneration || paidGates.musicGeneration
                ? 'partially approved by owner'
                : 'strictly disabled'}
            </strong>{' '}
            until both server env billing flag and verified owner approval are enabled.
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-violet-500" />
          <h2 className="text-base font-bold">Android, Camera, Microphone & App Install</h2>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void testPermissions()}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold"
          >
            Test Camera & Mic Permissions
          </button>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-[42px] px-4 rounded-xl bg-violet-600 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>Install PWA App</span>
            </button>
          )}
        </div>

        {permNotice && <p className="text-xs text-slate-600 dark:text-slate-300">{permNotice}</p>}
      </div>

      {import.meta.env.DEV && (
        <div className="rounded-2xl border border-violet-500/30 bg-violet-500/5 p-6 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold">Full Source Package (Dev Export)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Downloads <span className="font-mono">AAYUSH-AI-FULL-SOURCE.zip</span> (Frontend, Backend, Firebase Config &amp; Rules; excludes <span className="font-mono">node_modules</span> and secrets).
              </p>
            </div>
            <button
              type="button"
              disabled={downloadingZip}
              onClick={() => void handleDownloadFullZip()}
              className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingZip ? 'Downloading ZIP...' : 'Download Full Source ZIP'}</span>
            </button>
          </div>
          {zipNotice && <p className="text-xs text-emerald-600 dark:text-emerald-300">{zipNotice}</p>}
        </div>
      )}
    </div>
  );
};
