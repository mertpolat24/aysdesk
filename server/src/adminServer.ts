import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { exec, execSync } from 'node:child_process';
import express from 'express';
import type { ServerIdentity } from './keys.js';
import type { SecuritySettings } from './security.js';
import { normalizeIp } from './security.js';
import type { AysSignalingServer } from './signaling.js';

export interface ServerRuntimeConfig {
  setupCompleted: boolean;
  port: number;
  adminPort: number;
  adminHost: string;
}

interface AdminAuthData {
  passwordHash: string;
  updatedAt: string;
}

interface ActiveAdminSession {
  token: string;
  ip: string;
  userAgent: string;
  loggedInAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const CONFIG_FILE = path.join(DATA_DIR, 'server-config.json');

export function hashAdminPassword(pass: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pass, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyAdminPassword(pass: string, storedHash: string): { valid: boolean; needsUpgrade: boolean } {
  if (!pass || !storedHash) return { valid: false, needsUpgrade: false };
  if (storedHash.startsWith('scrypt:')) {
    const [, salt, hex] = storedHash.split(':');
    if (!salt || !hex) return { valid: false, needsUpgrade: false };
    const derived = crypto.scryptSync(pass, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return { valid: false, needsUpgrade: false };
    return { valid: crypto.timingSafeEqual(derived, expected), needsUpgrade: false };
  }
  // Eski tuzsuz SHA-256 hash'leri geriye dönük doğrula ve girişte scrypt'e yükselt
  const legacyHex = crypto.createHash('sha256').update(pass).digest('hex');
  const a = Buffer.from(legacyHex, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return { valid: false, needsUpgrade: false };
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsUpgrade: valid };
}

export function loadServerRuntimeConfig(): ServerRuntimeConfig | null {
  if (!fs.existsSync(CONFIG_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) as ServerRuntimeConfig;
  } catch {
    return null;
  }
}

export function saveServerRuntimeConfig(cfg: ServerRuntimeConfig): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function loadAdminAuth(): AdminAuthData | null {
  if (!fs.existsSync(AUTH_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8')) as AdminAuthData;
  } catch {
    return null;
  }
}

export function saveAdminPassword(newPassword: string): AdminAuthData {
  const auth: AdminAuthData = {
    passwordHash: hashAdminPassword(newPassword),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth, null, 2), { encoding: 'utf-8', mode: 0o600 });
  return auth;
}

export function openBrowserUrl(url: string): void {
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  }
}

function queryWindowsServiceState(): 'RUNNING' | 'STOPPED' | 'NOT_INSTALLED' {
  if (process.platform !== 'win32') return 'NOT_INSTALLED';
  try {
    const out = execSync('sc query AysDeskServer', { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] });
    if (out.includes('RUNNING')) return 'RUNNING';
    if (out.includes('STOPPED')) return 'STOPPED';
    return 'RUNNING';
  } catch {
    return 'NOT_INSTALLED';
  }
}

const ADMIN_HTML = `<!doctype html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>AysDesk Server — Kurulum & Yönetim Paneli</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", sans-serif; }
  body { margin: 0; background: #09090C; color: #F5F5F7; min-height: 100vh; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 28px 20px 60px; }
  .glass { background: rgba(24,24,30,.82); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,.08); border-radius: 22px; padding: 24px; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 24px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -.02em; }
  h2 { margin: 0 0 14px; font-size: 15px; font-weight: 600; }
  .muted { color: #8E8E93; font-size: 12px; }
  .grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 20px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; margin-bottom: 20px; }
  .metric { font-size: 30px; font-weight: 600; margin-top: 6px; font-variant-numeric: tabular-nums; }
  label.fld { display:block; font-size:12px; color:#A1A1A6; margin: 12px 0 5px; font-weight:500; }
  input, textarea { width: 100%; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); color: #F5F5F7; border-radius: 12px; padding: 10px 12px; font-size: 13px; outline: none; }
  input:focus, textarea:focus { border-color: #0A84FF; box-shadow: 0 0 0 3px rgba(10,132,255,.22); }
  .btn { background: #0A84FF; color: #fff; border: 0; border-radius: 999px; padding: 10px 18px; font-size: 13px; font-weight: 600; cursor: pointer; }
  .btn:hover { background: #1E8FFF; }
  .btn-ghost { background: rgba(255,255,255,.08); color: #F5F5F7; }
  .btn-ghost:hover { background: rgba(255,255,255,.15); }
  .btn-red { background: #FF453A; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 13px; }
  .row:last-child { border-bottom: 0; }
  .badge { background: rgba(255,255,255,.08); color: #64D2FF; padding: 2px 8px; border-radius: 6px; font-family: monospace; font-size: 11px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #30D158; margin-right: 6px; }
  .center-box { max-width: 480px; margin: 7vh auto; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; }
  .alert { background: rgba(255,69,58,.15); border: 1px solid rgba(255,69,58,.3); color: #FF6961; border-radius: 12px; padding: 10px 12px; font-size: 12px; margin-top: 10px; }
  .footer { text-align: center; margin-top: 32px; color: #6E6E73; font-size: 11px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<div class="wrap">
  <!-- 1. İLK KURULUM SİHİRBAZI -->
  <div id="setupView" class="glass center-box hidden">
    <h1>AysDesk Server Kurulumu</h1>
    <p class="muted" style="margin:6px 0 18px">İlk çalıştırma algılandı. Sunucu portlarını, yönetici şifresini ve güvenlik kurallarını belirleyin.</p>
    <form id="setupForm">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div>
          <label class="fld">Signaling / Portal Portu</label>
          <input id="sPort" type="number" min="1024" max="65535" value="8787" required />
        </div>
        <div>
          <label class="fld">Admin Paneli Portu</label>
          <input id="sAdminPort" type="number" min="1024" max="65535" value="8788" required />
        </div>
      </div>
      <label class="fld">Yönetici Şifresi (min 6 karakter)</label>
      <input id="sPass" type="password" minlength="6" placeholder="Güçlü bir şifre belirleyin" required />
      <label class="fld">Yönetici Şifresi (Tekrar)</label>
      <input id="sPass2" type="password" minlength="6" placeholder="Şifreyi tekrar girin" required />
      <label style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px;font-size:13px">
        <span>Dış Dünyaya Kapat (Sadece Yerel Ağ / LAN-Only)</span>
        <input id="sLanOnly" type="checkbox" style="width:auto" />
      </label>
      <label class="fld">İzinli IP / CIDR Listesi (Opsiyonel — her satıra bir kural)</label>
      <textarea id="sWhitelist" rows="3" class="mono" placeholder="192.168.1.0/24&#10;10.0.0.15"></textarea>
      <div id="setupErr" class="alert hidden"></div>
      <button type="submit" class="btn" style="width:100%;margin-top:16px;padding:12px">Kurulumu Tamamla ve Sunucuyu Başlat</button>
    </form>
    <p class="muted" style="margin-top:16px;text-align:center">Powered by AysDesk · Alaca Yazılım</p>
  </div>

  <!-- 2. YÖNETİCİ GİRİŞ EKRANI -->
  <div id="loginView" class="glass center-box hidden">
    <h1>AysDesk Server Admin</h1>
    <p class="muted" style="margin:6px 0 18px">Sunucu yönetim paneline erişmek için yönetici şifresini girin. Aynı anda yalnızca 1 cihazda aktif oturum açık olabilir.</p>
    <form id="loginForm">
      <input id="loginPass" type="password" placeholder="Yönetici şifresi" required />
      <div id="loginErr" class="alert hidden"></div>
      <button type="submit" class="btn" style="width:100%;margin-top:14px;padding:11px">Giriş Yap</button>
    </form>
    <p class="muted" style="margin-top:16px;text-align:center">Powered by AysDesk · Alaca Yazılım</p>
  </div>

  <!-- 3. YÖNETİM PANELİ -->
  <div id="dashView" class="hidden">
    <div class="top">
      <div>
        <h1>AysDesk Server Admin</h1>
        <div class="muted" id="subInfo">Self-Host Sunucu Yönetim & Güvenlik Konsolu · Tek Aktif Oturum</div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-ghost" onclick="loadAll()">Yenile</button>
        <button class="btn btn-ghost" onclick="logout()">Çıkış</button>
      </div>
    </div>

    <div class="grid3">
      <div class="glass">
        <div class="muted">Servis & Aktiflik Durumu</div>
        <div id="mService" style="font-size:16px;font-weight:600;margin-top:8px;color:#30D158"><span class="dot"></span>Aktif</div>
        <div id="mUptime" class="muted" style="margin-top:4px">Çalışma süresi: —</div>
      </div>
      <div class="glass">
        <div class="muted">Çevrimiçi Cihazlar / Oturumlar</div>
        <div class="metric"><span id="mPeers">0</span> <span class="muted" style="font-size:16px">/ <span id="mSessions">0</span> oturum</span></div>
      </div>
      <div class="glass">
        <div class="muted">Sunucu Public Key</div>
        <div id="mKey" class="mono" style="color:#64D2FF;margin-top:8px">—</div>
      </div>
    </div>

    <div class="grid2">
      <div class="glass">
        <h2>Çevrimiçi Cihazlar</h2>
        <div id="peersList" class="muted">Yükleniyor...</div>
      </div>

      <div class="glass">
        <h2>Güvenlik & IP Kısıtlama</h2>
        <label style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:13px">
          <span>Dış Dünyaya Kapat (LAN-Only)</span>
          <input id="lanOnly" type="checkbox" style="width:auto" />
        </label>
        <div class="muted" style="margin-bottom:6px">İzinli IP / CIDR Listesi (Her satıra bir kural)</div>
        <textarea id="whitelist" rows="4" class="mono" placeholder="192.168.1.0/24&#10;10.0.0.15"></textarea>
        <div class="muted" style="margin:10px 0 6px">Ana Sunucu Bağlantı Adresi (Standart AysDesk.exe için — boşsa site adresi kullanılır)</div>
        <input id="publicServerUrl" class="mono" placeholder="wss://aysdesk.com" />
        <div class="muted" style="margin:10px 0 6px">STUN / TURN Sunucuları (Her satıra bir URL)</div>
        <textarea id="turnUrls" rows="2" class="mono"></textarea>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">
          <input id="turnUser" class="mono" placeholder="TURN Kullanıcı Adı" />
          <input id="turnCred" class="mono" placeholder="TURN Şifre" />
        </div>
        <button class="btn" style="margin-top:12px;width:100%" onclick="saveSecurity()">Ayarları Kaydet & Yayına Al</button>
        <div id="secMsg" class="muted" style="color:#30D158;margin-top:8px"></div>
      </div>
    </div>

    <div class="grid2">
      <div class="glass">
        <h2>Aktif Oturumlar</h2>
        <div id="sessionsList" class="muted">Aktif oturum yok.</div>
      </div>
      <div class="glass">
        <h2>Yönetici Şifresini Değiştir</h2>
        <input id="newAdminPass" type="password" placeholder="Yeni yönetici şifresi (min 6 karakter)" />
        <button class="btn btn-ghost" style="margin-top:10px;width:100%" onclick="changePass()">Şifreyi Güncelle</button>
        <div id="passMsg" class="muted" style="color:#30D158;margin-top:8px"></div>
      </div>
    </div>

    <div class="glass">
      <h2>Denetim Kayıtları (Audit Logs)</h2>
      <div id="logsList" style="max-height:280px;overflow:auto"></div>
    </div>

    <div class="footer">Powered by AysDesk · Alaca Yazılım — Self-Host Server Console</div>
  </div>
</div>

<script>
let token = sessionStorage.getItem('ays_admin_token') || '';

function setView(v, errMsg) {
  ['setupView','loginView','dashView'].forEach(id => document.getElementById(id).classList.add('hidden'));
  document.getElementById(v).classList.remove('hidden');
  if (v === 'loginView' && errMsg) {
    const el = document.getElementById('loginErr');
    el.textContent = errMsg;
    el.classList.remove('hidden');
  }
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) }
  });
  if (res.status === 401) {
    let reason = 'Oturumunuz sonlandı. Tekrar giriş yapın.';
    try { const d = await res.json(); if (d.error) reason = d.error; } catch {}
    logout(reason);
    throw new Error('Unauthorized');
  }
  return res.json();
}

function logout(reason) {
  token = '';
  sessionStorage.removeItem('ays_admin_token');
  setView('loginView', reason || '');
}

document.getElementById('setupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('setupErr');
  errEl.classList.add('hidden');
  const port = Number(document.getElementById('sPort').value);
  const adminPort = Number(document.getElementById('sAdminPort').value);
  const password = document.getElementById('sPass').value;
  const password2 = document.getElementById('sPass2').value;
  if (password !== password2) { errEl.textContent = 'Şifreler eşleşmiyor.'; errEl.classList.remove('hidden'); return; }
  if (port === adminPort) { errEl.textContent = 'Signaling portu ile Admin portu farklı olmalıdır.'; errEl.classList.remove('hidden'); return; }
  const lanOnlyMode = document.getElementById('sLanOnly').checked;
  const ipWhitelist = document.getElementById('sWhitelist').value.split(/[\\n,]/).map(s => s.trim()).filter(Boolean);

  const res = await fetch('/admin-api/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ port, adminPort, password, lanOnlyMode, ipWhitelist })
  });
  const data = await res.json();
  if (!res.ok) { errEl.textContent = data.error || 'Kurulum hatası'; errEl.classList.remove('hidden'); return; }
  token = data.token;
  sessionStorage.setItem('ays_admin_token', token);
  if (data.redirectUrl && String(window.location.port) !== String(adminPort)) {
    window.location.href = data.redirectUrl;
  } else {
    setView('dashView');
    loadAll();
  }
});

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('loginErr');
  errEl.classList.add('hidden');
  const password = document.getElementById('loginPass').value;
  const res = await fetch('/admin-api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password })
  });
  const data = await res.json();
  if (!res.ok) { errEl.textContent = data.error || 'Hatalı şifre'; errEl.classList.remove('hidden'); return; }
  token = data.token;
  sessionStorage.setItem('ays_admin_token', token);
  setView('dashView');
  loadAll();
});

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadAll() {
  try {
    const [st, pr, ss, lg, sec] = await Promise.all([
      api('/admin-api/status'), api('/admin-api/peers'), api('/admin-api/sessions'), api('/admin-api/logs'), api('/admin-api/security')
    ]);
    document.getElementById('subInfo').textContent = 'Signaling Portu: ' + st.port + ' · Admin Portu: ' + st.adminPort + ' · Tek Aktif Oturum';
    const svcText = st.serviceState === 'RUNNING' ? 'Windows Servisi (Çalışıyor)' : st.serviceState === 'STOPPED' ? 'Windows Servisi (Durdurulmuş)' : 'Aktif (' + st.runMode + ')';
    document.getElementById('mService').innerHTML = '<span class="dot"></span>' + esc(svcText);
    const up = st.uptimeSeconds || 0;
    const hrs = Math.floor(up / 3600), mins = Math.floor((up % 3600) / 60), secs = up % 60;
    document.getElementById('mUptime').textContent = 'Çalışma süresi: ' + hrs + 'sa ' + mins + 'dk ' + secs + 'sn';
    document.getElementById('mPeers').textContent = pr.peers.length;
    document.getElementById('mSessions').textContent = ss.sessions.length;
    document.getElementById('mKey').textContent = st.publicKey;
    document.getElementById('lanOnly').checked = !!sec.lanOnlyMode;
    document.getElementById('whitelist').value = (sec.ipWhitelist || []).join('\\n');
    document.getElementById('publicServerUrl').value = sec.publicServerUrl || '';
    document.getElementById('turnUrls').value = (sec.turnUrls || []).join('\\n');
    document.getElementById('turnUser').value = sec.turnUsername || '';
    document.getElementById('turnCred').value = sec.turnCredential || '';
    document.getElementById('peersList').innerHTML = pr.peers.length ? pr.peers.map(p =>
      '<div class="row"><div><span class="dot"></span><b>' + esc(p.id) + '</b> <span class="badge">' + esc(p.platform) + '</span><div class="muted">' + esc(p.displayName) + ' · ' + esc(p.ip) + '</div></div></div>'
    ).join('') : '<div class="muted">Bağlı cihaz yok.</div>';
    document.getElementById('sessionsList').innerHTML = ss.sessions.length ? ss.sessions.map(s =>
      '<div class="row"><div><b>' + esc(s.callerId) + ' → ' + esc(s.calleeId) + '</b><div class="muted">' + esc(s.sessionId) + '</div></div><button class="btn btn-red" onclick="killSession(\\'' + esc(s.sessionId) + '\\')">Sonlandır</button></div>'
    ).join('') : '<div class="muted">Aktif oturum yok.</div>';
    document.getElementById('logsList').innerHTML = lg.logs.map(l =>
      '<div class="row"><div><span class="badge">' + esc(l.event) + '</span> ' + esc(l.detail) + '</div><div class="muted">' + esc(new Date(l.timestamp).toLocaleTimeString('tr-TR')) + '</div></div>'
    ).join('') || '<div class="muted">Kayıt yok.</div>';
  } catch {}
}

async function saveSecurity() {
  const ipWhitelist = document.getElementById('whitelist').value.split(/[\\n,]/).map(s => s.trim()).filter(Boolean);
  const turnUrls = document.getElementById('turnUrls').value.split(/[\\n,]/).map(s => s.trim()).filter(Boolean);
  const publicServerUrl = document.getElementById('publicServerUrl').value.trim();
  const turnUsername = document.getElementById('turnUser').value.trim();
  const turnCredential = document.getElementById('turnCred').value.trim();
  const lanOnlyMode = document.getElementById('lanOnly').checked;
  await api('/admin-api/security', { method: 'PUT', body: JSON.stringify({ ipWhitelist, lanOnlyMode, publicServerUrl, turnUrls, turnUsername, turnCredential }) });
  document.getElementById('secMsg').textContent = 'Ayarlar kaydedildi ve sahadaki istemcilere yayına alındı.';
  setTimeout(() => document.getElementById('secMsg').textContent = '', 3000);
}
async function killSession(id) {
  await api('/admin-api/sessions/' + id, { method: 'DELETE' });
  loadAll();
}
async function changePass() {
  const newPassword = document.getElementById('newAdminPass').value;
  if (newPassword.length < 6) { document.getElementById('passMsg').textContent = 'En az 6 karakter girin.'; return; }
  await api('/admin-api/password', { method: 'PUT', body: JSON.stringify({ newPassword }) });
  document.getElementById('newAdminPass').value = '';
  document.getElementById('passMsg').textContent = 'Yönetici şifresi güncellendi.';
  setTimeout(() => document.getElementById('passMsg').textContent = '', 2500);
}

(async () => {
  const st = await (await fetch('/admin-api/bootstrap')).json();
  if (!st.setupCompleted) {
    document.getElementById('sPort').value = st.defaultPort || 8787;
    document.getElementById('sAdminPort').value = st.defaultAdminPort || 8788;
    setView('setupView');
  } else if (token) {
    setView('dashView');
    loadAll();
  } else {
    setView('loginView');
  }
})();

setInterval(() => { if (token) loadAll(); }, 3000);
</script>
</body>
</html>`;

export function startAdminServer(opts: {
  initialAdminPort: number;
  adminHost: string;
  identity: ServerIdentity;
  getSignaling: () => AysSignalingServer | null;
  getRuntimeConfig: () => ServerRuntimeConfig | null;
  getSecurity: () => SecuritySettings;
  updateSecurity: (patch: Partial<SecuritySettings>) => SecuritySettings;
  onSetupComplete: (cfg: ServerRuntimeConfig) => void;
}) {
  const app = express();
  app.use(express.json());

  let auth = loadAdminAuth();
  // Tek aktif oturum (farklı cihaz/kullanıcı girerse öncekini anında düşürür)
  let activeSession: ActiveAdminSession | null = null;
  let serverInstance: ReturnType<typeof app.listen> | null = null;
  const loginFailWindow = new Map<string, number[]>();

  const requireAuth: express.RequestHandler = (req, res, next) => {
    if (!opts.getRuntimeConfig()?.setupCompleted) {
      res.status(401).json({ error: 'Önce ilk kurulum tamamlanmalıdır.' });
      return;
    }
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token || !activeSession || activeSession.token !== token) {
      res.status(401).json({
        error: 'Başka bir cihazdan yönetici girişi yapıldığı için oturumunuz sonlandırıldı.',
      });
      return;
    }
    next();
  };

  app.get('/', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(ADMIN_HTML);
  });

  app.get('/admin-api/bootstrap', (_req, res) => {
    const cfg = opts.getRuntimeConfig();
    res.json({
      setupCompleted: Boolean(cfg?.setupCompleted && auth),
      defaultPort: cfg?.port || Number(process.env.PORT || 8787),
      defaultAdminPort: cfg?.adminPort || opts.initialAdminPort,
    });
  });

  app.post('/admin-api/setup', (req, res) => {
    if (opts.getRuntimeConfig()?.setupCompleted && auth) {
      res.status(400).json({ error: 'Kurulum zaten tamamlanmış.' });
      return;
    }
    const body = req.body as {
      port?: number;
      adminPort?: number;
      password?: string;
      lanOnlyMode?: boolean;
      ipWhitelist?: string[];
    };
    const port = Number(body.port || 8787);
    const adminPort = Number(body.adminPort || 8788);
    if (
      Number.isNaN(port) ||
      Number.isNaN(adminPort) ||
      port < 1024 ||
      port > 65535 ||
      adminPort < 1024 ||
      adminPort > 65535 ||
      port === adminPort
    ) {
      res.status(400).json({ error: 'Geçerli ve birbirinden farklı port numaraları girin.' });
      return;
    }
    if (!body.password || body.password.length < 6) {
      res.status(400).json({ error: 'Yönetici şifresi en az 6 karakter olmalıdır.' });
      return;
    }

    auth = saveAdminPassword(body.password);
    opts.updateSecurity({
      lanOnlyMode: Boolean(body.lanOnlyMode),
      ipWhitelist: Array.isArray(body.ipWhitelist) ? body.ipWhitelist : [],
    });

    const newCfg: ServerRuntimeConfig = {
      setupCompleted: true,
      port,
      adminPort,
      adminHost: opts.adminHost,
    };
    saveServerRuntimeConfig(newCfg);

    const token = crypto.randomBytes(24).toString('hex');
    activeSession = {
      token,
      ip: normalizeIp(req.ip),
      userAgent: req.headers['user-agent'] || '',
      loggedInAt: new Date().toISOString(),
    };

    opts.onSetupComplete(newCfg);

    const hostOnly = (req.headers.host || 'localhost').split(':')[0];
    const redirectUrl = `http://${hostOnly}:${adminPort}`;
    res.json({ ok: true, token, redirectUrl });

    // Admin portu değiştiyse yeni porta taşı
    if (adminPort !== opts.initialAdminPort && serverInstance) {
      setTimeout(() => {
        serverInstance?.close(() => {
          serverInstance = app.listen(adminPort, opts.adminHost, () => {
            console.log(`  Admin Yönetim Paneli → http://${opts.adminHost}:${adminPort}`);
          });
        });
      }, 400);
    }
  });

  app.post('/admin-api/login', (req, res) => {
    const ip = normalizeIp(req.ip);
    const now = Date.now();
    const recentFails = (loginFailWindow.get(ip) || []).filter((ts) => now - ts < 15 * 60_000);
    if (recentFails.length >= 5) {
      loginFailWindow.set(ip, recentFails);
      res.status(429).json({ error: 'Çok fazla hatalı giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.' });
      return;
    }

    const { password } = req.body as { password?: string };
    const check = auth && password ? verifyAdminPassword(password, auth.passwordHash) : { valid: false, needsUpgrade: false };
    if (!check.valid) {
      recentFails.push(now);
      loginFailWindow.set(ip, recentFails);
      res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
      return;
    }
    loginFailWindow.delete(ip);
    if (check.needsUpgrade && password) {
      auth = saveAdminPassword(password);
    }

    const hadPrev = Boolean(activeSession);
    const token = crypto.randomBytes(24).toString('hex');
    activeSession = {
      token,
      ip,
      userAgent: req.headers['user-agent'] || '',
      loggedInAt: new Date().toISOString(),
    };
    opts.getSignaling()?.addAuditLog({
      event: 'ADMIN_LOGIN',
      ip,
      detail: hadPrev
        ? `Yeni yönetici girişi yapıldı (${ip}) — önceki yönetici oturumu düşürüldü.`
        : `Yönetici girişi yapıldı (${ip}).`,
    });
    res.json({ token });
  });

  app.get('/admin-api/status', requireAuth, (_req, res) => {
    const cfg = opts.getRuntimeConfig();
    const sig = opts.getSignaling();
    res.json({
      publicKey: opts.identity.publicKey,
      createdAt: opts.identity.createdAt,
      port: cfg?.port || 8787,
      adminPort: cfg?.adminPort || opts.initialAdminPort,
      uptimeSeconds: Math.floor(process.uptime()),
      runMode: process.env.AYSDESK_RUN_MODE === 'service' ? 'Windows Servisi' : 'Manuel',
      serviceState: queryWindowsServiceState(),
      peersOnline: sig?.getPeers().length || 0,
      activeSessions: sig?.getSessions().length || 0,
    });
  });

  app.get('/admin-api/peers', requireAuth, (_req, res) => {
    res.json({ peers: opts.getSignaling()?.getPeers() || [] });
  });

  app.get('/admin-api/sessions', requireAuth, (_req, res) => {
    res.json({ sessions: opts.getSignaling()?.getSessions() || [] });
  });

  app.delete('/admin-api/sessions/:id', requireAuth, (req, res) => {
    opts.getSignaling()?.terminateSession(String(req.params.id), 'Sunucu yöneticisi oturumu sonlandırdı.');
    res.json({ ok: true });
  });

  app.get('/admin-api/logs', requireAuth, (_req, res) => {
    res.json({ logs: opts.getSignaling()?.getLogs() || [] });
  });

  app.get('/admin-api/security', requireAuth, (_req, res) => {
    res.json(opts.getSecurity());
  });

  app.put('/admin-api/security', requireAuth, (req, res) => {
    const updated = opts.updateSecurity(req.body as Partial<SecuritySettings>);
    res.json({ ok: true, settings: updated });
  });

  app.put('/admin-api/password', requireAuth, (req, res) => {
    const { newPassword } = req.body as { newPassword?: string };
    if (!newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Şifre en az 6 karakter olmalıdır.' });
      return;
    }
    auth = saveAdminPassword(newPassword);
    res.json({ ok: true });
  });

  const bindPort = opts.getRuntimeConfig()?.adminPort || opts.initialAdminPort;
  serverInstance = app.listen(bindPort, opts.adminHost, () => {
    const setupDone = Boolean(opts.getRuntimeConfig()?.setupCompleted && auth);
    if (!setupDone) {
      const setupUrl = `http://localhost:${bindPort}`;
      console.log(`\n  ====================================================`);
      console.log(`  AysDesk Server — İLK KURULUM SİHİRBAZI`);
      console.log(`  Tarayıcıda açın → ${setupUrl}`);
      console.log(`  (Portları ve yönetici şifresini buradan belirleyin)`);
      console.log(`  ====================================================\n`);
      if (process.env.AYSDESK_NO_BROWSER !== 'true') {
        openBrowserUrl(setupUrl);
      }
    } else {
      console.log(`  Admin Yönetim Paneli → http://${opts.adminHost}:${bindPort} (Tek aktif oturum)`);
    }
  });
}
