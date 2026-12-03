import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import * as ResEdit from 'resedit';

const src = path.resolve(process.cwd(), 'release/AysDesk-template.exe');
const icoPath = path.resolve(process.cwd(), 'build/icon.ico');
const destDir = path.resolve(process.cwd(), '../server/templates');
const dest = path.join(destDir, 'AysDesk-template.exe');

if (!fs.existsSync(src)) {
  console.error('Hata: release/AysDesk-template.exe bulunamadı.');
  process.exit(1);
}

let exeBuf = fs.readFileSync(src);

if (fs.existsSync(icoPath)) {
  try {
    const exe = ResEdit.NtExecutable.from(exeBuf, { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);
    const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
    const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    const groupId = existingGroups[0]?.id ?? 1;
    const lang = existingGroups[0]?.lang ?? 1033;
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      groupId,
      lang,
      iconFile.icons.map((i) => i.data),
    );
    const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
    if (viList.length > 0) {
      const vi = viList[0];
      const targetLang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
      vi.setStringValues(targetLang, {
        FileDescription: 'AysDesk — Powered by AysDesk · Alaca Yazılım',
        ProductName: 'AysDesk',
        CompanyName: 'Alaca Yazılım',
        LegalCopyright: 'Copyright © 2026 Alaca Yazılım',
        OriginalFilename: 'AysDesk.exe',
        InternalName: 'AysDesk',
      });
      vi.outputToResourceEntries(res.entries);
    }
    res.outputResource(exe);
    exeBuf = Buffer.from(exe.generate());
    console.log('Alaca .ico ikonu ve PE metaverisi AysDesk-template.exe içine basıldı.');
  } catch (err) {
    console.warn('İkon yama uyarısı:', err);
  }
}

fs.mkdirSync(destDir, { recursive: true });
fs.writeFileSync(dest, exeBuf);

// Alaca Yazılım Authenticode dijital imzalama
try {
  const psSign = `
    $cert = Get-ChildItem Cert:\\CurrentUser\\My -CodeSigningCert | Where-Object { $_.Subject -like '*Alaca Yazilim*' } | Select-Object -First 1
    if (-not $cert) {
      $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Alaca Yazilim, O=Alaca Yazilim, C=TR' -FriendlyName 'Alaca Yazilim Code Signing' -CertStoreLocation Cert:\\CurrentUser\\My -NotAfter (Get-Date).AddYears(5)
    }
    Export-Certificate -Cert $cert -FilePath 'C:\\AysDesk\\desktop\\build\\AlacaYazilim.cer' -Force | Out-Null
    $sig = Set-AuthenticodeSignature -FilePath '${dest.replace(/'/g, "''")}' -Certificate $cert -HashAlgorithm SHA256
    Write-Output ("SIGN_STATUS: " + $sig.Status)
  `;
  execSync(`powershell -NoProfile -Command "${psSign.replace(/\r?\n/g, '; ')}"`, { stdio: 'inherit' });
} catch (err) {
  console.warn('Dijital imzalama atlandı:', err instanceof Error ? err.message : err);
}

console.log(`Template .exe hazır → ${dest} (${(fs.statSync(dest).size / 1024 / 1024).toFixed(1)} MB)`);
