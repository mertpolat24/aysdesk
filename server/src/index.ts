import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import type { BrandingConfig } from '@aysdesk/shared';
import { DEFAULT_BRANDING } from '@aysdesk/shared';
import { loadOrCreateServerIdentity } from './keys.js';
import {
  loadSecuritySettings,
  normalizeIp,
  saveSecuritySettings,
  type SecuritySettings,
} from './security.js';
import { AysSignalingServer } from './signaling.js';
import { getValidProEnrollLink } from './proStore.js';
import { registerProAndIntegrationRoutes } from './proRoutes.js';
import {
  buildPatchedExe,
  getMasterTemplateExePath,
  hasMasterTemplateExe,
  sanitizeBranding,
  slugifyExeName,
} from './builder.js';
import {
  loadAdminAuth,
  loadServerRuntimeConfig,
  saveAdminPassword,
  saveServerRuntimeConfig,
  startAdminServer,
  type ServerRuntimeConfig,
} from './adminServer.js';

const DEFAULT_PORT = Number(process.env.PORT || 8787);
const DEFAULT_ADMIN_PORT = Number(process.env.ADMIN_PORT || 8788);
const ADMIN_HOST = process.env.ADMIN_HOST || '0.0.0.0';

const identity = loadOrCreateServerIdentity();
let securitySettings: SecuritySettings = loadSecuritySettings();
let runtimeConfig: ServerRuntimeConfig | null = loadServerRuntimeConfig();
let signaling: AysSignalingServer | null = null;
let mainStarted = false;

// Headless/Docker ortamında AYSDESK_ADMIN_PASSWORD verilmişse ilk kurulumu otomatik tamamla
if (!runtimeConfig?.setupCompleted && process.env.AYSDESK_ADMIN_PASSWORD) {
  saveAdminPassword(process.env.AYSDESK_ADMIN_PASSWORD);
  runtimeConfig = {
    setupCompleted: true,
    port: DEFAULT_PORT,
    adminPort: DEFAULT_ADMIN_PORT,
    adminHost: ADMIN_HOST,
  };
  saveServerRuntimeConfig(runtimeConfig);
}

function startMainSignalingAndPortal(cfg: ServerRuntimeConfig) {
  if (mainStarted) return;
  mainStarted = true;

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  const httpServer = http.createServer(app);
  let proHub: {
    notifyPeerStatus: (aysDeskId: string, online: boolean) => void;
    syncHostPasswordToOrg: (orgId: string, aysDeskId: string, password: string, machineAlias?: string) => Promise<void>;
  } | null = null;
  signaling = new AysSignalingServer(
    httpServer,
    identity,
    () => securitySettings,
    (id, online) => proHub?.notifyPeerStatus(id, online),
    (orgId, id, password, alias) => {
      void proHub?.syncHostPasswordToOrg(orgId, id, password, alias);
    },
  );

  let cachedLatestVersion = '2.2.8';
  let cachedLatestFetchedAt = 0;
  const getUpdateDownloadUrl = () => {
    const pub = (securitySettings.publicServerUrl || 'https://aysdesk.com')
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://')
      .replace(/\/+$/, '');
    return `${pub}/api/download/update`;
  };
  const refreshLatestVersion = async (force = false) => {
    const now = Date.now();
    if (!force && now - cachedLatestFetchedAt < 2 * 60_000) return cachedLatestVersion;
    cachedLatestFetchedAt = now;
    try {
      const r = await fetch('https://api.github.com/repos/mertpolat24/aysdesk/releases/latest', {
        headers: { 'User-Agent': 'AysDesk-Server' },
      });
      if (r.ok) {
        const data = (await r.json()) as { tag_name?: string };
        const clean = (data.tag_name || '').replace(/^v/i, '').trim();
        if (clean) {
          cachedLatestVersion = clean;
          signaling?.setLatestRelease(clean, getUpdateDownloadUrl(), true);
        }
      }
    } catch {
      // keep cached fallback
    }
    return cachedLatestVersion;
  };
  void refreshLatestVersion(true);
  // Tek sunucu-içi kontrol: yeni sürüm çıktığında tüm bağlı masaüstü istemcilere anında WS push
  setInterval(() => {
    void refreshLatestVersion(true);
  }, 2 * 60_000).unref();

  app.get('/api/status', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const latestVersion = await refreshLatestVersion(forceRefresh);
    res.json({
      name: 'AysDesk Server',
      poweredBy: DEFAULT_BRANDING.poweredByText,
      version: '1.0.2',
      latestVersion,
      publicKey: identity.publicKey,
      hasTemplateExe: hasMasterTemplateExe(),
      githubRepoUrl: securitySettings.githubRepoUrl,
      adminPort: cfg.adminPort,
    });
  });

  // Sahadaki mevcut Standart AysDesk.exe'lerin açılışta güncel sunucu adresini çekeceği endpoint
  app.get('/api/client-bootstrap', (req, res) => {
    const host =
      (req.headers['x-forwarded-host'] as string | undefined) ||
      req.headers.host ||
      `localhost:${cfg.port}`;
    const isHttps = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https';
    const wsProto = isHttps ? 'wss' : 'ws';
    res.json({
      serverUrl: securitySettings.publicServerUrl || `${wsProto}://${host}`,
      serverPublicKey: identity.publicKey,
      githubRepoUrl: securitySettings.githubRepoUrl,
      version: '1.0.6',
    });
  });

  // Hızlı otomatik güncelleme akışı: AysDesk-template.exe'yi doğrudan stream eder (resedit beklemesi yok)
  app.get('/api/download/update', (_req, res) => {
    const templatePath = getMasterTemplateExePath();
    if (!fs.existsSync(templatePath)) {
      res.status(404).json({ error: 'Güncelleme şablonu sunucuda hazır değil.' });
      return;
    }
    const stat = fs.statSync(templatePath);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'attachment; filename="AysDesk.exe"');
    res.setHeader('Cache-Control', 'no-cache');
    fs.createReadStream(templatePath).pipe(res);
  });

  app.get('/api/download/standard', (req, res) => {
    // Standart AysDesk.exe: Authenticode dijital imzasını bozmamak için şablon binary'yi yamasız doğrudan sun
    const templatePath = getMasterTemplateExePath();
    if (fs.existsSync(templatePath)) {
      const stat = fs.statSync(templatePath);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment; filename="AysDesk.exe"');
      res.setHeader('Cache-Control', 'no-cache');
      fs.createReadStream(templatePath).pipe(res);
      return;
    }

    const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || `localhost:${cfg.port}`;
    const isHttps = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https';
    const wsProto = isHttps ? 'wss' : 'ws';
    const httpProto = isHttps ? 'https' : 'http';
    const config = sanitizeBranding(
      {
        ...DEFAULT_BRANDING,
        serverUrl: securitySettings.publicServerUrl || `${wsProto}://${host}`,
        bootstrapUrl: `${httpProto}://${host}/api/client-bootstrap`,
        serverPublicKey: identity.publicKey,
        isCustomClient: false,
        lockServerConfig: true,
      },
      identity.publicKey,
    );

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aysdesk.config.json"');
    res.send(JSON.stringify(config, null, 2));
  });

  const customBuildRateWindow = new Map<string, number[]>();

  app.post('/api/build-custom', (req, res) => {
    const clientIp = normalizeIp(req.ip);
    const now = Date.now();
    const recentBuilds = (customBuildRateWindow.get(clientIp) || []).filter((ts) => now - ts < 5 * 60_000);
    if (recentBuilds.length >= 5) {
      customBuildRateWindow.set(clientIp, recentBuilds);
      res.status(429).json({ error: 'Çok fazla özel istemci üretme isteği. Lütfen birkaç dakika bekleyin.' });
      return;
    }
    recentBuilds.push(now);
    customBuildRateWindow.set(clientIp, recentBuilds);

    const input = req.body as Partial<BrandingConfig>;
    const config = sanitizeBranding({ ...input, isCustomClient: true }, identity.publicKey);
    const safeFileBase = slugifyExeName(config.appName);

    signaling?.addAuditLog({
      event: 'CUSTOM_BUILD',
      ip: req.ip,
      detail: `Custom istemci üretildi: ${config.appName} (${safeFileBase}.exe) → ${config.serverUrl}`,
    });

    res.setHeader(
      'Access-Control-Expose-Headers',
      'X-AysDesk-Build-Mode, X-AysDesk-Filename, Content-Disposition',
    );

    const patched = buildPatchedExe(config);
    if (patched) {
      const filename = `${safeFileBase}.exe`;
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-AysDesk-Build-Mode', 'exe');
      res.setHeader('X-AysDesk-Filename', filename);
      res.send(patched);
      return;
    }

    const cfgName = `${safeFileBase}.aysdesk.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${cfgName}"`);
    res.setHeader('X-AysDesk-Build-Mode', 'config');
    res.setHeader('X-AysDesk-Filename', cfgName);
    res.send(JSON.stringify(config, null, 2));
  });

  // =========================================================================
  // AysDesk Professional (Bağımsız SaaS) & Standart Entegrasyon API
  // =========================================================================
  const getPublicOrigin = (req: express.Request): string => {
    const host = (req.headers["x-forwarded-host"] as string | undefined) || req.headers.host || `localhost:${cfg.port}`;
    const isHttps = req.protocol === "https" || req.headers["x-forwarded-proto"] === "https";
    return `${isHttps ? "https" : "http"}://${host}`;
  };

  proHub = registerProAndIntegrationRoutes(app, {
    getOnlinePeerIds: () => new Set((signaling?.getPeers() || []).map((p) => p.id)),
    getPublicOrigin,
    broadcastProPeerStatus: (orgIds, aysDeskId, online) =>
      signaling?.broadcastProPeerStatus(orgIds, aysDeskId, online),
    broadcastProWorkspaceChanged: (orgId, reason) =>
      signaling?.broadcastProWorkspaceChanged(orgId, reason),
  });

  app.get("/api/enroll-info/:code", async (req, res) => {
    const item = getValidProEnrollLink(req.params.code);
    if (!item) {
      res.status(404).json({ valid: false, message: "Bu indirme bağlantısı geçersiz veya süresi dolmuş." });
      return;
    }
    const latestVersion = await refreshLatestVersion();
    res.json({
      valid: true,
      code: item.code,
      customerName: item.customerName,
      machineAlias: item.machineAlias || null,
      expiresAt: item.expiresAt,
      latestVersion,
      directDownloadUrl: `/api/download/enrolled/${item.code}`,
    });
  });

  app.get("/api/download/enrolled/:code", (req, res) => {
    const item = getValidProEnrollLink(req.params.code);
    if (!item) {
      res.status(404).json({ error: "Bu indirme bağlantısı geçersiz veya süresi dolmuş." });
      return;
    }
    const templatePath = getMasterTemplateExePath();
    if (!fs.existsSync(templatePath)) {
      res.status(404).json({ error: "AysDesk şablonu sunucuda hazır değil." });
      return;
    }
    const stat = fs.statSync(templatePath);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="AysDesk-${item.code}.exe"`);
    res.setHeader("Cache-Control", "no-cache");
    fs.createReadStream(templatePath).pipe(res);
  });

  app.get("/api/download/pro", (_req, res) => {
    const templatePath = getMasterTemplateExePath();
    if (!fs.existsSync(templatePath)) {
      res.status(404).json({ error: "AysDesk Professional şablonu sunucuda hazır değil." });
      return;
    }
    const stat = fs.statSync(templatePath);
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "attachment; filename=\"AysDeskPro.exe\"");
    res.setHeader("Cache-Control", "no-cache");
    fs.createReadStream(templatePath).pipe(res);
  });


  const webDistCandidates = [
    path.resolve(process.cwd(), '../web/dist'),
    path.resolve(process.cwd(), 'web/dist'),
  ];
  const webDistDir = webDistCandidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
  if (webDistDir) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  httpServer.listen(cfg.port, () => {
    console.log(`\n  AysDesk Server hazır → http://localhost:${cfg.port}`);
    console.log(`  WebSocket Signaling  → ws://localhost:${cfg.port}/ws`);
    if (webDistDir) {
      console.log(`  Web Portal & Viewer  → http://localhost:${cfg.port} (Aktif)`);
    }
    console.log(`  Sunucu Public Key    → ${identity.publicKey}`);
    console.log(`  Template .exe Durumu → ${hasMasterTemplateExe() ? 'HAZIR (Gerçek .exe üretir)' : 'Henüz derlenmedi'}`);
    console.log(`  Powered by AysDesk · Alaca Yazılım`);
  });
}

// Kurulum zaten tamamlandıysa ana sunucuyu hemen başlat; değilse kurulum bitince başlar
if (runtimeConfig?.setupCompleted && loadAdminAuth()) {
  startMainSignalingAndPortal(runtimeConfig);
}

// Ayrı, şifre korumalı + İlk Kurulum Sihirbazlı Admin Sunucusu
startAdminServer({
  initialAdminPort: runtimeConfig?.adminPort || DEFAULT_ADMIN_PORT,
  adminHost: runtimeConfig?.adminHost || ADMIN_HOST,
  identity,
  getSignaling: () => signaling,
  getRuntimeConfig: () => runtimeConfig,
  getSecurity: () => securitySettings,
  updateSecurity: (body) => {
    securitySettings = {
      ...securitySettings,
      ipWhitelist: Array.isArray(body.ipWhitelist)
        ? body.ipWhitelist.map((s) => String(s).trim()).filter(Boolean)
        : securitySettings.ipWhitelist,
      lanOnlyMode:
        typeof body.lanOnlyMode === 'boolean' ? body.lanOnlyMode : securitySettings.lanOnlyMode,
      turnUrls:
        Array.isArray(body.turnUrls) && body.turnUrls.length > 0
          ? body.turnUrls.map((s) => String(s).trim()).filter(Boolean)
          : securitySettings.turnUrls,
      publicServerUrl:
        typeof body.publicServerUrl === 'string'
          ? body.publicServerUrl.trim()
          : securitySettings.publicServerUrl,
      turnUsername:
        typeof body.turnUsername === 'string'
          ? body.turnUsername.trim()
          : securitySettings.turnUsername,
      turnCredential:
        typeof body.turnCredential === 'string'
          ? body.turnCredential.trim()
          : securitySettings.turnCredential,
      githubRepoUrl:
        typeof body.githubRepoUrl === 'string' && body.githubRepoUrl.trim()
          ? body.githubRepoUrl.trim()
          : securitySettings.githubRepoUrl,
    };
    saveSecuritySettings(securitySettings);
    return securitySettings;
  },
  onSetupComplete: (cfg) => {
    runtimeConfig = cfg;
    startMainSignalingAndPortal(cfg);
  },
});
