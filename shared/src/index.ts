export interface BrandingConfig {
  appName: string;
  companyName: string;
  tagline: string;
  accentColor: string;
  logoDataUrl?: string;
  serverUrl: string;
  serverPublicKey: string;
  /** Standart AysDesk.exe açılışta güncel sunucu adresini bu URL'den otomatik çeker */
  bootstrapUrl?: string;
  /** false = Standart AysDesk.exe (Ayarlar'da sunucu/key gizli), true = Custom Exe */
  isCustomClient?: boolean;
  lockServerConfig: boolean;
  allowUnattended: boolean;
  defaultPermissions: SessionPermissions;
  ipWhitelist: string[];
  lanOnlyMode: boolean;
  /** Sabit AysDesk / Alaca Yazılım ibaresi */
  poweredByText: string;
}

export interface SessionPermissions {
  controlInput: boolean;
  clipboard: boolean;
  fileTransfer: boolean;
  audio: boolean;
  privacyScreen: boolean;
}

export interface ScreenInfo {
  id: string;
  name: string;
  index: number;
}

export interface SavedDevice {
  id: string;
  alias: string;
  password?: string;
  favorite?: boolean;
  folder?: string;
  lastConnectedAt: string;
}

export const DEFAULT_BRANDING: BrandingConfig = {
  appName: 'AysDesk',
  companyName: 'Alaca Yazılım',
  tagline: 'Hızlı, güvenli ve açık kaynaklı uzak masaüstü.',
  accentColor: '#0071E3',
  serverUrl: 'ws://localhost:8787',
  serverPublicKey: '',
  bootstrapUrl: '',
  isCustomClient: false,
  lockServerConfig: false,
  allowUnattended: true,
  defaultPermissions: {
    controlInput: true,
    clipboard: true,
    fileTransfer: true,
    audio: true,
    privacyScreen: false,
  },
  ipWhitelist: [],
  lanOnlyMode: false,
  poweredByText: 'Powered by AysDesk · Alaca Yazılım',
};

export interface PeerInfo {
  id: string;
  displayName: string;
  platform: 'windows' | 'macos' | 'linux' | 'web';
  ip: string;
  online: boolean;
  connectedAt: string;
  hasUnattendedPassword: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  event:
    | 'PEER_REGISTER'
    | 'PEER_DISCONNECT'
    | 'SESSION_REQUEST'
    | 'SESSION_ACCEPTED'
    | 'SESSION_REJECTED'
    | 'SESSION_ENDED'
    | 'IP_BLOCKED'
    | 'CUSTOM_BUILD'
    | 'ADMIN_LOGIN';
  sourceId?: string;
  targetId?: string;
  ip?: string;
  detail: string;
}

export type SignalMessage =
  | {
      type: 'register';
      preferredId?: string;
      displayName: string;
      avatarDataUrl?: string;
      appVersion?: string;
      platform: PeerInfo['platform'];
      hasUnattendedPassword?: boolean;
      unattendedPasswordHash?: string;
    }
  | {
      type: 'registered';
      id: string;
      serverPublicKey: string;
      iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
    }
  | {
      type: 'connect-request';
      targetId: string;
      requesterName: string;
      requesterAvatar?: string;
      password?: string;
      proToken?: string;
    }
  | {
      type: 'session-pending';
      sessionId: string;
      targetId: string;
      targetName: string;
      targetAvatar?: string;
      targetHasPassword: boolean;
      passwordValid?: boolean;
    }
  | {
      type: 'incoming-request';
      sessionId: string;
      fromId: string;
      requesterName: string;
      requesterAvatar?: string;
      requesterIp: string;
      passwordValid: boolean;
      verifiedProAdmin?: boolean;
    }
  | {
      type: 'submit-password';
      sessionId: string;
      targetId: string;
      password: string;
    }
  | {
      type: 'password-result';
      sessionId: string;
      valid: boolean;
      fromId?: string;
      message?: string;
    }
  | {
      type: 'pre-chat';
      sessionId: string;
      targetId: string;
      sender: string;
      text: string;
      timestamp: string;
    }
  | {
      type: 'connect-response';
      sessionId: string;
      targetId: string;
      accepted: boolean;
      reason?: string;
      permissions?: SessionPermissions;
      authenticatedByPassword?: boolean;
    }
  | {
      type: 'webrtc-offer';
      sessionId: string;
      targetId: string;
      sdp: unknown;
    }
  | {
      type: 'webrtc-answer';
      sessionId: string;
      targetId: string;
      sdp: unknown;
    }
  | {
      type: 'webrtc-ice';
      sessionId: string;
      targetId: string;
      candidate: unknown;
    }
  | {
      type: 'connect-cancel';
      targetId: string;
      sessionId?: string;
      reason?: string;
    }
  | {
      type: 'session-end';
      sessionId: string;
      targetId: string;
      reason?: string;
    }
  | {
      type: 'session-handoff-prepare';
      sessionId: string;
      handoffToken: string;
    }
  | {
      type: 'session-handoff-claim';
      sessionId: string;
      handoffToken: string;
    }
  | {
      type: 'session-handoff-reset';
      sessionId: string;
      newCallerId: string;
    }
  | {
      type: 'relay-control';
      sessionId: string;
      targetId: string;
      event: RemoteControlEvent;
    }
  | {
      type: 'relay-frame';
      sessionId: string;
      targetId: string;
      dataBase64: string;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | { type: 'pro-subscribe'; token: string }
  | { type: 'pro-unsubscribe' }
  | { type: 'pro-peer-status'; aysDeskId: string; online: boolean }
  | { type: 'pro-workspace-changed'; reason: string }
  | { type: 'sync-host-password'; sessionId: string; password: string; machineAlias?: string }
  | { type: 'update-available'; version: string; downloadUrl: string }
  | { type: 'ping' }
  | { type: 'pong' };

export type RemoteControlEvent =
  | { type: 'mouse-move'; x: number; y: number }
  | { type: 'mouse-down'; button: 'left' | 'right' | 'middle'; x: number; y: number }
  | { type: 'mouse-up'; button: 'left' | 'right' | 'middle'; x: number; y: number }
  | { type: 'mouse-wheel'; deltaX: number; deltaY: number; x?: number; y?: number }
  | { type: 'key-down'; key: string; code: string; ctrl?: boolean; alt?: boolean; shift?: boolean; meta?: boolean }
  | { type: 'key-up'; key: string; code: string }
  | { type: 'release-modifiers' }
  | { type: 'shortcut'; name: 'alt-tab' | 'win' | 'win-d' | 'task-manager' | 'ctrl-alt-del' }
  | { type: 'clipboard-sync'; text: string }
  | { type: 'clipboard-file-start'; batchId: string; fileIndex: number; fileCount: number; name: string; size: number }
  | { type: 'clipboard-file-chunk'; batchId: string; fileIndex: number; index: number; total: number; dataBase64: string }
  | { type: 'clipboard-file-end'; batchId: string; fileIndex: number }
  | { type: 'chat'; sender: string; text: string; timestamp: string }
  | { type: 'screens-list'; screens: ScreenInfo[]; activeIndex: number }
  | { type: 'switch-screen'; index: number }
  | { type: 'privacy-toggle'; enabled: boolean }
  | { type: 'cursor-owner'; owner: 'remote' | 'host' }
  | { type: 'cursor-blocked'; blocked: boolean }
  | { type: 'frame-ack'; seq: number }
  | { type: 'file-start'; transferId: string; name: string; size: number; mime: string; delivery?: 'chat' | 'direct' }
  | { type: 'file-chunk'; transferId: string; index: number; total: number; dataBase64: string }
  | { type: 'file-end'; transferId: string };

export const EMBEDDED_CONFIG_MAGIC = 'AYSDESK_CFG_V1\0\0';

export function formatAysId(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 9);
  return digits.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

/**
 * <video style="object-fit: contain"> içindeki siyah letterbox boşluklarını çıkararak
 * gerçek video içeriğinin çizildiği dikdörtgeni hesaplar ve 0..1 normalize koordinat döner.
 */
export function normalizeVideoPointer(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  videoWidth: number,
  videoHeight: number,
): { x: number; y: number } {
  if (!rect.width || !rect.height) return { x: 0, y: 0 };
  if (!videoWidth || !videoHeight) {
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  }

  const videoAspect = videoWidth / videoHeight;
  const boxAspect = rect.width / rect.height;

  let contentWidth = rect.width;
  let contentHeight = rect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (boxAspect > videoAspect) {
    // Sol ve sağda siyah boşluk (pillarbox)
    contentWidth = rect.height * videoAspect;
    offsetX = (rect.width - contentWidth) / 2;
  } else {
    // Üst ve altta siyah boşluk (letterbox — mobilde dikey ekranda sık görülür)
    contentHeight = rect.width / videoAspect;
    offsetY = (rect.height - contentHeight) / 2;
  }

  const x = (clientX - (rect.left + offsetX)) / contentWidth;
  const y = (clientY - (rect.top + offsetY)) / contentHeight;

  return {
    x: Math.max(0, Math.min(1, x)),
    y: Math.max(0, Math.min(1, y)),
  };
}

export const FRAME_CHUNK_PAYLOAD = 15 * 1024; // 15 KB -> SCTP 16KB güvenli sınırı içinde

export function packFrameChunks(frameId: number, jpeg: Uint8Array): ArrayBuffer[] {
  const total = Math.max(1, Math.ceil(jpeg.byteLength / FRAME_CHUNK_PAYLOAD));
  const packets: ArrayBuffer[] = [];
  for (let i = 0; i < total; i++) {
    const slice = jpeg.subarray(i * FRAME_CHUNK_PAYLOAD, (i + 1) * FRAME_CHUNK_PAYLOAD);
    const buf = new ArrayBuffer(8 + slice.byteLength);
    const view = new DataView(buf);
    view.setUint32(0, frameId >>> 0, true);
    view.setUint16(4, i, true);
    view.setUint16(6, total, true);
    new Uint8Array(buf, 8).set(slice);
    packets.push(buf);
  }
  return packets;
}

export class BinaryFrameAssembler {
  private currentId = -1;
  private total = 0;
  private received = 0;
  private chunks: Uint8Array[] = [];

  public reset(): void {
    this.currentId = -1;
    this.total = 0;
    this.received = 0;
    this.chunks = [];
  }

  public push(packet: ArrayBuffer): Blob | null {
    if (packet.byteLength <= 8) return null;
    const view = new DataView(packet);
    const frameId = view.getUint32(0, true);
    const index = view.getUint16(4, true);
    const total = view.getUint16(6, true);
    if (total === 0 || index >= total) return null;

    if (frameId !== this.currentId) {
      if (this.currentId !== -1 && frameId < this.currentId) return null;
      this.currentId = frameId;
      this.total = total;
      this.received = 0;
      this.chunks = new Array(total);
    }

    if (!this.chunks[index]) {
      this.chunks[index] = new Uint8Array(packet, 8);
      this.received++;
    }

    if (this.received >= this.total) {
      const parts = this.chunks.map((c) => c.slice().buffer as ArrayBuffer);
      this.reset();
      return new Blob(parts, { type: 'image/jpeg' });
    }
    return null;
  }
}
