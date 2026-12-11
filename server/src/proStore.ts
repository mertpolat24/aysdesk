import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type ProUserRole = 'owner' | 'admin' | 'agent';

export interface ProOrganization {
  id: string;
  name: string;
  slug: string;
  apiKey: string;
  webhookUrl: string;
  webhookSecret: string;
  createdAt: string;
}

export interface ProUser {
  id: string;
  organizationId: string;
  email: string;
  fullName: string;
  role: ProUserRole;
  passwordHash: string;
  isActive: boolean;
  tokenVersion: number;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ProFolder {
  id: string;
  organizationId: string;
  parentId?: string | null;
  name: string;
  externalId?: string;
  externalCode?: string;
  createdAt: string;
}

export interface ProDevice {
  id: string;
  organizationId: string;
  folderId: string;
  aysDeskId: string;
  machineAlias: string;
  machineName?: string;
  windowsUser?: string;
  appVersion?: string;
  encryptedPassword?: string;
  notes?: string;
  lastEnrolledAt?: string;
  lastConnectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProEnrollLink {
  code: string;
  organizationId: string;
  folderId: string;
  customerName: string;
  machineAlias: string;
  presetPasswordEncrypted?: string;
  callbackUrl?: string;
  callbackSecret?: string;
  expiresAt: string;
  usedAt?: string;
  enrolledAysDeskId?: string;
  createdAt: string;
}

interface ProDatabase {
  setupCompleted?: boolean;
  organizations: ProOrganization[];
  users: ProUser[];
  folders: ProFolder[];
  devices: ProDevice[];
  enrollLinks: ProEnrollLink[];
}

export interface ProTokenPayload {
  sub: string;
  orgId: string;
  role: ProUserRole;
  tv: number;
  exp: number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function dataDir(): string {
  const dir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function dbPath(): string {
  return path.join(dataDir(), 'aysdesk-pro.json');
}

function masterKeyPath(): string {
  return path.join(dataDir(), '.pro-master.key');
}

let cachedMasterKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;
  const envSecret = (process.env.AYSDESK_DATA_SECRET || '').trim();
  if (envSecret) {
    cachedMasterKey = crypto.createHash('sha256').update(envSecret).digest();
    return cachedMasterKey;
  }
  const kp = masterKeyPath();
  if (fs.existsSync(kp)) {
    const hex = fs.readFileSync(kp, 'utf-8').trim();
    if (hex.length === 64) {
      cachedMasterKey = Buffer.from(hex, 'hex');
      return cachedMasterKey;
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(kp, generated.toString('hex'), { mode: 0o600 });
  cachedMasterKey = generated;
  return cachedMasterKey;
}

export function encryptSecret(plainText?: string | null): string | undefined {
  if (!plainText || !plainText.trim()) return undefined;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getMasterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText.trim(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64');
}

export function decryptSecret(cipherText?: string | null): string | undefined {
  if (!cipherText) return undefined;
  try {
    const raw = Buffer.from(cipherText, 'base64');
    if (raw.length < 28) return undefined;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const data = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getMasterKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signProToken(user: ProUser, ttlSeconds = 60 * 60 * 24 * 7): string {
  const payload: ProTokenPayload = {
    sub: user.id,
    orgId: user.organizationId,
    role: user.role,
    tv: user.tokenVersion,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getMasterKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyProToken(token: string): ProTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', getMasterKey()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ProTokenPayload;
    if (!payload.sub || !payload.orgId || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function normalizeAysId(raw: string): string {
  return (raw || '').replace(/\D/g, '');
}

function generateCode(len = 8): string {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function slugify(input: string): string {
  return input
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'org';
}

let dbCache: ProDatabase | null = null;

function loadDb(): ProDatabase {
  if (dbCache) return dbCache;
  const p = dbPath();
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8')) as Partial<ProDatabase>;
      dbCache = {
        setupCompleted: Boolean(parsed.setupCompleted),
        organizations: Array.isArray(parsed.organizations) ? parsed.organizations : [],
        users: Array.isArray(parsed.users) ? parsed.users : [],
        folders: Array.isArray(parsed.folders) ? parsed.folders : [],
        devices: Array.isArray(parsed.devices) ? parsed.devices : [],
        enrollLinks: Array.isArray(parsed.enrollLinks) ? parsed.enrollLinks : [],
      };
      return dbCache;
    } catch {
      // fall through to empty db
    }
  }
  dbCache = {
    organizations: [],
    users: [],
    folders: [],
    devices: [],
    enrollLinks: [],
  };
  return dbCache;
}

function saveDb(): void {
  if (!dbCache) return;
  const p = dbPath();
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dbCache, null, 2), 'utf-8');
  fs.renameSync(tmp, p);
}

export function ensureBootstrapOrganization(): {
  organization: ProOrganization;
  createdBootstrap: boolean;
} {
  const db = loadDb();
  if (db.organizations.length > 0) {
    return { organization: db.organizations[0], createdBootstrap: false };
  }

  const orgName = (process.env.AYSDESK_BOOTSTRAP_ORG || 'Alaca Yazılım').trim();
  const ownerEmail = (process.env.AYSDESK_BOOTSTRAP_EMAIL || 'admin@aysdesk.local').trim().toLowerCase();
  const envPass = (process.env.AYSDESK_BOOTSTRAP_PASSWORD || '').trim();
  const ownerPass = envPass || crypto.randomBytes(12).toString('base64url');

  const apiKey = (process.env.AYSDESK_INTEGRATION_KEY || '').trim() || `ays_${crypto.randomBytes(24).toString('hex')}`;
  const webhookSecret = crypto.randomBytes(24).toString('hex');

  const org: ProOrganization = {
    id: crypto.randomUUID(),
    name: orgName,
    slug: slugify(orgName),
    apiKey,
    webhookUrl: '',
    webhookSecret,
    createdAt: new Date().toISOString(),
  };

  const owner: ProUser = {
    id: crypto.randomUUID(),
    organizationId: org.id,
    email: ownerEmail,
    fullName: 'Administrator',
    role: 'owner',
    passwordHash: hashPassword(ownerPass),
    isActive: true,
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
  };

  db.organizations.push(org);
  db.users.push(owner);
  saveDb();

  if (!envPass) {
    try {
      const credFile = path.join(dataDir(), 'bootstrap-owner.txt');
      fs.writeFileSync(
        credFile,
        `Organization: ${org.name}\nEmail: ${ownerEmail}\nPassword: ${ownerPass}\n`,
        { encoding: 'utf-8', mode: 0o600 },
      );
    } catch {
      // ignore
    }
  }

  return { organization: org, createdBootstrap: true };
}

export function findOrganizationByApiKey(apiKey: string): ProOrganization | null {
  const key = (apiKey || '').trim();
  if (!key) return null;
  const db = loadDb();
  const keyBuf = Buffer.from(key);
  for (const org of db.organizations) {
    const orgBuf = Buffer.from(org.apiKey);
    if (orgBuf.length === keyBuf.length && crypto.timingSafeEqual(orgBuf, keyBuf)) {
      return org;
    }
  }
  return null;
}

export function getOrganizationById(orgId: string): ProOrganization | null {
  return loadDb().organizations.find((o) => o.id === orgId) || null;
}

export function updateOrganizationIntegration(
  orgId: string,
  patch: { name?: string; webhookUrl?: string; webhookSecret?: string; rotateApiKey?: boolean },
): ProOrganization | null {
  const db = loadDb();
  const org = db.organizations.find((o) => o.id === orgId);
  if (!org) return null;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    org.name = patch.name.trim();
    org.slug = slugify(org.name);
  }
  if (typeof patch.webhookUrl === 'string') {
    org.webhookUrl = patch.webhookUrl.trim();
  }
  if (typeof patch.webhookSecret === 'string' && patch.webhookSecret.trim()) {
    org.webhookSecret = patch.webhookSecret.trim();
  }
  if (patch.rotateApiKey) {
    org.apiKey = `ays_${crypto.randomBytes(24).toString('hex')}`;
  }
  saveDb();
  return org;
}

export function isProSetupPending(): boolean {
  const db = loadDb();
  if (db.setupCompleted) return false;
  if (db.users.some((u) => Boolean(u.lastLoginAt))) return false;
  return true;
}

export function completeInitialProSetup(input: {
  organizationName: string;
  fullName: string;
  email: string;
  password: string;
}): { user: ProUser; organization: ProOrganization } {
  if (!isProSetupPending()) {
    throw new Error('İlk kurulum zaten tamamlandı.');
  }
  const db = loadDb();
  const orgName = input.organizationName.trim() || 'Alaca Yazılım';
  const email = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim() || email;

  let org = db.organizations[0];
  if (!org) {
    org = {
      id: crypto.randomUUID(),
      name: orgName,
      slug: slugify(orgName),
      apiKey: (process.env.AYSDESK_INTEGRATION_KEY || '').trim() || `ays_${crypto.randomBytes(24).toString('hex')}`,
      webhookUrl: '',
      webhookSecret: crypto.randomBytes(24).toString('hex'),
      createdAt: new Date().toISOString(),
    };
    db.organizations.push(org);
  } else {
    org.name = orgName;
    org.slug = slugify(orgName);
  }

  let owner = db.users.find((u) => u.organizationId === org.id && u.role === 'owner');
  if (!owner) {
    owner = {
      id: crypto.randomUUID(),
      organizationId: org.id,
      email,
      fullName,
      role: 'owner',
      passwordHash: hashPassword(input.password),
      isActive: true,
      tokenVersion: 1,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    db.users.push(owner);
  } else {
    owner.email = email;
    owner.fullName = fullName;
    owner.passwordHash = hashPassword(input.password);
    owner.isActive = true;
    owner.tokenVersion += 1;
    owner.lastLoginAt = new Date().toISOString();
  }

  db.setupCompleted = true;
  saveDb();

  const credFile = path.join(dataDir(), 'bootstrap-owner.txt');
  if (fs.existsSync(credFile)) {
    try {
      fs.unlinkSync(credFile);
    } catch {
      // ignore
    }
  }

  return { user: owner, organization: org };
}

export function authenticateProUser(email: string, password: string): { user: ProUser; organization: ProOrganization } | null {
  const db = loadDb();
  const normalized = (email || '').trim().toLowerCase();
  const user = db.users.find((u) => u.email === normalized && u.isActive);
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  const org = db.organizations.find((o) => o.id === user.organizationId);
  if (!org) return null;
  user.lastLoginAt = new Date().toISOString();
  saveDb();
  return { user, organization: org };
}

export function getActiveProUserFromToken(token: string): { user: ProUser; organization: ProOrganization } | null {
  const payload = verifyProToken(token);
  if (!payload) return null;
  const db = loadDb();
  const user = db.users.find(
    (u) => u.id === payload.sub && u.organizationId === payload.orgId && u.isActive && u.tokenVersion === payload.tv,
  );
  if (!user) return null;
  const org = db.organizations.find((o) => o.id === user.organizationId);
  if (!org) return null;
  return { user, organization: org };
}

export function listOrganizationUsers(orgId: string): ProUser[] {
  return loadDb().users.filter((u) => u.organizationId === orgId);
}

export function createOrganizationUser(input: {
  organizationId: string;
  email: string;
  fullName: string;
  password: string;
  role: ProUserRole;
}): ProUser {
  const db = loadDb();
  const email = input.email.trim().toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    throw new Error('Bu e-posta adresi zaten kayıtlı.');
  }
  const user: ProUser = {
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    email,
    fullName: input.fullName.trim() || email,
    role: input.role === 'owner' ? 'admin' : input.role,
    passwordHash: hashPassword(input.password),
    isActive: true,
    tokenVersion: 1,
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  saveDb();
  return user;
}

export function updateOrganizationUser(
  orgId: string,
  userId: string,
  patch: { fullName?: string; role?: ProUserRole; isActive?: boolean; password?: string },
): ProUser | null {
  const db = loadDb();
  const user = db.users.find((u) => u.id === userId && u.organizationId === orgId);
  if (!user) return null;
  if (typeof patch.fullName === 'string' && patch.fullName.trim()) {
    user.fullName = patch.fullName.trim();
  }
  if (patch.role && user.role !== 'owner') {
    user.role = patch.role === 'owner' ? 'admin' : patch.role;
  }
  if (typeof patch.isActive === 'boolean' && user.role !== 'owner') {
    user.isActive = patch.isActive;
    if (!patch.isActive) user.tokenVersion += 1;
  }
  if (typeof patch.password === 'string' && patch.password.length >= 6) {
    user.passwordHash = hashPassword(patch.password);
    user.tokenVersion += 1;
  }
  saveDb();
  return user;
}

export function deleteOrganizationUser(orgId: string, userId: string): boolean {
  const db = loadDb();
  const idx = db.users.findIndex((u) => u.id === userId && u.organizationId === orgId && u.role !== 'owner');
  if (idx < 0) return false;
  db.users.splice(idx, 1);
  saveDb();
  return true;
}

export function ensureFolder(input: {
  organizationId: string;
  name: string;
  parentId?: string | null;
  externalId?: string;
  externalCode?: string;
}): ProFolder {
  const db = loadDb();
  const extId = input.externalId?.trim();
  const parentId = input.parentId?.trim() || null;
  const cleanName = input.name.trim() || 'Genel';

  let folder = extId
    ? db.folders.find((f) => f.organizationId === input.organizationId && f.externalId === extId)
    : db.folders.find(
        (f) =>
          f.organizationId === input.organizationId &&
          (f.parentId || null) === parentId &&
          f.name.toLocaleLowerCase('tr-TR') === cleanName.toLocaleLowerCase('tr-TR'),
      );

  if (folder) {
    let dirty = false;
    if (cleanName && folder.name !== cleanName) {
      folder.name = cleanName;
      dirty = true;
    }
    if (input.externalCode && folder.externalCode !== input.externalCode.trim()) {
      folder.externalCode = input.externalCode.trim();
      dirty = true;
    }
    if (dirty) saveDb();
    return folder;
  }

  folder = {
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    parentId,
    name: cleanName,
    externalId: extId || undefined,
    externalCode: input.externalCode?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };
  db.folders.push(folder);
  saveDb();
  return folder;
}

export function listOrganizationFolders(orgId: string): ProFolder[] {
  return loadDb()
    .folders.filter((f) => f.organizationId === orgId)
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

export function deleteOrganizationFolder(orgId: string, folderId: string): boolean {
  const db = loadDb();
  if (!db.folders.some((f) => f.id === folderId && f.organizationId === orgId)) return false;
  const toDelete = new Set<string>([folderId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const f of db.folders) {
      if (f.organizationId === orgId && f.parentId && toDelete.has(f.parentId) && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        expanded = true;
      }
    }
  }
  db.folders = db.folders.filter((f) => !(f.organizationId === orgId && toDelete.has(f.id)));
  db.devices = db.devices.filter((d) => !(d.organizationId === orgId && toDelete.has(d.folderId)));
  saveDb();
  return true;
}

export function listOrganizationDevices(orgId: string): ProDevice[] {
  return loadDb().devices.filter((d) => d.organizationId === orgId);
}

export function findOrganizationIdsByAysDeskId(aysDeskId: string): string[] {
  const norm = normalizeAysId(aysDeskId);
  if (!norm) return [];
  const orgIds = new Set<string>();
  for (const d of loadDb().devices) {
    if (d.aysDeskId === norm) orgIds.add(d.organizationId);
  }
  return Array.from(orgIds);
}

export function upsertOrganizationDevice(input: {
  organizationId: string;
  folderId: string;
  aysDeskId: string;
  machineAlias: string;
  machineName?: string;
  windowsUser?: string;
  appVersion?: string;
  unattendedPassword?: string;
  updatePassword?: boolean;
  notes?: string;
  enrolledAt?: string;
}): ProDevice {
  const db = loadDb();
  const normalizedId = normalizeAysId(input.aysDeskId);
  const now = new Date().toISOString();
  const existing = db.devices.find(
    (d) => d.organizationId === input.organizationId && d.aysDeskId === normalizedId,
  );

  if (existing) {
    existing.folderId = input.folderId;
    if (input.machineAlias.trim()) existing.machineAlias = input.machineAlias.trim();
    if (input.machineName) existing.machineName = input.machineName.trim();
    if (input.windowsUser) existing.windowsUser = input.windowsUser.trim();
    if (input.appVersion) existing.appVersion = input.appVersion.trim();
    if (input.updatePassword !== false && input.unattendedPassword !== undefined) {
      existing.encryptedPassword = encryptSecret(input.unattendedPassword);
    }
    if (input.notes !== undefined) existing.notes = input.notes.trim() || undefined;
    if (input.enrolledAt) existing.lastEnrolledAt = input.enrolledAt;
    existing.updatedAt = now;
    saveDb();
    return existing;
  }

  const created: ProDevice = {
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    folderId: input.folderId,
    aysDeskId: normalizedId,
    machineAlias: input.machineAlias.trim() || normalizedId,
    machineName: input.machineName?.trim() || undefined,
    windowsUser: input.windowsUser?.trim() || undefined,
    appVersion: input.appVersion?.trim() || undefined,
    encryptedPassword: encryptSecret(input.unattendedPassword),
    notes: input.notes?.trim() || undefined,
    lastEnrolledAt: input.enrolledAt,
    createdAt: now,
    updatedAt: now,
  };
  db.devices.push(created);
  saveDb();
  return created;
}

export function updateOrganizationDevice(
  orgId: string,
  deviceId: string,
  patch: {
    folderId?: string;
    aysDeskId?: string;
    machineAlias?: string;
    unattendedPassword?: string;
    updatePassword?: boolean;
    notes?: string;
  },
): ProDevice | null {
  const db = loadDb();
  const device = db.devices.find((d) => d.organizationId === orgId && d.id === deviceId);
  if (!device) return null;

  if (patch.folderId) {
    const folderExists = db.folders.some((f) => f.organizationId === orgId && f.id === patch.folderId);
    if (folderExists) device.folderId = patch.folderId;
  }
  if (patch.aysDeskId !== undefined) {
    const norm = normalizeAysId(patch.aysDeskId);
    if (norm.length === 9) device.aysDeskId = norm;
  }
  if (patch.machineAlias !== undefined && patch.machineAlias.trim()) {
    device.machineAlias = patch.machineAlias.trim();
  }
  if (patch.notes !== undefined) {
    device.notes = patch.notes.trim() || undefined;
  }
  if (patch.updatePassword) {
    device.encryptedPassword = encryptSecret(patch.unattendedPassword);
  }
  device.updatedAt = new Date().toISOString();
  saveDb();
  return device;
}

export function findOrganizationDeviceByAysDeskId(orgId: string, aysDeskId: string): ProDevice | null {
  const norm = normalizeAysId(aysDeskId);
  if (norm.length !== 9) return null;
  return loadDb().devices.find((d) => d.organizationId === orgId && d.aysDeskId === norm) || null;
}

export function deleteOrganizationDevice(orgId: string, deviceIdOrAysId: string): boolean {
  const db = loadDb();
  const norm = normalizeAysId(deviceIdOrAysId);
  const idx = db.devices.findIndex(
    (d) => d.organizationId === orgId && (d.id === deviceIdOrAysId || (norm.length === 9 && d.aysDeskId === norm)),
  );
  if (idx < 0) return false;
  db.devices.splice(idx, 1);
  saveDb();
  return true;
}

export function createProEnrollLink(input: {
  organizationId: string;
  folderId: string;
  customerName: string;
  machineAlias: string;
  code?: string;
  presetPassword?: string;
  callbackUrl?: string;
  callbackSecret?: string;
  expiresAt?: string;
  expiresInHours?: number;
}): ProEnrollLink {
  const db = loadDb();
  let code = (input.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const collidesWithOtherOrg =
    Boolean(code) &&
    db.enrollLinks.some((l) => l.code === code && l.organizationId !== input.organizationId);
  if (!code || code.length < 6 || collidesWithOtherOrg) {
    do {
      code = generateCode(8);
    } while (db.enrollLinks.some((l) => l.code === code));
  }

  const expiresAt = input.expiresAt && Number.isFinite(Date.parse(input.expiresAt))
    ? new Date(input.expiresAt).toISOString()
    : new Date(Date.now() + Math.min(Math.max(input.expiresInHours || 72, 1), 720) * 3_600_000).toISOString();

  const existingIdx = db.enrollLinks.findIndex(
    (l) => l.code === code && l.organizationId === input.organizationId,
  );
  const record: ProEnrollLink = {
    code,
    organizationId: input.organizationId,
    folderId: input.folderId,
    customerName: input.customerName.trim(),
    machineAlias: input.machineAlias.trim() || 'Makine',
    presetPasswordEncrypted: encryptSecret(input.presetPassword),
    callbackUrl: input.callbackUrl?.trim() || undefined,
    callbackSecret: input.callbackSecret?.trim() || undefined,
    expiresAt,
    createdAt: new Date().toISOString(),
  };

  if (existingIdx >= 0) {
    db.enrollLinks[existingIdx] = record;
  } else {
    db.enrollLinks.unshift(record);
  }
  saveDb();
  return record;
}

export function getValidProEnrollLink(code: string): ProEnrollLink | null {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized) return null;
  const link = loadDb().enrollLinks.find((l) => l.code === normalized);
  if (!link) return null;
  if (Date.parse(link.expiresAt) <= Date.now()) return null;
  return link;
}

export function markProEnrollLinkUsed(code: string, aysDeskId: string): void {
  const db = loadDb();
  const link = db.enrollLinks.find((l) => l.code === code.trim().toUpperCase());
  if (!link) return;
  link.usedAt = new Date().toISOString();
  link.enrolledAysDeskId = normalizeAysId(aysDeskId);
  saveDb();
}

export function listOrganizationEnrollLinks(orgId: string, limit = 30): ProEnrollLink[] {
  return loadDb()
    .enrollLinks.filter((l) => l.organizationId === orgId)
    .slice(0, limit);
}

export function findOrganizationEnrollLinkByCode(orgId: string, code: string): ProEnrollLink | null {
  const normalized = (code || '').trim().toUpperCase();
  if (!normalized) return null;
  return loadDb().enrollLinks.find((l) => l.organizationId === orgId && l.code === normalized) || null;
}

export function deleteProEnrollLink(orgId: string, code: string): boolean {
  const db = loadDb();
  const normalized = (code || '').trim().toUpperCase();
  const idx = db.enrollLinks.findIndex((l) => l.organizationId === orgId && l.code === normalized);
  if (idx < 0) return false;
  db.enrollLinks.splice(idx, 1);
  saveDb();
  return true;
}
