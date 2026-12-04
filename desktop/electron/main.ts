import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  ipcMain,
  nativeImage,
  powerSaveBlocker,
  screen,
} from 'electron';
import type { RemoteControlEvent, ScreenInfo } from '@aysdesk/shared';
import { EMBEDDED_CONFIG_MAGIC } from '@aysdesk/shared';
import { loadEffectiveBranding, saveUserServerSettings } from './config';
import {
  excludeWindowFromCapture,
  injectRemoteInput,
  resetRemoteInputState,
  wakeDisplay,
  type DisplayBounds,
} from './input';

let mainWindow: BrowserWindow | null = null;
let privacyWindows: BrowserWindow[] = [];
let cursorWindow: BrowserWindow | null = null;
let hostToolbarWindow: BrowserWindow | null = null;
let activeScreenIndex = 0;
let currentCursorLabel = 'Uzak Kullanıcı';
let powerBlockerId: number | null = null;
let viewerShortcutCaptureEnabled = false;

function getDisplayBounds(index: number): DisplayBounds {
  const displays = screen.getAllDisplays();
  const d = displays[index] || screen.getPrimaryDisplay();
  return {
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
  };
}

/**
 * Windows Win32 SetCursorPos fiziksel piksel bekler; Electron d.bounds ise DIP (mantıksal piksel) döner.
 * %125 / %150 DPI ölçeklemede sol-üst kaymayı önlemek için dipToScreenRect ile fiziksel sınıra çeviriyoruz.
 */
function getPhysicalDisplayBounds(index: number): DisplayBounds {
  const displays = screen.getAllDisplays();
  const d = displays[index] || screen.getPrimaryDisplay();
  if (process.platform === 'win32') {
    try {
      const phys = screen.dipToScreenRect(null, d.bounds);
      if (phys.width > 0 && phys.height > 0) {
        return {
          x: phys.x,
          y: phys.y,
          width: phys.width,
          height: phys.height,
        };
      }
    } catch {
      // fallback below
    }
    const sf = d.scaleFactor || 1;
    return {
      x: Math.round(d.bounds.x * sf),
      y: Math.round(d.bounds.y * sf),
      width: Math.round(d.bounds.width * sf),
      height: Math.round(d.bounds.height * sf),
    };
  }
  return {
    x: d.bounds.x,
    y: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
  };
}

function openRemoteCursorOverlay(label: string, displayIndex = activeScreenIndex) {
  closeRemoteCursorOverlay();
  currentCursorLabel = label;
  const bounds = getDisplayBounds(displayIndex);
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 32) || 'Uzak Kullanıcı';

  cursorWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  cursorWindow.setAlwaysOnTop(true, 'screen-saver');
  cursorWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  cursorWindow.setIgnoreMouseEvents(true);

  const html = `<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent;pointer-events:none;user-select:none">
    <div id="cur" style="position:fixed;left:0;top:0;transform:translate3d(-200px,-200px,0);display:flex;align-items:flex-start;gap:4px;will-change:transform">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,.45))">
        <path d="M4 2.5L20.5 11.5L13 13.8L9.8 21L4 2.5Z" fill="#0A84FF" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
      <div style="margin-top:14px;margin-left:-4px;background:rgba(10,132,255,0.92);color:#fff;font-family:-apple-system,Segoe UI,sans-serif;font-size:10.5px;font-weight:500;letter-spacing:.01em;padding:2px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.35)">${safeLabel}</div>
    </div>
    <script>
      const { ipcRenderer } = require('electron');
      const el = document.getElementById('cur');
      let pending = null;
      let rafScheduled = false;
      function flush() {
        rafScheduled = false;
        if (!pending || !el) return;
        const [x, y, clicking] = pending;
        pending = null;
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + (clicking ? 0.88 : 1) + ')';
      }
      ipcRenderer.on('cursor-pos', (_e, x, y, clicking) => {
        pending = [x, y, clicking];
        if (!rafScheduled) {
          rafScheduled = true;
          requestAnimationFrame(flush);
        }
      });
    </script>
  </body></html>`;

  cursorWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function moveRemoteCursor(normX: number, normY: number, clicking = false) {
  if (!cursorWindow || cursorWindow.isDestroyed()) return;
  const bounds = cursorWindow.getBounds();
  // SVG ok ucu (4, 2.5) piksel içeride olduğu için hotspot'u tam uca hizala
  const px = Math.round(Math.max(0, Math.min(1, normX)) * Math.max(1, bounds.width - 1)) - 4;
  const py = Math.round(Math.max(0, Math.min(1, normY)) * Math.max(1, bounds.height - 1)) - 2;
  cursorWindow.webContents.send('cursor-pos', px, py, clicking);
}

function closeRemoteCursorOverlay() {
  resetRemoteInputState();
  if (cursorWindow && !cursorWindow.isDestroyed()) {
    cursorWindow.destroy();
  }
  cursorWindow = null;
}

function resolveToolbarLogoDataUrl(branding: ReturnType<typeof loadEffectiveBranding>): string {
  if (branding.logoDataUrl && branding.logoDataUrl.startsWith('data:image/')) {
    return branding.logoDataUrl;
  }
  const svgCandidates = [
    path.join(__dirname, '../dist/alaca-logo.svg'),
    path.join(__dirname, '../public/alaca-logo.svg'),
  ];
  for (const p of svgCandidates) {
    if (fs.existsSync(p)) {
      try {
        const b64 = fs.readFileSync(p).toString('base64');
        return `data:image/svg+xml;base64,${b64}`;
      } catch {
        // ignore
      }
    }
  }
  return '';
}

function closeHostToolbar() {
  if (hostToolbarWindow && !hostToolbarWindow.isDestroyed()) {
    hostToolbarWindow.destroy();
  }
  hostToolbarWindow = null;
}

function openHostToolbar(peerLabel: string, controlEnabled: boolean) {
  closeHostToolbar();
  const branding = loadEffectiveBranding();
  const logoSrc = resolveToolbarLogoDataUrl(branding);
  const primary = screen.getPrimaryDisplay();
  const expandedW = 448;
  const expandedH = 54;
  const startX = Math.round(primary.workArea.x + (primary.workArea.width - expandedW) / 2);
  const startY = primary.workArea.y + 10;
  const safePeer = peerLabel.replace(/[<>&"']/g, '').slice(0, 26) || 'Uzak Kullanıcı';

  hostToolbarWindow = new BrowserWindow({
    x: startX,
    y: startY,
    width: expandedW,
    height: expandedH,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  hostToolbarWindow.setAlwaysOnTop(true, 'screen-saver');
  hostToolbarWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  excludeWindowFromCapture(hostToolbarWindow.getNativeWindowHandle());

  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
  html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
  .pill {
    display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 10px 0 8px;
    border-radius: 999px; background: rgba(24, 24, 28, 0.90); color: #F5F5F7;
    border: 1px solid rgba(255, 255, 255, 0.16); box-shadow: 0 10px 28px rgba(0,0,0,0.42);
    backdrop-filter: blur(22px); cursor: grab;
  }
  .pill:active { cursor: grabbing; }
  .logo-btn {
    width: 30px; height: 30px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.16);
    background: rgba(255,255,255,0.95); display: flex; align-items: center; justify-content: center;
    padding: 4px; cursor: pointer; flex-shrink: 0; position: relative;
  }
  .logo-btn img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #30D158; flex-shrink: 0; box-shadow: 0 0 8px rgba(48,209,88,0.8); }
  .info { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; white-space: nowrap; max-width: 155px; overflow: hidden; text-overflow: ellipsis; }
  .timer { font-variant-numeric: tabular-nums; font-size: 11px; color: #A1A1A6; background: rgba(255,255,255,0.08); padding: 2px 7px; border-radius: 999px; flex-shrink: 0; }
  .btn {
    border: 0; border-radius: 999px; height: 28px; padding: 0 10px; font-size: 11px; font-weight: 600;
    cursor: pointer; display: inline-flex; align-items: center; gap: 4px; transition: opacity .15s, background .15s;
    color: #F5F5F7; background: rgba(255,255,255,0.12); flex-shrink: 0;
  }
  .btn:hover { background: rgba(255,255,255,0.22); }
  .btn-warn { background: rgba(255,159,10,0.26); color: #FFD60A; }
  .btn-red { background: #FF453A; color: #fff; padding: 0 12px; }
  .btn-red:hover { background: #FF3B30; }
  .btn-icon { width: 28px; padding: 0; justify-content: center; }
  .mini {
    width: 46px; height: 46px; border-radius: 999px; background: rgba(24,24,28,0.92);
    border: 1.5px solid rgba(255,255,255,0.22); box-shadow: 0 8px 24px rgba(0,0,0,0.45);
    display: none; align-items: center; justify-content: center; cursor: grab; position: relative;
  }
  .mini:active { cursor: grabbing; }
  .mini-inner { width: 32px; height: 32px; border-radius: 999px; background: #fff; padding: 5px; display: flex; align-items: center; justify-content: center; }
  .mini-inner img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
  .mini-dot { position: absolute; right: 2px; bottom: 2px; width: 10px; height: 10px; border-radius: 50%; background: #30D158; border: 2px solid #18181C; }
</style>
</head>
<body>
  <div id="pill" class="pill">
    <div id="logoCollapse" class="logo-btn" title="İkona küçült">
      ${logoSrc ? `<img src="${logoSrc}" alt="logo" />` : '<span style="color:#0A84FF;font-weight:700;font-size:12px">A</span>'}
    </div>
    <span class="dot"></span>
    <span class="info" title="${safePeer}">${safePeer}</span>
    <span id="timer" class="timer">00:00</span>
    <button id="btnChat" class="btn" title="Sohbet & Dosya">Sohbet</button>
    <button id="btnCtrl" class="btn ${controlEnabled ? '' : 'btn-warn'}" title="Uzaktan kontrol iznini aç/kapat">${controlEnabled ? 'Kontrol' : 'Duraklat'}</button>
    <button id="btnMin" class="btn btn-icon" title="Küçült">—</button>
    <button id="btnEnd" class="btn btn-red" title="Bağlantıyı kes">Kes</button>
  </div>

  <div id="mini" class="mini" title="Toolbar'ı genişlet (sürükleyerek taşıyabilirsin)">
    <div class="mini-inner">
      ${logoSrc ? `<img src="${logoSrc}" alt="logo" />` : '<span style="color:#0A84FF;font-weight:700;font-size:13px">A</span>'}
    </div>
    <span class="mini-dot"></span>
  </div>

  <script>
    const { ipcRenderer } = require('electron');
    const pill = document.getElementById('pill');
    const mini = document.getElementById('mini');
    const timerEl = document.getElementById('timer');
    const btnCtrl = document.getElementById('btnCtrl');
    let collapsed = false;
    const startedAt = Date.now();

    setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      const mm = String(Math.floor(s / 60)).padStart(2, '0');
      const ss = String(s % 60).padStart(2, '0');
      timerEl.textContent = mm + ':' + ss;
    }, 1000);

    function setCollapsed(next) {
      collapsed = next;
      pill.style.display = collapsed ? 'none' : 'flex';
      mini.style.display = collapsed ? 'flex' : 'none';
      ipcRenderer.send('ays:toolbar-resize', collapsed);
    }

    window.__setControlEnabled = (enabled) => {
      btnCtrl.textContent = enabled ? 'Kontrol' : 'Duraklat';
      btnCtrl.classList.toggle('btn-warn', !enabled);
    };

    document.getElementById('btnChat').addEventListener('click', (e) => { e.stopPropagation(); ipcRenderer.send('ays:toolbar-action', 'toggle-chat'); });
    btnCtrl.addEventListener('click', (e) => { e.stopPropagation(); ipcRenderer.send('ays:toolbar-action', 'toggle-control'); });
    document.getElementById('btnMin').addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(true); });
    document.getElementById('logoCollapse').addEventListener('click', (e) => { e.stopPropagation(); setCollapsed(true); });
    document.getElementById('btnEnd').addEventListener('click', (e) => { e.stopPropagation(); ipcRenderer.send('ays:toolbar-action', 'disconnect'); });

    // Hem büyük toolbar hem küçük ikon için sürükleme + tıklama ayrımı
    let dragging = false;
    let moved = false;
    let lastX = 0, lastY = 0;

    function onDown(e) {
      if (e.target.closest('button')) return;
      dragging = true;
      moved = false;
      lastX = e.screenX;
      lastY = e.screenY;
    }
    function onMove(e) {
      if (!dragging) return;
      const dx = e.screenX - lastX;
      const dy = e.screenY - lastY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      if (dx !== 0 || dy !== 0) {
        lastX = e.screenX;
        lastY = e.screenY;
        ipcRenderer.send('ays:toolbar-move', dx, dy);
      }
    }
    function onUp() {
      if (dragging && collapsed && !moved) {
        setCollapsed(false);
      }
      dragging = false;
    }

    pill.addEventListener('mousedown', onDown);
    mini.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  </script>
</body>
</html>`;

  hostToolbarWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function togglePrivacyWindows(enabled: boolean) {
  for (const w of privacyWindows) {
    if (!w.isDestroyed()) w.destroy();
  }
  privacyWindows = [];

  if (!enabled) return;

  const displays = screen.getAllDisplays();
  for (const d of displays) {
    const win = new BrowserWindow({
      x: d.bounds.x,
      y: d.bounds.y,
      width: d.bounds.width,
      height: d.bounds.height,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      backgroundColor: '#000000',
      webPreferences: { contextIsolation: true },
    });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);
    // Kritik: Fiziksel monitörde simsiyah, ama ekran yakalamada (bağlanan kişiye) tamamen şeffaf!
    win.setContentProtection(true);
    excludeWindowFromCapture(win.getNativeWindowHandle());
    win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        `<html><body style="margin:0;background:#000;color:#48484a;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;user-select:none"><div style="text-align:center"><div style="font-size:15px;font-weight:500">Gizlilik Modu Aktif</div><div style="font-size:11px;margin-top:6px;opacity:.6">Powered by AysDesk · Alaca Yazılım</div></div></body></html>`,
      )}`,
    );
    privacyWindows.push(win);
  }
}

function resolveWindowIcon(branding: ReturnType<typeof loadEffectiveBranding>) {
  if (branding.logoDataUrl && branding.logoDataUrl.startsWith('data:image/')) {
    try {
      const img = nativeImage.createFromDataURL(branding.logoDataUrl);
      if (!img.isEmpty()) return img;
    } catch {
      // fallback
    }
  }
  const icoCandidates = [
    path.join(__dirname, '../dist/favicon.ico'),
    path.join(__dirname, '../public/favicon.ico'),
    path.join(__dirname, '../build/icon.ico'),
  ];
  for (const p of icoCandidates) {
    if (fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }
  return undefined;
}

function bringMainWindowToFront() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.setAlwaysOnTop(true);
  mainWindow.focus();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setAlwaysOnTop(false);
  }, 1500);
}

function createWindow() {
  const branding = loadEffectiveBranding();
  app.setName(branding.appName || 'AysDesk');
  const winIcon = resolveWindowIcon(branding);

  const workAreaH = screen.getPrimaryDisplay().workAreaSize.height;
  mainWindow = new BrowserWindow({
    width: 1020,
    height: Math.min(736, Math.max(620, workAreaH - 36)),
    minWidth: 820,
    minHeight: 600,
    icon: winIcon,
    title: `${branding.appName} — ${branding.poweredByText}`,
    backgroundColor: '#F5F5F7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (!viewerShortcutCaptureEnabled || input.type !== 'keyDown') return;
    if (input.alt && input.key === 'Tab') {
      event.preventDefault();
      mainWindow?.webContents.send('ays:viewer-shortcut', 'alt-tab');
    } else if (input.meta && (input.key === 'd' || input.key === 'D')) {
      event.preventDefault();
      mainWindow?.webContents.send('ays:viewer-shortcut', 'win-d');
    } else if (input.control && input.shift && input.key === 'Escape') {
      event.preventDefault();
      mainWindow?.webContents.send('ays:viewer-shortcut', 'task-manager');
    }
  });

  mainWindow.on('close', () => {
    closeRemoteCursorOverlay();
    closeHostToolbar();
    togglePrivacyWindows(false);
  });

  mainWindow.on('closed', () => {
    closeRemoteCursorOverlay();
    closeHostToolbar();
    togglePrivacyWindows(false);
    mainWindow = null;
    app.quit();
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  ipcMain.handle('ays:get-branding', () => loadEffectiveBranding());
  ipcMain.handle('ays:get-hostname', () => os.hostname());
  ipcMain.handle('ays:save-server', (_e, serverUrl: string, serverPublicKey: string) =>
    saveUserServerSettings(serverUrl, serverPublicKey),
  );
  ipcMain.handle('ays:get-screens', async (): Promise<ScreenInfo[]> => {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    return sources.map((s, idx) => ({
      id: s.id,
      name: s.name || `Monitör ${idx + 1}`,
      index: idx,
    }));
  });
  ipcMain.handle('ays:set-active-screen', (_e, index: number) => {
    activeScreenIndex = index;
    if (cursorWindow && !cursorWindow.isDestroyed()) {
      openRemoteCursorOverlay(currentCursorLabel, index);
    }
  });
  ipcMain.handle('ays:focus-window', () => {
    bringMainWindowToFront();
  });
  ipcMain.handle('ays:wake-display', () => {
    wakeDisplay();
    if (powerBlockerId === null) {
      powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
    }
  });
  ipcMain.handle('ays:set-privacy', (_e, enabled: boolean) => {
    togglePrivacyWindows(enabled);
    return enabled;
  });
  ipcMain.handle('ays:cursor-start', (_e, label: string) => {
    openRemoteCursorOverlay(label, activeScreenIndex);
  });
  ipcMain.handle('ays:cursor-stop', () => {
    closeRemoteCursorOverlay();
    if (powerBlockerId !== null && powerSaveBlocker.isStarted(powerBlockerId)) {
      powerSaveBlocker.stop(powerBlockerId);
    }
    powerBlockerId = null;
  });
  ipcMain.handle('ays:toolbar-open', (_e, peerLabel: string, controlEnabled: boolean) => {
    openHostToolbar(peerLabel, controlEnabled);
  });
  ipcMain.handle('ays:toolbar-update', (_e, controlEnabled: boolean) => {
    if (hostToolbarWindow && !hostToolbarWindow.isDestroyed()) {
      hostToolbarWindow.webContents
        .executeJavaScript(`window.__setControlEnabled(${Boolean(controlEnabled)})`)
        .catch(() => {});
    }
  });
  ipcMain.handle('ays:toolbar-close', () => {
    closeHostToolbar();
  });
  ipcMain.on('ays:toolbar-move', (_e, dx: number, dy: number) => {
    if (!hostToolbarWindow || hostToolbarWindow.isDestroyed()) return;
    const b = hostToolbarWindow.getBounds();
    hostToolbarWindow.setBounds({ x: Math.round(b.x + dx), y: Math.round(b.y + dy), width: b.width, height: b.height });
  });
  ipcMain.on('ays:toolbar-resize', (_e, collapsed: boolean) => {
    if (!hostToolbarWindow || hostToolbarWindow.isDestroyed()) return;
    const b = hostToolbarWindow.getBounds();
    const nextW = collapsed ? 54 : 448;
    const nextH = 54;
    // Ortayı koruyarak küçült/büyüt
    const nextX = Math.round(b.x + (b.width - nextW) / 2);
    hostToolbarWindow.setBounds({ x: nextX, y: b.y, width: nextW, height: nextH });
  });
  ipcMain.on('ays:toolbar-action', (_e, action: 'disconnect' | 'toggle-chat' | 'toggle-control') => {
    if (action === 'toggle-chat') {
      bringMainWindowToFront();
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ays:host-toolbar-action', action);
    }
  });
  ipcMain.handle('ays:save-file', (_e, fileName: string, dataBase64: string) => {
    const safeName = path.basename(fileName).replace(/[<>:"/\\|?*]/g, '_');
    const dir = path.join(app.getPath('downloads'), 'AysDesk');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${Date.now()}-${safeName}`);
    fs.writeFileSync(target, Buffer.from(dataBase64, 'base64'));
    return target;
  });
  ipcMain.handle('ays:check-update', async () => {
    try {
      const res = await fetch('https://api.github.com/repos/mertpolat24/aysdesk/releases/latest', {
        headers: { 'User-Agent': 'AysDesk-Updater' },
      });
      if (!res.ok) return { hasUpdate: false };
      const rel = (await res.json()) as {
        tag_name?: string;
        assets?: Array<{ name: string; browser_download_url: string }>;
      };
      const latest = (rel.tag_name || '').replace(/^v/i, '');
      const current = app.getVersion();
      const exeAsset =
        rel.assets?.find((a) => a.name.toLowerCase() === 'aysdesk.exe') ||
        rel.assets?.find((a) => a.name.toLowerCase() === 'aysdesk-template.exe');
      if (latest && latest !== current && exeAsset) {
        return { hasUpdate: true, latestVersion: latest, downloadUrl: exeAsset.browser_download_url };
      }
      return { hasUpdate: false, latestVersion: current };
    } catch {
      return { hasUpdate: false };
    }
  });
  ipcMain.handle('ays:viewer-shortcut-capture', (_e, enabled: boolean) => {
    viewerShortcutCaptureEnabled = Boolean(enabled);
  });
  ipcMain.handle('ays:install-update', async (_e, downloadUrl: string) => {
    const targetExe = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!targetExe || !fs.existsSync(targetExe)) {
      return { ok: false, reason: 'Otomatik güncelleme yalnızca kurulumsuz AysDesk.exe üzerinde çalışır.' };
    }
    try {
      // Önce kendi hızlı sunucumuzdan (/api/download/update) stream dene; olmazsa GitHub fallback
      const branding = loadEffectiveBranding();
      const candidateUrls: string[] = [];
      if (branding.bootstrapUrl) {
        try {
          const u = new URL(branding.bootstrapUrl);
          candidateUrls.push(`${u.origin}/api/download/update`);
        } catch {
          // ignore
        }
      }
      if (downloadUrl) candidateUrls.push(downloadUrl);

      let res: Response | null = null;
      for (const url of candidateUrls) {
        try {
          const attempt = await fetch(url, { headers: { 'User-Agent': 'AysDesk-Updater' } });
          if (attempt.ok && attempt.body) {
            res = attempt;
            break;
          }
        } catch {
          // try next candidate
        }
      }
      if (!res || !res.body) {
        return { ok: false, reason: 'Güncelleme dosyası indirilemedi.' };
      }

      const totalBytes = Number(res.headers.get('content-length') || 0);
      const newExe = `${targetExe}.new`;
      const ws = fs.createWriteStream(newExe);
      const reader = res.body.getReader();
      let downloaded = 0;
      let lastPct = -1;
      const tailChunks: Buffer[] = [];
      let tailLen = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const chunk = Buffer.from(value);
          downloaded += chunk.length;
          if (!ws.write(chunk)) {
            await new Promise<void>((resolve) => ws.once('drain', resolve));
          }
          // Son 20 byte'ı trailer kontrolü için sakla
          tailChunks.push(chunk);
          tailLen += chunk.length;
          while (tailLen > 64 && tailChunks.length > 1) {
            const removed = tailChunks.shift()!;
            tailLen -= removed.length;
          }
          const pct = totalBytes > 0 ? Math.min(100, Math.round((downloaded * 100) / totalBytes)) : 0;
          if (pct !== lastPct) {
            lastPct = pct;
            mainWindow?.webContents.send('ays:update-progress', {
              percent: pct,
              downloadedMB: Math.round((downloaded / (1024 * 1024)) * 10) / 10,
              totalMB: totalBytes > 0 ? Math.round((totalBytes / (1024 * 1024)) * 10) / 10 : 0,
            });
          }
        }
      } finally {
        await new Promise<void>((resolve, reject) => {
          ws.on('finish', resolve);
          ws.on('error', reject);
          ws.end();
        });
      }

      // Mevcut .exe içindeki gömülü yapılandırmayı (trailer) yeni .exe'de yoksa koru
      const tailBuf = Buffer.concat(tailChunks);
      const hasNewTrailer =
        tailBuf.length >= 20 &&
        tailBuf.subarray(tailBuf.length - 16).toString('ascii') === EMBEDDED_CONFIG_MAGIC;
      if (!hasNewTrailer) {
        try {
          const stat = fs.statSync(targetExe);
          if (stat.size >= 32) {
            const fd = fs.openSync(targetExe, 'r');
            try {
              const tail = Buffer.alloc(20);
              fs.readSync(fd, tail, 0, 20, stat.size - 20);
              if (tail.subarray(4, 20).toString('ascii') === EMBEDDED_CONFIG_MAGIC) {
                const jsonLen = tail.readUInt32LE(0);
                if (jsonLen > 0 && jsonLen <= 5 * 1024 * 1024 && jsonLen + 20 <= stat.size) {
                  const trailer = Buffer.alloc(jsonLen + 20);
                  fs.readSync(fd, trailer, 0, trailer.length, stat.size - trailer.length);
                  fs.appendFileSync(newExe, trailer);
                }
              }
            } finally {
              fs.closeSync(fd);
            }
          }
        } catch {
          // ignore trailer preservation error
        }
      }

      const escapeVbs = (s: string) => s.replace(/"/g, '""');
      const vbsPath = path.join(os.tmpdir(), `aysdesk-update-${Date.now()}.vbs`);
      const vbs = [
        'Option Explicit',
        'Dim fso, shell, targetExe, newExe, i, replaced',
        'Set fso = CreateObject("Scripting.FileSystemObject")',
        'Set shell = CreateObject("WScript.Shell")',
        `targetExe = "${escapeVbs(targetExe)}"`,
        `newExe = "${escapeVbs(newExe)}"`,
        'replaced = False',
        'For i = 1 To 30',
        '  WScript.Sleep 400',
        '  On Error Resume Next',
        '  Err.Clear',
        '  If fso.FileExists(targetExe) Then fso.DeleteFile targetExe, True',
        '  If Err.Number = 0 Then',
        '    fso.MoveFile newExe, targetExe',
        '    If Err.Number = 0 Then',
        '      replaced = True',
        '      Exit For',
        '    End If',
        '  End If',
        '  On Error GoTo 0',
        'Next',
        'On Error Resume Next',
        'If replaced Then',
        '  shell.Run """" & targetExe & """", 1, False',
        'ElseIf fso.FileExists(targetExe) Then',
        '  If fso.FileExists(newExe) Then fso.DeleteFile newExe, True',
        '  shell.Run """" & targetExe & """", 1, False',
        'End If',
        'fso.DeleteFile WScript.ScriptFullName, True',
      ].join('\r\n');

      // UTF-16 LE BOM: wscript.exe Türkçe karakterli yolları sorunsuz okur ve hiç konsol açmaz
      const vbsBuf = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(vbs, 'utf16le')]);
      fs.writeFileSync(vbsPath, vbsBuf);

      spawn('wscript.exe', ['//B', '//Nologo', vbsPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
      app.quit();
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: String(err) };
    }
  });
  ipcMain.on('ays:inject-input', (_e, evt: RemoteControlEvent) => {
    if (evt.type === 'clipboard-sync') {
      clipboard.writeText(evt.text);
      return;
    }
    if (evt.type === 'privacy-toggle') {
      togglePrivacyWindows(evt.enabled);
      return;
    }
    const physicalBounds = getPhysicalDisplayBounds(activeScreenIndex);
    if (evt.type === 'mouse-move') {
      moveRemoteCursor(evt.x, evt.y, false);
    } else if (evt.type === 'mouse-down') {
      moveRemoteCursor(evt.x, evt.y, true);
    } else if (evt.type === 'mouse-up') {
      moveRemoteCursor(evt.x, evt.y, false);
    }
    injectRemoteInput(evt, physicalBounds);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  togglePrivacyWindows(false);
  closeRemoteCursorOverlay();
  closeHostToolbar();
});

app.on('window-all-closed', () => {
  togglePrivacyWindows(false);
  closeRemoteCursorOverlay();
  closeHostToolbar();
  if (process.platform !== 'darwin') app.quit();
});
