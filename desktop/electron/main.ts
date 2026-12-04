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
  wakeDisplay,
  type DisplayBounds,
} from './input';

let mainWindow: BrowserWindow | null = null;
let privacyWindows: BrowserWindow[] = [];
let cursorWindow: BrowserWindow | null = null;
let activeScreenIndex = 0;
let currentCursorLabel = 'Uzak Kullanıcı';
let powerBlockerId: number | null = null;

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
    webPreferences: { contextIsolation: true },
  });
  cursorWindow.setAlwaysOnTop(true, 'screen-saver');
  cursorWindow.setIgnoreMouseEvents(true);

  const html = `<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent;pointer-events:none;user-select:none">
    <div id="cur" style="position:fixed;left:-200px;top:-200px;display:flex;align-items:flex-start;gap:4px;will-change:transform;transition:transform 22ms linear">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" style="filter:drop-shadow(0 2px 5px rgba(0,0,0,.45))">
        <path d="M4 2.5L20.5 11.5L13 13.8L9.8 21L4 2.5Z" fill="#0A84FF" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
      <div style="margin-top:14px;margin-left:-4px;background:rgba(10,132,255,0.92);color:#fff;font-family:-apple-system,Segoe UI,sans-serif;font-size:10.5px;font-weight:500;letter-spacing:.01em;padding:2px 8px;border-radius:999px;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.35)">${safeLabel}</div>
    </div>
    <script>
      window.__moveCursor = (x, y, clicking) => {
        const el = document.getElementById('cur');
        if (!el) return;
        el.style.left = '0px';
        el.style.top = '0px';
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + (clicking ? 0.88 : 1) + ')';
      };
    </script>
  </body></html>`;

  cursorWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function moveRemoteCursor(normX: number, normY: number, clicking = false) {
  if (!cursorWindow || cursorWindow.isDestroyed()) return;
  const bounds = cursorWindow.getBounds();
  const px = Math.round(normX * bounds.width);
  const py = Math.round(normY * bounds.height);
  cursorWindow.webContents.executeJavaScript(`window.__moveCursor(${px},${py},${clicking})`).catch(() => {});
}

function closeRemoteCursorOverlay() {
  if (cursorWindow && !cursorWindow.isDestroyed()) {
    cursorWindow.destroy();
  }
  cursorWindow = null;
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

  mainWindow = new BrowserWindow({
    width: 1020,
    height: 700,
    minWidth: 800,
    minHeight: 580,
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

  mainWindow.on('close', () => {
    closeRemoteCursorOverlay();
    togglePrivacyWindows(false);
  });

  mainWindow.on('closed', () => {
    closeRemoteCursorOverlay();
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
  ipcMain.handle('ays:install-update', async (_e, downloadUrl: string) => {
    const targetExe = process.env.PORTABLE_EXECUTABLE_FILE;
    if (!targetExe || !fs.existsSync(targetExe)) {
      return { ok: false, reason: 'Otomatik güncelleme yalnızca kurulumsuz AysDesk.exe üzerinde çalışır.' };
    }
    try {
      const res = await fetch(downloadUrl, { headers: { 'User-Agent': 'AysDesk-Updater' } });
      if (!res.ok) return { ok: false, reason: 'Güncelleme dosyası indirilemedi.' };
      let buf = Buffer.from(await res.arrayBuffer());

      // Mevcut .exe içindeki gömülü yapılandırmayı (trailer) yeni .exe'de yoksa koru
      const hasNewTrailer =
        buf.length >= 20 && buf.subarray(buf.length - 16).toString('ascii') === EMBEDDED_CONFIG_MAGIC;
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
                  buf = Buffer.concat([buf, trailer]);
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

      const newExe = `${targetExe}.new`;
      fs.writeFileSync(newExe, buf);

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
    const bounds = getDisplayBounds(activeScreenIndex);
    if (evt.type === 'mouse-move') {
      moveRemoteCursor(evt.x, evt.y, false);
    } else if (evt.type === 'mouse-down') {
      moveRemoteCursor(evt.x, evt.y, true);
    } else if (evt.type === 'mouse-up') {
      moveRemoteCursor(evt.x, evt.y, false);
    }
    injectRemoteInput(evt, bounds);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  togglePrivacyWindows(false);
  closeRemoteCursorOverlay();
});

app.on('window-all-closed', () => {
  togglePrivacyWindows(false);
  closeRemoteCursorOverlay();
  if (process.platform !== 'darwin') app.quit();
});
