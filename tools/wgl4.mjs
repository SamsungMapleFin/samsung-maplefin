// Glyphs the TV's Arial is assumed to have (WGL4): the table lives in src/ui/wgl4.ts (the app uses it at
// runtime too); the build checks read it from there.
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../src/ui/wgl4.ts', import.meta.url), 'utf8');
const R = [];
for (const m of text.slice(text.indexOf('WGL4'), text.indexOf('];')).matchAll(/\[(0x[0-9a-f]+), (0x[0-9a-f]+)\]/g)) R.push([Number(m[1]), Number(m[2])]);
if (R.length < 50) throw new Error('wgl4: table not found in src/ui/wgl4.ts');

export function inFont(cp) {
  if (cp === 10 || cp === 9) return true;
  for (const [a, b] of R) if (cp >= a && cp <= b) return true;
  return false;
}
