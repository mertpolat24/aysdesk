import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { ServerIdentity } from './keys.js';
import type { SecuritySettings } from './security.js';
import type { AysSignalingServer } from './signaling.js';

interface AdminAuthData {
  passwordHash: string;
  initialPassword?: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

function hashPass(pass: string): string {
  return crypto.createHash('sha256').update(pass).digest('hex');
}

export function loadOrCreateAdminAuth(): { auth: AdminAuthData; initialPlaintext?: string } {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(AUTH_FILE)) {
    const auth = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8')) as AdminAuthData;
    return { auth };
  }
  const initial =
    process.env.AYSDESK_ADMIN_PASSWORD ||
    `Ays-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const auth: AdminAuthData = {
    passwordHash: hashPass(initial),
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth, null, 2), 'utf-8');
  return { auth, initialPlaintext: initial };
}

function saveAdminPassword(newPassword: string): AdminAuthData {
  const auth: AdminAuthData = {
    passwordHash: hashPass(newPassword),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(AUTH_FILE, JSON.stringify(auth, null, 2), 'utf-8');
  return auth;
}

const ADMIN_HTML = `<!doctype html>
<html lang="tr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1.0" />
<title>AysDesk Server — Yönetim Paneli</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", sans-serif; }
  body { margin: 0; background: #09090C; color: #F5F5F7; min-height: 100vh; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 28px 20px 60px; }
  .glass { background: rgba(24,24,30,.78); backdrop-filter: blur(20px); border: 1px solid rgba(255,255,255,.08); border-radius: 22px; padding: 22px; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 24px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -.02em; }
  h2 { margin: 0 0 14px; font-size: 15px; font-weight: 600; }
  .muted { color: #8E8E93; font-size: 12px; }
  .grid3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 20px; }
  .grid2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px; margin-bottom: 20px; }
  .metric { font-size: 30px; font-weight: 600; margin-top: 6px; font-variant-numeric: tabular-nums; }
  input, textarea { width: 100%; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); color: #F5F5F7; border-radius: 12px; padding: 10px 12px; font-size: 13px; outline: none; }
  input:focus, textarea:focus { border-color: #0A84FF; box-shadow: 0 0 0 3px rgba(10,132,255,.22); }
  .btn { background: #0A84FF; color: #fff; border: 0; border-radius: 999px; padding: 9px 18px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .btn:hover { background: #1E8FFF; }
  .btn-ghost { background: rgba(255,255,255,.08); color: #F5F5F7; }
  .btn-ghost:hover { background: rgba(255,255,255,.15); }
  .btn-red { background: #FF453A; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid rgba(255,255,255,.06); font-size: 13px; }
  .row:last-child { border-bottom: 0; }
  .badge { background: rgba(255,255,255,.08); color: #64D2FF; padding: 2px 8px; border-radius: 6px; font-family: monospace; font-size: 11px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #30D158; margin-right: 6px; }
  .login-box { max-width: 380px; margin: 12vh auto; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; }
  .footer { text-align: center; margin-top: 32px; color: #6E6E73; font-size: 11px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<div class="wrap">
  <div id="loginView" class="glass login-box">
    <h1>AysDesk Admin</h1>
    <p class="muted" style="margin:6px 0 18px">Sunucu yönetim paneline erişmek için yönetici şifresini girin.</p>
    <form id="loginForm">
      <input id="loginPass" type="password" placeholder="Yönetici şifresi" required />
      <p id="loginErr" class="muted" style="color:#FF6961;margin:8px 0 0"></p>
      <button type="submit" class="btn" style="width:100%;margin-top:14px;padding:11px">Giriş Yap</button>
    </form>
    <p class="muted" style="margin-top:16px;text-align:center">Powered by AysDesk · Alaca Yazılım</p>
  </div>

  <div id="dashView" class="hidden">
    <div class="top">
      <div>
        <h1>AysDesk Server Admin</h1>
        <div class="muted">Self-Host Sunucu Yönetim & Güvenlik Konsolu</div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-ghost" onclick="loadAll()">Yenile</button>
        <button class="btn btn-ghost" onclick="logout()">Çıkış</button>
      </div>
    </div>

    <div class="grid3">
      <div class="glass">
        <div class="muted">Çevrimiçi Cihazlar</div>
        <div id="mPeers" class="metric">0</div>
      </div>
      <div class="glass">
        <div class="muted">Aktif Oturumlar</div>
        <div id="mSessions" class="metric">0</div>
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
        <div class="muted" style="margin:10px 0 6px">STUN / TURN Sunucuları (Her satıra bir URL)</div>
        <textarea id="turnUrls" rows="2" class="mono"></textarea>
        <button class="btn" style="margin-top:12px;width:100%" onclick="saveSecurity()">Güvenlik Ayarlarını Kaydet</button>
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
async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(opts.headers || {}) }
  });
  if (res.status === 401) { logout(); throw new Error('Unauthorized'); }
  return res.json();
}
function showDash() {
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('dashView').classList.remove('hidden');
  loadAll();
}
function logout() {
  token = '';
  sessionStorage.removeItem('ays_admin_token');
  document.getElementById('dashView').classList.add('hidden');
  document.getElementById('loginView').classList.remove('hidden');
}
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  document.getElementById('loginErr').textContent = '';
  const password = document.getElementById('loginPass').value;
  const res = await fetch('/admin-api/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password })
  });
  const data = await res.json();
  if (!res.ok) { document.getElementById('loginErr').textContent = data.error || 'Hatalı şifre'; return; }
  token = data.token;
  sessionStorage.setItem('ays_admin_token', token);
  showDash();
});
async function loadAll() {
  try {
    const [st, pr, ss, lg, sec] = await Promise.all([
      api('/admin-api/status'), api('/admin-api/peers'), api('/admin-api/sessions'), api('/admin-api/logs'), api('/admin-api/security')
    ]);
    document.getElementById('mPeers').textContent = pr.peers.length;
    document.getElementById('mSessions').textContent = ss.sessions.length;
    document.getElementById('mKey').textContent = st.publicKey;
    document.getElementById('lanOnly').checked = !!sec.lanOnlyMode;
    document.getElementById('whitelist').value = (sec.ipWhitelist || []).join('\\n');
    document.getElementById('turnUrls').value = (sec.turnUrls || []).join('\\n');
    document.getElementById('peersList').innerHTML = pr.peers.length ? pr.peers.map(p =>
      '<div class="row"><div><span class="dot"></span><b>' + p.id + '</b> <span class="badge">' + p.platform + '</span><div class="muted">' + p.displayName + ' · ' + p.ip + '</div></div></div>'
    ).join('') : '<div class="muted">Bağlı cihaz yok.</div>';
    document.getElementById('sessionsList').innerHTML = ss.sessions.length ? ss.sessions.map(s =>
      '<div class="row"><div><b>' + s.callerId + ' → ' + s.calleeId + '</b><div class="muted">' + s.sessionId + '</div></div><button class="btn btn-red" onclick="killSession(\\'' + s.sessionId + '\\')">Sonlandır</button></div>'
    ).join('') : '<div class="muted">Aktif oturum yok.</div>';
    document.getElementById('logsList').innerHTML = lg.logs.map(l =>
      '<div class="row"><div><span class="badge">' + l.event + '</span> ' + l.detail + '</div><div class="muted">' + new Date(l.timestamp).toLocaleTimeString('tr-TR') + '</div></div>'
    ).join('') || '<div class="muted">Kayıt yok.</div>';
  } catch {}
}
async function saveSecurity() {
  const ipWhitelist = document.getElementById('whitelist').value.split(/[\\n,]/).map(s => s.trim()).filter(Boolean);
  const turnUrls = document.getElementById('turnUrls').value.split(/[\\n,]/).map(s => s.trim()).filter(Boolean);
  const lanOnlyMode = document.getElementById('lanOnly').checked;
  await api('/admin-api/security', { method: 'PUT', body: JSON.stringify({ ipWhitelist, lanOnlyMode, turnUrls }) });
  document.getElementById('secMsg').textContent = 'Güvenlik ayarları kaydedildi.';
  setTimeout(() => document.getElementById('secMsg').textContent = '', 2500);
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
if (token) showDash();
setInterval(() => { if (token) loadAll(); }, 5000);
</script>
</body>
</html>`;

export function startAdminServer(opts: {
  adminPort: number;
  adminHost: string;
  identity: ServerIdentity;
  signaling: AysSignalingServer;
  getSecurity: () => SecuritySettings;
  updateSecurity: (patch: Partial<SecuritySettings>) => SecuritySettings;
}) {
  const app = express();
  app.use(express.json());

  const loaded = loadOrCreateAdminAuth();
  let auth = loaded.auth;
  const activeTokens = new Set<string>();

  const requireAuth: express.RequestHandler = (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token || !activeTokens.has(token)) {
      res.status(401).json({ error: 'Yetkisiz erişim' });
      return;
    }
    next();
  };

  app.get('/', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(ADMIN_HTML);
  });

  app.post('/admin-api/login', (req, res) => {
    const { password } = req.body as { password?: string };
    if (!password || hashPass(password) !== auth.passwordHash) {
      res.status(401).json({ error: 'Yönetici şifresi hatalı.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    activeTokens.add(token);
    res.json({ token });
  });

  app.get('/admin-api/status', requireAuth, (_req, res) => {
    res.json({
      publicKey: opts.identity.publicKey,
      createdAt: opts.identity.createdAt,
      peersOnline: opts.signaling.getPeers().length,
      activeSessions: opts.signaling.getSessions().length,
    });
  });

  app.get('/admin-api/peers', requireAuth, (_req, res) => {
    res.json({ peers: opts.signaling.getPeers() });
  });

  app.get('/admin-api/sessions', requireAuth, (_req, res) => {
    res.json({ sessions: opts.signaling.getSessions() });
  });

  app.delete('/admin-api/sessions/:id', requireAuth, (req, res) => {
    opts.signaling.terminateSession(String(req.params.id), 'Sunucu yöneticisi oturumu sonlandırdı.');
    res.json({ ok: true });
  });

  app.get('/admin-api/logs', requireAuth, (_req, res) => {
    res.json({ logs: opts.signaling.getLogs() });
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

  app.listen(opts.adminPort, opts.adminHost, () => {
    console.log(`  Admin Yönetim Paneli → http://${opts.adminHost}:${opts.adminPort}`);
    if (loaded.initialPlaintext) {
      console.log(`  İlk Admin Şifresi    → ${loaded.initialPlaintext} (Panelden değiştirebilirsiniz)`);
    }
  });
}
