// Release asset app.json for the server plugin's automatic app download (plugin AppUpdater.cs):
//   {name, version, zip, size, sha256, signatures: {"ecdsa-p384-sha384": b64, "ml-dsa-65": b64}, minPlugin?}
// Two signatures of the widget zip on different mathematics (elliptic curves + lattices): a forger has
// to break both. The plugin always checks ECDSA P-384 and also ML-DSA-65 where the server's OpenSSL
// has it (3.5+); the public keys are built into the plugin.
//   APP_SIGNING_KEY='<P-384 PEM>' APP_SIGNING_KEY_MLDSA='<ML-DSA-65 PEM>' node tools/app-json.mjs [release/<zip>]
// Needs Node 24+ (OpenSSL 3.5) for ML-DSA. Without the keys it writes nothing and says so (forks,
// local builds); with only one of them it fails, so a release is never half signed.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const ecPem = (process.env.APP_SIGNING_KEY || '').trim();
const pqPem = (process.env.APP_SIGNING_KEY_MLDSA || '').trim();
const VER = (/version:\s*'([^']+)'/.exec(readFileSync('src/config.ts', 'utf8')) || [])[1];
let zipPath = process.argv[2];
if (!zipPath) {
  const z = readdirSync('release').filter((f) => f.startsWith('SamsungMapleFin_' + VER + '_') && f.endsWith('.zip'));
  if (z.length !== 1) throw new Error('expected one release/SamsungMapleFin_' + VER + '_*.zip, found ' + z.length);
  zipPath = join('release', z[0]);
}
if (!ecPem && !pqPem) {
  console.log('[app-json] APP_SIGNING_KEY / APP_SIGNING_KEY_MLDSA not set: no app.json (servers will not download this release automatically)');
  process.exit(0);
}
if (!ecPem || !pqPem) throw new Error('both APP_SIGNING_KEY (ECDSA P-384) and APP_SIGNING_KEY_MLDSA (ML-DSA-65) are needed');

const zip = readFileSync(zipPath);
const ec = createPrivateKey(ecPem);
if (ec.asymmetricKeyType !== 'ec' || ec.asymmetricKeyDetails.namedCurve !== 'secp384r1') throw new Error('APP_SIGNING_KEY is not an ECDSA P-384 key');
const pq = createPrivateKey(pqPem);
if (pq.asymmetricKeyType !== 'ml-dsa-65') throw new Error('APP_SIGNING_KEY_MLDSA is not an ML-DSA-65 key (' + pq.asymmetricKeyType + ')');

const ecSig = sign('sha384', zip, { key: ec, dsaEncoding: 'der' });
const pqSig = sign(null, zip, pq); // pure ML-DSA, empty context (FIPS 204)
// never publish a signature that does not verify
if (!verify('sha384', zip, { key: createPublicKey(ec), dsaEncoding: 'der' }, ecSig) || !verify(null, zip, createPublicKey(pq), pqSig)) {
  throw new Error('a fresh signature does not verify');
}
const out = {
  name: 'SamsungMapleFin',
  version: VER,
  zip: basename(zipPath),
  size: zip.length,
  sha256: createHash('sha256').update(zip).digest('hex'),
  signatures: {
    'ecdsa-p384-sha384': ecSig.toString('base64'),
    'ml-dsa-65': pqSig.toString('base64'),
  },
};
// the lowest plugin version this app needs (optional): MIN_PLUGIN=0.3.0
if (process.env.MIN_PLUGIN) out.minPlugin = process.env.MIN_PLUGIN;
const dest = join(dirname(zipPath), 'app.json');
writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
const fp = (k) => createHash('sha256').update(createPublicKey(k).export({ type: 'spki', format: 'der' })).digest('hex').slice(0, 16);
console.log('[app-json] ' + dest + ': ' + VER + ' ' + out.zip + ' (' + zip.length + ' B), ECDSA P-384 key ' + fp(ec) + ', ML-DSA-65 key ' + fp(pq));
