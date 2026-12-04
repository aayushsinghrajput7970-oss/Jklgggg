import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Send,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  FileText,
  Mail,
  ExternalLink,
  Instagram,
  MessageCircle,
  Sparkles,
  Lock,
  UserCheck,
  Globe,
  Code2,
  Film,
} from 'lucide-react';
import { db } from '../firebase/firebaseClient';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/BrandLogo';
import { parseApiJson } from '../utils/chatDiagnostics';
import { apiUrl } from '../utils/apiConfig';

const INSTAGRAM_URL = 'https://www.instagram.com/aayush_singh_rajput70799/';
const CREATOR_PHOTO_PRIMARY = '/assets/aayush-singh-portrait.jpg';
const CREATOR_PHOTO_FALLBACK = '/assets/aistudio/Screenshot_2026-09-20-23-09-30-72_22b638c2.jpg';

export const CreatorProfilePage: React.FC = () => {
  const { navigate } = useApp();
  const [imgSrc, setImgSrc] = useState(CREATOR_PHOTO_PRIMARY);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="max-w-4xl space-y-6">
      {/* Founder Hero Card */}
      <section className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] overflow-hidden shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Creator Portrait */}
          <div className="md:col-span-5 relative bg-gradient-to-br from-[#191130] via-[#0E0B1A] to-[#08121E] min-h-[280px] sm:min-h-[320px] flex items-center justify-center overflow-hidden">
            {!imgFailed ? (
              <img
                src={imgSrc}
                alt="Aayush Singh — Founder of AAYUSH AI"
                onError={() => {
                  if (imgSrc !== CREATOR_PHOTO_FALLBACK) {
                    setImgSrc(CREATOR_PHOTO_FALLBACK);
                  } else {
                    setImgFailed(true);
                  }
                }}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-24 h-24 rounded-2xl bg-violet-600/25 border border-violet-400/40 flex items-center justify-center text-3xl font-bold text-white">
                AS
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
          </div>

          {/* Creator Details */}
          <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-violet-600/15 border border-violet-500/30 text-violet-700 dark:text-violet-300 text-xs font-semibold">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Founder</span>
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Creator &amp; Platform Architect
                </span>
              </div>

              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Aayush Singh
                </h2>
                <p className="mt-1.5 text-sm font-semibold text-violet-600 dark:text-violet-400">
                  AAYUSH AI is created by Aayush Singh.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  About the Creator
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  AAYUSH AI is created by Aayush Singh with a straightforward vision: bring fast, practical, multilingual AI tools for chat, voice, video, coding, image editing, documents, and learning together inside one accessible web and Android experience.
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Built on a Free-First architecture supporting English, Hindi, and Bhojpuri, AAYUSH AI emphasizes server-side API protection, transparent capability limits, and real tools users can rely on every day.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 hover:opacity-95 text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity shadow-sm"
              >
                <Instagram className="w-4 h-4" />
                <span>Instagram Profile</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>

              <button
                type="button"
                onClick={() => navigate('contact')}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 text-violet-500" />
                <span>Contact AAYUSH AI</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Authentic Platform Highlights */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-2">
          <div className="w-9 h-9 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
            <Globe className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">Multilingual Accessibility</h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Designed natively for English, Hindi, and Bhojpuri speakers across mobile and desktop screens.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-2">
          <div className="w-9 h-9 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
            <Code2 className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">Unified Creator Studios</h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Combines AI Chat, Live Voice, Video Call, Coding &amp; 3D Studio, Document Intelligence, and Image tools.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 space-y-2">
          <div className="w-9 h-9 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
            <Film className="w-4 h-4" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">Free-First Engineering</h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Local video rendering, smart provider fallbacks, and strict server-side paid gates protect every user.
          </p>
        </div>
      </section>
    </div>
  );
};

export const AboutPage: React.FC = () => {
  const { navigate } = useApp();

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-8 space-y-4">
        <BrandLogo size="lg" />
        <h2 className="text-2xl font-bold pt-2">About AAYUSH AI</h2>
        <p className="text-sm font-semibold text-violet-600 dark:text-violet-400">
          AAYUSH AI is created by Aayush Singh.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          AAYUSH AI is an original, Free-First AI Super Platform uniting real-time conversational intelligence, low-latency voice and video calls, Flow-style video editing, web-grounded research, code generation with live preview, data analytics, workflows, document intelligence, and multilingual tutoring across English, Hindi, and Bhojpuri.
        </p>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Engineered with strict server-side API key protection, Firebase Spark Free-First quotas, transparent paid-feature gates, and zero simulated AI outputs.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('creator')}
            className="min-h-[42px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>Meet the Creator · Aayush Singh</span>
          </button>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            <Instagram className="w-4 h-4 text-fuchsia-500" />
            <span>Instagram Profile</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-8 space-y-3">
        <h3 className="text-base font-bold">High-Capacity Architecture &amp; Android APK Readiness</h3>
        <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300 space-y-2">
          <li>
            <strong>Multi-Provider Smart Gateway:</strong> Routes chat, voice, image, video, and audio workloads through bounded concurrency queues, LRU response caching, and automatic fallback across configured server-side providers.
          </li>
          <li>
            <strong>Container &amp; Autoscaling Ready:</strong> Ships with a production <code>Dockerfile</code> and Cloud Run multi-instance configuration (see <code>DEPLOYMENT.md</code>) for stateless horizontal scaling.
          </li>
          <li>
            <strong>Android APK &amp; PWA Support:</strong> Built with mobile-first responsive navigation, Web App Manifest, Service Worker caching, and Capacitor / Trusted Web Activity packaging steps for Android APK release.
          </li>
        </ul>
      </div>
    </div>
  );
};

export const ContactPage: React.FC = () => {
  const { user, publicProfile, whatsappConfigured } = useApp();
  const [name, setName] = useState(publicProfile?.displayName || user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [topic, setTopic] = useState('General Support');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!name && (publicProfile?.displayName || user?.displayName)) {
      setName(publicProfile?.displayName || user?.displayName || '');
    }
    if (!email && user?.email) {
      setEmail(user.email);
    }
  }, [user, publicProfile, name, email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(null);
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setError('Please enter your name (2 to 80 characters).');
      return;
    }
    if (trimmedEmail.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setError('Please enter a valid email address or leave email blank.');
      return;
    }
    if (trimmedMessage.length < 10 || trimmedMessage.length > 2000) {
      setError('Message must be between 10 and 2000 characters.');
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch(apiUrl('/api/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName, email: trimmedEmail, topic, message: trimmedMessage }),
      });
      const { data } = await parseApiJson<{ id?: string; confirmation?: string; message?: string; error?: string }>(
        resp
      );
      if (!resp.ok || !data) throw new Error(data?.error || 'Submission failed.');

      if (user && user.emailVerified && trimmedMessage.length >= 10) {
        const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await setDoc(doc(db, 'support_tickets', ticketId), {
          userId: user.uid,
          name: trimmedName.slice(0, 80),
          email: trimmedEmail.slice(0, 120),
          topic: topic.trim().slice(0, 60),
          message: trimmedMessage.slice(0, 2000),
          status: 'open',
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      setSuccess(data.confirmation || data.message || `Thank you! Ticket ${data.id || ''} has been logged.`);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Mail className="w-5 h-5 text-violet-500" />
          <h2 className="text-xl font-bold">Contact AAYUSH AI</h2>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Questions about quotas, Android support, or platform feedback? Send a message below. Email is optional.
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-500">Your Name *</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your name"
                className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-500">Email Address (Optional)</span>
              <input
                type="email"
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Optional reply email"
                className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-medium text-slate-500">Topic</span>
            <select
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="mt-1 w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            >
              <option>General Support</option>
              <option>Account &amp; Privacy</option>
              <option>Bug Report</option>
              <option>Android &amp; PWA</option>
              <option>Feature Request</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-500">Message *</span>
            <textarea
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your message (at least 10 characters)…"
              className="mt-1 w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#141122] text-sm"
            />
          </label>

          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] px-5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>{busy ? 'Sending…' : 'Send Message'}</span>
            </button>

            {whatsappConfigured && (
              <a
                href={apiUrl('/api/contact/whatsapp')}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Support</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
            )}
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-5 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-400">
        <Lock className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          For creator and user privacy, personal phone numbers are kept strictly private and are never exposed in public pages or APIs. Use the form above for direct inquiries, or connect via the official Creator Profile Instagram link.
        </p>
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => (
  <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-8 space-y-4">
    <div className="flex items-center gap-2">
      <ShieldCheck className="w-5 h-5 text-violet-500" />
      <h2 className="text-xl font-bold">Privacy Policy</h2>
    </div>
    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
      AAYUSH AI stores user profiles, conversations, memories, custom assistants, and saved document summaries inside isolated Cloud Firestore paths guarded by verified-owner UID rules.
    </p>
    <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300 space-y-2">
      <li>Camera and microphone streams are used strictly during active AI Voice or AI Video Call sessions and are never stored without your action.</li>
      <li>Chat Memory is opt-in, editable, and can be paused or wiped entirely at any time from the Memory page.</li>
      <li>You can delete your entire account and associated Firestore records directly from your Profile page.</li>
      <li>Contact submissions require only a name and message; email is optional, and private personal contact details are never exposed publicly.</li>
    </ul>
  </div>
);

export const TermsPage: React.FC = () => (
  <div className="max-w-3xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-8 space-y-4">
    <div className="flex items-center gap-2">
      <FileText className="w-5 h-5 text-violet-500" />
      <h2 className="text-xl font-bold">Terms &amp; Conditions</h2>
    </div>
    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
      AAYUSH AI operates on a Free-First quota architecture with server-side rate limiting and abuse protection.
    </p>
    <ul className="list-disc pl-5 text-sm text-slate-600 dark:text-slate-300 space-y-2">
      <li>Do not submit illegal, harmful, or abusive automated workloads. Repeated abuse triggers automatic rate-limiting or account suspension.</li>
      <li>AI-generated research, code, and document summaries should be verified by a qualified human before critical legal, medical, or financial decisions.</li>
      <li>Paid-only media generation models remain disabled in Free-First Spark mode to guarantee zero surprise charges.</li>
    </ul>
  </div>
);
