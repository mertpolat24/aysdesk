import fs from 'node:fs';
import path from 'node:path';

const srcExe = path.resolve(process.cwd(), 'src-tauri/target/release/aysdesk.exe');
const destDir = path.resolve(process.cwd(), '../server/templates');
const destExe = path.join(destDir, 'AysDesk-template.exe');

if (!fs.existsSync(srcExe)) {
  console.error('Tauri binary bulunamadı:', srcExe);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(srcExe, destExe);
const mb = (fs.statSync(destExe).size / (1024 * 1024)).toFixed(2);
console.log(`Tauri şablon kopyalandı → ${destExe} (${mb} MB)`);
