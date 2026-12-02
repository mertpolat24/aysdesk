import fs from 'node:fs';
import path from 'node:path';
import type { BrandingConfig } from '@aysdesk/shared';
import { DEFAULT_BRANDING, EMBEDDED_CONFIG_MAGIC } from '@aysdesk/shared';

const TEMPLATES_DIR = path.resolve(process.cwd(), 'templates');
const TEMPLATE_EXE_PATH = path.join(TEMPLATES_DIR, 'AysDesk-template.exe');

export function hasMasterTemplateExe(): boolean {
  return fs.existsSync(TEMPLATE_EXE_PATH);
}

export function sanitizeBranding(input: Partial<BrandingConfig>, defaultPublicKey: string): BrandingConfig {
  return {
    ...DEFAULT_BRANDING,
    ...input,
    appName: (input.appName || DEFAULT_BRANDING.appName).trim().slice(0, 48),
    companyName: (input.companyName || DEFAULT_BRANDING.companyName).trim().slice(0, 64),
    tagline: (input.tagline || DEFAULT_BRANDING.tagline).trim().slice(0, 120),
    accentColor: /^#[0-9a-fA-F]{6}$/.test(input.accentColor || '')
      ? (input.accentColor as string)
      : DEFAULT_BRANDING.accentColor,
    serverUrl: (input.serverUrl || DEFAULT_BRANDING.serverUrl).trim(),
    serverPublicKey: (input.serverPublicKey ?? defaultPublicKey).trim(),
    lockServerConfig: Boolean(input.lockServerConfig),
    allowUnattended: input.allowUnattended !== false,
    lanOnlyMode: Boolean(input.lanOnlyMode),
    ipWhitelist: Array.isArray(input.ipWhitelist)
      ? input.ipWhitelist.map((s) => String(s).trim()).filter(Boolean)
      : [],
    defaultPermissions: {
      ...DEFAULT_BRANDING.defaultPermissions,
      ...(input.defaultPermissions || {}),
    },
    // Alaca Yazılım / AysDesk ibaresi açık kaynak sürümünde korunur
    poweredByText: DEFAULT_BRANDING.poweredByText,
  };
}

/**
 * Şablon .exe dosyasının sonuna AYSDESK_CFG_V1 trailer bloğu enjekte eder.
 * Format: [EXE BYTES] + [JSON UTF-8] + [4-byte UInt32LE length] + [16-byte MAGIC]
 */
export function buildPatchedExe(config: BrandingConfig): Buffer | null {
  if (!hasMasterTemplateExe()) {
    return null;
  }

  const exeBuffer = fs.readFileSync(TEMPLATE_EXE_PATH);
  const jsonBuffer = Buffer.from(JSON.stringify(config), 'utf-8');
  const lenBuffer = Buffer.alloc(4);
  lenBuffer.writeUInt32LE(jsonBuffer.length, 0);
  const magicBuffer = Buffer.from(EMBEDDED_CONFIG_MAGIC, 'ascii');

  return Buffer.concat([exeBuffer, jsonBuffer, lenBuffer, magicBuffer]);
}
