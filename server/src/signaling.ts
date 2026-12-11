import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { Server as HttpServer } from 'node:http';
import type { AuditLogEntry, PeerInfo, SignalMessage } from '@aysdesk/shared';
import type { ServerIdentity } from './keys.js';
import { getActiveProUserFromToken } from './proStore.js';
import { isIpAllowed, isPrivateLanIp, normalizeIp, type SecuritySettings } from './security.js';

const MIN_DESKTOP_VERSION = '2.0.0';

function isOutdatedVersion(actual: string | undefined, minVersion: string): boolean {
  if (!actual) return true;
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(actual);
  const b = parse(minVersion);
  for (let i = 0; i < 3; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return false;
    if (av < bv) return true;
  }
  return false;
}

interface ConnectedPeer {
  info: PeerInfo;
  socket: WebSocket;
  unattendedPasswordHash?: string;
  avatarDataUrl?: string;
  appVersion?: string;
}

export interface ActiveSession {
  sessionId: string;
  callerId: string;
  calleeId: string;
  startedAt: string;
  accepted: boolean;
  adminProOrgId?: string;
  permissions?: SignalMessage extends infer _ ? import('@aysdesk/shared').SessionPermissions : never;
  authenticatedByPassword?: boolean;
  handoffToken?: string;
  handoffPreparedAt?: number;
}

export class AysSignalingServer {
  private wss: WebSocketServer;
  private peers = new Map<string, ConnectedPeer>();
  private socketToId = new Map<WebSocket, string>();
  private sessions = new Map<string, ActiveSession>();
  private logs: AuditLogEntry[] = [];
  private connectRateWindow = new Map<string, number[]>();
  private passwordFailCounts = new Map<string, number>();
  private proSocketToOrg = new Map<WebSocket, string>();
  private proOrgToSockets = new Map<string, Set<WebSocket>>();
  private latestRelease: { version: string; downloadUrl: string } | null = null;

  constructor(
    httpServer: HttpServer,
    private identity: ServerIdentity,
    private getSecurity: () => SecuritySettings,
    private onPeerStatusChange?: (aysDeskId: string, online: boolean) => void,
    private onSyncHostPassword?: (orgId: string, aysDeskId: string, password: string, machineAlias?: string) => void,
  ) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws', maxPayload: 4 * 1024 * 1024 });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));

    // Cloudflare / Reverse Proxy idle timeout (100sn) önlemek için 20sn'de bir heartbeat
    setInterval(() => {
      for (const client of this.wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          try {
            client.ping();
          } catch {
            // ignore
          }
        }
      }
    }, 20_000).unref();
  }

  public addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): void {
    const full: AuditLogEntry = {
      id: crypto.randomUUID().slice(0, 8),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.logs.unshift(full);
    if (this.logs.length > 250) {
      this.logs.length = 250;
    }
  }

  public getPeers(): PeerInfo[] {
    return Array.from(this.peers.values()).map((p) => p.info);
  }

  public getSessions(): ActiveSession[] {
    return Array.from(this.sessions.values());
  }

  public getLogs(): AuditLogEntry[] {
    return this.logs;
  }

  public setLatestRelease(version: string, downloadUrl: string, broadcast = true): void {
    const clean = version.replace(/^v/i, '').trim();
    if (!clean) return;
    const prev = this.latestRelease?.version;
    this.latestRelease = { version: clean, downloadUrl };
    if (broadcast && (!prev || isOutdatedVersion(prev, clean))) {
      for (const peer of this.peers.values()) {
        if (peer.info.platform !== 'web' && isOutdatedVersion(peer.appVersion, clean)) {
          this.send(peer.socket, {
            type: 'update-available',
            version: clean,
            downloadUrl,
          });
        }
      }
    }
  }

  public broadcastProPeerStatus(orgIds: string[], aysDeskId: string, online: boolean): void {
    for (const orgId of orgIds) {
      const sockets = this.proOrgToSockets.get(orgId);
      if (!sockets || sockets.size === 0) continue;
      for (const sock of Array.from(sockets)) {
        if (sock.readyState === WebSocket.OPEN) {
          this.send(sock, { type: 'pro-peer-status', aysDeskId, online });
        } else {
          sockets.delete(sock);
          this.proSocketToOrg.delete(sock);
        }
      }
    }
  }

  public broadcastProWorkspaceChanged(orgId: string, reason: string): void {
    const sockets = this.proOrgToSockets.get(orgId);
    if (!sockets || sockets.size === 0) return;
    for (const sock of Array.from(sockets)) {
      if (sock.readyState === WebSocket.OPEN) {
        this.send(sock, { type: 'pro-workspace-changed', reason });
      } else {
        sockets.delete(sock);
        this.proSocketToOrg.delete(sock);
      }
    }
  }

  private unsubscribeProSocket(ws: WebSocket): void {
    const prevOrg = this.proSocketToOrg.get(ws);
    if (!prevOrg) return;
    this.proSocketToOrg.delete(ws);
    const set = this.proOrgToSockets.get(prevOrg);
    if (set) {
      set.delete(ws);
      if (set.size === 0) this.proOrgToSockets.delete(prevOrg);
    }
  }

  public terminateSession(sessionId: string, reason = 'Oturum sonlandırıldı.'): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);
    for (const id of [session.callerId, session.calleeId]) {
      const peer = this.peers.get(id);
      if (peer) {
        this.send(peer.socket, {
          type: 'session-end',
          sessionId,
          targetId: id,
          reason,
        });
      }
    }
    this.addAuditLog({
      event: 'SESSION_ENDED',
      sourceId: session.callerId,
      targetId: session.calleeId,
      detail: `${reason} (${sessionId})`,
    });
  }

  private generateNineDigitId(preferred?: string, currentWs?: WebSocket, requesterIp?: string): string {
    const clean = (preferred || '').replace(/\D/g, '');
    if (clean.length === 9) {
      const existing = this.peers.get(clean);
      if (!existing || existing.socket === currentWs) {
        return clean;
      }
      // Yalnızca eski soket kopuksa veya aynı IP'den yeniden bağlanıyorsa ID'yi devral (ID hijacking koruması)
      const isDead = existing.socket.readyState !== WebSocket.OPEN;
      const isSameIp = Boolean(requesterIp && existing.info.ip === requesterIp);
      if (isDead || isSameIp) {
        this.socketToId.delete(existing.socket);
        this.peers.delete(clean);
        try {
          existing.socket.terminate();
        } catch {
          // ignore
        }
        return clean;
      }
      // Başka bir IP'deki aktif cihazın ID'sini devralma -> yeni rastgele ID üret
    }
    for (let i = 0; i < 50; i++) {
      const id = String(crypto.randomInt(100_000_000, 999_999_999));
      if (!this.peers.has(id)) return id;
    }
    return String(Date.now()).slice(-9);
  }

  private send(ws: WebSocket, msg: SignalMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private handleConnection(ws: WebSocket, req: IncomingMessage): void {
    const remoteIp = normalizeIp(req.socket.remoteAddress);
    const trustProxy = process.env.AYSDESK_TRUST_PROXY === 'true' || isPrivateLanIp(remoteIp);
    const forwarded = trustProxy ? (req.headers['x-forwarded-for'] as string | undefined) : undefined;
    const ip = normalizeIp(forwarded || remoteIp);
    const security = this.getSecurity();

    if (!isIpAllowed(ip, security)) {
      this.addAuditLog({
        event: 'IP_BLOCKED',
        ip,
        detail: `İzin verilmeyen IP adresi engellendi (${ip})`,
      });
      this.send(ws, {
        type: 'error',
        code: 'IP_BLOCKED',
        message: 'Bu sunucuya IP adresinizle erişim yetkiniz bulunmuyor.',
      });
      ws.close(4003, 'IP Blocked');
      return;
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as SignalMessage;
        this.handleMessage(ws, ip, msg);
      } catch {
        this.send(ws, {
          type: 'error',
          code: 'BAD_PAYLOAD',
          message: 'Geçersiz sinyal mesajı.',
        });
      }
    });

    ws.on('close', () => {
      this.unsubscribeProSocket(ws);
      const id = this.socketToId.get(ws);
      if (id) {
        this.socketToId.delete(ws);
        if (this.peers.get(id)?.socket === ws) {
          this.peers.delete(id);
          // İlgili aktif oturumları temizle
          for (const [sid, session] of this.sessions.entries()) {
            if (session.callerId === id || session.calleeId === id) {
              const otherId = session.callerId === id ? session.calleeId : session.callerId;
              const other = this.peers.get(otherId);
              if (other) {
                this.send(other.socket, {
                  type: 'session-end',
                  sessionId: sid,
                  targetId: otherId,
                  reason: 'Karşı taraf bağlantıyı kapattı.',
                });
              }
              this.sessions.delete(sid);
            }
          }
          this.addAuditLog({
            event: 'PEER_DISCONNECT',
            sourceId: id,
            ip,
            detail: `Cihaz çevrimdışı oldu (${id})`,
          });
          this.onPeerStatusChange?.(id, false);
        }
      }
    });
  }

  private handleMessage(ws: WebSocket, ip: string, msg: SignalMessage): void {
    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong' });
      return;
    }
    if (msg.type === 'pong') return;

    if (msg.type === 'pro-subscribe') {
      this.unsubscribeProSocket(ws);
      const resolved = msg.token ? getActiveProUserFromToken(msg.token) : null;
      if (resolved) {
        const orgId = resolved.organization.id;
        this.proSocketToOrg.set(ws, orgId);
        let set = this.proOrgToSockets.get(orgId);
        if (!set) {
          set = new Set();
          this.proOrgToSockets.set(orgId, set);
        }
        set.add(ws);
      }
      return;
    }
    if (msg.type === 'pro-unsubscribe') {
      this.unsubscribeProSocket(ws);
      return;
    }

    const security = this.getSecurity();

    if (msg.type === 'register') {
      const existingId = this.socketToId.get(ws);
      const id = this.generateNineDigitId(msg.preferredId, ws, ip);
      if (existingId && existingId !== id) {
        this.peers.delete(existingId);
      }
      const safeAvatar =
        typeof msg.avatarDataUrl === 'string' && msg.avatarDataUrl.startsWith('data:image/') && msg.avatarDataUrl.length <= 120_000
          ? msg.avatarDataUrl
          : undefined;
      const peer: ConnectedPeer = {
        socket: ws,
        unattendedPasswordHash: msg.hasUnattendedPassword ? msg.unattendedPasswordHash : undefined,
        avatarDataUrl: safeAvatar,
        appVersion: msg.appVersion,
        info: {
          id,
          displayName: msg.displayName || `Cihaz-${id.slice(-4)}`,
          platform: msg.platform || 'web',
          ip,
          online: true,
          connectedAt: new Date().toISOString(),
          hasUnattendedPassword: Boolean(msg.hasUnattendedPassword && msg.unattendedPasswordHash),
        },
      };
      this.peers.set(id, peer);
      this.socketToId.set(ws, id);

      const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> =
        security.turnUrls.map((url) =>
          (url.startsWith('turn:') || url.startsWith('turns:')) && security.turnUsername
            ? { urls: url, username: security.turnUsername, credential: security.turnCredential }
            : { urls: url },
        );

      this.send(ws, {
        type: 'registered',
        id,
        serverPublicKey: this.identity.publicKey,
        iceServers,
      });

      this.addAuditLog({
        event: 'PEER_REGISTER',
        sourceId: id,
        ip,
        detail: `${peer.info.displayName} (${peer.info.platform}) bağlandı.`,
      });
      this.onPeerStatusChange?.(id, true);
      if (
        peer.info.platform !== 'web' &&
        this.latestRelease &&
        isOutdatedVersion(peer.appVersion, this.latestRelease.version)
      ) {
        this.send(ws, {
          type: 'update-available',
          version: this.latestRelease.version,
          downloadUrl: this.latestRelease.downloadUrl,
        });
      }
      return;
    }

    const senderId = this.socketToId.get(ws);
    if (!senderId) {
      this.send(ws, {
        type: 'error',
        code: 'UNREGISTERED',
        message: 'Önce cihaz kaydı yapılmalıdır.',
      });
      return;
    }

    if (msg.type === 'connect-request') {
      // Rate limit: 1 dakika içinde en fazla 3 bağlantı isteği
      const now = Date.now();
      const recent = (this.connectRateWindow.get(senderId) || []).filter((ts) => now - ts < 60_000);
      if (recent.length >= 3) {
        this.connectRateWindow.set(senderId, recent);
        this.send(ws, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: '1 dakika içinde en fazla 3 bağlantı isteği gönderebilirsiniz. Lütfen biraz bekleyin.',
        });
        return;
      }
      recent.push(now);
      this.connectRateWindow.set(senderId, recent);

      const targetId = msg.targetId.replace(/\D/g, '');
      const target = this.peers.get(targetId);
      if (!target) {
        this.send(ws, {
          type: 'error',
          code: 'PEER_OFFLINE',
          message: `${targetId} numaralı cihaz çevrimdışı veya bulunamadı.`,
        });
        return;
      }
      if (targetId === senderId) {
        this.send(ws, {
          type: 'error',
          code: 'SELF_CONNECT',
          message: 'Kendi cihazınıza bağlanamazsınız.',
        });
        return;
      }
      if (target.info.platform !== 'web' && isOutdatedVersion(target.appVersion, MIN_DESKTOP_VERSION)) {
        this.send(ws, {
          type: 'error',
          code: 'OUTDATED_PEER',
          message: 'Bağlanılacak kullanıcının uygulaması güncel değil. Karşı tarafın AysDesk\'i güncellemesi gerekiyor.',
        });
        return;
      }

      const sessionId = crypto.randomUUID().slice(0, 12);
      const passwordHash = msg.password
        ? crypto.createHash('sha256').update(msg.password).digest('hex')
        : '';
      const passwordValid = Boolean(
        target.info.hasUnattendedPassword &&
          target.unattendedPasswordHash &&
          passwordHash &&
          target.unattendedPasswordHash === passwordHash,
      );

      let adminProOrgId: string | undefined;
      if (msg.proToken) {
        const resolved = getActiveProUserFromToken(msg.proToken);
        if (resolved && (resolved.user.role === 'owner' || resolved.user.role === 'admin')) {
          adminProOrgId = resolved.organization.id;
        }
      }

      this.sessions.set(sessionId, {
        sessionId,
        callerId: senderId,
        calleeId: targetId,
        startedAt: new Date().toISOString(),
        accepted: false,
        adminProOrgId,
      });

      this.addAuditLog({
        event: 'SESSION_REQUEST',
        sourceId: senderId,
        targetId,
        ip,
        detail: `${msg.requesterName || senderId} → ${targetId} bağlantı isteği gönderdi.`,
      });

      // İstek atan tarafa bekleme/oturum bilgisini (karşı tarafta şifre aktif mi?) hemen gönder
      this.send(ws, {
        type: 'session-pending',
        sessionId,
        targetId,
        targetName: target.info.displayName,
        targetAvatar: target.avatarDataUrl,
        targetHasPassword: Boolean(target.info.hasUnattendedPassword),
        passwordValid,
      });

      const senderPeer = this.peers.get(senderId);
      this.send(target.socket, {
        type: 'incoming-request',
        sessionId,
        fromId: senderId,
        requesterName: msg.requesterName || senderPeer?.info.displayName || `Kullanıcı ${senderId.slice(-4)}`,
        requesterAvatar: msg.requesterAvatar || senderPeer?.avatarDataUrl,
        requesterIp: ip,
        passwordValid,
        verifiedProAdmin: Boolean(adminProOrgId),
      });
      return;
    }

    if (msg.type === 'sync-host-password') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || !session.accepted || session.calleeId !== senderId || !session.adminProOrgId) return;
      if (msg.password && msg.password.trim()) {
        this.onSyncHostPassword?.(session.adminProOrgId, senderId, msg.password.trim(), msg.machineAlias);
      }
      return;
    }

    if (msg.type === 'submit-password') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || session.callerId !== senderId) return;
      const target = this.peers.get(session.calleeId);
      if (!target) {
        this.send(ws, { type: 'password-result', sessionId: msg.sessionId, valid: false, message: 'Hedef cihaz çevrimdışı.' });
        return;
      }
      if (!target.info.hasUnattendedPassword || !target.unattendedPasswordHash) {
        this.send(ws, {
          type: 'password-result',
          sessionId: msg.sessionId,
          valid: false,
          message: 'Karşı cihazda şifre ile bağlantı kapalı.',
        });
        return;
      }
      const failCount = this.passwordFailCounts.get(msg.sessionId) || 0;
      if (failCount >= 5) {
        this.send(ws, {
          type: 'password-result',
          sessionId: msg.sessionId,
          valid: false,
          message: 'Çok fazla hatalı şifre denemesi. Oturum için şifre girişi kilitlendi.',
        });
        return;
      }
      const hash = crypto.createHash('sha256').update(msg.password || '').digest('hex');
      const a = Buffer.from(hash, 'utf8');
      const b = Buffer.from(target.unattendedPasswordHash, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        this.passwordFailCounts.set(msg.sessionId, failCount + 1);
        this.send(ws, {
          type: 'password-result',
          sessionId: msg.sessionId,
          valid: false,
          message: 'Şifre hatalı. Tekrar deneyebilir veya onay bekleyebilirsiniz.',
        });
        return;
      }
      this.passwordFailCounts.delete(msg.sessionId);
      this.send(ws, { type: 'password-result', sessionId: msg.sessionId, valid: true });
      this.send(target.socket, {
        type: 'password-result',
        sessionId: msg.sessionId,
        valid: true,
        fromId: senderId,
      });
      return;
    }

    if (msg.type === 'pre-chat') {
      const session = this.sessions.get(msg.sessionId);
      if (!session) return;
      if (session.callerId !== senderId && session.calleeId !== senderId) return;
      const otherId = session.callerId === senderId ? session.calleeId : session.callerId;
      const other = this.peers.get(otherId);
      if (other) {
        this.send(other.socket, {
          type: 'pre-chat',
          sessionId: msg.sessionId,
          targetId: senderId,
          sender: msg.sender,
          text: msg.text.slice(0, 1000),
          timestamp: msg.timestamp,
        });
      }
      return;
    }

    if (msg.type === 'connect-response') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || session.calleeId !== senderId) return;
      const target = this.peers.get(session.callerId);
      if (!target) return;

      if (msg.accepted) {
        session.accepted = true;
        session.permissions = msg.permissions;
        session.authenticatedByPassword = Boolean(msg.authenticatedByPassword);
        this.addAuditLog({
          event: 'SESSION_ACCEPTED',
          sourceId: senderId,
          targetId: session.callerId,
          ip,
          detail: `Oturum onaylandı (${msg.sessionId}).`,
        });
      } else {
        this.sessions.delete(msg.sessionId);
        this.passwordFailCounts.delete(msg.sessionId);
        this.addAuditLog({
          event: 'SESSION_REJECTED',
          sourceId: senderId,
          targetId: session.callerId,
          ip,
          detail: `Oturum reddedildi: ${msg.reason || 'Kullanıcı reddetti'}`,
        });
      }

      this.send(target.socket, { ...msg, targetId: senderId });
      return;
    }

    if (msg.type === 'session-handoff-prepare') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || session.callerId !== senderId || !msg.handoffToken || msg.handoffToken.length < 16) return;
      session.handoffToken = msg.handoffToken;
      session.handoffPreparedAt = Date.now();
      return;
    }

    if (msg.type === 'session-handoff-claim') {
      const session = this.sessions.get(msg.sessionId);
      const expected = session?.handoffToken || '';
      const provided = msg.handoffToken || '';
      const validLen = expected.length >= 16 && expected.length === provided.length;
      const tokenMatches =
        validLen && crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(provided, 'utf8'));
      const fresh = session?.handoffPreparedAt ? Date.now() - session.handoffPreparedAt < 30_000 : false;
      if (!session || !tokenMatches || !fresh) {
        this.send(ws, {
          type: 'session-end',
          sessionId: msg.sessionId,
          targetId: session?.calleeId || '',
          reason: 'Oturum pencereye aktarılamadı.',
        });
        return;
      }

      session.handoffToken = undefined;
      session.handoffPreparedAt = undefined;
      session.callerId = senderId;

      const target = this.peers.get(session.calleeId);
      if (!target || target.socket.readyState !== WebSocket.OPEN) {
        this.sessions.delete(session.sessionId);
        this.send(ws, {
          type: 'session-end',
          sessionId: session.sessionId,
          targetId: session.calleeId,
          reason: 'Karşı cihaz çevrimdışı oldu.',
        });
        return;
      }

      if (session.accepted) {
        this.send(target.socket, {
          type: 'session-handoff-reset',
          sessionId: session.sessionId,
          newCallerId: senderId,
        });
        this.send(ws, {
          type: 'connect-response',
          sessionId: session.sessionId,
          targetId: session.calleeId,
          accepted: true,
          permissions: session.permissions,
          authenticatedByPassword: session.authenticatedByPassword,
        });
      } else {
        this.send(ws, {
          type: 'session-pending',
          sessionId: session.sessionId,
          targetId: session.calleeId,
          targetName: target.info.displayName,
          targetAvatar: target.avatarDataUrl,
          targetHasPassword: Boolean(target.info.hasUnattendedPassword),
          passwordValid: false,
        });
      }
      return;
    }

    if (msg.type === 'relay-control' || msg.type === 'relay-frame') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || !session.accepted) return;
      if (session.callerId !== senderId && session.calleeId !== senderId) return;
      const otherId = session.callerId === senderId ? session.calleeId : session.callerId;
      const target = this.peers.get(otherId);
      if (target && target.socket.readyState === WebSocket.OPEN) {
        // Relay karelerinde yavaş istemciyi boğmamak için backpressure kontrolü
        if (msg.type === 'relay-frame' && target.socket.bufferedAmount > 1_500_000) return;
        this.send(target.socket, { ...msg, targetId: senderId });
      }
      return;
    }

    if (msg.type === 'webrtc-offer' || msg.type === 'webrtc-answer' || msg.type === 'webrtc-ice') {
      const session = this.sessions.get(msg.sessionId);
      if (!session || !session.accepted) return;
      if (session.callerId !== senderId && session.calleeId !== senderId) return;
      const resolvedTargetId = session.callerId === senderId ? session.calleeId : session.callerId;
      const target = this.peers.get(resolvedTargetId);
      if (target) {
        this.send(target.socket, { ...msg, targetId: senderId });
      }
      return;
    }

    if (msg.type === 'connect-cancel') {
      const targetId = msg.targetId.replace(/\D/g, '');
      let cancelledSessionId = msg.sessionId || '';
      for (const [sid, session] of this.sessions.entries()) {
        if (!session.accepted && session.callerId === senderId && session.calleeId === targetId) {
          this.sessions.delete(sid);
          cancelledSessionId = sid;
        }
      }
      const target = this.peers.get(targetId);
      if (target) {
        this.send(target.socket, {
          type: 'connect-cancel',
          sessionId: cancelledSessionId,
          targetId: senderId,
          reason: msg.reason || 'Karşı taraf bağlantı isteğini iptal etti.',
        });
      }
      this.addAuditLog({
        event: 'SESSION_REJECTED',
        sourceId: senderId,
        targetId,
        ip,
        detail: `Bağlantı isteği iptal edildi (${cancelledSessionId || targetId}).`,
      });
      return;
    }

    if (msg.type === 'session-end') {
      const session = this.sessions.get(msg.sessionId);
      if (!session) return;
      if (session.callerId !== senderId && session.calleeId !== senderId) return;
      const resolvedTargetId = session.callerId === senderId ? session.calleeId : session.callerId;
      this.sessions.delete(msg.sessionId);
      this.passwordFailCounts.delete(msg.sessionId);
      const target = this.peers.get(resolvedTargetId);
      if (target) {
        this.send(target.socket, { ...msg, targetId: senderId });
      }
      this.addAuditLog({
        event: 'SESSION_ENDED',
        sourceId: senderId,
        targetId: resolvedTargetId,
        ip,
        detail: `Oturum sonlandırıldı (${msg.sessionId}).`,
      });
    }
  }
}
