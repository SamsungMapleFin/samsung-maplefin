// i18n guard (0.5.20): every t('key') used in src/ exists (i18n/keys.json -> jellyfin-web key, or
// i18n/own.json with en + pl), and no Polish diacritics remain in TS sources outside the
// dictionaries (catches untranslated UI literals). Lines marked "i18n-allow" are data (keyboard
// layouts, language endonyms).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const keys = JSON.parse(readFileSync('i18n/keys.json', 'utf8'));
const own = JSON.parse(readFileSync('i18n/own.json', 'utf8'));
const problems = [];
const used = new Set();

function walk(d, out) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

for (const f of walk('src', [])) {
  if (/i18n-en\.ts$|i18n-langs\.ts$/.test(f)) continue;
  const src = readFileSync(f, 'utf8');
  const lines = src.split('\n');
  lines.forEach((l, i) => {
    const code = l.replace(/\/\/.*$/, '');
    if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(code) && l.indexOf('i18n-allow') < 0 && f.indexOf('emulator') < 0) problems.push(f + ':' + (i + 1) + ' Polish literal: ' + l.trim().slice(0, 90));
  });
  const re = /\bt\('([A-Za-z0-9_.]+)'/g;
  let m;
  while ((m = re.exec(src))) used.add(m[1]);
  // keys referenced through a table ({ 1: 'containerNotSupported', ... })
  const re2 = /'([a-z][A-Za-z]+(?:NotSupported|Error))'/g;
  while ((m = re2.exec(src))) used.add(m[1]);
}
for (const k of used) if (keys[k] === undefined && (own.en || {})[k] === undefined) problems.push('t(\'' + k + '\'): no such key in i18n/keys.json or i18n/own.json');
for (const k in keys) if (!used.has(k)) console.log('[check-i18n] note: key ' + k + ' unused');
if (problems.length) {
  console.log('[check-i18n] FAIL ' + problems.length + ':\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log('[check-i18n] OK (' + used.size + ' keys used, all defined; no Polish literals outside the dictionaries)');
