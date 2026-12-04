import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  EyeOff,
  FileText,
  FileUp,
  KeyRound,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  Paperclip,
  Pencil,
  PhoneOff,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Star,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  BrandingConfig,
  RemoteControlEvent,
  SavedDevice,
  ScreenInfo,
  SessionPermissions,
  SignalMessage,
} from '@aysdesk/shared';
import { DEFAULT_BRANDING, formatAysId, normalizeVideoPointer } from '@aysdesk/shared';

declare global {
  interface Window {
    aysDesktop?: {
      getBranding: () => Promise<BrandingConfig>;
      getHostname: () => Promise<string>;
      saveServerSettings: (serverUrl: string, serverPublicKey: string) => Promise<BrandingConfig>;
      getScreens: () => Promise<ScreenInfo[]>;
      setActiveScreen: (index: number) => Promise<void>;
      focusWindow: () => Promise<void>;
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
      installUpdate: (downloadUrl: string) => Promise<{ ok: boolean; reason?: string }>;
      onUpdateProgress: (cb: (p: { percent: number; downloadedMB: number; totalMB: number }) => void) => () => void;
      setViewerShortcutCapture: (enabled: boolean) => Promise<void>;
      onViewerShortcut: (cb: (name: 'alt-tab' | 'win' | 'win-d' | 'task-manager') => void) => () => void;
      captureNativeStream?: () => Promise<MediaStream>;
      injectInput: (evt: RemoteControlEvent) => void;
    };
  }
}

interface IncomingReq {
  sessionId: string;
  fromId: string;
  requesterName: string;
  requesterIp: string;
  passwordValid: boolean;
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
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [hostname, setHostname] = useState('AysDesk PC');
  const [wsConnected, setWsConnected] = useState(false);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [myId, setMyId] = useState('');
  const [copied, setCopied] = useState(false);

  const [targetId, setTargetId] = useState('');
  const [connectPass, setConnectPass] = useState('');
  const [unattendedPass, setUnattendedPass] = useState('');
  const [statusText, setStatusText] = useState('Bağlanıyor...');
  const [errorText, setErrorText] = useState('');
  const [toastText, setToastText] = useState('');
  const [disconnectAlert, setDisconnectAlert] = useState('');
  const [updateInfo, setUpdateInfo] = useState<{ version: string; url: string } | null>(null);
  const [updating, setUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{
    percent: number;
    downloadedMB: number;
    totalMB: number;
  } | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editServerUrl, setEditServerUrl] = useState('');
  const [editPublicKey, setEditPublicKey] = useState('');

  const [savedDevices, setSavedDevices] = useState<SavedDevice[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('aysdesk_saved_devices') || '[]') as SavedDevice[];
    } catch {
      return [];
    }
  });
  const [editDeviceModal, setEditDeviceModal] = useState<{
    isNew: boolean;
    id: string;
    alias: string;
    password: string;
    favorite: boolean;
  } | null>(null);

  const [incoming, setIncoming] = useState<IncomingReq | null>(null);
  const [pendingOutgoing, setPendingOutgoing] = useState<{
    targetId: string;
    hasPassword: boolean;
    secondsLeft: number;
  } | null>(null);
  const [perms, setPerms] = useState<SessionPermissions>(DEFAULT_BRANDING.defaultPermissions);
  const [sessionRole, setSessionRole] = useState<'host' | 'viewer' | null>(null);
  const [activePeerId, setActivePeerId] = useState('');
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const [remoteScreens, setRemoteScreens] = useState<ScreenInfo[]>([]);
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [privacyEnabled, setPrivacyEnabled] = useState(false);
  const [canUsePrivacy, setCanUsePrivacy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatLogs, setChatLogs] = useState<ChatItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const pingSentAtRef = useRef<number | null>(null);
  const pingSamplesRef = useRef<number[]>([]);
  const lastMouseMoveSentRef = useRef<number>(0);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const hostScreensRef = useRef<ScreenInfo[]>([]);
  const sessionIdRef = useRef('');
  const peerIdRef = useRef('');
  const pendingTargetIdRef = useRef('');
  const pendingPasswordRef = useRef('');
  const chatOpenRef = useRef(false);
  const localDisconnectRef = useRef(false);
  const wasInSessionRef = useRef(false);
  const sessionAuthByPasswordRef = useRef(false);
  const disconnectGraceRef = useRef<number | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const permsRef = useRef<SessionPermissions>(DEFAULT_BRANDING.defaultPermissions);
  const brandingRef = useRef<BrandingConfig>(DEFAULT_BRANDING);
  const iceRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const fileBuffersRef = useRef<
    Map<string, { name: string; size: number; mime: string; delivery: 'chat' | 'direct'; chunks: string[] }>
  >(new Map());

  useEffect(() => {
    permsRef.current = perms;
  }, [perms]);

  useEffect(() => {
    brandingRef.current = branding;
  }, [branding]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid && remoteStream) {
      vid.srcObject = remoteStream;
      vid.play().catch(() => {});
    }
  }, [remoteStream, sessionRole]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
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
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('blur', onBlur);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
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
    window.aysDesktop?.setViewerShortcutCapture(sessionRole === 'viewer');
    if (sessionRole !== 'viewer' || !window.aysDesktop?.onViewerShortcut) return;
    return window.aysDesktop.onViewerShortcut((name) => {
      sendControl({ type: 'shortcut', name });
    });
  }, [sessionRole]);

  // 30 saniyelik bağlantı isteği zaman aşımı sayacı
  useEffect(() => {
    if (!pendingOutgoing) return;
    const timer = window.setInterval(() => {
      setPendingOutgoing((prev) => {
        if (!prev) return null;
        if (prev.secondsLeft <= 1) {
          sendSignal({
            type: 'connect-cancel',
            targetId: prev.targetId,
            reason: 'Bağlantı isteği zaman aşımına uğradı (30 sn).',
          });
          pendingTargetIdRef.current = '';
          setErrorText('Karşı taraftan 30 saniye içinde yanıt alınamadı.');
          return null;
        }
        return { ...prev, secondsLeft: prev.secondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [Boolean(pendingOutgoing)]);

  const showToast = (msg: string) => {
    setToastText(msg);
    setTimeout(() => setToastText(''), 3500);
  };

  const rememberDevice = (id: string, usedPass?: string) => {
    const clean = id.replace(/\D/g, '');
    if (clean.length !== 9) return;
    setSavedDevices((prev) => {
      const existing = prev.find((d) => d.id === clean);
      const next: SavedDevice[] = [
        {
          id: clean,
          alias: existing?.alias || `Cihaz ${clean.slice(-4)}`,
          password: usedPass || existing?.password || '',
          favorite: existing?.favorite || false,
          lastConnectedAt: new Date().toISOString(),
        },
        ...prev.filter((d) => d.id !== clean),
      ].slice(0, 16);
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

        // GitHub Releases otomatik güncelleme kontrolü
        window.aysDesktop.checkUpdate().then((u) => {
          if (u.hasUpdate && u.latestVersion && u.downloadUrl) {
            setUpdateInfo({ version: u.latestVersion, url: u.downloadUrl });
          }
        }).catch(() => {});
      }
      setUnattendedPass(localStorage.getItem('aysdesk_unattended_pass') || '');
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
    }
  };

  const cleanupPeer = (remoteClosedReason?: string) => {
    const hadSession = wasInSessionRef.current;
    wasInSessionRef.current = false;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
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
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    pendingIceRef.current = [];
    fileBuffersRef.current.clear();
    window.aysDesktop?.setPrivacyScreen(false);
    window.aysDesktop?.stopRemoteCursor();
    window.aysDesktop?.closeHostToolbar();
    setRemoteStream(null);
    setPrivacyEnabled(false);
    setCanUsePrivacy(false);
    sessionAuthByPasswordRef.current = false;
    setRemoteScreens([]);
    setActiveScreenIdx(0);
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
      setRemoteScreens(evt.screens);
      setActiveScreenIdx(evt.activeIndex);
      return;
    }
    if (evt.type === 'switch-screen') {
      const targetScreen = hostScreensRef.current[evt.index];
      if (!targetScreen || !pcRef.current) return;
      try {
        const newStream = await captureScreenStream(targetScreen.id);
        const newTrack = newStream.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && newTrack) {
          await sender.replaceTrack(newTrack);
          localStreamRef.current?.getTracks().forEach((t) => t.stop());
          localStreamRef.current = newStream;
          setActiveScreenIdx(evt.index);
          window.aysDesktop?.setActiveScreen(evt.index);
          sendControl({
            type: 'screens-list',
            screens: hostScreensRef.current,
            activeIndex: evt.index,
          });
        }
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
    if (evt.type === 'clipboard-sync' && !permsRef.current.clipboard) return;
    if (evt.type === 'privacy-toggle') {
      // Gizlilik modu yalnızca gözetimsiz şifreyle bağlanan oturumlarda aktif edilebilir
      if (!sessionAuthByPasswordRef.current) return;
      window.aysDesktop?.setPrivacyScreen(evt.enabled);
      setPrivacyEnabled(evt.enabled);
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

    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      setRemoteStream(stream);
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
            cleanupPeer('Ağ bağlantısı kesildi (zaman aşımı).');
            setStatusText('Çevrimiçi · Bağlantıya hazır');
          }
        }, 8000);
      } else if (pc.connectionState === 'failed') {
        cleanupPeer('Ağ bağlantısı kesildi.');
        setStatusText('Çevrimiçi · Bağlantıya hazır');
      }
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
      const stream = await captureScreenStream(screens[0]?.id);

      localStreamRef.current = stream;
      sessionIdRef.current = req.sessionId;
      peerIdRef.current = req.fromId;
      wasInSessionRef.current = true;
      localDisconnectRef.current = false;
      sessionAuthByPasswordRef.current = Boolean(req.passwordValid);
      setDisconnectAlert('');
      setActivePeerId(req.fromId);
      setSessionRole('host');
      setIncoming(null);
      setStatusText(`Aktif oturum · ${req.requesterName} (${formatAysId(req.fromId)}) bağlı`);
      const peerLabel = req.requesterName || formatAysId(req.fromId);
      window.aysDesktop?.startRemoteCursor(peerLabel);
      window.aysDesktop?.openHostToolbar(peerLabel, permsRef.current.controlInput);

      const pc = createPc(req.fromId, req.sessionId);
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
      pc.ondatachannel = (ev) => {
        dcRef.current = ev.channel;
        ev.channel.onopen = () => {
          if (screens.length > 0) {
            sendControl({ type: 'screens-list', screens, activeIndex: 0 });
          }
        };
        ev.channel.onmessage = (m) => {
          try {
            handleIncomingDataEvent(JSON.parse(m.data) as RemoteControlEvent);
          } catch {
            // ignore
          }
        };
      };

      sendSignal({
        type: 'connect-response',
        sessionId: req.sessionId,
        targetId: req.fromId,
        accepted: true,
        permissions: permsRef.current,
        authenticatedByPassword: Boolean(req.passwordValid),
      });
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
    if (!branding.serverUrl) return;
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
        const savedId = localStorage.getItem('aysdesk_desktop_id') || undefined;
        const pass = localStorage.getItem('aysdesk_unattended_pass') || '';
        const passHash = pass ? await sha256Hex(pass) : undefined;
        sendSignal({
          type: 'register',
          preferredId: savedId,
          displayName: hostname,
          platform: 'windows',
          hasUnattendedPassword: Boolean(passHash),
          unattendedPasswordHash: passHash,
        });
        if (heartbeatTimer) window.clearInterval(heartbeatTimer);
        measurePing();
        heartbeatTimer = window.setInterval(() => {
          measurePing();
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
          localStorage.setItem('aysdesk_desktop_id', msg.id);
          if (msg.iceServers?.length) iceRef.current = msg.iceServers;
        } else if (msg.type === 'error') {
          setPendingOutgoing(null);
          setErrorText(msg.message);
        } else if (msg.type === 'connect-cancel') {
          setIncoming((curr) => (curr && (!msg.sessionId || curr.sessionId === msg.sessionId) ? null : curr));
          showToast(msg.reason || 'Bağlantı isteği karşı tarafça iptal edildi.');
        } else if (msg.type === 'incoming-request') {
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
            window.aysDesktop?.focusWindow();
            setIncoming(msg);
          }
        } else if (msg.type === 'connect-response') {
          setPendingOutgoing(null);
          if (!msg.accepted) {
            setErrorText(msg.reason || 'Bağlantı reddedildi.');
            return;
          }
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

          const pc = createPc(remoteId, msg.sessionId);
          pc.addTransceiver('video', { direction: 'recvonly' });
          const dc = pc.createDataChannel('aysdesk-control');
          dcRef.current = dc;
          dc.onmessage = (m) => {
            try {
              handleIncomingDataEvent(JSON.parse(m.data) as RemoteControlEvent);
            } catch {
              // ignore
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendSignal({ type: 'webrtc-offer', sessionId: msg.sessionId, targetId: remoteId, sdp: offer });
        } else if (msg.type === 'webrtc-offer') {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendSignal({ type: 'webrtc-answer', sessionId: msg.sessionId, targetId: msg.targetId, sdp: answer });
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
  }, [branding.serverUrl, hostname]);

  const handleConnect = (e?: React.FormEvent, overrideId?: string, overridePass?: string) => {
    e?.preventDefault();
    setErrorText('');
    const clean = (overrideId || targetId).replace(/\D/g, '');
    if (clean.length !== 9) {
      setErrorText('9 haneli geçerli bir adres girin.');
      return;
    }
    const usePass = overridePass !== undefined ? overridePass : connectPass;
    pendingTargetIdRef.current = clean;
    pendingPasswordRef.current = usePass || '';
    if (overrideId) setTargetId(formatAysId(clean));
    setPendingOutgoing({ targetId: clean, hasPassword: Boolean(usePass), secondsLeft: 30 });
    sendSignal({
      type: 'connect-request',
      targetId: clean,
      requesterName: hostname,
      password: usePass || undefined,
    });
  };

  const handleCancelOutgoing = () => {
    if (!pendingOutgoing) return;
    sendSignal({
      type: 'connect-cancel',
      targetId: pendingOutgoing.targetId,
      reason: 'İstek gönderen kişi bağlantıyı iptal etti.',
    });
    setPendingOutgoing(null);
    pendingTargetIdRef.current = '';
    setStatusText('Çevrimiçi · Bağlantıya hazır');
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

  useEffect(() => {
    if (!window.aysDesktop?.onHostToolbarAction) return;
    return window.aysDesktop.onHostToolbarAction((action) => {
      if (action === 'disconnect') {
        handleDisconnect();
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
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('aysdesk_unattended_pass', unattendedPass);
    // Gözetimsiz şifreyi sunucuya anında bildir (uygulamayı kapatıp açmaya gerek kalmaz)
    const passHash = unattendedPass ? await sha256Hex(unattendedPass) : undefined;
    sendSignal({
      type: 'register',
      preferredId: myId || localStorage.getItem('aysdesk_desktop_id') || undefined,
      displayName: hostname,
      platform: 'windows',
      hasUnattendedPassword: Boolean(passHash),
      unattendedPasswordHash: passHash,
    });
    if (window.aysDesktop && !branding.lockServerConfig) {
      const updated = await window.aysDesktop.saveServerSettings(editServerUrl, editPublicKey);
      setBranding(updated);
    } else if (!branding.lockServerConfig) {
      setBranding((b) => ({ ...b, serverUrl: editServerUrl, serverPublicKey: editPublicKey }));
    }
    setSettingsOpen(false);
    showToast(
      unattendedPass
        ? 'Ayarlar ve gözetimsiz erişim şifresi anında aktif edildi.'
        : 'Ayarlar kaydedildi.',
    );
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setChatLogs((prev) => [...prev, { id: `${Date.now()}`, sender: 'Siz', isMe: true, text: chatInput.trim(), timestamp }]);
    sendControl({ type: 'chat', sender: hostname, text: chatInput.trim(), timestamp });
    setChatInput('');
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      // ignore
    }
  };

  // Aktif Viewer Ekranı
  if (sessionRole === 'viewer') {
    return (
      <div ref={stageRef} className="h-screen flex flex-col bg-[#111113] text-white relative">
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#1D1D1F] border-b border-white/10 gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="h-2.5 w-2.5 rounded-full bg-[#34C759]" />
            <span className="font-medium tabular-nums">{formatAysId(activePeerId)}</span>
            {remoteScreens.length > 1 && (
              <div className="flex items-center gap-1 ml-2 bg-white/10 rounded-full p-0.5">
                {remoteScreens.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => {
                      setActiveScreenIdx(sc.index);
                      sendControl({ type: 'switch-screen', index: sc.index });
                    }}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] transition ${
                      activeScreenIdx === sc.index ? 'bg-white text-black font-medium' : 'text-white/70'
                    }`}
                  >
                    Ekran {sc.index + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => sendControl({ type: 'shortcut', name: 'alt-tab' })}
              title="Karşı bilgisayarda Alt+Tab gönder"
              className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium"
            >
              Alt+Tab
            </button>
            <button
              onClick={() => sendControl({ type: 'shortcut', name: 'win' })}
              title="Karşı bilgisayarda Windows (Başlat) tuşunu aç"
              className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-medium"
            >
              Win
            </button>
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs">
              <FileUp className="w-3.5 h-3.5" /> Sohbete Dosya Yükle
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
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition disabled:opacity-35 disabled:cursor-not-allowed ${
                privacyEnabled ? 'bg-[#FF9500] text-black font-medium' : 'bg-white/10 hover:bg-white/20'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" /> Gizlilik
            </button>
            <button
              onClick={() => setChatOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs"
            >
              <MessageSquare className="w-3.5 h-3.5" /> Sohbet
              {unreadChat > 0 && (
                <span className="h-4 min-w-4 px-1 rounded-full bg-[#0A84FF] text-[10px] font-bold">
                  {unreadChat}
                </span>
              )}
            </button>
            <button
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={handleDisconnect}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#FF3B30] px-3.5 py-1.5 text-xs font-medium"
            >
              <PhoneOff className="w-3.5 h-3.5" /> Kapat
            </button>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) sendFile(f, 'direct');
          }}
          className="flex-1 flex items-center justify-center bg-black overflow-hidden relative"
        >
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            tabIndex={0}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={(e) => {
              const now = performance.now();
              if (now - lastMouseMoveSentRef.current < 16) return;
              lastMouseMoveSentRef.current = now;
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, e.currentTarget.videoWidth, e.currentTarget.videoHeight);
              sendControl({ type: 'mouse-move', x: pt.x, y: pt.y });
            }}
            onMouseDown={(e) => {
              e.currentTarget.focus();
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, e.currentTarget.videoWidth, e.currentTarget.videoHeight);
              sendControl({
                type: 'mouse-down',
                button: e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left',
                x: pt.x,
                y: pt.y,
              });
            }}
            onMouseUp={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, e.currentTarget.videoWidth, e.currentTarget.videoHeight);
              sendControl({
                type: 'mouse-up',
                button: e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left',
                x: pt.x,
                y: pt.y,
              });
            }}
            onWheel={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, e.currentTarget.videoWidth, e.currentTarget.videoHeight);
              sendControl({ type: 'mouse-wheel', deltaX: e.deltaX, deltaY: e.deltaY, x: pt.x, y: pt.y });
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
            className="max-w-full max-h-full object-contain cursor-none focus:outline-none"
          />

          {toastText && (
            <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white/95 text-[#1D1D1F] px-4 py-2 text-xs font-medium shadow-xl">
              {toastText}
            </div>
          )}

          {chatOpen && (
            <div className="absolute right-4 top-4 bottom-4 w-80 rounded-2xl bg-white/95 text-[#1D1D1F] shadow-2xl flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-black/5 flex items-center justify-between text-xs font-semibold">
                <span>Sohbet & Dosyalar</span>
                <button onClick={() => setChatOpen(false)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
                {chatLogs.map((c) => (
                  <div key={c.id} className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}>
                    <div className="flex items-center gap-1.5 text-[10px] text-[#86868B] mb-1 px-1">
                      <span className="font-medium">{c.sender}</span>
                      <span>·</span>
                      <span>{c.timestamp}</span>
                    </div>
                    <div
                      style={c.isMe ? { backgroundColor: branding.accentColor } : undefined}
                      className={`max-w-[88%] px-3.5 py-2 shadow-sm ${
                        c.isMe
                          ? 'text-white rounded-[18px] rounded-br-[5px]'
                          : 'bg-[#E9E9EB] text-[#1D1D1F] rounded-[18px] rounded-bl-[5px]'
                      }`}
                    >
                      {c.text && <p className="text-[13px] leading-snug break-words">{c.text}</p>}
                      {c.file && (
                        <div className={`mt-1 flex items-center justify-between gap-2 rounded-xl p-2 ${c.isMe ? 'bg-black/20' : 'bg-white border border-black/5'}`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <FileText className={`w-3.5 h-3.5 shrink-0 ${c.isMe ? 'text-white' : 'text-[#0071E3]'}`} />
                            <div className="min-w-0">
                              <div className="font-medium truncate">{c.file.name}</div>
                              <div className={`text-[10px] ${c.isMe ? 'text-white/75' : 'text-[#86868B]'}`}>{formatBytes(c.file.size)}</div>
                            </div>
                          </div>
                          <button
                            onClick={() => downloadChatFile(c.file!)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold shrink-0 ${c.isMe ? 'bg-white text-[#1D1D1F]' : 'bg-[#0071E3] text-white'}`}
                          >
                            <Download className="w-3 h-3" /> İndir
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="p-2 border-t border-black/5 flex items-center gap-1.5">
                <label className="cursor-pointer rounded-xl bg-[#F5F5F7] p-2 text-[#6E6E73] hover:text-black">
                  <Paperclip className="w-3.5 h-3.5" />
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
                  placeholder="Mesaj..."
                  className="flex-1 apple-input px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: branding.accentColor }}
                  className="rounded-xl text-white px-2.5 py-1.5"
                >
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
    <div className="h-screen overflow-hidden flex flex-col bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Üst Çubuk */}
      <header className="px-5 h-14 shrink-0 bg-white/80 backdrop-blur-xl border-b border-black/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-3">
          {branding.logoDataUrl ? (
            <img src={branding.logoDataUrl} alt="logo" className="h-9 w-9 rounded-xl object-contain" />
          ) : (
            <div className="h-9 w-9 rounded-xl bg-white border border-black/10 flex items-center justify-center p-1.5 shadow-sm">
              <img src="./alaca-logo.svg" alt="Alaca Yazılım" className="h-full w-full object-contain" />
            </div>
          )}
          <div>
            <div className="text-[15px] font-semibold tracking-tight leading-none">
              {branding.appName}
            </div>
            <div className="text-[11px] text-[#86868B] mt-0.5">{branding.companyName}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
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
              className="inline-flex items-center gap-1.5 rounded-full bg-[#34C759] hover:bg-[#2db84e] text-white px-3 py-1 text-xs font-medium shadow-sm transition tabular-nums"
            >
              <Download className="w-3.5 h-3.5" />
              {updating
                ? updateProgress && updateProgress.totalMB > 0
                  ? `Güncelleniyor %${updateProgress.percent} (${updateProgress.downloadedMB}/${updateProgress.totalMB} MB)`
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
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F5F7] hover:bg-[#E8E8ED] px-3.5 py-1.5 text-xs font-medium transition"
          >
            <Settings className="w-3.5 h-3.5" />
            Ayarlar
          </button>
        </div>
      </header>

      {/* Ana İçerik */}
      <main className="flex-1 min-h-0 max-w-4xl w-full mx-auto px-5 py-4 flex flex-col gap-4 overflow-hidden">
        {disconnectAlert && (
          <div className="shrink-0 flex items-center justify-between gap-3 rounded-2xl bg-[#FF3B30]/12 border border-[#FF3B30]/30 px-4 py-2.5 text-xs font-medium text-[#D70015]">
            <div className="flex items-center gap-2">
              <PhoneOff className="w-4 h-4 shrink-0" />
              <span>{disconnectAlert}</span>
            </div>
            <button onClick={() => setDisconnectAlert('')} className="p-1 hover:bg-black/5 rounded-full">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {/* Bu Cihazın Kodu */}
          <div className="apple-card p-5 flex flex-col justify-between">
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

              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-3xl font-semibold tracking-tight tabular-nums">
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
                Bu kodu paylaştığınız kişi onayınızla (veya belirlediğiniz gözetimsiz şifreyle)
                bilgisayarınıza bağlanabilir.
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
              <div className="mt-4 pt-3 border-t border-black/5 flex items-center justify-between text-[11px] text-[#86868B]">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0071E3] shrink-0" />
                  Uçtan uca şifreli bağlantı
                </span>
                {branding.lockServerConfig && <Lock className="w-3.5 h-3.5 shrink-0" />}
              </div>
            )}
          </div>

          {/* Uzak Masaüstüne Bağlan */}
          <form onSubmit={(e) => handleConnect(e)} className="apple-card p-5 flex flex-col justify-between">
            <div className="space-y-3">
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

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                  Şifre <span className="text-[#86868B]">(Opsiyonel)</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#86868B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={connectPass}
                    onChange={(e) => setConnectPass(e.target.value)}
                    placeholder="Gözetimsiz erişim şifresi"
                    className="w-full apple-input pl-10 pr-4 py-2 text-sm"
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
              disabled={!wsConnected || Boolean(pendingOutgoing)}
              style={{ backgroundColor: branding.accentColor }}
              className="mt-4 w-full rounded-full text-white py-2.5 text-sm font-medium shadow-sm hover:opacity-95 disabled:opacity-50 transition"
            >
              {pendingOutgoing ? 'Onay Bekleniyor...' : 'Bağlan'}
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

        {/* Favoriler & Son Bağlantılar (Şifreyle Tek Tık Bağlan) */}
        <div className="apple-card p-5 flex-1 min-h-0 flex flex-col">
          <div className="shrink-0 flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#86868B] inline-flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5" /> Favoriler & Son Bağlantılar
            </span>
            <button
              onClick={() =>
                setEditDeviceModal({ isNew: true, id: '', alias: '', password: '', favorite: true })
              }
              style={{ backgroundColor: branding.accentColor }}
              className="inline-flex items-center gap-1 rounded-full text-white px-3 py-1 text-[11px] font-medium"
            >
              <Plus className="w-3 h-3" /> Favori Ekle
            </button>
          </div>
          {savedDevices.length === 0 ? (
            <p className="text-xs text-[#86868B] text-center py-4 my-auto">
              Henüz kayıtlı cihaz yok. Bağlandığınız cihazlar otomatik buraya eklenir.
            </p>
          ) : (
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 content-start">
              {[...savedDevices]
                .sort((a, b) =>
                  Boolean(a.favorite) !== Boolean(b.favorite)
                    ? a.favorite
                      ? -1
                      : 1
                    : b.lastConnectedAt.localeCompare(a.lastConnectedAt),
                )
                .map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl bg-[#F5F5F7] hover:bg-[#ECECF0] p-3.5 flex items-center justify-between gap-2 transition"
                  >
                    <button
                      onClick={() => {
                        setTargetId(formatAysId(d.id));
                        if (d.password) setConnectPass(d.password);
                      }}
                      onDoubleClick={() => handleConnect(undefined, d.id, d.password)}
                      title="Bağlanmak için çift tıklayın"
                      className="text-left min-w-0 flex-1 select-none"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold truncate">{d.alias}</span>
                        {d.password && <Lock className="w-3 h-3 text-[#34C759] shrink-0" />}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#6E6E73]">
                        {formatAysId(d.id)} · <span className="font-sans text-[10px]">Çift tıkla</span>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={() => {
                          const next = savedDevices.map((x) =>
                            x.id === d.id ? { ...x, favorite: !x.favorite } : x,
                          );
                          setSavedDevices(next);
                          localStorage.setItem('aysdesk_saved_devices', JSON.stringify(next));
                        }}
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
                          })
                        }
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

        {editDeviceModal && (
          <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const clean = editDeviceModal.id.replace(/\D/g, '');
                if (clean.length !== 9) return;
                const entry: SavedDevice = {
                  id: clean,
                  alias: editDeviceModal.alias.trim() || `Cihaz ${clean.slice(-4)}`,
                  password: editDeviceModal.password,
                  favorite: editDeviceModal.favorite,
                  lastConnectedAt: new Date().toISOString(),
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
                  {editDeviceModal.isNew ? 'Yeni Favori Cihaz Ekle' : 'Cihazı Düzenle'}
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
                <span>Favori olarak sabitle</span>
                <input
                  type="checkbox"
                  checked={editDeviceModal.favorite}
                  onChange={(e) =>
                    setEditDeviceModal({ ...editDeviceModal, favorite: e.target.checked })
                  }
                  className="accent-[#0071E3]"
                />
              </label>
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

      {toastText && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 rounded-full bg-[#1D1D1F] text-white px-4 py-2 text-xs font-medium shadow-xl">
          {toastText}
        </div>
      )}

      {/* Sabit Zarif AysDesk / Alaca Yazılım İmzası */}
      <footer className="px-5 py-2.5 shrink-0 border-t border-black/[0.06] bg-white/60 flex items-center justify-between text-[11px] text-[#86868B]">
        <span>{hostname}</span>
        <span className="inline-flex items-center gap-1.5 font-medium text-[#6E6E73]">
          <img src="./alaca-logo.svg" alt="Alaca" className="h-3.5 w-3.5 object-contain" />
          {branding.poweredByText}
        </span>
      </footer>

      {/* Ayarlar Modalı */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveSettings} className="w-full max-w-md rounded-[24px] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Bağlantı & Güvenlik Ayarları</h3>
              <button type="button" onClick={() => setSettingsOpen(false)}>
                <X className="w-4 h-4 text-[#86868B]" />
              </button>
            </div>

            {branding.isCustomClient && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-[#6E6E73]">Sunucu Adresi (IP / URL)</label>
                    {branding.lockServerConfig && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#FF9500]">
                        <Lock className="w-3 h-3" /> Yönetici tarafından kilitli
                      </span>
                    )}
                  </div>
                  <input
                    disabled={branding.lockServerConfig}
                    value={editServerUrl}
                    onChange={(e) => setEditServerUrl(e.target.value)}
                    placeholder="ws://192.168.1.10:8787"
                    className="w-full apple-input px-3.5 py-2.5 text-xs font-mono disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                    Sunucu Public Key
                  </label>
                  <input
                    disabled={branding.lockServerConfig}
                    value={editPublicKey}
                    onChange={(e) => setEditPublicKey(e.target.value)}
                    placeholder="AYSDESK-PUB-..."
                    className="w-full apple-input px-3.5 py-2.5 text-xs font-mono disabled:opacity-60"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-[#6E6E73] mb-1">
                Gözetimsiz Erişim Şifresi (Bu Cihaz İçin)
              </label>
              <input
                type="password"
                value={unattendedPass}
                onChange={(e) => setUnattendedPass(e.target.value)}
                placeholder="Boş bırakılırsa her bağlantıda onay istenir"
                className="w-full apple-input px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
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
          </form>
        </div>
      )}

      {/* Giden Bağlantı İsteği — Onay Bekleniyor Modalı */}
      {pendingOutgoing && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-[26px] bg-white p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-full bg-[#0071E3]/12 flex items-center justify-center">
              <div className="h-6 w-6 rounded-full border-2 border-[#0071E3] border-t-transparent animate-spin" />
            </div>
            <div>
              <h3 className="text-base font-semibold tabular-nums">
                {pendingOutgoing.hasPassword
                  ? `Bağlanılıyor... (${pendingOutgoing.secondsLeft} sn)`
                  : `Onay Bekleniyor... (${pendingOutgoing.secondsLeft} sn)`}
              </h3>
              <p className="text-xs text-[#6E6E73] mt-1.5 leading-relaxed">
                <span className="font-mono font-semibold text-[#1D1D1F] tabular-nums">
                  {formatAysId(pendingOutgoing.targetId)}
                </span>{' '}
                {pendingOutgoing.hasPassword
                  ? 'adresli cihaza gözetimsiz şifre ile bağlanılıyor...'
                  : 'adresli cihazın bağlantı isteğinizi onaylaması bekleniyor.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelOutgoing}
              className="w-full rounded-full bg-[#FF3B30]/12 hover:bg-[#FF3B30]/20 text-[#D70015] py-2.5 text-xs font-semibold transition"
            >
              İsteği İptal Et
            </button>
          </div>
        </div>
      )}

      {/* Gelen Bağlantı İsteği Popup */}
      {incoming && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-[26px] bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-semibold">Bağlantı İsteği</h3>
            <p className="text-xs text-[#6E6E73] mt-1">
              {incoming.requesterName} ({formatAysId(incoming.fromId)}) · {incoming.requesterIp}
            </p>
            <div className="mt-4 space-y-2 rounded-2xl bg-[#F5F5F7] p-4 text-xs">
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
            <div className="mt-5 grid grid-cols-2 gap-3">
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
                }}
                className="rounded-full bg-[#F5F5F7] py-2.5 text-xs font-medium"
              >
                Reddet
              </button>
              <button
                onClick={() => acceptSessionAsHost(incoming)}
                className="rounded-full bg-[#34C759] text-white py-2.5 text-xs font-medium"
              >
                Kabul Et
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
