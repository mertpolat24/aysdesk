import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ServerIdentity {
  publicKey: string;
  publicKeyPem: string;
  privateKeyPem: string;
  createdAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const KEY_FILE = path.join(DATA_DIR, 'server-identity.json');

export function loadOrCreateServerIdentity(): ServerIdentity {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(KEY_FILE)) {
    const raw = fs.readFileSync(KEY_FILE, 'utf-8');
    return JSON.parse(raw) as ServerIdentity;
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

  // Kısa, kopyalanabilir sunucu kimlik anahtarı (AYSDESK-PUB-...)
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  const shortKey = `AYSDESK-PUB-${rawPub.toString('base64url')}`;

  const identity: ServerIdentity = {
    publicKey: shortKey,
    publicKeyPem,
    privateKeyPem,
    createdAt: new Date().toISOString(),
  };

  fs.writeFileSync(KEY_FILE, JSON.stringify(identity, null, 2), 'utf-8');
  return identity;
}
