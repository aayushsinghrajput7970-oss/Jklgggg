import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  Mic,
  Video,
  Image as ImageIcon,
  Film,
  Music,
  Globe,
  Code2,
  FileText,
  GraduationCap,
  BarChart3,
  Bot,
  Workflow,
  Puzzle,
  Users,
  Briefcase,
  Sparkles,
  Brain,
  FolderOpen,
  FolderGit2,
  History,
  Bell,
  User as UserIcon,
  Settings,
  ShieldCheck,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  Home,
  Download,
  AlertTriangle,
  WifiOff,
  LogIn,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { PageRoute } from '../types/aayush';
import { BrandLogo } from './BrandLogo';

interface NavItem {
  id: PageRoute;
  label: string;
  keywords?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'core' | 'studios' | 'suite' | 'automation' | 'workspace' | 'account';
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home, group: 'core' },
  { id: 'dashboard', label: 'AI Dashboard', icon: LayoutDashboard, group: 'core' },
  { id: 'chat', label: 'AI Chat', keywords: 'stream hindi bhojpuri personality', icon: MessageSquare, group: 'core' },
  { id: 'voice', label: 'AI Voice', keywords: 'live mic talk', icon: Mic, group: 'core' },
  { id: 'video-call', label: 'AI Video Call', keywords: 'camera call vision', icon: Video, group: 'core' },
  { id: 'image-studio', label: 'Image Studio', keywords: 'edit crop bg remove logo poster', icon: ImageIcon, group: 'studios' },
  { id: 'video-studio', label: 'Video Studio', keywords: 'subtitles srt webm storyboard', icon: Film, group: 'studios' },
  { id: 'audio-studio', label: 'Audio & Music', keywords: 'tts stt podcast sfx synth', icon: Music, group: 'studios' },
  { id: 'research', label: 'Research Studio', keywords: 'web fact check compare', icon: Globe, group: 'studios' },
  { id: 'coding-studio', label: 'Coding Studio', keywords: 'app game 3d threejs builder', icon: Code2, group: 'studios' },
  { id: 'document-studio', label: 'Document Studio', keywords: 'pdf docx xlsx resume invoice ebook ocr', icon: FileText, group: 'studios' },
  { id: 'learning', label: 'Learning Studio', keywords: 'math science study practice test', icon: GraduationCap, group: 'studios' },
  { id: 'data-analyst', label: 'Data Analyst', keywords: 'csv excel charts kpi insights', icon: BarChart3, group: 'suite' },
  { id: 'business-tools', label: 'Business Tools', keywords: 'marketing seo budget email support', icon: Briefcase, group: 'suite' },
  { id: 'creator-tools', label: 'Creator Tools', keywords: 'slides deck mindmap flowchart story', icon: Sparkles, group: 'suite' },
  { id: 'assistants', label: 'AI Agents', keywords: 'custom assistants bots', icon: Bot, group: 'automation' },
  { id: 'workflows', label: 'Workflow Builder', keywords: 'tasks reminders automation ics', icon: Workflow, group: 'automation' },
  { id: 'plugins', label: 'Plugin Store', keywords: 'extensions integrations apis', icon: Puzzle, group: 'automation' },
  { id: 'community', label: 'Community', keywords: 'prompts gallery templates', icon: Users, group: 'automation' },
  { id: 'memory', label: 'Chat Memory', icon: Brain, group: 'workspace' },
  { id: 'projects', label: 'My Projects', keywords: 'saved apps 3d games', icon: FolderGit2, group: 'workspace' },
  { id: 'files', label: 'My Files', icon: FolderOpen, group: 'workspace' },
  { id: 'history', label: 'My History', icon: History, group: 'workspace' },
  { id: 'notifications', label: 'Notifications', keywords: 'alerts reminders', icon: Bell, group: 'account' },
  { id: 'profile', label: 'Profile', icon: UserIcon, group: 'account' },
  { id: 'creator', label: 'Creator Profile', keywords: 'aayush singh founder instagram creator about', icon: Sparkles, group: 'account' },
  { id: 'settings', label: 'Settings', keywords: 'theme personality model quota', icon: Settings, group: 'account' },
  { id: 'admin', label: 'Admin Console', icon: ShieldCheck, group: 'account', adminOnly: true },
];

export const LayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    publicProfile,
    isAdmin,
    theme,
    toggleTheme,
    activeRoute,
    navigate,
    searchQuery,
    setSearchQuery,
    setAuthModalOpen,
    quotaRemaining,
    quotaLimit,
    quotaDataAvailable,
    unreadNotificationsCount,
    resendVerificationEmail,
    refreshAuthUser,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('aayush_sidebar_collapsed') === '1';
  });
  const [searchFocused, setSearchFocused] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('aayush_sidebar_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const visibleNav = useMemo(
    () =>
      NAV_ITEMS.filter((item) => {
        if (item.adminOnly && !isAdmin) return false;
        const q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
          item.label.toLowerCase().includes(q) ||
          (item.keywords && item.keywords.toLowerCase().includes(q)) ||
          item.id.toLowerCase().includes(q)
        );
      }),
    [isAdmin, searchQuery]
  );

  const activeTitle = useMemo(() => {
    const found = NAV_ITEMS.find((i) => i.id === activeRoute);
    if (found) return found.label;
    const extra: Partial<Record<PageRoute, string>> = {
      about: 'About AAYUSH AI',
      creator: 'Creator Profile · Aayush Singh',
      contact: 'Contact & Support',
      privacy: 'Privacy Policy',
      terms: 'Terms & Conditions',
    };
    return extra[activeRoute] || 'AAYUSH AI';
  }, [activeRoute]);

  const handleNavClick = (id: PageRoute) => {
    navigate(id);
    setMobileMenuOpen(false);
    setSearchFocused(false);
  };

  const renderNavGroup = (group: NavItem['group'], heading: string, collapsed = false) => {
    const items = visibleNav.filter((i) => i.group === group);
    if (items.length === 0) return null;
    return (
      <div className="mb-4">
        {!collapsed && (
          <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
            {heading}
          </div>
        )}
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            const showNotifCount = item.id === 'notifications' && unreadNotificationsCount > 0;
            return (
              <button
                key={item.id}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => handleNavClick(item.id)}
                className={`w-full min-h-[38px] flex items-center ${
                  collapsed ? 'justify-center px-2' : 'justify-between px-3'
                } py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && showNotifCount && (
                  <span
                    className={`ml-2 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-violet-600 text-white'
                    }`}
                  >
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7FC] dark:bg-[#06050A] text-slate-900 dark:text-slate-100">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0A0812] sticky top-0 h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[74px]' : 'lg:w-[260px]'
        }`}
      >
        <div
          className={`h-16 flex items-center border-b border-slate-200 dark:border-white/10 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="focus:outline-none"
            title="AAYUSH AI Home"
          >
            <BrandLogo size="md" showText={!sidebarCollapsed} />
          </button>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {sidebarCollapsed && (
          <div className="px-2 pt-2 flex justify-center">
            <button
              type="button"
              onClick={toggleSidebarCollapse}
              className="w-10 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-2.5 py-4">
          {renderNavGroup('core', 'Platform', sidebarCollapsed)}
          {renderNavGroup('studios', 'AI Studios', sidebarCollapsed)}
          {renderNavGroup('suite', 'Business & Creator', sidebarCollapsed)}
          {renderNavGroup('automation', 'Agents & Automation', sidebarCollapsed)}
          {renderNavGroup('workspace', 'Library & History', sidebarCollapsed)}
          {renderNavGroup('account', 'Account', sidebarCollapsed)}
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-white/10 space-y-2">
          {!sidebarCollapsed ? (
            <>
              {quotaDataAvailable ? (
                <div className="px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Workspace Quota</span>
                    <span className="font-mono tabular-nums font-semibold text-violet-600 dark:text-violet-400">
                      {quotaRemaining}/{quotaLimit}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-violet-600 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((quotaRemaining / Math.max(1, quotaLimit)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 text-[11px] text-slate-500 dark:text-slate-400">
                  Workspace Quota: Live data pending
                </div>
              )}

              <div className="flex items-center justify-between px-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <button type="button" onClick={() => handleNavClick('creator')} className="hover:underline">
                  Creator
                </button>
                <button type="button" onClick={() => handleNavClick('about')} className="hover:underline">
                  About
                </button>
                <button type="button" onClick={() => handleNavClick('contact')} className="hover:underline">
                  Contact
                </button>
                <button type="button" onClick={() => handleNavClick('privacy')} className="hover:underline">
                  Privacy
                </button>
                <button type="button" onClick={() => handleNavClick('terms')} className="hover:underline">
                  Terms
                </button>
              </div>
            </>
          ) : (
            <div
              className="text-center font-mono tabular-nums text-[10px] font-semibold text-violet-600 dark:text-violet-400"
              title={quotaDataAvailable ? `Workspace Quota: ${quotaRemaining}/${quotaLimit}` : 'Workspace Quota unavailable'}
            >
              {quotaDataAvailable ? `${quotaRemaining}/${quotaLimit}` : '--'}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#0A0812] border-r border-slate-200 dark:border-white/10 flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/10">
              <BrandLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              {renderNavGroup('core', 'Platform')}
              {renderNavGroup('studios', 'AI Studios')}
              {renderNavGroup('suite', 'Business & Creator')}
              {renderNavGroup('automation', 'Agents & Automation')}
              {renderNavGroup('workspace', 'Library & History')}
              {renderNavGroup('account', 'Account')}
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-3 px-3 text-xs text-slate-500">
                <button type="button" onClick={() => handleNavClick('creator')}>
                  Creator
                </button>
                <button type="button" onClick={() => handleNavClick('about')}>
                  About
                </button>
                <button type="button" onClick={() => handleNavClick('contact')}>
                  Contact
                </button>
                <button type="button" onClick={() => handleNavClick('privacy')}>
                  Privacy
                </button>
                <button type="button" onClick={() => handleNavClick('terms')}>
                  Terms
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#06050A]/90 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden">
              <BrandLogo size="sm" showText={false} />
            </div>
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              {activeTitle}
            </h1>
          </div>

          <div className="hidden md:flex items-center flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim() && visibleNav.length > 0) {
                  handleNavClick(visibleNav[0].id);
                }
              }}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tools, studios & pages…"
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-white/5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
            {searchFocused && searchQuery.trim() && visibleNav.length > 0 && (
              <div className="absolute top-11 inset-x-0 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#100D1B] shadow-xl py-1.5 z-50 max-h-64 overflow-y-auto">
                {visibleNav.slice(0, 8).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleNavClick(item.id);
                      }}
                      className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-xs font-medium hover:bg-violet-600/10 text-slate-700 dark:text-slate-200"
                    >
                      <Icon className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-violet-500/30 bg-violet-600/10 text-violet-700 dark:text-violet-300 text-xs font-semibold hover:bg-violet-600/20 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install App</span>
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-medium whitespace-nowrap"
              >
                Install iOS
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNavClick('notifications')}
              className="relative w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              aria-label="Notifications"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-violet-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => handleNavClick('profile')}
                className="inline-flex items-center gap-2 h-9 px-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap"
              >
                {publicProfile?.photoUrl || user.photoURL ? (
                  <img
                    src={publicProfile?.photoUrl || user.photoURL || ''}
                    alt={publicProfile?.displayName || 'User avatar'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-violet-600 text-white text-xs font-bold flex items-center justify-center">
                    {(publicProfile?.displayName || user.displayName || user.email || 'U')[0].toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline text-xs font-semibold max-w-[110px] truncate">
                  {publicProfile?.displayName || user.displayName || 'Account'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        {/* Email verification prompt for Email/Password sign-ups */}
        {user && !user.emailVerified && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Verify your email ({user.email}) to unlock cloud history, custom assistants, and Firestore persistence.
                {verifyNotice ? ` ${verifyNotice}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await resendVerificationEmail();
                  setVerifyNotice('Verification email resent.');
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 font-semibold"
              >
                Resend Email
              </button>
              <button
                type="button"
                onClick={() => void refreshAuthUser()}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold"
              >
                I Verified
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-5 sm:py-6">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Touch-friendly >= 44px, <= 15% viewport height) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0A0812]/95 backdrop-blur-md grid grid-cols-5 items-center px-1"
      >
        {[
          { id: 'home' as PageRoute, label: 'Home', icon: Home },
          { id: 'chat' as PageRoute, label: 'Chat', icon: MessageSquare },
          { id: 'voice' as PageRoute, label: 'Voice', icon: Mic },
          { id: 'video-call' as PageRoute, label: 'Call', icon: Video },
          { id: 'dashboard' as PageRoute, label: 'Hub', icon: LayoutDashboard },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors ${
                active
                  ? 'text-violet-600 dark:text-violet-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Offline Indicator */}
      {!isOnline && (
        <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="w-4 h-4" />
          <span>Offline — Cached view active</span>
        </div>
      )}

      {/* iOS Install Guide */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0E0C16] border border-slate-200 dark:border-white/10 p-6">
            <h3 className="text-lg font-bold">Install AAYUSH AI on iOS</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              1. Tap the <strong>Share</strong> icon in Safari.<br />
              2. Select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full min-h-[44px] rounded-xl bg-violet-600 text-white text-sm font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
