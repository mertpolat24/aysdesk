import fs from 'node:fs';
import path from 'node:path';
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
console.log(`Template .exe hazır → ${dest} (${(exeBuf.length / 1024 / 1024).toFixed(1)} MB)`);
