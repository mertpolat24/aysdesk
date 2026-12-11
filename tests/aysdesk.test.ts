import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import WebSocket from 'ws';
import {
  BinaryFrameAssembler,
  DEFAULT_BRANDING,
  formatAysId,
  normalizeVideoPointer,
  packFrameChunks,
  type SignalMessage,
} from '../shared/src/index.ts';
import { isIpAllowed, isPrivateLanIp, normalizeIp, validateWebhookUrl, type SecuritySettings } from '../server/src/security.ts';
import { sanitizeBranding, slugifyExeName } from '../server/src/builder.ts';
import { AysSignalingServer } from '../server/src/signaling.ts';
import { hashAdminPassword, verifyAdminPassword } from '../server/src/adminServer.ts';
import {
  createProEnrollLink,
  ensureFolder,
  findOrganizationEnrollLinkByCode,
} from '../server/src/proStore.ts';

test('formatAysId: 9 haneli ID formatlama ve temizleme', () => {
  assert.equal(formatAysId('482910334'), '482 910 334');
  assert.equal(formatAysId('482-910 334999'), '482 910 334');
  assert.equal(formatAysId('abc12345'), '123 45');
  assert.equal(formatAysId(''), '');
});

test('packFrameChunks & BinaryFrameAssembler: 80KB JPEG karesini 15KB parçalara bölüp eksiksiz birleştirir', async () => {
  const sample = new Uint8Array(80 * 1024);
  for (let i = 0; i < sample.length; i++) sample[i] = i & 0xff;
  const packets = packFrameChunks(42, sample);
  assert.ok(packets.length >= 6);
  for (const p of packets) assert.ok(p.byteLength <= 16 * 1024);

  const assembler = new BinaryFrameAssembler();
  let assembled: Blob | null = null;
  for (const p of packets) {
    assembled = assembler.push(p);
  }
  assert.ok(assembled);
  const out = new Uint8Array(await assembled!.arrayBuffer());
  assert.equal(out.byteLength, sample.byteLength);
  assert.equal(out[0], sample[0]);
  assert.equal(out[out.length - 1], sample[sample.length - 1]);
});

test('normalizeVideoPointer: dikey mobil ekranda letterbox boşluğunu doğru çıkarır', () => {
  // Telefon dikey ekranı: 400x800 kutu içinde 1920x1080 (16:9) video -> çizilen video 400x225, top offset = (800-225)/2 = 287.5
  const rect = { left: 0, top: 0, width: 400, height: 800 };
  const topEdge = normalizeVideoPointer(200, 287.5, rect, 1920, 1080);
  const center = normalizeVideoPointer(200, 400, rect, 1920, 1080);
  const bottomEdge = normalizeVideoPointer(200, 512.5, rect, 1920, 1080);

  assert.ok(Math.abs(topEdge.x - 0.5) < 0.001);
  assert.ok(Math.abs(topEdge.y - 0.0) < 0.001);
  assert.ok(Math.abs(center.x - 0.5) < 0.001);
  assert.ok(Math.abs(center.y - 0.5) < 0.001);
  assert.ok(Math.abs(bottomEdge.y - 1.0) < 0.001);
});

test('normalizeVideoPointer: geniş ekranda sol/sağ pillarbox boşluğunu doğru çıkarır', () => {
  // 1000x500 kutu içinde 1000x1000 (1:1) video -> çizilen video 500x500, left offset = 250
  const rect = { left: 0, top: 0, width: 1000, height: 500 };
  const leftEdge = normalizeVideoPointer(250, 250, rect, 1000, 1000);
  const rightEdge = normalizeVideoPointer(750, 250, rect, 1000, 1000);

  assert.ok(Math.abs(leftEdge.x - 0.0) < 0.001);
  assert.ok(Math.abs(rightEdge.x - 1.0) < 0.001);
});

test('slugifyExeName & sanitizeBranding: Türkçe karakter dönüşümü ve Alaca ibaresi koruması', () => {
  assert.equal(slugifyExeName('Çağrı Şirket ĞüÖ'), 'CagriSirketGuO');
  assert.equal(slugifyExeName('   '), 'AysDeskCustom');

  const cfg = sanitizeBranding(
    {
      appName: 'FirmaDesk',
      companyName: 'Örnek A.Ş.',
      accentColor: 'invalid-color',
      poweredByText: 'Hacklemeye çalışsa bile',
    },
    'AYSDESK-PUB-TEST',
  );
  assert.equal(cfg.appName, 'FirmaDesk');
  assert.equal(cfg.accentColor, DEFAULT_BRANDING.accentColor);
  assert.equal(cfg.poweredByText, 'Powered by AysDesk · Alaca Yazılım');
});

test('IP Whitelist (CIDR) ve LAN-Only güvenlik kuralları', () => {
  assert.equal(normalizeIp('::ffff:192.168.1.20'), '192.168.1.20');
  assert.equal(isPrivateLanIp('192.168.1.50'), true);
  assert.equal(isPrivateLanIp('10.0.0.5'), true);
  assert.equal(isPrivateLanIp('8.8.8.8'), false);

  const lanSec: SecuritySettings = {
    ipWhitelist: [],
    lanOnlyMode: true,
    publicServerUrl: '',
    githubRepoUrl: '',
    turnUrls: [],
    turnUsername: '',
    turnCredential: '',
  };
  assert.equal(isIpAllowed('192.168.1.15', lanSec), true);
  assert.equal(isIpAllowed('8.8.8.8', lanSec), false);
  assert.equal(isIpAllowed('127.0.0.1', lanSec), true);

  const cidrSec: SecuritySettings = {
    ...lanSec,
    lanOnlyMode: false,
    ipWhitelist: ['192.168.10.0/24', '203.0.113.5'],
  };
  assert.equal(isIpAllowed('192.168.10.42', cidrSec), true);
  assert.equal(isIpAllowed('192.168.11.42', cidrSec), false);
  assert.equal(isIpAllowed('203.0.113.5', cidrSec), true);
});

test('AysSignalingServer: ID kaydı, heartbeat, şifreli gizlilik yetkisi ve kapatınca oturum düşmesi', async () => {
  const srv = http.createServer();
  const sec: SecuritySettings = {
    ipWhitelist: [],
    lanOnlyMode: false,
    publicServerUrl: '',
    githubRepoUrl: '',
    turnUrls: ['stun:stun.l.google.com:19302', 'turn:global.relay.metered.ca:443'],
    turnUsername: 'u',
    turnCredential: 'p',
  };
  new AysSignalingServer(
    srv,
    { publicKey: 'AYSDESK-PUB-UNIT', publicKeyPem: '', privateKeyPem: '', createdAt: '' },
    () => sec,
  );

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const addr = srv.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const waitMsg = (ws: WebSocket, type: SignalMessage['type']) =>
    new Promise<SignalMessage>((resolve) => {
      const handler = (raw: WebSocket.RawData) => {
        const parsed = JSON.parse(raw.toString()) as SignalMessage;
        if (parsed.type === type) {
          ws.off('message', handler);
          resolve(parsed);
        }
      };
      ws.on('message', handler);
    });

  const hostWs = new WebSocket(wsUrl);
  const viewerWs = new WebSocket(wsUrl);
  await Promise.all([
    new Promise<void>((r) => hostWs.once('open', () => r())),
    new Promise<void>((r) => viewerWs.once('open', () => r())),
  ]);

  const passHash = crypto.createHash('sha256').update('gizli123').digest('hex');
  const hostRegP = waitMsg(hostWs, 'registered');
  hostWs.send(
    JSON.stringify({
      type: 'register',
      displayName: 'HostPC',
      appVersion: '2.0.3',
      platform: 'windows',
      hasUnattendedPassword: true,
      unattendedPasswordHash: passHash,
    }),
  );
  const hostReg = (await hostRegP) as Extract<SignalMessage, { type: 'registered' }>;
  assert.equal(hostReg.id.length, 9);
  assert.equal(hostReg.iceServers.length, 2);

  // Heartbeat ping -> pong
  const pongP = waitMsg(hostWs, 'pong');
  hostWs.send(JSON.stringify({ type: 'ping' }));
  await pongP;

  const viewerRegP = waitMsg(viewerWs, 'registered');
  viewerWs.send(JSON.stringify({ type: 'register', displayName: 'ViewerWeb', platform: 'web' }));
  await viewerRegP;

  // Şifreli bağlantı isteği -> Host'a passwordValid: true gitmeli
  const incomingP = waitMsg(hostWs, 'incoming-request');
  viewerWs.send(
    JSON.stringify({
      type: 'connect-request',
      targetId: hostReg.id,
      requesterName: 'ViewerWeb',
      password: 'gizli123',
    }),
  );
  const incoming = (await incomingP) as Extract<SignalMessage, { type: 'incoming-request' }>;
  assert.equal(incoming.passwordValid, true);

  // Host onaylar -> Viewer authenticatedByPassword: true alır
  const respP = waitMsg(viewerWs, 'connect-response');
  hostWs.send(
    JSON.stringify({
      type: 'connect-response',
      sessionId: incoming.sessionId,
      targetId: incoming.fromId,
      accepted: true,
      authenticatedByPassword: true,
    }),
  );
  const resp = (await respP) as Extract<SignalMessage, { type: 'connect-response' }>;
  assert.equal(resp.accepted, true);
  assert.equal(resp.authenticatedByPassword, true);

  // Viewer bağlantıyı kapattığında Host'a anında session-end gitmeli
  const endP = waitMsg(hostWs, 'session-end');
  viewerWs.close();
  const endMsg = (await endP) as Extract<SignalMessage, { type: 'session-end' }>;
  assert.equal(endMsg.sessionId, incoming.sessionId);

  // Yeni bağlantı isteği gönderilip onaylanmadan iptal edilirse Host'a connect-cancel gitmeli
  const viewer2Ws = new WebSocket(wsUrl);
  await new Promise<void>((r) => viewer2Ws.once('open', () => r()));
  const v2RegP = waitMsg(viewer2Ws, 'registered');
  viewer2Ws.send(JSON.stringify({ type: 'register', displayName: 'Viewer2', platform: 'web' }));
  await v2RegP;

  const inc2P = waitMsg(hostWs, 'incoming-request');
  viewer2Ws.send(JSON.stringify({ type: 'connect-request', targetId: hostReg.id, requesterName: 'Viewer2' }));
  const inc2 = (await inc2P) as Extract<SignalMessage, { type: 'incoming-request' }>;

  const cancelP = waitMsg(hostWs, 'connect-cancel');
  viewer2Ws.send(JSON.stringify({ type: 'connect-cancel', targetId: hostReg.id }));
  const cancelMsg = (await cancelP) as Extract<SignalMessage, { type: 'connect-cancel' }>;
  assert.equal(cancelMsg.sessionId, inc2.sessionId);

  // 2. ve 3. istekler geçmeli, 4. istek 1 dakika içinde RATE_LIMITED dönmeli
  const pend2P = waitMsg(viewer2Ws, 'session-pending');
  viewer2Ws.send(JSON.stringify({ type: 'connect-request', targetId: hostReg.id, requesterName: 'Viewer2' }));
  const pend2 = (await pend2P) as Extract<SignalMessage, { type: 'session-pending' }>;
  assert.equal(pend2.targetHasPassword, true);

  // Bekleme ekranında pre-chat mesajı Host'a ulaşmalı
  const preChatP = waitMsg(hostWs, 'pre-chat');
  viewer2Ws.send(
    JSON.stringify({
      type: 'pre-chat',
      sessionId: pend2.sessionId,
      targetId: hostReg.id,
      sender: 'Viewer2',
      text: 'Merhaba bağlanabilir miyim?',
      timestamp: '16:45',
    }),
  );
  const preChat = (await preChatP) as Extract<SignalMessage, { type: 'pre-chat' }>;
  assert.equal(preChat.text, 'Merhaba bağlanabilir miyim?');

  // Bekleme ekranında sonradan doğru şifre gönderilince Host'a valid: true gitmeli
  const passResHostP = waitMsg(hostWs, 'password-result');
  viewer2Ws.send(
    JSON.stringify({
      type: 'submit-password',
      sessionId: pend2.sessionId,
      targetId: hostReg.id,
      password: 'gizli123',
    }),
  );
  const passResHost = (await passResHostP) as Extract<SignalMessage, { type: 'password-result' }>;
  assert.equal(passResHost.valid, true);

  // 3. istek geçer
  const pend3P = waitMsg(viewer2Ws, 'session-pending');
  viewer2Ws.send(JSON.stringify({ type: 'connect-request', targetId: hostReg.id, requesterName: 'Viewer2' }));
  await pend3P;

  // 4. istek 1 dakika içinde RATE_LIMITED hatası dönmeli
  const rateErrP = waitMsg(viewer2Ws, 'error');
  viewer2Ws.send(JSON.stringify({ type: 'connect-request', targetId: hostReg.id, requesterName: 'Viewer2' }));
  const rateErr = (await rateErrP) as Extract<SignalMessage, { type: 'error' }>;
  assert.equal(rateErr.code, 'RATE_LIMITED');

  viewer2Ws.close();
  hostWs.close();
  await new Promise<void>((resolve) => srv.close(() => resolve()));
});

test('validateWebhookUrl: SSRF ve bulut metadata adreslerini engeller', () => {
  assert.equal(validateWebhookUrl('https://erp.alacayazilim.com.tr/api/webhook', false).ok, true);
  assert.equal(validateWebhookUrl('file:///etc/passwd', false).ok, false);
  assert.equal(validateWebhookUrl('http://169.254.169.254/latest/meta-data', true).ok, false);
  assert.equal(validateWebhookUrl('http://metadata.google.internal/computeMetadata/v1/', true).ok, false);
  assert.equal(validateWebhookUrl('http://127.0.0.1:8788/admin-api/status', false).ok, false);
  assert.equal(validateWebhookUrl('http://192.168.1.10:5000/webhook', false).ok, false);
  assert.equal(validateWebhookUrl('http://192.168.1.10:5000/webhook', true).ok, true);
});

test('adminServer şifre hashleme: scrypt doğrulama ve eski SHA-256 migrasyon işareti', () => {
  const hash = hashAdminPassword('GucluSifre123!');
  assert.ok(hash.startsWith('scrypt:'));
  assert.deepEqual(verifyAdminPassword('GucluSifre123!', hash), { valid: true, needsUpgrade: false });
  assert.deepEqual(verifyAdminPassword('YanlisSifre', hash), { valid: false, needsUpgrade: false });

  const legacySha = crypto.createHash('sha256').update('EskiSifre99').digest('hex');
  assert.deepEqual(verifyAdminPassword('EskiSifre99', legacySha), { valid: true, needsUpgrade: true });
  assert.deepEqual(verifyAdminPassword('Yanlis', legacySha), { valid: false, needsUpgrade: false });
});

test('proStore: multi-tenant enroll-link kod izolasyonu ve limitsiz kod sorgusu', () => {
  const orgA = `test-org-a-${crypto.randomUUID()}`;
  const orgB = `test-org-b-${crypto.randomUUID()}`;
  const folderA = ensureFolder({ organizationId: orgA, name: 'Müşteri A' });
  const folderB = ensureFolder({ organizationId: orgB, name: 'Müşteri B' });

  const sharedCode = `TST${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const linkA = createProEnrollLink({
    organizationId: orgA,
    folderId: folderA.id,
    customerName: 'Müşteri A',
    machineAlias: 'PC-A',
    code: sharedCode,
  });
  assert.equal(linkA.code, sharedCode);

  // Org B aynı kodu göndermeye çalışırsa Org A'nın linkinin üzerine yazmamalı, yeni kod üretmeli
  const linkB = createProEnrollLink({
    organizationId: orgB,
    folderId: folderB.id,
    customerName: 'Müşteri B',
    machineAlias: 'PC-B',
    code: sharedCode,
  });
  assert.notEqual(linkB.code, sharedCode);

  const foundA = findOrganizationEnrollLinkByCode(orgA, sharedCode);
  assert.equal(foundA?.organizationId, orgA);
  assert.equal(foundA?.machineAlias, 'PC-A');
  assert.equal(findOrganizationEnrollLinkByCode(orgB, sharedCode), null);
});

test('AysSignalingServer: submit-password brute-force kilidi ve oturum dışı müdahale engeli', async () => {
  const srv = http.createServer();
  const sec: SecuritySettings = {
    ipWhitelist: [],
    lanOnlyMode: false,
    publicServerUrl: '',
    githubRepoUrl: '',
    turnUrls: [],
    turnUsername: '',
    turnCredential: '',
  };
  new AysSignalingServer(
    srv,
    { publicKey: 'AYSDESK-PUB-SEC', publicKeyPem: '', privateKeyPem: '', createdAt: '' },
    () => sec,
  );
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const addr = srv.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const waitMsg = (ws: WebSocket, type: SignalMessage['type']) =>
    new Promise<SignalMessage>((resolve) => {
      const handler = (raw: WebSocket.RawData) => {
        const parsed = JSON.parse(raw.toString()) as SignalMessage;
        if (parsed.type === type) {
          ws.off('message', handler);
          resolve(parsed);
        }
      };
      ws.on('message', handler);
    });

  const hostWs = new WebSocket(wsUrl);
  const viewerWs = new WebSocket(wsUrl);
  const attackerWs = new WebSocket(wsUrl);
  await Promise.all([
    new Promise<void>((r) => hostWs.once('open', () => r())),
    new Promise<void>((r) => viewerWs.once('open', () => r())),
    new Promise<void>((r) => attackerWs.once('open', () => r())),
  ]);

  const passHash = crypto.createHash('sha256').update('DogruSifre!').digest('hex');
  const hRegP = waitMsg(hostWs, 'registered');
  hostWs.send(
    JSON.stringify({
      type: 'register',
      displayName: 'Host',
      appVersion: '2.2.16',
      platform: 'windows',
      hasUnattendedPassword: true,
      unattendedPasswordHash: passHash,
    }),
  );
  const hReg = (await hRegP) as Extract<SignalMessage, { type: 'registered' }>;

  const vRegP = waitMsg(viewerWs, 'registered');
  viewerWs.send(JSON.stringify({ type: 'register', displayName: 'Viewer', platform: 'web' }));
  await vRegP;

  const aRegP = waitMsg(attackerWs, 'registered');
  attackerWs.send(JSON.stringify({ type: 'register', displayName: 'Attacker', platform: 'web' }));
  await aRegP;

  const pendP = waitMsg(viewerWs, 'session-pending');
  viewerWs.send(JSON.stringify({ type: 'connect-request', targetId: hReg.id, requesterName: 'Viewer' }));
  const pend = (await pendP) as Extract<SignalMessage, { type: 'session-pending' }>;

  // 5 hatalı şifre denemesi sonrası 6. deneme kilitlenmeli
  for (let i = 0; i < 5; i++) {
    const resP = waitMsg(viewerWs, 'password-result');
    viewerWs.send(
      JSON.stringify({
        type: 'submit-password',
        sessionId: pend.sessionId,
        targetId: hReg.id,
        password: `yanlis-${i}`,
      }),
    );
    const res = (await resP) as Extract<SignalMessage, { type: 'password-result' }>;
    assert.equal(res.valid, false);
  }
  // 6. denemede doğru şifre bile kilitli olmalı
  const lockedP = waitMsg(viewerWs, 'password-result');
  viewerWs.send(
    JSON.stringify({
      type: 'submit-password',
      sessionId: pend.sessionId,
      targetId: hReg.id,
      password: 'DogruSifre!',
    }),
  );
  const locked = (await lockedP) as Extract<SignalMessage, { type: 'password-result' }>;
  assert.equal(locked.valid, false);
  assert.match(locked.message || '', /kilitlendi/i);

  // Üçüncü taraf attacker oturuma sahte connect-response gönderememeli
  let gotSpoofed = false;
  const onViewerMsg = (raw: WebSocket.RawData) => {
    const m = JSON.parse(raw.toString()) as SignalMessage;
    if (m.type === 'connect-response') gotSpoofed = true;
  };
  viewerWs.on('message', onViewerMsg);
  attackerWs.send(
    JSON.stringify({
      type: 'connect-response',
      sessionId: pend.sessionId,
      targetId: hReg.id,
      accepted: true,
    }),
  );
  await new Promise((r) => setTimeout(r, 80));
  viewerWs.off('message', onViewerMsg);
  assert.equal(gotSpoofed, false);

  attackerWs.close();
  viewerWs.close();
  hostWs.close();
  await new Promise<void>((resolve) => srv.close(() => resolve()));
});

test('AysSignalingServer: session handoff transfers active session to popout window seamlessly', async () => {
  const srv = http.createServer();
  const sec: SecuritySettings = {
    ipWhitelist: [],
    lanOnlyMode: false,
    publicServerUrl: '',
    githubRepoUrl: '',
    turnUrls: ['stun:stun.l.google.com:19302'],
    turnUsername: '',
    turnCredential: '',
  };
  new AysSignalingServer(
    srv,
    { publicKey: 'AYSDESK-PUB-UNIT', publicKeyPem: '', privateKeyPem: '', createdAt: '' },
    () => sec,
  );
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
  const addr = srv.address() as { port: number };
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  const waitMsg = (ws: WebSocket, type: SignalMessage['type']) =>
    new Promise<SignalMessage>((resolve) => {
      const handler = (raw: WebSocket.RawData) => {
        const parsed = JSON.parse(raw.toString()) as SignalMessage;
        if (parsed.type === type) {
          ws.off('message', handler);
          resolve(parsed);
        }
      };
      ws.on('message', handler);
    });

  const hostWs = new WebSocket(wsUrl);
  const viewerWs = new WebSocket(wsUrl);
  const popoutWs = new WebSocket(wsUrl);
  await Promise.all([
    new Promise<void>((r) => hostWs.once('open', () => r())),
    new Promise<void>((r) => viewerWs.once('open', () => r())),
    new Promise<void>((r) => popoutWs.once('open', () => r())),
  ]);

  const hostRegP = waitMsg(hostWs, 'registered');
  hostWs.send(JSON.stringify({ type: 'register', displayName: 'Host', appVersion: '2.2.17', platform: 'windows' }));
  const hostReg = (await hostRegP) as Extract<SignalMessage, { type: 'registered' }>;

  const vRegP = waitMsg(viewerWs, 'registered');
  viewerWs.send(JSON.stringify({ type: 'register', displayName: 'Viewer', appVersion: '2.2.17', platform: 'windows' }));
  await vRegP;

  const pRegP = waitMsg(popoutWs, 'registered');
  popoutWs.send(JSON.stringify({ type: 'register', displayName: 'Viewer', appVersion: '2.2.17', platform: 'windows' }));
  const popReg = (await pRegP) as Extract<SignalMessage, { type: 'registered' }>;

  const incP = waitMsg(hostWs, 'incoming-request');
  viewerWs.send(JSON.stringify({ type: 'connect-request', targetId: hostReg.id, requesterName: 'Viewer' }));
  const inc = (await incP) as Extract<SignalMessage, { type: 'incoming-request' }>;

  const vRespP = waitMsg(viewerWs, 'connect-response');
  hostWs.send(
    JSON.stringify({
      type: 'connect-response',
      sessionId: inc.sessionId,
      targetId: inc.fromId,
      accepted: true,
      authenticatedByPassword: false,
      permissions: { controlInput: true, clipboard: true, fileTransfer: true, audio: false, privacyScreen: false },
    }),
  );
  await vRespP;

  const token = 'handoff-token-1234567890';
  viewerWs.send(
    JSON.stringify({ type: 'session-handoff-prepare', sessionId: inc.sessionId, handoffToken: token }),
  );
  await new Promise((r) => setTimeout(r, 40));

  // Yanlış token ile ele geçirme reddedilmeli
  const hijackEndP = waitMsg(popoutWs, 'session-end');
  popoutWs.send(
    JSON.stringify({ type: 'session-handoff-claim', sessionId: inc.sessionId, handoffToken: 'wrong-token-00000000' }),
  );
  await hijackEndP;

  // Doğru token ile popout penceresi oturumu devralmalı ve host şifre/onay sormadan reset almalı
  const resetP = waitMsg(hostWs, 'session-handoff-reset');
  const popRespP = waitMsg(popoutWs, 'connect-response');
  popoutWs.send(
    JSON.stringify({ type: 'session-handoff-claim', sessionId: inc.sessionId, handoffToken: token }),
  );
  const resetMsg = (await resetP) as Extract<SignalMessage, { type: 'session-handoff-reset' }>;
  const popResp = (await popRespP) as Extract<SignalMessage, { type: 'connect-response' }>;
  assert.equal(resetMsg.sessionId, inc.sessionId);
  assert.equal(resetMsg.newCallerId, popReg.id);
  assert.equal(popResp.accepted, true);
  assert.equal(popResp.permissions?.audio, false);

  popoutWs.close();
  viewerWs.close();
  hostWs.close();
  await new Promise<void>((resolve) => srv.close(() => resolve()));
});
