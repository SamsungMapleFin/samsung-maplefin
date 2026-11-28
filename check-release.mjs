// Release guard: dist/app.js must not contain the remote debug console or any developer LAN value.
import { readFileSync } from 'node:fs';
const js = readFileSync('dist/app.js', 'utf8');
const bad = [];
for (const [what, re] of [['remote console (/tv/poll)', /\/tv\/poll|\/tv\/event/], ['developer LAN address', /192\.168\.20\.|:8100\b/], ['developer name', /piterniel/i]]) {
  const m = re.exec(js);
  if (m) bad.push(what + ': ...' + js.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') + '...');
}
if (bad.length) {
  console.log('[check-release] FAIL\n  ' + bad.join('\n  '));
  process.exit(1);
}
console.log('[check-release] OK (no remote console, no LAN addresses in dist/app.js)');
