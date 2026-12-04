import React from 'react';
import {
  ArrowRight,
  MessageSquare,
  Mic,
  Video,
  Globe,
  Code2,
  FileText,
  GraduationCap,
  ShieldCheck,
  Image as ImageIcon,
  Film,
  Music,
  BarChart3,
  Workflow,
  Briefcase,
  Sparkles,
  Users,
  Plug,
  Instagram,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { PageRoute } from '../types/aayush';

export const HomePage: React.FC = () => {
  const { navigate, quotaRemaining, quotaLimit, quotaDataAvailable, user, setAuthModalOpen } = useApp();

  const modules: Array<{
    route: PageRoute;
    title: string;
    desc: string;
    status: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      route: 'chat',
      title: 'AI Chat',
      desc: 'Streaming Gemini conversations in English, Hindi, Hinglish & Bhojpuri with 12+ personalities.',
      status: 'Free-First Active',
      icon: MessageSquare,
    },
    {
      route: 'voice',
      title: 'AI Live Voice',
      desc: 'Low-latency bidirectional voice conversations with five neural voices and .MD transcripts.',
      status: 'Gemini Live Active',
      icon: Mic,
    },
    {
      route: 'video-call',
      title: 'AI Video Call',
      desc: 'Real-time camera and voice session where AAYUSH AI sees frames and saves call history.',
      status: 'Camera + Voice Active',
      icon: Video,
    },
    {
      route: 'research',
      title: 'Web Research',
      desc: 'Google Search grounding, fact checking, side-by-side compare, and URL context extraction.',
      status: 'Search Grounded',
      icon: Globe,
    },
    {
      route: 'coding-studio',
      title: 'Coding & 3D Studio',
      desc: 'Build HTML/JS apps, 2D games, app blueprints, Python scripts, and inspect interactive 3D models.',
      status: 'WebGL + Preview Active',
      icon: Code2,
    },
    {
      route: 'document-studio',
      title: 'Document Studio',
      desc: 'Analyze PDF, DOCX, XLSX, TXT, OCR scans, or draft resumes, invoices, and e-books.',
      status: 'Multimodal Active',
      icon: FileText,
    },
    {
      route: 'data-analyst',
      title: 'Data Analyst',
      desc: 'Upload CSV or Excel sheets for numeric stats, SVG bar/line/pie charts, and Gemini insights.',
      status: 'CSV / XLSX Active',
      icon: BarChart3,
    },
    {
      route: 'learning',
      title: 'AI Learning',
      desc: 'Tutor, Math Solver, Science Lab, Study Planner, interactive quizzes, and flashcards.',
      status: 'Tutor & Quiz Active',
      icon: GraduationCap,
    },
    {
      route: 'audio-studio',
      title: 'Audio Studio',
      desc: 'Dual-speaker 24kHz Neural TTS, podcast scripts, transcription & SFX synth. Paid Lyria music stays gated.',
      status: 'TTS · STT · SFX Active',
      icon: Music,
    },
    {
      route: 'image-studio',
      title: 'Image Studio',
      desc: 'Vision analysis, Canvas editor, Chroma BG removal, logo/poster maker & HF FLUX prompt queue.',
      status: 'Editor · Vision · AI Queue',
      icon: ImageIcon,
    },
    {
      route: 'video-studio',
      title: 'Video Studio',
      desc: 'Flow multi-scene timeline, subtitles (EN/HI/BHO), character sheets, camera FX & real WebM/MP4 export.',
      status: 'Flow Timeline Active',
      icon: Film,
    },
    {
      route: 'business-tools',
      title: 'Business & Life Tools',
      desc: 'Business planner, SEO marketing, budget estimator, customer replies, and travel/recipe tools.',
      status: 'Free-First Active',
      icon: Briefcase,
    },
    {
      route: 'creator-tools',
      title: 'Creator Studio',
      desc: 'Interactive SVG Mind Maps, Mermaid flowcharts, Slide Decks, stories, and character sheets.',
      status: 'Mind Map & Slides',
      icon: Sparkles,
    },
    {
      route: 'workflows',
      title: 'Agents & Workflows',
      desc: 'Automated multi-step workflows, browser reminders, notifications, and .ICS calendar export.',
      status: 'Automation Active',
      icon: Workflow,
    },
    {
      route: 'community',
      title: 'AI Community Hub',
      desc: 'Browse, share, like, and launch verified community prompts, AI agents, and templates.',
      status: 'Public Hub',
      icon: Users,
    },
    {
      route: 'plugins',
      title: 'Plugin & Integrations',
      desc: 'Inspect live Gemini API connections, toggle workspace extensions, and view honest paid gates.',
      status: 'Live Registry',
      icon: Plug,
    },
  ];

  return (
    <div className="space-y-10">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-8">
          <div>
            <p className="text-xs font-medium text-violet-600 dark:text-violet-400 tracking-wide">
              AAYUSH AI Super Platform · Free-First Architecture
            </p>
            <h2 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              One unified AI workspace for chat, voice, video, research, and code.
            </h2>
            <p className="mt-4 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Built natively for desktop and Android browsers on a Free-First Spark architecture. Converse in English, Hindi, or Bhojpuri, run grounded web research, inspect documents, and build web apps without automatic billing.
            </p>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('chat')}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Open AI Chat</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('voice')}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-sm font-semibold text-slate-900 dark:text-white transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4 text-violet-500" />
              <span>Start Live Voice</span>
            </button>
            {!user && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap"
              >
                <span>Sign In to Sync History</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-[#0B0914] min-h-[260px]">
          <img
            src="/src/assets/images/aayush_hero_banner_1795711119982.jpg"
            alt="AAYUSH AI architectural obsidian and violet interface study"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent flex flex-col justify-end p-6">
            <div className="text-xs text-violet-300 font-medium">
              Free-First · Server-Side Gemini API · Firebase Sync
            </div>
            <div className="mt-1 text-lg font-bold text-white">
              Multimodal Intelligence · Zero Fake Outputs
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Platform Metric Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Workspace Free Quota</div>
          <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {quotaDataAvailable ? `${quotaRemaining} / ${quotaLimit}` : 'Live Check'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {quotaDataAvailable ? 'Workspace requests remaining today' : 'Verified per live API response'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Supported Languages</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">EN · HI · BHO</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">English, Hindi & Bhojpuri</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Live Modalities</div>
          <div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Voice + Video</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">16kHz/24kHz PCM & Camera</div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-4 sm:p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Billing Guard</div>
          <div className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">Spark Plan</div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Paid APIs strictly gated</div>
        </div>
      </section>

      {/* Modules Grid */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-5">
          <div>
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">Platform Studios</h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Launch any module directly. Paid-only generators stay transparently disabled unless enabled by the owner.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="text-sm font-semibold text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap"
          >
            Open Dashboard →
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.route}
                type="button"
                onClick={() => navigate(mod.route)}
                className="text-left rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] hover:border-violet-500/40 p-5 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{mod.status}</span>
                </div>
                <h4 className="mt-4 text-base font-bold text-slate-900 dark:text-white group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors">
                  {mod.title}
                </h4>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {mod.desc}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Creator Spotlight */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="w-20 h-20 rounded-2xl overflow-hidden border border-violet-500/30 bg-[#120D22] shrink-0">
            <img
              src="/assets/aayush-singh-portrait.jpg"
              alt="Aayush Singh — Founder of AAYUSH AI"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-violet-600 dark:text-violet-400">Founder</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500 dark:text-slate-400">Creator Profile</span>
            </div>
            <h4 className="text-lg font-bold text-slate-900 dark:text-white">Aayush Singh</h4>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              AAYUSH AI is created by Aayush Singh. Built for accessible multilingual AI productivity across web and Android.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('creator')}
            className="min-h-[44px] px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <span>Creator Profile</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <a
            href="https://www.instagram.com/aayush_singh_rajput70799/"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-white/15 hover:bg-slate-50 dark:hover:bg-white/5 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Instagram className="w-4 h-4 text-fuchsia-500" />
            <span>Instagram</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </a>
        </div>
      </section>

      {/* Trust & Security Strip */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0E0C16] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-violet-600/10 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-slate-900 dark:text-white">
              Server-Side AI Security & User-Controlled Memory
            </h4>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              API credentials stay strictly on the server. Your chat history, files, and memory items are private and deletable anytime.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
          <button type="button" onClick={() => navigate('creator')} className="hover:underline">Creator</button>
          <button type="button" onClick={() => navigate('about')} className="hover:underline">About</button>
          <button type="button" onClick={() => navigate('privacy')} className="hover:underline">Privacy</button>
          <button type="button" onClick={() => navigate('terms')} className="hover:underline">Terms</button>
          <button type="button" onClick={() => navigate('contact')} className="hover:underline">Contact</button>
        </div>
      </section>
    </div>
  );
};
