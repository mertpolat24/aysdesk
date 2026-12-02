import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  EyeOff,
  FileText,
  FileUp,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  Paperclip,
  PhoneOff,
  Send,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import type {
  RemoteControlEvent,
  ScreenInfo,
  SessionPermissions,
  SignalMessage,
} from '@aysdesk/shared';
import { formatAysId } from '@aysdesk/shared';

interface Props {
  initialTargetId?: string;
  serverUrl: string;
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
    dataUrl: string;
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const WebViewerTab: React.FC<Props> = ({ initialTargetId = '', serverUrl }) => {
  const [wsConnected, setWsConnected] = useState(false);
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
  const [incoming, setIncoming] = useState<IncomingReq | null>(null);
  const [perms, setPerms] = useState<SessionPermissions>({
    controlInput: true,
    clipboard: true,
    fileTransfer: true,
    audio: true,
    privacyScreen: false,
  });

  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatLogs, setChatLogs] = useState<ChatItem[]>([]);
  const [remoteScreens, setRemoteScreens] = useState<ScreenInfo[]>([]);
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [privacyEnabled, setPrivacyEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toastText, setToastText] = useState('');
  const [disconnectAlert, setDisconnectAlert] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<string>('');
  const peerIdRef = useRef<string>('');
  const pendingTargetIdRef = useRef<string>('');
  const myIdRef = useRef<string>('');
  const chatOpenRef = useRef<boolean>(false);
  const localDisconnectRef = useRef<boolean>(false);
  const wasInSessionRef = useRef<boolean>(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const fileBuffersRef = useRef<
    Map<string, { name: string; size: number; mime: string; delivery: 'chat' | 'direct'; chunks: string[] }>
  >(new Map());

  useEffect(() => {
    chatOpenRef.current = chatOpen;
    if (chatOpen) setUnreadChat(0);
  }, [chatOpen]);

  useEffect(() => {
    myIdRef.current = myId;
  }, [myId]);

  useEffect(() => {
    if (initialTargetId) {
      setTargetId(formatAysId(initialTargetId));
    }
  }, [initialTargetId]);

  // Remote MediaStream'i <video> mount olduğunda güvenle bağla ve oynat
  useEffect(() => {
    const vid = videoRef.current;
    if (vid && remoteStream) {
      vid.srcObject = remoteStream;
      vid.play().catch(() => {});
    }
  }, [remoteStream, inSession, sessionRole]);

  // Fullscreen değişimini dinle (ESC ile çıkış dahil)
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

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
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    pendingIceRef.current = [];
    fileBuffersRef.current.clear();
    setRemoteStream(null);
    setRemoteScreens([]);
    setActiveScreenIdx(0);
    setPrivacyEnabled(false);
    setInSession(false);
    setSessionRole(null);
    setActivePeerId('');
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

  const createPeerConnection = (remoteId: string, sessionId: string) => {
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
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
        setStatusText('Bağlandı · Şifreli WebRTC Akışı');
      } else if (
        pc.connectionState === 'disconnected' ||
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed'
      ) {
        cleanupPeer();
        setStatusText('Bağlantı sonlandırıldı.');
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
        cleanupPeer();
        setStatusText('Bağlantı kesildi.');
      }
    };

    return pc;
  };

  const wireDataChannel = (dc: RTCDataChannel) => {
    dcRef.current = dc;
    dc.onclose = () => {
      cleanupPeer('Karşı taraf bağlantıyı kapattı.');
      setStatusText('Oturum kapandı.');
    };
    dc.onmessage = (ev) => {
      try {
        const evt = JSON.parse(ev.data) as RemoteControlEvent;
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

  useEffect(() => {
    const wsUrl = serverUrl.endsWith('/ws') ? serverUrl : `${serverUrl.replace(/\/$/, '')}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setStatusText('Çevrimiçi · Bağlantıya hazır');
      const savedId = localStorage.getItem('aysdesk_web_id') || undefined;
      sendSignal({
        type: 'register',
        preferredId: savedId,
        displayName: 'Web Tarayıcı',
        platform: 'web',
      });
    };

    ws.onclose = () => {
      setWsConnected(false);
      setStatusText('Sunucu bağlantısı kesildi');
      cleanupPeer();
    };

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data) as SignalMessage;

      if (msg.type === 'registered') {
        setMyId(msg.id);
        localStorage.setItem('aysdesk_web_id', msg.id);
        if (msg.iceServers?.length) {
          iceServersRef.current = msg.iceServers;
        }
      } else if (msg.type === 'error') {
        setErrorText(msg.message);
        setStatusText('Hazır');
      } else if (msg.type === 'incoming-request') {
        setIncoming({
          sessionId: msg.sessionId,
          fromId: msg.fromId,
          requesterName: msg.requesterName,
          requesterIp: msg.requesterIp,
          passwordValid: msg.passwordValid,
        });
      } else if (msg.type === 'connect-response') {
        if (!msg.accepted) {
          setErrorText(msg.reason || 'Bağlantı isteği reddedildi.');
          setStatusText('Hazır');
          return;
        }
        // Stale closure olmadan gerçek hedef ID'yi al
        const remoteId = msg.targetId || pendingTargetIdRef.current;
        sessionIdRef.current = msg.sessionId;
        peerIdRef.current = remoteId;
        wasInSessionRef.current = true;
        localDisconnectRef.current = false;
        setDisconnectAlert('');
        setActivePeerId(remoteId);
        setSessionRole('viewer');
        setInSession(true);
        setStatusText('Görüntü akışı başlatılıyor...');

        const pc = createPeerConnection(remoteId, msg.sessionId);
        pc.addTransceiver('video', { direction: 'recvonly' });
        pc.addTransceiver('audio', { direction: 'recvonly' });
        const dc = pc.createDataChannel('aysdesk-control', { ordered: true });
        wireDataChannel(dc);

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
      } else if (msg.type === 'session-end') {
        cleanupPeer(msg.reason || 'Karşı taraf bağlantıyı kapattı.');
        setStatusText(msg.reason || 'Karşı taraf bağlantıyı kapattı.');
      }
    };

    return () => {
      cleanupPeer();
      ws.close();
    };
  }, [serverUrl]);

  const handleConnect = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    const clean = targetId.replace(/\D/g, '');
    if (clean.length !== 9) {
      setErrorText('Lütfen 9 haneli geçerli bir AysDesk ID girin.');
      return;
    }
    const browserLabel = /Edg\//.test(navigator.userAgent)
      ? 'Edge Web'
      : /Firefox\//.test(navigator.userAgent)
        ? 'Firefox Web'
        : /Chrome\//.test(navigator.userAgent)
          ? 'Chrome Web'
          : 'AysDesk Web';
    pendingTargetIdRef.current = clean;
    setStatusText(`${formatAysId(clean)} cihazından onay bekleniyor...`);
    sendSignal({
      type: 'connect-request',
      targetId: clean,
      requesterName: browserLabel,
      password: password || undefined,
    });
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
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await stageRef.current?.requestFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const getNormalizedCoords = (e: React.MouseEvent<HTMLVideoElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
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

  const copyId = () => {
    if (!myId) return;
    navigator.clipboard.writeText(formatAysId(myId));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Aktif oturum görünümü (Viewer)
  if (inSession && sessionRole === 'viewer') {
    return (
      <div
        ref={stageRef}
        className={`relative overflow-hidden bg-[#0D0D10] shadow-2xl border border-white/10 flex flex-col ${
          isFullscreen ? 'w-screen h-screen rounded-none' : 'rounded-[24px]'
        }`}
      >
        {/* Yüzen Apple Dark Kontrol Çubuğu */}
        <div className="flex items-center justify-between px-5 py-3 bg-[#18181D]/95 backdrop-blur-xl text-white border-b border-white/10 gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-[#30D158] animate-pulse" />
            <span className="text-sm font-medium tabular-nums">
              {formatAysId(activePeerId)}
            </span>
            {remoteScreens.length > 1 && (
              <div className="flex items-center gap-1 bg-white/10 rounded-full p-0.5">
                {remoteScreens.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => sendControl({ type: 'switch-screen', index: sc.index })}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] transition ${
                      activeScreenIdx === sc.index ? 'bg-white text-black font-medium' : 'text-white/70'
                    }`}
                  >
                    Ekran {sc.index + 1}
                  </button>
                ))}
              </div>
            )}
            <span className="text-xs text-white/55 hidden md:inline">{statusText}</span>
          </div>

          <div className="flex items-center gap-2">
            <label className="cursor-pointer flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium transition">
              <FileUp className="w-3.5 h-3.5" />
              Sohbete Dosya Yükle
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
              onClick={() => {
                const next = !privacyEnabled;
                setPrivacyEnabled(next);
                sendControl({ type: 'privacy-toggle', enabled: next });
              }}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                privacyEnabled ? 'bg-[#FF9F0A] text-black' : 'bg-white/10 hover:bg-white/20'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
              Gizlilik
            </button>
            <button
              onClick={() => setChatOpen((v) => !v)}
              className="relative flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium transition"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Sohbet
              {unreadChat > 0 && (
                <span className="ml-0.5 inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-[#0A84FF] text-[10px] font-bold text-white">
                  {unreadChat}
                </span>
              )}
            </button>
            <button
              onClick={toggleFullscreen}
              className="flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-medium transition"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  Tam Ekrandan Çık
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  Tam Ekran
                </>
              )}
            </button>
            <button
              onClick={handleDisconnect}
              className="flex items-center gap-1.5 rounded-full bg-[#FF453A] hover:bg-[#e5332a] px-3.5 py-1.5 text-xs font-medium transition"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Kapat
            </button>
          </div>
        </div>

        {/* Canlı Uzak Ekran (Sürükle-bırak direkt masaüstüne gönderir) */}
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
          className={`relative flex-1 flex items-center justify-center bg-black ${
            isFullscreen ? 'h-full' : 'min-h-[540px]'
          }`}
        >
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            tabIndex={0}
            onContextMenu={(e) => e.preventDefault()}
            onMouseMove={(e) => {
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-move', x, y });
            }}
            onMouseDown={(e) => {
              e.currentTarget.focus();
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-down', button: buttonName(e.button), x, y });
            }}
            onMouseUp={(e) => {
              const { x, y } = getNormalizedCoords(e);
              sendControl({ type: 'mouse-up', button: buttonName(e.button), x, y });
            }}
            onWheel={(e) => {
              sendControl({ type: 'mouse-wheel', deltaX: e.deltaX, deltaY: e.deltaY });
            }}
            onKeyDown={(e) => {
              // ESC tuşu tam ekrandayken çıkabilsin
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
            className={`w-full object-contain cursor-crosshair focus:outline-none ${
              isFullscreen ? 'h-full max-h-full' : 'max-h-[75vh]'
            }`}
          />

          {!remoteStream && (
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

          {/* Apple iMessage Tarzı Sohbet & Dosya Çekmecesi */}
          {chatOpen && (
            <div className="absolute right-4 top-4 bottom-4 w-80 rounded-[22px] bg-[#16161C]/95 backdrop-blur-2xl shadow-2xl border border-white/12 flex flex-col overflow-hidden text-white">
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                <span className="text-sm font-semibold text-white">Sohbet & Dosyalar</span>
                <button onClick={() => setChatOpen(false)} className="text-white/60 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-sm">
                {chatLogs.length === 0 && (
                  <p className="text-xs text-white/45 text-center mt-8">
                    Mesaj yazın veya dosya yükleyin.
                  </p>
                )}
                {chatLogs.map((c) => (
                  <div
                    key={c.id}
                    className={`flex flex-col ${c.isMe ? 'items-end' : 'items-start'}`}
                  >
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
                      {c.text && (
                        <p className="text-[13px] leading-snug break-words">{c.text}</p>
                      )}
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
                            <Download className="w-3 h-3" />
                            İndir
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="p-2.5 border-t border-white/10 flex items-center gap-1.5 bg-black/25">
                <label
                  title="Sohbete dosya yükle"
                  className="cursor-pointer rounded-xl bg-white/10 hover:bg-white/20 p-2 text-white/80 hover:text-white transition"
                >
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
                <button
                  type="submit"
                  className="rounded-xl bg-[#0A84FF] text-white px-3 py-2 hover:bg-[#1E8FFF] transition"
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
    <div className="space-y-8">
      {/* Karşı taraf bağlantıyı kapattığında Apple uyarı bildirimi */}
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
      <div className="text-center max-w-2xl mx-auto pt-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-black/[0.04] dark:bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] border border-black/[0.07] dark:border-white/[0.08] mb-4">
          <span
            className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'}`}
          />
          {statusText}
        </div>
        <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
          Saniyeler içinde bağlanın.
        </h1>
        <p className="mt-3 text-base sm:text-lg text-[#6E6E73] dark:text-[#A1A1A6] leading-relaxed">
          Kurulum gerektirmeden tarayıcıdan uzak masaüstüne bağlanın veya 9 haneli kodunuzu paylaşın.
        </p>
      </div>

      {/* Ana İkili Kart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sol Kart: Bu Cihazın Kodu */}
        <div className="apple-card p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
                Bu Oturumun Adresi
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#30D158]">
                <Wifi className="w-3.5 h-3.5" />
                {wsConnected ? 'Hazır' : 'Bağlanıyor'}
              </span>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4">
              <div className="text-4xl sm:text-5xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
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
              Başka bir tarayıcı sekmesinden veya AysDesk masaüstü uygulamasından bu kodu girerek
              ekranınızı anında paylaşabilirsiniz. Tam mouse/klavye kontrolü için masaüstü istemcisini kullanın.
            </p>
          </div>

          {inSession && sessionRole === 'host' ? (
            <div className="mt-6 flex items-center justify-between rounded-2xl bg-[#30D158]/15 border border-[#30D158]/25 px-4 py-3 text-sm gap-2">
              <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                Ekranınız {formatAysId(activePeerId)} ile paylaşılıyor
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setChatOpen((v) => !v)}
                  className="rounded-full bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 text-xs font-medium transition"
                >
                  Sohbet & Dosya {unreadChat > 0 ? `(${unreadChat})` : ''}
                </button>
                <button
                  onClick={handleDisconnect}
                  className="rounded-full bg-[#FF453A] text-white px-3.5 py-1.5 text-xs font-medium hover:bg-[#e5332a] transition"
                >
                  Durdur
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-8 pt-5 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#8E8E93]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
                Uçtan uca şifreli WebRTC
              </span>
              <span>Powered by AysDesk · Alaca Yazılım</span>
            </div>
          )}
        </div>

        {/* Sağ Kart: Uzak Masaüstüne Bağlan */}
        <form onSubmit={handleConnect} className="apple-card p-8 flex flex-col justify-between">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8E8E93]">
              Uzak Masaüstüne Bağlan
            </span>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  AysDesk Adresi (9 Haneli Kod)
                </label>
                <div className="relative">
                  <Monitor className="w-4 h-4 text-[#8E8E93] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetId}
                    onChange={(e) => setTargetId(formatAysId(e.target.value))}
                    placeholder="482 910 334"
                    maxLength={11}
                    className="w-full apple-input pl-11 pr-4 py-3.5 text-lg font-medium tabular-nums tracking-wide"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E6E73] dark:text-[#A1A1A6] mb-1.5">
                  Gözetimsiz Erişim Şifresi <span className="text-[#8E8E93]">(Opsiyonel)</span>
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#8E8E93] absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Şifre yoksa karşı taraftan onay istenir"
                    className="w-full apple-input pl-11 pr-4 py-3 text-sm"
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

      {/* Host modunda Sohbet & Dosya Paneli */}
      {inSession && sessionRole === 'host' && chatOpen && (
        <div className="apple-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Oturum Sohbeti & Dosya Paylaşımı</span>
            <button onClick={() => setChatOpen(false)} className="text-[#8E8E93] hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-52 overflow-y-auto space-y-2 text-xs">
            {chatLogs.map((c) => (
              <div key={c.id} className="rounded-xl bg-black/[0.04] dark:bg-white/[0.06] px-3 py-2">
                <div className="flex justify-between text-[10px] text-[#8E8E93]">
                  <span>{c.sender}</span>
                  <span>{c.timestamp}</span>
                </div>
                {c.text && <p className="mt-0.5 text-[#1D1D1F] dark:text-[#F5F5F7]">{c.text}</p>}
                {c.file && (
                  <div className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-black/30 p-2">
                    <span className="truncate">{c.file.name} ({formatBytes(c.file.size)})</span>
                    <a
                      href={c.file.dataUrl}
                      download={c.file.name}
                      className="rounded-full bg-[#0A84FF] text-white px-2.5 py-1 text-[10px] font-medium"
                    >
                      İndir
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={sendChat} className="flex items-center gap-2">
            <label className="cursor-pointer rounded-xl bg-white/[0.08] hover:bg-white/[0.15] p-2 text-[#6E6E73] dark:text-[#A1A1A6]">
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
              className="flex-1 apple-input px-3 py-2 text-xs"
            />
            <button type="submit" className="rounded-xl bg-[#0A84FF] text-white px-3.5 py-2 text-xs">
              Gönder
            </button>
          </form>
        </div>
      )}

      {/* Gelen Bağlantı İsteği Modalı */}
      {incoming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-[26px] bg-[#1C1C22] p-7 shadow-2xl border border-white/10 text-[#1D1D1F] dark:text-[#F5F5F7]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-[#0A84FF]/15 text-[#0A84FF] flex items-center justify-center">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">Bağlantı İsteği</h3>
                <p className="text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
                  {incoming.requesterName} ({formatAysId(incoming.fromId)}) · {incoming.requesterIp}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] p-4 text-sm">
              <p className="text-xs font-semibold text-[#8E8E93] uppercase tracking-wider mb-2">
                Oturum İzinleri
              </p>
              {(
                [
                  ['controlInput', 'Klavye ve Fare Kontrolü'],
                  ['clipboard', 'Pano (Kopyala/Yapıştır) Paylaşımı'],
                  ['audio', 'Sistem Sesi Aktarımı'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between cursor-pointer">
                  <span className="text-[13px] text-[#1D1D1F] dark:text-[#F5F5F7]">{label}</span>
                  <input
                    type="checkbox"
                    checked={perms[key]}
                    onChange={(e) => setPerms((p) => ({ ...p, [key]: e.target.checked }))}
                    className="h-4 w-4 accent-[#0A84FF] rounded"
                  />
                </label>
              ))}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                onClick={rejectIncoming}
                className="rounded-full bg-black/[0.05] hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] py-2.5 text-sm font-medium text-[#1D1D1F] dark:text-[#F5F5F7] transition"
              >
                Reddet
              </button>
              <button
                onClick={acceptIncoming}
                className="rounded-full bg-[#30D158] hover:bg-[#28be4c] py-2.5 text-sm font-medium text-black transition"
              >
                Kabul Et
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
