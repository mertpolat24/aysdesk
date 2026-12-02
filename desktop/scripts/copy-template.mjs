import fs from 'node:fs';
import path from 'node:path';

const src = path.resolve(process.cwd(), 'release/AysDesk-template.exe');
const destDir = path.resolve(process.cwd(), '../server/templates');
const dest = path.join(destDir, 'AysDesk-template.exe');

if (!fs.existsSync(src)) {
  console.error('Hata: release/AysDesk-template.exe bulunamadı.');
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log(`Template .exe kopyalandı → ${dest} (${(fs.statSync(dest).size / 1024 / 1024).toFixed(1)} MB)`);
