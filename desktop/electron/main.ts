import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { app, BrowserWindow, clipboard, desktopCapturer, ipcMain, screen } from 'electron';
import type { RemoteControlEvent, ScreenInfo } from '@aysdesk/shared';
import { loadEffectiveBranding, saveUserServerSettings } from './config';
import { injectRemoteInput } from './input';

let mainWindow: BrowserWindow | null = null;
let privacyWindows: BrowserWindow[] = [];

function togglePrivacyWindows(enabled: boolean) {
  for (const w of privacyWindows) {
    if (!w.isDestroyed()) w.close();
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
    win.setIgnoreMouseEvents(true);
    win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(
        `<html><body style="margin:0;background:#000;color:#48484a;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;user-select:none"><div style="text-align:center"><div style="font-size:15px;font-weight:500">Gizlilik Modu Aktif</div><div style="font-size:11px;margin-top:6px;opacity:.6">Powered by AysDesk · Alaca Yazılım</div></div></body></html>`,
      )}`,
    );
    privacyWindows.push(win);
  }
}

function createWindow() {
  const branding = loadEffectiveBranding();

  mainWindow = new BrowserWindow({
    width: 1020,
    height: 700,
    minWidth: 800,
    minHeight: 580,
    title: `${branding.appName} — ${branding.poweredByText}`,
    backgroundColor: '#F5F5F7',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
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
  ipcMain.handle('ays:set-privacy', (_e, enabled: boolean) => {
    togglePrivacyWindows(enabled);
    return enabled;
  });
  ipcMain.handle('ays:save-file', (_e, fileName: string, dataBase64: string) => {
    const safeName = path.basename(fileName).replace(/[<>:"/\\|?*]/g, '_');
    const dir = path.join(app.getPath('downloads'), 'AysDesk');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `${Date.now()}-${safeName}`);
    fs.writeFileSync(target, Buffer.from(dataBase64, 'base64'));
    return target;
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
    injectRemoteInput(evt);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  togglePrivacyWindows(false);
  if (process.platform !== 'darwin') app.quit();
});
