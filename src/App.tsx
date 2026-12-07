import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { LayoutDashboard, Shield, Volume2, Wrench } from 'lucide-react';
import { DEFAULT_PROJECTS } from './data/defaultWeddings.ts';
import type { RsvpEntry, WeddingProject } from './types/wedding.ts';
import {
  DEFAULT_PUBLIC_SITE_CONFIG,
  type AdminUserPublic,
  type PublicSiteConfig,
} from './types/admin.ts';
import type { StudioUserPublic } from './types/studio.ts';
import { ambientAudio } from './utils/audio.ts';
import { isProjectEditable, saveCreatorKey } from './utils/creatorStorage.ts';
import { Navbar } from './components/Navbar.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { FamilySection } from './components/FamilySection.tsx';
import { EventsSection } from './components/EventsSection.tsx';
import { GallerySection } from './components/GallerySection.tsx';
import { VideosSection } from './components/VideosSection.tsx';
import { DownloadsSection } from './components/DownloadsSection.tsx';
import { RsvpSection } from './components/RsvpSection.tsx';
import { CustomerSupportSection } from './components/CustomerSupportSection.tsx';
import { MaintenanceScreen } from './components/MaintenanceScreen.tsx';
import { AdminDashboardModal } from './components/AdminDashboardModal.tsx';
import { StudioAuthModal } from './components/StudioAuthModal.tsx';
import {
  StudioDashboardModal,
  type StudioDashboardTab,
} from './components/StudioDashboardModal.tsx';
import { SongTrimmerModal } from './components/SongTrimmerModal.tsx';
import {
  ProjectEditorModal,
  type EditorTab,
} from './components/ProjectEditorModal.tsx';
import {
  StudioPlatformModal,
  type ProjectSummary,
} from './components/StudioPlatformModal.tsx';

function getExplicitUrlSlug(): string | null {
  const params = new URLSearchParams(window.location.search);
  const querySlug = params.get('wedding')?.trim();
  if (querySlug) return querySlug.toLowerCase();

  const match = window.location.pathname.match(/^\/w\/([a-z0-9-]+)/i);
  if (match?.[1]) return match[1].toLowerCase();

  return null;
}

function getRequestedSlug(): string {
  return getExplicitUrlSlug() || 'rajaram-pooja';
}

export default function App() {
  const [activeProject, setActiveProject] = useState<WeddingProject>(
    DEFAULT_PROJECTS[0]
  );
  const [projects, setProjects] = useState<ProjectSummary[]>([
    {
      slug: DEFAULT_PROJECTS[0].slug,
      studioName: DEFAULT_PROJECTS[0].studioName,
      groomName: DEFAULT_PROJECTS[0].groomName,
      brideName: DEFAULT_PROJECTS[0].brideName,
      weddingDateDisplay: DEFAULT_PROJECTS[0].weddingDateDisplay,
      venueName: DEFAULT_PROJECTS[0].venueName,
      venueCity: DEFAULT_PROJECTS[0].venueCity,
      planTier: DEFAULT_PROJECTS[0].planTier,
      rsvpCount: DEFAULT_PROJECTS[0].rsvps.length,
      totalGuests: DEFAULT_PROJECTS[0].rsvps.reduce(
        (sum, r) => sum + r.guestCount,
        0
      ),
      heroImageUrl: DEFAULT_PROJECTS[0].heroImageUrl,
      createdAt: DEFAULT_PROJECTS[0].createdAt,
    },
  ]);

  const [siteConfig, setSiteConfig] = useState<PublicSiteConfig>(
    DEFAULT_PUBLIC_SITE_CONFIG
  );

  // Keep bearer tokens strictly in React state memory (NEVER localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUserPublic | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);

  const [studioToken, setStudioToken] = useState<string | null>(null);
  const [studioUser, setStudioUser] = useState<StudioUserPublic | null>(null);
  const [studioAuthOpen, setStudioAuthOpen] = useState(false);
  const [studioDashOpen, setStudioDashOpen] = useState(false);
  const [studioDashTab, setStudioDashTab] =
    useState<StudioDashboardTab>('overview');

  const [studioModalOpen, setStudioModalOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<'scanner' | 'projects' | 'guests'>(
    'scanner'
  );
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>('patrika');
  const [creatorVersion, setCreatorVersion] = useState(0);
  const [songTrimmerOpen, setSongTrimmerOpen] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [autoplayPromptVisible, setAutoplayPromptVisible] = useState(false);

  const loadProjectsList = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      const activeBearer = adminToken || studioToken;
      if (activeBearer) {
        headers.Authorization = `Bearer ${activeBearer}`;
      }
      const res = await fetch('/api/projects', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.projects) && data.projects.length > 0) {
        setProjects(data.projects);
      }
    } catch {
      // Keep default state if offline
    }
  }, [adminToken, studioToken]);

  const loadProjectBySlug = useCallback(async (slug: string) => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.project) {
        setActiveProject(data.project);
        const url = new URL(window.location.href);
        url.searchParams.set('wedding', data.project.slug);
        url.searchParams.delete('edit');
        window.history.replaceState({}, '', url.toString());
        document.title = `${data.project.groomName} ${data.project.coupleConnector || 'संग'} ${data.project.brideName} शुभ विवाह — ${data.project.studioName}`;
      }
    } catch {
      // Keep current project
    }
  }, []);

  const loadSiteConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/site-config');
      if (!res.ok) return null;
      const raw = (await res.json()) as
        | { config?: PublicSiteConfig }
        | PublicSiteConfig;
      const data =
        raw && 'config' in raw && raw.config
          ? raw.config
          : (raw as PublicSiteConfig);
      if (data?.settings && data?.featureMap && data?.maintenance) {
        setSiteConfig(data);
        return data;
      }
    } catch {
      // Keep default public site config if offline
    }
    return null;
  }, []);

  useEffect(() => {
    const explicitSlug = getExplicitUrlSlug();
    const initialSlug = getRequestedSlug();
    const params = new URLSearchParams(window.location.search);
    const editKey = params.get('edit')?.trim();
    if (editKey) {
      saveCreatorKey(initialSlug, editKey);
      setCreatorVersion((v) => v + 1);
    }

    if (params.get('admin') === '1' || window.location.hash === '#admin') {
      setAdminModalOpen(true);
      if (params.has('admin')) {
        const cleaned = new URL(window.location.href);
        cleaned.searchParams.delete('admin');
        window.history.replaceState({}, '', cleaned.toString());
      }
    }

    if (params.get('studio') === '1' || window.location.hash === '#studio') {
      setStudioAuthOpen(true);
      if (params.has('studio')) {
        const cleaned = new URL(window.location.href);
        cleaned.searchParams.delete('studio');
        window.history.replaceState({}, '', cleaned.toString());
      }
    }

    void loadProjectBySlug(initialSlug);
    void loadSiteConfig().then((cfg) => {
      if (
        !explicitSlug &&
        cfg?.settings?.defaultWeddingSlug &&
        cfg.settings.defaultWeddingSlug !== initialSlug
      ) {
        void loadProjectBySlug(cfg.settings.defaultWeddingSlug);
      }
    });
  }, [loadProjectBySlug, loadSiteConfig]);

  // Refresh tenant-scoped projects whenever auth session changes
  useEffect(() => {
    void loadProjectsList();
  }, [loadProjectsList]);

  // Allow opening Admin or Studio cleanly via #admin / #studio hash inside SPA
  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#admin') {
        setAdminModalOpen(true);
      } else if (window.location.hash === '#studio') {
        if (studioToken && studioUser) {
          setStudioDashOpen(true);
        } else {
          setStudioAuthOpen(true);
        }
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [studioToken, studioUser]);

  // Sync SEO meta description when Admin updates website settings
  useEffect(() => {
    const desc = siteConfig.settings.seoDescription?.trim();
    if (!desc) return;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute('content', desc);
    }
  }, [siteConfig.settings.seoDescription]);

  // Keep React music state synced with audio engine
  useEffect(() => {
    return ambientAudio.subscribe((playing) => {
      setMusicPlaying(playing);
      if (playing) {
        setAutoplayPromptVisible(false);
      }
    });
  }, []);

  const isMaintenanceBlocked = siteConfig.maintenance.enabled && !adminUser;

  // Autoplay wedding song as soon as website opens (paused while maintenance screen is shown)
  useEffect(() => {
    if (isMaintenanceBlocked) return;

    let cancelled = false;
    let gestureHandler: (() => void) | null = null;

    const cleanupListeners = () => {
      if (gestureHandler) {
        window.removeEventListener('pointerdown', gestureHandler);
        window.removeEventListener('keydown', gestureHandler);
        window.removeEventListener('touchstart', gestureHandler);
        gestureHandler = null;
      }
    };

    const startPlayback = async () => {
      const status = await ambientAudio.playProjectSong(
        activeProject.weddingSong
      );
      if (cancelled) return;
      if (status === 'blocked') {
        setAutoplayPromptVisible(true);
        gestureHandler = () => {
          cleanupListeners();
          void ambientAudio.playProjectSong(activeProject.weddingSong);
        };
        window.addEventListener('pointerdown', gestureHandler, { once: true });
        window.addEventListener('keydown', gestureHandler, { once: true });
        window.addEventListener('touchstart', gestureHandler, { once: true });
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
      cleanupListeners();
    };
  }, [activeProject.slug, activeProject.weddingSong, isMaintenanceBlocked]);

  const handleToggleMusic = () => {
    void ambientAudio.toggle(activeProject.weddingSong);
  };

  const handleRsvpSubmitted = (entry: RsvpEntry) => {
    setActiveProject((prev) => ({
      ...prev,
      rsvps: [entry, ...prev.rsvps],
    }));
    void loadProjectsList();
  };

  const handleProjectCreated = (newProject: WeddingProject) => {
    setCreatorVersion((v) => v + 1);
    setActiveProject(newProject);
    const url = new URL(window.location.href);
    url.searchParams.set('wedding', newProject.slug);
    url.searchParams.delete('edit');
    window.history.replaceState({}, '', url.toString());
    document.title = `${newProject.groomName} ${newProject.coupleConnector || 'संग'} ${newProject.brideName} शुभ विवाह — ${newProject.studioName}`;
    void loadProjectsList();
  };

  const handleProjectUpdated = (updated: WeddingProject) => {
    setActiveProject(updated);
    document.title = `${updated.groomName} ${updated.coupleConnector || 'संग'} ${updated.brideName} शुभ विवाह — ${updated.studioName}`;
    void loadProjectsList();
  };

  const openEditorTab = (tab: EditorTab = 'patrika') => {
    setEditorTab(tab);
    setEditorOpen(true);
  };

  const openStudioAccount = (preferredTab: StudioDashboardTab = 'overview') => {
    setStudioDashTab(preferredTab);
    if (studioToken && studioUser) {
      setStudioDashOpen(true);
    } else {
      setStudioAuthOpen(true);
    }
  };

  const handleStudioLogout = async () => {
    if (studioToken) {
      try {
        await fetch('/api/studio/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${studioToken}` },
        });
      } catch {
        // Clear local session regardless
      }
    }
    setStudioToken(null);
    setStudioUser(null);
    setStudioDashOpen(false);
    if (window.location.hash === '#studio') {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeStudioModals = () => {
    setStudioAuthOpen(false);
    setStudioDashOpen(false);
    if (window.location.hash === '#studio') {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeAdminModal = () => {
    setAdminModalOpen(false);
    if (window.location.hash === '#admin') {
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState({}, '', url.toString());
    }
  };

  const isStaff =
    adminUser?.role === 'super_admin' || adminUser?.role === 'admin';
  const isVerifiedStudioOwner = Boolean(
    studioUser && activeProject.ownerId && studioUser.id === activeProject.ownerId
  );

  // Authorized editors: original browser creator key (for unowned/local), verified Studio Owner, or Admin
  const canEdit =
    isStaff ||
    isVerifiedStudioOwner ||
    (creatorVersion >= 0 &&
      !activeProject.ownerId &&
      isProjectEditable(activeProject.slug));

  const activeAuthToken = adminToken || studioToken;

  // Live feature flags with safe defaults
  const fm = siteConfig.featureMap;
  const showFamily = fm.familySection !== false;
  const showEvents = fm.eventsSection !== false;
  const showGallery = fm.photoGallery !== false;
  const showRsvp = fm.rsvpForm !== false;
  const showSupport = fm.customerSupport !== false;
  const showSongTrimmer = fm.songTrimmer !== false || isStaff;
  const showNewWedding =
    (fm.newWeddingCreation !== false &&
      siteConfig.settings.allowPublicProjectCreation) ||
    isStaff;

  const brandStudioName =
    activeProject.studioName || siteConfig.settings.studioName || 'RK Studio';
  const coupleTitle = `${activeProject.groomName} ${activeProject.coupleConnector || 'संग'} ${activeProject.brideName}`;

  if (isMaintenanceBlocked) {
    return (
      <MotionConfig reducedMotion="user">
        <MaintenanceScreen
          studioName={siteConfig.settings.studioName || brandStudioName}
          version={siteConfig.currentVersion}
          maintenance={siteConfig.maintenance}
          support={siteConfig.settings.support}
          onOpenAdminLogin={() => setAdminModalOpen(true)}
        />
        <AdminDashboardModal
          open={adminModalOpen}
          adminToken={adminToken}
          adminUser={adminUser}
          onClose={closeAdminModal}
          onSessionChange={(token, user) => {
            setAdminToken(token);
            setAdminUser(user);
          }}
          onPublicConfigUpdated={(config) => setSiteConfig(config)}
          onSelectProject={(slug) => {
            closeAdminModal();
            void loadProjectBySlug(slug);
          }}
          onProjectsRestored={() => {
            void loadProjectsList();
            void loadProjectBySlug(activeProject.slug);
          }}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#070E1D] text-[#F4F1EA]">
        {/* Admin-only bypass strip when Maintenance Mode is enabled */}
        {siteConfig.maintenance.enabled && adminUser && (
          <div className="border-b border-amber-400/40 bg-amber-950/90 px-4 py-2 text-center text-xs font-medium text-amber-200">
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Wrench className="h-3.5 w-3.5 text-amber-300" />
                Maintenance Mode सक्रिय है — सामान्य विज़िटर्स को अपडेट स्क्रीन दिख रही है (Admin Preview)
              </span>
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                className="rounded border border-amber-300/60 bg-amber-900/60 px-2.5 py-0.5 text-xs font-semibold text-amber-100 hover:bg-amber-800/80 transition-colors"
              >
                Dashboard खोलें
              </button>
            </div>
          </div>
        )}

        {/* Optional global announcement banner managed from Admin Dashboard */}
        {siteConfig.settings.announcementEnabled &&
          siteConfig.settings.announcementText.trim().length > 0 && (
            <div className="border-b border-[#D6B26C]/35 bg-[#16274B] px-4 py-2 text-center text-xs sm:text-sm font-medium text-[#FBE6B2]">
              <div className="mx-auto max-w-[1380px]">
                {siteConfig.settings.announcementText.trim()}
              </div>
            </div>
          )}

        <Navbar
          studioName={brandStudioName}
          studioLogoUrl={activeProject.studioLogoUrl}
          studioLoggedIn={Boolean(studioToken && studioUser)}
          canEdit={canEdit}
          showFamily={showFamily}
          showEvents={showEvents}
          showGallery={showGallery}
          showRsvp={showRsvp}
          showSupport={showSupport}
          showNewWedding={showNewWedding}
          onOpenEditor={() => openEditorTab('patrika')}
          onOpenStudio={() => {
            setStudioTab('scanner');
            setStudioModalOpen(true);
          }}
          onOpenStudioAccount={() => openStudioAccount('overview')}
        />

        <main>
          <HeroSection
            project={activeProject}
            projectCount={projects.length}
            canEdit={canEdit}
            authToken={activeAuthToken}
            musicPlaying={musicPlaying}
            onToggleMusic={handleToggleMusic}
            onOpenSongTrimmer={() => setSongTrimmerOpen(true)}
            onOpenProjects={() => {
              if (studioToken && studioUser) {
                openStudioAccount('projects');
              } else {
                setStudioTab('projects');
                setStudioModalOpen(true);
              }
            }}
            onOpenScanner={() => {
              setStudioTab('scanner');
              setStudioModalOpen(true);
            }}
            onOpenEditor={openEditorTab}
            onProjectUpdated={handleProjectUpdated}
          />

          {showFamily && (
            <FamilySection
              project={activeProject}
              canEdit={canEdit}
              authToken={activeAuthToken}
              onOpenEditor={openEditorTab}
              onProjectUpdated={handleProjectUpdated}
            />
          )}

          {showEvents && (
            <EventsSection
              project={activeProject}
              canEdit={canEdit}
              onOpenEditor={openEditorTab}
            />
          )}

          {showGallery && (
            <GallerySection
              project={activeProject}
              canEdit={canEdit}
              authToken={activeAuthToken}
              onOpenEditor={openEditorTab}
              onProjectUpdated={handleProjectUpdated}
            />
          )}

          <VideosSection
            videos={activeProject.videos || []}
            coupleTitle={coupleTitle}
          />

          <DownloadsSection
            project={activeProject}
            support={siteConfig.settings.support}
            studioName={siteConfig.settings.studioName || brandStudioName}
            showPatrikaDownload={fm.patrikaDownload !== false || isStaff}
            adminToken={adminToken}
            studioToken={studioToken}
            onOpenUpgrade={() => openStudioAccount('subscription')}
          />

          {showRsvp && (
            <RsvpSection
              project={activeProject}
              onRsvpSubmitted={handleRsvpSubmitted}
            />
          )}

          {showSupport && (
            <CustomerSupportSection
              support={siteConfig.settings.support}
              studioName={siteConfig.settings.studioName || brandStudioName}
            />
          )}
        </main>

        <footer className="border-t border-[#D6B26C]/20 bg-[#0B152B] py-8">
          <div className="mx-auto flex max-w-[1380px] flex-col sm:flex-row items-center justify-between gap-4 px-6 text-xs text-[#DCE2EE]">
            <div>
              {brandStudioName} ·{' '}
              {siteConfig.settings.studioTagline || 'शुभ विवाह आमंत्रण प्लेटफ़ॉर्म'}
            </div>

            <div className="font-display text-lg italic text-[#FBE6B2]">
              {activeProject.familySignOff}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openEditorTab('patrika')}
                  className="text-[#D6B26C] font-semibold hover:underline"
                >
                  वेबसाइट एडिट करें
                </button>
              )}
              {showSongTrimmer && canEdit && (
                <button
                  type="button"
                  onClick={() => setSongTrimmerOpen(true)}
                  className="hover:text-[#D6B26C] transition-colors"
                >
                  गीत जोड़ें / ट्रिम करें
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStudioTab('guests');
                  setStudioModalOpen(true);
                }}
                className="hover:text-[#FBE6B2] transition-colors"
              >
                अतिथि सूची
              </button>
              <a
                href="#downloads"
                className="hover:text-[#FBE6B2] transition-colors"
              >
                डाउनलोड
              </a>
              {showSupport && (
                <a
                  href="#support"
                  className="hover:text-[#FBE6B2] transition-colors"
                >
                  सहायता
                </a>
              )}
              <button
                type="button"
                onClick={() => openStudioAccount('overview')}
                className="inline-flex items-center gap-1 rounded border border-[#D6B26C]/40 bg-[#101E3A] px-2.5 py-1 text-[11px] font-medium text-[#FBE6B2] hover:border-[#D6B26C] transition-colors"
              >
                <LayoutDashboard className="h-3 w-3 text-[#D6B26C]" />
                <span>
                  {studioUser ? 'मेरा स्टूडियो डैशबोर्ड' : 'स्टूडियो लॉगिन / रजिस्टर'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setAdminModalOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-[#D6B26C]/30 bg-[#070E1D] px-2.5 py-1 text-[11px] font-medium text-[#DCE2EE]/85 hover:border-[#D6B26C]/70 hover:text-[#FBE6B2] transition-colors"
              >
                <Shield className="h-3 w-3 text-[#D6B26C]" />
                <span>{adminUser ? 'Admin (सक्रिय)' : 'Admin Dashboard'}</span>
              </button>
            </div>
          </div>
        </footer>

        {/* Subtle one-tap autoplay fallback button if browser paused initial audio */}
        {autoplayPromptVisible && !musicPlaying && (
          <button
            type="button"
            onClick={() =>
              void ambientAudio.playProjectSong(activeProject.weddingSong)
            }
            className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-lg border border-[#D6B26C] bg-[#16274B] px-4 py-2.5 text-xs font-semibold text-[#FBE6B2] shadow-xl hover:bg-[#1B3466] transition-colors"
          >
            <Volume2 className="h-4 w-4 text-[#D6B26C]" />
            <span>
              {activeProject.weddingSong
                ? `गीत चलाएं · ${activeProject.weddingSong.title}`
                : 'मंगल संगीत चलाएं'}
            </span>
          </button>
        )}

        <SongTrimmerModal
          open={songTrimmerOpen}
          project={activeProject}
          authToken={activeAuthToken}
          onClose={() => setSongTrimmerOpen(false)}
          onSongSaved={(updated) => {
            handleProjectUpdated(updated);
            void ambientAudio.playProjectSong(updated.weddingSong);
          }}
        />

        <ProjectEditorModal
          open={editorOpen}
          initialTab={editorTab}
          project={activeProject}
          authToken={activeAuthToken}
          onClose={() => setEditorOpen(false)}
          onProjectSaved={handleProjectUpdated}
        />

        <StudioPlatformModal
          open={studioModalOpen}
          initialTab={studioTab}
          activeProject={activeProject}
          projects={projects}
          authToken={activeAuthToken}
          onClose={() => setStudioModalOpen(false)}
          onSelectProject={(slug) => loadProjectBySlug(slug)}
          onProjectCreated={handleProjectCreated}
          onProjectUpdated={handleProjectUpdated}
          onOpenSongTrimmer={() => setSongTrimmerOpen(true)}
          onOpenEditor={openEditorTab}
        />

        {studioAuthOpen && !studioToken && (
          <StudioAuthModal
            supportConfig={siteConfig.settings.support}
            onClose={closeStudioModals}
            onAuthenticated={(token, user) => {
              setStudioToken(token);
              setStudioUser(user);
              setStudioAuthOpen(false);
              setStudioDashOpen(true);
            }}
          />
        )}

        {studioDashOpen && studioToken && (
          <StudioDashboardModal
            token={studioToken}
            initialTab={studioDashTab}
            supportConfig={siteConfig.settings.support}
            onClose={() => {
              closeStudioModals();
              void loadProjectBySlug(activeProject.slug);
              void loadProjectsList();
            }}
            onLogout={() => void handleStudioLogout()}
            onUserUpdated={(updatedUser) => setStudioUser(updatedUser)}
            onOpenProjectLive={(slug) => {
              closeStudioModals();
              void loadProjectBySlug(slug);
            }}
            onOpenVisualEditor={(slug) => {
              closeStudioModals();
              void loadProjectBySlug(slug).then(() => openEditorTab('patrika'));
            }}
          />
        )}

        <AdminDashboardModal
          open={adminModalOpen}
          adminToken={adminToken}
          adminUser={adminUser}
          onClose={closeAdminModal}
          onSessionChange={(token, user) => {
            setAdminToken(token);
            setAdminUser(user);
          }}
          onPublicConfigUpdated={(config) => setSiteConfig(config)}
          onSelectProject={(slug) => {
            closeAdminModal();
            void loadProjectBySlug(slug);
          }}
          onProjectsRestored={() => {
            void loadProjectsList();
            void loadProjectBySlug(activeProject.slug);
          }}
        />
      </div>
    </MotionConfig>
  );
}
