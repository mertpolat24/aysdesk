import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownRight,
  Download,
  Eye,
  EyeOff,
  Folder,
  FolderPlus,
  KeyRound,
  Link2,
  LogOut,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Webhook,
  X,
} from 'lucide-react';

interface ProUserInfo {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: 'owner' | 'admin' | 'agent';
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

interface ProOrgInfo {
  id: string;
  name: string;
  slug: string;
}

interface ProDeviceItem {
  id: string;
  folderId: string;
  aysDeskId: string;
  machineAlias: string;
  machineName?: string | null;
  windowsUser?: string | null;
  appVersion?: string | null;
  hasPassword?: boolean;
  unattendedPassword?: string | null;
  notes?: string | null;
  online: boolean;
  lastEnrolledAt?: string | null;
  lastConnectedAt?: string | null;
}

interface ProFolderItem {
  id: string;
  parentId?: string | null;
  name: string;
  externalId?: string | null;
  externalCode?: string | null;
  devices: ProDeviceItem[];
}

interface ProEnrollLinkItem {
  code: string;
  folderId: string;
  customerName: string;
  machineAlias: string;
  downloadUrl: string;
  expiresAt: string;
  usedAt?: string | null;
  enrolledAysDeskId?: string | null;
  createdAt: string;
}

interface ProIntegrationInfo {
  organizationId: string;
  name: string;
  apiKey: string;
  webhookUrl: string;
  webhookSecret: string;
}

interface ProSession {
  token: string;
  user: ProUserInfo;
  organization: ProOrgInfo;
}

const SESSION_KEY = 'aysdesk_pro_session_v1';

function loadProSession(): ProSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProSession>;
    if (parsed?.token && parsed?.user && parsed?.organization) {
      return parsed as ProSession;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveProSession(s: ProSession | null): void {
  try {
    if (!s) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    window.dispatchEvent(new CustomEvent('ays:pro-session-changed', { detail: s }));
  } catch {
    // ignore
  }
}

function formatCode(id: string): string {
  const d = (id || '').replace(/\D/g, '');
  return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)}` : id;
}

interface ProWorkspacePageProps {
  apiBaseUrl?: string;
  latestVersion?: string;
  isDesktopPro?: boolean;
  onConnect: (aysDeskId: string, password?: string, label?: string) => void;
}

type ProSection = 'devices' | 'links' | 'team' | 'integration';

export const ProWorkspacePage: React.FC<ProWorkspacePageProps> = ({
  apiBaseUrl = '',
  latestVersion,
  isDesktopPro = false,
  onConnect,
}) => {
  const api = apiBaseUrl
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/+$/, '');
  const [session, setSession] = useState<ProSession | null>(() => loadProSession());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [section, setSection] = useState<ProSection>('devices');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [folders, setFolders] = useState<ProFolderItem[]>([]);
  const [recentLinks, setRecentLinks] = useState<ProEnrollLinkItem[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loadingWs, setLoadingWs] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Yeni klasör / alt klasör / cihaz / link formları
  const [newFolderName, setNewFolderName] = useState('');
  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({});
  const [subFolderParentId, setSubFolderParentId] = useState<string | null>(null);
  const [subFolderName, setSubFolderName] = useState('');
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [devAysId, setDevAysId] = useState('');
  const [devAlias, setDevAlias] = useState('');
  const [devPass, setDevPass] = useState('');
  const [devNotes, setDevNotes] = useState('');

  const [editDeviceModal, setEditDeviceModal] = useState<{
    id: string;
    folderId: string;
    aysDeskId: string;
    machineAlias: string;
    unattendedPassword: string;
    updatePassword: boolean;
    notes: string;
  } | null>(null);
  const [revealedDeviceIds, setRevealedDeviceIds] = useState<Record<string, boolean>>({});
  const [connectPromptDevice, setConnectPromptDevice] = useState<{
    device: ProDeviceItem;
    folderName: string;
  } | null>(null);

  const [linkCustomerName, setLinkCustomerName] = useState('');
  const [linkFolderId, setLinkFolderId] = useState('');
  const [linkAlias, setLinkAlias] = useState('');
  const [linkPass, setLinkPass] = useState('');
  const [createdLinkUrl, setCreatedLinkUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Ekip yönetimi
  const [users, setUsers] = useState<ProUserInfo[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserRole, setNewUserRole] = useState<'agent' | 'admin'>('agent');
  const [teamError, setTeamError] = useState<string | null>(null);
  const [resetPassUserId, setResetPassUserId] = useState<string | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  // Entegrasyon
  const [integration, setIntegration] = useState<ProIntegrationInfo | null>(null);
  const [editWebhookUrl, setEditWebhookUrl] = useState('');
  const [editWebhookSecret, setEditWebhookSecret] = useState('');
  const [testingIntegration, setTestingIntegration] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; status?: number; latencyMs?: number } | null>(null);

  const isAdmin = session?.user.role === 'owner' || session?.user.role === 'admin';

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify('Panoya kopyalandı.');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const authHeaders = (tok?: string): Record<string, string> => ({
    Authorization: `Bearer ${tok || session?.token || ''}`,
    'Content-Type': 'application/json',
  });

  const loadWorkspace = async (active: ProSession, silent = false) => {
    if (!silent) setLoadingWs(true);
    try {
      const res = await fetch(`${api}/api/pro/workspace`, { headers: authHeaders(active.token) });
      if (res.status === 401) {
        saveProSession(null);
        setSession(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        folders: ProFolderItem[];
        recentLinks: ProEnrollLinkItem[];
      };
      setFolders(data.folders || []);
      setRecentLinks(data.recentLinks || []);
      if ((data.folders || []).length > 0 && !selectedFolderId) {
        setSelectedFolderId(data.folders[0].id);
      }
    } finally {
      if (!silent) setLoadingWs(false);
    }
  };

  const loadTeam = async (active: ProSession) => {
    const res = await fetch(`${api}/api/pro/users`, { headers: authHeaders(active.token) });
    if (res.ok) {
      const data = (await res.json()) as { users: ProUserInfo[] };
      setUsers(data.users || []);
    }
  };

  const loadIntegration = async (active: ProSession) => {
    const res = await fetch(`${api}/api/pro/org/integration`, { headers: authHeaders(active.token) });
    if (res.ok) {
      const data = (await res.json()) as ProIntegrationInfo;
      setIntegration(data);
      setEditWebhookUrl(data.webhookUrl || '');
      setEditWebhookSecret(data.webhookSecret || '');
    }
  };

  useEffect(() => {
    if (!session) return;
    if (isDesktopPro && !api) return;
    loadWorkspace(session);
    if (isAdmin) {
      loadTeam(session);
      loadIntegration(session);
    }

    const applyPeerStatus = (aysDeskId?: string, online?: boolean) => {
      if (!aysDeskId || typeof online !== 'boolean') return;
      setFolders((prev) =>
        prev.map((f) => {
          if (!f.devices.some((d) => d.aysDeskId === aysDeskId)) return f;
          return {
            ...f,
            devices: f.devices.map((d) =>
              d.aysDeskId === aysDeskId ? { ...d, online } : d,
            ),
          };
        }),
      );
    };

    if (isDesktopPro) {
      // Masaüstü Pro: ayrı bağlantı açmadan mevcut tek WebSocket kanalından anlık olayları dinler (sıfır polling)
      const onPeerStatus = (ev: Event) => {
        const d = (ev as CustomEvent<{ aysDeskId?: string; online?: boolean }>).detail;
        applyPeerStatus(d?.aysDeskId, d?.online);
      };
      const onWorkspaceChanged = () => {
        void loadWorkspace(session, true);
      };
      const onWsSync = () => {
        void loadWorkspace(session, true);
      };
      window.addEventListener('ays:pro-peer-status', onPeerStatus);
      window.addEventListener('ays:pro-workspace-changed', onWorkspaceChanged);
      window.addEventListener('ays:pro-ws-sync', onWsSync);
      return () => {
        window.removeEventListener('ays:pro-peer-status', onPeerStatus);
        window.removeEventListener('ays:pro-workspace-changed', onWorkspaceChanged);
        window.removeEventListener('ays:pro-ws-sync', onWsSync);
      };
    }

    // Web Pro: SSE kanalı (yeniden bağlandığında kaçırılan olaylar için tek seferlik tazeleme)
    let es: EventSource | null = null;
    let connectedOnce = false;
    try {
      const sseUrl = `${api}/api/pro/events?token=${encodeURIComponent(session.token)}`;
      es = new EventSource(sseUrl);
      es.addEventListener('ready', () => {
        if (connectedOnce) {
          void loadWorkspace(session, true);
        }
        connectedOnce = true;
      });
      es.addEventListener('peer-status', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as { aysDeskId?: string; online?: boolean };
          applyPeerStatus(data.aysDeskId, data.online);
        } catch {
          // ignore malformed event
        }
      });
      es.addEventListener('workspace-changed', () => {
        void loadWorkspace(session, true);
      });
    } catch {
      // EventSource desteklenmiyorsa manuel Yenile çalışmaya devam eder
    }

    return () => {
      es?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token, api]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!email.trim() || !password) {
      setLoginError('E-posta ve şifre zorunludur.');
      return;
    }
    setLoginLoading(true);
    try {
      const res = await fetch(`${api}/api/pro/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<ProSession> & { error?: string };
      if (!res.ok || !data.token || !data.user || !data.organization) {
        setLoginError(data.error || 'Giriş başarısız.');
        return;
      }
      const next: ProSession = {
        token: data.token,
        user: data.user,
        organization: data.organization,
      };
      saveProSession(next);
      setSession(next);
      setPassword('');
    } catch {
      setLoginError('AysDesk Professional sunucusuna ulaşılamadı.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = () => {
    saveProSession(null);
    setSession(null);
    setFolders([]);
    setRecentLinks([]);
    setUsers([]);
    setIntegration(null);
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !newFolderName.trim()) return;
    const res = await fetch(`${api}/api/pro/folders`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name: newFolderName.trim(), parentId: null }),
    });
    if (res.ok) {
      const created = (await res.json()) as { id: string };
      setNewFolderName('');
      await loadWorkspace(session);
      setSelectedFolderId(created.id);
      notify('Müşteri klasörü eklendi.');
    }
  };

  const handleCreateSubFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !subFolderParentId || !subFolderName.trim()) return;
    const res = await fetch(`${api}/api/pro/folders`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ name: subFolderName.trim(), parentId: subFolderParentId }),
    });
    if (res.ok) {
      const created = (await res.json()) as { id: string };
      setSubFolderName('');
      setSubFolderParentId(null);
      setExpandedFolderIds((prev) => ({ ...prev, [subFolderParentId]: true }));
      await loadWorkspace(session);
      setSelectedFolderId(created.id);
      notify('Alt klasör eklendi.');
    }
  };

  const handleAddDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !selectedFolderId) return;
    const res = await fetch(`${api}/api/pro/devices`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        folderId: selectedFolderId,
        aysDeskId: devAysId,
        machineAlias: devAlias,
        unattendedPassword: devPass || undefined,
        notes: devNotes || undefined,
      }),
    });
    if (res.ok) {
      setDevAysId('');
      setDevAlias('');
      setDevPass('');
      setDevNotes('');
      setShowAddDevice(false);
      await loadWorkspace(session);
      notify('Cihaz kaydedildi.');
    }
  };

  const handleDeleteFolder = async (folder: ProFolderItem) => {
    if (!session) return;
    if (!window.confirm(`"${folder.name}" klasörünü ve içindeki ${folder.devices.length} cihazı silmek istediğinize emin misiniz?`)) {
      return;
    }
    const res = await fetch(`${api}/api/pro/folders/${folder.id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      if (selectedFolderId === folder.id) setSelectedFolderId(null);
      await loadWorkspace(session);
      notify('Klasör silindi.');
    }
  };

  const handleDeleteDevice = async (deviceId: string) => {
    if (!session) return;
    if (!window.confirm('Bu cihaz bağlantısını silmek istediğinize emin misiniz?')) return;
    const res = await fetch(`${api}/api/pro/devices/${deviceId}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      await loadWorkspace(session);
      notify('Cihaz silindi.');
    }
  };

  const handleSaveDeviceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !editDeviceModal) return;
    const res = await fetch(`${api}/api/pro/devices/${editDeviceModal.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        folderId: editDeviceModal.folderId,
        aysDeskId: editDeviceModal.aysDeskId,
        machineAlias: editDeviceModal.machineAlias,
        notes: editDeviceModal.notes,
        unattendedPassword: isAdmin ? editDeviceModal.unattendedPassword : undefined,
        updatePassword: isAdmin ? editDeviceModal.updatePassword : false,
      }),
    });
    if (res.ok) {
      setEditDeviceModal(null);
      await loadWorkspace(session, true);
      notify('Cihaz bilgileri güncellendi.');
    }
  };

  const handleDeviceConnectClick = (folderName: string, d: ProDeviceItem) => {
    // Kayıtlı şifrelerle yalnızca Admin bağlanabilir; şifreli cihazda Admin'e seçim sunulur
    if (isAdmin && (d.hasPassword || d.unattendedPassword) && d.unattendedPassword) {
      setConnectPromptDevice({ device: d, folderName });
      return;
    }
    onConnect(d.aysDeskId, undefined, `${folderName} — ${d.machineAlias}`);
  };

  const handleDeleteLink = async (code: string) => {
    if (!session) return;
    const res = await fetch(`${api}/api/pro/enroll-links/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      await loadWorkspace(session);
      notify('İndirme linki silindi.');
    }
  };

  const handleChangeUserPassword = async (userId: string) => {
    if (!session) return;
    if (resetPassValue.trim().length < 6) {
      setTeamError('Yeni şifre en az 6 karakter olmalıdır.');
      return;
    }
    setTeamError(null);
    const res = await fetch(`${api}/api/pro/users/${userId}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ password: resetPassValue.trim() }),
    });
    if (res.ok) {
      setResetPassUserId(null);
      setResetPassValue('');
      notify('Kullanıcı şifresi güncellendi.');
    } else {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      setTeamError(d.error || 'Şifre güncellenemedi.');
    }
  };

  const handleTestIntegration = async () => {
    if (!session) return;
    setTestingIntegration(true);
    setTestResult(null);
    try {
      const res = await fetch(`${api}/api/pro/org/integration/test`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          webhookUrl: editWebhookUrl,
          webhookSecret: editWebhookSecret,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        status?: number;
        latencyMs?: number;
      };
      setTestResult({
        ok: Boolean(data.ok),
        message: data.message || (res.ok ? 'Bağlantı başarılı.' : 'Bağlantı testi başarısız.'),
        status: data.status,
        latencyMs: data.latencyMs,
      });
    } catch {
      setTestResult({ ok: false, message: 'AysDesk sunucusuna ulaşılamadı.' });
    } finally {
      setTestingIntegration(false);
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !linkAlias.trim()) return;
    const res = await fetch(`${api}/api/pro/enroll-links`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        folderId: linkFolderId || undefined,
        customerName: linkCustomerName.trim() || undefined,
        machineAlias: linkAlias.trim(),
        presetPassword: linkPass.trim() || undefined,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { downloadUrl: string };
      setCreatedLinkUrl(data.downloadUrl);
      setLinkAlias('');
      setLinkPass('');
      await loadWorkspace(session);
      notify('Müşteri kurulum linki oluşturuldu.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setTeamError(null);
    const res = await fetch(`${api}/api/pro/users`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        email: newUserEmail.trim(),
        fullName: newUserName.trim(),
        password: newUserPass,
        role: newUserRole,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setTeamError(data.error || 'Kullanıcı eklenemedi.');
      return;
    }
    setNewUserEmail('');
    setNewUserName('');
    setNewUserPass('');
    await loadTeam(session);
    notify('Destek personeli hesabı oluşturuldu.');
  };

  const handleToggleUserActive = async (u: ProUserInfo) => {
    if (!session) return;
    const res = await fetch(`${api}/api/pro/users/${u.id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (res.ok) {
      await loadTeam(session);
      notify(u.isActive ? 'Hesap pasife alındı (oturum kapatıldı).' : 'Hesap aktifleştirildi.');
    }
  };

  const handleDeleteUser = async (u: ProUserInfo) => {
    if (!session) return;
    const res = await fetch(`${api}/api/pro/users/${u.id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      await loadTeam(session);
      notify('Hesap silindi.');
    }
  };

  const handleSaveIntegration = async (rotateApiKey = false) => {
    if (!session) return;
    const res = await fetch(`${api}/api/pro/org/integration`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        webhookUrl: editWebhookUrl,
        webhookSecret: editWebhookSecret,
        rotateApiKey,
      }),
    });
    if (res.ok) {
      const updated = (await res.json()) as ProIntegrationInfo;
      setIntegration(updated);
      notify(rotateApiKey ? 'Yeni API anahtarı üretildi.' : 'Entegrasyon ayarları kaydedildi.');
    }
  };

  const filteredFolders = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    if (!q) return folders;
    return folders
      .map((f) => {
        const folderHit =
          f.name.toLocaleLowerCase('tr-TR').includes(q) ||
          (f.externalCode || '').toLocaleLowerCase('tr-TR').includes(q);
        const matchingDevs = f.devices.filter(
          (d) =>
            d.machineAlias.toLocaleLowerCase('tr-TR').includes(q) ||
            d.aysDeskId.includes(q.replace(/\s+/g, '')) ||
            (d.machineName || '').toLocaleLowerCase('tr-TR').includes(q),
        );
        if (folderHit) return f;
        if (matchingDevs.length > 0) return { ...f, devices: matchingDevs };
        return null;
      })
      .filter((x): x is ProFolderItem => x !== null);
  }, [folders, search]);

  const folderChildrenMap = useMemo(() => {
    const map = new Map<string | null, ProFolderItem[]>();
    const validIds = new Set(filteredFolders.map((f) => f.id));
    for (const f of filteredFolders) {
      const key = f.parentId && validIds.has(f.parentId) ? f.parentId : null;
      const list = map.get(key) || [];
      list.push(f);
      map.set(key, list);
    }
    return map;
  }, [filteredFolders]);

  const orderedFolderTree = useMemo(() => {
    const result: Array<{ folder: ProFolderItem; depth: number; childCount: number }> = [];
    const searching = Boolean(search.trim());
    const visit = (parentId: string | null, depth: number) => {
      const items = folderChildrenMap.get(parentId) || [];
      for (const item of items) {
        const children = folderChildrenMap.get(item.id) || [];
        result.push({ folder: item, depth, childCount: children.length });
        if (children.length > 0 && (searching || expandedFolderIds[item.id])) {
          visit(item.id, depth + 1);
        }
      }
    };
    visit(null, 0);
    return result;
  }, [folderChildrenMap, expandedFolderIds, search]);

  const activeFolder =
    filteredFolders.find((f) => f.id === selectedFolderId) || filteredFolders[0] || null;

  const activeFolderBreadcrumb = useMemo(() => {
    if (!activeFolder) return [];
    const byId = new Map(folders.map((f) => [f.id, f]));
    const chain: ProFolderItem[] = [];
    let cur: ProFolderItem | undefined = activeFolder;
    let guard = 0;
    while (cur && guard++ < 8) {
      chain.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  }, [activeFolder, folders]);

  const activeSubFolders = useMemo(
    () => (activeFolder ? folderChildrenMap.get(activeFolder.id) || [] : []),
    [activeFolder, folderChildrenMap],
  );

  const totalDevices = useMemo(
    () => folders.reduce((sum, f) => sum + f.devices.length, 0),
    [folders],
  );
  const totalOnline = useMemo(
    () => folders.reduce((sum, f) => sum + f.devices.filter((d) => d.online).length, 0),
    [folders],
  );

  // =========================================================================
  // GİRİŞ EKRANI (Giriş yapılmadan kullanılamaz — sade, açıklama metinsiz)
  // =========================================================================
  if (!session) {
    return (
      <div className="max-w-md mx-auto py-10 px-4 space-y-5">
        <form
          onSubmit={handleLogin}
          className="rounded-2xl bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/10 p-6 shadow-xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#5856D6]/15 text-[#5856D6] flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                AysDesk Professional
              </h1>
              <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93]">
                Hesap girişi
              </p>
            </div>
          </div>

          {loginError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 px-3 py-2 text-xs">
              {loginError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
              E-posta
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kullanici@firma.com"
              className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2.5 text-sm text-[#1D1D1F] dark:text-[#F5F5F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
              Şifre
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2.5 text-sm text-[#1D1D1F] dark:text-[#F5F5F7]"
            />
          </div>

          <button
            type="submit"
            disabled={loginLoading}
            className="w-full rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white py-2.5 text-sm font-semibold transition disabled:opacity-60"
          >
            {loginLoading ? 'Giriş yapılıyor...' : 'Oturum Aç'}
          </button>
        </form>

        {!isDesktopPro && (
          <div className="text-center">
            <a
              href={`${api}/api/download/pro`}
              className="inline-flex items-center gap-2 rounded-xl bg-black/[0.06] hover:bg-black/10 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-white px-4 py-2 text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>AysDesk Professional İndir</span>
            </a>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // DESTEK KONSOLU (Sol Açılır-Kapanır Navbar + Kompakt Profesyonel Alan)
  // =========================================================================
  const navItems: Array<{
    key: ProSection;
    label: string;
    count?: number;
    icon: React.ReactNode;
    visible: boolean;
  }> = [
    { key: 'devices', label: 'Müşteriler & Cihazlar', count: folders.length, icon: <Monitor className="w-4 h-4 shrink-0" />, visible: true },
    { key: 'links', label: 'İndirme Linkleri', count: recentLinks.length, icon: <Link2 className="w-4 h-4 shrink-0" />, visible: true },
  ];

  return (
    <div className={`flex gap-3 items-stretch w-full ${isDesktopPro ? 'flex-1 min-h-0 h-full' : 'min-h-[600px]'}`}>
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-[#1D1D1F] dark:bg-white text-white dark:text-[#1D1D1F] px-4 py-2.5 text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* Sol Açılır-Kapanır Profesyonel Navbar (Açık & Koyu Tema Uyumlu) */}
      <aside
        className={`shrink-0 rounded-2xl bg-white dark:bg-[#141524] text-[#1D1D1F] dark:text-white border border-black/10 dark:border-white/10 shadow-sm dark:shadow-lg flex flex-col justify-between transition-all duration-200 ${
          sidebarCollapsed ? 'w-14 p-2' : 'w-56 p-3'
        }`}
      >
        <div className="space-y-3">
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} gap-2 pb-2 border-b border-black/10 dark:border-white/10`}>
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 rounded-lg bg-black/[0.05] dark:bg-white/10 flex items-center justify-center p-1.5 shrink-0">
                  <img
                    src={isDesktopPro ? './alaca-logo.svg' : '/alaca-logo.svg'}
                    alt="Alaca"
                    className="h-full w-full object-contain dark:brightness-0 dark:invert"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight truncate">AysDesk Pro</div>
                  <div className="text-[10px] text-[#6E6E73] dark:text-white/60 truncate">{session.organization.name}</div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              title={sidebarCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
              className="p-1.5 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/10 text-[#6E6E73] dark:text-white/75 hover:text-[#1D1D1F] dark:hover:text-white transition"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>

          <nav className="space-y-1">
            {navItems
              .filter((i) => i.visible)
              .map((item) => {
                const active = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={item.label}
                    onClick={() => setSection(item.key)}
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                    } py-2 rounded-xl text-xs font-medium transition ${
                      active
                        ? 'bg-[#5856D6] text-white shadow-sm'
                        : 'text-[#48484A] dark:text-white/75 hover:bg-black/[0.05] dark:hover:bg-white/10 hover:text-[#1D1D1F] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {item.icon}
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && typeof item.count === 'number' && (
                      <span
                        className={`text-[10px] rounded-full px-1.5 py-0.5 tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-black/[0.06] dark:bg-white/15'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="space-y-2 pt-3 border-t border-black/10 dark:border-white/10">
          {/* Gizli Yönetim Menüsü — Yalnızca Yönetici (owner/admin) görebilir */}
          {isAdmin && (
            <div className="space-y-1">
              <button
                type="button"
                title="Yönetim (Sadece Admin)"
                onClick={() => {
                  if (sidebarCollapsed) setSidebarCollapsed(false);
                  setAdminMenuOpen((v) => !v);
                }}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-2'
                } py-1.5 rounded-lg text-[11px] font-medium transition ${
                  section === 'team' || section === 'integration'
                    ? 'bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF]'
                    : 'text-[#6E6E73] dark:text-white/60 hover:bg-black/[0.05] dark:hover:bg-white/10 hover:text-[#1D1D1F] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">Yönetim</span>}
                </span>
                {!sidebarCollapsed &&
                  (adminMenuOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />)}
              </button>

              {adminMenuOpen && !sidebarCollapsed && (
                <div className="pl-2 space-y-1 border-l-2 border-[#5856D6]/25 ml-2">
                  <button
                    type="button"
                    onClick={() => setSection('team')}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[11px] font-medium transition ${
                      section === 'team'
                        ? 'bg-[#5856D6] text-white'
                        : 'text-[#48484A] dark:text-white/75 hover:bg-black/[0.05] dark:hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>Ekip & Hesaplar</span>
                    </span>
                    <span className="text-[10px] opacity-75 tabular-nums">{users.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection('integration')}
                    className={`w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-medium transition ${
                      section === 'integration'
                        ? 'bg-[#5856D6] text-white'
                        : 'text-[#48484A] dark:text-white/75 hover:bg-black/[0.05] dark:hover:bg-white/10'
                    }`}
                  >
                    <Webhook className="w-3.5 h-3.5 shrink-0" />
                    <span>API & Webhook</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {!sidebarCollapsed && (
            <div className="px-1.5 space-y-0.5">
              <div className="text-xs font-semibold truncate">{session.user.fullName}</div>
              <div className="text-[10px] text-[#6E6E73] dark:text-white/60 truncate">{session.user.email}</div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                {totalOnline} çevrimiçi / {totalDevices} cihaz
              </div>
            </div>
          )}

          <div className={`flex ${sidebarCollapsed ? 'flex-col items-center' : 'flex-wrap'} gap-1.5`}>
            <button
              type="button"
              onClick={() => loadWorkspace(session)}
              disabled={loadingWs}
              title="Yenile"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium transition flex-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingWs ? 'animate-spin' : ''}`} />
              {!sidebarCollapsed && <span>Yenile</span>}
            </button>
            {!isDesktopPro && !sidebarCollapsed && (
              <a
                href={`${api}/api/download/pro`}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/10 dark:hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium transition"
                title="AysDesk Professional EXE İndir"
              >
                <Download className="w-3.5 h-3.5" />
                <span>EXE</span>
              </a>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title="Çıkış"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:bg-red-500/20 dark:hover:bg-red-500/30 dark:text-red-200 px-2.5 py-1.5 text-[11px] font-medium transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              {!sidebarCollapsed && <span>Çıkış</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Sağ Ana İçerik Alanı */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-4">

      {/* 1. MÜŞTERİLER & CİHAZLAR */}
      {section === 'devices' && (
        <div className="rounded-2xl bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/10 p-4 flex-1 min-h-0 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#8E8E93] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Müşteri, makine adı veya 9 haneli kod ara..."
                className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] pl-9 pr-3 py-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7]"
              />
            </div>

            <form onSubmit={handleCreateFolder} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Yeni müşteri klasörü..."
                className="rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] w-44"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-black/[0.06] dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 px-3 py-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Ekle</span>
              </button>
            </form>
          </div>

          <div className="grid md:grid-cols-[260px_1fr] xl:grid-cols-[290px_1fr] gap-4 flex-1 min-h-[360px]">
            {/* Sol: Müşteri & Alt Klasör Ağacı (Klasöre girince açılır) */}
            <aside className="md:border-r border-black/10 dark:border-white/10 md:pr-3 space-y-1 overflow-y-auto">
              {orderedFolderTree.length === 0 ? (
                <div className="text-xs text-[#8E8E93] p-3">Henüz müşteri klasörü yok.</div>
              ) : (
                orderedFolderTree.map(({ folder: f, depth, childCount }) => {
                  const active = activeFolder?.id === f.id;
                  const onCount = f.devices.filter((d) => d.online).length;
                  const isExpanded = Boolean(expandedFolderIds[f.id]);
                  return (
                    <div
                      key={f.id}
                      style={{ marginLeft: depth > 0 ? `${Math.min(depth, 4) * 14}px` : undefined }}
                      className={`space-y-1 ${depth > 0 ? 'pl-2 border-l-2 border-[#5856D6]/35' : ''}`}
                    >
                      <div
                        className={`w-full flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 text-xs transition ${
                          active
                            ? 'bg-[#5856D6] text-white font-semibold'
                            : depth > 0
                              ? 'bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7]'
                              : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.06] text-[#1D1D1F] dark:text-[#F5F5F7]'
                        }`}
                      >
                        {childCount > 0 ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedFolderIds((prev) => ({ ...prev, [f.id]: !prev[f.id] }));
                            }}
                            className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/15 shrink-0"
                            title={isExpanded ? 'Alt klasörleri gizle' : 'Alt klasörleri göster'}
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        ) : depth > 0 ? (
                          <CornerDownRight className={`w-3 h-3 shrink-0 ${active ? 'text-white/80' : 'text-[#5856D6]'}`} />
                        ) : (
                          <span className="w-3.5 shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFolderId(f.id);
                            if (childCount > 0) {
                              setExpandedFolderIds((prev) => ({ ...prev, [f.id]: true }));
                            }
                          }}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left py-0.5"
                        >
                          <Folder className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{f.name}</span>
                        </button>
                        <span className={`text-[11px] shrink-0 ${active ? 'text-white/80' : 'text-[#8E8E93]'}`}>
                          {onCount > 0 ? `${onCount}/` : ''}
                          {f.devices.length}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setExpandedFolderIds((prev) => ({ ...prev, [f.id]: true }));
                            setSubFolderParentId(subFolderParentId === f.id ? null : f.id);
                            setSubFolderName('');
                          }}
                          title="Alt Klasör Ekle"
                          className={`p-1 rounded-lg transition shrink-0 ${
                            active
                              ? 'text-white/75 hover:text-white hover:bg-white/15'
                              : 'text-[#8E8E93] hover:text-[#5856D6]'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteFolder(f);
                          }}
                          title="Klasörü Sil"
                          className={`p-1 rounded-lg transition shrink-0 ${
                            active
                              ? 'text-white/75 hover:text-white hover:bg-white/15'
                              : 'text-[#8E8E93] hover:text-red-500'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {subFolderParentId === f.id && (
                        <form
                          onSubmit={handleCreateSubFolder}
                          className="flex items-center gap-1 pl-4 pr-1"
                        >
                          <input
                            autoFocus
                            type="text"
                            value={subFolderName}
                            onChange={(e) => setSubFolderName(e.target.value)}
                            placeholder="Alt klasör adı..."
                            className="flex-1 min-w-0 rounded-lg border border-black/15 dark:border-white/20 bg-white dark:bg-[#1C1C24] px-2 py-1 text-[11px]"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-[#5856D6] text-white px-2 py-1 text-[11px] font-semibold"
                          >
                            Ekle
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })
              )}
            </aside>

            {/* Sağ: Seçili Müşterinin Alt Klasörleri & Makineleri */}
            <div className="space-y-3">
              {activeFolder ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {activeFolderBreadcrumb.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#6E6E73] dark:text-[#8E8E93] mb-0.5">
                          {activeFolderBreadcrumb.map((bc, idx) => (
                            <React.Fragment key={bc.id}>
                              {idx > 0 && <ChevronRight className="w-3 h-3" />}
                              <button
                                type="button"
                                onClick={() => setSelectedFolderId(bc.id)}
                                className="hover:text-[#5856D6] transition"
                              >
                                {bc.name}
                              </button>
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                      <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {activeFolder.name}
                      </h3>
                      {activeFolder.externalCode && (
                        <div className="text-[11px] text-[#8E8E93]">Cari Kodu: {activeFolder.externalCode}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedFolderIds((prev) => ({ ...prev, [activeFolder.id]: true }));
                          setSubFolderParentId(activeFolder.id);
                          setSubFolderName('');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-black/10 dark:border-white/15 px-2.5 py-1.5 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                        <span>Alt Klasör</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowAddDevice((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Cihaz Ekle</span>
                      </button>
                    </div>
                  </div>

                  {activeSubFolders.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                        Alt Klasörler ({activeSubFolders.length})
                      </div>
                      <div className="grid sm:grid-cols-3 gap-2">
                        {activeSubFolders.map((sf) => (
                          <button
                            key={sf.id}
                            type="button"
                            onClick={() => {
                              setExpandedFolderIds((prev) => ({ ...prev, [activeFolder.id]: true, [sf.id]: true }));
                              setSelectedFolderId(sf.id);
                            }}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#5856D6]/25 bg-[#5856D6]/[0.05] hover:bg-[#5856D6]/[0.12] px-3 py-2 text-xs text-left transition"
                          >
                            <span className="flex items-center gap-2 min-w-0 font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              <Folder className="w-3.5 h-3.5 text-[#5856D6] shrink-0" />
                              <span className="truncate">{sf.name}</span>
                            </span>
                            <span className="text-[11px] text-[#6E6E73] dark:text-[#A1A1A6] shrink-0">
                              {sf.devices.length} cihaz
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showAddDevice && (
                    <form
                      onSubmit={handleAddDevice}
                      className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/10 dark:border-white/10 p-3 grid sm:grid-cols-2 gap-2"
                    >
                      <input
                        required
                        value={devAlias}
                        onChange={(e) => setDevAlias(e.target.value)}
                        placeholder="Makine Adı (Örn: Muhasebe PC)"
                        className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        required
                        value={devAysId}
                        onChange={(e) => setDevAysId(e.target.value)}
                        placeholder="9 Haneli AysDesk Kodu"
                        className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={devPass}
                        onChange={(e) => setDevPass(e.target.value)}
                        placeholder="Erişim Şifresi (İsteğe bağlı)"
                        className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={devNotes}
                        onChange={(e) => setDevNotes(e.target.value)}
                        placeholder="Not (İsteğe bağlı)"
                        className="rounded-lg border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-2.5 py-1.5 text-xs"
                      />
                      <div className="sm:col-span-2 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddDevice(false)}
                          className="rounded-lg px-3 py-1 text-xs text-[#8E8E93]"
                        >
                          Vazgeç
                        </button>
                        <button
                          type="submit"
                          className="rounded-lg bg-[#5856D6] text-white px-3 py-1 text-xs font-semibold"
                        >
                          Kaydet
                        </button>
                      </div>
                    </form>
                  )}

                  {activeFolder.devices.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-black/15 dark:border-white/15 p-6 text-center text-xs text-[#8E8E93]">
                      Bu klasörde henüz kayıtlı cihaz yok.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {activeFolder.devices.map((d) => {
                        const isRevealed = Boolean(revealedDeviceIds[d.id]);
                        const hasPass = Boolean(d.hasPassword || d.unattendedPassword);
                        return (
                        <div
                          key={d.id}
                          className="rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.025] hover:bg-black/[0.035] dark:hover:bg-white/[0.05] px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold shrink-0 border ${
                                d.online
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                  : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  d.online ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span>{d.online ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                                  {d.machineAlias}
                                </span>
                                {hasPass && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-semibold shrink-0">
                                    <KeyRound className="w-2.5 h-2.5" />
                                    <span>
                                      {isAdmin && isRevealed && d.unattendedPassword
                                        ? d.unattendedPassword
                                        : 'Şifreli'}
                                    </span>
                                    {isAdmin && d.unattendedPassword && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setRevealedDeviceIds((prev) => ({
                                            ...prev,
                                            [d.id]: !prev[d.id],
                                          }))
                                        }
                                        title={isRevealed ? 'Şifreyi gizle' : 'Şifreyi göster'}
                                        className="ml-0.5 hover:opacity-75"
                                      >
                                        {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                      </button>
                                    )}
                                  </span>
                                )}
                              </div>
                              {(d.machineName || d.windowsUser) && (
                                <div className="text-[11px] text-[#6E6E73] dark:text-[#8E8E93] truncate">
                                  {d.machineName} {d.windowsUser ? `(${d.windowsUser})` : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 ml-auto">
                            <span className="text-xs font-mono font-semibold text-[#48484A] dark:text-[#D1D1D6] bg-black/[0.04] dark:bg-white/[0.06] rounded-lg px-2.5 py-1 tabular-nums">
                              {formatCode(d.aysDeskId)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeviceConnectClick(activeFolder.name, d)}
                              className="rounded-lg bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-3.5 py-1.5 text-xs font-semibold transition"
                            >
                              Bağlan
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditDeviceModal({
                                  id: d.id,
                                  folderId: d.folderId,
                                  aysDeskId: d.aysDeskId,
                                  machineAlias: d.machineAlias,
                                  unattendedPassword: d.unattendedPassword || '',
                                  updatePassword: false,
                                  notes: d.notes || '',
                                })
                              }
                              title="Düzenle"
                              className="p-1.5 rounded-lg text-[#8E8E93] hover:text-[#5856D6] hover:bg-[#5856D6]/10 transition"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDevice(d.id)}
                              title="Sil"
                              className="p-1.5 rounded-lg text-[#8E8E93] hover:text-red-500 hover:bg-red-500/10 transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-xs text-[#8E8E93] p-6 text-center">
                  Görüntülemek için soldan bir müşteri klasörü seçin.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. İNDİRME LİNKLERİ */}
      {section === 'links' && (
        <div className="rounded-2xl bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/10 p-5 space-y-5">
          <form onSubmit={handleCreateLink} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Mevcut Müşteri Klasörü
              </label>
              <select
                value={linkFolderId}
                onChange={(e) => setLinkFolderId(e.target.value)}
                className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
              >
                <option value="">-- Yeni Müşteri Adı Gir --</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            {!linkFolderId && (
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                  Müşteri Adı
                </label>
                <input
                  required
                  value={linkCustomerName}
                  onChange={(e) => setLinkCustomerName(e.target.value)}
                  placeholder="Örn: ABC Gıda Ltd."
                  className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Makine Adı *
              </label>
              <input
                required
                value={linkAlias}
                onChange={(e) => setLinkAlias(e.target.value)}
                placeholder="Örn: Ana Sunucu"
                className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Otomatik Şifre (Opsiyonel)
              </label>
              <input
                value={linkPass}
                onChange={(e) => setLinkPass(e.target.value)}
                placeholder="Boş bırakılabilir"
                className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-4 py-2 text-xs font-semibold"
            >
              Link Oluştur
            </button>
          </form>

          {createdLinkUrl && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 flex items-center justify-between gap-2">
              <code className="text-xs text-emerald-700 dark:text-emerald-300 truncate">{createdLinkUrl}</code>
              <button
                type="button"
                onClick={() => copyText('created-link', createdLinkUrl)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-3 py-1 text-xs font-semibold shrink-0"
              >
                {copiedKey === 'created-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Kopyala</span>
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-black/10 dark:border-white/10 text-left text-[#8E8E93]">
                  <th className="py-2 pr-3">Kod</th>
                  <th className="py-2 pr-3">Müşteri</th>
                  <th className="py-2 pr-3">Makine</th>
                  <th className="py-2 pr-3">Durum</th>
                  <th className="py-2 text-right">Link</th>
                </tr>
              </thead>
              <tbody>
                {recentLinks.map((l) => (
                  <tr key={l.code} className="border-b border-black/[0.05] dark:border-white/[0.06]">
                    <td className="py-2 pr-3 font-mono font-semibold">{l.code}</td>
                    <td className="py-2 pr-3">{l.customerName}</td>
                    <td className="py-2 pr-3">{l.machineAlias}</td>
                    <td className="py-2 pr-3">
                      {l.usedAt ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          Kayıtlı ({formatCode(l.enrolledAysDeskId || '')})
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">Bekliyor</span>
                      )}
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(l.code, l.downloadUrl)}
                          className="inline-flex items-center gap-1 rounded-lg border border-black/10 dark:border-white/15 px-2.5 py-1 text-[11px]"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Kopyala</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLink(l.code)}
                          title="Linki Sil"
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 px-2 py-1 text-[11px]"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. EKİP & HESAPLAR (Admin/Owner) */}
      {section === 'team' && isAdmin && (
        <div className="rounded-2xl bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/10 p-5 space-y-5">
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">Kullanıcı Hesapları</h3>
          </div>

          {teamError && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/25 text-red-600 dark:text-red-400 px-3 py-2 text-xs">
              {teamError}
            </div>
          )}

          <form onSubmit={handleCreateUser} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
            <input
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="Ad Soyad"
              className="rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
            />
            <input
              required
              type="email"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="E-posta"
              className="rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
            />
            <input
              required
              type="password"
              minLength={6}
              value={newUserPass}
              onChange={(e) => setNewUserPass(e.target.value)}
              placeholder="Şifre (en az 6 karakter)"
              className="rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
            />
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as 'agent' | 'admin')}
              className="rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
            >
              <option value="agent">Kullanıcı</option>
              <option value="admin">Yönetici (Admin)</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-3 py-2 text-xs font-semibold"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Hesap Oluştur</span>
            </button>
          </form>

          <div className="space-y-2">
            {users.map((u) => (
              <div
                key={u.id}
                className="rounded-xl border border-black/10 dark:border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {u.fullName}{' '}
                    <span className="rounded-full bg-[#5856D6]/15 text-[#5856D6] dark:text-[#A5A4FF] px-2 py-0.5 text-[10px] ml-1">
                      {u.role === 'owner' ? 'Sahip' : u.role === 'admin' ? 'Yönetici' : 'Kullanıcı'}
                    </span>
                    {!u.isActive && (
                      <span className="rounded-full bg-red-500/15 text-red-500 px-2 py-0.5 text-[10px] ml-1">
                        Pasif
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#8E8E93]">{u.email}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {resetPassUserId === u.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="password"
                        minLength={6}
                        value={resetPassValue}
                        onChange={(e) => setResetPassValue(e.target.value)}
                        placeholder="Yeni şifre (6+)"
                        className="rounded-lg border border-black/15 dark:border-white/20 bg-white dark:bg-[#1C1C24] px-2.5 py-1 text-[11px] w-36"
                      />
                      <button
                        type="button"
                        onClick={() => handleChangeUserPassword(u.id)}
                        className="rounded-lg bg-[#5856D6] text-white px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Kaydet
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetPassUserId(null);
                          setResetPassValue('');
                        }}
                        className="rounded-lg px-2 py-1 text-[11px] text-[#8E8E93]"
                      >
                        İptal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setResetPassUserId(u.id);
                        setResetPassValue('');
                      }}
                      className="rounded-lg border border-black/10 dark:border-white/15 px-2.5 py-1 text-[11px]"
                    >
                      Şifre Değiştir
                    </button>
                  )}
                  {u.role !== 'owner' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleUserActive(u)}
                        className="rounded-lg border border-black/10 dark:border-white/15 px-2.5 py-1 text-[11px]"
                      >
                        {u.isActive ? 'Pasife Al' : 'Aktifleştir'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u)}
                        className="rounded-lg border border-red-500/30 text-red-500 px-2.5 py-1 text-[11px]"
                      >
                        Sil
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. API & WEBHOOK (ERP Entegrasyonu — ServiceConfiguration için) */}
      {section === 'integration' && isAdmin && integration && (
        <div className="rounded-2xl bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/10 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Harici Sistem (ERP / CRM) Entegrasyonu
            </h3>
            <p className="text-xs text-[#6E6E73] dark:text-[#8E8E93]">
              Bu bilgileri ERP sisteminizdeki <strong>ServiceConfiguration → AysDesk</strong> alanına girerek müşteri linki üretme ve otomatik cihaz kaydını bağlayabilirsiniz.
            </p>
          </div>

          <div className="space-y-3 max-w-xl">
            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                API Anahtarı (X-AysDesk-Key)
              </label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={integration.apiKey}
                  className="flex-1 rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => copyText('apikey', integration.apiKey)}
                  className="rounded-xl border border-black/10 dark:border-white/15 px-3 py-2 text-xs"
                >
                  Kopyala
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveIntegration(true)}
                  className="rounded-xl border border-amber-500/40 text-amber-600 dark:text-amber-400 px-3 py-2 text-xs"
                >
                  Yenile
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Varsayılan Webhook URL (İsteğe Bağlı)
              </label>
              <input
                value={editWebhookUrl}
                onChange={(e) => setEditWebhookUrl(e.target.value)}
                placeholder="https://erp.firmaniz.com/api/v1/CustomerManagement/CustomerRemoteConnections/complete-enrollment"
                className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Webhook Gizli Anahtarı (X-AysDesk-Integration-Key)
              </label>
              <div className="flex gap-2">
                <input
                  value={editWebhookSecret}
                  onChange={(e) => setEditWebhookSecret(e.target.value)}
                  className="flex-1 rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1C1C24] px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => copyText('whsecret', editWebhookSecret)}
                  className="rounded-xl border border-black/10 dark:border-white/15 px-3 py-2 text-xs"
                >
                  Kopyala
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveIntegration(false)}
                className="rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-4 py-2 text-xs font-semibold"
              >
                Entegrasyon Ayarlarını Kaydet
              </button>
              <button
                type="button"
                onClick={handleTestIntegration}
                disabled={testingIntegration}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#5856D6]/40 text-[#5856D6] dark:text-[#A5A4FF] hover:bg-[#5856D6]/10 px-4 py-2 text-xs font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingIntegration ? 'animate-spin' : ''}`} />
                <span>{testingIntegration ? 'Test ediliyor...' : 'Bağlantıyı Test Et'}</span>
              </button>
            </div>

      {testResult && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  testResult.ok
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400'
                }`}
              >
                <strong>{testResult.ok ? 'Bağlantı Başarılı: ' : 'Bağlantı Hatası: '}</strong>
                {testResult.message}
                {typeof testResult.latencyMs === 'number' ? ` (${testResult.latencyMs} ms)` : ''}
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Admin Şifreli Cihaz Bağlantı Yöntemi Seçimi */}
      {connectPromptDevice && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1C1C24] border border-black/10 dark:border-white/10 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                  {connectPromptDevice.folderName} — {connectPromptDevice.device.machineAlias}
                </h3>
                <p className="text-xs font-mono text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5">
                  {formatCode(connectPromptDevice.device.aysDeskId)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectPromptDevice(null)}
                className="p-1 text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  const { device, folderName } = connectPromptDevice;
                  setConnectPromptDevice(null);
                  onConnect(
                    device.aysDeskId,
                    device.unattendedPassword || undefined,
                    `${folderName} — ${device.machineAlias}`,
                  );
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white py-2.5 text-xs font-semibold transition"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Kayıtlı Şifre ile Giriş Yap</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const { device, folderName } = connectPromptDevice;
                  setConnectPromptDevice(null);
                  onConnect(device.aysDeskId, undefined, `${folderName} — ${device.machineAlias}`);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0A84FF] hover:bg-[#1E8FFF] text-white py-2.5 text-xs font-semibold transition"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>İstek ile Giriş Yap</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kayıtlı Cihaz Düzenleme Modalı */}
      {editDeviceModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDeviceEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1C1C24] border border-black/10 dark:border-white/10 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">Cihaz Bilgilerini Düzenle</h3>
              <button
                type="button"
                onClick={() => setEditDeviceModal(null)}
                className="p-1 text-[#8E8E93] hover:text-[#1D1D1F] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Makine Adı *</label>
                <input
                  required
                  value={editDeviceModal.machineAlias}
                  onChange={(e) => setEditDeviceModal({ ...editDeviceModal, machineAlias: e.target.value })}
                  className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">AysDesk Kodu *</label>
                <input
                  required
                  value={editDeviceModal.aysDeskId}
                  onChange={(e) => setEditDeviceModal({ ...editDeviceModal, aysDeskId: e.target.value })}
                  className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Müşteri Klasörü</label>
                <select
                  value={editDeviceModal.folderId}
                  onChange={(e) => setEditDeviceModal({ ...editDeviceModal, folderId: e.target.value })}
                  className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#14141A] px-3 py-2"
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              {isAdmin && (
                <div>
                  <label className="block font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Erişim Şifresi</label>
                  <input
                    value={editDeviceModal.unattendedPassword}
                    onChange={(e) =>
                      setEditDeviceModal({
                        ...editDeviceModal,
                        unattendedPassword: e.target.value,
                        updatePassword: true,
                      })
                    }
                    placeholder="Boş bırakırsanız şifre kaldırılır"
                    className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">Not</label>
                <input
                  value={editDeviceModal.notes}
                  onChange={(e) => setEditDeviceModal({ ...editDeviceModal, notes: e.target.value })}
                  className="w-full rounded-xl border border-black/10 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.04] px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditDeviceModal(null)}
                className="rounded-xl px-3.5 py-1.5 text-xs text-[#8E8E93]"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#5856D6] hover:bg-[#4947C6] text-white px-4 py-1.5 text-xs font-semibold"
              >
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
