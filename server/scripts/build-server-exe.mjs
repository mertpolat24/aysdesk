import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const cwd = process.cwd();
const outDir = path.join(cwd, 'release');
const exePath = path.join(outDir, 'aysdesk-server.exe');

fs.mkdirSync(outDir, { recursive: true });

console.log('1/3 Bundling server into single CJS...');
execSync(
  'npx esbuild src/index.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist/server-bundle.cjs',
  { stdio: 'inherit', cwd },
);

console.log('2/3 Generating Node SEA blob...');
execSync('node --experimental-sea-config sea-config.json', { stdio: 'inherit', cwd });

console.log('3/3 Creating aysdesk-server.exe...');
fs.copyFileSync(process.execPath, exePath);
execSync(
  `npx --yes postject "${exePath}" NODE_SEA_BLOB dist/sea-prep.blob --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { stdio: 'inherit', cwd },
);

console.log(`\nHazır → ${exePath} (${(fs.statSync(exePath).size / 1024 / 1024).toFixed(1)} MB)`);
