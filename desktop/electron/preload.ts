import { contextBridge, ipcRenderer } from 'electron';
import type { BrandingConfig, RemoteControlEvent, ScreenInfo } from '@aysdesk/shared';

contextBridge.exposeInMainWorld('aysDesktop', {
  getBranding: (): Promise<BrandingConfig> => ipcRenderer.invoke('ays:get-branding'),
  getHostname: (): Promise<string> => ipcRenderer.invoke('ays:get-hostname'),
  saveServerSettings: (serverUrl: string, serverPublicKey: string): Promise<BrandingConfig> =>
    ipcRenderer.invoke('ays:save-server', serverUrl, serverPublicKey),
  getScreens: (): Promise<ScreenInfo[]> => ipcRenderer.invoke('ays:get-screens'),
  setActiveScreen: (index: number): Promise<void> =>
    ipcRenderer.invoke('ays:set-active-screen', index),
  focusWindow: (): Promise<void> => ipcRenderer.invoke('ays:focus-window'),
  wakeDisplay: (): Promise<void> => ipcRenderer.invoke('ays:wake-display'),
  setPrivacyScreen: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke('ays:set-privacy', enabled),
  startRemoteCursor: (label: string): Promise<void> =>
    ipcRenderer.invoke('ays:cursor-start', label),
  stopRemoteCursor: (): Promise<void> => ipcRenderer.invoke('ays:cursor-stop'),
  openHostToolbar: (peerLabel: string, controlEnabled: boolean): Promise<void> =>
    ipcRenderer.invoke('ays:toolbar-open', peerLabel, controlEnabled),
  updateHostToolbar: (controlEnabled: boolean): Promise<void> =>
    ipcRenderer.invoke('ays:toolbar-update', controlEnabled),
  closeHostToolbar: (): Promise<void> => ipcRenderer.invoke('ays:toolbar-close'),
  onHostToolbarAction: (cb: (action: 'disconnect' | 'toggle-chat' | 'toggle-control') => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, action: 'disconnect' | 'toggle-chat' | 'toggle-control') => {
      cb(action);
    };
    ipcRenderer.on('ays:host-toolbar-action', handler);
    return () => ipcRenderer.removeListener('ays:host-toolbar-action', handler);
  },
  saveReceivedFile: (fileName: string, dataBase64: string): Promise<string> =>
    ipcRenderer.invoke('ays:save-file', fileName, dataBase64),
  checkUpdate: (): Promise<{ hasUpdate: boolean; latestVersion?: string; downloadUrl?: string }> =>
    ipcRenderer.invoke('ays:check-update'),
  installUpdate: (downloadUrl: string): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('ays:install-update', downloadUrl),
  onUpdateProgress: (
    cb: (progress: { percent: number; downloadedMB: number; totalMB: number }) => void,
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      progress: { percent: number; downloadedMB: number; totalMB: number },
    ) => cb(progress);
    ipcRenderer.on('ays:update-progress', handler);
    return () => ipcRenderer.removeListener('ays:update-progress', handler);
  },
  setViewerShortcutCapture: (enabled: boolean): Promise<void> =>
    ipcRenderer.invoke('ays:viewer-shortcut-capture', enabled),
  onViewerShortcut: (cb: (name: 'alt-tab' | 'win' | 'win-d' | 'task-manager') => void): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      name: 'alt-tab' | 'win' | 'win-d' | 'task-manager',
    ) => cb(name);
    ipcRenderer.on('ays:viewer-shortcut', handler);
    return () => ipcRenderer.removeListener('ays:viewer-shortcut', handler);
  },
  injectInput: (evt: RemoteControlEvent): void => ipcRenderer.send('ays:inject-input', evt),
});
