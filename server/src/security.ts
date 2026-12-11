import fs from 'node:fs';
import path from 'node:path';

export interface SecuritySettings {
  ipWhitelist: string[];
  lanOnlyMode: boolean;
  /** Boş bırakılırsa web sitesinin kurulu olduğu domain/host otomatik kullanılır */
  publicServerUrl: string;
  githubRepoUrl: string;
  turnUrls: string[];
  turnUsername: string;
  turnCredential: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'security-settings.json');

const DEFAULT_SETTINGS: SecuritySettings = {
  ipWhitelist: (process.env.AYSDESK_IP_WHITELIST || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  lanOnlyMode: process.env.AYSDESK_LAN_ONLY === 'true',
  publicServerUrl: process.env.AYSDESK_PUBLIC_SERVER_URL || '',
  githubRepoUrl:
    process.env.AYSDESK_GITHUB_REPO || 'https://github.com/mertpolat24/aysdesk',
  turnUrls: [
    'stun:stun.l.google.com:19302',
    'stun:stun1.l.google.com:19302',
    ...(process.env.AYSDESK_TURN_URLS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ],
  turnUsername: (process.env.AYSDESK_TURN_USERNAME || '').trim(),
  turnCredential: (process.env.AYSDESK_TURN_CREDENTIAL || '').trim(),
};

export function loadSecuritySettings(): SecuritySettings {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(SETTINGS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
  saveSecuritySettings(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}

export function saveSecuritySettings(settings: SecuritySettings): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
}

export function normalizeIp(rawIp: string | undefined): string {
  if (!rawIp) return '127.0.0.1';
  const ip = rawIp.split(',')[0].trim();
  if (ip === '::1') return '127.0.0.1';
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  return ip;
}

function ipToInt(ip: string): number | null {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function matchCidr(ip: string, rule: string): boolean {
  if (rule === ip || rule === '*') return true;
  if (!rule.includes('/')) return false;
  const [network, prefixStr] = rule.split('/');
  const prefix = Number(prefixStr);
  const ipInt = ipToInt(ip);
  const netInt = ipToInt(network);
  if (ipInt === null || netInt === null || Number.isNaN(prefix) || prefix < 0 || prefix > 32) {
    return false;
  }
  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  return (ipInt & mask) === (netInt & mask);
}

export function isPrivateLanIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    matchCidr(ip, '10.0.0.0/8') ||
    matchCidr(ip, '172.16.0.0/12') ||
    matchCidr(ip, '192.168.0.0/16')
  );
}

export function isIpAllowed(ip: string, settings: SecuritySettings): boolean {
  const cleanIp = normalizeIp(ip);
  if (cleanIp === '127.0.0.1') return true;
  if (settings.lanOnlyMode && !isPrivateLanIp(cleanIp)) {
    return false;
  }
  if (settings.ipWhitelist.length === 0) {
    return true;
  }
  return settings.ipWhitelist.some((rule) => matchCidr(cleanIp, rule.trim()));
}

export function validateWebhookUrl(
  rawUrl: string,
  allowPrivate = process.env.AYSDESK_ALLOW_PRIVATE_WEBHOOKS === 'true',
): { ok: boolean; error?: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return { ok: false, error: 'Webhook URL boş olamaz.' };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Geçersiz Webhook URL formatı.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Webhook URL yalnızca http veya https protokolünü destekler.' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  // Bulut metadata uç noktaları her zaman engellenir (SSRF koruması)
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    matchCidr(host, '169.254.0.0/16')
  ) {
    return { ok: false, error: 'Bulut metadata adreslerine webhook gönderilemez.' };
  }
  if (!allowPrivate) {
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateLanIp(host)
    ) {
      return {
        ok: false,
        error: 'Yerel/özel ağ adreslerine webhook kapalıdır (AYSDESK_ALLOW_PRIVATE_WEBHOOKS=true ile açılabilir).',
      };
    }
  }
  return { ok: true };
}
