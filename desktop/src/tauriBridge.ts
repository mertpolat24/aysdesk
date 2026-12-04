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
  const ctx = canvas.getContext('2d', { alpha: false });

  let running = true;
  let timer: number | null = null;

  const drawFrame = async () => {
    if (!running || !ctx) return;
    try {
      const buf = await tauri.core.invoke<ArrayBuffer>('capture_frame');
      if (!running) return;
      if (buf && buf.byteLength > 0) {
        const blob = new Blob([buf], { type: 'image/jpeg' });
        const bmp = await createImageBitmap(blob);
        if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
          canvas.width = bmp.width;
          canvas.height = bmp.height;
        }
        ctx.drawImage(bmp, 0, 0);
        bmp.close();
      }
    } catch {
      // ignore transient frame error
    }
    if (running) {
      timer = window.setTimeout(drawFrame, 30);
    }
  };

  // İlk frame'i hemen çiz ki stream gerçek çözünürlükle başlasın
  await drawFrame();

  const stream = canvas.captureStream(30);
  const track = stream.getVideoTracks()[0];
  if (track) {
    const origStop = track.stop.bind(track);
    track.stop = () => {
      running = false;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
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
    getHostname: () => tauri.core.invoke<string>('get_hostname'),
    saveServerSettings: (serverUrl: string, serverPublicKey: string) =>
      tauri.core.invoke<BrandingConfig>('save_server_settings', { serverUrl, serverPublicKey }),
    getScreens: () => tauri.core.invoke<ScreenInfo[]>('get_screens'),
    setActiveScreen: (index: number) => tauri.core.invoke<void>('set_active_screen', { index }),
    focusWindow: () => tauri.core.invoke<void>('focus_window'),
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
    installUpdate: (downloadUrl: string) =>
      tauri.core.invoke<{ ok: boolean; reason?: string }>('install_update', { downloadUrl }),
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
    setViewerShortcutCapture: async () => {
      // Viewer shortcut butonları + keydown ile yönetilir
    },
    onViewerShortcut: () => () => {},
    captureNativeStream: () => createNativeCaptureStream(tauri),
    injectInput: (evt: RemoteControlEvent) => {
      tauri.core.invoke('inject_input', { evt }).catch(() => {});
    },
  };
}
