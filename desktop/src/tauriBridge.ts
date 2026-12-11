import type { BrandingConfig, RemoteControlEvent, ScreenInfo } from '@aysdesk/shared';

interface TauriGlobal {
  core: {
    invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event: {
    listen: <T = unknown>(
      event: string,
      handler: (ev: { payload: T }) => void,
    ) => Promise<() => void>;
  };
}

function getTauri(): TauriGlobal | null {
  const g = window as unknown as { __TAURI__?: TauriGlobal };
  return g.__TAURI__?.core?.invoke ? g.__TAURI__ : null;
}

/**
 * Rust'tan native Win32 GDI binary JPEG frame'lerini çekip Canvas.captureStream(30)
 * üzerinden standart WebRTC MediaStream üretir (0 popup, gözetimsiz erişim uyumlu).
 */
async function createNativeCaptureStream(tauri: TauriGlobal): Promise<MediaStream> {
  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  // WebView2/Chromium'da captureStream'in video frame üretebilmesi için canvas viewport içinde olmalıdır
  canvas.style.position = 'fixed';
  canvas.style.left = '0px';
  canvas.style.top = '0px';
  canvas.style.width = '2px';
  canvas.style.height = '2px';
  canvas.style.opacity = '0.01';
  canvas.style.zIndex = '-1';
  canvas.style.pointerEvents = 'none';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d', { alpha: false });
  let running = true;
  let timer: number | null = null;

  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;

  const drawFrame = async () => {
    if (!running || !ctx) return;
    try {
      const raw = await tauri.core.invoke<ArrayBuffer | number[] | Uint8Array>('capture_frame');
      if (!running) return;
      const bytes =
        raw instanceof Uint8Array
          ? raw
          : raw instanceof ArrayBuffer
            ? new Uint8Array(raw)
            : Array.isArray(raw)
              ? new Uint8Array(raw)
              : null;
      if (bytes && bytes.byteLength > 0) {
        const blob = new Blob([bytes.slice().buffer], { type: 'image/jpeg' });
        const bmp = await createImageBitmap(blob);
        if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
          canvas.width = bmp.width;
          canvas.height = bmp.height;
        }
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
        track?.requestFrame?.();
      }
    } catch {
      // ignore transient frame error
    }
    if (running) {
      timer = window.setTimeout(drawFrame, 28);
    }
  };

  await drawFrame();

  if (track) {
    const origStop = track.stop.bind(track);
    track.stop = () => {
      running = false;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      canvas.remove();
      origStop();
    };
  }
  return stream;
}

export function initTauriBridge(): void {
  if (window.aysDesktop) return;
  const tauri = getTauri();
  if (!tauri) return;

  window.aysDesktop = {
    getBranding: () => tauri.core.invoke<BrandingConfig>('get_branding'),
    getDeviceId: () => tauri.core.invoke<string>('get_device_id'),
    getAppVersion: () => tauri.core.invoke<string>('get_app_version'),
    getHostname: () => tauri.core.invoke<string>('get_hostname'),
    saveServerSettings: (serverUrl: string, serverPublicKey: string) =>
      tauri.core.invoke<BrandingConfig>('save_server_settings', { serverUrl, serverPublicKey }),
    getScreens: () => tauri.core.invoke<ScreenInfo[]>('get_screens'),
    setActiveScreen: (index: number) => tauri.core.invoke<void>('set_active_screen', { index }),
    focusWindow: () => tauri.core.invoke<void>('focus_window'),
    focusSessionWindow: () => tauri.core.invoke<void>('focus_session_window'),
    setFullscreen: (enabled: boolean) => tauri.core.invoke<boolean>('set_fullscreen', { enabled }),
    isWindowHidden: () => tauri.core.invoke<boolean>('is_window_hidden'),
    syncClipboardSeq: () => tauri.core.invoke<void>('sync_clipboard_seq'),
    pollClipboard: (force = false) =>
      tauri.core.invoke<{ changed: boolean; text?: string; files: string[] }>('poll_clipboard', {
        force,
      }),
    setClipboardText: (text: string) => tauri.core.invoke<void>('set_clipboard_text', { text }),
    setClipboardFiles: (paths: string[]) => tauri.core.invoke<void>('set_clipboard_files', { paths }),
    readLocalFileBase64: (path: string) =>
      tauri.core.invoke<{ name: string; size: number; dataBase64: string }>('read_local_file_base64', {
        path,
      }),
    saveClipboardFile: (batchId: string, fileName: string, dataBase64: string) =>
      tauri.core.invoke<string>('save_clipboard_file', { batchId, fileName, dataBase64 }),
    wakeDisplay: () => tauri.core.invoke<void>('wake_display'),
    setPrivacyScreen: (enabled: boolean) =>
      tauri.core.invoke<boolean>('set_privacy_screen', { enabled }),
    startRemoteCursor: (label: string) =>
      tauri.core.invoke<void>('start_remote_cursor', { label }),
    stopRemoteCursor: () => tauri.core.invoke<void>('stop_remote_cursor'),
    openHostToolbar: (peerLabel: string, controlEnabled: boolean) =>
      tauri.core.invoke<void>('open_host_toolbar', { peerLabel, controlEnabled }),
    updateHostToolbar: (controlEnabled: boolean) =>
      tauri.core.invoke<void>('update_host_toolbar', { controlEnabled }),
    closeHostToolbar: () => tauri.core.invoke<void>('close_host_toolbar'),
    onHostToolbarAction: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<'disconnect' | 'toggle-chat' | 'toggle-control'>('ays:host-toolbar-action', (ev) => {
          cb(ev.payload);
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    saveReceivedFile: (fileName: string, dataBase64: string) =>
      tauri.core.invoke<string>('save_received_file', { fileName, dataBase64 }),
    checkUpdate: () =>
      tauri.core.invoke<{ hasUpdate: boolean; latestVersion?: string; downloadUrl?: string }>(
        'check_update',
      ),
    installUpdate: (downloadUrl: string, silentBackground = false) =>
      tauri.core.invoke<{ ok: boolean; reason?: string }>('install_update', {
        downloadUrl,
        silentBackground,
      }),
    onUpdateProgress: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<{ percent: number; downloadedMB: number; totalMB: number }>(
          'ays:update-progress',
          (ev) => cb(ev.payload),
        )
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    setViewerShortcutCapture: (enabled: boolean) =>
      tauri.core.invoke<void>('set_viewer_shortcut_capture', { enabled }),
    onViewerShortcut: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<'alt-tab' | 'win' | 'win-d' | 'task-manager'>('ays:viewer-shortcut', (ev) => {
          cb(ev.payload);
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    onCursorOwner: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<'remote' | 'host'>('ays:cursor-owner', (ev) => {
          cb(ev.payload);
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    onCursorBlocked: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<boolean>('ays:cursor-blocked', (ev) => {
          cb(Boolean(ev.payload));
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    getWindowsUsername: () => tauri.core.invoke<string>('get_windows_username'),
    getStartupEnrollCode: () => tauri.core.invoke<string | null>('get_startup_enroll_code'),
    getStartupConnectUri: () => tauri.core.invoke<string | null>('get_startup_connect_uri'),
    isProMode: () => tauri.core.invoke<boolean>('is_pro_mode'),
    openViewerPopout: (popoutKey: string, title: string, x?: number, y?: number, payloadJson?: string) =>
      tauri.core.invoke<string>('open_viewer_popout', { popoutKey, title, x, y, payloadJson }),
    takePopoutPayload: (popoutKey: string) =>
      tauri.core.invoke<string | null>('take_popout_payload', { popoutKey }),
    closeCurrentWindow: () => tauri.core.invoke<void>('close_current_window'),
    getServiceStatus: () =>
      tauri.core.invoke<{ installed: boolean; running: boolean; secureDesktop: boolean }>(
        'get_service_status',
      ),
    installSystemService: () =>
      tauri.core.invoke<{ installed: boolean; running: boolean; secureDesktop: boolean }>(
        'install_system_service',
      ),
    onConnectUri: (cb) => {
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      tauri.event
        .listen<string>('ays:connect-uri', (ev) => {
          if (typeof ev.payload === 'string' && ev.payload) cb(ev.payload);
        })
        .then((fn) => {
          if (cancelled) fn();
          else unlisten = fn;
        });
      return () => {
        cancelled = true;
        unlisten?.();
      };
    },
    captureNativeStream: () => createNativeCaptureStream(tauri),
    captureFrameBytes: async (
      quality = 68,
      maxWidth = 1920,
      force = false,
    ): Promise<Uint8Array | null> => {
      try {
        const raw = await tauri.core.invoke<ArrayBuffer | number[] | Uint8Array>('capture_frame', {
          quality,
          maxWidth,
          force,
        });
        if (raw instanceof Uint8Array) return raw.byteLength > 0 ? raw : null;
        if (raw instanceof ArrayBuffer) return raw.byteLength > 0 ? new Uint8Array(raw) : null;
        if (Array.isArray(raw)) return raw.length > 0 ? new Uint8Array(raw) : null;
        return null;
      } catch {
        return null;
      }
    },
    injectInput: (evt: RemoteControlEvent) => {
      tauri.core.invoke('inject_input', { evt }).catch(() => {});
    },
  };
}
