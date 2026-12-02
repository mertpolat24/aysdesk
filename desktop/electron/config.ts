import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { BrandingConfig } from '@aysdesk/shared';
import { DEFAULT_BRANDING, EMBEDDED_CONFIG_MAGIC } from '@aysdesk/shared';

function readEmbeddedTrailerConfig(): Partial<BrandingConfig> | null {
  const candidatePaths = [process.env.PORTABLE_EXECUTABLE_FILE, process.execPath].filter(
    (p): p is string => Boolean(p),
  );

  for (const exePath of candidatePaths) {
    try {
      const stat = fs.statSync(exePath);
      if (stat.size < 32) continue;

      const fd = fs.openSync(exePath, 'r');
      try {
        const tail = Buffer.alloc(20);
        fs.readSync(fd, tail, 0, 20, stat.size - 20);
        const magic = tail.subarray(4, 20).toString('ascii');
        if (magic !== EMBEDDED_CONFIG_MAGIC) continue;

        const jsonLen = tail.readUInt32LE(0);
        if (jsonLen <= 0 || jsonLen > 5 * 1024 * 1024 || jsonLen + 20 > stat.size) {
          continue;
        }

        const jsonBuf = Buffer.alloc(jsonLen);
        fs.readSync(fd, jsonBuf, 0, jsonLen, stat.size - 20 - jsonLen);
        return JSON.parse(jsonBuf.toString('utf-8')) as Partial<BrandingConfig>;
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      continue;
    }
  }
  return null;
}

function readSidecarConfig(): Partial<BrandingConfig> | null {
  const candidates = [
    path.join(path.dirname(process.execPath), 'aysdesk.config.json'),
    path.join(process.cwd(), 'aysdesk.config.json'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      try {
        return JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<BrandingConfig>;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function getUserSettingsPath(): string {
  return path.join(app.getPath('userData'), 'user-settings.json');
}

export function loadEffectiveBranding(): BrandingConfig {
  const embedded = readEmbeddedTrailerConfig() || readSidecarConfig() || {};
  const base: BrandingConfig = {
    ...DEFAULT_BRANDING,
    ...embedded,
    poweredByText: DEFAULT_BRANDING.poweredByText,
  };

  // Kilitli değilse kullanıcının Ayarlar'dan değiştirdiği sunucu IP/Key ayarını uygula
  if (!base.lockServerConfig) {
    const userPath = getUserSettingsPath();
    if (fs.existsSync(userPath)) {
      try {
        const userOverride = JSON.parse(fs.readFileSync(userPath, 'utf-8')) as Partial<BrandingConfig>;
        if (userOverride.serverUrl) base.serverUrl = userOverride.serverUrl;
        if (typeof userOverride.serverPublicKey === 'string') {
          base.serverPublicKey = userOverride.serverPublicKey;
        }
      } catch {
        // ignore
      }
    }
  }

  return base;
}

export function saveUserServerSettings(serverUrl: string, serverPublicKey: string): BrandingConfig {
  const current = loadEffectiveBranding();
  if (current.lockServerConfig) {
    return current;
  }
  const userPath = getUserSettingsPath();
  fs.mkdirSync(path.dirname(userPath), { recursive: true });
  fs.writeFileSync(
    userPath,
    JSON.stringify({ serverUrl: serverUrl.trim(), serverPublicKey: serverPublicKey.trim() }, null, 2),
    'utf-8',
  );
  return loadEffectiveBranding();
}
