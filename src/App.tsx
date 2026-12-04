import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutShell } from './components/LayoutShell';
import { AuthModal } from './components/AuthModal';
import { HomePage } from './pages/HomePage';
import { BrandLogo } from './components/BrandLogo';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ChatPage = lazy(() => import('./pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const LiveVoicePage = lazy(() => import('./pages/LiveVoicePage').then((m) => ({ default: m.LiveVoicePage })));
const VideoCallPage = lazy(() => import('./pages/VideoCallPage').then((m) => ({ default: m.VideoCallPage })));
const ImageStudioPage = lazy(() => import('./pages/ImageStudioPage').then((m) => ({ default: m.ImageStudioPage })));
const VideoStudioPage = lazy(() => import('./pages/VideoStudioPage').then((m) => ({ default: m.VideoStudioPage })));
const AudioStudioPage = lazy(() => import('./pages/AudioStudioPage').then((m) => ({ default: m.AudioStudioPage })));
const ResearchPage = lazy(() => import('./pages/ResearchPage').then((m) => ({ default: m.ResearchPage })));
const CodingStudioPage = lazy(() => import('./pages/CodingStudioPage').then((m) => ({ default: m.CodingStudioPage })));
const DocumentStudioPage = lazy(() => import('./pages/DocumentStudioPage').then((m) => ({ default: m.DocumentStudioPage })));
const LearningPage = lazy(() => import('./pages/LearningPage').then((m) => ({ default: m.LearningPage })));
const DataAnalystPage = lazy(() => import('./pages/DataAnalystPage').then((m) => ({ default: m.DataAnalystPage })));
const AssistantsPage = lazy(() => import('./pages/AssistantsPage').then((m) => ({ default: m.AssistantsPage })));
const WorkflowsPage = lazy(() => import('./pages/WorkflowsPage').then((m) => ({ default: m.WorkflowsPage })));
const PluginStorePage = lazy(() => import('./pages/PluginStorePage').then((m) => ({ default: m.PluginStorePage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const BusinessToolsPage = lazy(() => import('./pages/BusinessCreatorPages').then((m) => ({ default: m.BusinessToolsPage })));
const CreatorToolsPage = lazy(() => import('./pages/BusinessCreatorPages').then((m) => ({ default: m.CreatorToolsPage })));
const MemoryPage = lazy(() => import('./pages/MemoryPage').then((m) => ({ default: m.MemoryPage })));
const FilesPage = lazy(() => import('./pages/FilesHistoryPages').then((m) => ({ default: m.FilesPage })));
const HistoryPage = lazy(() => import('./pages/FilesHistoryPages').then((m) => ({ default: m.HistoryPage })));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.SettingsPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const AboutPage = lazy(() => import('./pages/PublicInfoPages').then((m) => ({ default: m.AboutPage })));
const CreatorProfilePage = lazy(() => import('./pages/PublicInfoPages').then((m) => ({ default: m.CreatorProfilePage })));
const ContactPage = lazy(() => import('./pages/PublicInfoPages').then((m) => ({ default: m.ContactPage })));
const PrivacyPage = lazy(() => import('./pages/PublicInfoPages').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./pages/PublicInfoPages').then((m) => ({ default: m.TermsPage })));

const RouteSuspenseFallback: React.FC = () => (
  <div className="min-h-[45vh] flex flex-col items-center justify-center gap-3 px-4 text-center">
    <div className="w-8 h-8 rounded-full border-2 border-violet-500/30 border-t-violet-500 animate-spin" />
    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Loading workspace module…</p>
  </div>
);

const ActiveRouteView: React.FC = () => {
  const { activeRoute, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <div className="relative flex items-center justify-center">
          <div className="w-20 h-20 rounded-2xl border border-violet-500/30 bg-white dark:bg-[#0E0C16] flex items-center justify-center shadow-lg shadow-violet-950/20">
            <BrandLogo size="md" showText={false} />
          </div>
          <div className="absolute -inset-1 rounded-[20px] border-2 border-transparent border-t-violet-500/70 animate-spin" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Initializing AAYUSH AI Workspace…</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Syncing preferences, Free-First quota & encrypted session</p>
        </div>
      </div>
    );
  }

  const renderPage = () => {
    switch (activeRoute) {
      case 'home':
        return <HomePage />;
      case 'dashboard':
        return <DashboardPage />;
      case 'chat':
        return <ChatPage />;
      case 'voice':
        return <LiveVoicePage />;
      case 'video-call':
        return <VideoCallPage />;
      case 'image-studio':
        return <ImageStudioPage />;
      case 'video-studio':
        return <VideoStudioPage />;
      case 'audio-studio':
        return <AudioStudioPage />;
      case 'research':
        return <ResearchPage />;
      case 'coding-studio':
        return <CodingStudioPage />;
      case 'document-studio':
        return <DocumentStudioPage />;
      case 'learning':
        return <LearningPage />;
      case 'data-analyst':
        return <DataAnalystPage />;
      case 'assistants':
        return <AssistantsPage />;
      case 'workflows':
        return <WorkflowsPage />;
      case 'plugins':
        return <PluginStorePage />;
      case 'community':
        return <CommunityPage />;
      case 'business-tools':
        return <BusinessToolsPage />;
      case 'creator-tools':
        return <CreatorToolsPage />;
      case 'memory':
        return <MemoryPage />;
      case 'files':
        return <FilesPage />;
      case 'history':
        return <HistoryPage />;
      case 'projects':
        return <ProjectsPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'profile':
        return <ProfilePage />;
      case 'settings':
        return <SettingsPage />;
      case 'admin':
        return <AdminPage />;
      case 'about':
        return <AboutPage />;
      case 'creator':
        return <CreatorProfilePage />;
      case 'contact':
        return <ContactPage />;
      case 'privacy':
        return <PrivacyPage />;
      case 'terms':
        return <TermsPage />;
      default:
        return <HomePage />;
    }
  };

  return <Suspense fallback={<RouteSuspenseFallback />}>{renderPage()}</Suspense>;
};

export function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <LayoutShell>
          <ActiveRouteView />
        </LayoutShell>
        <AuthModal />
      </AppProvider>
    </ErrorBoundary>
  );
}

export default App;
