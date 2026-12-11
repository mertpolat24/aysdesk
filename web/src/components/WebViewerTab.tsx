import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  EyeOff,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  Keyboard,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  MoreHorizontal,
  MousePointerClick,
  Paperclip,
  Pencil,
  PhoneOff,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  User,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  RemoteControlEvent,
  SavedDevice,
  ScreenInfo,
  SessionPermissions,
  SignalMessage,
} from '@aysdesk/shared';
import { BinaryFrameAssembler, formatAysId, normalizeVideoPointer } from '@aysdesk/shared';

interface Props {
  initialTargetId?: string;
  initialPassword?: string;
  autoConnect?: boolean;
  onAutoConnectConsumed?: () => void;
  serverUrl: string;
}

interface IncomingReq {
  sessionId: string;
  fromId: string;
  requesterName: string;
  requesterAvatar?: string;
  requesterIp: string;
  passwordValid: boolean;
}

interface PendingOutgoing {
  targetId: string;
  sessionId: string;
  targetName: string;
  targetAvatar?: string;
  targetHasPassword: boolean;
  autoConnecting?: boolean;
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
    dataUrl: string;
  };
}

const DEVICES_KEY = 'aysdesk_web_saved_devices';
const FOLDERS_KEY = 'aysdesk_web_folders';
const BLOCKED_CURSOR_CSS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Cpath d='M3 2L17 12.5L10.5 14L7.5 20.5L3 2Z' fill='%238E8E93' fill-opacity='0.48' stroke='%23FFFFFF' stroke-opacity='0.7' stroke-width='1.4' stroke-linejoin='round'/%3E%3Ccircle cx='21' cy='21' r='7.5' fill='%23FFFFFF' stroke='%23FF3B30' stroke-width='2.4'/%3E%3Cline x1='16' y1='16' x2='26' y2='26' stroke='%23FF3B30' stroke-width='2.4' stroke-linecap='round'/%3E%3C/svg%3E") 3 2, not-allowed`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const WebViewerTab: React.FC<Props> = ({
  initialTargetId = '',
  initialPassword = '',
  autoConnect = false,
  onAutoConnectConsumed,
  serverUrl,
}) => {
  const [wsConnected, setWsConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [myId, setMyId] = useState('');
  const [copied, setCopied] = useState(false);

  const [targetId, setTargetId] = useState(initialTargetId);
  const [password, setPassword] = useState('');
  const [statusText, setStatusText] = useState('Sunucuya bağlanıyor...');
  const [errorText, setErrorText] = useState('');

  const [inSession, setInSession] = useState(false);
  const [sessionRole, setSessionRole] = useState<'viewer' | 'host' | null>(null);
  const [activePeerId, setActivePeerId] = useState('');
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteFrameUrl, setRemoteFrameUrl] = useState<string>('');
  const [remoteFrameDims, setRemoteFrameDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cursorOwner, setCursorOwner] = useState<'remote' | 'host'>('remote');
  const [cursorBlocked, setCursorBlocked] = useState(false);
  const lastFrameObjUrlRef = useRef<string>('');
  const frameAssemblerRef = useRef<BinaryFrameAssembler>(new BinaryFrameAssembler());
  const [incoming, setIncoming] = useState<IncomingReq | null>(null);
  const [pendingOutgoing, setPendingOutgoing] = useState<PendingOutgoing | null>(null);
  const [modalPassword, setModalPassword] = useState('');
  const [modalPasswordErr, setModalPasswordErr] = useState('');
  const [preChatLogs, setPreChatLogs] = useState<ChatItem[]>([]);
  const [preChatInput, setPreChatInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nickname, setNickname] = useState(() => localStorage.getItem('aysdesk_web_nickname') || '');
  const [avatarDataUrl, setAvatarDataUrl] = useState(() => localStorage.getItem('aysdesk_web_avatar') || '');
  const [blockedIds, setBlockedIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('aysdesk_web_blocked_ids') || '[]') as string[];
    } catch {
      return [];
    }
  });
  const [newBlockId, setNewBlockId] = useState('');
  const [confirmBlockReq, setConfirmBlockReq] = useState<IncomingReq | null>(null);
  const [perms, setPerms] = useState<SessionPermissions>({
    controlInput: true,
    clipboard: true,
    fileTransfer: true,
    audio: true,
    privacyScreen: false,
  });

  // Önceki bağlantılar & Klasörlü Favoriler
  const [savedDevices, setSavedDevices] = useState<SavedDevice[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(DEVICES_KEY) || '[]') as SavedDevice[];
    } catch {
      return [];
    }
  });
  const [folders, setFolders] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(FOLDERS_KEY) || '["Genel"]') as string[];
      return Array.from(new Set(['Genel', ...parsed.filter((f) => typeof f === 'string' && f.trim())]));
    } catch {
      return ['Genel'];
    }
  });
  const [deviceTab, setDeviceTab] = useState<'favorites' | 'recent'>('recent');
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

  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatLogs, setChatLogs] = useState<ChatItem[]>([]);
  const [remoteScreens, setRemoteScreens] = useState<ScreenInfo[]>([]);
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [privacyEnabled, setPrivacyEnabled] = useState(false);
  const [canUsePrivacy, setCanUsePrivacy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toastText, setToastText] = useState('');
  const [disconnectAlert, setDisconnectAlert] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const pingSentAtRef = useRef<number | null>(null);
  const pingSamplesRef = useRef<number[]>([]);
  const lastMouseMoveSentRef = useRef<number>(0);
  const blockedIdsRef = useRef<string[]>(blockedIds);
  const nicknameRef = useRef<string>(nickname);
  const avatarRef = useRef<string>(avatarDataUrl);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const framesDcRef = useRef<RTCDataChannel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const mobileKeyInputRef = useRef<HTMLInputElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<string>('');
  const peerIdRef = useRef<string>('');
  const pendingTargetIdRef = useRef<string>('');
  const pendingPasswordRef = useRef<string>('');
  const myIdRef = useRef<string>('');
  const chatOpenRef = useRef<boolean>(false);
  const localDisconnectRef = useRef<boolean>(false);
  const wasInSessionRef = useRef<boolean>(false);
  const disconnectGraceRef = useRef<number | null>(null);
  const zoomRef = useRef<number>(1);
  const panRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const fileBuffersRef = useRef<
    Map<string, { name: string; size: number; mime: string; delivery: 'chat' | 'direct'; chunks: string[] }>
  >(new Map());

  const touchStateRef = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
    longPressTimer: number | null;
    longPressed: boolean;
    pinchStartDist: number | null;
    pinchStartZoom: number;
    twoFingerMidX: number | null;
    twoFingerMidY: number | null;
    twoFingerMoved: boolean;
  }>({
    startX: 0,
    startY: 0,
    moved: false,
    longPressTimer: null,
    longPressed: false,
    pinchStartDist: null,
    pinchStartZoom: 1,
    twoFingerMidX: null,
    twoFingerMidY: null,
    twoFingerMoved: false,
  });

  useEffect(() => {
    zoomRef.current = zoom;
    if (zoom <= 1) setPan({ x: 0, y: 0 });
  }, [zoom]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  useEffect(() => {
    myIdRef.current = myId;
  }, [myId]);

  const autoConnectConsumedRef = useRef<string>('');

  useEffect(() => {
    if (initialTargetId) {
      setTargetId(formatAysId(initialTargetId));
    }
    if (initialPassword) {
      setPassword(initialPassword);
    }
  }, [initialTargetId, initialPassword]);

  // URL (?id=123456789&pass=...&auto=1) veya Pro panelinden gelen tek tıkla otomatik bağlantı
  useEffect(() => {
    if (!wsConnected || !myId || inSession) return;
    const params = new URLSearchParams(window.location.search);
    const urlConnect = (params.get('id') || params.get('connect') || '').replace(/\D/g, '');
    const urlPass = params.get('pass') || '';
    const urlAuto = params.get('auto') === '1' || Boolean(urlConnect);

    const targetRaw = (initialTargetId || urlConnect).replace(/\D/g, '');
    let handoffPass = '';
    if (!initialPassword && !urlPass && targetRaw.length === 9) {
      try {
        const rawHandoff = localStorage.getItem(`aysdesk_handoff_${targetRaw}`);
        if (rawHandoff) {
          localStorage.removeItem(`aysdesk_handoff_${targetRaw}`);
          const parsed = JSON.parse(rawHandoff) as { pass?: string; exp?: number };
          if (parsed?.pass && (!parsed.exp || parsed.exp > Date.now())) {
            handoffPass = parsed.pass;
          }
        }
      } catch {
        // ignore
      }
    }
    const passRaw = initialPassword || urlPass || handoffPass;
    const shouldAuto = Boolean((initialTargetId && autoConnect) || (urlConnect && urlAuto));

    if (!shouldAuto || targetRaw.length !== 9) return;
    const key = `${targetRaw}:${passRaw}`;
    if (autoConnectConsumedRef.current === key) return;
    autoConnectConsumedRef.current = key;

    setTargetId(formatAysId(targetRaw));
    if (passRaw) setPassword(passRaw);
    if (urlConnect) {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // ignore
      }
    }
    onAutoConnectConsumed?.();
    initiateConnect(targetRaw, passRaw || undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected, myId, inSession, initialTargetId, initialPassword, autoConnect]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid && remoteStream) {
      vid.srcObject = remoteStream;
      vid.play().catch(() => {});
    }
  }, [remoteStream, inSession, sessionRole]);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false);
    };
    const onUnload = () => {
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
      if (dcRef.current?.readyState === 'open') {
        dcRef.current.send(JSON.stringify({ type: 'release-modifiers' }));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
    };
  }, []);

  useEffect(() => {
    blockedIdsRef.current = blockedIds;
    localStorage.setItem('aysdesk_web_blocked_ids', JSON.stringify(blockedIds));
  }, [blockedIds]);

  useEffect(() => {
    nicknameRef.current = nickname;
    avatarRef.current = avatarDataUrl;
  }, [nickname, avatarDataUrl]);

  // 2 dakikalık (120 sn) sessiz zaman aşımı (ekranda geri sayım gösterilmez)
  useEffect(() => {
    if (!pendingOutgoing) return;
    const target = pendingOutgoing.targetId;
    const timer = window.setTimeout(() => {
      sendSignal({
        type: 'connect-cancel',
        targetId: target,
        reason: 'Bağlantı isteği zaman aşımına uğradı.',
      });
      pendingTargetIdRef.current = '';
      setPendingOutgoing(null);
      setPreChatLogs([]);
      setModalPassword('');
      setModalPasswordErr('');
      setErrorText('Karşı taraftan 2 dakika içinde yanıt alınamadı.');
      setStatusText('Hazır');
    }, 120_000);
    return () => window.clearTimeout(timer);
  }, [pendingOutgoing?.targetId, pendingOutgoing?.sessionId]);

  const persistDevices = (next: SavedDevice[]) => {
    setSavedDevices(next);
    localStorage.setItem(DEVICES_KEY, JSON.stringify(next));
  };

  const persistFolders = (next: string[]) => {
    const clean = Array.from(new Set(['Genel', ...next.map((f) => f.trim()).filter(Boolean)]));
    setFolders(clean);
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(clean));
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
    persistFolders(folders.filter((f) => f !== folderName));
    setSavedDevices((prev) => {
      const next = prev.map((d) => (d.folder === folderName ? { ...d, folder: 'Genel' } : d));
      localStorage.setItem(DEVICES_KEY, JSON.stringify(next));
      return next;
    });
    if (selectedFolder === folderName) setSelectedFolder('ALL');
  };

  const rememberDevice = (id: string, usedPassword?: string) => {
    const clean = id.replace(/\D/g, '');
    if (clean.length !== 9) return;
    setSavedDevices((prev) => {
      const existing = prev.find((d) => d.id === clean);
      const updated: SavedDevice = {
        id: clean,
        alias: existing?.alias || `Cihaz ${clean.slice(-4)}`,
        password: usedPassword || existing?.password || '',
        favorite: existing?.favorite || false,
        folder: existing?.folder,
        lastConnectedAt: new Date().toISOString(),
      };
      const merged = [updated, ...prev.filter((d) => d.id !== clean)];
      const favs = merged.filter((d) => d.favorite);
      const recentsOnly = merged.filter((d) => !d.favorite).slice(0, 30);
      const next = [...favs, ...recentsOnly];
      localStorage.setItem(DEVICES_KEY, JSON.stringify(next));
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToastText(msg);
    setTimeout(() => setToastText(''), 3200);
  };

  const sendSignal = (msg: SignalMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const sendControl = (evt: RemoteControlEvent) => {
    if (dcRef.current && dcRef.current.readyState === 'open') {
      dcRef.current.send(JSON.stringify(evt));
    } else if (
      sessionIdRef.current &&
      peerIdRef.current &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      sendSignal({
        type: 'relay-control',
        sessionId: sessionIdRef.current,
        targetId: peerIdRef.current,
        event: evt,
      });
    }
  };

  const clearGraceTimer = () => {
    if (disconnectGraceRef.current) {
      window.clearTimeout(disconnectGraceRef.current);
      disconnectGraceRef.current = null;
    }
  };

  const cleanupPeer = (reason?: string) => {
    clearGraceTimer();
    const hadSession = wasInSessionRef.current;
    wasInSessionRef.current = false;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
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
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    pendingIceRef.current = [];
    fileBuffersRef.current.clear();
    frameAssemblerRef.current.reset();
    if (lastFrameObjUrlRef.current) {
      URL.revokeObjectURL(lastFrameObjUrlRef.current);
      lastFrameObjUrlRef.current = '';
    }
    setRemoteFrameUrl('');
    setCursorOwner('remote');
    setCursorBlocked(false);
    setRemoteStream(null);
    setRemoteScreens([]);
    setActiveScreenIdx(0);
    setPrivacyEnabled(false);
    setCanUsePrivacy(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setToolbarHidden(false);
    setInSession(false);
    setSessionRole(null);
    setActivePeerId('');
    sessionIdRef.current = '';
    peerIdRef.current = '';

    if (hadSession && !localDisconnectRef.current && reason) {
      setDisconnectAlert(reason);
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

  const createPeerConnection = (remoteId: string, sessionId: string) => {
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current, iceCandidatePoolSize: 10 });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendSignal({
          type: 'webrtc-ice',
          sessionId,
          targetId: remoteId,
          candidate: e.candidate,
        });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      setRemoteStream(stream);
      setStatusText('Bağlandı · Canlı WebRTC Akışı');
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        clearGraceTimer();
        setStatusText('Bağlandı · Şifreli WebRTC Akışı');
      } else if (pc.connectionState === 'disconnected') {
        setStatusText('Bağlantı yeniden kuruluyor...');
        clearGraceTimer();
        disconnectGraceRef.current = window.setTimeout(() => {
          if (pcRef.current && pcRef.current.connectionState !== 'connected') {
            if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
              setStatusText('Bağlandı · Güvenli Sunucu Relay');
            } else {
              cleanupPeer('Ağ bağlantısı kesildi (zaman aşımı).');
              setStatusText('Çevrimiçi · Bağlantıya hazır');
            }
          }
        }, 3500);
      } else if (pc.connectionState === 'failed') {
        if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
          setStatusText('Bağlandı · Güvenli Sunucu Relay');
        } else {
          cleanupPeer('Ağ bağlantısı kurulamadı veya kesildi.');
          setStatusText('Çevrimiçi · Bağlantıya hazır');
        }
      }
    };

    return pc;
  };

  const wireDataChannel = (dc: RTCDataChannel) => {
    dc.binaryType = 'arraybuffer';
    dcRef.current = dc;
    dc.onmessage = async (ev) => {
      if (ev.data instanceof ArrayBuffer || ev.data instanceof Blob) {
        const buf = ev.data instanceof ArrayBuffer ? ev.data : await ev.data.arrayBuffer();
        const assembled = frameAssemblerRef.current.push(buf);
        if (assembled) {
          const nextUrl = URL.createObjectURL(assembled);
          if (lastFrameObjUrlRef.current) URL.revokeObjectURL(lastFrameObjUrlRef.current);
          lastFrameObjUrlRef.current = nextUrl;
          setRemoteFrameUrl(nextUrl);
          sendControl({ type: 'frame-ack', seq: 0 });
        }
        return;
      }
      if (typeof ev.data !== 'string') return;
      try {
        const evt = JSON.parse(ev.data) as RemoteControlEvent;
        if (evt.type === 'cursor-owner') {
          setCursorOwner(evt.owner);
          return;
        }
        if (evt.type === 'cursor-blocked') {
          setCursorBlocked(evt.blocked);
          return;
        }
        if (evt.type === 'chat') {
          setChatLogs((prev) => [
            ...prev,
            { id: `${Date.now()}-${Math.random()}`, sender: evt.sender, isMe: false, text: evt.text, timestamp: evt.timestamp },
          ]);
          if (!chatOpenRef.current) setUnreadChat((n) => n + 1);
        } else if (evt.type === 'clipboard-sync' && navigator.clipboard) {
          navigator.clipboard.writeText(evt.text).catch(() => {});
        } else if (evt.type === 'screens-list') {
          setRemoteScreens(evt.screens);
          setActiveScreenIdx(evt.activeIndex);
        } else if (evt.type === 'file-start') {
          fileBuffersRef.current.set(evt.transferId, {
            name: evt.name,
            size: evt.size,
            mime: evt.mime || 'application/octet-stream',
            delivery: evt.delivery || 'chat',
            chunks: [],
          });
          showToast(`Dosya alınıyor: ${evt.name}`);
        } else if (evt.type === 'file-chunk') {
          const entry = fileBuffersRef.current.get(evt.transferId);
          if (entry) entry.chunks[evt.index] = evt.dataBase64;
        } else if (evt.type === 'file-end') {
          const entry = fileBuffersRef.current.get(evt.transferId);
          if (!entry) return;
          fileBuffersRef.current.delete(evt.transferId);
          const dataUrl = `data:${entry.mime};base64,${entry.chunks.join('')}`;

          if (entry.delivery === 'direct') {
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = entry.name;
            a.click();
            showToast(`İndirildi: ${entry.name}`);
          } else {
            const timestamp = new Date().toLocaleTimeString('tr-TR', {
              hour: '2-digit',
              minute: '2-digit',
            });
            setChatLogs((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                sender: 'Karşı Taraf',
                isMe: false,
                timestamp,
                file: { name: entry.name, size: entry.size, mime: entry.mime, dataUrl },
              },
            ]);
            if (!chatOpenRef.current) setUnreadChat((n) => n + 1);
            showToast(`Sohbete yeni dosya yüklendi: ${entry.name}`);
          }
        }
      } catch {
        // ignore
      }
    };
  };

  const sendFile = async (file: File, delivery: 'chat' | 'direct') => {
    const CHUNK = 32 * 1024;
    const transferId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const total = Math.ceil(bytes.length / CHUNK) || 1;
    const mime = file.type || 'application/octet-stream';

    sendControl({
      type: 'file-start',
      transferId,
      name: file.name,
      size: file.size,
      mime,
      delivery,
    });

    const b64Parts: string[] = [];
    for (let i = 0; i < total; i++) {
      const slice = bytes.subarray(i * CHUNK, (i + 1) * CHUNK);
      let bin = '';
      for (let j = 0; j < slice.length; j++) bin += String.fromCharCode(slice[j]);
      const part = btoa(bin);
      b64Parts.push(part);
      sendControl({ type: 'file-chunk', transferId, index: i, total, dataBase64: part });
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
          file: {
            name: file.name,
            size: file.size,
            mime,
            dataUrl: `data:${mime};base64,${b64Parts.join('')}`,
          },
        },
      ]);
      showToast(`Dosya sohbete yüklendi: ${file.name}`);
    } else {
      showToast(`Dosya doğrudan karşı bilgisayara gönderildi: ${file.name}`);
    }
  };

  // WebSocket bağlantısı + 20 sn Heartbeat + 2 sn Auto-Reconnect
  useEffect(() => {
    let closedByEffect = false;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;

    const connectWs = () => {
      if (closedByEffect) return;
      const wsUrl = serverUrl.endsWith('/ws') ? serverUrl : `${serverUrl.replace(/\/$/, '')}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (!wasInSessionRef.current) setStatusText('Çevrimiçi · Bağlantıya hazır');
        // Sekme bazlı benzersiz ID (birden fazla tarayıcı sekmesi birbirinin soketini kesmesin)
        const savedId = sessionStorage.getItem('aysdesk_web_id') || undefined;
        sendSignal({
          type: 'register',
          preferredId: savedId,
          displayName: nicknameRef.current.trim() || 'Web Tarayıcı',
          avatarDataUrl: avatarRef.current || undefined,
          platform: 'web',
        });
        if (heartbeatTimer) window.clearInterval(heartbeatTimer);
        pingSentAtRef.current = performance.now();
        sendSignal({ type: 'ping' });
        let idleTicks = 0;
        heartbeatTimer = window.setInterval(() => {
          idleTicks += 1;
          if (!wasInSessionRef.current && idleTicks % 4 !== 0) return;
          if (wsRef.current?.readyState === WebSocket.OPEN && pingSentAtRef.current === null) {
            pingSentAtRef.current = performance.now();
            sendSignal({ type: 'ping' });
          }
        }, 5_000);
      };

      ws.onclose = () => {
        setWsConnected(false);
        setPingMs(null);
        pingSentAtRef.current = null;
        pingSamplesRef.current = [];
        setPendingOutgoing(null);
        if (heartbeatTimer) {
          window.clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (!closedByEffect) {
          if (!wasInSessionRef.current) setStatusText('Sunucuya yeniden bağlanılıyor...');
          reconnectTimer = window.setTimeout(connectWs, 2000);
        }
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
            setPingMs(avg);
            pingSentAtRef.current = null;
          }
          return;
        }

        if (msg.type === 'registered') {
          setMyId(msg.id);
          sessionStorage.setItem('aysdesk_web_id', msg.id);
          if (msg.iceServers?.length) iceServersRef.current = msg.iceServers;
        } else if (msg.type === 'error') {
          setPendingOutgoing(null);
          setPreChatLogs([]);
          setModalPassword('');
          setModalPasswordErr('');
          setErrorText(msg.message);
          setStatusText('Hazır');
        } else if (msg.type === 'session-pending') {
          setPendingOutgoing({
            targetId: msg.targetId,
            sessionId: msg.sessionId,
            targetName: msg.targetName,
            targetAvatar: msg.targetAvatar,
            targetHasPassword: msg.targetHasPassword,
            autoConnecting: Boolean(msg.passwordValid),
          });
        } else if (msg.type === 'password-result') {
          if (!msg.valid) {
            setModalPasswordErr(msg.message || 'Şifre hatalı.');
          }
        } else if (msg.type === 'pre-chat') {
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
          setPreChatLogs([]);
          setIncoming({
            sessionId: msg.sessionId,
            fromId: msg.fromId,
            requesterName: msg.requesterName,
            requesterAvatar: msg.requesterAvatar,
            requesterIp: msg.requesterIp,
            passwordValid: msg.passwordValid,
          });
        } else if (msg.type === 'connect-response') {
          setPendingOutgoing(null);
          setModalPassword('');
          setModalPasswordErr('');
          if (!msg.accepted) {
            setPreChatLogs([]);
            setErrorText(msg.reason || 'Bağlantı isteği reddedildi.');
            setStatusText('Hazır');
            return;
          }
          setPreChatLogs((prevPre) => {
            if (prevPre.length > 0) setChatLogs((c) => [...c, ...prevPre]);
            return [];
          });
          const remoteId = msg.targetId || pendingTargetIdRef.current;
          rememberDevice(remoteId, pendingPasswordRef.current);
          sessionIdRef.current = msg.sessionId;
          peerIdRef.current = remoteId;
          wasInSessionRef.current = true;
          localDisconnectRef.current = false;
          setDisconnectAlert('');
          setCanUsePrivacy(Boolean(msg.authenticatedByPassword));
          setActivePeerId(remoteId);
          setSessionRole('viewer');
          setInSession(true);
          setStatusText('Görüntü akışı başlatılıyor...');

          const pc = createPeerConnection(remoteId, msg.sessionId);
          pc.addTransceiver('video', { direction: 'recvonly' });
          pc.addTransceiver('audio', { direction: 'recvonly' });
          const dc = pc.createDataChannel('aysdesk-control', { ordered: true });
          wireDataChannel(dc);
          const fdc = pc.createDataChannel('aysdesk-frames', { ordered: false, maxRetransmits: 0 });
          fdc.binaryType = 'arraybuffer';
          framesDcRef.current = fdc;
          fdc.onmessage = async (ev) => {
            if (ev.data instanceof ArrayBuffer || ev.data instanceof Blob) {
              const buf = ev.data instanceof ArrayBuffer ? ev.data : await ev.data.arrayBuffer();
              const assembled = frameAssemblerRef.current.push(buf);
              if (assembled) {
                const nextUrl = URL.createObjectURL(assembled);
                if (lastFrameObjUrlRef.current) URL.revokeObjectURL(lastFrameObjUrlRef.current);
                lastFrameObjUrlRef.current = nextUrl;
                setRemoteFrameUrl(nextUrl);
              }
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({
            type: 'webrtc-offer',
            sessionId: msg.sessionId,
            targetId: remoteId,
            sdp: offer,
          });
        } else if (msg.type === 'webrtc-offer') {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({
            type: 'webrtc-answer',
            sessionId: msg.sessionId,
            targetId: msg.targetId,
            sdp: answer,
          });
        } else if (msg.type === 'webrtc-answer') {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(pc);
        } else if (msg.type === 'webrtc-ice') {
          const pc = pcRef.current;
          if (pc && msg.candidate) {
            const cand = msg.candidate as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            } else {
              pendingIceRef.current.push(cand);
            }
          }
        } else if (msg.type === 'relay-frame') {
          if (msg.sessionId === sessionIdRef.current && msg.dataBase64) {
            try {
              const bin = atob(msg.dataBase64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const blob = new Blob([bytes], { type: 'image/jpeg' });
              const nextUrl = URL.createObjectURL(blob);
              if (lastFrameObjUrlRef.current) URL.revokeObjectURL(lastFrameObjUrlRef.current);
              lastFrameObjUrlRef.current = nextUrl;
              setRemoteFrameUrl(nextUrl);
              sendControl({ type: 'frame-ack', seq: 0 });
              setStatusText('Bağlandı · Canlı Akış');
            } catch {
              // ignore
            }
          }
        } else if (msg.type === 'relay-control') {
          if (msg.sessionId === sessionIdRef.current && msg.event) {
            const evt = msg.event;
            if (evt.type === 'cursor-owner') {
              setCursorOwner(evt.owner);
            } else if (evt.type === 'cursor-blocked') {
              setCursorBlocked(evt.blocked);
            } else if (evt.type === 'screens-list') {
              setRemoteScreens(evt.screens);
              setActiveScreenIdx(evt.activeIndex);
            } else if (evt.type === 'chat') {
              setChatLogs((prev) => [
                ...prev,
                {
                  id: `${Date.now()}-${Math.random()}`,
                  sender: evt.sender,
                  isMe: false,
                  text: evt.text,
                  timestamp: evt.timestamp,
                },
              ]);
              if (!chatOpenRef.current) setUnreadChat((n) => n + 1);
            }
          }
        } else if (msg.type === 'session-end') {
          cleanupPeer(msg.reason || 'Karşı taraf bağlantıyı kapattı.');
          setStatusText('Çevrimiçi · Bağlantıya hazır');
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
  }, [serverUrl]);

  const initiateConnect = (idInput: string, passInput?: string) => {
    setErrorText('');
    const clean = idInput.replace(/\D/g, '');
    if (clean.length !== 9) {
      setErrorText('Lütfen 9 haneli geçerli bir AysDesk ID girin.');
      return;
    }
    const browserLabel = /Edg\//.test(navigator.userAgent)
      ? 'Edge Web'
      : /Firefox\//.test(navigator.userAgent)
        ? 'Firefox Web'
        : /Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent)
          ? 'Safari Mobil'
          : /Chrome\//.test(navigator.userAgent)
            ? 'Chrome Web'
            : 'AysDesk Web';

    setTargetId(formatAysId(clean));
    pendingTargetIdRef.current = clean;
    pendingPasswordRef.current = passInput || '';
    setPreChatLogs([]);
    setModalPassword('');
    setModalPasswordErr('');
    setPendingOutgoing({
      targetId: clean,
      sessionId: '',
      targetName: formatAysId(clean),
      targetHasPassword: false,
      autoConnecting: Boolean(passInput),
    });
    setStatusText(
      passInput
        ? `${formatAysId(clean)} cihazına bağlanılıyor...`
        : `${formatAysId(clean)} cihazının onayı bekleniyor...`,
    );
    sendSignal({
      type: 'connect-request',
      targetId: clean,
      requesterName: nickname.trim() || browserLabel,
      requesterAvatar: avatarDataUrl || undefined,
      password: passInput || undefined,
    });
  };

  const handleSubmitModalPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOutgoing?.sessionId || !modalPassword) return;
    setModalPasswordErr('');
    pendingPasswordRef.current = modalPassword;
    sendSignal({
      type: 'submit-password',
      sessionId: pendingOutgoing.sessionId,
      targetId: pendingOutgoing.targetId,
      password: modalPassword,
    });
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
      sender: nickname.trim() || 'Web Tarayıcı',
      text,
      timestamp,
    });
    setPreChatInput('');
  };

  const handleCancelOutgoing = () => {
    if (!pendingOutgoing) return;
    sendSignal({
      type: 'connect-cancel',
      targetId: pendingOutgoing.targetId,
      sessionId: pendingOutgoing.sessionId || undefined,
      reason: 'İstek gönderen kişi bağlantıyı iptal etti.',
    });
    setPendingOutgoing(null);
    setPreChatLogs([]);
    setModalPassword('');
    setModalPasswordErr('');
    pendingTargetIdRef.current = '';
    setStatusText('Çevrimiçi · Bağlantıya hazır');
  };

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    initiateConnect(targetId, password);
  };

  const acceptIncoming = async () => {
    if (!incoming) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30 },
        audio: perms.audio,
      });
      localStreamRef.current = stream;
      sessionIdRef.current = incoming.sessionId;
      peerIdRef.current = incoming.fromId;
      wasInSessionRef.current = true;
      localDisconnectRef.current = false;
      setActivePeerId(incoming.fromId);
      setSessionRole('host');
      setInSession(true);

      const pc = createPeerConnection(incoming.fromId, incoming.sessionId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ondatachannel = (ev) => wireDataChannel(ev.channel);

      stream.getVideoTracks()[0].onended = () => handleDisconnect();

      sendSignal({
        type: 'connect-response',
        sessionId: incoming.sessionId,
        targetId: incoming.fromId,
        accepted: true,
        permissions: perms,
      });
      setIncoming(null);
      setStatusText('Ekranınız paylaşılıyor');
    } catch {
      sendSignal({
        type: 'connect-response',
        sessionId: incoming.sessionId,
        targetId: incoming.fromId,
        accepted: false,
        reason: 'Ekran paylaşım izni verilmedi.',
      });
      setIncoming(null);
    }
  };

  const rejectIncoming = () => {
    if (!incoming) return;
    sendSignal({
      type: 'connect-response',
      sessionId: incoming.sessionId,
      targetId: incoming.fromId,
      accepted: false,
      reason: 'Kullanıcı isteği reddetti.',
    });
    setIncoming(null);
  };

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

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
      setToolbarHidden(false);
      return;
    }
    setIsFullscreen(true);
    try {
      if (stageRef.current?.requestFullscreen) await stageRef.current.requestFullscreen();
    } catch {
      // iOS Safari fallback
    }
  };

  const switchRemoteScreen = (index: number) => {
    setActiveScreenIdx(index);
    sendControl({ type: 'switch-screen', index });
  };

  const getNormalizedPoint = (el: HTMLElement, clientX: number, clientY: number) => {
    // Tauri native karelerde <img> boyutunu, WebRTC streamde <video> boyutunu kullan (farklı çözünürlüklerde imleç kaymasını önler)
    if (remoteFrameUrl && imgRef.current) {
      const img = imgRef.current;
      const rect = img.getBoundingClientRect();
      const fw = img.naturalWidth || remoteFrameDims.w;
      const fh = img.naturalHeight || remoteFrameDims.h;
      return normalizeVideoPointer(clientX, clientY, rect, fw, fh);
    }
    const vid = videoRef.current || (el as HTMLVideoElement);
    const rect = vid.getBoundingClientRect();
    return normalizeVideoPointer(clientX, clientY, rect, vid.videoWidth || 0, vid.videoHeight || 0);
  };

  const getNormalizedCoords = (e: React.MouseEvent<HTMLElement>) =>
    getNormalizedPoint(e.currentTarget, e.clientX, e.clientY);

  // Dokunmatik: Tek dokunuş=Sol Tık, Sürükle=İmleç, Uzun Basma=Sağ Tık, 2 Parmak Pinch=Zoom, 2 Parmak Kaydır=Pan/Scroll
  const handleTouchStart = (e: React.TouchEvent<HTMLVideoElement>) => {
    e.preventDefault();
    const st = touchStateRef.current;
    if (st.longPressTimer) {
      window.clearTimeout(st.longPressTimer);
      st.longPressTimer = null;
    }
    if (e.touches.length === 2) {
      const [t0, t1] = [e.touches[0], e.touches[1]];
      st.pinchStartDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      st.pinchStartZoom = zoomRef.current;
      st.twoFingerMidX = (t0.clientX + t1.clientX) / 2;
      st.twoFingerMidY = (t0.clientY + t1.clientY) / 2;
      st.twoFingerMoved = false;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      st.startX = t.clientX;
      st.startY = t.clientY;
      st.moved = false;
      st.longPressed = false;
      const { x, y } = getNormalizedPoint(e.currentTarget, t.clientX, t.clientY);
      sendControl({ type: 'mouse-move', x, y });
      st.longPressTimer = window.setTimeout(() => {
        if (!st.moved) {
          st.longPressed = true;
          sendControl({ type: 'mouse-down', button: 'right', x, y });
          sendControl({ type: 'mouse-up', button: 'right', x, y });
          showToast('Sağ tık gönderildi');
        }
      }, 500);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLVideoElement>) => {
    e.preventDefault();
    const st = touchStateRef.current;
    if (e.touches.length === 2 && st.pinchStartDist && st.twoFingerMidX !== null && st.twoFingerMidY !== null) {
      const [t0, t1] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;

      // Pinch-to-Zoom
      if (Math.abs(dist - st.pinchStartDist) > 10) {
        st.twoFingerMoved = true;
        const nextZoom = Math.max(1, Math.min(3.5, st.pinchStartZoom * (dist / st.pinchStartDist)));
        setZoom(Number(nextZoom.toFixed(2)));
      }

      const dx = midX - st.twoFingerMidX;
      const dy = midY - st.twoFingerMidY;

      if (zoomRef.current > 1.05) {
        // Zoomlu iken 2 parmakla ekran içinde Pan
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          st.twoFingerMoved = true;
          setPan((p) => ({
            x: Math.max(-400, Math.min(400, p.x + dx)),
            y: Math.max(-300, Math.min(300, p.y + dy)),
          }));
        }
      } else if (Math.abs(dy) > 8) {
        // 1x'te 2 parmakla kaydırma -> Fare tekerleği
        st.twoFingerMoved = true;
        sendControl({ type: 'mouse-wheel', deltaX: 0, deltaY: -dy * 2 });
      }
      st.twoFingerMidX = midX;
      st.twoFingerMidY = midY;
      return;
    }
    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (Math.hypot(t.clientX - st.startX, t.clientY - st.startY) > 8) {
        st.moved = true;
        if (st.longPressTimer) {
          window.clearTimeout(st.longPressTimer);
          st.longPressTimer = null;
        }
      }
      const { x, y } = getNormalizedPoint(e.currentTarget, t.clientX, t.clientY);
      sendControl({ type: 'mouse-move', x, y });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLVideoElement>) => {
    e.preventDefault();
    const st = touchStateRef.current;
    if (st.longPressTimer) {
      window.clearTimeout(st.longPressTimer);
      st.longPressTimer = null;
    }
    if (st.pinchStartDist !== null && e.touches.length === 0) {
      if (!st.twoFingerMoved && e.changedTouches[0]) {
        const { x, y } = getNormalizedPoint(
          e.currentTarget,
          e.changedTouches[0].clientX,
          e.changedTouches[0].clientY,
        );
        sendControl({ type: 'mouse-down', button: 'right', x, y });
        sendControl({ type: 'mouse-up', button: 'right', x, y });
      }
      st.pinchStartDist = null;
      st.twoFingerMidX = null;
      st.twoFingerMidY = null;
      return;
    }
    if (!st.moved && !st.longPressed && e.changedTouches[0]) {
      const t = e.changedTouches[0];
      const { x, y } = getNormalizedPoint(e.currentTarget, t.clientX, t.clientY);
      sendControl({ type: 'mouse-down', button: 'left', x, y });
      sendControl({ type: 'mouse-up', button: 'left', x, y });
    }
  };

  const buttonName = (b: number): 'left' | 'middle' | 'right' =>
    b === 2 ? 'right' : b === 1 ? 'middle' : 'left';

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setChatLogs((prev) => [
      ...prev,
      { id: `${Date.now()}`, sender: 'Siz', isMe: true, text: chatInput.trim(), timestamp },
    ]);
    sendControl({
      type: 'chat',
      sender: `ID ${formatAysId(myIdRef.current)}`,
      text: chatInput.trim(),
      timestamp,
    });
    setChatInput('');
  };

  const saveEditDeviceModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDeviceModal) return;
    const cleanId = editDeviceModal.id.replace(/\D/g, '');
    if (cleanId.length !== 9) return;
    const folderName = editDeviceModal.folder.trim() || 'Genel';
    if (editDeviceModal.favorite && !folders.includes(folderName)) {
      persistFolders([...folders, folderName]);
    }
    const existing = savedDevices.find((d) => d.id === cleanId);
    const entry: SavedDevice = {
      id: cleanId,
      alias: editDeviceModal.alias.trim() || `Cihaz ${cleanId.slice(-4)}`,
      password: editDeviceModal.password,
      favorite: editDeviceModal.favorite,
      folder: editDeviceModal.favorite ? folderName : existing?.folder,
      lastConnectedAt: existing?.lastConnectedAt || new Date().toISOString(),
    };
    const next = [entry, ...savedDevices.filter((d) => d.id !== cleanId)];
    persistDevices(next);
    setEditDeviceModal(null);
  };

  const toggleFavorite = (id: string) => {
    const target = savedDevices.find((d) => d.id === id);
    const nextFav = !target?.favorite;
    persistDevices(
      savedDevices.map((d) =>
        d.id === id
          ? { ...d, favorite: nextFav, folder: nextFav ? d.folder || 'Genel' : d.folder }
          : d,
      ),
    );
    if (nextFav && deviceTab === 'recent') {
      showToast(`Listeme eklendi (${target?.folder || 'Genel'})`);
    }
  };

  const removeSavedDevice = (id: string) => {
    persistDevices(savedDevices.filter((d) => d.id !== id));
  };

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

  const copyId = () => {
    if (!myId) return;
    navigator.clipboard.writeText(formatAysId(myId));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Aktif oturum görünümü (Viewer — Yatay & Zoom & Mobil Tam Ekran)
  if (inSession && sessionRole === 'viewer') {
    return (
      <div
        ref={stageRef}
        className={`overflow-hidden bg-[#0D0D10] shadow-2xl border border-white/10 flex flex-col ${
          isFullscreen
            ? 'fixed inset-0 z-[100] w-screen h-[100dvh] rounded-none border-0'
            : 'relative rounded-[20px] sm:rounded-[24px]'
        }`}
      >
        <input
          ref={mobileKeyInputRef}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onInput={(e) => {
            const val = e.currentTarget.value;
            for (const ch of val) {
              sendControl({ type: 'key-down', key: ch, code: '' });
              sendControl({ type: 'key-up', key: ch, code: '' });
            }
            e.currentTarget.value = '';
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape') {
              e.preventDefault();
              sendControl({ type: 'key-down', key: e.key, code: e.code });
              sendControl({ type: 'key-up', key: e.key, code: e.code });
            }
          }}
          className="fixed -top-40 left-0 opacity-0 w-1 h-1 pointer-events-none"
        />

        {/* Gizli üst bar durumunda minik açma hapı (yatay modda %100 ekran!) */}
        {toolbarHidden ? (
          <button
            onClick={() => setToolbarHidden(false)}
            className="absolute top-2 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg"
          >
            <ChevronDown className="w-3.5 h-3.5" /> Kontroller
          </button>
        ) : (
          <div className="relative flex items-center justify-between px-3 sm:px-5 py-2 sm:py-2.5 bg-[#18181D]/95 backdrop-blur-xl text-white border-b border-white/10 gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-2 w-2 rounded-full bg-[#30D158] animate-pulse shrink-0" />
              <span className="text-xs sm:text-sm font-medium tabular-nums truncate">
                {formatAysId(activePeerId)}
              </span>
              {remoteScreens.length > 1 && (
                <div className="hidden sm:flex items-center gap-1 bg-white/10 rounded-full p-0.5">
                  {remoteScreens.map((sc) => (
                    <button
                      key={sc.id}
                      onClick={() => switchRemoteScreen(sc.index)}
                      className={`px-2.5 py-0.5 rounded-full text-[11px] transition whitespace-nowrap ${
                        activeScreenIdx === sc.index ? 'bg-white text-black font-semibold' : 'text-white/75'
                      }`}
                    >
                      Ekran {sc.index + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* MOBİL: Kaydırmasız 3 net buton (Klavye, Araçlar ⋯, Kapat) */}
            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
              <button
                onClick={() => mobileKeyInputRef.current?.focus()}
                title="Klavye"
                className="flex items-center justify-center rounded-full bg-white/12 active:bg-white/25 px-3 py-1.5 text-xs font-medium"
              >
                <Keyboard className="w-4 h-4" />
              </button>
              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                className={`relative flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ${
                  mobileMenuOpen ? 'bg-[#0A84FF] text-white' : 'bg-white/12 active:bg-white/25'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" />
                <span>Araçlar</span>
                {unreadChat > 0 && (
                  <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-[#FF453A] text-[10px] font-bold">
                    {unreadChat}
                  </span>
                )}
              </button>
              <button
                onClick={handleDisconnect}
                className="flex items-center justify-center rounded-full bg-[#FF453A] active:bg-[#e5332a] px-3 py-1.5 text-xs font-medium"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </div>

            {/* MASAÜSTÜ: Tüm kontroller yan yana */}
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <div className="flex items-center gap-0.5 rounded-full bg-white/10 p-0.5">
                <button
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  title="Uzaklaştır"
                  className="rounded-full p-1 hover:bg-white/15"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="px-1.5 text-[11px] font-mono tabular-nums"
                >
                  {zoom.toFixed(1)}x
                </button>
                <button
                  onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(1))))}
                  title="Yakınlaştır"
                  className="rounded-full p-1 hover:bg-white/15"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
              <label className="cursor-pointer flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap">
                <FileUp className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Dosya</span>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      sendFile(f, 'chat');
                      setChatOpen(true);
                    }
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <button
                disabled={!canUsePrivacy}
                onClick={() => {
                  if (!canUsePrivacy) return;
                  const next = !privacyEnabled;
                  setPrivacyEnabled(next);
                  sendControl({ type: 'privacy-toggle', enabled: next });
                }}
                title={
                  canUsePrivacy
                    ? 'Gizlilik Modu (Karşı monitörü karartır)'
                    : 'Gizlilik modu yalnızca gözetimsiz şifreyle bağlanıldığında aktiftir'
                }
                className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-35 disabled:cursor-not-allowed ${
                  privacyEnabled ? 'bg-[#FF9F0A] text-black' : 'bg-white/10 hover:bg-white/20'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Gizlilik</span>
              </button>
              <button
                onClick={() => setChatOpen((v) => !v)}
                className="relative flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Sohbet</span>
                {unreadChat > 0 && (
                  <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-[#0A84FF] text-[10px] font-bold">
                    {unreadChat}
                  </span>
                )}
              </button>
              <button
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
                className="flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden md:inline">{isFullscreen ? 'Çık' : 'Tam Ekran'}</span>
              </button>
              <button
                onClick={() => setToolbarHidden(true)}
                title="Çubuğu Gizle"
                className="flex items-center rounded-full bg-white/10 hover:bg-white/20 p-1.5"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleDisconnect}
                className="flex items-center gap-1 rounded-full bg-[#FF453A] hover:bg-[#e5332a] px-3 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Kapat</span>
              </button>
            </div>
          </div>
        )}

        {/* MOBİL AÇILIR APPLE ARAÇLAR MENÜSÜ (Kaydırmasız, tüm aksiyonlar tek dokunuşta) */}
        {mobileMenuOpen && !toolbarHidden && (
          <div className="sm:hidden absolute right-2 top-12 z-50 w-64 rounded-2xl bg-[#1C1C24]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-3 space-y-2.5 text-white">
            <div className="flex items-center justify-between rounded-xl bg-white/[0.07] px-2.5 py-1.5">
              <span className="text-xs text-white/70">Yakınlaştırma</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                  className="rounded-lg bg-white/10 p-1.5"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                  className="px-2 text-xs font-mono"
                >
                  {zoom.toFixed(1)}x
                </button>
                <button
                  onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(1))))}
                  className="rounded-lg bg-white/10 p-1.5"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {remoteScreens.length > 1 && (
              <div className="grid grid-cols-2 gap-1.5">
                {remoteScreens.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => { switchRemoteScreen(sc.index); setMobileMenuOpen(false); }}
                    className={`rounded-xl py-2 text-xs font-medium ${
                      activeScreenIdx === sc.index ? 'bg-[#0A84FF] text-white' : 'bg-white/[0.08] text-white/80'
                    }`}
                  >
                    Ekran {sc.index + 1}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <button
                onClick={() => { toggleFullscreen(); setMobileMenuOpen(false); }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 font-medium"
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                {isFullscreen ? 'Çık' : 'Tam Ekran'}
              </button>
              <button
                onClick={() => { setToolbarHidden(true); setMobileMenuOpen(false); }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 font-medium"
              >
                <ChevronUp className="w-3.5 h-3.5" /> Barı Gizle
              </button>
              <button
                onClick={() => { setChatOpen(true); setMobileMenuOpen(false); }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 font-medium"
              >
                <MessageSquare className="w-3.5 h-3.5" /> Sohbet {unreadChat > 0 ? `(${unreadChat})` : ''}
              </button>
              <label className="cursor-pointer flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 font-medium">
                <FileUp className="w-3.5 h-3.5" /> Dosya
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { sendFile(f, 'chat'); setChatOpen(true); }
                    setMobileMenuOpen(false);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <button
                onClick={() => {
                  sendControl({ type: 'mouse-down', button: 'right', x: 0.5, y: 0.5 });
                  sendControl({ type: 'mouse-up', button: 'right', x: 0.5, y: 0.5 });
                  setMobileMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 font-medium"
              >
                <MousePointerClick className="w-3.5 h-3.5" /> Sağ Tık
              </button>
              <button
                disabled={!canUsePrivacy}
                onClick={() => {
                  if (!canUsePrivacy) return;
                  const next = !privacyEnabled;
                  setPrivacyEnabled(next);
                  sendControl({ type: 'privacy-toggle', enabled: next });
                  setMobileMenuOpen(false);
                }}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 font-medium disabled:opacity-35 ${
                  privacyEnabled ? 'bg-[#FF9F0A] text-black' : 'bg-white/[0.08]'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" /> Gizlilik
              </button>
            </div>
          </div>
        )}

        {/* Canlı Uzak Ekran */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingFile(true);
          }}
          onDragLeave={() => setIsDraggingFile(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingFile(false);
            const f = e.dataTransfer.files?.[0];
            if (f) sendFile(f, 'direct');
          }}
          className={`relative flex-1 flex items-center justify-center bg-black overflow-hidden ${
            isFullscreen ? 'h-full' : 'h-[72vh] min-h-[360px]'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            tabIndex={0}
            style={{
              touchAction: 'none',
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
              cursor: cursorOwner === 'host' || cursorBlocked ? BLOCKED_CURSOR_CSS : 'default',
            }}
            onContextMenu={(e) => e.preventDefault()}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onMouseMove={(e) => {
              if (cursorOwner === 'host') return;
              const now = performance.now();
              if (now - lastMouseMoveSentRef.current < 8) return;
              lastMouseMoveSentRef.current = now;
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-move', x, y });
            }}
            onMouseDown={(e) => {
              e.currentTarget.focus();
              if (cursorOwner === 'host') setCursorOwner('remote');
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-down', button: buttonName(e.button), x, y });
            }}
            onMouseUp={(e) => {
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-up', button: buttonName(e.button), x, y });
            }}
            onWheel={(e) => {
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-wheel', deltaX: e.deltaX, deltaY: e.deltaY, x, y });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && document.fullscreenElement) return;
              e.preventDefault();
              sendControl({
                type: 'key-down',
                key: e.key,
                code: e.code,
                ctrl: e.ctrlKey,
                alt: e.altKey,
                shift: e.shiftKey,
                meta: e.metaKey,
              });
            }}
            onKeyUp={(e) => {
              if (e.key === 'Escape' && document.fullscreenElement) return;
              e.preventDefault();
              sendControl({ type: 'key-up', key: e.key, code: e.code });
            }}
            className="w-full h-full object-contain focus:outline-none transition-transform duration-75"
          />

          {remoteFrameUrl && (
            <img
              ref={imgRef}
              src={remoteFrameUrl}
              alt="Uzak Ekran"
              draggable={false}
              onLoad={(e) => {
                const iw = e.currentTarget.naturalWidth;
                const ih = e.currentTarget.naturalHeight;
                if (iw && ih && (iw !== remoteFrameDims.w || ih !== remoteFrameDims.h)) {
                  setRemoteFrameDims({ w: iw, h: ih });
                }
              }}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none transition-transform duration-75"
            />
          )}

          {!remoteStream && !remoteFrameUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-white/70 gap-3">
              <div className="h-8 w-8 rounded-full border-2 border-white/20 border-t-[#0A84FF] animate-spin" />
              <span className="text-xs font-medium">{statusText}</span>
            </div>
          )}

          {isDraggingFile && (
            <div className="absolute inset-4 rounded-2xl border-2 border-dashed border-[#0A84FF] bg-[#0A84FF]/15 backdrop-blur-sm flex items-center justify-center pointer-events-none">
              <span className="text-sm font-semibold text-white">
                Dosyayı bırakın — doğrudan karşı bilgisayara gönderilecek
              </span>
            </div>
          )}

          {toastText && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-[#1C1C22]/95 border border-white/15 text-white px-4 py-2 text-xs font-medium shadow-xl">
              {toastText}
            </div>
          )}

          {/* Apple iMessage Sohbet Çekmecesi */}
          {chatOpen && (
            <div className="absolute right-2 sm:right-4 top-2 sm:top-4 bottom-2 sm:bottom-4 left-2 sm:left-auto sm:w-80 rounded-[22px] bg-[#16161C]/95 backdrop-blur-2xl shadow-2xl border border-white/12 flex flex-col overflow-hidden text-white z-40">
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                <span className="text-sm font-semibold text-white">Sohbet & Dosyalar</span>
                <button onClick={() => setChatOpen(false)} className="text-white/60 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-sm">
                {chatLogs.length === 0 && (
                  <p className="text-xs text-white/45 text-center mt-8">Mesaj yazın veya dosya yükleyin.</p>
                )}
                {chatLogs.map((c) => (
                  <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-center gap-1.5 text-[10px] text-white/45 mb-1 px-1">
                      <span className="font-medium">{c.sender}</span>
                      <span>·</span>
                      <span>{c.timestamp}</span>
                    </div>
                    <div
                      className={`max-w-[88%] px-3.5 py-2.5 shadow-sm ${
                        c.isMe
                          ? 'bg-[#0A84FF] text-white rounded-[18px] rounded-br-[5px]'
                          : 'bg-[#2C2C35] text-[#F5F5F7] rounded-[18px] rounded-bl-[5px]'
                      }`}
                    >
                      {c.text && <p className="text-[13px] leading-snug break-words">{c.text}</p>}
                      {c.file && (
                        <div className="mt-1 flex items-center justify-between gap-2 rounded-xl bg-black/25 p-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-4 h-4 text-white shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-medium truncate text-white">{c.file.name}</div>
                              <div className="text-[10px] text-white/70">{formatBytes(c.file.size)}</div>
                            </div>
                          </div>
                          <a
                            href={c.file.dataUrl}
                            download={c.file.name}
                            className="inline-flex items-center gap-1 rounded-full bg-white text-[#1D1D1F] hover:bg-white/90 px-2.5 py-1 text-[11px] font-semibold shrink-0 transition"
                          >
                            <Download className="w-3 h-3" /> İndir
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="p-2.5 border-t border-white/10 flex items-center gap-1.5 bg-black/25">
                <label className="cursor-pointer rounded-xl bg-white/10 hover:bg-white/20 p-2 text-white/80 hover:text-white transition">
                  <Paperclip className="w-4 h-4" />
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
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Mesaj yazın..."
                  className="flex-1 rounded-xl bg-white/10 border border-white/10 text-white placeholder:text-white/45 px-3 py-2 text-xs focus:outline-none focus:border-[#0A84FF]"
                />
                <button type="submit" className="rounded-xl bg-[#0A84FF] text-white px-3 py-2 hover:bg-[#1E8FFF]">
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {disconnectAlert && (
        <div className="max-w-xl mx-auto flex items-center justify-between gap-3 rounded-2xl bg-[#FF453A]/15 border border-[#FF453A]/35 px-5 py-3.5 text-sm text-[#FF453A] dark:text-[#FF6961] shadow-sm">
          <div className="flex items-center gap-2.5 font-medium">
            <PhoneOff className="w-4 h-4 shrink-0" />
            <span>{disconnectAlert}</span>
          </div>
          <button
            onClick={() => setDisconnectAlert('')}
            className="rounded-full p-1 hover:bg-black/10 dark:hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Başlık */}
      <div className="text-center max-w-2xl mx-auto pt-1">
        <div className="inline-flex items-center gap-2 rounded-full bg-black/[0.04] dark:bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] border border-black/[0.07] dark:border-white/[0.08] mb-3.5">
          <span className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'}`} />
          {statusText}
        </div>
        <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
          Saniyeler içinde bağlanın.
        </h1>
        <p className="mt-2.5 text-sm sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
          Kurulum gerektirmeden tarayıcıdan uzak masaüstüne bağlanın veya 9 haneli kodunuzu paylaşın.
        </p>
      </div>

      {/* Ana İkili Kart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <div className="apple-card p-5 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                Bu Oturumun Adresi
              </span>
              <div className="relative group inline-flex items-center cursor-default">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    !wsConnected
                      ? 'text-[#8E8E93]'
                      : pingMs !== null && pingMs > 150
                        ? 'text-[#FF453A]'
                        : pingMs !== null && pingMs > 60
                          ? 'text-[#FF9F0A]'
                          : 'text-[#30D158]'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  {wsConnected ? 'Hazır' : 'Bağlanıyor'}
                </span>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-2 z-30 whitespace-nowrap rounded-xl bg-[#1D1D1F] dark:bg-[#2C2C2E] text-white px-2.5 py-1.5 text-[11px] font-medium shadow-lg flex items-center gap-1.5 border border-white/10">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      !wsConnected
                        ? 'bg-[#8E8E93]'
                        : pingMs !== null && pingMs > 150
                          ? 'bg-[#FF453A]'
                          : pingMs !== null && pingMs > 60
                            ? 'bg-[#FF9F0A]'
                            : 'bg-[#30D158]'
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

            <div className="mt-4 sm:mt-5 flex items-center justify-between gap-3">
              <div className="text-3xl sm:text-5xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                {myId ? formatAysId(myId) : '--- --- ---'}
              </div>
              <button
                onClick={copyId}
                disabled={!myId}
                className="flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] px-4 py-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition active:scale-95"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#30D158]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>

            <p className="mt-4 text-sm text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
              Bu oturuma ait bağlantı adresi.
            </p>
          </div>

          <div className="mt-7 pt-4 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#8E8E93]">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
              Şifreli bağlantı
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] px-3 py-1 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition"
            >
              <Settings className="w-3.5 h-3.5" />
              Ayarlar
            </button>
          </div>
        </div>

        <form onSubmit={handleConnect} className="apple-card p-5 sm:p-8 flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Uzak Masaüstüne Bağlan
            </span>

            <div className="mt-4 sm:mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  AysDesk Adresi (9 Haneli Kod)
                </label>
                <div className="relative">
                  <Monitor className="w-4 h-4 text-[#8E8E93] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={targetId}
                    onChange={(e) => setTargetId(formatAysId(e.target.value))}
                    placeholder="482 910 334"
                    maxLength={11}
                    className="w-full apple-input pl-11 pr-4 py-3.5 text-lg font-medium tabular-nums tracking-wide"
                  />
                </div>
              </div>
            </div>

            {errorText && (
              <div className="mt-4 rounded-xl bg-[#FF453A]/15 border border-[#FF453A]/25 text-[#FF6961] px-4 py-2.5 text-xs font-medium">
                {errorText}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!wsConnected}
            className="mt-6 w-full rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] disabled:opacity-50 text-white py-3.5 text-sm font-medium shadow-sm transition active:scale-[0.99]"
          >
            Bağlan
          </button>
        </form>
      </div>

      {/* Listem (Klasörlü Favoriler) & Son Bağlanılanlar */}
      <div className="apple-card p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="inline-flex items-center rounded-full bg-black/[0.05] dark:bg-white/[0.08] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setDeviceTab('recent')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                deviceTab === 'recent'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-[#0A84FF]" />
              Son Bağlanılanlar ({recentDevices.length})
            </button>
            <button
              type="button"
              onClick={() => setDeviceTab('favorites')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition ${
                deviceTab === 'favorites'
                  ? 'bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                  : 'text-[#6E6E73] dark:text-[#A1A1A6] hover:text-[#1D1D1F] dark:hover:text-white'
              }`}
            >
              <Folder className="w-3.5 h-3.5 text-[#0A84FF]" />
              Listem ({favoriteDevices.length})
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {deviceTab === 'favorites' && (
              <button
                type="button"
                onClick={() => setAddingFolder((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1D1D1F] dark:text-[#F5F5F7] px-3 py-2 text-xs font-medium transition"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Klasör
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-3.5 py-2 text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Cihaz Ekle
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          {deviceTab === 'favorites' && (
            <aside className="w-full sm:w-48 shrink-0 sm:border-r border-black/[0.06] dark:border-white/[0.08] sm:pr-4 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedFolder('ALL')}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition text-left ${
                  selectedFolder === 'ALL'
                    ? 'bg-[#1D1D1F] dark:bg-[#F5F5F7] text-white dark:text-[#1D1D1F]'
                    : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#6E6E73] dark:text-[#A1A1A6] hover:bg-black/[0.09] dark:hover:bg-white/[0.12]'
                }`}
              >
                <span className="truncate">Tümü</span>
                <span className="opacity-70 text-[11px] tabular-nums">{favoriteDevices.length}</span>
              </button>
              {allFolders.map((fname) => {
                const count = favoriteDevices.filter((d) => (d.folder || 'Genel') === fname).length;
                const active = selectedFolder === fname;
                return (
                  <div
                    key={fname}
                    className={`w-full flex items-center justify-between rounded-xl text-xs font-medium transition ${
                      active
                        ? 'bg-[#1D1D1F] dark:bg-[#F5F5F7] text-white dark:text-[#1D1D1F]'
                        : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#6E6E73] dark:text-[#A1A1A6] hover:bg-black/[0.09] dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(fname)}
                      className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 text-left"
                    >
                      <Folder className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate flex-1">{fname}</span>
                      <span className="opacity-70 text-[11px] tabular-nums shrink-0">{count}</span>
                    </button>
                    {fname !== 'Genel' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteFolder(fname)}
                        title="Klasörü sil (cihazlar Genel klasörüne taşınır)"
                        className="pr-2.5 pl-0.5 py-2 opacity-60 hover:opacity-100 shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
              {addingFolder && (
                <div className="flex flex-col gap-1.5 pt-1">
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
                    className="apple-input px-3 py-1.5 text-xs w-full"
                  />
                  <button
                    type="button"
                    onClick={handleAddFolder}
                    className="rounded-xl bg-[#0A84FF] text-white px-3 py-1.5 text-xs font-medium"
                  >
                    Ekle
                  </button>
                </div>
              )}
            </aside>
          )}

          <div className="flex-1 min-w-0">
            {activeList.length === 0 ? (
              <p className="text-xs text-[#8E8E93] text-center py-6">
                {deviceTab === 'favorites'
                  ? selectedFolder === 'ALL'
                    ? 'Listenizde henüz kayıtlı cihaz yok. Sağ üstten cihaz ekleyebilir veya Son Bağlanılanlar sekmesinden yıldızlayabilirsiniz.'
                    : `"${selectedFolder}" klasöründe henüz cihaz yok.`
                  : 'Henüz son bağlanılan cihaz yok. Bir cihaza bağlandığınızda buraya otomatik eklenir.'}
              </p>
            ) : (
              <div
                className={`grid gap-3 ${
                  deviceTab === 'favorites'
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {activeList.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-black/[0.05] dark:border-white/[0.07] p-4 flex items-center justify-between gap-2 hover:border-[#0A84FF]/40 transition"
                  >
                    <button
                      onClick={() => {
                        setTargetId(formatAysId(d.id));
                        if (d.password) setPassword(d.password);
                      }}
                      onDoubleClick={() => initiateConnect(d.id, d.password)}
                      title="Bağlanmak için çift tıklayın"
                      className="text-left min-w-0 flex-1 select-none"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                          {d.alias}
                        </span>
                        {d.password && (
                          <Lock className="w-3 h-3 text-[#30D158] shrink-0" />
                        )}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-[#6E6E73] dark:text-[#A1A1A6] mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{formatAysId(d.id)}</span>
                        {d.favorite && (deviceTab === 'recent' || selectedFolder === 'ALL') && (
                          <span className="inline-flex items-center gap-1 font-sans text-[10px] rounded-full bg-black/[0.06] dark:bg-white/10 px-2 py-0.5">
                            <Folder className="w-2.5 h-2.5" />
                            {d.folder || 'Genel'}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => toggleFavorite(d.id)}
                        title={d.favorite ? 'Listemden çıkar' : 'Listeme ekle'}
                        className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            d.favorite ? 'fill-[#FFD60A] text-[#FFD60A]' : 'text-[#8E8E93]'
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
                        className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#8E8E93] hover:text-[#0A84FF] transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => removeSavedDevice(d.id)}
                        title="Sil"
                        className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#8E8E93] hover:text-[#FF453A] transition"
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

      {/* Favori / Cihaz Düzenleme Modalı */}
      {editDeviceModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={saveEditDeviceModal}
            className="w-full max-w-md rounded-[24px] bg-white dark:bg-[#1C1C22] border border-black/10 dark:border-white/10 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {editDeviceModal.isNew ? 'Yeni Favori Cihaz Ekle' : 'Cihazı Düzenle'}
              </h3>
              <button type="button" onClick={() => setEditDeviceModal(null)} className="text-[#8E8E93]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                9 Haneli AysDesk ID
              </label>
              <input
                required
                inputMode="numeric"
                disabled={!editDeviceModal.isNew}
                value={editDeviceModal.id}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, id: formatAysId(e.target.value) })
                }
                placeholder="482 910 334"
                maxLength={11}
                className="w-full apple-input px-3.5 py-2.5 text-sm font-mono tabular-nums disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Cihaz Adı
              </label>
              <input
                required
                value={editDeviceModal.alias}
                onChange={(e) => setEditDeviceModal({ ...editDeviceModal, alias: e.target.value })}
                placeholder="Örn: Ofis Muhasebe PC"
                className="w-full apple-input px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                Gözetimsiz Erişim Şifresi <span className="text-[#8E8E93]">(Tek tıkla bağlanmak için)</span>
              </label>
              <input
                type="password"
                value={editDeviceModal.password}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, password: e.target.value })
                }
                placeholder="Opsiyonel"
                className="w-full apple-input px-3.5 py-2.5 text-sm"
              />
            </div>

            <label className="flex items-center justify-between rounded-xl bg-black/[0.04] dark:bg-white/[0.05] px-3.5 py-2.5 text-xs cursor-pointer">
              <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">Listeme (Favorilere) kaydet</span>
              <input
                type="checkbox"
                checked={editDeviceModal.favorite}
                onChange={(e) =>
                  setEditDeviceModal({ ...editDeviceModal, favorite: e.target.checked })
                }
                className="accent-[#0A84FF]"
              />
            </label>

            {editDeviceModal.favorite && (
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1">
                  Klasör
                </label>
                <select
                  value={folders.includes(editDeviceModal.folder) ? editDeviceModal.folder : 'Genel'}
                  onChange={(e) =>
                    setEditDeviceModal({ ...editDeviceModal, folder: e.target.value })
                  }
                  className="w-full apple-input px-3.5 py-2.5 text-sm"
                >
                  {folders.map((fname) => (
                    <option key={fname} value={fname}>
                      {fname}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDeviceModal(null)}
                className="rounded-full bg-black/[0.06] dark:bg-white/10 px-4 py-2 text-xs font-medium"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#0A84FF] hover:bg-[#1E8FFF] text-white px-5 py-2 text-xs font-medium"
              >
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Web Ayarlar Modalı (Profil + Engellenen Cihazlar) */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              localStorage.setItem('aysdesk_web_nickname', nickname.trim());
              localStorage.setItem('aysdesk_web_avatar', avatarDataUrl);
              sendSignal({
                type: 'register',
                preferredId: myId || localStorage.getItem('aysdesk_web_id') || undefined,
                displayName: nickname.trim() || 'Web Tarayıcı',
                avatarDataUrl: avatarDataUrl || undefined,
                platform: 'web',
              });
              setSettingsOpen(false);
              showToast('Ayarlar kaydedildi.');
            }}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto rounded-[24px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/10 p-6 shadow-2xl space-y-4 text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Profil & Engellenen Cihazlar</h3>
              <button type="button" onClick={() => setSettingsOpen(false)}>
                <X className="w-4 h-4 text-[#8E8E93]" />
              </button>
            </div>

            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <label className="relative cursor-pointer shrink-0">
                  {avatarDataUrl ? (
                    <img src={avatarDataUrl} alt="Profil" className="h-12 w-12 rounded-full object-cover border border-white/15" />
                  ) : (
                    <div className="h-12 w-12 rounded-full bg-black/[0.06] dark:bg-white/10 flex items-center justify-center text-[#8E8E93]">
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
                          setAvatarDataUrl(await resizeAvatarFile(f));
                        } catch {
                          showToast('Profil resmi yüklenemedi.');
                        }
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-medium text-[#8E8E93] mb-1">Takma Ad</label>
                  <input
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Web Tarayıcı"
                    maxLength={32}
                    className="w-full apple-input px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
              {avatarDataUrl && (
                <button type="button" onClick={() => setAvatarDataUrl('')} className="text-[11px] text-[#FF453A] hover:underline">
                  Profil resmini kaldır
                </button>
              )}
            </div>

            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] p-3.5 space-y-2.5">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5 text-[#FF453A]" /> Engellenen Cihazlar ({blockedIds.length})
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  value={newBlockId}
                  onChange={(e) => setNewBlockId(formatAysId(e.target.value))}
                  placeholder="9 haneli kod ekle..."
                  maxLength={11}
                  className="flex-1 apple-input px-3 py-1.5 text-xs font-mono tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newBlockId.replace(/\D/g, '');
                    if (clean.length !== 9) return;
                    if (!blockedIds.includes(clean)) setBlockedIds((prev) => [clean, ...prev]);
                    setNewBlockId('');
                  }}
                  className="rounded-full bg-[#FF453A] text-white px-3 py-1.5 text-[11px] font-medium"
                >
                  Engelle
                </button>
              </div>
              {blockedIds.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {blockedIds.map((bid) => (
                    <div key={bid} className="flex items-center justify-between rounded-xl bg-white/80 dark:bg-white/[0.06] px-3 py-1.5 text-xs">
                      <span className="font-mono tabular-nums">{formatAysId(bid)}</span>
                      <button
                        type="button"
                        onClick={() => setBlockedIds((prev) => prev.filter((x) => x !== bid))}
                        className="text-[11px] text-[#0A84FF] hover:underline"
                      >
                        Kaldır
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-full bg-black/[0.06] dark:bg-white/10 px-4 py-2 text-xs font-medium"
              >
                Vazgeç
              </button>
              <button type="submit" className="rounded-full bg-[#0A84FF] text-white px-5 py-2 text-xs font-medium">
                Kaydet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Giden Bağlantı İsteği — Onay Bekleniyor + Şifre + Ön Sohbet Modalı */}
      {pendingOutgoing && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[26px] bg-white dark:bg-[#1C1C1E] border border-black/[0.08] dark:border-white/10 p-6 shadow-2xl space-y-4 text-[#1D1D1F] dark:text-[#F5F5F7]">
            <div className="flex items-center gap-3">
              {pendingOutgoing.targetAvatar ? (
                <img src={pendingOutgoing.targetAvatar} alt="" className="h-11 w-11 rounded-full object-cover border border-white/15" />
              ) : (
                <div className="h-11 w-11 rounded-full bg-[#0A84FF]/15 flex items-center justify-center">
                  <div className="h-5 w-5 rounded-full border-2 border-[#0A84FF] border-t-transparent animate-spin" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold">
                  {pendingOutgoing.autoConnecting ? 'Bağlantı Kuruluyor...' : 'Onay Bekleniyor...'}
                </h3>
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] truncate">
                  {pendingOutgoing.targetName} ({formatAysId(pendingOutgoing.targetId)})
                </p>
              </div>
            </div>

            {pendingOutgoing.autoConnecting ? (
              <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] px-4 py-3 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                Kayıtlı erişim şifresi ile güvenli uzak masaüstü oturumu başlatılıyor...
              </div>
            ) : (
            <>
            <form onSubmit={handleSubmitModalPassword} className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] p-3.5 space-y-2">
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                Şifre ile hemen bağlan (varsa gözetimsiz şifreyi girin):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={modalPassword}
                  onChange={(e) => setModalPassword(e.target.value)}
                  placeholder="Gözetimsiz şifre..."
                  className="flex-1 apple-input px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={!pendingOutgoing.sessionId || !modalPassword}
                  className="rounded-full bg-[#0A84FF] text-white px-3.5 py-1.5 text-xs font-medium shrink-0 disabled:opacity-50"
                >
                  Şifreyle Gir
                </button>
              </div>
              {modalPasswordErr && <p className="text-[11px] text-[#FF453A]">{modalPasswordErr}</p>}
            </form>

            <div className="rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-[#8E8E93] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0A84FF]" /> Sohbet
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1.5 text-xs">
                {preChatLogs.length === 0 ? (
                  <p className="text-[11px] text-[#8E8E93] text-center py-2">
                    Onay beklerken karşı tarafa mesaj yazabilirsiniz.
                  </p>
                ) : (
                  preChatLogs.map((c) => (
                    <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[85%] px-3 py-1.5 rounded-2xl text-xs ${
                          c.isMe ? 'bg-[#0A84FF] text-white' : 'bg-white dark:bg-white/10 text-[#1D1D1F] dark:text-white'
                        }`}
                      >
                        {c.text}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => sendPreChat(e, pendingOutgoing.sessionId, pendingOutgoing.targetId)}
                className="flex items-center gap-1.5"
              >
                <input
                  value={preChatInput}
                  onChange={(e) => setPreChatInput(e.target.value)}
                  placeholder="Mesaj yaz..."
                  className="flex-1 apple-input px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={!pendingOutgoing.sessionId}
                  className="rounded-full bg-[#0A84FF] text-white p-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
            </>
            )}

            <button
              type="button"
              onClick={handleCancelOutgoing}
              className="w-full rounded-full bg-[#FF453A]/15 hover:bg-[#FF453A]/25 text-[#FF3B30] dark:text-[#FF6961] py-2.5 text-xs font-semibold transition"
            >
              İsteği İptal Et
            </button>
          </div>
        </div>
      )}

      {/* Gelen Bağlantı İsteği Modalı (+ Ön Sohbet + Engelle) */}
      {incoming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-[26px] bg-[#1C1C22] p-6 shadow-2xl border border-white/10 text-white space-y-4">
            <div className="flex items-center gap-3">
              {incoming.requesterAvatar ? (
                <img src={incoming.requesterAvatar} alt="" className="h-11 w-11 rounded-full object-cover border border-white/15" />
              ) : (
                <div className="h-11 w-11 rounded-full bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
                  <User className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold">Bağlantı İsteği</h3>
                <p className="text-xs text-white/60 truncate">
                  {incoming.requesterName} ({formatAysId(incoming.fromId)}) · {incoming.requesterIp}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-2xl bg-white/[0.06] p-3.5 text-xs">
              {(
                [
                  ['controlInput', 'Klavye ve Fare Kontrolü'],
                  ['clipboard', 'Pano (Kopyala/Yapıştır) Paylaşımı'],
                  ['audio', 'Sistem Sesi Aktarımı'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={perms[key]}
                    onChange={(e) => setPerms((p) => ({ ...p, [key]: e.target.checked }))}
                    className="h-4 w-4 accent-[#0A84FF] rounded"
                  />
                </label>
              ))}
            </div>

            <div className="rounded-2xl bg-white/[0.06] p-3 space-y-2">
              <div className="text-[11px] font-semibold text-white/60 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#0A84FF]" /> Sohbet
              </div>
              <div className="max-h-28 overflow-y-auto space-y-1.5 text-xs">
                {preChatLogs.length === 0 ? (
                  <p className="text-[11px] text-white/40 text-center py-1.5">
                    Onaylamadan önce karşı tarafla yazışabilirsiniz.
                  </p>
                ) : (
                  preChatLogs.map((c) => (
                    <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[85%] px-3 py-1.5 rounded-2xl text-xs ${c.isMe ? 'bg-[#0A84FF] text-white' : 'bg-white/15 text-white'}`}>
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
                  className="flex-1 apple-input px-3 py-1.5 text-xs"
                />
                <button type="submit" className="rounded-full bg-[#0A84FF] text-white p-1.5">
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => {
                  setPreChatLogs([]);
                  rejectIncoming();
                }}
                className="rounded-full bg-white/10 hover:bg-white/15 py-2.5 text-xs font-medium transition"
              >
                Reddet
              </button>
              <button
                onClick={() => setConfirmBlockReq(incoming)}
                className="rounded-full bg-[#FF453A]/20 hover:bg-[#FF453A]/30 text-[#FF6961] py-2.5 text-xs font-semibold transition"
              >
                Engelle
              </button>
              <button
                onClick={() => {
                  setPreChatLogs((prevPre) => {
                    if (prevPre.length > 0) setChatLogs((c) => [...c, ...prevPre]);
                    return [];
                  });
                  acceptIncoming();
                }}
                className="rounded-full bg-[#30D158] hover:bg-[#28be4c] py-2.5 text-xs font-semibold text-black transition"
              >
                Kabul Et
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Engelleme Onay Diyaloğu */}
      {confirmBlockReq && (
        <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-[24px] bg-[#1C1C22] border border-white/10 p-5 shadow-2xl text-white text-center space-y-3">
            <h4 className="text-sm font-semibold">Cihazı Engelle</h4>
            <p className="text-xs text-white/70 leading-relaxed">
              <b>{confirmBlockReq.requesterName}</b> ({formatAysId(confirmBlockReq.fromId)}) cihazını engellemek istediğinize emin misiniz?
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => setConfirmBlockReq(null)}
                className="rounded-full bg-white/10 py-2 text-xs font-medium"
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
                className="rounded-full bg-[#FF453A] text-white py-2 text-xs font-semibold"
              >
                Evet, Engelle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
