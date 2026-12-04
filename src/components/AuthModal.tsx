import React, { useState } from 'react';
import { X, Mail, Lock, User as UserIcon, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from './BrandLogo';

type AuthTab = 'login' | 'register' | 'reset';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    setAuthModalOpen,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
  } = useApp();

  const [tab, setTab] = useState<AuthTab>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    if (msg.includes('auth/unauthorized-domain')) {
      return `Domain "${host}" is not authorized in Firebase Authentication (auth/unauthorized-domain). Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, then retry.`;
    }
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). Enable it in Firebase Console or use Continue with Google.';
    }
    if (msg.includes('auth/popup-blocked')) {
      return 'Sign-in popup was blocked by your browser. Allow popups for this site in Chrome settings, or use Email/Password below.';
    }
    if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
      return 'Sign-in popup was closed before completing.';
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return 'Invalid email or password, or no account found for this email.';
    }
    if (msg.includes('auth/invalid-email')) {
      return 'Please enter a valid email address.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Switch to Sign In or Recover password.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Too many attempts. Please wait a few minutes before trying again.';
    }
    if (msg.includes('auth/network-request-failed')) {
      return 'Network error contacting Firebase Authentication. Check your internet connection and retry.';
    }
    return msg;
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (tab === 'login') {
        await signInWithEmail(email, password);
      } else if (tab === 'register') {
        if (!name.trim()) throw new Error('Please enter your full name.');
        await registerWithEmail(name, email, password);
        setNotice('Verification email sent! Please check your inbox and verify your email.');
      } else {
        await sendPasswordReset(email);
        setNotice('Password reset link sent to your email address.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account Authentication"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-violet-500/20 bg-white dark:bg-[#0E0C16] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <BrandLogo size="sm" />
          <button
            type="button"
            onClick={() => setAuthModalOpen(false)}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          {tab === 'login' ? 'Sign in to AAYUSH AI' : tab === 'register' ? 'Create your account' : 'Reset password'}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Save conversations, custom assistants, user memory, and files across devices.
        </p>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="mt-5 w-full min-h-[44px] flex items-center justify-center gap-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-sm font-semibold text-slate-900 dark:text-white transition-colors disabled:opacity-60"
        >
          <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-xs font-bold flex items-center justify-center">
            G
          </span>
          <span>Continue with Google</span>
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          <span>or with email</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 mb-4">
          {(['login', 'register', 'reset'] as AuthTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setError(null);
                setNotice(null);
              }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === t
                  ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t === 'login' ? 'Sign In' : t === 'register' ? 'Register' : 'Recover'}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {tab === 'register' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Full Name</span>
              <div className="mt-1 relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aayush Singh"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141122] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Email Address</span>
            <div className="mt-1 relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141122] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>
          </label>

          {tab !== 'reset' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Password</span>
              <div className="mt-1 relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141122] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {busy
              ? 'Please wait…'
              : tab === 'login'
              ? 'Sign In'
              : tab === 'register'
              ? 'Create Account'
              : 'Send Recovery Email'}
          </button>
        </form>
      </div>
    </div>
  );
};
