// usage: node check-es3.mjs file.js [--no-api]
import { parse } from 'acorn';
import { readFileSync } from 'node:fs';
const file = process.argv[2];
const src = readFileSync(file, 'utf8');
let ok = true;
// ES3 keywords + future reserved words: illegal as `o.kw` / `{kw: 1}` in ES3 engines (acorn does NOT check this)
const RES = new Set('break case catch continue default delete do else finally for function if in instanceof new return switch this throw try typeof var void while with abstract boolean byte char class const debugger double enum export extends final float goto implements import int interface long native package private protected public short static super synchronized throws transient volatile null true false'.split(' '));
function walk(n, f) { if (!n || typeof n.type !== 'string') return; f(n); for (const k in n) { const v = n[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, f)); else if (v && typeof v.type === 'string') walk(v, f); } }
try {
  const ast = parse(src, { ecmaVersion: 3, sourceType: 'script', allowReserved: false, locations: true });
  const bad = [];
  walk(ast, (n) => {
    if (n.type === 'MemberExpression' && !n.computed && RES.has(n.property.name)) bad.push(`.${n.property.name} @${n.loc.start.line}:${n.loc.start.column}`);
    if (n.type === 'Property' && n.key.type === 'Identifier' && RES.has(n.key.name)) bad.push(`{${n.key.name}:} @${n.loc.start.line}:${n.loc.start.column}`);
  });
  // SpiderMonkey 1.6 parser bug (found 0.5.21): a statement that STARTS with a regex literal (after
  // `return ...;` it is read as a division) is a syntax error on the TV
  const leftmost = (n) => {
    for (;;) {
      if (!n) return n;
      if (n.type === 'LogicalExpression' || n.type === 'BinaryExpression' || n.type === 'AssignmentExpression') n = n.left;
      else if (n.type === 'SequenceExpression') n = n.expressions[0];
      else if (n.type === 'CallExpression') n = n.callee;
      else if (n.type === 'MemberExpression') n = n.object;
      else if (n.type === 'ConditionalExpression') n = n.test;
      else return n;
    }
  };
  walk(ast, (n) => {
    if (n.type === 'ExpressionStatement') {
      const l = leftmost(n.expression);
      if (l && l.type === 'Literal' && l.regex) bad.push('statement starts with a regex literal (SM1.6 parser bug) @' + n.loc.start.line + ':' + n.loc.start.column);
    }
  });
  if (bad.length) { ok = false; console.log(`[acorn es3] ${file}: FAIL: ${bad.slice(0, 10).join(', ')}`); }
  else console.log(`[acorn es3] ${file}: OK (${src.length} bytes, no reserved-word props)`);
}
catch (e) { ok = false; const l = src.split('\n')[e.loc.line - 1] || ''; console.log(`[acorn es3] ${file}: FAIL ${e.message}\n   ...${l.slice(Math.max(0, e.loc.column - 60), e.loc.column + 60)}`); }
if (!process.argv.includes('--no-api')) {
  const pats = { 'Object.defineProperty': /Object\.defineProperty\b/g, 'Object.defineProperties': /Object\.defineProperties/g, 'Object.create': /Object\.create\b/g, 'Object.keys': /Object\.keys\b/g, 'Object.getPrototypeOf': /Object\.getPrototypeOf/g, 'Object.setPrototypeOf': /Object\.setPrototypeOf/g, 'Object.getOwnPropertyDescriptor': /Object\.getOwnPropertyDescriptor/g, 'Object.freeze': /Object\.freeze/g, 'Object.assign': /Object\.assign/g, 'JSON.': /\bJSON\./g, '.bind(': /\.bind\(/g, '.trim(': /\.trim\(/g, '.reduce(': /\.reduce\(/g, 'Array.isArray': /Array\.isArray/g, 'Promise': /\bPromise\b/g, 'Symbol': /\bSymbol\b/g, 'Reflect': /\bReflect\./g, 'WeakMap/Map/Set': /\b(WeakMap|WeakSet|Map|Set)\b/g, '.includes(': /\.includes\(/g };
  const hits = Object.entries(pats).map(([k, r]) => [k, (src.match(r) || []).length]).filter(([, n]) => n);
  console.log('[api refs] ' + (hits.map(([k, n]) => `${k}=${n}`).join(' ') || 'none'));
}
// TV-crash APIs: Maple 5.1 libJi returns corrupt jsvals for these (crashes the whole TV)
for (const [name, re] of [['measureText', /\.measureText\b/], ['globalAlpha read', /[^.\w]globalAlpha\b(?!\s*=[^=])|\.globalAlpha\b(?!\s*=[^=])/]]) {
  if (re.test(src)) { ok = false; console.log('[tv-crash] ' + file + ': FAIL uses ' + name); }
}
process.exit(ok ? 0 : 1);
