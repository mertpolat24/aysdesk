const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

/**
 * electron-builder afterPack hook:
 * Portable NSIS paketlenmeden hemen önce içerideki asıl çalışan win-unpacked/AysDesk.exe
 * dosyasının PE ikonunu (Alaca .ico) ve VersionInfo bilgilerini yamar.
 * Böylece Windows Firewall (Ağ Yetkisi), Görev Yöneticisi ve sağ tıkta Electron simgesi çıkmaz.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const innerExe = path.join(context.appOutDir, 'AysDesk.exe');
  const icoPath = path.resolve(__dirname, '../build/icon.ico');
  if (!fs.existsSync(innerExe) || !fs.existsSync(icoPath)) return;

  try {
    const exeBuf = fs.readFileSync(innerExe);
    const exe = ResEdit.NtExecutable.from(exeBuf, { ignoreCert: true });
    const res = ResEdit.NtExecutableResource.from(exe);

    const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
    const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    for (const g of groups) {
      ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        g.id,
        g.lang,
        iconFile.icons.map((i) => i.data),
      );
    }

    const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
    if (viList.length > 0) {
      const vi = viList[0];
      const targetLang = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
      vi.setStringValues(targetLang, {
        FileDescription: 'AysDesk — Uzak Masaüstü (Alaca Yazılım)',
        ProductName: 'AysDesk',
        CompanyName: 'Alaca Yazılım',
        LegalCopyright: 'Copyright © 2026 Alaca Yazılım',
        OriginalFilename: 'AysDesk.exe',
        InternalName: 'AysDesk',
      });
      vi.outputToResourceEntries(res.entries);
    }

    res.outputResource(exe);
    fs.writeFileSync(innerExe, Buffer.from(exe.generate()));
    console.log('  • afterPack: İç AysDesk.exe ikonu ve PE metaverisi Alaca Yazılım olarak güncellendi.');
  } catch (err) {
    console.warn('  • afterPack PE yama uyarısı:', err.message || err);
  }
};
