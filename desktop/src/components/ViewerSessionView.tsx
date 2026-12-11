import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  EyeOff,
  FileText,
  FileUp,
  KeyRound,
  Maximize2,
  MessageSquare,
  Minimize2,
  Paperclip,
  PhoneOff,
  Send,
  X,
} from 'lucide-react';
import type {
  BrandingConfig,
  RemoteControlEvent,
  ScreenInfo,
  SessionPermissions,
  SignalMessage,
} from '@aysdesk/shared';
import {
  BinaryFrameAssembler,
  DEFAULT_BRANDING,
  formatAysId,
  normalizeVideoPointer,
} from '@aysdesk/shared';

export interface ChatItem {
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

export interface PopoutDetachSnapshot {
  sessionId: string;
  status: 'pending' | 'active';
  targetName: string;
  targetAvatar?: string;
  passwordUsed: string;
  perms: SessionPermissions;
  canUsePrivacy: boolean;
  chatLogs: ChatItem[];
  preChatLogs: ChatItem[];
}

export interface ViewerTabHandle {
  getSessionId: () => string;
  getTargetId: () => string;
  getStatus: () => 'pending' | 'active';
  handleSignal: (msg: SignalMessage) => void;
  sendControl: (evt: RemoteControlEvent) => void;
  disconnect: () => void;
  detachForPopout: () => PopoutDetachSnapshot;
  canSendClipboard: () => boolean;
}

interface Props {
  tabId: string;
  targetId: string;
  initialLabel?: string;
  initialPassword?: string;
  handoffSessionId?: string;
  handoffToken?: string;
  initialTargetAvatar?: string;
  initialPerms?: SessionPermissions;
  initialCanUsePrivacy?: boolean;
  initialChatLogs?: ChatItem[];
  initialPreChatLogs?: ChatItem[];
  isActive: boolean;
  branding: BrandingConfig;
  effectiveDisplayName: string;
  avatarDataUrl: string;
  proToken?: string;
  wsConnected: boolean;
  iceServers: RTCIceServer[];
  hostname: string;
  sendSignal: (msg: SignalMessage) => void;
  onRememberDevice: (id: string, usedPass?: string) => void;
  onTabMetaChange: (
    tabId: string,
    patch: {
      sessionId?: string;
      status?: 'pending' | 'active';
      label?: string;
      unreadChat?: number;
    },
  ) => void;
  onClosed: (tabId: string, reason?: string) => void;
  showToast: (msg: string) => void;
  registerHandle: (tabId: string, api: ViewerTabHandle | null) => void;
}

const CHUNK_SIZE = 32 * 1024;
const BLOCKED_CURSOR_CSS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'%3E%3Cpath d='M3 2L17 12.5L10.5 14L7.5 20.5L3 2Z' fill='%238E8E93' fill-opacity='0.48' stroke='%23FFFFFF' stroke-opacity='0.7' stroke-width='1.4' stroke-linejoin='round'/%3E%3Ccircle cx='21' cy='21' r='7.5' fill='%23FFFFFF' stroke='%23FF3B30' stroke-width='2.4'/%3E%3Cline x1='16' y1='16' x2='26' y2='26' stroke='%23FF3B30' stroke-width='2.4' stroke-linecap='round'/%3E%3C/svg%3E") 3 2, not-allowed`;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ViewerSessionView: React.FC<Props> = ({
  tabId,
  targetId,
  initialLabel,
  initialPassword,
  handoffSessionId,
  handoffToken,
  initialTargetAvatar,
  initialPerms,
  initialCanUsePrivacy,
  initialChatLogs,
  initialPreChatLogs,
  isActive,
  branding,
  effectiveDisplayName,
  avatarDataUrl,
  proToken,
  wsConnected,
  iceServers,
  hostname,
  sendSignal,
  onRememberDevice,
  onTabMetaChange,
  onClosed,
  showToast,
  registerHandle,
}) => {
  const [status, setStatus] = useState<'pending' | 'active'>('pending');
  const [sessionId, setSessionId] = useState(handoffSessionId || '');
  const [targetName, setTargetName] = useState(initialLabel || formatAysId(targetId));
  const [targetAvatar, setTargetAvatar] = useState<string | undefined>(initialTargetAvatar);
  const [autoConnecting, setAutoConnecting] = useState(
    Boolean(initialPassword || (handoffSessionId && handoffToken)),
  );
  const [modalPassword, setModalPassword] = useState('');
  const [modalPasswordErr, setModalPasswordErr] = useState('');
  const [preChatLogs, setPreChatLogs] = useState<ChatItem[]>(initialPreChatLogs || []);
  const [preChatInput, setPreChatInput] = useState('');

  const [perms, setPerms] = useState<SessionPermissions>(
    initialPerms || branding.defaultPermissions || DEFAULT_BRANDING.defaultPermissions,
  );
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteFrameUrl, setRemoteFrameUrl] = useState('');
  const [remoteFrameDims, setRemoteFrameDims] = useState<{ w: number; h: number }>({ w: 1920, h: 1080 });
  const [cursorOwner, setCursorOwner] = useState<'remote' | 'host'>('remote');
  const [cursorBlocked, setCursorBlocked] = useState(false);
  const [remoteScreens, setRemoteScreens] = useState<ScreenInfo[]>([]);
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [privacyEnabled, setPrivacyEnabled] = useState(false);
  const [canUsePrivacy, setCanUsePrivacy] = useState(Boolean(initialCanUsePrivacy));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatLogs, setChatLogs] = useState<ChatItem[]>(initialChatLogs || []);

  const statusRef = useRef<'pending' | 'active'>('pending');
  const sessionIdRef = useRef(handoffSessionId || '');
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const framesDcRef = useRef<RTCDataChannel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const lastFrameObjUrlRef = useRef('');
  const frameAssemblerRef = useRef<BinaryFrameAssembler>(new BinaryFrameAssembler());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const permsRef = useRef<SessionPermissions>(perms);
  const chatOpenRef = useRef(false);
  const lastMouseMoveSentRef = useRef(0);
  const requestSentRef = useRef(false);
  const closedRef = useRef(false);
  const passwordUsedRef = useRef(initialPassword || '');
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

  useEffect(() => {
    permsRef.current = perms;
  }, [perms]);

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) {
      setUnreadChat(0);
      onTabMetaChange(tabId, { unreadChat: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatOpen]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid && remoteStream) {
      vid.srcObject = remoteStream;
      vid.play().catch(() => {});
    }
  }, [remoteStream, status, isActive]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const sendControl = (evt: RemoteControlEvent) => {
    if (dcRef.current?.readyState === 'open') {
      try {
        dcRef.current.send(JSON.stringify(evt));
      } catch {
        // ignore transient send error
      }
    } else if (sessionIdRef.current) {
      sendSignal({
        type: 'relay-control',
        sessionId: sessionIdRef.current,
        targetId,
        event: evt,
      });
    }
  };

  const cleanupResources = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    clipboardFileBatchesRef.current.clear();
    fileBuffersRef.current.clear();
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
    frameAssemblerRef.current.reset();
    if (lastFrameObjUrlRef.current) {
      URL.revokeObjectURL(lastFrameObjUrlRef.current);
      lastFrameObjUrlRef.current = '';
    }
    pendingIceRef.current = [];
  };

  const closeTabLocally = (reason?: string) => {
    if (closedRef.current) return;
    closedRef.current = true;
    cleanupResources();
    onClosed(tabId, reason);
  };

  const disconnect = () => {
    if (closedRef.current) return;
    if (statusRef.current === 'pending') {
      sendSignal({
        type: 'connect-cancel',
        targetId,
        sessionId: sessionIdRef.current || undefined,
        reason: 'İstek gönderen kişi bağlantıyı iptal etti.',
      });
    } else if (sessionIdRef.current) {
      sendSignal({
        type: 'session-end',
        sessionId: sessionIdRef.current,
        targetId,
        reason: 'Karşı taraf bağlantıyı kapattı.',
      });
    }
    closeTabLocally();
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
      if (!chatOpenRef.current) {
        setUnreadChat((n) => {
          const next = n + 1;
          onTabMetaChange(tabId, { unreadChat: next });
          return next;
        });
      }
      return;
    }
    if (evt.type === 'screens-list') {
      setRemoteScreens(evt.screens);
      setActiveScreenIdx(evt.activeIndex);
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
      if (entry) entry.chunks[evt.index] = evt.dataBase64;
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
        if (!chatOpenRef.current) {
          setUnreadChat((n) => {
            const next = n + 1;
            onTabMetaChange(tabId, { unreadChat: next });
            return next;
          });
        }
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
      if (f) f.chunks[evt.index] = evt.dataBase64;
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
    if (evt.type === 'cursor-owner') {
      setCursorOwner(evt.owner);
      return;
    }
    if (evt.type === 'cursor-blocked') {
      setCursorBlocked(evt.blocked);
    }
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

  const createPc = (remoteId: string, sid: string) => {
    const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 10 });
    pcRef.current = pc;

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendSignal({ type: 'webrtc-ice', sessionId: sid, targetId: remoteId, candidate: e.candidate });
      }
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      setRemoteStream(stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
        if (wsConnected && sessionIdRef.current) {
          // Relay devrede kalır
        } else {
          closeTabLocally('Ağ bağlantısı kesildi.');
        }
      }
    };
    return pc;
  };

  const handleSignal = async (msg: SignalMessage) => {
    if (msg.type === 'session-pending') {
      sessionIdRef.current = msg.sessionId;
      setSessionId(msg.sessionId);
      setTargetName(initialLabel || msg.targetName || formatAysId(msg.targetId));
      setTargetAvatar(msg.targetAvatar);
      setAutoConnecting(Boolean(msg.passwordValid));
      onTabMetaChange(tabId, {
        sessionId: msg.sessionId,
        label: initialLabel || msg.targetName || formatAysId(msg.targetId),
      });
      return;
    }
    if (msg.type === 'password-result') {
      if (!msg.valid) {
        setModalPasswordErr(msg.message || 'Şifre hatalı.');
      }
      return;
    }
    if (msg.type === 'pre-chat') {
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
      return;
    }
    if (msg.type === 'connect-response') {
      if (!msg.accepted) {
        closeTabLocally(msg.reason || 'Bağlantı reddedildi.');
        return;
      }
      sessionIdRef.current = msg.sessionId;
      setSessionId(msg.sessionId);
      statusRef.current = 'active';
      setStatus('active');
      setCanUsePrivacy(Boolean(msg.authenticatedByPassword));
      if (msg.permissions) setPerms(msg.permissions);
      onRememberDevice(targetId, passwordUsedRef.current);
      setPreChatLogs((prevPre) => {
        if (prevPre.length > 0) setChatLogs((c) => [...c, ...prevPre]);
        return [];
      });
      onTabMetaChange(tabId, { sessionId: msg.sessionId, status: 'active' });

      const pc = createPc(targetId, msg.sessionId);
      pc.addTransceiver('video', { direction: 'recvonly' });
      const dc = pc.createDataChannel('aysdesk-control');
      dc.binaryType = 'arraybuffer';
      dcRef.current = dc;
      const handleFramePacket = async (data: ArrayBuffer | Blob) => {
        const buf = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
        const assembled = frameAssemblerRef.current.push(buf);
        if (assembled) {
          const nextUrl = URL.createObjectURL(assembled);
          if (lastFrameObjUrlRef.current) URL.revokeObjectURL(lastFrameObjUrlRef.current);
          lastFrameObjUrlRef.current = nextUrl;
          setRemoteFrameUrl(nextUrl);
          sendControl({ type: 'frame-ack', seq: 0 });
        }
      };
      dc.onmessage = async (m) => {
        if (m.data instanceof ArrayBuffer || m.data instanceof Blob) {
          await handleFramePacket(m.data);
          return;
        }
        if (typeof m.data !== 'string') return;
        try {
          await handleIncomingDataEvent(JSON.parse(m.data) as RemoteControlEvent);
        } catch {
          // ignore
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendSignal({ type: 'webrtc-offer', sessionId: msg.sessionId, targetId, sdp: offer });
      return;
    }
    if (msg.type === 'webrtc-offer') {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
      await flushPendingIce(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal({ type: 'webrtc-answer', sessionId: msg.sessionId, targetId: msg.targetId, sdp: answer });
      return;
    }
    if (msg.type === 'webrtc-answer') {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
      await flushPendingIce(pc);
      return;
    }
    if (msg.type === 'webrtc-ice') {
      const pc = pcRef.current;
      if (pc && msg.candidate) {
        const cand = msg.candidate as RTCIceCandidateInit;
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        } else {
          pendingIceRef.current.push(cand);
        }
      }
      return;
    }
    if (msg.type === 'relay-control') {
      await handleIncomingDataEvent(msg.event);
      return;
    }
    if (msg.type === 'relay-frame' && msg.dataBase64) {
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
      } catch {
        // ignore malformed frame
      }
      return;
    }
    if (msg.type === 'session-end') {
      closeTabLocally(msg.reason || 'Karşı taraf bağlantıyı kapattı.');
    }
  };

  const handleSignalRef = useRef(handleSignal);
  handleSignalRef.current = handleSignal;
  const sendControlRef = useRef(sendControl);
  sendControlRef.current = sendControl;
  const disconnectRef = useRef(disconnect);
  disconnectRef.current = disconnect;

  useEffect(() => {
    registerHandle(tabId, {
      getSessionId: () => sessionIdRef.current,
      getTargetId: () => targetId,
      getStatus: () => statusRef.current,
      handleSignal: (m) => {
        void handleSignalRef.current(m);
      },
      sendControl: (e) => sendControlRef.current(e),
      disconnect: () => disconnectRef.current(),
      detachForPopout: () => {
        closedRef.current = true;
        cleanupResources();
        return {
          sessionId: sessionIdRef.current,
          status: statusRef.current,
          targetName,
          targetAvatar,
          passwordUsed: passwordUsedRef.current,
          perms: permsRef.current,
          canUsePrivacy,
          chatLogs,
          preChatLogs,
        };
      },
      canSendClipboard: () =>
        statusRef.current === 'active' &&
        permsRef.current.clipboard &&
        (dcRef.current?.readyState === 'open' || Boolean(sessionIdRef.current)),
    });
    return () => {
      registerHandle(tabId, null);
      cleanupResources();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId]);

  // Mount olduğunda ilk bağlantı isteğini veya pencere devralma isteğini gönder
  useEffect(() => {
    if (!wsConnected || requestSentRef.current) return;
    requestSentRef.current = true;
    if (handoffSessionId && handoffToken) {
      sendSignal({
        type: 'session-handoff-claim',
        sessionId: handoffSessionId,
        handoffToken,
      });
      return;
    }
    sendSignal({
      type: 'connect-request',
      targetId,
      requesterName: effectiveDisplayName,
      requesterAvatar: avatarDataUrl || undefined,
      password: initialPassword || undefined,
      proToken,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsConnected]);

  // 2 dakikalık (120 sn) sessiz zaman aşımı (sadece pending iken)
  useEffect(() => {
    if (status !== 'pending') return;
    const timer = window.setTimeout(() => {
      sendSignal({
        type: 'connect-cancel',
        targetId,
        sessionId: sessionIdRef.current || undefined,
        reason: 'Bağlantı isteği zaman aşımına uğradı.',
      });
      closeTabLocally('Karşı taraftan 2 dakika içinde yanıt alınamadı.');
    }, 120_000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, sessionId]);

  const handleSubmitModalPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionIdRef.current || !modalPassword) return;
    setModalPasswordErr('');
    passwordUsedRef.current = modalPassword;
    sendSignal({
      type: 'submit-password',
      sessionId: sessionIdRef.current,
      targetId,
      password: modalPassword,
    });
  };

  const sendPreChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = preChatInput.trim();
    if (!text || !sessionIdRef.current) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setPreChatLogs((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, sender: 'Siz', isMe: true, text, timestamp },
    ]);
    sendSignal({
      type: 'pre-chat',
      sessionId: sessionIdRef.current,
      targetId,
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
      const b64 = parts.join('');
      setChatLogs((prev) => [
        ...prev,
        {
          id: transferId,
          sender: 'Siz',
          isMe: true,
          timestamp,
          file: { name: file.name, size: file.size, mime, base64: b64 },
        },
      ]);
      showToast(`Dosya sohbete yüklendi: ${file.name}`);
    } else {
      showToast(`Dosya doğrudan gönderildi: ${file.name}`);
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const timestamp = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    setChatLogs((prev) => [
      ...prev,
      { id: `${Date.now()}`, sender: 'Siz', isMe: true, text: chatInput.trim(), timestamp },
    ]);
    sendControl({ type: 'chat', sender: hostname, text: chatInput.trim(), timestamp });
    setChatInput('');
  };

  const toggleFullscreen = async () => {
    try {
      if (window.aysDesktop?.setFullscreen) {
        const next = await window.aysDesktop.setFullscreen(!isFullscreen);
        setIsFullscreen(next);
        return;
      }
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      // ignore
    }
  };

  // Bekleme / Bağlanıyor Görünümü (sekme içinde)
  if (status === 'pending') {
    return (
      <div
        style={{ display: isActive ? 'flex' : 'none' }}
        className="flex-1 min-h-0 items-center justify-center p-4 bg-[#F5F5F7] dark:bg-[#0D0E14]"
      >
        <div className="w-full max-w-md rounded-[26px] bg-white dark:bg-[#1C1C24] border border-black/10 dark:border-white/10 p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            {targetAvatar ? (
              <img src={targetAvatar} alt="" className="h-11 w-11 rounded-full object-cover border border-black/10" />
            ) : (
              <div className="h-11 w-11 rounded-full bg-[#0071E3]/12 flex items-center justify-center">
                <div className="h-5 w-5 rounded-full border-2 border-[#0071E3] border-t-transparent animate-spin" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold truncate">
                {autoConnecting ? 'Bağlantı Kuruluyor...' : 'Onay Bekleniyor...'}
              </h3>
              <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6] truncate">
                {targetName} ({formatAysId(targetId)})
              </p>
            </div>
          </div>

          {autoConnecting ? (
            <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.06] px-4 py-3 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
              Kayıtlı erişim şifresi ile güvenli uzak masaüstü oturumu başlatılıyor...
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmitModalPassword} className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.06] p-3.5 space-y-2">
                <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#A1A1A6]">
                  Şifre ile hemen bağlan (varsa gözetimsiz şifreyi girin):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={modalPassword}
                    onChange={(e) => setModalPassword(e.target.value)}
                    placeholder="Gözetimsiz şifre..."
                    className="flex-1 apple-input bg-white dark:bg-[#121218] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!sessionId || !modalPassword}
                    style={{ backgroundColor: branding.accentColor }}
                    className="rounded-full text-white px-3.5 py-1.5 text-xs font-medium shrink-0 disabled:opacity-50"
                  >
                    Şifreyle Gir
                  </button>
                </div>
                {modalPasswordErr && <p className="text-[11px] text-[#D70015]">{modalPasswordErr}</p>}
              </form>

              <div className="rounded-2xl bg-[#F5F5F7] dark:bg-white/[0.06] p-3 space-y-2">
                <div className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#A1A1A6] flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#0071E3]" /> Sohbet
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1.5 text-xs">
                  {preChatLogs.length === 0 ? (
                    <p className="text-[11px] text-[#86868B] text-center py-2">
                      Onay beklerken mesaj yazabilirsiniz.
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
                <form onSubmit={sendPreChat} className="flex items-center gap-1.5">
                  <input
                    value={preChatInput}
                    onChange={(e) => setPreChatInput(e.target.value)}
                    placeholder="Mesaj yaz..."
                    className="flex-1 apple-input bg-white dark:bg-[#121218] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!sessionId}
                    style={{ backgroundColor: branding.accentColor }}
                    className="rounded-full text-white p-1.5 disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={disconnect}
            className="w-full rounded-full bg-[#FF3B30] hover:bg-[#e5332a] text-white py-2.5 text-xs font-medium"
          >
            İptal Et
          </button>
        </div>
      </div>
    );
  }

  // Aktif Uzak Masaüstü Görünümü (sekme içinde)
  return (
    <div
      ref={stageRef}
      style={{ display: isActive ? 'flex' : 'none' }}
      className="flex-1 min-h-0 flex-col bg-[#111113] text-white relative overflow-hidden"
    >
      <div className="shrink-0 relative z-30 cursor-default flex items-center justify-between px-4 py-1.5 bg-[#1D1D1F] border-b border-white/10 gap-2 flex-wrap">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="h-2 w-2 rounded-full bg-[#34C759]" />
          <span className="font-semibold truncate max-w-[200px]">{targetName}</span>
          <span className="text-white/50 font-mono tabular-nums">({formatAysId(targetId)})</span>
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

        <div className="flex items-center gap-1.5">
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-xs">
            <FileUp className="w-3.5 h-3.5" /> Dosya
            <input
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  void sendFile(f, 'chat');
                  setChatOpen(true);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => sendControl({ type: 'shortcut', name: 'ctrl-alt-del' })}
            title="Windows kilit / oturum ekranı (Ctrl+Alt+Del)"
            className="inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 text-xs"
          >
            <KeyRound className="w-3.5 h-3.5" /> Ctrl+Alt+Del
          </button>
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
                ? 'Gizlilik Modu'
                : 'Gizlilik modu yalnızca şifreli bağlantılarda aktiftir'
            }
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition disabled:opacity-35 disabled:cursor-not-allowed ${
              privacyEnabled ? 'bg-[#FF9500] text-black font-medium' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" /> Gizlilik
          </button>
          <button
            onClick={() => setChatOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-xs"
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
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-2.5 py-1 text-xs"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={disconnect}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF3B30] hover:bg-[#e5332a] px-3 py-1 text-xs font-medium"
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
          if (f) void sendFile(f, 'direct');
        }}
        className="flex-1 min-h-0 w-full flex items-center justify-center bg-black overflow-hidden relative"
      >
        {remoteFrameUrl ? (
          <img
            src={remoteFrameUrl}
            alt="Uzak Ekran"
            draggable={false}
            tabIndex={0}
            onLoad={(e) => {
              const iw = e.currentTarget.naturalWidth;
              const ih = e.currentTarget.naturalHeight;
              if (iw && ih && (iw !== remoteFrameDims.w || ih !== remoteFrameDims.h)) {
                setRemoteFrameDims({ w: iw, h: ih });
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={(e) => {
              if (cursorOwner === 'host') return;
              const now = performance.now();
              if (now - lastMouseMoveSentRef.current < 8) return;
              lastMouseMoveSentRef.current = now;
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, remoteFrameDims.w, remoteFrameDims.h);
              sendControl({ type: 'mouse-move', x: pt.x, y: pt.y });
            }}
            onMouseDown={(e) => {
              e.currentTarget.focus();
              if (cursorOwner === 'host') setCursorOwner('remote');
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, remoteFrameDims.w, remoteFrameDims.h);
              sendControl({
                type: 'mouse-down',
                button: e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left',
                x: pt.x,
                y: pt.y,
              });
            }}
            onMouseUp={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, remoteFrameDims.w, remoteFrameDims.h);
              sendControl({
                type: 'mouse-up',
                button: e.button === 2 ? 'right' : e.button === 1 ? 'middle' : 'left',
                x: pt.x,
                y: pt.y,
              });
            }}
            onWheel={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const pt = normalizeVideoPointer(e.clientX, e.clientY, r, remoteFrameDims.w, remoteFrameDims.h);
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
            style={{ cursor: cursorOwner === 'host' || cursorBlocked ? BLOCKED_CURSOR_CSS : 'default' }}
            className="w-full h-full object-contain select-none focus:outline-none"
          />
        ) : (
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
            className="w-full h-full object-contain cursor-default focus:outline-none"
          />
        )}

        {!remoteFrameUrl && !remoteStream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-white/75 gap-2.5">
            <div className="h-8 w-8 rounded-full border-2 border-white/20 border-t-[#0A84FF] animate-spin" />
            <span className="text-xs font-medium">Görüntü aktarımı hazırlanıyor...</span>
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
                            <div className={`text-[10px] ${c.isMe ? 'text-white/75' : 'text-[#86868B]'}`}>
                              {formatBytes(c.file.size)}
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => void downloadChatFile(c.file!)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold shrink-0 ${
                            c.isMe ? 'bg-white text-[#1D1D1F]' : 'bg-[#0071E3] text-white'
                          }`}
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
              <label className="cursor-pointer rounded-full p-2 hover:bg-black/5 text-[#6E6E73]" title="Sohbete dosya yükle">
                <Paperclip className="w-4 h-4" />
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void sendFile(f, 'chat');
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Mesaj yaz..."
                className="flex-1 apple-input px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                style={{ backgroundColor: branding.accentColor }}
                className="rounded-full text-white p-2"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
