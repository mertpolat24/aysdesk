import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as ResEdit from 'resedit';
import type { BrandingConfig } from '@aysdesk/shared';
import { DEFAULT_BRANDING, EMBEDDED_CONFIG_MAGIC } from '@aysdesk/shared';

const TEMPLATES_DIR = path.resolve(process.cwd(), 'templates');
const TEMPLATE_EXE_PATH = path.join(TEMPLATES_DIR, 'AysDesk-template.exe');

export function getMasterTemplateExePath(): string {
  return TEMPLATE_EXE_PATH;
}

export function hasMasterTemplateExe(): boolean {
  return fs.existsSync(TEMPLATE_EXE_PATH);
}

export function slugifyExeName(name: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    Ç: 'C',
    ğ: 'g',
    Ğ: 'G',
    ı: 'i',
    İ: 'I',
    ö: 'o',
    Ö: 'O',
    ş: 's',
    Ş: 'S',
    ü: 'u',
    Ü: 'U',
  };
  const ascii = (name || '')
    .split('')
    .map((ch) => trMap[ch] || ch)
    .join('')
    .replace(/[^a-zA-Z0-9_-]+/g, '')
    .slice(0, 40);
  return ascii || 'AysDeskCustom';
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
    poweredByText: DEFAULT_BRANDING.poweredByText,
  };
}

/**
 * PNG veya ICO data URL'sini Windows .ico Buffer'ına çevirir.
 * Windows Vista+ PNG-inside-ICO formatını doğrudan destekler.
 */
function dataUrlToIcoBuffer(dataUrl?: string): Buffer | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  const mimeSub = match[1].toLowerCase();
  const raw = Buffer.from(match[2], 'base64');

  if (mimeSub === 'x-icon' || mimeSub === 'vnd.microsoft.icon' || mimeSub === 'ico') {
    return raw;
  }

  if (mimeSub === 'png' && raw.length > 24 && raw.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
    const width = raw.readUInt32BE(16);
    const height = raw.readUInt32BE(20);
    const wByte = width >= 256 ? 0 : width & 0xff;
    const hByte = height >= 256 ? 0 : height & 0xff;

    const header = Buffer.alloc(22);
    header.writeUInt16LE(0, 0); // reserved
    header.writeUInt16LE(1, 2); // type = ICO
    header.writeUInt16LE(1, 4); // count = 1
    header.writeUInt8(wByte, 6);
    header.writeUInt8(hByte, 7);
    header.writeUInt8(0, 8); // color count
    header.writeUInt8(0, 9); // reserved
    header.writeUInt16LE(1, 10); // planes
    header.writeUInt16LE(32, 12); // bpp
    header.writeUInt32LE(raw.length, 14); // image size
    header.writeUInt32LE(22, 18); // offset
    return Buffer.concat([header, raw]);
  }

  return null;
}

function trySignExeBuffer(exeBuf: Buffer): Buffer {
  if (process.platform !== 'win32') return exeBuf;
  const tmpFile = path.join(os.tmpdir(), `aysdesk-sign-${crypto.randomBytes(6).toString('hex')}.exe`);
  try {
    fs.writeFileSync(tmpFile, exeBuf);
    const pfxPath = process.env.AYSDESK_SIGN_PFX || '';
    const pfxPass = process.env.AYSDESK_SIGN_PASSWORD || '';
    const psScript = pfxPath
      ? `$p = ConvertTo-SecureString '${pfxPass.replace(/'/g, "''")}' -AsPlainText -Force; $c = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2('${pfxPath.replace(/'/g, "''")}', $p); Set-AuthenticodeSignature -FilePath '${tmpFile.replace(/'/g, "''")}' -Certificate $c -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com' | Out-Null`
      : `$c = Get-ChildItem Cert:\\CurrentUser\\My -CodeSigningCert | Where-Object { $_.Subject -like '*Alaca Yazilim*' } | Select-Object -First 1; if ($c) { Set-AuthenticodeSignature -FilePath '${tmpFile.replace(/'/g, "''")}' -Certificate $c -HashAlgorithm SHA256 | Out-Null }`;

    execFileSync('powershell', ['-NoProfile', '-Command', psScript], {
      stdio: 'ignore',
      timeout: 15_000,
    });
    return fs.readFileSync(tmpFile);
  } catch {
    return exeBuf;
  } finally {
    try {
      fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  }
}

/**
 * PE kaynaklarını (ikon + ProductName/CompanyName) resedit ile yamalar,
 * dijital imzalar, ardından sonuna AYSDESK_CFG_V1 trailer bloğunu ekler.
 */
export function buildPatchedExe(config: BrandingConfig): Buffer | null {
  if (!hasMasterTemplateExe()) {
    return null;
  }

  let exeBuffer: Buffer = fs.readFileSync(TEMPLATE_EXE_PATH);

  try {
    const exe = ResEdit.NtExecutable.from(exeBuffer, { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);

    // 1. Özel logo yüklendiyse Windows .exe ikonunu değiştir
    const icoBuf = dataUrlToIcoBuffer(config.logoDataUrl);
    if (icoBuf) {
      const iconFile = ResEdit.Data.IconFile.from(icoBuf);
      const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
      const groupId = existingGroups[0]?.id ?? 1;
      const lang = existingGroups[0]?.lang ?? 1033;
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        groupId,
        lang,
        iconFile.icons.map((i) => i.data),
      );
    }

    // 2. PE Version Info (Ürün Adı, Firma Adı, Dosya Açıklaması) güncelle
    const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
    if (viList.length > 0) {
      const vi = viList[0];
      const langs = vi.getAllLanguagesForStringValues();
      const targetLang = langs[0] || { lang: 1033, codepage: 1200 };
      const safeFile = `${slugifyExeName(config.appName)}.exe`;
      vi.setStringValues(targetLang, {
        FileDescription: `${config.appName} — ${config.poweredByText}`,
        ProductName: config.appName,
        CompanyName: config.companyName || 'Alaca Yazılım',
        OriginalFilename: safeFile,
        InternalName: slugifyExeName(config.appName),
      });
      vi.outputToResourceEntries(res.entries);
    }

    res.outputResource(exe);
    exeBuffer = Buffer.from(exe.generate());
  } catch (err) {
    console.warn('PE resource patch atlandı, orijinal şablon kullanılıyor:', err);
  }

  const jsonBuffer = Buffer.from(JSON.stringify(config), 'utf-8');
  const lenBuffer = Buffer.alloc(4);
  lenBuffer.writeUInt32LE(jsonBuffer.length, 0);
  const magicBuffer = Buffer.from(EMBEDDED_CONFIG_MAGIC, 'ascii');

  // Config trailer eklendikten sonra son halini dijital olarak imzala (böylece yayıncı imzası bozulmaz!)
  // Not: desktop/electron/config.ts imzalı overlay'de de AYSDESK_CFG_V1 bloğunu bulabilmesi için
  // önce imzalayıp config trailer'ı en sona eklemek veya trailer'ı dosya içinde aramak gerekir.
  // En temiz: önce imzala, sonra trailer'ı ekle (PE Authenticode + trailer birlikte çalışır)
  const signedExe = trySignExeBuffer(exeBuffer);
  return Buffer.concat([signedExe, jsonBuffer, lenBuffer, magicBuffer]);
}
