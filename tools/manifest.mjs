// After `vite build`: dist*/shell.js (bundled version stamped in) + dist*/manifest.json, the
// self-update manifest the SamsungMapleFin server plugin serves at /SamsungMapleFin/App/manifest.json
// (docs/self-update.md).  usage: node tools/manifest.mjs [distDir=dist]
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';

const DIST = (process.argv[2] || 'dist').replace(/\/$/, '');
const VER = (/version:\s*'([^']+)'/.exec(readFileSync('src/config.ts', 'utf8')) || [])[1];
const SHELL = readFileSync('shell/shell.js', 'utf8');
const shellVer = Number((/version:\s*(\d+),/.exec(SHELL) || [])[1] || 1);
writeFileSync(DIST + '/shell.js', SHELL.replace('__BUNDLED_VERSION__', VER));

function walk(d, out) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const files = {};
for (const f of walk(DIST, [])) {
  const rel = relative(DIST, f).split('\\').join('/');
  // the shell, its page and widget-only files are not part of the remote app
  if (/^(index\.html|shell\.js|manifest\.json|mirror.*|icon\/|config\.xml)/.test(rel)) continue;
  const data = readFileSync(f);
  files[rel] = { size: data.length, sha1: createHash('sha1').update(data).digest('hex') };
}
const manifest = { name: 'SamsungMapleFin', version: VER, minShell: shellVer, files: files };
writeFileSync(DIST + '/manifest.json', JSON.stringify(manifest, null, 1));
console.log('[manifest] ' + DIST + '/manifest.json: ' + VER + ', ' + Object.keys(files).length + ' files, minShell ' + shellVer);
