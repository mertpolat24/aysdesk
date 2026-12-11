import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  KeyRound,
  Lock,
  MessageSquare,
  Monitor,
  Moon,
  Pencil,
  PhoneOff,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  User,
  Wifi,
  X,
} from 'lucide-react';
import { ProWorkspacePage } from './components/ProWorkspacePage';
import { ViewerSessionView, type ViewerTabHandle } from './components/ViewerSessionView';
import { PopoutViewerWindow, type PopoutPayload } from './components/PopoutViewerWindow';
import type {
  BrandingConfig,
  RemoteControlEvent,
  SavedDevice,
  ScreenInfo,
  SessionPermissions,
  SignalMessage,
} from '@aysdesk/shared';
import {
  DEFAULT_BRANDING,
  formatAysId,
  packFrameChunks,
} from '@aysdesk/shared';

declare global {
  interface Window {
    aysDesktop?: {
      getBranding: () => Promise<BrandingConfig>;
      getDeviceId?: () => Promise<string>;
      getAppVersion?: () => Promise<string>;
      getHostname: () => Promise<string>;
      saveServerSettings: (serverUrl: string, serverPublicKey: string) => Promise<BrandingConfig>;
      getScreens: () => Promise<ScreenInfo[]>;
      setActiveScreen: (index: number) => Promise<void>;
      focusWindow: () => Promise<void>;
      focusSessionWindow?: () => Promise<void>;
      setFullscreen?: (enabled: boolean) => Promise<boolean>;
      isWindowHidden?: () => Promise<boolean>;
      syncClipboardSeq?: () => Promise<void>;
      pollClipboard?: (force?: boolean) => Promise<{ changed: boolean; text?: string; files: string[] }>;
      setClipboardText?: (text: string) => Promise<void>;
      setClipboardFiles?: (paths: string[]) => Promise<void>;
      readLocalFileBase64?: (path: string) => Promise<{ name: string; size: number; dataBase64: string }>;
      saveClipboardFile?: (batchId: string, fileName: string, dataBase64: string) => Promise<string>;
      wakeDisplay: () => Promise<void>;
      setPrivacyScreen: (enabled: boolean) => Promise<boolean>;
      startRemoteCursor: (label: string) => Promise<void>;
      stopRemoteCursor: () => Promise<void>;
      openHostToolbar: (peerLabel: string, controlEnabled: boolean) => Promise<void>;
      updateHostToolbar: (controlEnabled: boolean) => Promise<void>;
      closeHostToolbar: () => Promise<void>;
      onHostToolbarAction: (cb: (action: 'disconnect' | 'toggle-chat' | 'toggle-control') => void) => () => void;
      saveReceivedFile: (fileName: string, dataBase64: string) => Promise<string>;
      checkUpdate: () => Promise<{ hasUpdate: boolean; latestVersion?: string; downloadUrl?: string }>;
      installUpdate: (downloadUrl: string, silentBackground?: boolean) => Promise<{ ok: boolean; reason?: string }>;
      onUpdateProgress: (cb: (p: { percent: number; downloadedMB: number; totalMB: number }) => void) => () => void;
      setViewerShortcutCapture: (enabled: boolean) => Promise<void>;
      onViewerShortcut: (cb: (name: 'alt-tab' | 'win' | 'win-d' | 'task-manager' | 'ctrl-alt-del') => void) => () => void;
      onCursorOwner?: (cb: (owner: 'remote' | 'host') => void) => () => void;
      onCursorBlocked?: (cb: (blocked: boolean) => void) => () => void;
      getWindowsUsername?: () => Promise<string>;
      getStartupEnrollCode?: () => Promise<string | null>;
      getStartupConnectUri?: () => Promise<string | null>;
      isProMode?: () => Promise<boolean>;
      openViewerPopout?: (popoutKey: string, title: string, x?: number, y?: number, payloadJson?: string) => Promise<string>;
      takePopoutPayload?: (popoutKey: string) => Promise<string | null>;
      closeCurrentWindow?: () => Promise<void>;
      getServiceStatus?: () => Promise<{ installed: boolean; running: boolean; secureDesktop: boolean }>;
      installSystemService?: () => Promise<{ installed: boolean; running: boolean; secureDesktop: boolean }>;
      onConnectUri?: (cb: (uri: string) => void) => () => void;
      captureNativeStream?: () => Promise<MediaStream>;
      captureFrameBytes?: (quality?: number, maxWidth?: number, force?: boolean) => Promise<Uint8Array | null>;
      injectInput: (evt: RemoteControlEvent) => void;
    };
  }
}

interface IncomingReq {
  sessionId: string;
  fromId: string;
  requesterName: string;
  requesterAvatar?: string;
  requesterIp: string;
  passwordValid: boolean;
  verifiedProAdmin?: boolean;
}

interface ViewerTabEntry {
  tabId: string;
  targetId: string;
  label: string;
  password?: string;
  proToken?: string;
  sessionId: string;
  status: 'pending' | 'active';
  unreadChat: number;
}

function resizeAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas error'));
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = reject;
      img.src = String(reader.result || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface ChatItem {
  id: string;
  sender: string;
  isMe: boolean;
  timestamp: string;
  text?: string;
  file?: {
    name: string;
    size: number;
    mime: string;
    base64: string;
  };
}

const CHUNK_SIZE = 32 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isIpAllowedClient(ip: string, branding: BrandingConfig): boolean {
  if (ip === '127.0.0.1' || ip === '::1') return true;
  if (branding.lanOnlyMode) {
    const isLan =
      ip.startsWith('10.') ||
      ip.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
    if (!isLan) return false;
  }
  if (!branding.ipWhitelist || branding.ipWhitelist.length === 0) return true;
  return branding.ipWhitelist.some(
    (rule) => rule === '*' || rule === ip || ip.startsWith(rule.split('/')[0].slice(0, -1)),
  );
}

export default function App() {
  const popoutKey = new URLSearchParams(window.location.search).get('popoutKey');
  if (popoutKey) {
    return <PopoutViewerWindow popoutKey={popoutKey} />;
  }
  return <MainDesktopApp />;
}

function MainDesktopApp() {
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [brandingLoaded, setBrandingLoaded] = useState(false);
  const [hostname, setHostname] = useState('AysDesk PC');
  const [appVersion, setAppVersion] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('aysdesk_desktop_theme') === 'dark' ? 'dark' : 'light',
  );
  const [nickname, setNickname] = useState(() => localStorage.getItem('aysdesk_nickname') || '');
  const [avatarDataUrl, setAvatarDataUrl] = useState(() => localStorage.getItem('aysdesk_avatar') || '');
  const [wsConnected, setWsConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [myId, setMyId] = useState('');
  const [copied, setCopied] = useState(false);

  const [targetId, setTargetId] = useState('');
  const [unattendedPass, setUnattendedPass] = useState('');
  const [unattendedEnabled, setUnattendedEnabled] = useState(
    () => localStorage.getItem('aysdesk_unattended_enabled') !== 'false',
  );
  const [blockedIds, setBlockedIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('aysdesk_blocked_ids') || '[]') as string[];
    } catch {
      return [];
    }
  });
  const [newBlockId, setNewBlockId] = useState('');
  const [confirmBlockReq, setConfirmBlockReq] = useState<IncomingReq | null>(null);
  const [preChatLogs, setPreChatLogs] = useState<ChatItem[]>([]);
  const [preChatInput, setPreChatInput] = useState('');
  const [statusText, setStatusText] = useState('Bağlanıyor...');
  const [errorText, setErrorText] = useState('');
  const [toastText, setToastText] = useState('');
  const [disconnectAlert, setDisconnectAlert] = useState('');
  const [updateInfo, setUpdateInfo] = useState<{ version: string; url: string } | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{
    percent: number;
    downloadedMB: number;
    totalMB: number;
  } | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editServerUrl, setEditServerUrl] = useState('');
  const [editPublicKey, setEditPublicKey] = useState('');
  const [enrollCodeInput, setEnrollCodeInput] = useState('');
  const [enrollingFromSettings, setEnrollingFromSettings] = useState(false);
  const [enrollSettingsMsg, setEnrollSettingsMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [serviceStatus, setServiceStatus] = useState<{
    installed: boolean;
    running: boolean;
    secureDesktop: boolean;
  } | null>(null);
  const [installingService, setInstallingService] = useState(false);
  const [dragTabState, setDragTabState] = useState<{
    tab: ViewerTabEntry;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
    dragging: boolean;
    willPopout: boolean;
  } | null>(null);
  const pendingProUriRef = useRef<{ id: string; pass?: string } | null>(null);

  const [savedDevices, setSavedDevices] = useState<SavedDevice[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('aysdesk_saved_devices') || '[]') as SavedDevice[];
    } catch {
      return [];
    }
  });
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('aysdesk_folders') || '["Genel"]') as string[];
      const clean = Array.from(new Set(['Genel', ...parsed.filter((f) => typeof f === 'string' && f.trim())]));
      return clean;
    } catch {
      return ['Genel'];
    }
  });
  const [deviceTab, setDeviceTab] = useState<'favorites' | 'recent'>('recent');
  const [proMode, setProMode] = useState<boolean>(() =>
    window.location.search.includes('pro=1'),
  );
  const [proUserBanner, setProUserBanner] = useState<{
    fullName: string;
    email: string;
    orgName: string;
    role?: string;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('aysdesk_pro_session_v1');
      if (!raw) return null;
      const p = JSON.parse(raw) as {
        user?: { fullName?: string; email?: string; role?: string };
        organization?: { name?: string };
      };
      if (p?.user?.email) {
        return {
          fullName: p.user.fullName || p.user.email,
          email: p.user.email,
          orgName: p.organization?.name || '',
          role: p.user.role,
        };
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editDeviceModal, setEditDeviceModal] = useState<{
    isNew: boolean;
    id: string;
    alias: string;
    password: string;
    favorite: boolean;
    folder: string;
  } | null>(null);

  const [incoming, setIncoming] = useState<IncomingReq | null>(null);
  const [viewerTabs, setViewerTabs] = useState<ViewerTabEntry[]>([]);
  const [activeTabId, setActiveTabId] = useState<'home' | string>('home');
  const [perms, setPerms] = useState<SessionPermissions>(DEFAULT_BRANDING.defaultPermissions);
  const [sessionRole, setSessionRole] = useState<'host' | 'viewer' | null>(null);
  const [activePeerId, setActivePeerId] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatLogs, setChatLogs] = useState<ChatItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const pingSentAtRef = useRef<number | null>(null);
  const pingSamplesRef = useRef<number[]>([]);
  const viewerTabsRef = useRef<ViewerTabEntry[]>([]);
  const activeTabIdRef = useRef<'home' | string>('home');
  const viewerHandlesRef = useRef<Map<string, ViewerTabHandle>>(new Map());
  const proModeRef = useRef<boolean>(window.location.search.includes('pro=1'));
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const framesDcRef = useRef<RTCDataChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hostFrameLoopStopRef = useRef<(() => void) | null>(null);
  const hostScreensRef = useRef<ScreenInfo[]>([]);
  const sessionIdRef = useRef('');
  const peerIdRef = useRef('');
  const chatOpenRef = useRef(false);
  const localDisconnectRef = useRef(false);
  const wasInSessionRef = useRef(false);
  const sessionAuthByPasswordRef = useRef(false);
  const disconnectGraceRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const permsRef = useRef<SessionPermissions>(DEFAULT_BRANDING.defaultPermissions);
  const brandingRef = useRef<BrandingConfig>(DEFAULT_BRANDING);
  const blockedIdsRef = useRef<string[]>(blockedIds);
  const incomingRef = useRef<IncomingReq | null>(null);
  const effectiveDisplayName = nickname.trim() || hostname;
  const displayNameRef = useRef<string>(effectiveDisplayName);
  const avatarRef = useRef<string>(avatarDataUrl);
  const unattendedPassRef = useRef<string>('');
  const unattendedEnabledRef = useRef<boolean>(true);
  const iceRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const fileBuffersRef = useRef<
    Map<string, { name: string; size: number; mime: string; delivery: 'chat' | 'direct'; chunks: string[] }>
  >(new Map());
  const clipboardFileBatchesRef = useRef<
    Map<
      string,
      {
        fileCount: number;
        savedPaths: string[];
        files: Map<number, { name: string; size: number; chunks: string[] }>;
      }
    >
  >(new Map());
  const sessionRoleRef = useRef<'host' | 'viewer' | null>(null);
  const autoUpdatingRef = useRef(false);
  const relayModeRef = useRef(false);
  const relayFallbackTimerRef = useRef<number | null>(null);
  const inFlightFrameRef = useRef<number>(0);
  const inFlightSentAtRef = useRef<number>(0);
  const frameRttMsRef = useRef<number>(45);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('aysdesk_desktop_theme', theme);
  }, [theme]);

  useEffect(() => {
    permsRef.current = perms;
  }, [perms]);

  useEffect(() => {
    brandingRef.current = branding;
  }, [branding]);

  useEffect(() => {
    blockedIdsRef.current = blockedIds;
    localStorage.setItem('aysdesk_blocked_ids', JSON.stringify(blockedIds));
  }, [blockedIds]);

  useEffect(() => {
    incomingRef.current = incoming;
  }, [incoming]);

  useEffect(() => {
    displayNameRef.current = effectiveDisplayName;
    avatarRef.current = avatarDataUrl;
  }, [effectiveDisplayName, avatarDataUrl]);

  useEffect(() => {
    unattendedPassRef.current = unattendedPass;
  }, [unattendedPass]);

  useEffect(() => {
    unattendedEnabledRef.current = unattendedEnabled;
  }, [unattendedEnabled]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  useEffect(() => {
    viewerTabsRef.current = viewerTabs;
  }, [viewerTabs]);

  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  useEffect(() => {
    proModeRef.current = proMode;
  }, [proMode]);

  useEffect(() => {
    const onUnload = () => {
      viewerHandlesRef.current.forEach((h) => h.disconnect());
      if (sessionIdRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'session-end',
            sessionId: sessionIdRef.current,
            targetId: peerIdRef.current,
            reason: 'Karşı taraf uygulamayı kapattı.',
          }),
        );
        wsRef.current.close();
      }
    };
    const onBlur = () => {
      const aid = activeTabIdRef.current;
      if (aid !== 'home') {
        viewerHandlesRef.current.get(aid)?.sendControl({ type: 'release-modifiers' });
      } else if (dcRef.current?.readyState === 'open') {
        dcRef.current.send(JSON.stringify({ type: 'release-modifiers' }));
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
    };
  }, []);

  useEffect(() => {
    if (!window.aysDesktop?.onUpdateProgress) return;
    return window.aysDesktop.onUpdateProgress((p) => setUpdateProgress(p));
  }, []);

  useEffect(() => {
    const u1 = window.aysDesktop?.onCursorOwner?.((owner) => {
      sendControl({ type: 'cursor-owner', owner });
    });
    const u2 = window.aysDesktop?.onCursorBlocked?.((blocked) => {
      sendControl({ type: 'cursor-blocked', blocked });
    });
    return () => {
      u1?.();
      u2?.();
    };
  }, []);

  useEffect(() => {
    window.aysDesktop?.isProMode?.().then((v) => {
      if (v) setProMode(true);
    });
    const onProSession = (ev: Event) => {
      const detail = (ev as CustomEvent<{ token?: string; user?: { fullName?: string; email?: string; role?: string }; organization?: { name?: string } } | null>).detail;
      if (detail?.user?.email) {
        setProUserBanner({
          fullName: detail.user.fullName || detail.user.email,
          email: detail.user.email,
          orgName: detail.organization?.name || '',
          role: detail.user.role,
        });
        if (detail.token) {
          sendSignal({ type: 'pro-subscribe', token: detail.token });
        }
        if (pendingProUriRef.current) {
          const reqUri = pendingProUriRef.current;
          pendingProUriRef.current = null;
          const canUsePass = detail.user?.role === 'owner' || detail.user?.role === 'admin';
          setTargetId(formatAysId(reqUri.id));
          setTimeout(() => {
            handleConnect(undefined, reqUri.id, canUsePass ? reqUri.pass : undefined);
          }, 60);
        }
      } else {
        setProUserBanner(null);
        sendSignal({ type: 'pro-unsubscribe' });
      }
    };
    window.addEventListener('ays:pro-session-changed', onProSession);
    return () => window.removeEventListener('ays:pro-session-changed', onProSession);
  }, []);

  // AysDesk-<CODE>.exe ile ilk açılışta sıfır-dokunuş B2B cihaz kaydı
  useEffect(() => {
    if (!myId || !wsConnected || !branding.serverUrl) return;
    let cancelled = false;
    (async () => {
      const code = await window.aysDesktop?.getStartupEnrollCode?.();
      if (!code || cancelled) return;
      const doneKey = `aysdesk_enrolled_${code}`;
      if (localStorage.getItem(doneKey) === myId) return;
      try {
        const apiBase = branding.serverUrl
          .replace(/^wss:\/\//i, 'https://')
          .replace(/^ws:\/\//i, 'http://')
          .replace(/\/+$/, '');
        const winUser = (await window.aysDesktop?.getWindowsUsername?.()) || '';
        const appVer = (await window.aysDesktop?.getAppVersion?.()) || '2.2.0';
        const res = await fetch(`${apiBase}/api/integration/enroll-device`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enrollCode: code,
            aysDeskId: myId,
            machineName: hostname || '',
            windowsUser: winUser,
            appVersion: appVer,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          customerName?: string;
          machineAlias?: string;
          unattendedPassword?: string;
        };
        if (!data.ok || cancelled) return;
        localStorage.setItem(doneKey, myId);
        const nextAlias = (data.machineAlias || '').trim();
        const nextPass = (data.unattendedPassword || '').trim();
        if (nextAlias) {
          setNickname(nextAlias);
          localStorage.setItem('aysdesk_nickname', nextAlias);
        }
        if (nextPass) {
          setUnattendedPass(nextPass);
          setUnattendedEnabled(true);
          localStorage.setItem('aysdesk_unattended_pass', nextPass);
          localStorage.setItem('aysdesk_unattended_enabled', 'true');
        }
        const passHash = nextPass ? await sha256Hex(nextPass) : undefined;
        sendSignal({
          type: 'register',
          preferredId: myId,
          displayName: nextAlias || nickname.trim() || hostname,
          avatarDataUrl: avatarDataUrl || undefined,
          appVersion: appVer,
          platform: 'windows',
          hasUnattendedPassword: Boolean(passHash),
          unattendedPasswordHash: passHash,
        });
        showToast(
          data.customerName
            ? `Cihaz ${data.customerName} hesabına kaydedildi.`
            : 'Cihaz B2B hesabına kaydedildi.',
        );
      } catch {
        // Ağ hatası olursa bir sonraki açılışta tekrar denenir
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [myId, wsConnected, branding.serverUrl]);

  // aysdesk://connect?id=...&pass=... veya aysdeskpro://connect?id=... protokol linkiyle tek tıkla bağlantı
  useEffect(() => {
    if (!wsConnected) return;
    const handleUri = (rawUri: string) => {
      try {
        const u = new URL(rawUri);
        const id = (u.searchParams.get('id') || '').replace(/\D/g, '');
        const pass = u.searchParams.get('pass') || undefined;
        if (id.length === 9) {
          if (proMode) {
            try {
              const rawPro = localStorage.getItem('aysdesk_pro_session_v1');
              const parsed = rawPro ? (JSON.parse(rawPro) as { token?: string; user?: { role?: string } }) : null;
              if (!parsed?.token) {
                pendingProUriRef.current = { id, pass };
                showToast('Bağlanmak için önce AysDesk Professional oturumunuzu açın.');
                return;
              }
              const canUsePass = parsed.user?.role === 'owner' || parsed.user?.role === 'admin';
              setTargetId(formatAysId(id));
              handleConnect(undefined, id, canUsePass ? pass : undefined);
              return;
            } catch {
              pendingProUriRef.current = { id, pass };
              return;
            }
          }
          setTargetId(formatAysId(id));
          handleConnect(undefined, id, pass);
        }
      } catch {
        // ignore invalid uri
      }
    };
    window.aysDesktop?.getStartupConnectUri?.().then((uri) => {
      if (uri) {
        const consumedKey = `aysdesk_uri_${uri}`;
        if (!sessionStorage.getItem(consumedKey)) {
          sessionStorage.setItem(consumedKey, '1');
          handleUri(uri);
        }
      }
    });
    const unlisten = window.aysDesktop?.onConnectUri?.((uri) => handleUri(uri));
    return () => {
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected, proMode]);

  const registerViewerHandle = (tabId: string, api: ViewerTabHandle | null) => {
    if (api) viewerHandlesRef.current.set(tabId, api);
    else viewerHandlesRef.current.delete(tabId);
  };

  const activeViewerTab = viewerTabs.find((t) => t.tabId === activeTabId);
  const isViewingActiveTab = Boolean(activeViewerTab && activeViewerTab.status === 'active');
  const hasActiveViewerTab = viewerTabs.some((t) => t.status === 'active');

  useEffect(() => {
    sessionRoleRef.current = sessionRole;
  }, [sessionRole]);

  useEffect(() => {
    const syncShortcut = () => {
      window.aysDesktop?.setViewerShortcutCapture(isViewingActiveTab && document.hasFocus());
    };
    syncShortcut();
    window.addEventListener('focus', syncShortcut);
    window.addEventListener('blur', syncShortcut);
    if (!isViewingActiveTab || !window.aysDesktop?.onViewerShortcut) {
      return () => {
        window.removeEventListener('focus', syncShortcut);
        window.removeEventListener('blur', syncShortcut);
      };
    }
    const unlisten = window.aysDesktop.onViewerShortcut((name) => {
      if (!document.hasFocus()) return;
      const aid = activeTabIdRef.current;
      if (aid !== 'home') {
        viewerHandlesRef.current.get(aid)?.sendControl({ type: 'shortcut', name });
      }
    });
    return () => {
      window.removeEventListener('focus', syncShortcut);
      window.removeEventListener('blur', syncShortcut);
      unlisten?.();
    };
  }, [isViewingActiveTab, activeTabId]);

  const popoutViewerTab = async (tab: ViewerTabEntry, screenX?: number, screenY?: number) => {
    const key = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const h = viewerHandlesRef.current.get(tab.tabId);
    const activeSid = h?.getSessionId() || tab.sessionId || '';
    let payload: PopoutPayload = {
      targetId: tab.targetId,
      label: tab.label,
      password: tab.password,
      proToken: tab.proToken,
      serverUrl: brandingRef.current.serverUrl,
      branding: brandingRef.current,
      effectiveDisplayName,
      avatarDataUrl,
      hostname,
      theme,
    };

    if (h && activeSid) {
      const handoffToken =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
      sendSignal({
        type: 'session-handoff-prepare',
        sessionId: activeSid,
        handoffToken,
      });
      const snap = h.detachForPopout();
      payload = {
        ...payload,
        label: snap.targetName || tab.label,
        password: snap.passwordUsed || tab.password,
        handoffSessionId: activeSid,
        handoffToken,
        targetAvatar: snap.targetAvatar,
        perms: snap.perms,
        canUsePrivacy: snap.canUsePrivacy,
        chatLogs: snap.chatLogs,
        preChatLogs: snap.preChatLogs,
      };
    } else if (h) {
      h.disconnect();
    }

    const remaining = viewerTabsRef.current.filter((x) => x.tabId !== tab.tabId);
    setViewerTabs(remaining);
    if (activeTabIdRef.current === tab.tabId) {
      setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].tabId : 'home');
    }

    const payloadJson = JSON.stringify(payload);
    try {
      localStorage.setItem(`aysdesk_popout_${key}`, payloadJson);
    } catch {
      // ignore storage quota errors; Tauri memory bridge still carries payloadJson
    }
    await new Promise((r) => setTimeout(r, 110));
    try {
      await window.aysDesktop?.openViewerPopout?.(key, `${payload.label || tab.label} — AysDesk`, screenX, screenY, payloadJson);
    } catch (err) {
      localStorage.removeItem(`aysdesk_popout_${key}`);
      const detail = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
      showToast(detail ? `Ayrı pencere açılamadı: ${detail}` : 'Ayrı pencere açılamadı.');
    }
  };

  useEffect(() => {
    if (!dragTabState) return;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - dragTabState.startX;
      const dy = ev.clientY - dragTabState.startY;
      const dragging = dragTabState.dragging || Math.hypot(dx, dy) > 12;
      const willPopout =
        dragging &&
        (ev.clientY < -10 ||
          ev.clientY > 74 ||
          ev.clientX < 0 ||
          ev.clientX > window.innerWidth);
      setDragTabState((prev) =>
        prev
          ? {
              ...prev,
              currX: ev.clientX,
              currY: ev.clientY,
              dragging,
              willPopout,
            }
          : null,
      );
    };
    const onUp = (ev: PointerEvent) => {
      const curr = dragTabState;
      setDragTabState(null);
      if (curr.willPopout) {
        void popoutViewerTab(curr.tab, ev.screenX, ev.screenY);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(dragTabState), dragTabState?.willPopout, dragTabState?.tab.tabId]);

  // Çift yönlü pano senkronizasyonu (Metin + Dosya, Host ve aktif Viewer sekmesi tarafında)
  useEffect(() => {
    if ((!sessionRole && !hasActiveViewerTab) || !window.aysDesktop?.pollClipboard) return;
    window.aysDesktop.syncClipboardSeq?.();
    let busy = false;
    const dispatchClipboard = (evt: RemoteControlEvent) => {
      if (
        sessionRoleRef.current === 'host' &&
        permsRef.current.clipboard &&
        (dcRef.current?.readyState === 'open' || (relayModeRef.current && sessionIdRef.current))
      ) {
        sendControl(evt);
      }
      const aid = activeTabIdRef.current;
      if (aid !== 'home') {
        const vh = viewerHandlesRef.current.get(aid);
        if (vh?.canSendClipboard()) vh.sendControl(evt);
      }
    };
    const timer = window.setInterval(async () => {
      if (busy) return;
      const hostCan =
        sessionRoleRef.current === 'host' &&
        permsRef.current.clipboard &&
        (dcRef.current?.readyState === 'open' || Boolean(relayModeRef.current && sessionIdRef.current));
      const activeHandle =
        activeTabIdRef.current !== 'home' ? viewerHandlesRef.current.get(activeTabIdRef.current) : undefined;
      const viewerCan = Boolean(activeHandle?.canSendClipboard());
      if (!hostCan && !viewerCan) return;
      busy = true;
      try {
        const res = await window.aysDesktop?.pollClipboard?.(false);
        if (!res || !res.changed) return;
        if (res.files && res.files.length > 0 && window.aysDesktop?.readLocalFileBase64) {
          const batchId = `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          for (let fi = 0; fi < res.files.length; fi++) {
            try {
              const filePayload = await window.aysDesktop.readLocalFileBase64(res.files[fi]);
              const b64 = filePayload.dataBase64;
              const chunkChars = 32 * 1024;
              const total = Math.max(1, Math.ceil(b64.length / chunkChars));
              dispatchClipboard({
                type: 'clipboard-file-start',
                batchId,
                fileIndex: fi,
                fileCount: res.files.length,
                name: filePayload.name,
                size: filePayload.size,
              });
              for (let i = 0; i < total; i++) {
                while (dcRef.current && dcRef.current.bufferedAmount > 1024 * 1024) {
                  await new Promise((r) => setTimeout(r, 15));
                }
                dispatchClipboard({
                  type: 'clipboard-file-chunk',
                  batchId,
                  fileIndex: fi,
                  index: i,
                  total,
                  dataBase64: b64.slice(i * chunkChars, (i + 1) * chunkChars),
                });
              }
              dispatchClipboard({ type: 'clipboard-file-end', batchId, fileIndex: fi });
            } catch {
              // ignore unreadable/oversized file
            }
          }
        } else if (typeof res.text === 'string' && res.text.length > 0) {
          dispatchClipboard({ type: 'clipboard-sync', text: res.text });
        }
      } catch {
        // ignore transient clipboard lock
      } finally {
        busy = false;
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [sessionRole, hasActiveViewerTab]);

  const showToast = (msg: string) => {
    setToastText(msg);
    setTimeout(() => setToastText(''), 3500);
  };

  const persistFolders = (next: string[]) => {
    const clean = Array.from(new Set(['Genel', ...next.map((f) => f.trim()).filter(Boolean)]));
    setFolders(clean);
    localStorage.setItem('aysdesk_folders', JSON.stringify(clean));
  };

  const handleAddFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    if (!folders.includes(name)) {
      persistFolders([...folders, name]);
    }
    setSelectedFolder(name);
    setNewFolderName('');
    setAddingFolder(false);
  };

  const handleDeleteFolder = (folderName: string) => {
    if (folderName === 'Genel') return;
    const nextFolders = folders.filter((f) => f !== folderName);
    persistFolders(nextFolders);
    setSavedDevices((prev) => {
      const next = prev.map((d) => (d.folder === folderName ? { ...d, folder: 'Genel' } : d));
      localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
      return next;
    });
    if (selectedFolder === folderName) setSelectedFolder('ALL');
  };

  const rememberDevice = (id: string, usedPass?: string) => {
    const clean = id.replace(/\D/g, '');
    if (clean.length !== 9) return;
    setSavedDevices((prev) => {
      const existing = prev.find((d) => d.id === clean);
      const updated: SavedDevice = {
        id: clean,
        alias: existing?.alias || `Cihaz ${clean.slice(-4)}`,
        password: usedPass || existing?.password || '',
        favorite: existing?.favorite || false,
        folder: existing?.folder,
        lastConnectedAt: new Date().toISOString(),
      };
      const merged = [updated, ...prev.filter((d) => d.id !== clean)];
      const favs = merged.filter((d) => d.favorite);
      const recentsOnly = merged.filter((d) => !d.favorite).slice(0, 30);
      const next = [...favs, ...recentsOnly];
      localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
      return next;
    });
  };

  useEffect(() => {
    const load = async () => {
      if (window.aysDesktop) {
        let cfg = await window.aysDesktop.getBranding();
        const host = await window.aysDesktop.getHostname();
        // Standart AysDesk.exe: açılışta sunucudan en güncel adresi otomatik çek
        if (!cfg.isCustomClient && cfg.bootstrapUrl) {
          try {
            const r = await fetch(cfg.bootstrapUrl);
            if (r.ok) {
              const boot = (await r.json()) as { serverUrl?: string; serverPublicKey?: string };
              if (boot.serverUrl) cfg = { ...cfg, serverUrl: boot.serverUrl };
              if (boot.serverPublicKey) cfg = { ...cfg, serverPublicKey: boot.serverPublicKey };
            }
          } catch {
            // offline / fallback to embedded serverUrl
          }
        }
        setBranding(cfg);
        setPerms(cfg.defaultPermissions);
        setEditServerUrl(cfg.serverUrl);
        setEditPublicKey(cfg.serverPublicKey);
        setHostname(host);
        window.aysDesktop.getAppVersion?.().then((v) => v && setAppVersion(v)).catch(() => {});
        window.aysDesktop.getServiceStatus?.().then((s) => setServiceStatus(s)).catch(() => {});

        // Açılışta tek sefer güncelleme kontrolü (sonrası tamamen sunucudan anlık WS push ile gelir — sıfır polling)
        const runUpdateCheck = async () => {
          if (autoUpdatingRef.current) return;
          try {
            const u = await window.aysDesktop?.checkUpdate();
            if (u?.hasUpdate && u.latestVersion && u.downloadUrl) {
              setUpdateInfo({ version: u.latestVersion, url: u.downloadUrl });
              const hidden = (await window.aysDesktop?.isWindowHidden?.()) || document.hidden;
              const idle = !sessionRoleRef.current && !incomingRef.current && viewerTabsRef.current.length === 0;
              if (hidden && idle && !autoUpdatingRef.current) {
                autoUpdatingRef.current = true;
                const r = await window.aysDesktop?.installUpdate(u.downloadUrl, true);
                if (r && !r.ok) autoUpdatingRef.current = false;
              }
            }
          } catch {
            // ignore
          }
        };
        runUpdateCheck();
      }
      setUnattendedPass(localStorage.getItem('aysdesk_unattended_pass') || '');
      setBrandingLoaded(true);
    };
    load();
  }, []);

  const sendSignal = (msg: SignalMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const measurePing = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN && pingSentAtRef.current === null) {
      pingSentAtRef.current = performance.now();
      sendSignal({ type: 'ping' });
    }
  };

  const sendControl = (evt: RemoteControlEvent) => {
    if (dcRef.current?.readyState === 'open') {
      dcRef.current.send(JSON.stringify(evt));
    } else if (
      (relayModeRef.current || sessionIdRef.current) &&
      sessionIdRef.current &&
      peerIdRef.current &&
      wsRef.current?.readyState === WebSocket.OPEN
    ) {
      sendSignal({
        type: 'relay-control',
        sessionId: sessionIdRef.current,
        targetId: peerIdRef.current,
        event: evt,
      });
    }
  };

  const cleanupPeer = (remoteClosedReason?: string) => {
    const hadSession = wasInSessionRef.current;
    wasInSessionRef.current = false;
    relayModeRef.current = false;
    if (relayFallbackTimerRef.current) {
      window.clearTimeout(relayFallbackTimerRef.current);
      relayFallbackTimerRef.current = null;
    }
    if (disconnectGraceRef.current) {
      window.clearTimeout(disconnectGraceRef.current);
      disconnectGraceRef.current = null;
    }
    clipboardFileBatchesRef.current.clear();
    if (framesDcRef.current) {
      framesDcRef.current.onclose = null;
      framesDcRef.current.close();
      framesDcRef.current = null;
    }
    if (dcRef.current) {
      dcRef.current.onclose = null;
      dcRef.current.close();
      dcRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    hostFrameLoopStopRef.current?.();
    hostFrameLoopStopRef.current = null;
    inFlightFrameRef.current = 0;
    inFlightSentAtRef.current = 0;
    frameRttMsRef.current = 45;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pendingIceRef.current = [];
    fileBuffersRef.current.clear();
    window.aysDesktop?.setPrivacyScreen(false);
    window.aysDesktop?.stopRemoteCursor();
    window.aysDesktop?.closeHostToolbar();
    window.setTimeout(() => {
      if (!wasInSessionRef.current) {
        window.aysDesktop?.stopRemoteCursor?.();
        window.aysDesktop?.closeHostToolbar?.();
      }
    }, 250);
    sessionAuthByPasswordRef.current = false;
    setSessionRole(null);
    setActivePeerId('');
    setChatOpen(false);
    setUnreadChat(0);
    sessionIdRef.current = '';
    peerIdRef.current = '';
    if (hadSession && !localDisconnectRef.current) {
      setDisconnectAlert(remoteClosedReason || 'Karşı taraf bağlantıyı kapattı.');
    }
    localDisconnectRef.current = false;
  };

  const flushPendingIce = async (pc: RTCPeerConnection) => {
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  };

  const captureScreenStream = async (sourceId?: string): Promise<MediaStream> => {
    // Tauri v2 (~5 MB native): Rust Win32 GDI yakalama -> Canvas.captureStream -> WebRTC (0 popup)
    if (window.aysDesktop?.captureNativeStream) {
      return window.aysDesktop.captureNativeStream();
    }
    if (sourceId) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            maxFrameRate: 60,
          },
        } as unknown as MediaTrackConstraints,
      });
      const track = stream.getVideoTracks()[0];
      if (track && 'contentHint' in track) {
        (track as MediaStreamTrack & { contentHint?: string }).contentHint = 'motion';
      }
      return stream;
    }
    return navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: false });
  };

  const downloadChatFile = async (file: NonNullable<ChatItem['file']>) => {
    if (window.aysDesktop) {
      const savedPath = await window.aysDesktop.saveReceivedFile(file.name, file.base64);
      showToast(`Kaydedildi: ${savedPath}`);
    } else {
      const a = document.createElement('a');
      a.href = `data:${file.mime};base64,${file.base64}`;
      a.download = file.name;
      a.click();
      showToast(`İndirildi: ${file.name}`);
    }
  };

  const handleIncomingDataEvent = async (evt: RemoteControlEvent) => {
    if (evt.type === 'chat') {
      setChatLogs((prev) => [
        ...prev,
        { id: `${Date.now()}-${Math.random()}`, sender: evt.sender, isMe: false, text: evt.text, timestamp: evt.timestamp },
      ]);
      if (!chatOpenRef.current) setUnreadChat((n) => n + 1);
      return;
    }
    if (evt.type === 'screens-list') {
      return;
    }
    if (evt.type === 'switch-screen') {
      const targetScreen = hostScreensRef.current[evt.index];
      if (!targetScreen || !pcRef.current) return;
      try {
        await window.aysDesktop?.setActiveScreen(evt.index);
        // Tauri native DataChannel JPEG akışı zaten ACTIVE_SCREEN üzerinden anında yeni monitöre geçer
        if (!window.aysDesktop?.captureFrameBytes) {
          const newStream = await captureScreenStream(targetScreen.id);
          const newTrack = newStream.getVideoTracks()[0];
          const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
          if (sender && newTrack) {
            await sender.replaceTrack(newTrack);
            localStreamRef.current?.getTracks().forEach((t) => t.stop());
            localStreamRef.current = newStream;
          }
        }
        sendControl({
          type: 'screens-list',
          screens: hostScreensRef.current,
          activeIndex: evt.index,
        });
      } catch {
        // ignore
      }
      return;
    }
    if (evt.type === 'file-start') {
      if (!permsRef.current.fileTransfer) return;
      fileBuffersRef.current.set(evt.transferId, {
        name: evt.name,
        size: evt.size,
        mime: evt.mime || 'application/octet-stream',
        delivery: evt.delivery || 'chat',
        chunks: [],
      });
      showToast(`Dosya alınıyor: ${evt.name}`);
      return;
    }
    if (evt.type === 'file-chunk') {
      const entry = fileBuffersRef.current.get(evt.transferId);
      if (!entry) return;
      entry.chunks[evt.index] = evt.dataBase64;
      return;
    }
    if (evt.type === 'file-end') {
      const entry = fileBuffersRef.current.get(evt.transferId);
      if (!entry) return;
      fileBuffersRef.current.delete(evt.transferId);
      const mergedBase64 = entry.chunks.join('');

      if (entry.delivery === 'direct') {
        if (window.aysDesktop) {
          const savedPath = await window.aysDesktop.saveReceivedFile(entry.name, mergedBase64);
          showToast(`Kaydedildi: ${savedPath}`);
        } else {
          const a = document.createElement('a');
          a.href = `data:${entry.mime};base64,${mergedBase64}`;
          a.download = entry.name;
          a.click();
          showToast(`İndirildi: ${entry.name}`);
        }
      } else {
        const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        setChatLogs((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random()}`,
            sender: 'Karşı Taraf',
            isMe: false,
            timestamp,
            file: { name: entry.name, size: entry.size, mime: entry.mime, base64: mergedBase64 },
          },
        ]);
        if (!chatOpenRef.current) setUnreadChat((n) => n + 1);
        showToast(`Sohbete yeni dosya yüklendi: ${entry.name}`);
      }
      return;
    }
    if (evt.type === 'clipboard-sync') {
      if (!permsRef.current.clipboard) return;
      if (window.aysDesktop?.setClipboardText) {
        await window.aysDesktop.setClipboardText(evt.text);
      } else {
        window.aysDesktop?.injectInput(evt);
      }
      return;
    }
    if (evt.type === 'clipboard-file-start') {
      if (!permsRef.current.clipboard) return;
      let batch = clipboardFileBatchesRef.current.get(evt.batchId);
      if (!batch) {
        batch = { fileCount: evt.fileCount, savedPaths: [], files: new Map() };
        clipboardFileBatchesRef.current.set(evt.batchId, batch);
      }
      batch.files.set(evt.fileIndex, { name: evt.name, size: evt.size, chunks: [] });
      return;
    }
    if (evt.type === 'clipboard-file-chunk') {
      const batch = clipboardFileBatchesRef.current.get(evt.batchId);
      const f = batch?.files.get(evt.fileIndex);
      if (!f) return;
      f.chunks[evt.index] = evt.dataBase64;
      return;
    }
    if (evt.type === 'clipboard-file-end') {
      const batch = clipboardFileBatchesRef.current.get(evt.batchId);
      const f = batch?.files.get(evt.fileIndex);
      if (!batch || !f) return;
      const merged = f.chunks.join('');
      if (window.aysDesktop?.saveClipboardFile) {
        try {
          const savedPath = await window.aysDesktop.saveClipboardFile(evt.batchId, f.name, merged);
          batch.savedPaths.push(savedPath);
          if (batch.savedPaths.length >= batch.fileCount) {
            await window.aysDesktop.setClipboardFiles?.(batch.savedPaths);
            clipboardFileBatchesRef.current.delete(evt.batchId);
            showToast(
              batch.savedPaths.length === 1
                ? `Pano dosyası hazır (Ctrl+V): ${f.name}`
                : `${batch.savedPaths.length} pano dosyası yapıştırmaya hazır (Ctrl+V)`,
            );
          }
        } catch {
          // ignore
        }
      }
      return;
    }
    if (evt.type === 'cursor-owner' || evt.type === 'cursor-blocked') {
      return;
    }
    if (evt.type === 'frame-ack') {
      if (inFlightSentAtRef.current > 0) {
        const rtt = Math.max(5, performance.now() - inFlightSentAtRef.current);
        frameRttMsRef.current = Math.round(frameRttMsRef.current * 0.7 + rtt * 0.3);
      }
      inFlightFrameRef.current = 0;
      return;
    }
    if (evt.type === 'privacy-toggle') {
      // Gizlilik modu yalnızca gözetimsiz şifreyle bağlanan oturumlarda aktif edilebilir
      if (!sessionAuthByPasswordRef.current) return;
      window.aysDesktop?.setPrivacyScreen(evt.enabled);
      return;
    }
    if (!permsRef.current.controlInput) return;
    window.aysDesktop?.injectInput(evt);
  };

  const createPc = (remoteId: string, sessionId: string) => {
    const pc = new RTCPeerConnection({ iceServers: iceRef.current, iceCandidatePoolSize: 10 });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendSignal({ type: 'webrtc-ice', sessionId, targetId: remoteId, candidate: e.candidate });
      }
    };

    pc.ontrack = () => {
      // Host yalnızca giden görüntü akışı üretir
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        if (disconnectGraceRef.current) {
          window.clearTimeout(disconnectGraceRef.current);
          disconnectGraceRef.current = null;
        }
      } else if (pc.connectionState === 'disconnected') {
        if (disconnectGraceRef.current) window.clearTimeout(disconnectGraceRef.current);
        disconnectGraceRef.current = window.setTimeout(() => {
          if (pcRef.current && pcRef.current.connectionState !== 'connected') {
            if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
              // P2P koparsa oturumu düşürmek yerine sunucu relay moduna geç
              relayModeRef.current = true;
            } else {
              cleanupPeer('Ağ bağlantısı kesildi (zaman aşımı).');
              setStatusText('Çevrimiçi · Bağlantıya hazır');
            }
          }
        }, 3500);
      } else if (pc.connectionState === 'failed') {
        if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
          relayModeRef.current = true;
        } else {
          cleanupPeer('Ağ bağlantısı kesildi.');
          setStatusText('Çevrimiçi · Bağlantıya hazır');
        }
      }
    };

    return pc;
  };

  const uint8ToBase64 = (bytes: Uint8Array): string => {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  };

  const setupHostPeerConnection = (remoteId: string, sid: string, screens: ScreenInfo[], stream: MediaStream | null) => {
    if (framesDcRef.current) {
      framesDcRef.current.onclose = null;
      framesDcRef.current.close();
      framesDcRef.current = null;
    }
    if (dcRef.current) {
      dcRef.current.onclose = null;
      dcRef.current.close();
      dcRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    const pc = createPc(remoteId, sid);
    if (stream) {
      stream.getTracks().forEach((t) => {
        const sender = pc.addTrack(t, stream);
        if (t.kind === 'video') {
          const p = sender.getParameters();
          if (!p.encodings || p.encodings.length === 0) p.encodings = [{}];
          p.encodings[0].maxBitrate = 4_500_000;
          p.encodings[0].maxFramerate = 60;
          p.degradationPreference = 'maintain-framerate';
          sender.setParameters(p).catch(() => {});
        }
      });
    }
    pc.ondatachannel = (ev) => {
      ev.channel.binaryType = 'arraybuffer';
      if (ev.channel.label === 'aysdesk-frames') {
        framesDcRef.current = ev.channel;
        return;
      }
      dcRef.current = ev.channel;
      const onDcOpen = () => {
        relayModeRef.current = false;
        if (relayFallbackTimerRef.current) {
          window.clearTimeout(relayFallbackTimerRef.current);
          relayFallbackTimerRef.current = null;
        }
        if (screens.length > 0) {
          sendControl({ type: 'screens-list', screens, activeIndex: 0 });
        }
      };
      if (ev.channel.readyState === 'open') {
        onDcOpen();
      } else {
        ev.channel.onopen = onDcOpen;
      }
      ev.channel.onmessage = (m) => {
        if (typeof m.data !== 'string') return;
        try {
          handleIncomingDataEvent(JSON.parse(m.data) as RemoteControlEvent);
        } catch {
          // ignore
        }
      };
    };
    return pc;
  };

  const acceptSessionAsHost = async (req: IncomingReq) => {
    try {
      if (req.passwordValid) {
        await window.aysDesktop?.wakeDisplay();
      }
      const screens = (await window.aysDesktop?.getScreens()) || [];
      hostScreensRef.current = screens;
      window.aysDesktop?.setActiveScreen(0);
      const useNativeFrames = Boolean(window.aysDesktop?.captureFrameBytes);
      // Tauri native'de çift ekran yakalama (canvas.captureStream + DataChannel) CPU ve ağı boğduğu için
      // yalnızca native captureFrameBytes kullan; WebRTC video track sadece Electron/web fallback içindir
      const stream = useNativeFrames ? null : await captureScreenStream(screens[0]?.id);

      localStreamRef.current = stream;
      sessionIdRef.current = req.sessionId;
      peerIdRef.current = req.fromId;
      wasInSessionRef.current = true;
      localDisconnectRef.current = false;
      relayModeRef.current = false;
      sessionAuthByPasswordRef.current = Boolean(req.passwordValid);
      setDisconnectAlert('');
      setActivePeerId(req.fromId);
      setSessionRole('host');
      setIncoming(null);
      setStatusText(`Aktif oturum · ${req.requesterName} (${formatAysId(req.fromId)}) bağlı`);
      const peerLabel = req.requesterName || formatAysId(req.fromId);
      // İki WebView2 overlay penceresini aynı anda değil sırayla aç (WebView2 COM STA deadlock koruması)
      void (async () => {
        try {
          if (sessionIdRef.current !== req.sessionId || !wasInSessionRef.current) return;
          await window.aysDesktop?.startRemoteCursor(peerLabel);
          await new Promise((r) => setTimeout(r, 120));
          if (sessionIdRef.current === req.sessionId && wasInSessionRef.current) {
            await window.aysDesktop?.openHostToolbar(peerLabel, permsRef.current.controlInput);
          } else {
            await window.aysDesktop?.stopRemoteCursor();
            await window.aysDesktop?.closeHostToolbar();
          }
        } catch {
          // ignore overlay errors
        }
      })();

      setupHostPeerConnection(req.fromId, req.sessionId, screens, stream);

      // Tek birleşik kare pompası: DataChannel açıksa P2P, 4 sn içinde açılmazsa otomatik Sunucu Relay!
      if (useNativeFrames) {
        hostFrameLoopStopRef.current?.();
        let active = true;
        hostFrameLoopStopRef.current = () => {
          active = false;
        };
        if (relayFallbackTimerRef.current) window.clearTimeout(relayFallbackTimerRef.current);
        relayFallbackTimerRef.current = window.setTimeout(() => {
          if (active && dcRef.current?.readyState !== 'open') {
            relayModeRef.current = true;
            if (screens.length > 0) {
              sendControl({ type: 'screens-list', screens, activeIndex: 0 });
            }
          }
        }, 3500);

        let frameSeq = 1;
        let firstFrameSent = false;
        const pump = async () => {
          while (active && sessionIdRef.current === req.sessionId) {
            const dcOpen = dcRef.current?.readyState === 'open';
            const wsOpen = wsRef.current?.readyState === WebSocket.OPEN;
            if (!dcOpen && !(relayModeRef.current && wsOpen)) {
              await new Promise((r) => setTimeout(r, 40));
              continue;
            }
            // Frame-ACK akış kontrolü: önceki kare karşı tarafa ulaşmadan yeni kare yığma (sıfır geriden gelme!)
            if (inFlightFrameRef.current > 0 && performance.now() - inFlightSentAtRef.current < 1200) {
              await new Promise((r) => setTimeout(r, 8));
              continue;
            }
            if (dcOpen && dcRef.current && dcRef.current.bufferedAmount > 128 * 1024) {
              await new Promise((r) => setTimeout(r, 12));
              continue;
            }
            if (!dcOpen && wsRef.current && wsRef.current.bufferedAmount > 256 * 1024) {
              await new Promise((r) => setTimeout(r, 15));
              continue;
            }

            // Bağlantı hızına (ACK RTT) göre adaptif kalite & çözünürlük (HALFTONE / 1:1 netlik)
            const rtt = frameRttMsRef.current;
            const useRelay = !dcOpen && relayModeRef.current;
            const quality = useRelay ? (rtt < 90 ? 60 : 48) : rtt < 60 ? 74 : rtt < 140 ? 62 : 50;
            const maxWidth = useRelay ? (rtt < 90 ? 1440 : 1280) : rtt < 60 ? 1920 : rtt < 140 ? 1600 : 1280;

            const t0 = performance.now();
            const frame = await window.aysDesktop?.captureFrameBytes?.(quality, maxWidth, !firstFrameSent);
            if (!active || sessionIdRef.current !== req.sessionId) break;
            if (frame && frame.byteLength > 0) {
              firstFrameSent = true;
              const seq = frameSeq++;
              inFlightFrameRef.current = seq;
              inFlightSentAtRef.current = performance.now();
              if (dcRef.current?.readyState === 'open') {
                const packets = packFrameChunks(seq, frame);
                for (const pkt of packets) {
                  if (!active || dcRef.current?.readyState !== 'open') break;
                  try {
                    dcRef.current.send(pkt);
                  } catch {
                    break;
                  }
                }
              } else if (relayModeRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
                sendSignal({
                  type: 'relay-frame',
                  sessionId: req.sessionId,
                  targetId: peerIdRef.current,
                  dataBase64: uint8ToBase64(frame),
                });
              }
              const elapsed = performance.now() - t0;
              await new Promise((r) => setTimeout(r, Math.max(4, 24 - elapsed)));
            } else {
              // Ekran değişmedi -> CPU ve ağı yormadan bekle
              await new Promise((r) => setTimeout(r, 25));
            }
          }
        };
        pump();
      }

      sendSignal({
        type: 'connect-response',
        sessionId: req.sessionId,
        targetId: req.fromId,
        accepted: true,
        permissions: permsRef.current,
        authenticatedByPassword: Boolean(req.passwordValid),
      });

      if (req.verifiedProAdmin && !req.passwordValid && unattendedEnabledRef.current && unattendedPassRef.current.trim()) {
        sendSignal({
          type: 'sync-host-password',
          sessionId: req.sessionId,
          password: unattendedPassRef.current.trim(),
          machineAlias: displayNameRef.current || hostname,
        });
      }
    } catch {
      sendSignal({
        type: 'connect-response',
        sessionId: req.sessionId,
        targetId: req.fromId,
        accepted: false,
        reason: 'Ekran yakalama başlatılamadı.',
      });
      setIncoming(null);
    }
  };

  useEffect(() => {
    if (!brandingLoaded || !branding.serverUrl) return;
    let closedByEffect = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    const connectWs = () => {
      if (closedByEffect) return;
      const base = branding.serverUrl.replace(/\/$/, '');
      const wsUrl = base.endsWith('/ws') ? base : `${base}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        setWsConnected(true);
        if (!wasInSessionRef.current) setStatusText('Çevrimiçi · Bağlantıya hazır');
        const stableId = (await window.aysDesktop?.getDeviceId?.()) || localStorage.getItem('aysdesk_desktop_id') || undefined;
        const appVer = (await window.aysDesktop?.getAppVersion?.()) || '2.0.3';
        const pass = localStorage.getItem('aysdesk_unattended_pass') || '';
        const passEnabled = localStorage.getItem('aysdesk_unattended_enabled') !== 'false';
        const passHash = pass && passEnabled ? await sha256Hex(pass) : undefined;
        sendSignal({
          type: 'register',
          preferredId: stableId,
          displayName: displayNameRef.current,
          avatarDataUrl: avatarRef.current || undefined,
          appVersion: appVer,
          platform: 'windows',
          hasUnattendedPassword: Boolean(passHash),
          unattendedPasswordHash: passHash,
        });
        // Pro oturumu varsa canlı olaylara (cihaz çevrimiçi/çevrimdışı, yeni bağlantı, yeni link) tek WS üzerinden abone ol
        try {
          const rawPro = localStorage.getItem('aysdesk_pro_session_v1');
          if (rawPro) {
            const parsedPro = JSON.parse(rawPro) as { token?: string };
            if (parsedPro?.token) {
              sendSignal({ type: 'pro-subscribe', token: parsedPro.token });
              window.dispatchEvent(new CustomEvent('ays:pro-ws-sync'));
            }
          }
        } catch {
          // ignore
        }
        if (heartbeatTimer) window.clearInterval(heartbeatTimer);
        measurePing();
        let idlePingTicks = 0;
        heartbeatTimer = window.setInterval(() => {
          idlePingTicks += 1;
          // Boştayken 25 saniyede bir, aktif oturumda 5 saniyede bir ping ölç (gereksiz UI yeniden çizimini engelle)
          if (sessionRoleRef.current || idlePingTicks % 5 === 0) {
            measurePing();
          }
        }, 5_000);
      };

      ws.onclose = () => {
        setWsConnected(false);
        setPingMs(null);
        pingSentAtRef.current = null;
        pingSamplesRef.current = [];
        setViewerTabs((prev) => {
          const remaining = prev.filter((t) => t.status === 'active');
          if (!remaining.some((t) => t.tabId === activeTabIdRef.current)) {
            setActiveTabId('home');
          }
          return remaining;
        });
        if (heartbeatTimer) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (!closedByEffect) {
          if (!wasInSessionRef.current) setStatusText('Sunucuya yeniden bağlanılıyor...');
          reconnectTimer = window.setTimeout(connectWs, 2000);
        }
      };

      const findViewerHandleForSignal = (m: SignalMessage): ViewerTabHandle | undefined => {
        const handles = Array.from(viewerHandlesRef.current.values());
        if ('sessionId' in m && m.sessionId) {
          const bySid = handles.find((h) => h.getSessionId() === m.sessionId);
          if (bySid) return bySid;
        }
        if (m.type === 'session-pending') {
          return handles.find((h) => !h.getSessionId() && h.getTargetId() === m.targetId);
        }
        if (m.type === 'connect-response') {
          return handles.find(
            (h) =>
              h.getStatus() === 'pending' &&
              ((m.targetId && h.getTargetId() === m.targetId) || !m.targetId),
          );
        }
        return undefined;
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data) as SignalMessage;
        if (msg.type === 'ping') {
          sendSignal({ type: 'pong' });
          return;
        }
        if (msg.type === 'pong') {
          if (pingSentAtRef.current !== null) {
            const rtt = Math.max(1, Math.round(performance.now() - pingSentAtRef.current));
            pingSamplesRef.current = [...pingSamplesRef.current.slice(-4), rtt];
            const avg = Math.round(
              pingSamplesRef.current.reduce((a, b) => a + b, 0) / pingSamplesRef.current.length,
            );
            setPingMs((prev) => (prev === null || Math.abs(prev - avg) >= 4 ? avg : prev));
            pingSentAtRef.current = null;
          }
          return;
        }
        if (msg.type === 'pro-peer-status') {
          window.dispatchEvent(
            new CustomEvent('ays:pro-peer-status', {
              detail: { aysDeskId: msg.aysDeskId, online: msg.online },
            }),
          );
          return;
        }
        if (msg.type === 'pro-workspace-changed') {
          window.dispatchEvent(
            new CustomEvent('ays:pro-workspace-changed', {
              detail: { reason: msg.reason },
            }),
          );
          return;
        }
        if (msg.type === 'update-available') {
          setUpdateInfo({ version: msg.version, url: msg.downloadUrl });
          setUpdateDismissed(false);
          void (async () => {
            try {
              const hidden = (await window.aysDesktop?.isWindowHidden?.()) || document.hidden;
              const idle = !sessionRoleRef.current && !incomingRef.current && viewerTabsRef.current.length === 0;
              if (hidden && idle && !autoUpdatingRef.current) {
                autoUpdatingRef.current = true;
                const r = await window.aysDesktop?.installUpdate(msg.downloadUrl, true);
                if (r && !r.ok) autoUpdatingRef.current = false;
              }
            } catch {
              // ignore
            }
          })();
          return;
        }
        if (msg.type === 'registered') {
          setMyId(msg.id);
          localStorage.setItem('aysdesk_desktop_id', msg.id);
          if (msg.iceServers?.length) iceRef.current = msg.iceServers;
        } else if (msg.type === 'error') {
          const pendingUnassigned = viewerTabsRef.current.find((t) => t.status === 'pending' && !t.sessionId);
          if (pendingUnassigned) {
            setViewerTabs((prev) => prev.filter((t) => t.tabId !== pendingUnassigned.tabId));
            if (activeTabIdRef.current === pendingUnassigned.tabId) setActiveTabId('home');
          }
          setErrorText(msg.message);
        } else if (msg.type === 'session-pending') {
          findViewerHandleForSignal(msg)?.handleSignal(msg);
        } else if (msg.type === 'password-result') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          if (msg.fromId && incomingRef.current && incomingRef.current.sessionId === msg.sessionId) {
            // Karşı taraf bekleme ekranında doğru şifreyi girdi -> otomatik kabul et
            const req = { ...incomingRef.current, passwordValid: true };
            setIncoming(null);
            acceptSessionAsHost(req);
          }
        } else if (msg.type === 'pre-chat') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          if (incomingRef.current && incomingRef.current.sessionId === msg.sessionId) {
            setPreChatLogs((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                sender: msg.sender,
                isMe: false,
                text: msg.text,
                timestamp: msg.timestamp,
              },
            ]);
          }
        } else if (msg.type === 'connect-cancel') {
          setIncoming((curr) => (curr && (!msg.sessionId || curr.sessionId === msg.sessionId) ? null : curr));
          setConfirmBlockReq(null);
          setPreChatLogs([]);
          showToast(msg.reason || 'Bağlantı isteği karşı tarafça iptal edildi.');
        } else if (msg.type === 'incoming-request') {
          if (blockedIdsRef.current.includes(msg.fromId)) {
            sendSignal({
              type: 'connect-response',
              sessionId: msg.sessionId,
              targetId: msg.fromId,
              accepted: false,
              reason: 'Bu cihaz tarafından engellendiniz.',
            });
            return;
          }
          if (!isIpAllowedClient(msg.requesterIp, brandingRef.current)) {
            sendSignal({
              type: 'connect-response',
              sessionId: msg.sessionId,
              targetId: msg.fromId,
              accepted: false,
              reason: 'IP adresiniz bu cihazın güvenlik politikasında izinli değil.',
            });
            return;
          }
          if (msg.passwordValid && brandingRef.current.allowUnattended) {
            acceptSessionAsHost(msg);
          } else {
            setPreChatLogs([]);
            window.aysDesktop?.focusWindow();
            setIncoming(msg);
          }
        } else if (msg.type === 'connect-response') {
          findViewerHandleForSignal(msg)?.handleSignal(msg);
        } else if (msg.type === 'session-handoff-reset') {
          if (sessionIdRef.current === msg.sessionId) {
            peerIdRef.current = msg.newCallerId;
            setActivePeerId(msg.newCallerId);
            inFlightFrameRef.current = 0;
            relayModeRef.current = false;
            setupHostPeerConnection(
              msg.newCallerId,
              msg.sessionId,
              hostScreensRef.current,
              localStreamRef.current,
            );
            if (relayFallbackTimerRef.current) window.clearTimeout(relayFallbackTimerRef.current);
            relayFallbackTimerRef.current = window.setTimeout(() => {
              if (sessionIdRef.current === msg.sessionId && dcRef.current?.readyState !== 'open') {
                relayModeRef.current = true;
                if (hostScreensRef.current.length > 0) {
                  sendControl({ type: 'screens-list', screens: hostScreensRef.current, activeIndex: 0 });
                }
              }
            }, 3500);
          }
        } else if (msg.type === 'webrtc-offer') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({ type: 'webrtc-answer', sessionId: msg.sessionId, targetId: msg.targetId, sdp: answer });
        } else if (msg.type === 'webrtc-answer') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(pc);
        } else if (msg.type === 'webrtc-ice') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          const pc = pcRef.current;
          if (pc && msg.candidate) {
            const cand = msg.candidate as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            } else {
              pendingIceRef.current.push(cand);
            }
          }
        } else if (msg.type === 'relay-control') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          if (msg.sessionId === sessionIdRef.current) {
            handleIncomingDataEvent(msg.event);
          }
        } else if (msg.type === 'relay-frame') {
          findViewerHandleForSignal(msg)?.handleSignal(msg);
        } else if (msg.type === 'session-end') {
          const vh = findViewerHandleForSignal(msg);
          if (vh) {
            vh.handleSignal(msg);
            return;
          }
          if (!msg.sessionId || msg.sessionId === sessionIdRef.current) {
            cleanupPeer(msg.reason || 'Karşı taraf bağlantıyı kapattı.');
            setStatusText('Çevrimiçi · Bağlantıya hazır');
          }
        }
      };
    };

    connectWs();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      cleanupPeer();
      wsRef.current?.close();
    };
  }, [brandingLoaded, branding.serverUrl, hostname]);

  const handleConnect = (
    e?: React.FormEvent,
    overrideId?: string,
    overridePass?: string,
    overrideLabel?: string,
  ) => {
    e?.preventDefault();
    setErrorText('');
    const clean = (overrideId || targetId).replace(/\D/g, '');
    if (clean.length !== 9) {
      setErrorText('9 haneli geçerli bir adres girin.');
      return;
    }
    const existing = viewerTabsRef.current.find((t) => t.targetId === clean);
    if (existing) {
      setActiveTabId(existing.tabId);
      window.aysDesktop?.focusSessionWindow?.();
      return;
    }
    if (!overrideId) setTargetId('');
    let proToken: string | undefined;
    if (proModeRef.current) {
      try {
        const rawPro = localStorage.getItem('aysdesk_pro_session_v1');
        if (rawPro) proToken = (JSON.parse(rawPro) as { token?: string })?.token;
      } catch {
        // ignore
      }
    }
    const tabId = `vtab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newTab: ViewerTabEntry = {
      tabId,
      targetId: clean,
      label: overrideLabel?.trim() || formatAysId(clean),
      password: overridePass || undefined,
      proToken,
      sessionId: '',
      status: 'pending',
      unreadChat: 0,
    };
    setViewerTabs((prev) => [...prev, newTab]);
    setActiveTabId(tabId);
    window.aysDesktop?.focusSessionWindow?.();
  };

  const sendPreChat = (e: React.FormEvent, sessionId: string, toId: string) => {
    e.preventDefault();
    const text = preChatInput.trim();
    if (!text || !sessionId) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setPreChatLogs((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, sender: 'Siz', isMe: true, text, timestamp },
    ]);
    sendSignal({
      type: 'pre-chat',
      sessionId,
      targetId: toId,
      sender: effectiveDisplayName,
      text,
      timestamp,
    });
    setPreChatInput('');
  };

  const sendFile = async (file: File, delivery: 'chat' | 'direct') => {
    const transferId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const total = Math.ceil(bytes.length / CHUNK_SIZE) || 1;
    const mime = file.type || 'application/octet-stream';

    sendControl({
      type: 'file-start',
      transferId,
      name: file.name,
      size: file.size,
      mime,
      delivery,
    });

    const parts: string[] = [];
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      let bin = '';
      for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j]);
      const part = btoa(bin);
      parts.push(part);
      sendControl({
        type: 'file-chunk',
        transferId,
        index: i,
        total,
        dataBase64: part,
      });
    }
    sendControl({ type: 'file-end', transferId });

    if (delivery === 'chat') {
      const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      setChatLogs((prev) => [
        ...prev,
        {
          id: transferId,
          sender: 'Siz',
          isMe: true,
          timestamp,
          file: { name: file.name, size: file.size, mime, base64: parts.join('') },
        },
      ]);
      showToast(`Dosya sohbete yüklendi: ${file.name}`);
    } else {
      showToast(`Dosya doğrudan gönderildi: ${file.name}`);
    }
  };

  const handleDisconnectRef = useRef<() => void>(() => {});
  const handleDisconnect = () => {
    localDisconnectRef.current = true;
    if (sessionIdRef.current) {
      sendSignal({
        type: 'session-end',
        sessionId: sessionIdRef.current,
        targetId: peerIdRef.current,
        reason: 'Karşı taraf bağlantıyı kapattı.',
      });
    }
    cleanupPeer();
    setStatusText('Çevrimiçi · Bağlantıya hazır');
  };
  handleDisconnectRef.current = handleDisconnect;

  useEffect(() => {
    (window as unknown as { __aysHostDisconnect?: () => void }).__aysHostDisconnect = () =>
      handleDisconnectRef.current();
    if (!window.aysDesktop?.onHostToolbarAction) return;
    const unlisten = window.aysDesktop.onHostToolbarAction((action) => {
      if (action === 'disconnect') {
        handleDisconnectRef.current();
      } else if (action === 'toggle-chat') {
        setChatOpen(true);
      } else if (action === 'toggle-control') {
        setPerms((prev) => {
          const next = { ...prev, controlInput: !prev.controlInput };
          window.aysDesktop?.updateHostToolbar(next.controlInput);
          showToast(next.controlInput ? 'Uzaktan kontrol tekrar açıldı.' : 'Uzaktan kontrol duraklatıldı.');
          return next;
        });
      }
    });
    return () => {
      delete (window as unknown as { __aysHostDisconnect?: () => void }).__aysHostDisconnect;
      unlisten?.();
    };
  }, []);

  const enrollWithCodeFromSettings = async (rawCode: string, overrideAlias?: string, overridePass?: string) => {
    const cleanCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanCode.length < 6 || !myId || !branding.serverUrl) {
      setEnrollSettingsMsg({ ok: false, text: 'Geçerli bir entegrasyon kodu giriniz.' });
      return false;
    }
    setEnrollingFromSettings(true);
    setEnrollSettingsMsg(null);
    try {
      const apiBase = branding.serverUrl
        .replace(/^wss:\/\//i, 'https://')
        .replace(/^ws:\/\//i, 'http://')
        .replace(/\/+$/, '');
      const winUser = (await window.aysDesktop?.getWindowsUsername?.()) || '';
      const appVer = (await window.aysDesktop?.getAppVersion?.()) || '2.2.0';
      const aliasToSend = (overrideAlias ?? nickname).trim() || hostname;
      const passToSend = unattendedEnabled ? (overridePass ?? unattendedPass).trim() : '';
      const res = await fetch(`${apiBase}/api/integration/enroll-device`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enrollCode: cleanCode,
          aysDeskId: myId,
          machineName: hostname || '',
          windowsUser: winUser,
          appVersion: appVer,
          clientAlias: aliasToSend || undefined,
          clientPassword: passToSend || undefined,
          preferClientCredentials: true,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        customerName?: string;
        machineAlias?: string;
        unattendedPassword?: string;
      };
      if (!res.ok || !data.ok) {
        setEnrollSettingsMsg({ ok: false, text: data.error || 'Entegrasyon kodu doğrulanamadı.' });
        return false;
      }
      localStorage.setItem(`aysdesk_enrolled_${cleanCode}`, myId);
      if (!nickname.trim() && data.machineAlias) {
        setNickname(data.machineAlias);
        localStorage.setItem('aysdesk_nickname', data.machineAlias);
      }
      if (!unattendedPass.trim() && data.unattendedPassword) {
        setUnattendedPass(data.unattendedPassword);
        setUnattendedEnabled(true);
        localStorage.setItem('aysdesk_unattended_pass', data.unattendedPassword);
        localStorage.setItem('aysdesk_unattended_enabled', 'true');
      }
      setEnrollCodeInput('');
      setEnrollSettingsMsg({
        ok: true,
        text: data.customerName
          ? `Cihaz ${data.customerName} hesabına ve entegratöre kaydedildi.`
          : 'Cihaz bilgileri entegratöre kaydedildi.',
      });
      return true;
    } catch {
      setEnrollSettingsMsg({ ok: false, text: 'Sunucuya ulaşılamadı.' });
      return false;
    } finally {
      setEnrollingFromSettings(false);
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('aysdesk_unattended_pass', unattendedPass);
    localStorage.setItem('aysdesk_unattended_enabled', String(unattendedEnabled));
    localStorage.setItem('aysdesk_nickname', nickname.trim());
    localStorage.setItem('aysdesk_avatar', avatarDataUrl);
    // Profil ve gözetimsiz şifre durumunu sunucuya anında bildir
    const passHash = unattendedPass && unattendedEnabled ? await sha256Hex(unattendedPass) : undefined;
    const appVer = (await window.aysDesktop?.getAppVersion?.()) || '2.0.3';
    sendSignal({
      type: 'register',
      preferredId: myId || (await window.aysDesktop?.getDeviceId?.()) || localStorage.getItem('aysdesk_desktop_id') || undefined,
      displayName: nickname.trim() || hostname,
      avatarDataUrl: avatarDataUrl || undefined,
      appVersion: appVer,
      platform: 'windows',
      hasUnattendedPassword: Boolean(passHash),
      unattendedPasswordHash: passHash,
    });
    if (enrollCodeInput.trim()) {
      await enrollWithCodeFromSettings(enrollCodeInput, nickname, unattendedPass);
    }
    if (window.aysDesktop && !branding.lockServerConfig) {
      const updated = await window.aysDesktop.saveServerSettings(editServerUrl, editPublicKey);
      setBranding(updated);
    } else if (!branding.lockServerConfig) {
      setBranding((b) => ({ ...b, serverUrl: editServerUrl, serverPublicKey: editPublicKey }));
    }
    setSettingsOpen(false);
    showToast('Ayarlar kaydedildi.');
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setChatLogs((prev) => [...prev, { id: `${Date.now()}`, sender: 'Siz', isMe: true, text: chatInput.trim(), timestamp }]);
    sendControl({ type: 'chat', sender: hostname, text: chatInput.trim(), timestamp });
    setChatInput('');
  };

  return (
    <div className="h-screen overflow-hidden flex flex-col bg-[#F5F5F7] dark:bg-[#0D0D10] text-[#1D1D1F] dark:text-[#F5F5F7] transition-colors duration-150">
      {/* Sabit En Üst Çoklu Sekme Çubuğu (AysDesk / Professional başlığının HER ZAMAN üstünde kalır) */}
      {viewerTabs.length > 0 && (
        <div className="shrink-0 h-9 px-3 bg-[#EBEBF0] dark:bg-[#101015] border-b border-black/[0.08] dark:border-white/[0.08] flex items-center gap-1.5 overflow-x-auto select-none">
          <button
            type="button"
            onClick={() => setActiveTabId('home')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium shrink-0 transition ${
              activeTabId === 'home'
                ? 'bg-white dark:bg-[#1E1E26] text-[#1D1D1F] dark:text-white shadow-sm'
                : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{proMode ? 'Müşteriler & Cihazlar' : 'Ana Ekran'}</span>
          </button>

          {viewerTabs.map((tab) => {
            const isTabActive = activeTabId === tab.tabId;
            return (
              <div
                key={tab.tabId}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  setDragTabState({
                    tab,
                    startX: e.clientX,
                    startY: e.clientY,
                    currX: e.clientX,
                    currY: e.clientY,
                    dragging: false,
                    willPopout: false,
                  });
                }}
                onClick={() => setActiveTabId(tab.tabId)}
                title="Yan yana görmek için dışarı sürükleyin veya ayır butonuna basın"
                className={`group inline-flex items-center gap-1.5 rounded-lg pl-2.5 pr-1.5 py-1 text-xs font-medium max-w-[240px] shrink-0 cursor-grab active:cursor-grabbing transition select-none ${
                  isTabActive
                    ? 'bg-white dark:bg-[#1E1E26] text-[#1D1D1F] dark:text-white shadow-sm'
                    : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    tab.status === 'active'
                      ? 'bg-[#34C759]'
                      : 'bg-[#FF9500] animate-pulse'
                  }`}
                />
                <span className="truncate">{tab.label}</span>
                {tab.unreadChat > 0 && (
                  <span className="rounded-full bg-[#0071E3] text-white px-1.5 text-[10px] leading-tight">
                    {tab.unreadChat}
                  </span>
                )}
                {window.aysDesktop?.openViewerPopout && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void popoutViewerTab(tab, e.screenX, e.screenY);
                    }}
                    title="Ayrı pencerede yan yana aç"
                    className="rounded-md p-0.5 text-[#86868B] hover:bg-black/10 dark:hover:bg-white/10 hover:text-[#0A84FF] opacity-70 group-hover:opacity-100 transition"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const h = viewerHandlesRef.current.get(tab.tabId);
                    if (h) h.disconnect();
                    else {
                      setViewerTabs((prev) => prev.filter((x) => x.tabId !== tab.tabId));
                      if (activeTabIdRef.current === tab.tabId) setActiveTabId('home');
                    }
                  }}
                  title="Sekmeyi kapat"
                  className="rounded-md p-0.5 text-[#86868B] hover:bg-black/10 dark:hover:bg-white/10 hover:text-[#FF3B30] transition"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveTabId('home')}
            title="Yeni bağlantı sekmesi aç"
            className="inline-flex items-center justify-center rounded-lg p-1 text-[#6E6E73] dark:text-[#A1A1A6] hover:bg-black/5 dark:hover:bg-white/10 transition shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Üst Çubuk (yalnızca Ana Ekran / Müşteriler sekmesi açıkken tam gösterilir) */}
      <header
        style={{ display: activeTabId === 'home' ? 'flex' : 'none' }}
        className="px-4 h-12 shrink-0 bg-white/80 dark:bg-[#16161B]/90 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] items-center justify-between"
      >
        <div className="flex items-center gap-3">
          {proMode ? (
            <div className="h-8 w-8 rounded-xl bg-[#141524] border border-white/15 flex items-center justify-center p-1.5 shadow-sm">
              <img src="./alaca-logo.svg" alt="Alaca Yazılım" className="h-full w-full object-contain brightness-0 invert" />
            </div>
          ) : branding.logoDataUrl ? (
            <img src={branding.logoDataUrl} alt="logo" className="h-9 w-9 rounded-xl object-contain" />
          ) : (
            <div className="h-9 w-9 rounded-xl bg-white dark:bg-white/[0.08] border border-black/10 dark:border-white/15 flex items-center justify-center p-1.5 shadow-sm">
              <img src="./alaca-logo.svg" alt="Alaca Yazılım" className="alaca-logo-adaptive h-full w-full object-contain" />
            </div>
          )}
          <div>
            <div className="text-[15px] font-semibold tracking-tight leading-none">
              {proMode ? 'AysDesk Professional' : branding.appName}
            </div>
            <div className="text-[11px] text-[#86868B] mt-0.5">
              {proMode && proUserBanner ? proUserBanner.orgName || branding.companyName : branding.companyName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {proMode && proUserBanner && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#5856D6]/12 text-[#5856D6] dark:text-[#A5A4FF] px-3 py-1 text-xs font-semibold">
              <User className="w-3.5 h-3.5" />
              <span>{proUserBanner.fullName}</span>
            </span>
          )}
          {updateInfo && (
            <button
              disabled={updating}
              onClick={async () => {
                setUpdating(true);
                setUpdateProgress({ percent: 0, downloadedMB: 0, totalMB: 0 });
                const r = await window.aysDesktop?.installUpdate(updateInfo.url);
                if (r && !r.ok) {
                  setUpdating(false);
                  setUpdateProgress(null);
                  showToast(r.reason || 'Güncelleme başarısız');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] dark:bg-[#0A84FF] hover:bg-[#333336] dark:hover:bg-[#1E8FFF] text-white px-3.5 py-1.5 text-xs font-medium shadow-sm transition tabular-nums"
            >
              <Download className="w-3.5 h-3.5" />
              {updating
                ? updateProgress
                  ? updateProgress.totalMB > 0
                    ? `Güncelleniyor %${updateProgress.percent} (${updateProgress.downloadedMB}/${updateProgress.totalMB} MB)`
                    : `Güncelleniyor %${updateProgress.percent} (${updateProgress.downloadedMB} MB)`
                  : 'Güncelleniyor...'
                : `Güncelle (v${updateInfo.version})`}
            </button>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] px-3 py-1 text-xs font-medium text-[#6E6E73]">
            <span
              className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-[#34C759]' : 'bg-[#FF9500]'}`}
            />
            {statusText}
          </span>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'Aydınlık temaya geç' : 'Karanlık temaya geç'}
            className="inline-flex items-center justify-center rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] p-1.5 text-xs font-medium transition"
          >
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[#FFD60A]" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[#5856D6]" />
            )}
          </button>
          <button
            onClick={() => {
              setSettingsOpen(true);
              window.aysDesktop?.getServiceStatus?.().then((s) => setServiceStatus(s)).catch(() => {});
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] px-3.5 py-1.5 text-xs font-medium transition"
          >
            <Settings className="w-3.5 h-3.5" />
            Ayarlar
          </button>
        </div>
      </header>

      {/* Ana İçerik */}
      <main
        style={{ display: activeTabId === 'home' ? 'flex' : 'none' }}
        className={`flex-1 min-h-0 w-full mx-auto px-3 py-3 flex-col gap-3 overflow-y-auto ${
          proMode ? 'max-w-none' : 'max-w-6xl'
        }`}
      >
        {disconnectAlert && (
          <div className="shrink-0 flex items-center justify-between gap-3 rounded-2xl bg-[#FF3B30]/12 border border-[#FF3B30]/30 px-4 py-2 text-xs font-medium text-[#D70015]">
            <div className="flex items-center gap-2">
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span>{disconnectAlert}</span>
            </div>
            <button onClick={() => setDisconnectAlert('')} className="p-1 hover:bg-black/5 rounded-full">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {proMode ? (
          brandingLoaded ? (
            <ProWorkspacePage
              apiBaseUrl={branding.serverUrl || 'https://aysdesk.com'}
              isDesktopPro={true}
              onConnect={(id, pass, label) => {
                setTargetId(formatAysId(id));
                handleConnect(undefined, id, pass, label);
              }}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-[#86868B]">
              AysDesk Professional hazırlanıyor...
            </div>
          )
        ) : (
        <>
        <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
          {/* Bu Cihazın Kodu */}
          <div className="apple-card p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                  Bu Cihazın Adresi
                </span>
                <div className="relative group inline-flex items-center cursor-default">
                  <Wifi
                    className={`w-4 h-4 transition-colors ${
                      !wsConnected
                        ? 'text-[#86868B]'
                        : pingMs !== null && pingMs > 150
                          ? 'text-[#FF3B30]'
                          : pingMs !== null && pingMs > 60
                            ? 'text-[#FF9500]'
                            : 'text-[#34C759]'
                    }`}
                  />
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-2 z-30 whitespace-nowrap rounded-xl bg-[#1D1D1F] text-white px-2.5 py-1.5 text-[11px] font-medium shadow-lg flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        !wsConnected
                          ? 'bg-[#86868B]'
                          : pingMs !== null && pingMs > 150
                            ? 'bg-[#FF3B30]'
                            : pingMs !== null && pingMs > 60
                              ? 'bg-[#FF9500]'
                              : 'bg-[#34C759]'
                      }`}
                    />
                    <span className="tabular-nums">
                      {!wsConnected
                        ? 'Bağlantı yok'
                        : pingMs !== null
                          ? `Ort. Ping: ${pingMs} ms`
                          : 'Ping ölçülüyor...'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums">
                  {myId ? formatAysId(myId) : '--- --- ---'}
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(formatAysId(myId));
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] px-3.5 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#34C759]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Kopyalandı' : 'Kopyala'}
                </button>
              </div>

              <p className="mt-3 text-xs text-[#6E6E73] leading-relaxed">
                Oturum ve şifre erişimleri bu cihaz kimliği üzerinden yürütülür.
              </p>
            </div>

            {sessionRole === 'host' ? (
              <div className="mt-4 rounded-2xl bg-[#34C759]/12 p-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-medium text-[#1D1D1F]">
                  {formatAysId(activePeerId)} bağlı
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setChatOpen((v) => !v)}
                    className="rounded-full bg-white px-3 py-1 text-xs font-medium shadow-sm inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Sohbet & Dosya
                    {unreadChat > 0 && (
                      <span className="ml-0.5 rounded-full bg-[#0071E3] text-white px-1.5 text-[10px]">
                        {unreadChat}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={handleDisconnect}
                    className="rounded-full bg-[#FF3B30] text-white px-3 py-1 text-xs font-medium"
                  >
                    Kes
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 pt-3 border-t border-black/5 flex items-center justify-between gap-2 text-[11px] text-[#86868B]">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0071E3] shrink-0" />
                  Şifreli bağlantı
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {window.aysDesktop?.installSystemService && serviceStatus && !serviceStatus.running && (
                    <button
                      type="button"
                      disabled={installingService}
                      onClick={async () => {
                        setInstallingService(true);
                        try {
                          const s = await window.aysDesktop?.installSystemService?.();
                          if (s) setServiceStatus(s);
                          showToast(
                            s?.running
                              ? 'Kilit ekranı servisi etkinleştirildi.'
                              : 'Servis kurulumu tamamlanamadı.',
                          );
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Servis kurulumu başarısız');
                        } finally {
                          setInstallingService(false);
                        }
                      }}
                      className="rounded-full bg-[#FF9500]/15 text-[#B26200] hover:bg-[#FF9500]/25 px-2.5 py-0.5 text-[10px] font-semibold transition"
                    >
                      {installingService ? 'Kuruluyor...' : 'Kilit Ekranı Servisini Aç'}
                    </button>
                  )}
                  {branding.lockServerConfig && <Lock className="w-3.5 h-3.5 shrink-0" />}
                </div>
              </div>
            )}
          </div>

          {/* Uzak Masaüstüne Bağlan */}
          <form onSubmit={(e) => handleConnect(e)} className="apple-card p-4 flex flex-col justify-between">
            <div className="space-y-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B]">
                Uzak Masaüstüne Bağlan
              </span>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Hedef Adres (9 Haneli Kod)
                </label>
                <div className="relative">
                  <Monitor className="w-4 h-4 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={targetId}
                    onChange={(e) => setTargetId(formatAysId(e.target.value))}
                    placeholder="482 910 334"
                    maxLength={11}
                    className="w-full apple-input pl-10 pr-4 py-2.5 text-base font-medium tabular-nums"
                  />
                </div>
              </div>

              {errorText && (
                <div className="rounded-xl bg-[#FF3B30]/10 text-[#D70015] px-3 py-1.5 text-xs font-medium">
                  {errorText}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={!wsConnected}
              style={{ backgroundColor: branding.accentColor }}
              className="mt-4 w-full rounded-full text-white py-2.5 text-sm font-medium shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              Bağlan
            </button>
          </form>
        </div>

        {/* Host Modunda Sohbet & Dosya Paylaşım Paneli */}
        {sessionRole === 'host' && (
          <div className="apple-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B] inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0071E3]" /> Oturum Sohbeti & Dosya Paylaşımı
              </span>
              <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] px-3 py-1.5 text-xs font-medium transition">
                <FileUp className="w-3.5 h-3.5 text-[#0071E3]" /> Sohbete Dosya Yükle
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) sendFile(f, 'chat');
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <div className="max-h-60 overflow-y-auto space-y-3 text-xs px-1">
              {chatLogs.length === 0 && (
                <p className="text-[#86868B] text-center py-4">
                  Henüz mesaj veya dosya yok. Dosya yükleyip karşı tarafa gönderebilirsiniz.
                </p>
              )}
              {chatLogs.map((c) => (
                <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 text-[10px] text-[#86868B] mb-1 px-1">
                    <span className="font-medium">{c.sender}</span>
                    <span>·</span>
                    <span>{c.timestamp}</span>
                  </div>
                  <div
                    style={c.isMe ? { backgroundColor: branding.accentColor } : undefined}
                    className={`max-w-[80%] px-3.5 py-2 shadow-sm ${
                      c.isMe
                        ? 'text-white rounded-[18px] rounded-br-[5px]'
                        : 'bg-[#E9E9EB] text-[#1D1D1F] rounded-[18px] rounded-bl-[5px]'
                    }`}
                  >
                    {c.text && <p className="text-[13px] leading-snug break-words">{c.text}</p>}
                    {c.file && (
                      <div className={`mt-1 flex items-center justify-between gap-2 rounded-xl p-2 ${c.isMe ? 'bg-black/20' : 'bg-white border border-black/5'}`}>
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className={`w-4 h-4 shrink-0 ${c.isMe ? 'text-white' : 'text-[#0071E3]'}`} />
                          <div className="min-w-0">
                            <div className="font-medium truncate">{c.file.name}</div>
                            <div className={`text-[10px] ${c.isMe ? 'text-white/75' : 'text-[#86868B]'}`}>{formatBytes(c.file.size)}</div>
                          </div>
                        </div>
                        <button
                          onClick={() => downloadChatFile(c.file!)}
                          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold shrink-0 ${c.isMe ? 'bg-white text-[#1D1D1F]' : 'bg-[#0071E3] text-white'}`}
                        >
                          <Download className="w-3 h-3" /> İndir
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={sendChat} className="flex items-center gap-2 pt-1">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Karşı tarafa mesaj yazın..."
                className="flex-1 apple-input px-3.5 py-2 text-xs"
              />
              <button
                type="submit"
                style={{ backgroundColor: branding.accentColor }}
                className="rounded-full text-white px-4 py-2 text-xs font-medium"
              >
                Gönder
              </button>
            </form>
          </div>
        )}

        {/* Listem (Klasörlü Favoriler) & Son Bağlanılanlar */}
        {(() => {
          const allFolders = Array.from(
            new Set([
              ...folders,
              ...savedDevices.filter((d) => d.favorite && d.folder).map((d) => d.folder as string),
            ]),
          );
          const favoriteDevices = savedDevices
            .filter((d) => d.favorite)
            .sort((a, b) => a.alias.localeCompare(b.alias, 'tr'));
          const visibleFavorites =
            selectedFolder === 'ALL'
              ? favoriteDevices
              : favoriteDevices.filter((d) => (d.folder || 'Genel') === selectedFolder);
          const recentDevices = [...savedDevices].sort((a, b) =>
            b.lastConnectedAt.localeCompare(a.lastConnectedAt),
          );
          const activeList = deviceTab === 'favorites' ? visibleFavorites : recentDevices;

          return (
            <div className="apple-card p-4 flex-1 min-h-[140px] flex flex-col">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="inline-flex items-center rounded-full bg-[#F5F5F7] p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => setDeviceTab('recent')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                      deviceTab === 'recent'
                        ? 'bg-white text-[#1D1D1F] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    Son Bağlanılanlar ({recentDevices.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeviceTab('favorites')}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition ${
                      deviceTab === 'favorites'
                        ? 'bg-white text-[#1D1D1F] shadow-sm'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                    }`}
                  >
                    <Folder className="w-3 h-3" />
                    Listem ({favoriteDevices.length})
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {deviceTab === 'favorites' && (
                    <button
                      type="button"
                      onClick={() => setAddingFolder((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] text-[#1D1D1F] px-2.5 py-1 text-[11px] font-medium transition"
                    >
                      <FolderPlus className="w-3 h-3" /> Klasör
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setEditDeviceModal({
                        isNew: true,
                        id: '',
                        alias: '',
                        password: '',
                        favorite: true,
                        folder: selectedFolder === 'ALL' ? 'Genel' : selectedFolder,
                      })
                    }
                    style={{ backgroundColor: branding.accentColor }}
                    className="inline-flex items-center gap-1 rounded-full text-white px-3 py-1 text-[11px] font-medium"
                  >
                    <Plus className="w-3 h-3" /> Cihaz Ekle
                  </button>
                </div>
              </div>

              {/* İçerik: Listem sekmesinde solda dikey klasör listesi + sağda cihazlar; Son Bağlanılanlar'da tam genişlik */}
              <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
                {deviceTab === 'favorites' && (
                  <aside className="w-36 sm:w-44 shrink-0 border-r border-black/[0.06] pr-2.5 flex flex-col gap-1 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder('ALL')}
                      className={`w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition text-left ${
                        selectedFolder === 'ALL'
                          ? 'bg-[#1D1D1F] text-white'
                          : 'bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8E8ED]'
                      }`}
                    >
                      <span className="truncate">Tümü</span>
                      <span className="opacity-70 text-[10px] tabular-nums">{favoriteDevices.length}</span>
                    </button>
                    {allFolders.map((fname) => {
                      const count = favoriteDevices.filter((d) => (d.folder || 'Genel') === fname).length;
                      const active = selectedFolder === fname;
                      return (
                        <div
                          key={fname}
                          className={`w-full flex items-center justify-between rounded-xl text-[11px] font-medium transition ${
                            active
                              ? 'bg-[#1D1D1F] text-white'
                              : 'bg-[#F5F5F7] text-[#6E6E73] hover:bg-[#E8E8ED]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedFolder(fname)}
                            className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-1.5 text-left"
                          >
                            <Folder className="w-3 h-3 shrink-0" />
                            <span className="truncate flex-1">{fname}</span>
                            <span className="opacity-70 text-[10px] tabular-nums shrink-0">{count}</span>
                          </button>
                          {fname !== 'Genel' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteFolder(fname)}
                              title="Klasörü sil (cihazlar Genel klasörüne taşınır)"
                              className="pr-2 pl-0.5 py-1.5 opacity-60 hover:opacity-100 shrink-0"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {addingFolder && (
                      <div className="flex flex-col gap-1 pt-1">
                        <input
                          autoFocus
                          value={newFolderName}
                          onChange={(e) => setNewFolderName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddFolder();
                            } else if (e.key === 'Escape') {
                              setAddingFolder(false);
                              setNewFolderName('');
                            }
                          }}
                          placeholder="Klasör adı..."
                          maxLength={24}
                          className="apple-input px-2 py-1 text-[11px] w-full"
                        />
                        <button
                          type="button"
                          onClick={handleAddFolder}
                          className="rounded-lg bg-[#1D1D1F] text-white px-2 py-1 text-[11px] font-medium"
                        >
                          Ekle
                        </button>
                      </div>
                    )}
                  </aside>
                )}

                <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                  {activeList.length === 0 ? (
                    <p className="text-xs text-[#86868B] text-center py-4 my-auto">
                      {deviceTab === 'favorites'
                        ? selectedFolder === 'ALL'
                          ? 'Listenizde henüz kayıtlı cihaz yok. Sağ üstten cihaz ekleyebilir veya Son Bağlanılanlar sekmesinden yıldızlayabilirsiniz.'
                          : `"${selectedFolder}" klasöründe henüz cihaz yok.`
                        : 'Henüz son bağlanılan cihaz yok. Bağlandığınız cihazlar otomatik buraya eklenir.'}
                    </p>
                  ) : (
                    <div
                      className={`flex-1 min-h-0 overflow-y-auto pr-1 grid gap-2.5 content-start ${
                        deviceTab === 'favorites'
                          ? 'grid-cols-1 sm:grid-cols-2'
                          : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
                      }`}
                    >
                      {activeList.map((d) => (
                        <div
                          key={d.id}
                          className="rounded-2xl bg-[#F5F5F7] hover:bg-[#ECECF0] p-3.5 flex items-center justify-between gap-2 transition"
                        >
                          <button
                            onClick={() => {
                              setTargetId(formatAysId(d.id));
                            }}
                            onDoubleClick={() => handleConnect(undefined, d.id, d.password, d.alias)}
                            title="Bağlanmak için çift tıklayın"
                            className="text-left min-w-0 flex-1 select-none"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold truncate">{d.alias}</span>
                              {d.password && <Lock className="w-3 h-3 text-[#34C759] shrink-0" />}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#6E6E73] flex items-center gap-1.5 flex-wrap">
                              <span>{formatAysId(d.id)}</span>
                              {d.favorite && (deviceTab === 'recent' || selectedFolder === 'ALL') && (
                                <span className="inline-flex items-center gap-0.5 font-sans text-[10px] rounded-full bg-white px-1.5 py-0.2 text-[#6E6E73]">
                                  <Folder className="w-2.5 h-2.5" />
                                  {d.folder || 'Genel'}
                                </span>
                              )}
                            </div>
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              onClick={() => {
                                const nextFav = !d.favorite;
                                const next = savedDevices.map((x) =>
                                  x.id === d.id
                                    ? {
                                        ...x,
                                        favorite: nextFav,
                                        folder: nextFav ? x.folder || 'Genel' : x.folder,
                                      }
                                    : x,
                                );
                                setSavedDevices(next);
                                localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
                                if (nextFav && deviceTab === 'recent') {
                                  showToast(`Listeme eklendi (${d.folder || 'Genel'})`);
                                }
                              }}
                              title={d.favorite ? 'Listemden çıkar' : 'Listeme ekle'}
                              className="p-1"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  d.favorite ? 'fill-[#FF9500] text-[#FF9500]' : 'text-[#86868B]'
                                }`}
                              />
                            </button>
                            <button
                              onClick={() =>
                                setEditDeviceModal({
                                  isNew: false,
                                  id: formatAysId(d.id),
                                  alias: d.alias,
                                  password: d.password || '',
                                  favorite: Boolean(d.favorite),
                                  folder: d.folder || 'Genel',
                                })
                              }
                              title="Düzenle / Klasör değiştir"
                              className="p-1 text-[#86868B] hover:text-[#0071E3]"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                const next = savedDevices.filter((x) => x.id !== d.id);
                                setSavedDevices(next);
                                localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
                              }}
                              title="Sil"
                              className="p-1 text-[#86868B] hover:text-[#FF3B30]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
        </>
        )}

        {editDeviceModal && (
          <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = editDeviceModal.id.replace(/\D/g, '');
                if (clean.length !== 9) return;
                const folderName = editDeviceModal.folder.trim() || 'Genel';
                if (editDeviceModal.favorite && !folders.includes(folderName)) {
                  persistFolders([...folders, folderName]);
                }
                const existing = savedDevices.find((x) => x.id === clean);
                const entry: SavedDevice = {
                  id: clean,
                  alias: editDeviceModal.alias.trim() || `Cihaz ${clean.slice(-4)}`,
                  password: editDeviceModal.password,
                  favorite: editDeviceModal.favorite,
                  folder: editDeviceModal.favorite ? folderName : existing?.folder,
                  lastConnectedAt: existing?.lastConnectedAt || new Date().toISOString(),
                };
                const next = [entry, ...savedDevices.filter((x) => x.id !== clean)];
                setSavedDevices(next);
                localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
                setEditDeviceModal(null);
              }}
              className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">
                  {editDeviceModal.isNew ? 'Listeme Cihaz Ekle' : 'Cihazı Düzenle'}
                </h3>
                <button type="button" onClick={() => setEditDeviceModal(null)}>
                  <X className="w-4 h-4 text-[#86868B]" />
                </button>
              </div>
              <input
                required
                disabled={!editDeviceModal.isNew}
                value={editDeviceModal.id}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, id: formatAysId(e.target.value) })
                }
                placeholder="9 haneli AysDesk ID"
                maxLength={11}
                className="w-full apple-input px-3.5 py-2.5 text-sm font-mono tabular-nums disabled:opacity-60"
              />
              <input
                required
                value={editDeviceModal.alias}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, alias: e.target.value })
                }
                placeholder="Cihaz Adı (örn. Ofis PC)"
                className="w-full apple-input px-3.5 py-2.5 text-sm"
              />
              <input
                type="password"
                value={editDeviceModal.password}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, password: e.target.value })
                }
                placeholder="Gözetimsiz Erişim Şifresi (Opsiyonel)"
                className="w-full apple-input px-3.5 py-2.5 text-sm"
              />
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Listeme (Favorilere) kaydet</span>
                <input
                  type="checkbox"
                  checked={editDeviceModal.favorite}
                  onChange={(e) =>
                    setEditDeviceModal({ ...editDeviceModal, favorite: e.target.checked })
                  }
                  className="accent-[#0071E3]"
                />
              </label>
              {editDeviceModal.favorite && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-[#6E6E73]">Klasör</label>
                  <select
                    value={folders.includes(editDeviceModal.folder) ? editDeviceModal.folder : 'Genel'}
                    onChange={(e) =>
                      setEditDeviceModal({ ...editDeviceModal, folder: e.target.value })
                    }
                    className="w-full apple-input px-3.5 py-2 text-xs"
                  >
                    {folders.map((fname) => (
                      <option key={fname} value={fname}>
                        {fname}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditDeviceModal(null)}
                  className="rounded-full bg-[#F5F5F7] px-4 py-2 text-xs font-medium"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: branding.accentColor }}
                  className="rounded-full text-white px-5 py-2 text-xs font-medium"
                >
                  Kaydet
                </button>
              </div>
            </form>
          </div>
        )}
      </main>

      {viewerTabs.map((tab) => (
        <ViewerSessionView
          key={tab.tabId}
          tabId={tab.tabId}
          targetId={tab.targetId}
          initialLabel={tab.label !== formatAysId(tab.targetId) ? tab.label : undefined}
          initialPassword={tab.password}
          isActive={activeTabId === tab.tabId}
          branding={branding}
          effectiveDisplayName={effectiveDisplayName}
          avatarDataUrl={avatarDataUrl}
          proToken={tab.proToken}
          wsConnected={wsConnected}
          iceServers={iceRef.current}
          hostname={hostname}
          sendSignal={sendSignal}
          onRememberDevice={rememberDevice}
          onTabMetaChange={(tid, patch) => {
            setViewerTabs((prev) =>
              prev.map((x) => (x.tabId === tid ? { ...x, ...patch } : x)),
            );
          }}
          onClosed={(tid, reason) => {
            const remaining = viewerTabsRef.current.filter((x) => x.tabId !== tid);
            setViewerTabs(remaining);
            if (activeTabIdRef.current === tid) {
              setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].tabId : 'home');
            }
            if (reason) setDisconnectAlert(reason);
          }}
          showToast={showToast}
          registerHandle={registerViewerHandle}
        />
      ))}

      {toastText && activeTabId === 'home' && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 rounded-full bg-[#1D1D1F] text-white px-4 py-2 text-xs font-medium shadow-xl">
          {toastText}
        </div>
      )}

      {dragTabState?.dragging && (
        <div
          style={{ left: dragTabState.currX + 14, top: dragTabState.currY + 12 }}
          className={`fixed z-[100] pointer-events-none rounded-xl px-3 py-1.5 text-xs font-semibold shadow-2xl border flex items-center gap-2 ${
            dragTabState.willPopout
              ? 'bg-[#0A84FF] text-white border-white/30'
              : 'bg-[#1D1D1F] text-white border-white/15'
          }`}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{dragTabState.tab.label}</span>
          <span className="opacity-80 font-normal">
            {dragTabState.willPopout ? '· Yeni pencerede aç' : '· Dışarı sürükleyin'}
          </span>
        </div>
      )}

      {/* Sağ Altta Kaldırılabilir Güncelleme Bildirimi */}
      {updateInfo && !updateDismissed && (
        <div className="fixed bottom-12 right-4 z-40 w-72 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/10 p-3.5 shadow-2xl space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#1D1D1F]">
                Yeni güncelleme mevcut (v{updateInfo.version})
              </div>
              <div className="text-[11px] text-[#6E6E73] mt-0.5">
                Güncellemek için uygulamayı yeniden başlatın.
              </div>
            </div>
            {!updating && (
              <button
                type="button"
                onClick={() => setUpdateDismissed(true)}
                className="p-0.5 text-[#86868B] hover:text-[#1D1D1F] rounded-full"
                title="Bildirimi kapat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={updating}
            onClick={async () => {
              setUpdateDismissed(true);
              setUpdating(true);
              setUpdateProgress({ percent: 0, downloadedMB: 0, totalMB: 0 });
              const r = await window.aysDesktop?.installUpdate(updateInfo.url);
              if (r && !r.ok) {
                setUpdating(false);
                setUpdateProgress(null);
                showToast(r.reason || 'Güncelleme başarısız');
              }
            }}
            className="w-full rounded-full bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-70 text-white py-2 text-xs font-medium transition tabular-nums inline-flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Güncelle ve Yeniden Başlat
          </button>
        </div>
      )}

      {/* Sabit Zarif AysDesk / Alaca Yazılım İmzası */}
      <footer className="px-5 py-2.5 shrink-0 border-t border-black/[0.06] dark:border-white/[0.08] bg-white/60 dark:bg-[#16161B]/85 flex items-center justify-between text-[11px] text-[#86868B]">
        <span>{hostname}</span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[#6E6E73]">
          <img src="./alaca-logo.svg" alt="Alaca" className="alaca-logo-adaptive h-3.5 w-3.5 object-contain" />
          {branding.poweredByText}
        </span>
      </footer>

      {/* Ayarlar Modalı */}
      {settingsOpen && proMode && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1C24] p-6 shadow-2xl space-y-4 border border-black/10 dark:border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">AysDesk Professional Profili</h3>
              <button type="button" onClick={() => setSettingsOpen(false)}>
                <X className="w-4 h-4 text-[#86868B]" />
              </button>
            </div>

            {proUserBanner ? (
              <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-4 space-y-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-full bg-[#5856D6] text-white flex items-center justify-center font-bold text-base shrink-0">
                    {proUserBanner.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{proUserBanner.fullName}</div>
                    <div className="text-[#6E6E73] dark:text-[#A1A1A6] truncate">{proUserBanner.email}</div>
                  </div>
                </div>
                <div className="pt-2 border-t border-black/10 dark:border-white/10 grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] text-[#86868B]">Organizasyon</div>
                    <div className="font-semibold">{proUserBanner.orgName || '-'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#86868B]">Rol</div>
                    <div className="font-semibold">
                      {proUserBanner.role === 'owner'
                        ? 'Sahip (Owner)'
                        : proUserBanner.role === 'admin'
                          ? 'Yönetici (Admin)'
                          : 'Destek Uzmanı'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.05] p-4 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                Henüz oturum açılmadı. Giriş ekranından kurumsal hesabınızla oturum açabilirsiniz.
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-[#8E8E93]">v{appVersion || '2.2.5'}</span>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-full bg-[#5856D6] text-white px-4 py-1.5 text-xs font-semibold"
              >
                Kapat
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && !proMode && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={saveSettings}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-[24px] bg-white p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Profil, Güvenlik & Ayarlar</h3>
              <button type="button" onClick={() => setSettingsOpen(false)}>
                <X className="w-4 h-4 text-[#86868B]" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              {/* Sol Sütun: Profil + Şifre (+ Özel Sunucu) */}
              <div className="space-y-3">
                {/* Profil Resmi & Takma Ad */}
                <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
                  <div className="flex items-center gap-3">
                    <label className="relative cursor-pointer group shrink-0">
                      {avatarDataUrl ? (
                        <img src={avatarDataUrl} alt="Profil" className="h-11 w-11 rounded-full object-cover border border-black/10" />
                      ) : (
                        <div className="h-11 w-11 rounded-full bg-white border border-black/10 flex items-center justify-center text-[#86868B]">
                          <User className="w-5 h-5" />
                        </div>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            try {
                              const data = await resizeAvatarFile(f);
                              setAvatarDataUrl(data);
                            } catch {
                              showToast('Profil resmi yüklenemedi.');
                            }
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <div className="flex-1 min-w-0">
                      <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                        Takma Ad (Bağlantılarda Görünür)
                      </label>
                      <input
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder={hostname}
                        maxLength={32}
                        className="w-full apple-input bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  {avatarDataUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarDataUrl('')}
                      className="text-[11px] text-[#FF3B30] hover:underline"
                    >
                      Profil resmini kaldır
                    </button>
                  )}
                </div>

                {/* Gözetimsiz Şifre + Aç/Kapa Anahtarı */}
                <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
                  <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                    <span>Şifre ile girişe izin ver</span>
                    <input
                      type="checkbox"
                      checked={unattendedEnabled}
                      onChange={(e) => setUnattendedEnabled(e.target.checked)}
                      className="accent-[#0071E3] h-4 w-4"
                    />
                  </label>
                  <input
                    type="password"
                    value={unattendedPass}
                    onChange={(e) => setUnattendedPass(e.target.value)}
                    placeholder="Gözetimsiz erişim şifresi"
                    className="w-full apple-input bg-white px-3 py-1.5 text-xs"
                  />
                  {!unattendedEnabled && unattendedPass && (
                    <p className="text-[10px] text-[#86868B]">
                      Şifre ile giriş kapalı — mevcut şifreniz korunur ancak kimse şifreyle bağlanamaz.
                    </p>
                  )}
                </div>

                {branding.isCustomClient && (
                  <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-medium text-[#6E6E73]">Sunucu Adresi</label>
                        {branding.lockServerConfig && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#FF9500]">
                            <Lock className="w-3 h-3" /> Kilitli
                          </span>
                        )}
                      </div>
                      <input
                        disabled={branding.lockServerConfig}
                        value={editServerUrl}
                        onChange={(e) => setEditServerUrl(e.target.value)}
                        placeholder="ws://192.168.1.10:8787"
                        className="w-full apple-input bg-white px-3 py-1.5 text-xs font-mono disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[#6E6E73] mb-1">
                        Sunucu Public Key
                      </label>
                      <input
                        disabled={branding.lockServerConfig}
                        value={editPublicKey}
                        onChange={(e) => setEditPublicKey(e.target.value)}
                        placeholder="AYSDESK-PUB-..."
                        className="w-full apple-input bg-white px-3 py-1.5 text-xs font-mono disabled:opacity-60"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sağ Sütun: Entegrasyon + Servis + Engellenen Cihazlar */}
              <div className="space-y-3">
                {/* Entegrasyon Kodu */}
                <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
                  <label className="block text-xs font-semibold text-[#1D1D1F]">
                    Entegrasyon / Kurulum Kodu
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={enrollCodeInput}
                      onChange={(e) => setEnrollCodeInput(e.target.value.toUpperCase())}
                      placeholder="Örn: 2NDYFMQC"
                      maxLength={24}
                      className="flex-1 apple-input bg-white px-3 py-1.5 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={enrollingFromSettings || !enrollCodeInput.trim()}
                      onClick={() => enrollWithCodeFromSettings(enrollCodeInput)}
                      className="rounded-full bg-[#1D1D1F] hover:bg-[#333336] disabled:opacity-45 text-white px-3 py-1.5 text-[11px] font-medium shrink-0"
                    >
                      {enrollingFromSettings ? 'Bağlanıyor...' : 'Kodu Bağla'}
                    </button>
                  </div>
                  {enrollSettingsMsg && (
                    <p className={`text-[11px] font-medium ${enrollSettingsMsg.ok ? 'text-[#34C759]' : 'text-[#D70015]'}`}>
                      {enrollSettingsMsg.text}
                    </p>
                  )}
                </div>

                {/* Kilit Ekranı & UAC Sistem Servisi */}
                {window.aysDesktop?.getServiceStatus && (
                  <div className="rounded-2xl bg-[#F5F5F7] p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1D1D1F]">
                        Kilit Ekranı Servisi
                      </div>
                      <div className="text-[11px] text-[#6E6E73]">
                        {serviceStatus?.running
                          ? 'Aktif — Ekran kilitliyken ve Ctrl+Alt+Del ile çalışır.'
                          : 'Kilit ekranında kontrol için tek seferlik kurulum gerekir.'}
                      </div>
                    </div>
                    {serviceStatus?.running ? (
                      <span className="shrink-0 rounded-full bg-[#34C759]/15 text-[#1F8A3A] px-2.5 py-1 text-[11px] font-semibold">
                        Aktif
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={installingService}
                        onClick={async () => {
                          setInstallingService(true);
                          try {
                            const s = await window.aysDesktop?.installSystemService?.();
                            if (s) setServiceStatus(s);
                            showToast(s?.running ? 'Sistem servisi başlatıldı.' : 'Servis başlatılamadı.');
                          } catch (err) {
                            showToast(err instanceof Error ? err.message : 'Servis kurulumu başarısız');
                          } finally {
                            setInstallingService(false);
                          }
                        }}
                        className="shrink-0 rounded-full bg-[#0071E3] text-white px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                      >
                        {installingService ? 'Kuruluyor...' : 'Servisi Kur'}
                      </button>
                    )}
                  </div>
                )}

                {/* Engellenen Cihazlar */}
                <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#1D1D1F] flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5 text-[#FF3B30]" /> Engellenen Cihazlar ({blockedIds.length})
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      value={newBlockId}
                      onChange={(e) => setNewBlockId(formatAysId(e.target.value))}
                      placeholder="9 haneli kod ekle..."
                      maxLength={11}
                      className="flex-1 apple-input bg-white px-3 py-1.5 text-xs font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const clean = newBlockId.replace(/\D/g, '');
                        if (clean.length !== 9) return;
                        if (!blockedIds.includes(clean)) setBlockedIds((prev) => [clean, ...prev]);
                        setNewBlockId('');
                      }}
                      className="rounded-full bg-[#FF3B30] text-white px-3 py-1.5 text-[11px] font-medium"
                    >
                      Engelle
                    </button>
                  </div>
                  {blockedIds.length > 0 && (
                    <div className="max-h-20 overflow-y-auto space-y-1">
                      {blockedIds.map((bid) => (
                        <div key={bid} className="flex items-center justify-between rounded-xl bg-white px-3 py-1 text-xs">
                          <span className="font-mono tabular-nums">{formatAysId(bid)}</span>
                          <button
                            type="button"
                            onClick={() => setBlockedIds((prev) => prev.filter((x) => x !== bid))}
                            className="text-[11px] text-[#0071E3] hover:underline"
                          >
                            Kaldır
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-1 flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#86868B] font-mono tabular-nums">
                {appVersion ? `v${appVersion}` : ''}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-full bg-[#F5F5F7] px-4 py-2 text-xs font-medium"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: branding.accentColor }}
                  className="rounded-full text-white px-5 py-2 text-xs font-medium"
                >
                  Kaydet
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Gelen Bağlantı İsteği Popup (+ Ön Sohbet + Engelle) */}
      {incoming && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[26px] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              {incoming.requesterAvatar ? (
                <img src={incoming.requesterAvatar} alt="" className="h-11 w-11 rounded-full object-cover border border-black/10" />
              ) : (
                <div className="h-11 w-11 rounded-full bg-[#F5F5F7] flex items-center justify-center text-[#6E6E73]">
                  <User className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold">Bağlantı İsteği</h3>
                <p className="text-xs text-[#6E6E73] truncate">
                  {incoming.requesterName} ({formatAysId(incoming.fromId)}) · {incoming.requesterIp}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-[#F5F5F7] p-3.5 text-xs">
              {(
                [
                  ['controlInput', 'Klavye ve Fare Kontrolü'],
                  ['clipboard', 'Pano Paylaşımı'],
                  ['fileTransfer', 'Dosya Transferi'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={perms[k]}
                    onChange={(e) => setPerms((p) => ({ ...p, [k]: e.target.checked }))}
                    className="accent-[#0071E3]"
                  />
                </label>
              ))}
            </div>

            {/* Onay Öncesi Canlı Sohbet */}
            <div className="rounded-2xl bg-[#F5F5F7] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[#6E6E73] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0071E3]" /> Sohbet
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1.5 text-xs">
                {preChatLogs.length === 0 ? (
                  <p className="text-[11px] text-[#86868B] text-center py-1.5">
                    Onaylamadan önce karşı tarafla yazışabilirsiniz.
                  </p>
                ) : (
                  preChatLogs.map((c) => (
                    <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] px-3 py-1.5 rounded-2xl text-xs ${
                          c.isMe ? 'bg-[#0071E3] text-white' : 'bg-white text-[#1D1D1F] border border-black/5'
                        }`}
                      >
                        {c.text}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => sendPreChat(e, incoming.sessionId, incoming.fromId)}
                className="flex items-center gap-1.5"
              >
                <input
                  value={preChatInput}
                  onChange={(e) => setPreChatInput(e.target.value)}
                  placeholder="Mesaj yaz..."
                  className="flex-1 apple-input bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: branding.accentColor }}
                  className="rounded-full text-white p-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => {
                  sendSignal({
                    type: 'connect-response',
                    sessionId: incoming.sessionId,
                    targetId: incoming.fromId,
                    accepted: false,
                    reason: 'Kullanıcı reddetti.',
                  });
                  setIncoming(null);
                  setPreChatLogs([]);
                }}
                className="rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] py-2.5 text-xs font-medium"
              >
                Reddet
              </button>
              <button
                onClick={() => setConfirmBlockReq(incoming)}
                className="rounded-full bg-[#FF3B30]/12 hover:bg-[#FF3B30]/20 text-[#D70015] py-2.5 text-xs font-semibold"
              >
                Engelle
              </button>
              <button
                onClick={() => {
                  setPreChatLogs((prevPre) => {
                    if (prevPre.length > 0) setChatLogs((c) => [...c, ...prevPre]);
                    return [];
                  });
                  acceptSessionAsHost(incoming);
                }}
                className="rounded-full bg-[#34C759] text-white py-2.5 text-xs font-semibold"
              >
                Kabul Et
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Engelleme Onay Diyaloğu */}
      {confirmBlockReq && (
        <div className="fixed inset-0 z-[60] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-[24px] bg-white p-5 shadow-2xl text-center space-y-3">
            <h4 className="text-sm font-semibold">Cihazı Engelle</h4>
            <p className="text-xs text-[#6E6E73] leading-relaxed">
              <b>{confirmBlockReq.requesterName}</b> ({formatAysId(confirmBlockReq.fromId)}) cihazını engellemek istediğinize emin misiniz?
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => setConfirmBlockReq(null)}
                className="rounded-full bg-[#F5F5F7] py-2 text-xs font-medium"
              >
                Vazgeç
              </button>
              <button
                onClick={() => {
                  const id = confirmBlockReq.fromId;
                  if (!blockedIds.includes(id)) setBlockedIds((prev) => [id, ...prev]);
                  sendSignal({
                    type: 'connect-response',
                    sessionId: confirmBlockReq.sessionId,
                    targetId: id,
                    accepted: false,
                    reason: 'Bu cihaz tarafından engellendiniz.',
                  });
                  setConfirmBlockReq(null);
                  setIncoming(null);
                  setPreChatLogs([]);
                  showToast(`${formatAysId(id)} engellendi.`);
                }}
                className="rounded-full bg-[#FF3B30] text-white py-2 text-xs font-semibold"
              >
                Evet, Engelle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
