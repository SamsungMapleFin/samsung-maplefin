// Pulls a DOM snapshot of the running TV app through the debug bridge and writes
// public/mirror-snapshot.html, which public/mirror.html renders 1:1 with app.css + img/.
//   node tools/mirror-pull.mjs [bridge=http://127.0.0.1:8100] [log=debug-shell/bridge/bridge.log]
// Same mechanism as debug-shell/bridge/jc.py eval: queue /api/eval, read the result line from bridge.log.
import { readFileSync, writeFileSync } from 'node:fs';

const BRIDGE = process.argv[2] || 'http://127.0.0.1:8100';
const LOG = process.argv[3] || new URL('../debug-shell/bridge/bridge.log', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function evalOnTv(code) {
  const r = await (await fetch(BRIDGE + '/api/eval?code=' + encodeURIComponent(code))).text();
  const id = r.split(/\s+/)[1];
  const marker = 'TV result  ' + id + ' eval: ';
  for (let i = 0; i < 60; i++) {
    const lines = readFileSync(LOG, 'utf8').split('\n').slice(-400).reverse();
    const hit = lines.find((l) => l.indexOf(marker) >= 0);
    if (hit) return hit.slice(hit.indexOf(marker) + marker.length);
    await sleep(500);
  }
  throw new Error('no answer for ' + code);
}

const first = await evalOnTv('SamsungMapleFin.mirror(0)');
const m = /chunks:(\d+)-->/.exec(first);
if (!m) throw new Error('unexpected answer: ' + first.slice(0, 200));
let html = first;
for (let i = 1; i < Number(m[1]); i++) html += await evalOnTv('SamsungMapleFin.mirror(' + i + ')');
writeFileSync(new URL('../public/mirror-snapshot.html', import.meta.url), html);
console.log('wrote public/mirror-snapshot.html (' + html.length + ' chars, ' + m[1] + ' chunks); open /mirror.html');
