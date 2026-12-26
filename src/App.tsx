import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Columns3,
  FileText,
  FolderKanban,
  GitMerge,
  Loader2,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  AppConfig,
  ConversationSummary,
  DocumentSummary,
  ProjectRecord,
  RoomSummary,
  UserProfile,
  WorkspaceSection,
} from './types';
import { OmniDeskLogo } from './components/OmniDeskLogo';
import { LandingPage } from './components/LandingPage';
import { ChatView } from './components/ChatView';
import { CompareView } from './components/CompareView';
import { CouncilView } from './components/CouncilView';
import { ProjectsView } from './components/ProjectsView';
import { DocumentsView } from './components/DocumentsView';
import { RoomsView } from './components/RoomsView';
import { SettingsView } from './components/SettingsView';
import { buildApiUrl } from './lib/platform';

const NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  icon: typeof MessageSquare;
}> = [
  { id: 'chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'compare', label: 'Model Compare', icon: Columns3 },
  { id: 'council', label: 'AI Council', icon: GitMerge },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'rooms', label: 'Shared Rooms', icon: Users },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [showWorkspace, setShowWorkspace] = useState(false);
  const [section, setSection] = useState<WorkspaceSection>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [activeChatConvId, setActiveChatConvId] = useState<number | null>(null);
  const [prefillPrompt, setPrefillPrompt] = useState<string | null>(null);

  // Sync Tailwind v4 `.dark` class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Fetch public model catalog and provider readiness
  useEffect(() => {
    fetch(buildApiUrl('/api/config'))
      .then((r) => r.json())
      .then((data: AppConfig) => setConfig(data))
      .catch(() => {
        // Handled gracefully when backend comes online
      });
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setShowWorkspace(false);
        setProjects([]);
        setConversations([]);
        setDocuments([]);
        setRooms([]);
      }
    });
    return unsub;
  }, []);

  // Hydrate authenticated PostgreSQL workspace data
  async function hydrateWorkspace() {
    const [meRes, projRes, convRes, docRes, roomRes] = await Promise.all([
      authFetch('/api/me'),
      authFetch('/api/projects'),
      authFetch('/api/conversations'),
      authFetch('/api/documents'),
      authFetch('/api/rooms'),
    ]);

    if (meRes.ok) {
      const meData = await meRes.json();
      setProfile(meData.user);
      if (meData.user?.themePreference === 'light' || meData.user?.themePreference === 'dark') {
        setTheme(meData.user.themePreference);
      }
    }
    if (projRes.ok) {
      const data = await projRes.json();
      setProjects(data.projects || []);
    }
    if (convRes.ok) {
      const data = await convRes.json();
      setConversations(data.conversations || []);
    }
    if (docRes.ok) {
      const data = await docRes.json();
      setDocuments(data.documents || []);
    }
    if (roomRes.ok) {
      const data = await roomRes.json();
      setRooms(data.rooms || []);
    }
  }

  useEffect(() => {
    if (firebaseUser) {
      void hydrateWorkspace();
    }
  }, [firebaseUser]);

  async function refreshProjects() {
    const res = await authFetch('/api/projects');
    if (res.ok) {
      const data = await res.json();
      setProjects(data.projects || []);
    }
  }

  async function refreshConversations() {
    const res = await authFetch('/api/conversations');
    if (res.ok) {
      const data = await res.json();
      setConversations(data.conversations || []);
    }
  }

  async function refreshDocuments() {
    const res = await authFetch('/api/documents');
    if (res.ok) {
      const data = await res.json();
      setDocuments(data.documents || []);
    }
  }

  async function refreshRooms() {
    const res = await authFetch('/api/rooms');
    if (res.ok) {
      const data = await res.json();
      setRooms(data.rooms || []);
    }
  }

  async function handleLaunchWorkspace() {
    setAuthError(null);
    if (firebaseUser) {
      setShowWorkspace(true);
      return;
    }
    setIsSigningIn(true);
    try {
      await signInWithGoogle();
      setShowWorkspace(true);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked. Please try again.',
      );
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleThemeToggle(next: 'dark' | 'light') {
    setTheme(next);
    if (firebaseUser) {
      await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ themePreference: next }),
      }).catch(() => {});
    }
  }

  async function handleSignOut() {
    await logOut();
    setShowWorkspace(false);
    setSection('chat');
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#09090f]">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
      </div>
    );
  }

  if (!showWorkspace || !firebaseUser) {
    return (
      <LandingPage
        onLaunch={() => void handleLaunchWorkspace()}
        isSigningIn={isSigningIn}
        authError={authError}
        isAuthenticated={Boolean(firebaseUser)}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];
  const models = config?.models ?? [];
  const providers = config?.providers ?? { geminiAvailable: true, openRouterAvailable: false };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#09090f] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#0d0e16]">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => setShowWorkspace(false)}
            className="inline-flex items-center gap-2.5 font-display font-bold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <OmniDeskLogo size={24} />
            <span>OmniDesk AI</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600/15 to-blue-600/10 text-indigo-700 dark:text-indigo-200'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-white/10">
          <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
            {profile?.displayName ?? firebaseUser.displayName ?? 'Workspace Member'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {profile?.email ?? firebaseUser.email}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0d0e16] h-full flex flex-col border-r border-slate-200 dark:border-white/10 z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/10">
              <div className="inline-flex items-center gap-2 font-display font-bold text-base">
                <OmniDeskLogo size={22} />
                <span>OmniDesk AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-200'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#0d0e16]/85 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleThemeToggle(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto pb-16 md:pb-0">
          {section === 'chat' && (
            <ChatView
              models={models}
              openRouterAvailable={providers.openRouterAvailable}
              defaultModelId={profile?.defaultModelId ?? 'gemini-helium'}
              projects={projects}
              activeProjectId={activeProjectId}
              onSelectProject={setActiveProjectId}
              conversations={conversations}
              onRefreshConversations={() => void refreshConversations()}
              initialConversationId={activeChatConvId}
              onConversationChange={setActiveChatConvId}
              prefillPrompt={prefillPrompt}
              onPrefillConsumed={() => setPrefillPrompt(null)}
            />
          )}

          {section === 'compare' && (
            <CompareView
              models={models}
              openRouterAvailable={providers.openRouterAvailable}
              projects={projects}
              activeProjectId={activeProjectId}
              conversations={conversations}
              onRefreshConversations={() => void refreshConversations()}
            />
          )}

          {section === 'council' && (
            <CouncilView
              models={models}
              openRouterAvailable={providers.openRouterAvailable}
              councilSpecs={config?.councilAgents ?? []}
              projects={projects}
              activeProjectId={activeProjectId}
              conversations={conversations}
              onRefreshConversations={() => void refreshConversations()}
            />
          )}

          {section === 'projects' && (
            <ProjectsView
              projects={projects}
              conversations={conversations}
              onRefresh={() => {
                void refreshProjects();
                void refreshConversations();
              }}
              onOpenChat={(convId, projId, promptText) => {
                setActiveProjectId(projId);
                setActiveChatConvId(convId);
                if (promptText) setPrefillPrompt(promptText);
                setSection('chat');
              }}
            />
          )}

          {section === 'documents' && (
            <DocumentsView
              documents={documents}
              models={models}
              openRouterAvailable={providers.openRouterAvailable}
              onRefresh={() => void refreshDocuments()}
            />
          )}

          {section === 'rooms' && profile && (
            <RoomsView
              rooms={rooms}
              models={models}
              openRouterAvailable={providers.openRouterAvailable}
              currentUser={profile}
              onRefreshRooms={() => void refreshRooms()}
            />
          )}

          {section === 'settings' && profile && (
            <SettingsView
              profile={profile}
              models={models}
              providers={providers}
              theme={theme}
              onThemeChange={(next) => void handleThemeToggle(next)}
              onProfileUpdated={setProfile}
              onSignOut={() => void handleSignOut()}
            />
          )}
        </main>

        {/* Mobile-First Bottom Navigation (< md) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0d0e16]/95 backdrop-blur-md grid grid-cols-5"
        >
          {(
            [
              { id: 'chat', label: 'Chat', icon: MessageSquare },
              { id: 'compare', label: 'Compare', icon: Columns3 },
              { id: 'council', label: 'Council', icon: GitMerge },
              { id: 'documents', label: 'Docs', icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400"
          >
            <Menu className="w-4 h-4" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
