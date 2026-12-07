import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Copy,
  Crown,
  DatabaseBackup,
  Download,
  ExternalLink,
  FolderKanban,
  GitBranch,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AdminAuditEntry,
  AdminAuthStatus,
  AdminOverviewStats,
  AdminProjectOverview,
  AdminRole,
  AdminUserPublic,
  BackupMetadata,
  FeatureCategory,
  FeatureFlagItem,
  FeatureStage,
  MaintenanceConfig,
  PublicSiteConfig,
  ReleaseType,
  VersionRelease,
  WebsiteSettings,
} from '../types/admin.ts';
import type {
  AdminStudioOverviewPayload,
  FeatureRegistryPayload,
} from '../types/studio.ts';
import { buildSafeSupportLinks } from '../utils/supportLinks.ts';
import { AdminAuthGate } from './admin/AdminAuthGate.tsx';
import { AdminStudiosPanel } from './admin/AdminStudiosPanel.tsx';
import { AdminSubscriptionsPanel } from './admin/AdminSubscriptionsPanel.tsx';
import { AdminModulesPanel } from './admin/AdminModulesPanel.tsx';
import { AdminStorageProjectsPanel } from './admin/AdminStorageProjectsPanel.tsx';

type DashboardTab =
  | 'overview'
  | 'studios'
  | 'subscriptions'
  | 'all_projects'
  | 'modules'
  | 'settings'
  | 'features'
  | 'users'
  | 'maintenance'
  | 'versions'
  | 'backups';

interface AdminDashboardModalProps {
  open: boolean;
  adminToken: string | null;
  adminUser: AdminUserPublic | null;
  onClose: () => void;
  onSessionChange: (token: string | null, user: AdminUserPublic | null) => void;
  onPublicConfigUpdated: (config: PublicSiteConfig) => void;
  onSelectProject: (slug: string) => void;
  onProjectsRestored: () => void;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('hi-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

const STAGE_STYLES: Record<FeatureStage, { label: string; cls: string }> = {
  stable: {
    label: 'Stable',
    cls: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
  },
  beta: {
    label: 'Beta',
    cls: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
  },
  planned: {
    label: 'Planned',
    cls: 'border-[#D6B26C]/40 bg-[#16274B] text-[#FBE6B2]',
  },
  deprecated: {
    label: 'Deprecated',
    cls: 'border-rose-500/40 bg-rose-950/50 text-rose-300',
  },
};

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  open,
  adminToken,
  adminUser,
  onClose,
  onSessionChange,
  onPublicConfigUpdated,
  onSelectProject,
  onProjectsRestored,
}) => {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(false);

  const [tab, setTab] = useState<DashboardTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Dashboard payload state
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<WebsiteSettings | null>(null);
  const [features, setFeatures] = useState<FeatureFlagItem[]>([]);
  const [maintenanceDraft, setMaintenanceDraft] = useState<MaintenanceConfig | null>(
    null
  );
  const [versions, setVersions] = useState<VersionRelease[]>([]);
  const [backups, setBackups] = useState<BackupMetadata[]>([]);
  const [users, setUsers] = useState<AdminUserPublic[]>([]);
  const [projects, setProjects] = useState<AdminProjectOverview[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditEntry[]>([]);
  const [studioOverview, setStudioOverview] =
    useState<AdminStudioOverviewPayload | null>(null);
  const [moduleRegistry, setModuleRegistry] =
    useState<FeatureRegistryPayload | null>(null);

  // Feature Management filters & add form
  const [featureFilter, setFeatureFilter] = useState<'all' | FeatureStage>('all');
  const [newFeatKey, setNewFeatKey] = useState('');
  const [newFeatName, setNewFeatName] = useState('');
  const [newFeatDesc, setNewFeatDesc] = useState('');
  const [newFeatCategory, setNewFeatCategory] = useState<FeatureCategory>('upcoming');
  const [newFeatStage, setNewFeatStage] = useState<FeatureStage>('planned');
  const [newFeatVersion, setNewFeatVersion] = useState('2.2.0');
  const [newFeatNotes, setNewFeatNotes] = useState('');
  const [newFeatEnabled, setNewFeatEnabled] = useState(false);
  const [editingFeatureKey, setEditingFeatureKey] = useState<string | null>(null);
  const [featureEditDraft, setFeatureEditDraft] = useState<Partial<FeatureFlagItem>>(
    {}
  );

  // User Management form & password change
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<AdminRole>('editor');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [copiedSlugLink, setCopiedSlugLink] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Version publish & rollback confirmation
  const [relVersion, setRelVersion] = useState('');
  const [relTitle, setRelTitle] = useState('');
  const [relType, setRelType] = useState<ReleaseType>('minor');
  const [relNotes, setRelNotes] = useState('');
  const [relAutoBackup, setRelAutoBackup] = useState(true);
  const [confirmRollbackId, setConfirmRollbackId] = useState<string | null>(null);

  // Backup form, restore confirmation, file import
  const [backupLabel, setBackupLabel] = useState('');
  const [restoreConfirm, setRestoreConfirm] = useState<{
    fileName: string;
    scope: 'all' | 'config_only' | 'projects_only';
  } | null>(null);
  const [confirmDeleteBackup, setConfirmDeleteBackup] = useState<string | null>(null);
  const [importScope, setImportScope] = useState<'all' | 'config_only' | 'projects_only'>(
    'config_only'
  );
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showFeedback = (type: 'success' | 'error', text: string) => {
    setBannerMsg({ type, text });
  };

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (adminToken) {
        headers.set('Authorization', `Bearer ${adminToken}`);
      }
      if (init.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...init, headers });
      if (res.status === 401) {
        onSessionChange(null, null);
      }
      return res;
    },
    [adminToken, onSessionChange]
  );

  const loadDashboard = useCallback(async () => {
    if (!adminToken) return;
    setLoadingData(true);
    try {
      const [res, studioRes, modRes] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/studio-overview'),
        authFetch('/api/admin/modules'),
      ]);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'डैशबोर्ड डेटा लोड नहीं हो सका।');
      }
      setStats(data.stats);
      setSettingsDraft(data.settings);
      setFeatures(data.features || []);
      setMaintenanceDraft(data.maintenance);
      setVersions(data.versions || []);
      setBackups(data.backups || []);
      setUsers(data.users || []);
      setProjects(data.projects || []);
      setAuditLogs(data.auditLogs || []);
      if (data.publicConfig) {
        onPublicConfigUpdated(data.publicConfig);
      }
      if (studioRes.ok) {
        setStudioOverview((await studioRes.json()) as AdminStudioOverviewPayload);
      }
      if (modRes.ok) {
        setModuleRegistry((await modRes.json()) as FeatureRegistryPayload);
      }
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'डैशबोर्ड लोड करने में त्रुटि।'
      );
    } finally {
      setLoadingData(false);
    }
  }, [adminToken, authFetch, onPublicConfigUpdated]);

  const checkAuthStatus = useCallback(async () => {
    setLoadingAuth(true);
    try {
      const headers: Record<string, string> = {};
      if (adminToken) {
        headers.Authorization = `Bearer ${adminToken}`;
      }
      const res = await fetch('/api/admin/auth/status', { headers });
      const data = (await res.json()) as AdminAuthStatus;
      setAuthStatus(data);
      if (!data.authenticated && adminToken) {
        onSessionChange(null, null);
      }
    } catch {
      setAuthStatus({
        initialized: true,
        envControlled: false,
        authenticated: false,
        user: null,
      });
    } finally {
      setLoadingAuth(false);
    }
  }, [adminToken, onSessionChange]);

  useEffect(() => {
    if (!open) return;
    setBannerMsg(null);
    if (!adminToken) {
      void checkAuthStatus();
    } else {
      void loadDashboard();
    }
  }, [open, adminToken, checkAuthStatus, loadDashboard]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  if (!adminToken || !adminUser) {
    return (
      <AdminAuthGate
        status={authStatus}
        loadingStatus={loadingAuth}
        onClose={onClose}
        onAuthenticated={(token, user) => {
          onSessionChange(token, user);
          setBannerMsg({
            type: 'success',
            text: `स्वागत है, ${user.name}! सुरक्षित सत्र सक्रिय है।`,
          });
        }}
      />
    );
  }

  const isAdmin =
    adminUser.role === 'super_admin' || adminUser.role === 'admin';
  const isSuperAdmin = adminUser.role === 'super_admin';
  const canManageFeatures = isAdmin || adminUser.role === 'editor';

  const handleLogout = async () => {
    setBusyAction('logout');
    try {
      await authFetch('/api/admin/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    } finally {
      setBusyAction(null);
      onSessionChange(null, null);
      onClose();
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft || !isAdmin) return;
    setBusyAction('settings');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settingsDraft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'सेटिंग्स सेव नहीं हो सकीं।');
      setSettingsDraft(data.settings);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback(
        'success',
        'वेबसाइट सेटिंग्स और Customer Support विवरण सफलतापूर्वक अपडेट हो गए हैं।'
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'सेटिंग्स सेव करने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleFeature = async (feat: FeatureFlagItem) => {
    if (!canManageFeatures) return;
    setBusyAction(`feat-${feat.key}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/features/${encodeURIComponent(feat.key)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ enabled: !feat.enabled }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'फ़ीचर अपडेट नहीं हुआ।');
      setFeatures(data.features || []);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback(
        'success',
        `"${feat.name}" अब ${!feat.enabled ? 'सक्रिय (ON)' : 'बंद (OFF)'} है।`
      );
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'फ़ीचर बदलने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveFeatureEdit = async (key: string) => {
    if (!canManageFeatures) return;
    setBusyAction(`feat-edit-${key}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/features/${encodeURIComponent(key)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(featureEditDraft),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'फ़ीचर अपडेट नहीं हुआ।');
      setFeatures(data.features || []);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      setEditingFeatureKey(null);
      showFeedback('success', 'फ़ीचर विवरण सफलतापूर्वक अपडेट हुआ।');
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'फ़ीचर अपडेट में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddFeature = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFeatures) return;
    setBusyAction('add-feature');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/features', {
        method: 'POST',
        body: JSON.stringify({
          key: newFeatKey.trim(),
          name: newFeatName.trim(),
          description: newFeatDesc.trim(),
          category: newFeatCategory,
          stage: newFeatStage,
          version: newFeatVersion.trim() || stats?.currentVersion || '2.2.0',
          rolloutNotes: newFeatNotes.trim(),
          enabled: newFeatEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'नया फ़ीचर नहीं जुड़ सका।');
      setFeatures(data.features || []);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      setNewFeatKey('');
      setNewFeatName('');
      setNewFeatDesc('');
      setNewFeatNotes('');
      setNewFeatEnabled(false);
      showFeedback('success', `नया फ़ीचर "${data.feature.name}" जोड़ दिया गया।`);
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'फ़ीचर जोड़ने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteFeature = async (feat: FeatureFlagItem) => {
    if (!isAdmin || feat.isSystem) return;
    setBusyAction(`del-feat-${feat.key}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/features/${encodeURIComponent(feat.key)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'फ़ीचर हटाया नहीं जा सका।');
      setFeatures(data.features || []);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback('success', `कस्टम फ़ीचर "${feat.name}" हटा दिया गया।`);
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'फ़ीचर हटाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveMaintenance = async (overrideEnabled?: boolean) => {
    if (!maintenanceDraft || !isAdmin) return;
    setBusyAction('maintenance');
    setBannerMsg(null);
    const payload = {
      ...maintenanceDraft,
      enabled:
        typeof overrideEnabled === 'boolean'
          ? overrideEnabled
          : maintenanceDraft.enabled,
    };
    try {
      const res = await authFetch('/api/admin/maintenance', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'मेंटेनेंस मोड अपडेट नहीं हुआ।');
      setMaintenanceDraft(data.maintenance);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback(
        'success',
        `Maintenance Mode ${data.maintenance.enabled ? 'चालू (ON)' : 'बंद (OFF)'} हो गया है।`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'मेंटेनेंस अपडेट में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusyAction('create-user');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword,
          role: newUserRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'खाता नहीं बन सका।');
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserRole('editor');
      showFeedback('success', `नया उपयोगकर्ता "${data.user.name}" जोड़ा गया।`);
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'खाता बनाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleUpdateUser = async (
    userId: string,
    patch: { role?: AdminRole; active?: boolean }
  ) => {
    if (!isAdmin) return;
    setBusyAction(`usr-${userId}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'उपयोगकर्ता अपडेट नहीं हुआ।');
      showFeedback('success', `खाता "${data.user.name}" अपडेट हो गया।`);
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'अपडेट करने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!isSuperAdmin) return;
    setBusyAction(`del-usr-${userId}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'खाता हटाया नहीं जा सका।');
      setConfirmDeleteUserId(null);
      showFeedback('success', 'खाता सुरक्षित रूप से हटा दिया गया।');
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'खाता हटाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('change-pw');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'पासवर्ड नहीं बदला जा सका।');
      setCurrentPw('');
      setNewPw('');
      showFeedback('success', 'आपका Admin पासवर्ड सफलतापूर्वक बदल दिया गया है।');
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'पासवर्ड बदलने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotateProjectKey = async (slug: string) => {
    if (!isAdmin) return;
    setBusyAction(`rot-${slug}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/projects/${encodeURIComponent(slug)}/rotate-key`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'एडिट लिंक नहीं बन सका।');
      const editUrl = `${window.location.origin}/?wedding=${encodeURIComponent(slug)}&edit=${encodeURIComponent(data.creatorKey)}`;
      try {
        await navigator.clipboard.writeText(editUrl);
        setCopiedSlugLink(slug);
        window.setTimeout(() => setCopiedSlugLink(null), 3000);
      } catch {
        // Clipboard optional
      }
      showFeedback(
        'success',
        `प्रोजेक्ट "${slug}" का नया प्राइवेट एडिट लिंक बन गया और क्लिपबोर्ड पर कॉपी हो गया।`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'एडिट लिंक बनाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusyAction('publish-ver');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/versions', {
        method: 'POST',
        body: JSON.stringify({
          version: relVersion.trim(),
          title: relTitle.trim(),
          releaseType: relType,
          notes: relNotes,
          autoBackup: relAutoBackup,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'नया वर्ज़न सेव नहीं हो सका।');
      setRelVersion('');
      setRelTitle('');
      setRelNotes('');
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback(
        'success',
        `वर्ज़न v${data.currentVersion} प्रकाशित हो गया${data.backup ? ' और ऑटो-बैकअप भी बन गया' : ''}।`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'वर्ज़न प्रकाशित करने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRollbackVersion = async (releaseId: string) => {
    if (!isAdmin) return;
    setBusyAction(`rb-${releaseId}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/versions/${encodeURIComponent(releaseId)}/rollback`,
        { method: 'POST' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'रोलबैक नहीं हो सका।');
      setConfirmRollbackId(null);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      showFeedback(
        'success',
        `सेटिंग्स व फ़ीचर्स v${data.currentVersion} पर सुरक्षित रोलबैक हो गए (सभी विवाह प्रोजेक्ट सुरक्षित हैं; सुरक्षा बैकअप: ${data.safetyBackup.fileName})।`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'रोलबैक में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateBackup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!isAdmin) return;
    setBusyAction('create-bkp');
    setBannerMsg(null);
    try {
      const res = await authFetch('/api/admin/backups', {
        method: 'POST',
        body: JSON.stringify({
          label: backupLabel.trim() || 'Manual Full Backup',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'बैकअप नहीं बन सका।');
      setBackupLabel('');
      setBackups(data.backups || []);
      showFeedback(
        'success',
        `नया बैकअप "${data.backup.label}" सफलतापूर्वक बन गया (${formatBytes(data.backup.sizeBytes)})।`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'बैकअप बनाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadBackup = async (fileName: string) => {
    if (!isAdmin) return;
    setBusyAction(`dl-${fileName}`);
    try {
      const res = await authFetch(
        `/api/admin/backups/${encodeURIComponent(fileName)}/download`
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'डाउनलोड असफल रहा।');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'डाउनलोड में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreConfirm || !isAdmin) return;
    setBusyAction(`res-${restoreConfirm.fileName}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/backups/${encodeURIComponent(restoreConfirm.fileName)}/restore`,
        {
          method: 'POST',
          body: JSON.stringify({ scope: restoreConfirm.scope }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'रीस्टोर असफल रहा।');
      setRestoreConfirm(null);
      if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
      if (data.restoredProjects) onProjectsRestored();
      showFeedback(
        'success',
        `बैकअप सफलतापूर्वक रीस्टोर हुआ! पहले का ऑटो-सुरक्षा बैकअप सेव किया गया: ${data.safetyBackup.fileName}`
      );
      void loadDashboard();
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'रीस्टोर में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;
    const reader = new FileReader();
    reader.onload = async () => {
      setBusyAction('import-bkp');
      setBannerMsg(null);
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const res = await authFetch('/api/admin/backups/import', {
          method: 'POST',
          body: JSON.stringify({ payload: parsed, scope: importScope }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'बैकअप आयात असफल रहा।');
        if (data.publicConfig) onPublicConfigUpdated(data.publicConfig);
        if (data.restoredProjects) onProjectsRestored();
        showFeedback(
          'success',
          `अपलोड बैकअप रीस्टोर हो गया (ऑटो-सुरक्षा बैकअप: ${data.safetyBackup.fileName})।`
        );
        void loadDashboard();
      } catch (err) {
        showFeedback(
          'error',
          err instanceof Error ? err.message : 'अमान्य बैकअप JSON फ़ाइल।'
        );
      } finally {
        setBusyAction(null);
      }
    };
    reader.readAsText(file);
  };

  const handleDeleteBackup = async (fileName: string) => {
    if (!isAdmin) return;
    setBusyAction(`del-bkp-${fileName}`);
    setBannerMsg(null);
    try {
      const res = await authFetch(
        `/api/admin/backups/${encodeURIComponent(fileName)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'बैकअप हटाया नहीं जा सका।');
      setConfirmDeleteBackup(null);
      setBackups(data.backups || []);
      showFeedback('success', `बैकअप फ़ाइल "${fileName}" हटाई गई।`);
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'बैकअप हटाने में त्रुटि।'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const navItems: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    {
      id: 'overview',
      label: 'ओवरव्यू',
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: 'studios',
      label: 'स्टूडियो यूज़र्स',
      icon: <Building2 className="h-4 w-4" />,
      badge: studioOverview
        ? String(studioOverview.summary.totalRegisteredUsers)
        : undefined,
    },
    {
      id: 'subscriptions',
      label: 'सब्सक्रिप्शन व पेमेंट्स',
      icon: <Crown className="h-4 w-4" />,
      badge:
        studioOverview && studioOverview.summary.pendingPayments > 0
          ? `${studioOverview.summary.pendingPayments}!`
          : studioOverview
            ? `₹${studioOverview.summary.totalRevenueInr}`
            : undefined,
    },
    {
      id: 'all_projects',
      label: 'सभी वेबसाइट्स व स्टोरेज',
      icon: <FolderKanban className="h-4 w-4" />,
      badge: studioOverview
        ? String(studioOverview.summary.totalWeddingProjects)
        : undefined,
    },
    {
      id: 'modules',
      label: 'फ़ीचर मॉड्यूल सिस्टम',
      icon: <Sparkles className="h-4 w-4" />,
      badge: moduleRegistry
        ? `${moduleRegistry.counts.active}/${moduleRegistry.counts.total}`
        : undefined,
    },
    {
      id: 'settings',
      label: 'वेबसाइट सेटिंग्स',
      icon: <Settings className="h-4 w-4" />,
    },
    {
      id: 'features',
      label: 'कोर फ़्लैग्स',
      icon: <Sliders className="h-4 w-4" />,
      badge: stats ? `${stats.activeFeatures}/${stats.totalFeatures}` : undefined,
    },
    {
      id: 'users',
      label: 'Admin स्टाफ़',
      icon: <Users className="h-4 w-4" />,
      badge: users.length > 0 ? String(users.length) : undefined,
    },
    {
      id: 'maintenance',
      label: 'मेंटेनेंस मोड',
      icon: <Wrench className="h-4 w-4" />,
      badge: maintenanceDraft?.enabled ? 'ON' : undefined,
    },
    {
      id: 'versions',
      label: 'वर्ज़न हिस्ट्री',
      icon: <GitBranch className="h-4 w-4" />,
      badge: stats ? `v${stats.currentVersion}` : undefined,
    },
    {
      id: 'backups',
      label: 'बैकअप मैनेजमेंट',
      icon: <DatabaseBackup className="h-4 w-4" />,
      badge: stats ? String(stats.totalBackups) : undefined,
    },
  ];

  const inputCls =
    'w-full rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3.5 py-2.5 text-sm text-[#FBE6B2] placeholder:text-[#7F93B5] focus:border-[#D6B26C] focus:outline-none disabled:opacity-55';

  const previewSupportLinks = buildSafeSupportLinks(settingsDraft?.support);
  const filteredFeatures =
    featureFilter === 'all'
      ? features
      : features.filter((f) => f.stage === featureFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#070E1D] text-[#F4F1EA]"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Dashboard"
    >
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 border-b border-[#D6B26C]/25 bg-[#0B152B] px-4 sm:px-6 py-3.5 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label="मेनू खोलें"
            className="lg:hidden rounded-lg border border-[#D6B26C]/30 bg-[#101E3A] p-2 text-[#FBE6B2]"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C] shrink-0">
            <Shield className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-lg sm:text-2xl font-semibold text-[#FBE6B2] truncate">
                Admin Dashboard
              </h1>
              {stats && (
                <span className="hidden sm:inline-block rounded-md border border-[#D6B26C]/35 bg-[#101E3A] px-2 py-0.5 text-[11px] font-medium text-[#D6B26C] tabular-nums">
                  v{stats.currentVersion}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#9EB0CE] truncate">
              {adminUser.name} · {ROLE_LABELS[adminUser.role]} ({adminUser.email})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loadingData}
            onClick={() => void loadDashboard()}
            title="रीफ़्रेश करें"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/30 bg-[#101E3A] px-3 py-2 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C] hover:text-[#FBE6B2]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#D6B26C] ${loadingData ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">रीफ़्रेश</span>
          </button>

          <button
            type="button"
            disabled={busyAction === 'logout'}
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs font-medium text-rose-200 hover:border-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">लॉगआउट</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg bg-[#D6B26C] px-3 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787]"
          >
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">वेबसाइट पर लौटें</span>
          </button>
        </div>
      </header>

      {/* Main Split Shell */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Desktop Sidebar + Mobile Drawer */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-[61px] left-0 z-30 flex' : 'hidden'
          } lg:static lg:flex w-64 shrink-0 flex-col justify-between border-r border-[#D6B26C]/20 bg-[#091326] p-4 overflow-y-auto`}
        >
          <nav className="space-y-1.5" aria-label="Admin sections">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? 'border border-[#D6B26C]/50 bg-[#16274B] text-[#FBE6B2]'
                      : 'border border-transparent text-[#DCE2EE]/80 hover:bg-[#101E3A] hover:text-[#FBE6B2]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={active ? 'text-[#D6B26C]' : 'text-[#9EB0CE]'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        item.id === 'maintenance' && maintenanceDraft?.enabled
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-[#070E1D] text-[#D6B26C] border border-[#D6B26C]/25'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-3.5 space-y-1.5 text-[11px] text-[#9EB0CE]">
            <p className="font-semibold text-[#FBE6B2]">सुरक्षा सुरक्षा कवच</p>
            <p>सभी बदलाव सर्वर पर सत्यापित होते हैं और पुराना विवाह डेटा सुरक्षित रहता है।</p>
            {adminUser.isEnvControlled && (
              <p className="text-emerald-300 pt-1">
                Secrets द्वारा नियंत्रित Super Admin सत्र
              </p>
            )}
          </div>
        </aside>

        {mobileNavOpen && (
          <button
            type="button"
            aria-label="मेनू बंद करें"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 top-[61px] z-20 bg-black/60 lg:hidden"
          />
        )}

        {/* Main Content Area */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl space-y-6">
            {bannerMsg && (
              <div
                role="alert"
                className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
                  bannerMsg.type === 'success'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-red-500/45 bg-red-950/40 text-red-200'
                }`}
              >
                <span>{bannerMsg.text}</span>
                <button
                  type="button"
                  onClick={() => setBannerMsg(null)}
                  className="shrink-0 opacity-75 hover:opacity-100"
                  aria-label="संदेश बंद करें"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {!isAdmin && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
                आप वर्तमान में <strong>{ROLE_LABELS[adminUser.role]}</strong> भूमिका में हैं। कुछ उच्च-स्तरीय सेटिंग्स केवल Admin / Super Admin बदल सकते हैं।
              </div>
            )}

            {/* NEW MULTI-USER STUDIO ACCOUNTS TAB */}
            {tab === 'studios' && adminToken && studioOverview && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    स्टूडियो यूज़र प्रबंधन (Registered Studios)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    सभी पंजीकृत स्टूडियो प्रोफ़ाइल, अनुमतियाँ, अकाउंट स्थिति और 1-टाइम पासवर्ड रीसेट कोड नियंत्रित करें।
                  </p>
                </div>
                <AdminStudiosPanel
                  token={adminToken}
                  overview={studioOverview}
                  canWrite={isAdmin}
                  onOverviewUpdated={setStudioOverview}
                  onNotify={(t, m) => showFeedback(t === 'ok' ? 'success' : 'error', m)}
                />
              </div>
            )}

            {/* NEW SUBSCRIPTIONS, UPI VERIFICATION & PLANS TAB */}
            {tab === 'subscriptions' && adminToken && studioOverview && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    सब्सक्रिप्शन, भुगतान सत्यापन एवं राजस्व
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    ₹700 (7 दिन) व ₹1,500 (1 माह) प्लान, UPI/QR UTR सत्यापन, रसीदें और मैन्युअल वैधता विस्तार।
                  </p>
                </div>
                <AdminSubscriptionsPanel
                  token={adminToken}
                  overview={studioOverview}
                  canWrite={isAdmin}
                  onOverviewUpdated={setStudioOverview}
                  onNotify={(t, m) => showFeedback(t === 'ok' ? 'success' : 'error', m)}
                />
              </div>
            )}

            {/* NEW ALL WEDDING WEBSITES & STORAGE MONITOR TAB */}
            {tab === 'all_projects' && adminToken && studioOverview && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    सभी वेडिंग वेबसाइट्स, स्टोरेज व डाउनलोड मॉनिटर
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    हर स्टूडियो की वेडिंग वेबसाइट्स, मीडिया स्टोरेज उपयोग और PDF/ZIP/QR डाउनलोड आंकड़े।
                  </p>
                </div>
                <AdminStorageProjectsPanel
                  token={adminToken}
                  overview={studioOverview}
                  canWrite={isAdmin}
                  onOverviewUpdated={setStudioOverview}
                  onOpenProjectLive={(slug) => {
                    onSelectProject(slug);
                    onClose();
                  }}
                  onNotify={(t, m) => showFeedback(t === 'ok' ? 'success' : 'error', m)}
                />
              </div>
            )}

            {/* NEW FUTURE FEATURE MANAGEMENT & EASY UPDATE REGISTRY */}
            {tab === 'modules' && adminToken && moduleRegistry && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    भविष्य फ़ीचर प्रबंधन एवं मॉड्यूलर अपडेट सिस्टम
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    सक्रिय/बंद मॉड्यूल ON-OFF टॉगल, Free/Premium स्तर, स्टूडियो एक्सेस, सुरक्षित Manifest जांच और सिस्टम हेल्थ।
                  </p>
                </div>
                <AdminModulesPanel
                  token={adminToken}
                  registry={moduleRegistry}
                  studioUsers={studioOverview?.users || []}
                  canWrite={isAdmin}
                  onRegistryUpdated={setModuleRegistry}
                  onNotify={(t, m) => showFeedback(t === 'ok' ? 'success' : 'error', m)}
                />
              </div>
            )}

            {/* 1. OVERVIEW */}
            {tab === 'overview' && stats && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                      सिस्टम ओवरव्यू
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9EB0CE]">
                      लाइव वेबसाइट स्थिति, पुराने यूज़र डेटा की सुरक्षा और हाल के Admin कार्य।
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busyAction === 'create-bkp'}
                      onClick={() => void handleCreateBackup()}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-4 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                    >
                      {busyAction === 'create-bkp' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <DatabaseBackup className="h-4 w-4" />
                      )}
                      <span>तुरंत बैकअप बनाएं</span>
                    </button>
                  )}
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-1">
                    <p className="text-xs text-[#9EB0CE]">सुरक्षित विवाह प्रोजेक्ट्स</p>
                    <p className="font-display text-4xl font-semibold text-[#FBE6B2] tabular-nums">
                      {stats.totalProjects}
                    </p>
                    <p className="text-[11px] text-[#D6B26C] tabular-nums">
                      {stats.totalRsvps} RSVP · {stats.totalGuests} अतिथि
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-1">
                    <p className="text-xs text-[#9EB0CE]">सक्रिय फ़ीचर मॉड्यूल</p>
                    <p className="font-display text-4xl font-semibold text-[#FBE6B2] tabular-nums">
                      {stats.activeFeatures}
                      <span className="text-xl text-[#9EB0CE]">/{stats.totalFeatures}</span>
                    </p>
                    <p className="text-[11px] text-[#D6B26C] tabular-nums">
                      {stats.plannedFeatures} आगामी / Beta
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-1">
                    <p className="text-xs text-[#9EB0CE]">वर्तमान वर्ज़न व बैकअप</p>
                    <p className="font-display text-4xl font-semibold text-[#FBE6B2] tabular-nums">
                      v{stats.currentVersion}
                    </p>
                    <p className="text-[11px] text-[#9EB0CE] tabular-nums">
                      {stats.totalBackups} बैकअप · {stats.totalVersions} रिलीज़
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-1">
                    <p className="text-xs text-[#9EB0CE]">वेबसाइट स्थिति</p>
                    <p
                      className={`font-display text-3xl font-semibold ${
                        stats.maintenanceEnabled ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {stats.maintenanceEnabled ? 'Maintenance' : 'Live & Active'}
                    </p>
                    <p className="text-[11px] text-[#9EB0CE]">
                      {stats.activeUsers} सक्रिय Admin/टीम खाते
                    </p>
                  </div>
                </div>

                {/* Quick Navigation Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    {
                      target: 'settings' as DashboardTab,
                      title: 'वेबसाइट व सहायता सेटिंग्स',
                      desc: 'स्टूडियो नाम, घोषणा पट्टी, कॉल, WhatsApp और Gmail संपर्क बदलें।',
                    },
                    {
                      target: 'features' as DashboardTab,
                      title: 'Future Update / Feature Flags',
                      desc: 'बिना पुराना कोड तोड़े नए फ़ीचर्स जोड़ें या पुराने ऑन/ऑफ़ करें।',
                    },
                    {
                      target: 'versions' as DashboardTab,
                      title: 'वर्ज़न हिस्ट्री व रोलबैक',
                      desc: 'नया रिलीज़ रिकॉर्ड करें या पुराने कॉन्फ़िग पर सुरक्षित वापस जाएं।',
                    },
                  ].map((card) => (
                    <button
                      key={card.target}
                      type="button"
                      onClick={() => setTab(card.target)}
                      className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-5 text-left hover:border-[#D6B26C]/60 transition-colors space-y-1.5"
                    >
                      <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                        {card.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#9EB0CE]">{card.desc}</p>
                    </button>
                  ))}
                </div>

                {/* Recent Audit Logs */}
                <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#D6B26C]/20 bg-[#101E3A] px-5 py-3.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#FBE6B2]">
                      <History className="h-4 w-4 text-[#D6B26C]" />
                      <span>हालिया Admin गतिविधि लॉग (Audit Log)</span>
                    </div>
                    <span className="text-xs text-[#9EB0CE] tabular-nums">
                      {auditLogs.length} रिकॉर्ड
                    </span>
                  </div>
                  <div className="divide-y divide-[#D6B26C]/15 max-h-80 overflow-y-auto">
                    {auditLogs.slice(0, 20).map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded border border-[#D6B26C]/35 bg-[#101E3A] px-1.5 py-0.5 font-mono text-[10px] text-[#D6B26C]">
                              {log.action}
                            </span>
                            <span className="font-medium text-[#FBE6B2] truncate">
                              {log.summary}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#8EA3C4]">
                            द्वारा: {log.actorEmail} ({ROLE_LABELS[log.actorRole]}) · लक्ष्य:{' '}
                            {log.target}
                          </p>
                        </div>
                        <span className="text-[11px] text-[#9EB0CE] tabular-nums shrink-0">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 2. WEBSITE SETTINGS */}
            {tab === 'settings' && settingsDraft && (
              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                      वेबसाइट सेटिंग्स (Website Settings)
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9EB0CE]">
                      मुख्य ब्रांडिंग, घोषणा पट्टी और Customer Support लिंक यहाँ से नियंत्रित करें।
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="submit"
                      disabled={busyAction === 'settings'}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                    >
                      {busyAction === 'settings' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      <span>सेटिंग्स सेव करें</span>
                    </button>
                  )}
                </div>

                {/* Branding & General */}
                <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-6 space-y-4">
                  <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                    सामान्य एवं ब्रांडिंग सेटिंग्स
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        स्टूडियो / वेबसाइट नाम
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.studioName}
                        onChange={(e) =>
                          setSettingsDraft({ ...settingsDraft, studioName: e.target.value })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        डिफ़ॉल्ट विवाह प्रोजेक्ट (Homepage)
                      </label>
                      <select
                        disabled={!isAdmin}
                        value={settingsDraft.defaultWeddingSlug}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            defaultWeddingSlug: e.target.value,
                          })
                        }
                        className={inputCls}
                      >
                        {projects.map((p) => (
                          <option key={p.slug} value={p.slug}>
                            {p.groomName} &amp; {p.brideName} ({p.slug})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        ब्राउज़र शीर्षक (Site Title)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.siteTitle}
                        onChange={(e) =>
                          setSettingsDraft({ ...settingsDraft, siteTitle: e.target.value })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        फ़ुटर टैगलाइन
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.studioTagline}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            studioTagline: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#DCE2EE]">
                      SEO विवरण (Meta Description)
                    </label>
                    <textarea
                      rows={2}
                      disabled={!isAdmin}
                      value={settingsDraft.seoDescription}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          seoDescription: e.target.value,
                        })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#D6B26C]/15">
                    <label className="flex items-start gap-3 rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={settingsDraft.allowPublicProjectCreation}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            allowPublicProjectCreation: e.target.checked,
                          })
                        }
                        className="mt-0.5 h-4 w-4 accent-[#D6B26C]"
                      />
                      <span className="space-y-0.5 text-xs">
                        <span className="block font-semibold text-[#FBE6B2]">
                          नए विवाह प्रोजेक्ट बनाने की अनुमति
                        </span>
                        <span className="block text-[#9EB0CE]">
                          बंद करने पर सामान्य यूज़र नया प्रोजेक्ट नहीं बना सकेंगे (Admin बना सकेगा)।
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-3 rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-4 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={settingsDraft.announcementEnabled}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            announcementEnabled: e.target.checked,
                          })
                        }
                        className="mt-0.5 h-4 w-4 accent-[#D6B26C]"
                      />
                      <span className="space-y-0.5 text-xs">
                        <span className="block font-semibold text-[#FBE6B2]">
                          टॉप घोषणा पट्टी (Announcement Bar)
                        </span>
                        <span className="block text-[#9EB0CE]">
                          वेबसाइट के सबसे ऊपर विशेष सूचना या ऑफर संदेश दिखाएं।
                        </span>
                      </span>
                    </label>
                  </div>

                  {settingsDraft.announcementEnabled && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        घोषणा संदेश
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.announcementText}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            announcementText: e.target.value,
                          })
                        }
                        placeholder="जैसे: शाही डिजिटल विवाह पत्रिका बनवाने के लिए 6265730692 पर संपर्क करें।"
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>

                {/* Customer Support Contact Config */}
                <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                      Customer Support संपर्क विवरण
                    </h3>
                    <span className="text-[11px] text-[#9EB0CE]">
                      बिना लॉगिन के सभी विज़िटर्स के लिए सक्रिय
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        Mobile Number (दिखाने हेतु)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.support.mobileDisplay}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              mobileDisplay: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        Call Link Number (tel:)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.support.callNumber}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              callNumber: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        WhatsApp Number (कंट्री कोड सहित, बिना +)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.support.whatsappNumber}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              whatsappNumber: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        Gmail / Email Address
                      </label>
                      <input
                        type="email"
                        disabled={!isAdmin}
                        value={settingsDraft.support.email}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              email: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        सहायता समय (Support Hours)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.support.supportHours}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              supportHours: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        सेक्शन शीर्षक
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={settingsDraft.support.headline}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            support: {
                              ...settingsDraft.support,
                              headline: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  {/* Verified Live Link Preview */}
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#D6B26C]/20 bg-[#101E3A] p-3.5 text-xs text-[#DCE2EE]">
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-[#D6B26C]" />
                      <code>{previewSupportLinks.callHref}</code>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <MessageCircle className="h-3.5 w-3.5 text-[#D6B26C]" />
                      <code>{previewSupportLinks.whatsappHref}</code>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-[#D6B26C]" />
                      <code>{previewSupportLinks.emailHref}</code>
                    </span>
                  </div>
                </div>
              </form>
            )}

            {/* 3. FEATURE MANAGEMENT & FUTURE UPDATE SYSTEM */}
            {tab === 'features' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                      फ़ीचर मैनेजमेंट एवं Future Update सिस्टम
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9EB0CE]">
                      पुराने फ़ीचर्स को सुरक्षित रखते हुए किसी भी मॉड्यूल को चालू/बंद, अपडेट या नया आगामी फ़ीचर रजिस्टर करें।
                    </p>
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#D6B26C]/25 bg-[#0B152B] p-1">
                    {(['all', 'stable', 'beta', 'planned', 'deprecated'] as const).map(
                      (stage) => (
                        <button
                          key={stage}
                          type="button"
                          onClick={() => setFeatureFilter(stage)}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                            featureFilter === stage
                              ? 'bg-[#D6B26C] text-[#101E3A]'
                              : 'text-[#DCE2EE] hover:text-[#FBE6B2]'
                          }`}
                        >
                          {stage === 'all' ? 'सभी' : STAGE_STYLES[stage].label}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Add New Future Feature Form */}
                {canManageFeatures && (
                  <form
                    onSubmit={handleAddFeature}
                    className="rounded-2xl border border-[#D6B26C]/30 bg-[#0B152B] p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#FBE6B2]">
                      <Plus className="h-4 w-4 text-[#D6B26C]" />
                      <span>नया Future Feature / मॉड्यूल जोड़ें</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={newFeatKey}
                        onChange={(e) => setNewFeatKey(e.target.value)}
                        placeholder="Key (जैसे: liveStream)"
                        className={inputCls}
                      />
                      <input
                        type="text"
                        required
                        value={newFeatName}
                        onChange={(e) => setNewFeatName(e.target.value)}
                        placeholder="फ़ीचर का नाम"
                        className={inputCls}
                      />
                      <select
                        value={newFeatCategory}
                        onChange={(e) =>
                          setNewFeatCategory(e.target.value as FeatureCategory)
                        }
                        className={inputCls}
                      >
                        <option value="upcoming">Upcoming</option>
                        <option value="core">Core</option>
                        <option value="studio">Studio</option>
                        <option value="guest">Guest</option>
                      </select>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={newFeatStage}
                          onChange={(e) =>
                            setNewFeatStage(e.target.value as FeatureStage)
                          }
                          className={inputCls}
                        >
                          <option value="planned">Planned</option>
                          <option value="beta">Beta</option>
                          <option value="stable">Stable</option>
                          <option value="deprecated">Deprecated</option>
                        </select>
                        <input
                          type="text"
                          value={newFeatVersion}
                          onChange={(e) => setNewFeatVersion(e.target.value)}
                          placeholder="2.2.0"
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={newFeatDesc}
                        onChange={(e) => setNewFeatDesc(e.target.value)}
                        placeholder="संक्षिप्त विवरण (यह फ़ीचर क्या करेगा?)"
                        className={inputCls}
                      />
                      <input
                        type="text"
                        value={newFeatNotes}
                        onChange={(e) => setNewFeatNotes(e.target.value)}
                        placeholder="रोलआउट / अपडेट नोट्स (ऐच्छिक)"
                        className={inputCls}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-[#DCE2EE] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newFeatEnabled}
                          onChange={(e) => setNewFeatEnabled(e.target.checked)}
                          className="h-4 w-4 accent-[#D6B26C]"
                        />
                        <span>तुरंत सक्रिय (Enable) करें</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busyAction === 'add-feature'}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                      >
                        {busyAction === 'add-feature' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        <span>फ़ीचर रजिस्टर करें</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Feature Cards List */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredFeatures.map((feat) => {
                    const st = STAGE_STYLES[feat.stage];
                    const isEditing = editingFeatureKey === feat.key;
                    return (
                      <div
                        key={feat.key}
                        className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}
                                >
                                  {st.label}
                                </span>
                                <span className="font-mono text-[11px] text-[#9EB0CE]">
                                  {feat.key} · v{feat.version}
                                </span>
                              </div>
                              <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                                {feat.name}
                              </h3>
                            </div>

                            <button
                              type="button"
                              disabled={
                                !canManageFeatures ||
                                busyAction === `feat-${feat.key}`
                              }
                              onClick={() => void handleToggleFeature(feat)}
                              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                feat.enabled
                                  ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200 hover:border-emerald-400'
                                  : 'border-[#D6B26C]/25 bg-[#070E1D] text-[#9EB0CE] hover:border-[#D6B26C]'
                              }`}
                            >
                              {busyAction === `feat-${feat.key}`
                                ? '...'
                                : feat.enabled
                                  ? 'ON · सक्रिय'
                                  : 'OFF · बंद'}
                            </button>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2 pt-2 border-t border-[#D6B26C]/15">
                              <input
                                type="text"
                                value={featureEditDraft.name ?? feat.name}
                                onChange={(e) =>
                                  setFeatureEditDraft({
                                    ...featureEditDraft,
                                    name: e.target.value,
                                  })
                                }
                                className={inputCls}
                              />
                              <textarea
                                rows={2}
                                value={featureEditDraft.description ?? feat.description}
                                onChange={(e) =>
                                  setFeatureEditDraft({
                                    ...featureEditDraft,
                                    description: e.target.value,
                                  })
                                }
                                className={inputCls}
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <select
                                  value={featureEditDraft.stage ?? feat.stage}
                                  onChange={(e) =>
                                    setFeatureEditDraft({
                                      ...featureEditDraft,
                                      stage: e.target.value as FeatureStage,
                                    })
                                  }
                                  className={inputCls}
                                >
                                  <option value="stable">Stable</option>
                                  <option value="beta">Beta</option>
                                  <option value="planned">Planned</option>
                                  <option value="deprecated">Deprecated</option>
                                </select>
                                <input
                                  type="text"
                                  value={featureEditDraft.version ?? feat.version}
                                  onChange={(e) =>
                                    setFeatureEditDraft({
                                      ...featureEditDraft,
                                      version: e.target.value,
                                    })
                                  }
                                  placeholder="Version"
                                  className={inputCls}
                                />
                              </div>
                              <input
                                type="text"
                                value={featureEditDraft.rolloutNotes ?? feat.rolloutNotes}
                                onChange={(e) =>
                                  setFeatureEditDraft({
                                    ...featureEditDraft,
                                    rolloutNotes: e.target.value,
                                  })
                                }
                                placeholder="रोलआउट नोट्स"
                                className={inputCls}
                              />
                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingFeatureKey(null)}
                                  className="rounded-lg border border-[#D6B26C]/30 px-3 py-1.5 text-xs text-[#DCE2EE]"
                                >
                                  रद्द करें
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAction === `feat-edit-${feat.key}`}
                                  onClick={() => void handleSaveFeatureEdit(feat.key)}
                                  className="rounded-lg bg-[#D6B26C] px-3.5 py-1.5 text-xs font-semibold text-[#101E3A]"
                                >
                                  सेव करें
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="text-xs leading-relaxed text-[#DCE2EE]/85">
                                {feat.description}
                              </p>
                              {feat.rolloutNotes && (
                                <p className="text-[11px] text-[#9EB0CE]">
                                  नोट: {feat.rolloutNotes}
                                </p>
                              )}
                            </>
                          )}
                        </div>

                        {!isEditing && (
                          <div className="flex items-center justify-between gap-2 border-t border-[#D6B26C]/15 pt-3 text-[11px] text-[#8EA3C4]">
                            <span>
                              {feat.isSystem ? 'कोर सिस्टम मॉड्यूल' : 'कस्टम फ़ीचर'} ·{' '}
                              {formatDateTime(feat.updatedAt)}
                            </span>
                            <div className="flex items-center gap-2">
                              {canManageFeatures && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingFeatureKey(feat.key);
                                    setFeatureEditDraft({
                                      name: feat.name,
                                      description: feat.description,
                                      stage: feat.stage,
                                      version: feat.version,
                                      rolloutNotes: feat.rolloutNotes,
                                    });
                                  }}
                                  className="font-semibold text-[#D6B26C] hover:underline"
                                >
                                  अपडेट
                                </button>
                              )}
                              {isAdmin && !feat.isSystem && (
                                <button
                                  type="button"
                                  disabled={busyAction === `del-feat-${feat.key}`}
                                  onClick={() => void handleDeleteFeature(feat)}
                                  className="text-rose-300 hover:text-rose-200"
                                  aria-label="हटाएं"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. USER & PROJECT MANAGEMENT */}
            {tab === 'users' && (
              <div className="space-y-8">
                {/* Admin / Team Users */}
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                      यूज़र एवं टीम एक्सेस प्रबंधन
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9EB0CE]">
                      केवल अधिकृत Admin / Editor ही वेबसाइट सेटिंग्स व अपडेट नियंत्रित कर सकते हैं।
                    </p>
                  </div>

                  {isAdmin && (
                    <form
                      onSubmit={handleCreateUser}
                      className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-5 space-y-4"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#FBE6B2]">
                        <UserPlus className="h-4 w-4 text-[#D6B26C]" />
                        <span>नया टीम / Admin खाता जोड़ें</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <input
                          type="text"
                          required
                          value={newUserName}
                          onChange={(e) => setNewUserName(e.target.value)}
                          placeholder="पूरा नाम"
                          className={inputCls}
                        />
                        <input
                          type="email"
                          required
                          value={newUserEmail}
                          onChange={(e) => setNewUserEmail(e.target.value)}
                          placeholder="ईमेल पता"
                          className={inputCls}
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={newUserPassword}
                          onChange={(e) => setNewUserPassword(e.target.value)}
                          placeholder="पासवर्ड (8+ अक्षर)"
                          className={inputCls}
                        />
                        <select
                          value={newUserRole}
                          onChange={(e) => setNewUserRole(e.target.value as AdminRole)}
                          className={inputCls}
                        >
                          <option value="editor">Editor (फ़ीचर्स)</option>
                          <option value="viewer">Viewer (केवल देखें)</option>
                          <option value="admin">Admin (पूर्ण प्रबंधन)</option>
                          {isSuperAdmin && (
                            <option value="super_admin">Super Admin</option>
                          )}
                        </select>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busyAction === 'create-user'}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                        >
                          {busyAction === 'create-user' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5" />
                          )}
                          <span>खाता बनाएं</span>
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="border-b border-[#D6B26C]/20 bg-[#101E3A] text-[#D6B26C]">
                        <tr>
                          <th className="px-4 py-3 font-semibold">नाम व ईमेल</th>
                          <th className="px-4 py-3 font-semibold">भूमिका (Role)</th>
                          <th className="px-4 py-3 font-semibold">स्थिति</th>
                          <th className="px-4 py-3 font-semibold">अंतिम लॉगिन</th>
                          <th className="px-4 py-3 font-semibold text-right">कार्रवाई</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D6B26C]/15">
                        {users.map((u) => {
                          const isSelf = u.id === adminUser.id;
                          return (
                            <tr key={u.id}>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#FBE6B2]">
                                  {u.name}{' '}
                                  {isSelf && (
                                    <span className="text-[10px] text-[#D6B26C]">(आप)</span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#9EB0CE]">{u.email}</div>
                              </td>
                              <td className="px-4 py-3">
                                {isAdmin && !u.isEnvControlled ? (
                                  <select
                                    disabled={
                                      busyAction === `usr-${u.id}` ||
                                      (u.role === 'super_admin' && !isSuperAdmin)
                                    }
                                    value={u.role}
                                    onChange={(e) =>
                                      void handleUpdateUser(u.id, {
                                        role: e.target.value as AdminRole,
                                      })
                                    }
                                    className="rounded border border-[#D6B26C]/30 bg-[#070E1D] px-2 py-1 text-xs text-[#FBE6B2]"
                                  >
                                    <option value="viewer">Viewer</option>
                                    <option value="editor">Editor</option>
                                    <option value="admin">Admin</option>
                                    {(isSuperAdmin || u.role === 'super_admin') && (
                                      <option value="super_admin">Super Admin</option>
                                    )}
                                  </select>
                                ) : (
                                  <span className="text-[#FBE6B2]">
                                    {ROLE_LABELS[u.role]}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                    u.active
                                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                                      : 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                                  }`}
                                >
                                  {u.active ? 'सक्रिय' : 'निष्क्रिय'}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-[#9EB0CE] tabular-nums">
                                {formatDateTime(u.lastLoginAt)}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {u.isEnvControlled ? (
                                  <span className="text-[11px] text-[#8EA3C4]">
                                    Env Secrets
                                  </span>
                                ) : (
                                  <div className="inline-flex items-center gap-2">
                                    {isAdmin && !isSelf && (
                                      <button
                                        type="button"
                                        disabled={busyAction === `usr-${u.id}`}
                                        onClick={() =>
                                          void handleUpdateUser(u.id, {
                                            active: !u.active,
                                          })
                                        }
                                        className="rounded border border-[#D6B26C]/35 bg-[#101E3A] px-2.5 py-1 text-[11px] font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                                      >
                                        {u.active ? 'रोकें' : 'सक्रिय करें'}
                                      </button>
                                    )}
                                    {isSuperAdmin && !isSelf && (
                                      confirmDeleteUserId === u.id ? (
                                        <span className="inline-flex items-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => void handleDeleteUser(u.id)}
                                            className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white"
                                          >
                                            हटाएं
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteUserId(null)}
                                            className="rounded border border-[#D6B26C]/30 px-2 py-1 text-[11px] text-[#DCE2EE]"
                                          >
                                            नहीं
                                          </button>
                                        </span>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteUserId(u.id)}
                                          className="rounded p-1 text-rose-300 hover:bg-rose-950/50"
                                          aria-label="खाता हटाएं"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Own Password Change */}
                  {!adminUser.isEnvControlled && (
                    <form
                      onSubmit={handleChangeOwnPassword}
                      className="rounded-2xl border border-[#D6B26C]/20 bg-[#0B152B] p-5 space-y-3"
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-[#FBE6B2]">
                        <KeyRound className="h-4 w-4 text-[#D6B26C]" />
                        <span>अपना पासवर्ड बदलें</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="password"
                          required
                          value={currentPw}
                          onChange={(e) => setCurrentPw(e.target.value)}
                          placeholder="वर्तमान पासवर्ड"
                          className={inputCls}
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={newPw}
                          onChange={(e) => setNewPw(e.target.value)}
                          placeholder="नया पासवर्ड (8+ अक्षर)"
                          className={inputCls}
                        />
                        <button
                          type="submit"
                          disabled={busyAction === 'change-pw'}
                          className="rounded-lg border border-[#D6B26C]/50 bg-[#101E3A] px-4 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] disabled:opacity-60"
                        >
                          {busyAction === 'change-pw'
                            ? 'अपडेट हो रहा है...'
                            : 'पासवर्ड अपडेट करें'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Protected Existing Wedding Projects Directory */}
                <div className="space-y-3">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                      डेटाबेस में सुरक्षित विवाह प्रोजेक्ट्स ({projects.length})
                    </h3>
                    <p className="text-xs text-[#9EB0CE]">
                      पुराना सभी यूज़र और अतिथि RSVP डेटा सुरक्षित है। आप किसी भी प्रोजेक्ट को खोल सकते हैं या नया प्राइवेट एडिट लिंक जारी कर सकते हैं।
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {projects.map((p) => (
                      <div
                        key={p.slug}
                        className="flex flex-col justify-between rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5 space-y-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#D6B26C]">
                            <span className="font-mono">/?wedding={p.slug}</span>
                            <span className="tabular-nums">
                              {p.rsvpCount} RSVP · {p.totalGuests} अतिथि
                            </span>
                          </div>
                          <h4 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                            {p.groomName} &amp; {p.brideName}
                          </h4>
                          <p className="text-xs text-[#9EB0CE]">
                            {p.weddingDateDisplay} · {p.venueName}, {p.venueCity}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-[#D6B26C]/15 pt-3">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(p.slug);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-3 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#D6B26C]" />
                            <span>खोलें</span>
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              disabled={busyAction === `rot-${p.slug}`}
                              onClick={() => void handleRotateProjectKey(p.slug)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3 py-1.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                            >
                              {copiedSlugLink === p.slug ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                                  <span>लिंक कॉपी हुआ</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 text-[#D6B26C]" />
                                  <span>नया एडिट लिंक जारी करें</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. MAINTENANCE MODE */}
            {tab === 'maintenance' && maintenanceDraft && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                      मेंटेनेंस मोड (Maintenance Mode)
                    </h2>
                    <p className="text-xs sm:text-sm text-[#9EB0CE]">
                      अपडेट के दौरान सामान्य विज़िटर्स को प्रोफेशनल मेंटेनेंस संदेश दिखाएं, जबकि लॉगिन Admin पूरी वेबसाइट देख सकता है।
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={busyAction === 'maintenance'}
                      onClick={() =>
                        void handleSaveMaintenance(!maintenanceDraft.enabled)
                      }
                      className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                        maintenanceDraft.enabled
                          ? 'bg-emerald-500 text-[#0A140F] hover:bg-emerald-400'
                          : 'bg-amber-400 text-[#101E3A] hover:bg-amber-300'
                      }`}
                    >
                      <Wrench className="h-4 w-4" />
                      <span>
                        {maintenanceDraft.enabled
                          ? 'Maintenance बंद करें (Live करें)'
                          : 'Maintenance चालू करें'}
                      </span>
                    </button>
                  )}
                </div>

                {maintenanceDraft.enabled && (
                  <div className="flex items-start gap-3 rounded-xl border border-amber-500/45 bg-amber-950/35 p-4 text-xs text-amber-200">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-amber-300" />
                    <div>
                      <p className="font-semibold">
                        Maintenance Mode अभी चालू (ON) है
                      </p>
                      <p className="text-amber-200/85 mt-0.5">
                        सामान्य विज़िटर्स को नीचे दिया गया अपडेट संदेश और Customer Support बटन दिखाई दे रहे हैं।
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-6 space-y-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        शीर्षक (Headline)
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={maintenanceDraft.headline}
                        onChange={(e) =>
                          setMaintenanceDraft({
                            ...maintenanceDraft,
                            headline: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        विस्तृत संदेश (Message)
                      </label>
                      <textarea
                        rows={4}
                        disabled={!isAdmin}
                        value={maintenanceDraft.message}
                        onChange={(e) =>
                          setMaintenanceDraft({
                            ...maintenanceDraft,
                            message: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-[#DCE2EE]">
                        अनुमानित वापसी समय
                      </label>
                      <input
                        type="text"
                        disabled={!isAdmin}
                        value={maintenanceDraft.estimatedReturn}
                        onChange={(e) =>
                          setMaintenanceDraft({
                            ...maintenanceDraft,
                            estimatedReturn: e.target.value,
                          })
                        }
                        placeholder="जैसे: लगभग 30 मिनट में उपलब्ध"
                        className={inputCls}
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-[#DCE2EE] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={maintenanceDraft.showSupportLinks}
                        onChange={(e) =>
                          setMaintenanceDraft({
                            ...maintenanceDraft,
                            showSupportLinks: e.target.checked,
                          })
                        }
                        className="h-4 w-4 accent-[#D6B26C]"
                      />
                      <span>
                        मेंटेनेंस पेज पर Call, WhatsApp और Gmail बटन दिखाएं
                      </span>
                    </label>
                    {isAdmin && (
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={busyAction === 'maintenance'}
                          onClick={() => void handleSaveMaintenance()}
                          className="inline-flex items-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                        >
                          <Save className="h-4 w-4" />
                          <span>संदेश सेव करें</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Mini Live Preview */}
                  <div className="lg:col-span-5 rounded-2xl border border-[#D6B26C]/35 bg-[#101E3A] p-6 text-center flex flex-col items-center justify-center space-y-4">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#D6B26C]">
                      विज़िटर प्रीव्यू
                    </span>
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D6B26C]/45 bg-[#16274B] text-[#D6B26C]">
                      <Wrench className="h-5 w-5" />
                    </div>
                    <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                      {maintenanceDraft.headline}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#DCE2EE]/85">
                      {maintenanceDraft.message}
                    </p>
                    {maintenanceDraft.estimatedReturn && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/25 bg-[#0B152B] px-3 py-1 text-[11px] text-[#FBE6B2]">
                        <Clock className="h-3 w-3 text-[#D6B26C]" />
                        {maintenanceDraft.estimatedReturn}
                      </span>
                    )}
                    {maintenanceDraft.showSupportLinks && (
                      <div className="flex flex-wrap justify-center gap-2 pt-2 text-[11px]">
                        <span className="rounded bg-[#D6B26C] px-2.5 py-1 font-semibold text-[#101E3A]">
                          कॉल: {previewSupportLinks.mobileDisplay}
                        </span>
                        <span className="rounded bg-[#1B3466] px-2.5 py-1 text-[#FBE6B2]">
                          WhatsApp
                        </span>
                        <span className="rounded border border-[#D6B26C]/35 px-2.5 py-1 text-[#FBE6B2]">
                          Gmail
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 6. VERSION HISTORY */}
            {tab === 'versions' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    वर्ज़न हिस्ट्री एवं रिलीज़ प्रबंधन
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    हर बड़े अपडेट को स्नैपशॉट के साथ रिकॉर्ड करें। किसी भी पुराने वर्ज़न पर सुरक्षित कॉन्फ़िग रोलबैक करने से यूज़र का विवाह डेटा कभी नहीं हटता।
                  </p>
                </div>

                {isAdmin && (
                  <form
                    onSubmit={handlePublishVersion}
                    className="rounded-2xl border border-[#D6B26C]/30 bg-[#0B152B] p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#FBE6B2]">
                      <GitBranch className="h-4 w-4 text-[#D6B26C]" />
                      <span>नया वेबसाइट वर्ज़न प्रकाशित करें (स्नैपशॉट सहित)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={relVersion}
                        onChange={(e) => setRelVersion(e.target.value)}
                        placeholder="जैसे: 2.2.0"
                        className={inputCls}
                      />
                      <select
                        value={relType}
                        onChange={(e) => setRelType(e.target.value as ReleaseType)}
                        className={inputCls}
                      >
                        <option value="minor">Minor (नया फ़ीचर)</option>
                        <option value="patch">Patch (सुधार)</option>
                        <option value="major">Major (बड़ा अपडेट)</option>
                        <option value="hotfix">Hotfix (त्वरित सुधार)</option>
                        <option value="config">Config Snapshot</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={relTitle}
                        onChange={(e) => setRelTitle(e.target.value)}
                        placeholder="अपडेट शीर्षक"
                        className={`${inputCls} sm:col-span-2`}
                      />
                    </div>
                    <textarea
                      rows={3}
                      value={relNotes}
                      onChange={(e) => setRelNotes(e.target.value)}
                      placeholder="प्रत्येक बदलाव नई पंक्ति में लिखें..."
                      className={inputCls}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs text-[#DCE2EE] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={relAutoBackup}
                          onChange={(e) => setRelAutoBackup(e.target.checked)}
                          className="h-4 w-4 accent-[#D6B26C]"
                        />
                        <span>साथ में पूर्ण डेटाबेस बैकअप भी ऑटो-सेव करें</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busyAction === 'publish-ver'}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#D6B26C] px-4 py-2 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60"
                      >
                        {busyAction === 'publish-ver' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        <span>वर्ज़न सेव करें</span>
                      </button>
                    </div>
                  </form>
                )}

                <div className="space-y-4">
                  {versions.map((ver) => {
                    const isCurrent = stats?.currentVersion === ver.version;
                    return (
                      <div
                        key={ver.id}
                        className={`rounded-2xl border p-5 space-y-3 ${
                          isCurrent
                            ? 'border-[#D6B26C]/60 bg-[#101E3A]'
                            : 'border-[#D6B26C]/20 bg-[#0B152B]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[#D6B26C]">
                                v{ver.version}
                              </span>
                              <span className="rounded border border-[#D6B26C]/30 bg-[#070E1D] px-2 py-0.5 text-[10px] uppercase text-[#DCE2EE]">
                                {ver.releaseType}
                              </span>
                              {isCurrent && (
                                <span className="rounded border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                  सक्रिय वर्ज़न
                                </span>
                              )}
                            </div>
                            <h3 className="font-display text-2xl font-semibold text-[#FBE6B2]">
                              {ver.title}
                            </h3>
                            <p className="text-[11px] text-[#8EA3C4] tabular-nums">
                              {formatDateTime(ver.createdAt)} · द्वारा: {ver.createdBy}
                            </p>
                          </div>

                          {isAdmin && (
                            confirmRollbackId === ver.id ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/35 p-2 text-xs">
                                <span className="text-amber-200">
                                  सेटिंग्स v{ver.version} पर लौटाएं?
                                </span>
                                <button
                                  type="button"
                                  disabled={busyAction === `rb-${ver.id}`}
                                  onClick={() => void handleRollbackVersion(ver.id)}
                                  className="rounded bg-amber-400 px-2.5 py-1 font-semibold text-[#101E3A]"
                                >
                                  हां, रोलबैक करें
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRollbackId(null)}
                                  className="rounded border border-[#D6B26C]/30 px-2.5 py-1 text-[#DCE2EE]"
                                >
                                  रद्द
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRollbackId(ver.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/35 bg-[#070E1D] px-3 py-1.5 text-xs font-medium text-[#DCE2EE] hover:border-[#D6B26C]"
                              >
                                <RotateCcw className="h-3.5 w-3.5 text-[#D6B26C]" />
                                <span>सेटिंग्स रोलबैक</span>
                              </button>
                            )
                          )}
                        </div>

                        <ul className="list-disc pl-5 space-y-1 text-xs text-[#DCE2EE]/85">
                          {ver.notes.map((n, i) => (
                            <li key={i}>{n}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 7. BACKUP MANAGEMENT */}
            {tab === 'backups' && (
              <div className="space-y-6">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#FBE6B2]">
                    बैकअप मैनेजमेंट (Backup &amp; Restore)
                  </h2>
                  <p className="text-xs sm:text-sm text-[#9EB0CE]">
                    सभी विवाह प्रोजेक्ट्स, अतिथि RSVP, सेटिंग्स और फ़ीचर फ़्लैग्स का सुरक्षित JSON बैकअप बनाएं, डाउनलोड करें या रीस्टोर करें (पासवर्ड हैश कभी डाउनलोड में शामिल नहीं होते)।
                  </p>
                </div>

                {isAdmin && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <form
                      onSubmit={handleCreateBackup}
                      className="lg:col-span-7 flex flex-col sm:flex-row gap-3 rounded-2xl border border-[#D6B26C]/30 bg-[#0B152B] p-5"
                    >
                      <input
                        type="text"
                        value={backupLabel}
                        onChange={(e) => setBackupLabel(e.target.value)}
                        placeholder="बैकअप नाम (जैसे: before-season-update)"
                        className={inputCls}
                      />
                      <button
                        type="submit"
                        disabled={busyAction === 'create-bkp'}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#D6B26C] px-5 py-2.5 text-xs font-semibold text-[#101E3A] hover:bg-[#E5C787] disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {busyAction === 'create-bkp' ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <DatabaseBackup className="h-4 w-4" />
                        )}
                        <span>नया बैकअप बनाएं</span>
                      </button>
                    </form>

                    <div className="lg:col-span-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D6B26C]/25 bg-[#0B152B] p-5">
                      <input
                        ref={importInputRef}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={handleImportBackupFile}
                      />
                      <select
                        value={importScope}
                        onChange={(e) =>
                          setImportScope(
                            e.target.value as 'all' | 'config_only' | 'projects_only'
                          )
                        }
                        className="rounded-lg border border-[#D6B26C]/30 bg-[#070E1D] px-3 py-2 text-xs text-[#FBE6B2]"
                      >
                        <option value="config_only">केवल सेटिंग्स व फ़ीचर्स</option>
                        <option value="projects_only">केवल विवाह प्रोजेक्ट्स</option>
                        <option value="all">पूरा डेटा रीस्टोर</option>
                      </select>
                      <button
                        type="button"
                        disabled={busyAction === 'import-bkp'}
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/45 bg-[#101E3A] px-3.5 py-2 text-xs font-semibold text-[#FBE6B2] hover:border-[#D6B26C] disabled:opacity-60"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#D6B26C]" />
                        <span>JSON आयात करें</span>
                      </button>
                    </div>
                  </div>
                )}

                {restoreConfirm && (
                  <div className="rounded-2xl border border-amber-500/50 bg-amber-950/35 p-5 space-y-3">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs">
                        <p className="font-semibold text-amber-200">
                          रीस्टोर की पुष्टि करें: {restoreConfirm.fileName}
                        </p>
                        <p className="text-amber-100/85">
                          रीस्टोर से पहले वर्तमान लाइव डेटा का एक ऑटो-सुरक्षा बैकअप (<code>auto-pre-restore</code>) स्वतः बनाया जाएगा।
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={restoreConfirm.scope}
                        onChange={(e) =>
                          setRestoreConfirm({
                            ...restoreConfirm,
                            scope: e.target.value as
                              | 'all'
                              | 'config_only'
                              | 'projects_only',
                          })
                        }
                        className="rounded-lg border border-amber-500/40 bg-[#070E1D] px-3 py-1.5 text-xs text-[#FBE6B2]"
                      >
                        <option value="config_only">
                          केवल सेटिंग्स व फ़ीचर्स (प्रोजेक्ट्स सुरक्षित)
                        </option>
                        <option value="projects_only">केवल विवाह प्रोजेक्ट्स</option>
                        <option value="all">पूरा बैकअप (प्रोजेक्ट्स + सेटिंग्स)</option>
                      </select>
                      <button
                        type="button"
                        disabled={busyAction === `res-${restoreConfirm.fileName}`}
                        onClick={() => void handleRestoreBackup()}
                        className="rounded-lg bg-amber-400 px-4 py-1.5 text-xs font-semibold text-[#101E3A] hover:bg-amber-300 disabled:opacity-60"
                      >
                        हां, सुरक्षित रीस्टोर करें
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestoreConfirm(null)}
                        className="rounded-lg border border-[#D6B26C]/35 px-3 py-1.5 text-xs text-[#DCE2EE]"
                      >
                        रद्द करें
                      </button>
                    </div>
                  </div>
                )}

                {backups.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#D6B26C]/30 bg-[#0B152B] p-10 text-center space-y-2">
                    <p className="font-display text-2xl text-[#FBE6B2]">
                      अभी कोई बैकअप फ़ाइल नहीं है
                    </p>
                    <p className="text-xs text-[#9EB0CE]">
                      किसी भी बड़े अपडेट से पहले ऊपर "नया बैकअप बनाएं" बटन पर क्लिक करके सुरक्षित स्नैपशॉट सेव करें।
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {backups.map((b) => (
                      <div
                        key={b.fileName}
                        className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-[#D6B26C]/25 bg-[#101E3A] p-5"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-xl font-semibold text-[#FBE6B2]">
                              {b.label}
                            </h3>
                            <span className="rounded border border-[#D6B26C]/30 bg-[#070E1D] px-2 py-0.5 font-mono text-[10px] text-[#D6B26C]">
                              v{b.appVersion}
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-[#8EA3C4] truncate">
                            {b.fileName}
                          </p>
                          <p className="text-xs text-[#9EB0CE] tabular-nums">
                            {formatDateTime(b.createdAt)} · {b.projectsCount} प्रोजेक्ट्स ·{' '}
                            {b.rsvpCount} RSVP · {formatBytes(b.sizeBytes)} · द्वारा:{' '}
                            {b.createdBy}
                          </p>
                        </div>

                        {isAdmin && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyAction === `dl-${b.fileName}`}
                              onClick={() => void handleDownloadBackup(b.fileName)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6B26C]/40 bg-[#0B152B] px-3 py-1.5 text-xs font-medium text-[#FBE6B2] hover:border-[#D6B26C]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#D6B26C]" />
                              <span>डाउनलोड</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setRestoreConfirm({
                                  fileName: b.fileName,
                                  scope: 'config_only',
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs font-medium text-amber-200 hover:border-amber-400"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>रीस्टोर</span>
                            </button>

                            {confirmDeleteBackup === b.fileName ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyAction === `del-bkp-${b.fileName}`}
                                  onClick={() => void handleDeleteBackup(b.fileName)}
                                  className="rounded bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                                >
                                  हटाएं
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBackup(null)}
                                  className="rounded border border-[#D6B26C]/30 px-2 py-1.5 text-xs text-[#DCE2EE]"
                                >
                                  नहीं
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBackup(b.fileName)}
                                className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:border-rose-400"
                                aria-label="बैकअप हटाएं"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
