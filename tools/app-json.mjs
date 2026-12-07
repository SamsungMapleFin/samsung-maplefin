// Release asset app.json for the server plugin's automatic app download (plugin AppUpdater.cs):
//   {name, version, zip, size, sha256, sig, minPlugin?}
// sig = ECDSA P-256 / SHA-256 signature (DER, base64) of the widget zip; the plugin only installs a
// zip whose signature verifies with a public key built into it.
//   APP_SIGNING_KEY='<PEM private key>' node tools/app-json.mjs [release/<zip>]   -> release/app.json
// Without APP_SIGNING_KEY it writes nothing and says so (forks, local builds).
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const pem = process.env.APP_SIGNING_KEY || '';
const VER = (/version:\s*'([^']+)'/.exec(readFileSync('src/config.ts', 'utf8')) || [])[1];
let zipPath = process.argv[2];
if (!zipPath) {
  const z = readdirSync('release').filter((f) => f.startsWith('SamsungMapleFin_' + VER + '_') && f.endsWith('.zip'));
  if (z.length !== 1) throw new Error('expected one release/SamsungMapleFin_' + VER + '_*.zip, found ' + z.length);
  zipPath = join('release', z[0]);
}
if (!pem.trim()) {
  console.log('[app-json] APP_SIGNING_KEY not set: no app.json (servers will not download this release automatically)');
  process.exit(0);
}
const zip = readFileSync(zipPath);
const key = createPrivateKey(pem);
const sig = sign('sha256', zip, { key, dsaEncoding: 'der' }).toString('base64');
const out = {
  name: 'SamsungMapleFin',
  version: VER,
  zip: basename(zipPath),
  size: zip.length,
  sha256: createHash('sha256').update(zip).digest('hex'),
  sig,
};
// the lowest plugin version this app needs (optional): MIN_PLUGIN=0.3.0
if (process.env.MIN_PLUGIN) out.minPlugin = process.env.MIN_PLUGIN;
const dest = join(dirname(zipPath), 'app.json');
writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
const pub = createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
console.log('[app-json] ' + dest + ': ' + VER + ' ' + out.zip + ' (' + zip.length + ' B), signed by ' + pub.slice(-16));
