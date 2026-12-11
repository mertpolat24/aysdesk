import type { Express, NextFunction, Request, Response } from 'express';
import {
  authenticateProUser,
  createOrganizationUser,
  createProEnrollLink,
  decryptSecret,
  deleteOrganizationDevice,
  deleteOrganizationFolder,
  deleteOrganizationUser,
  deleteProEnrollLink,
  ensureBootstrapOrganization,
  ensureFolder,
  findOrganizationByApiKey,
  findOrganizationDeviceByAysDeskId,
  findOrganizationEnrollLinkByCode,
  findOrganizationIdsByAysDeskId,
  getActiveProUserFromToken,
  getOrganizationById,
  getValidProEnrollLink,
  listOrganizationDevices,
  listOrganizationEnrollLinks,
  listOrganizationFolders,
  listOrganizationUsers,
  markProEnrollLinkUsed,
  normalizeAysId,
  signProToken,
  updateOrganizationDevice,
  updateOrganizationIntegration,
  updateOrganizationUser,
  upsertOrganizationDevice,
  verifyPassword,
  type ProOrganization,
  type ProUser,
  type ProUserRole,
} from './proStore.js';
import { validateWebhookUrl } from './security.js';

async function postWebhookWithRetry(
  url: string,
  headers: Record<string, string>,
  payload: unknown,
  timeoutMs = 8000,
  maxAttempts = 2,
): Promise<globalThis.Response | null> {
  const check = validateWebhookUrl(url);
  if (!check.ok) {
    console.warn(`[AysDesk Webhook] Engellendi (${url}): ${check.error}`);
    return null;
  }
  const body = JSON.stringify(payload);
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok || (resp.status < 500 && resp.status !== 429) || attempt === maxAttempts) {
        if (!resp.ok) {
          console.warn(`[AysDesk Webhook] Hata (${url}): HTTP ${resp.status}`);
        }
        return resp;
      }
    } catch (err) {
      clearTimeout(timer);
      if (attempt === maxAttempts) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[AysDesk Webhook] Teslimat başarısız (${url}): ${msg}`);
        return null;
      }
    }
    await new Promise((r) => setTimeout(r, 400 * attempt));
  }
  return null;
}

interface AuthedProRequest extends Request {
  proUser?: ProUser;
  proOrg?: ProOrganization;
}

interface IntegrationRequest extends Request {
  integrationOrg?: ProOrganization;
}

export interface ProRoutesDeps {
  getOnlinePeerIds: () => Set<string>;
  getPublicOrigin: (req: Request) => string;
  broadcastProPeerStatus?: (orgIds: string[], aysDeskId: string, online: boolean) => void;
  broadcastProWorkspaceChanged?: (orgId: string, reason: string) => void;
}

function sanitizeUser(u: ProUser) {
  return {
    id: u.id,
    organizationId: u.organizationId,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt || null,
  };
}

export interface ProRealtimeHub {
  notifyPeerStatus: (aysDeskId: string, online: boolean) => void;
  syncHostPasswordToOrg: (orgId: string, aysDeskId: string, password: string, machineAlias?: string) => Promise<void>;
}

export function registerProAndIntegrationRoutes(app: Express, deps: ProRoutesDeps): ProRealtimeHub {
  const { organization, createdBootstrap } = ensureBootstrapOrganization();
  if (createdBootstrap) {
    console.log(`  [AysDesk Pro] İlk organizasyon oluşturuldu: ${organization.name} (bilgiler data/bootstrap-owner.txt içinde)`);
  }

  // Sıfır-polling gerçek zamanlı SSE kanalı (organizasyon bazlı)
  const sseClients = new Map<string, Set<Response>>();
  const pushOrgEvent = (orgId: string, event: string, payload: unknown): void => {
    if (event === 'workspace-changed') {
      const reason = String((payload as { reason?: string })?.reason || 'change');
      deps.broadcastProWorkspaceChanged?.(orgId, reason);
    }
    const set = sseClients.get(orgId);
    if (!set || set.size === 0) return;
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(set)) {
      try {
        res.write(frame);
      } catch {
        set.delete(res);
      }
    }
  };

  setInterval(() => {
    for (const set of sseClients.values()) {
      for (const res of Array.from(set)) {
        try {
          res.write(': ping\n\n');
        } catch {
          set.delete(res);
        }
      }
    }
  }, 25_000).unref();

  app.get('/api/pro/events', (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const token =
      (authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '') ||
      String(req.query.token || '').trim();
    const resolved = token ? getActiveProUserFromToken(token) : null;
    if (!resolved) {
      res.status(401).json({ error: 'Oturum geçersiz.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const orgId = resolved.organization.id;
    let set = sseClients.get(orgId);
    if (!set) {
      set = new Set();
      sseClients.set(orgId, set);
    }
    set.add(res);

    req.on('close', () => {
      set?.delete(res);
      if (set && set.size === 0) sseClients.delete(orgId);
    });
  });

  const requireProAuth = (req: AuthedProRequest, res: Response, next: NextFunction) => {
    const auth = String(req.headers.authorization || '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Oturum gerekli.' });
      return;
    }
    const resolved = getActiveProUserFromToken(token);
    if (!resolved) {
      res.status(401).json({ error: 'Oturum geçersiz veya süresi dolmuş.' });
      return;
    }
    req.proUser = resolved.user;
    req.proOrg = resolved.organization;
    next();
  };

  const requireAdmin = (req: AuthedProRequest, res: Response, next: NextFunction) => {
    if (!req.proUser || (req.proUser.role !== 'owner' && req.proUser.role !== 'admin')) {
      res.status(403).json({ error: 'Bu işlem için yönetici yetkisi gerekir.' });
      return;
    }
    next();
  };

  const requireIntegrationKey = (req: IntegrationRequest, res: Response, next: NextFunction) => {
    const key = String(req.headers['x-aysdesk-key'] || '').trim();
    const org = findOrganizationByApiKey(key);
    if (!org) {
      res.status(401).json({ error: 'Geçersiz AysDesk API anahtarı (X-AysDesk-Key).' });
      return;
    }
    req.integrationOrg = org;
    next();
  };

  // =========================================================================
  // AYSDESK PROFESSIONAL AUTH & WORKSPACE API
  // =========================================================================

  app.post('/api/pro/auth/login', (req, res) => {
    const body = req.body as { email?: string; password?: string };
    if (!body?.email || !body?.password) {
      res.status(400).json({ error: 'E-posta ve şifre zorunludur.' });
      return;
    }
    const authed = authenticateProUser(body.email, body.password);
    if (!authed) {
      res.status(401).json({ error: 'E-posta veya şifre hatalı, ya da hesabınız pasif.' });
      return;
    }
    const token = signProToken(authed.user);
    res.json({
      token,
      user: sanitizeUser(authed.user),
      organization: {
        id: authed.organization.id,
        name: authed.organization.name,
        slug: authed.organization.slug,
      },
    });
  });

  app.get('/api/pro/me', requireProAuth, (req: AuthedProRequest, res) => {
    res.json({
      user: sanitizeUser(req.proUser!),
      organization: {
        id: req.proOrg!.id,
        name: req.proOrg!.name,
        slug: req.proOrg!.slug,
      },
    });
  });

  app.post('/api/pro/auth/change-password', requireProAuth, (req: AuthedProRequest, res) => {
    const body = req.body as { currentPassword?: string; newPassword?: string };
    if (!body?.currentPassword || !body?.newPassword || body.newPassword.length < 6) {
      res.status(400).json({ error: 'Mevcut şifre ve en az 6 karakterli yeni şifre zorunludur.' });
      return;
    }
    if (!verifyPassword(body.currentPassword, req.proUser!.passwordHash)) {
      res.status(400).json({ error: 'Mevcut şifre hatalı.' });
      return;
    }
    const updated = updateOrganizationUser(req.proOrg!.id, req.proUser!.id, {
      password: body.newPassword,
    });
    if (!updated) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }
    const token = signProToken(updated);
    res.json({ ok: true, token });
  });

  app.get('/api/pro/workspace', requireProAuth, (req: AuthedProRequest, res) => {
    const orgId = req.proOrg!.id;
    const isAdmin = req.proUser!.role === 'owner' || req.proUser!.role === 'admin';
    const onlineSet = deps.getOnlinePeerIds();
    const folders = listOrganizationFolders(orgId);
    const devices = listOrganizationDevices(orgId);
    const origin = deps.getPublicOrigin(req);

    const devicesByFolder = new Map<string, typeof devices>();
    for (const d of devices) {
      const list = devicesByFolder.get(d.folderId) || [];
      list.push(d);
      devicesByFolder.set(d.folderId, list);
    }

    const folderItems = folders.map((f) => {
      const folderDevices = (devicesByFolder.get(f.id) || [])
        .sort((a, b) => a.machineAlias.localeCompare(b.machineAlias, 'tr'))
        .map((d) => ({
          id: d.id,
          folderId: d.folderId,
          aysDeskId: d.aysDeskId,
          machineAlias: d.machineAlias,
          machineName: d.machineName || null,
          windowsUser: d.windowsUser || null,
          appVersion: d.appVersion || null,
          hasPassword: Boolean(d.encryptedPassword),
          unattendedPassword: isAdmin ? decryptSecret(d.encryptedPassword) || null : null,
          notes: d.notes || null,
          online: onlineSet.has(d.aysDeskId),
          lastEnrolledAt: d.lastEnrolledAt || null,
          lastConnectedAt: d.lastConnectedAt || null,
        }));
      return {
        id: f.id,
        parentId: f.parentId || null,
        name: f.name,
        externalId: f.externalId || null,
        externalCode: f.externalCode || null,
        devices: folderDevices,
      };
    });

    const recentLinks = listOrganizationEnrollLinks(orgId, 25).map((l) => ({
      code: l.code,
      folderId: l.folderId,
      customerName: l.customerName,
      machineAlias: l.machineAlias,
      downloadUrl: `${origin}/d/${l.code}`,
      expiresAt: l.expiresAt,
      usedAt: l.usedAt || null,
      enrolledAysDeskId: l.enrolledAysDeskId || null,
      createdAt: l.createdAt,
    }));

    res.json({
      organization: {
        id: req.proOrg!.id,
        name: req.proOrg!.name,
        slug: req.proOrg!.slug,
      },
      folders: folderItems,
      recentLinks,
    });
  });

  app.post('/api/pro/folders', requireProAuth, (req: AuthedProRequest, res) => {
    const body = req.body as { name?: string; parentId?: string | null; externalCode?: string };
    if (!body?.name?.trim()) {
      res.status(400).json({ error: 'Klasör / müşteri adı zorunludur.' });
      return;
    }
    const folder = ensureFolder({
      organizationId: req.proOrg!.id,
      name: body.name,
      parentId: body.parentId || null,
      externalCode: body.externalCode,
    });
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'folder' });
    res.json(folder);
  });

  app.delete('/api/pro/folders/:id', requireProAuth, (req: AuthedProRequest, res) => {
    const ok = deleteOrganizationFolder(req.proOrg!.id, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Klasör bulunamadı.' });
      return;
    }
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'folder' });
    res.json({ ok: true });
  });

  app.post('/api/pro/devices', requireProAuth, (req: AuthedProRequest, res) => {
    const body = req.body as {
      folderId?: string;
      folderName?: string;
      aysDeskId?: string;
      machineAlias?: string;
      unattendedPassword?: string;
      notes?: string;
    };
    const norm = normalizeAysId(body?.aysDeskId || '');
    if (norm.length !== 9) {
      res.status(400).json({ error: '9 haneli geçerli AysDesk kodu giriniz.' });
      return;
    }
    let folderId = body.folderId || '';
    if (!folderId) {
      const f = ensureFolder({
        organizationId: req.proOrg!.id,
        name: body.folderName || 'Genel',
      });
      folderId = f.id;
    }
    const dev = upsertOrganizationDevice({
      organizationId: req.proOrg!.id,
      folderId,
      aysDeskId: norm,
      machineAlias: body.machineAlias || norm,
      unattendedPassword: body.unattendedPassword,
      notes: body.notes,
    });
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'device' });
    res.json(dev);
  });

  app.patch('/api/pro/devices/:id', requireProAuth, (req: AuthedProRequest, res) => {
    const isAdmin = req.proUser!.role === 'owner' || req.proUser!.role === 'admin';
    const body = req.body as {
      folderId?: string;
      aysDeskId?: string;
      machineAlias?: string;
      unattendedPassword?: string;
      updatePassword?: boolean;
      notes?: string;
    };
    const updated = updateOrganizationDevice(req.proOrg!.id, String(req.params.id || ''), {
      folderId: body?.folderId,
      aysDeskId: body?.aysDeskId,
      machineAlias: body?.machineAlias,
      notes: body?.notes,
      unattendedPassword: isAdmin ? body?.unattendedPassword : undefined,
      updatePassword: isAdmin ? Boolean(body?.updatePassword) : false,
    });
    if (!updated) {
      res.status(404).json({ error: 'Cihaz bulunamadı.' });
      return;
    }
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'device' });
    res.json({
      id: updated.id,
      folderId: updated.folderId,
      aysDeskId: updated.aysDeskId,
      machineAlias: updated.machineAlias,
      hasPassword: Boolean(updated.encryptedPassword),
      unattendedPassword: isAdmin ? decryptSecret(updated.encryptedPassword) || null : null,
      notes: updated.notes || null,
    });
  });

  app.delete('/api/pro/devices/:id', requireProAuth, (req: AuthedProRequest, res) => {
    const ok = deleteOrganizationDevice(req.proOrg!.id, String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Cihaz bulunamadı.' });
      return;
    }
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'device' });
    res.json({ ok: true });
  });

  app.post('/api/pro/enroll-links', requireProAuth, (req: AuthedProRequest, res) => {
    const body = req.body as {
      folderId?: string;
      customerName?: string;
      machineAlias?: string;
      presetPassword?: string;
      expiresInHours?: number;
    };
    if (!body?.machineAlias?.trim()) {
      res.status(400).json({ error: 'Makine adı zorunludur.' });
      return;
    }
    const folders = listOrganizationFolders(req.proOrg!.id);
    let folder = body.folderId ? folders.find((f) => f.id === body.folderId) : undefined;
    if (!folder) {
      folder = ensureFolder({
        organizationId: req.proOrg!.id,
        name: body.customerName?.trim() || 'Genel',
      });
    }
    const link = createProEnrollLink({
      organizationId: req.proOrg!.id,
      folderId: folder.id,
      customerName: folder.name,
      machineAlias: body.machineAlias,
      presetPassword: body.presetPassword,
      callbackUrl: req.proOrg!.webhookUrl || undefined,
      callbackSecret: req.proOrg!.webhookSecret || undefined,
      expiresInHours: body.expiresInHours,
    });
    const origin = deps.getPublicOrigin(req);
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'link' });
    res.json({
      code: link.code,
      folderId: link.folderId,
      customerName: link.customerName,
      machineAlias: link.machineAlias,
      downloadUrl: `${origin}/d/${link.code}`,
      expiresAt: link.expiresAt,
    });
  });

  app.delete('/api/pro/enroll-links/:code', requireProAuth, (req: AuthedProRequest, res) => {
    const ok = deleteProEnrollLink(req.proOrg!.id, String(req.params.code || ''));
    if (!ok) {
      res.status(404).json({ error: 'İndirme linki bulunamadı.' });
      return;
    }
    pushOrgEvent(req.proOrg!.id, 'workspace-changed', { reason: 'link' });
    res.json({ ok: true });
  });

  // Ekip / Kullanıcı Yönetimi (Admin & Owner)
  app.get('/api/pro/users', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const users = listOrganizationUsers(req.proOrg!.id).map(sanitizeUser);
    res.json({ users });
  });

  app.post('/api/pro/users', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const body = req.body as {
      email?: string;
      fullName?: string;
      password?: string;
      role?: ProUserRole;
    };
    if (!body?.email?.trim() || !body?.password || body.password.length < 6) {
      res.status(400).json({ error: 'Geçerli e-posta ve en az 6 karakterli şifre zorunludur.' });
      return;
    }
    try {
      const created = createOrganizationUser({
        organizationId: req.proOrg!.id,
        email: body.email,
        fullName: body.fullName || body.email,
        password: body.password,
        role: body.role || 'agent',
      });
      res.json({ user: sanitizeUser(created) });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Kullanıcı oluşturulamadı.' });
    }
  });

  app.patch('/api/pro/users/:id', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const body = req.body as {
      fullName?: string;
      role?: ProUserRole;
      isActive?: boolean;
      password?: string;
    };
    const updated = updateOrganizationUser(req.proOrg!.id, String(req.params.id || ''), body || {});
    if (!updated) {
      res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
      return;
    }
    res.json({ user: sanitizeUser(updated) });
  });

  app.delete('/api/pro/users/:id', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const ok = deleteOrganizationUser(req.proOrg!.id, String(req.params.id || ''));
    if (!ok) {
      res.status(400).json({ error: 'Kullanıcı silinemedi (sahip hesap silinemez).' });
      return;
    }
    res.json({ ok: true });
  });

  // Organizasyon Entegrasyon Ayarları (API Key & Webhook)
  app.get('/api/pro/org/integration', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const org = getOrganizationById(req.proOrg!.id)!;
    res.json({
      organizationId: org.id,
      name: org.name,
      apiKey: org.apiKey,
      webhookUrl: org.webhookUrl,
      webhookSecret: org.webhookSecret,
    });
  });

  app.patch('/api/pro/org/integration', requireProAuth, requireAdmin, (req: AuthedProRequest, res) => {
    const body = req.body as { name?: string; webhookUrl?: string; webhookSecret?: string; rotateApiKey?: boolean };
    if (typeof body?.webhookUrl === 'string' && body.webhookUrl.trim()) {
      const check = validateWebhookUrl(body.webhookUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error || 'Geçersiz Webhook URL.' });
        return;
      }
    }
    const updated = updateOrganizationIntegration(req.proOrg!.id, body || {});
    if (!updated) {
      res.status(404).json({ error: 'Organizasyon bulunamadı.' });
      return;
    }
    res.json({
      organizationId: updated.id,
      name: updated.name,
      apiKey: updated.apiKey,
      webhookUrl: updated.webhookUrl,
      webhookSecret: updated.webhookSecret,
    });
  });

  app.post('/api/pro/org/integration/test', requireProAuth, requireAdmin, async (req: AuthedProRequest, res) => {
    const org = getOrganizationById(req.proOrg!.id)!;
    const body = req.body as { webhookUrl?: string; webhookSecret?: string };
    const targetUrl = (body?.webhookUrl ?? org.webhookUrl ?? '').trim();
    const secret = (body?.webhookSecret ?? org.webhookSecret ?? org.apiKey ?? '').trim();

    if (!targetUrl) {
      res.status(400).json({ ok: false, message: 'Test etmek için önce geçerli bir Webhook URL girin.' });
      return;
    }
    const urlCheck = validateWebhookUrl(targetUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ ok: false, message: urlCheck.error || 'Geçersiz Webhook URL.' });
      return;
    }

    const started = Date.now();
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (secret) {
        headers['X-AysDesk-Integration-Key'] = secret;
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({ ping: true }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const latencyMs = Date.now() - started;
      const text = await upstream.text();
      let parsedMsg = '';
      try {
        const j = JSON.parse(text) as { message?: string; error?: string };
        parsedMsg = j.message || j.error || '';
      } catch {
        parsedMsg = text.slice(0, 180);
      }

      if (upstream.ok) {
        res.json({
          ok: true,
          status: upstream.status,
          latencyMs,
          message: parsedMsg || `Bağlantı başarılı (HTTP ${upstream.status}, ${latencyMs} ms).`,
        });
      } else {
        res.json({
          ok: false,
          status: upstream.status,
          latencyMs,
          message: parsedMsg || `Hedef sunucu hata döndü (HTTP ${upstream.status}).`,
        });
      }
    } catch (err) {
      const latencyMs = Date.now() - started;
      res.json({
        ok: false,
        status: 0,
        latencyMs,
        message:
          err instanceof Error && err.name === 'AbortError'
            ? 'Bağlantı zaman aşımına uğradı (8 sn).'
            : 'Webhook adresine ulaşılamadı. Adresin sunucudan erişilebilir olduğunu kontrol edin.',
      });
    }
  });

  // =========================================================================
  // STANDART PUBLIC ENTEGRASYON API (ERP / CRM AGNOSTİK — X-AysDesk-Key)
  // =========================================================================

  const handleCreateIntegrationEnrollLink = (req: IntegrationRequest, res: Response) => {
    const org = req.integrationOrg!;
    const body = req.body as {
      code?: string;
      externalFolderId?: string;
      folderName?: string;
      externalFolderCode?: string;
      customerName?: string;
      machineAlias?: string;
      presetPassword?: string;
      callbackUrl?: string;
      callbackSecret?: string;
      expiresAt?: string;
      expiresInHours?: number;
    };
    const folderName = (body?.folderName || body?.customerName || '').trim();
    if (!folderName) {
      res.status(400).json({ error: 'folderName (veya customerName) zorunludur.' });
      return;
    }
    if (typeof body?.callbackUrl === 'string' && body.callbackUrl.trim()) {
      const check = validateWebhookUrl(body.callbackUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error || 'Geçersiz callbackUrl.' });
        return;
      }
    }
    const folder = ensureFolder({
      organizationId: org.id,
      name: folderName,
      externalId: body.externalFolderId,
      externalCode: body.externalFolderCode,
    });
    const link = createProEnrollLink({
      organizationId: org.id,
      folderId: folder.id,
      customerName: folder.name,
      machineAlias: body.machineAlias || 'Makine',
      code: body.code,
      presetPassword: body.presetPassword,
      callbackUrl: body.callbackUrl || org.webhookUrl || undefined,
      callbackSecret: body.callbackSecret || org.webhookSecret || org.apiKey,
      expiresAt: body.expiresAt,
      expiresInHours: body.expiresInHours,
    });
    const origin = deps.getPublicOrigin(req);
    const downloadUrl = `${origin}/d/${link.code}`;
    pushOrgEvent(org.id, 'workspace-changed', { reason: 'link' });
    res.json({
      code: link.code,
      folderId: folder.id,
      customerName: link.customerName,
      machineAlias: link.machineAlias,
      expiresAt: link.expiresAt,
      downloadUrl,
      downloadPageUrl: downloadUrl,
      directDownloadUrl: `${origin}/api/download/enrolled/${link.code}`,
    });
  };

  app.post('/api/v1/integration/enroll-links', requireIntegrationKey, handleCreateIntegrationEnrollLink);
  app.post('/api/integration/enroll-links', requireIntegrationKey, handleCreateIntegrationEnrollLink);

  app.post('/api/v1/integration/devices/upsert', requireIntegrationKey, (req: IntegrationRequest, res) => {
    const org = req.integrationOrg!;
    const body = req.body as {
      externalFolderId?: string;
      folderName?: string;
      externalFolderCode?: string;
      aysDeskId?: string;
      machineAlias?: string;
      unattendedPassword?: string;
      notes?: string;
    };
    const norm = normalizeAysId(body?.aysDeskId || '');
    if (norm.length !== 9) {
      res.status(400).json({ error: '9 haneli aysDeskId zorunludur.' });
      return;
    }
    const folder = ensureFolder({
      organizationId: org.id,
      name: body.folderName || 'Genel',
      externalId: body.externalFolderId,
      externalCode: body.externalFolderCode,
    });
    const device = upsertOrganizationDevice({
      organizationId: org.id,
      folderId: folder.id,
      aysDeskId: norm,
      machineAlias: body.machineAlias || norm,
      unattendedPassword: body.unattendedPassword,
      notes: body.notes,
    });
    pushOrgEvent(org.id, 'workspace-changed', { reason: 'device' });
    res.json({ ok: true, id: device.id, folderId: folder.id, aysDeskId: device.aysDeskId });
  });

  app.delete('/api/v1/integration/devices/:aysDeskId', requireIntegrationKey, (req: IntegrationRequest, res) => {
    const deleted = deleteOrganizationDevice(req.integrationOrg!.id, String(req.params.aysDeskId || ''));
    if (deleted) pushOrgEvent(req.integrationOrg!.id, 'workspace-changed', { reason: 'device' });
    res.json({ ok: true, deleted });
  });

  app.delete('/api/v1/integration/enroll-links/:code', requireIntegrationKey, (req: IntegrationRequest, res) => {
    const deleted = deleteProEnrollLink(req.integrationOrg!.id, String(req.params.code || ''));
    if (deleted) pushOrgEvent(req.integrationOrg!.id, 'workspace-changed', { reason: 'link' });
    res.json({ ok: true, deleted });
  });

  app.get('/api/v1/integration/enroll-links/:code', requireIntegrationKey, (req: IntegrationRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const link = findOrganizationEnrollLinkByCode(req.integrationOrg!.id, code);
    if (!link) {
      res.status(404).json({ found: false });
      return;
    }
    const devices = listOrganizationDevices(req.integrationOrg!.id);
    const device = link.enrolledAysDeskId
      ? devices.find((d) => d.aysDeskId === link.enrolledAysDeskId)
      : undefined;
    res.json({
      found: true,
      code: link.code,
      usedAt: link.usedAt || null,
      enrolledAysDeskId: link.enrolledAysDeskId || null,
      machineAlias: device?.machineAlias || link.machineAlias,
      machineName: device?.machineName || null,
      windowsUser: device?.windowsUser || null,
      appVersion: device?.appVersion || null,
    });
  });

  const handlePeersStatus = (req: IntegrationRequest, res: Response) => {
    const ids = Array.isArray((req.body as { ids?: unknown })?.ids)
      ? (req.body as { ids: unknown[] }).ids.map((x) => normalizeAysId(String(x || ''))).filter(Boolean)
      : [];
    const onlineSet = deps.getOnlinePeerIds();
    const statuses: Record<string, boolean> = {};
    for (const id of ids) {
      statuses[id] = onlineSet.has(id);
    }
    res.json({ online: statuses, statuses });
  };

  app.post('/api/v1/integration/peers-status', requireIntegrationKey, handlePeersStatus);
  app.post('/api/integration/peers-status', requireIntegrationKey, handlePeersStatus);

  // Müşteri AysDesk-<CODE>.exe'yi açtığında çağrılır:
  // 1) Önce AysDesk Pro veritabanına kaydeder (ERP kapalı olsa bile çalışır!)
  // 2) Ardından tanımlı webhookUrl/callbackUrl varsa standart webhook ile bildirir
  app.post('/api/integration/enroll-device', async (req, res) => {
    const body = req.body as {
      enrollCode?: string;
      aysDeskId?: string;
      machineName?: string;
      windowsUser?: string;
      appVersion?: string;
      clientAlias?: string;
      clientPassword?: string;
      preferClientCredentials?: boolean;
    };
    const code = (body?.enrollCode || '').trim().toUpperCase();
    const aysDeskId = normalizeAysId(body?.aysDeskId || '');
    if (!code || aysDeskId.length !== 9) {
      res.status(400).json({ ok: false, error: 'Geçersiz enrollCode veya 9 haneli aysDeskId.' });
      return;
    }
    const link = getValidProEnrollLink(code);
    if (!link) {
      res.status(404).json({ ok: false, error: 'Bağlantı kodu geçersiz veya süresi dolmuş.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const presetPassword = decryptSecret(link.presetPasswordEncrypted) || '';
    const preferClient = Boolean(body.preferClientCredentials);
    const clientAlias = (body.clientAlias || '').trim();
    const clientPassword = (body.clientPassword || '').trim();

    const effectiveAlias =
      preferClient && clientAlias
        ? clientAlias
        : (link.machineAlias || clientAlias || body.machineName || aysDeskId);
    const effectivePassword =
      preferClient && clientPassword
        ? clientPassword
        : (presetPassword || clientPassword);

    // 1) AysDesk Pro veritabanına anında kaydet
    const savedDevice = upsertOrganizationDevice({
      organizationId: link.organizationId,
      folderId: link.folderId,
      aysDeskId,
      machineAlias: effectiveAlias,
      machineName: body.machineName,
      windowsUser: body.windowsUser,
      appVersion: body.appVersion,
      unattendedPassword: effectivePassword || undefined,
      updatePassword: Boolean(effectivePassword),
      enrolledAt: nowIso,
    });
    markProEnrollLinkUsed(link.code, aysDeskId);

    // 2) Harici ERP/CRM webhook bildirimi (varsa)
    let resolvedAlias = savedDevice.machineAlias;
    let resolvedPassword = effectivePassword;
    let resolvedCustomer = link.customerName;

    const org = getOrganizationById(link.organizationId);
    const webhookUrl = link.callbackUrl || org?.webhookUrl || '';
    const webhookSecret = link.callbackSecret || org?.webhookSecret || org?.apiKey || '';

    if (webhookUrl) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (webhookSecret) {
        headers['X-AysDesk-Integration-Key'] = webhookSecret;
      }
      const upstream = await postWebhookWithRetry(webhookUrl, headers, {
        enrollCode: link.code,
        aysDeskId,
        machineAlias: effectiveAlias,
        unattendedPassword: effectivePassword || undefined,
        preferClientValues: preferClient,
        machineName: body.machineName || '',
        windowsUser: body.windowsUser || '',
        appVersion: body.appVersion || '',
      });
      if (upstream && upstream.ok) {
        const data = (await upstream.json().catch(() => ({}))) as {
          customerName?: string;
          machineAlias?: string;
          unattendedPassword?: string;
        };
        if (data.customerName) resolvedCustomer = data.customerName;
        if (!preferClient && data.machineAlias) resolvedAlias = data.machineAlias;
        if (!preferClient && data.unattendedPassword) {
          resolvedPassword = data.unattendedPassword;
          upsertOrganizationDevice({
            organizationId: link.organizationId,
            folderId: link.folderId,
            aysDeskId,
            machineAlias: resolvedAlias,
            unattendedPassword: resolvedPassword,
            updatePassword: true,
          });
        }
      }
    }

    pushOrgEvent(link.organizationId, 'workspace-changed', { reason: 'enroll', aysDeskId });

    res.json({
      ok: true,
      customerName: resolvedCustomer,
      machineAlias: resolvedAlias,
      unattendedPassword: resolvedPassword,
    });
  });

  return {
    notifyPeerStatus: (aysDeskId: string, online: boolean) => {
      const orgIds = findOrganizationIdsByAysDeskId(aysDeskId);
      if (orgIds.length === 0) return;
      deps.broadcastProPeerStatus?.(orgIds, aysDeskId, online);
      for (const orgId of orgIds) {
        pushOrgEvent(orgId, 'peer-status', { aysDeskId, online });
      }
    },
    syncHostPasswordToOrg: async (
      orgId: string,
      aysDeskId: string,
      password: string,
      machineAlias?: string,
    ) => {
      const cleanPass = (password || '').trim();
      const norm = normalizeAysId(aysDeskId);
      if (!cleanPass || norm.length !== 9) return;

      const existing = findOrganizationDeviceByAysDeskId(orgId, norm);
      const folderId =
        existing?.folderId ||
        ensureFolder({
          organizationId: orgId,
          name: 'Genel',
        }).id;

      const resolvedAlias = existing?.machineAlias || (machineAlias || '').trim() || norm;
      upsertOrganizationDevice({
        organizationId: orgId,
        folderId,
        aysDeskId: norm,
        machineAlias: resolvedAlias,
        unattendedPassword: cleanPass,
        updatePassword: true,
      });
      pushOrgEvent(orgId, 'workspace-changed', { reason: 'password-sync', aysDeskId: norm });

      const org = getOrganizationById(orgId);
      const webhookUrl = (org?.webhookUrl || '').trim();
      const webhookSecret = (org?.webhookSecret || org?.apiKey || '').trim();
      if (webhookUrl) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (webhookSecret) headers['X-AysDesk-Integration-Key'] = webhookSecret;
        await postWebhookWithRetry(webhookUrl, headers, {
          syncOnly: true,
          aysDeskId: norm,
          machineAlias: resolvedAlias,
          unattendedPassword: cleanPass,
        });
      }
    },
  };
}
