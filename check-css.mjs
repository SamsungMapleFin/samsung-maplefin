// Fails on CSS the Maple 5.1 browser (2010 Samsung TV) does not support.
// Scans src/**/*.css, inline style strings in src/**/*.ts (style="..." and el.style.x = ...),
// tv/index.html and the built dist/app.css. Files with "check-css: skip" are emulator-only.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BAD_PROPS = [
  'border-radius', 'box-shadow', 'transform', 'transform-origin', 'transition', 'animation', 'background-size',
  'flex', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'justify-content', 'align-items',
  'align-self', 'align-content', 'order', 'gap', 'grid', 'grid-template-columns', 'grid-template-rows', 'grid-column',
  'grid-row', 'grid-area', 'object-fit', 'filter', 'backdrop-filter', 'inset', 'box-sizing', 'will-change',
  'pointer-events', 'user-select', 'outline-offset', 'column-count', 'columns',
];
const BAD_VALUES = [
  [/background(-color)?\s*:\s*rgba/i, 'rgba() background (TV-verified: renders near-white on Maple; use a solid colour or a PNG)'],
  [/\bcalc\(/i, 'calc()'],
  [/\bvar\(/i, 'CSS variables'],
  [/--[a-z][\w-]*\s*:/i, 'custom property'],
  [/linear-gradient|radial-gradient/i, 'gradients'],
  [/display\s*:\s*(inline-)?(flex|grid)/i, 'flexbox/grid'],
  [/display\s*:\s*inline-block/i, 'inline-block (unreliable)'],
  [/#[0-9a-f]{8}\b|#[0-9a-f]{4}\b/i, '#rrggbbaa / #rgba colors'],
  [/\bhsla?\(/i, 'hsl()'],
  [/\b\d+(\.\d+)?(vw|vh|vmin|vmax|rem)\b/i, 'vw/vh/rem units'],
  [/position\s*:\s*(fixed|sticky)/i, 'position fixed/sticky'],
  [/@media|@supports|@keyframes/i, '@media/@supports/@keyframes'],
  [/:(nth-child|nth-of-type|not|before|after|focus-within|has)\b/i, 'CSS3 selector'],
  [/::/, 'CSS3 pseudo-element'],
];
// JS style property names (el.style.borderRadius = ...)
const BAD_JS = BAD_PROPS.map((p) => p.replace(/-([a-z])/g, (_, c) => c.toUpperCase()));

const problems = [];
let checked = 0;

function walk(dir, out) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function lineOf(src, idx) {
  return src.slice(0, idx).split('\n').length;
}

function checkDecls(file, src, text, offset) {
  checked++;
  // property names
  const re = /(^|[;{\s"'])([a-z-]+)\s*:/gi;
  let m;
  while ((m = re.exec(text))) {
    const prop = m[2].toLowerCase();
    if (BAD_PROPS.indexOf(prop) >= 0) problems.push(file + ':' + lineOf(src, offset + m.index) + ' unsupported property "' + prop + '"');
  }
  for (const [r, what] of BAD_VALUES) {
    const mm = r.exec(text);
    if (mm) problems.push(file + ':' + lineOf(src, offset + mm.index) + ' unsupported ' + what + ': ' + text.slice(Math.max(0, mm.index - 20), mm.index + 30).replace(/\s+/g, ' '));
  }
}

function stripComments(s) {
  return s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
}

function checkCssFile(file) {
  const src = readFileSync(file, 'utf8');
  checkDecls(file, src, stripComments(src), 0);
}

function checkTs(file) {
  const src = readFileSync(file, 'utf8');
  if (src.indexOf('check-css: skip') >= 0) return;
  // style="..." inside string templates
  const re = /style="([^"]*)"/g;
  let m;
  while ((m = re.exec(src))) checkDecls(file, src, m[1], m.index);
  // el.style.someProp = ...
  const re2 = /\.style\.([a-zA-Z]+)\s*=/g;
  while ((m = re2.exec(src))) {
    checked++;
    if (BAD_JS.indexOf(m[1]) >= 0) problems.push(file + ':' + lineOf(src, m.index) + ' unsupported style property ' + m[1]);
  }
  // cssText assignments
  const re3 = /cssText\s*=\s*(['"`])([^'"`]*)\1/g;
  while ((m = re3.exec(src))) checkDecls(file, src, m[2], m.index);
}

function checkHtml(file) {
  const src = readFileSync(file, 'utf8');
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(src))) checkDecls(file, src, stripComments(m[1]), m.index);
  const re2 = /style="([^"]*)"/g;
  while ((m = re2.exec(src))) checkDecls(file, src, m[1], m.index);
}

for (const f of walk('src', [])) {
  if (f.endsWith('.css')) checkCssFile(f);
  else if (f.endsWith('.ts')) checkTs(f);
}
checkHtml('tv/index.html');
if (existsSync('dist/app.css')) checkCssFile('dist/app.css');
if (existsSync('dist/index.html')) checkHtml('dist/index.html');

if (problems.length) {
  console.log('[check-css] FAIL ' + problems.length + ' problem(s):');
  for (const p of problems) console.log('  ' + p);
  process.exit(1);
}
console.log('[check-css] OK (' + checked + ' style blocks/strings checked)');
