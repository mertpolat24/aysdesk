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
  saveSecuritySettings,
  type SecuritySettings,
} from './security.js';
import { AysSignalingServer } from './signaling.js';
import {
  buildPatchedExe,
  hasMasterTemplateExe,
  sanitizeBranding,
  slugifyExeName,
} from './builder.js';
import { startAdminServer } from './adminServer.js';

const PORT = Number(process.env.PORT || 8787);
const ADMIN_PORT = Number(process.env.ADMIN_PORT || 8788);
const ADMIN_HOST = process.env.ADMIN_HOST || '0.0.0.0';

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const identity = loadOrCreateServerIdentity();
let securitySettings: SecuritySettings = loadSecuritySettings();

const httpServer = http.createServer(app);
const signaling = new AysSignalingServer(httpServer, identity, () => securitySettings);

// Halka açık temel sunucu bilgisi (Signaling + Portal için)
app.get('/api/status', (_req, res) => {
  res.json({
    name: 'AysDesk Server',
    poweredBy: DEFAULT_BRANDING.poweredByText,
    version: '1.0.0',
    publicKey: identity.publicKey,
    hasTemplateExe: hasMasterTemplateExe(),
    githubRepoUrl: securitySettings.githubRepoUrl,
    adminPort: ADMIN_PORT,
  });
});

// Standart AysDesk.exe indirme
app.get('/api/download/standard', (req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const wsProto = req.protocol === 'https' ? 'wss' : 'ws';
  const config = sanitizeBranding(
    {
      ...DEFAULT_BRANDING,
      serverUrl: `${wsProto}://${host}`,
      serverPublicKey: identity.publicKey,
    },
    identity.publicKey,
  );

  const patched = buildPatchedExe(config);
  if (patched) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="AysDesk.exe"');
    res.send(patched);
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="aysdesk.config.json"');
  res.send(JSON.stringify(config, null, 2));
});

// Dinamik Custom .exe Builder (1 saniyede PE ikon/isim + config injection)
app.post('/api/build-custom', (req, res) => {
  const input = req.body as Partial<BrandingConfig>;
  const config = sanitizeBranding(input, identity.publicKey);
  const safeFileBase = slugifyExeName(config.appName);

  signaling.addAuditLog({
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

// Derlenmiş Apple Web Portalını (web/dist) ana porttan servis et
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

httpServer.listen(PORT, () => {
  console.log(`\n  AysDesk Server hazır → http://localhost:${PORT}`);
  console.log(`  WebSocket Signaling  → ws://localhost:${PORT}/ws`);
  if (webDistDir) {
    console.log(`  Web Portal & Viewer  → http://localhost:${PORT} (Aktif)`);
  }
  console.log(`  Sunucu Public Key    → ${identity.publicKey}`);
  console.log(`  Template .exe Durumu → ${hasMasterTemplateExe() ? 'HAZIR (Gerçek .exe üretir)' : 'Henüz derlenmedi'}`);
  console.log(`  Powered by AysDesk · Alaca Yazılım`);
});

// Ayrı, şifre korumalı Sunucu Yönetim Paneli (Port 8788)
startAdminServer({
  adminPort: ADMIN_PORT,
  adminHost: ADMIN_HOST,
  identity,
  signaling,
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
      githubRepoUrl:
        typeof body.githubRepoUrl === 'string' && body.githubRepoUrl.trim()
          ? body.githubRepoUrl.trim()
          : securitySettings.githubRepoUrl,
    };
    saveSecuritySettings(securitySettings);
    return securitySettings;
  },
});
