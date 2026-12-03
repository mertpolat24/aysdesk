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
  saveReceivedFile: (fileName: string, dataBase64: string): Promise<string> =>
    ipcRenderer.invoke('ays:save-file', fileName, dataBase64),
  checkUpdate: (): Promise<{ hasUpdate: boolean; latestVersion?: string; downloadUrl?: string }> =>
    ipcRenderer.invoke('ays:check-update'),
  installUpdate: (downloadUrl: string): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('ays:install-update', downloadUrl),
  injectInput: (evt: RemoteControlEvent): void => ipcRenderer.send('ays:inject-input', evt),
});
