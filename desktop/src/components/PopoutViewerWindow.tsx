import React, { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_BRANDING,
  type BrandingConfig,
  type RemoteControlEvent,
  type SessionPermissions,
  type SignalMessage,
} from '@aysdesk/shared';
import { ViewerSessionView, type ChatItem, type ViewerTabHandle } from './ViewerSessionView';

export interface PopoutPayload {
  targetId: string;
  label?: string;
  password?: string;
  proToken?: string;
  serverUrl: string;
  branding: BrandingConfig;
  effectiveDisplayName: string;
  avatarDataUrl: string;
  hostname: string;
  theme?: 'light' | 'dark';
  handoffSessionId?: string;
  handoffToken?: string;
  targetAvatar?: string;
  perms?: SessionPermissions;
  canUsePrivacy?: boolean;
  chatLogs?: ChatItem[];
  preChatLogs?: ChatItem[];
}

function closePopoutWindow() {
  try {
    void window.aysDesktop?.closeCurrentWindow?.();
  } catch {
    // ignore
  }
  try {
    window.close();
  } catch {
    // ignore
  }
}

export const PopoutViewerWindow: React.FC<{ popoutKey: string }> = ({ popoutKey }) => {
  const [payload, setPayload] = useState<PopoutPayload | null>(() => {
    try {
      const storageKey = `aysdesk_popout_${popoutKey}`;
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      return JSON.parse(raw) as PopoutPayload;
    } catch {
      return null;
    }
  });
  const [payloadReady, setPayloadReady] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(`aysdesk_popout_${popoutKey}`));
    } catch {
      return false;
    }
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [tabStatus, setTabStatus] = useState<'pending' | 'active'>('pending');
  const [toastText, setToastText] = useState('');
  const wsRef = useRef<WebSocket | null>(null);
  const iceRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const handleRef = useRef<ViewerTabHandle | null>(null);
  const registeredRef = useRef(false);

  // Tauri Rust belleğindeki payload'u da kontrol et (localStorage boşsa veya ana pencereden doğrudan IPC ile gönderildiyse)
  useEffect(() => {
    let cancelled = false;
    const cleanupTimer = window.setTimeout(() => {
      try {
        localStorage.removeItem(`aysdesk_popout_${popoutKey}`);
      } catch {
        // ignore
      }
    }, 5000);

    if (payload) {
      setPayloadReady(true);
      void window.aysDesktop?.takePopoutPayload?.(popoutKey).catch(() => null);
      return () => {
        cancelled = true;
        window.clearTimeout(cleanupTimer);
      };
    }

    (async () => {
      try {
        const raw = await window.aysDesktop?.takePopoutPayload?.(popoutKey);
        if (cancelled) return;
        if (raw) {
          setPayload(JSON.parse(raw) as PopoutPayload);
          setPayloadReady(true);
        } else {
          setPayloadReady(true);
        }
      } catch {
        if (!cancelled) setPayloadReady(true);
      }
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(cleanupTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popoutKey]);

  useEffect(() => {
    if (payload?.theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [payload]);

  useEffect(() => {
    if (!payloadReady) return;
    if (!payload) {
      closePopoutWindow();
      return;
    }
    let closedByEffect = false;
    let reconnectTimer: number | null = null;
    let hb: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      registeredRef.current = false;
      setWsConnected(false);
      const base = payload.serverUrl.replace(/\/$/, '');
      const wsUrl = base.endsWith('/ws') ? base : `${base}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        const appVer = (await window.aysDesktop?.getAppVersion?.()) || '2.2.17';
        if (closedByEffect || wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
        // Ana pencerenin ID'sini devralmamak için preferredId göndermiyoruz (salt-viewer ephemeral oturum)
        ws.send(
          JSON.stringify({
            type: 'register',
            displayName: payload.effectiveDisplayName,
            avatarDataUrl: payload.avatarDataUrl || undefined,
            appVersion: appVer,
            platform: 'windows',
          } satisfies SignalMessage),
        );
        hb = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
        }, 20_000);
      };

      ws.onclose = () => {
        registeredRef.current = false;
        setWsConnected(false);
        if (hb) {
          window.clearInterval(hb);
          hb = null;
        }
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as SignalMessage;
          if (msg.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong' }));
            return;
          }
          if (msg.type === 'registered') {
            if (msg.iceServers?.length) iceRef.current = msg.iceServers;
            registeredRef.current = true;
            setWsConnected(true);
            return;
          }
          if (msg.type === 'error') {
            setToastText(msg.message);
            return;
          }
          handleRef.current?.handleSignal(msg);
        } catch {
          // ignore
        }
      };
    };

    connect();
    const onUnload = () => {
      handleRef.current?.disconnect();
      wsRef.current?.close();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      closedByEffect = true;
      window.removeEventListener('beforeunload', onUnload);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (hb) window.clearInterval(hb);
      wsRef.current?.close();
    };
  }, [payloadReady, payload]);

  useEffect(() => {
    const syncShortcut = () => {
      window.aysDesktop?.setViewerShortcutCapture(tabStatus === 'active' && document.hasFocus());
    };
    syncShortcut();
    window.addEventListener('focus', syncShortcut);
    window.addEventListener('blur', syncShortcut);
    const unlisten =
      tabStatus === 'active'
        ? window.aysDesktop?.onViewerShortcut?.((name) => {
            if (document.hasFocus()) handleRef.current?.sendControl({ type: 'shortcut', name });
          })
        : undefined;
    return () => {
      window.removeEventListener('focus', syncShortcut);
      window.removeEventListener('blur', syncShortcut);
      unlisten?.();
      window.aysDesktop?.setViewerShortcutCapture(false);
    };
  }, [tabStatus]);

  useEffect(() => {
    if (tabStatus !== 'active' || !window.aysDesktop?.pollClipboard) return;
    window.aysDesktop.syncClipboardSeq?.();
    let busy = false;
    const timer = window.setInterval(async () => {
      const h = handleRef.current;
      if (busy || !h?.canSendClipboard()) return;
      busy = true;
      try {
        const res = await window.aysDesktop?.pollClipboard?.(false);
        if (!res || !res.changed) return;
        if (res.files && res.files.length > 0 && window.aysDesktop?.readLocalFileBase64) {
          const batchId = `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          for (let fi = 0; fi < res.files.length; fi++) {
            const fp = await window.aysDesktop.readLocalFileBase64(res.files[fi]);
            const chunkChars = 32 * 1024;
            const total = Math.max(1, Math.ceil(fp.dataBase64.length / chunkChars));
            h.sendControl({
              type: 'clipboard-file-start',
              batchId,
              fileIndex: fi,
              fileCount: res.files.length,
              name: fp.name,
              size: fp.size,
            });
            for (let i = 0; i < total; i++) {
              h.sendControl({
                type: 'clipboard-file-chunk',
                batchId,
                fileIndex: fi,
                index: i,
                total,
                dataBase64: fp.dataBase64.slice(i * chunkChars, (i + 1) * chunkChars),
              });
            }
            h.sendControl({ type: 'clipboard-file-end', batchId, fileIndex: fi });
          }
        } else if (typeof res.text === 'string' && res.text.length > 0) {
          h.sendControl({ type: 'clipboard-sync', text: res.text } as RemoteControlEvent);
        }
      } catch {
        // ignore
      } finally {
        busy = false;
      }
    }, 450);
    return () => window.clearInterval(timer);
  }, [tabStatus]);

  if (!payloadReady) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#111113] text-white/70 text-xs">
        Pencere hazırlanıyor...
      </div>
    );
  }
  if (!payload) return null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#111113] text-white">
      <ViewerSessionView
        tabId={`popout-${popoutKey}`}
        targetId={payload.targetId}
        initialLabel={payload.label}
        initialPassword={payload.password}
        handoffSessionId={payload.handoffSessionId}
        handoffToken={payload.handoffToken}
        initialTargetAvatar={payload.targetAvatar}
        initialPerms={payload.perms}
        initialCanUsePrivacy={payload.canUsePrivacy}
        initialChatLogs={payload.chatLogs}
        initialPreChatLogs={payload.preChatLogs}
        isActive={true}
        branding={payload.branding || DEFAULT_BRANDING}
        effectiveDisplayName={payload.effectiveDisplayName}
        avatarDataUrl={payload.avatarDataUrl}
        proToken={payload.proToken}
        wsConnected={wsConnected}
        iceServers={iceRef.current}
        hostname={payload.hostname}
        sendSignal={(msg) => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify(msg));
          }
        }}
        onRememberDevice={() => {}}
        onTabMetaChange={(_tid, patch) => {
          if (patch.status) setTabStatus(patch.status);
        }}
        onClosed={(_tid, reason) => {
          if (reason) setToastText(reason);
          window.setTimeout(closePopoutWindow, reason ? 800 : 40);
        }}
        showToast={(msg) => {
          setToastText(msg);
          window.setTimeout(() => setToastText(''), 3000);
        }}
        registerHandle={(_tid, api) => {
          handleRef.current = api;
        }}
      />
      {toastText && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-white text-[#1D1D1F] px-4 py-2 text-xs font-medium shadow-xl z-50">
          {toastText}
        </div>
      )}
    </div>
  );
};
