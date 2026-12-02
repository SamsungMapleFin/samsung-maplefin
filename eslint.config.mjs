// ESLint (flat config) for the app sources: typescript-eslint strictTypeChecked + stylisticTypeChecked
// plus Maple 5.1 / SpiderMonkey 1.6 bans. Run: npm run lint.
// eslint + typescript-eslint + TypeScript 5.x live in tools/lint/node_modules (typescript-eslint does
// not support the app's TypeScript 7 yet); run via `npm run lint`.
import tseslint from './tools/lint/node_modules/typescript-eslint/dist/index.js';
import { fileURLToPath } from 'node:url';
import maple from './tools/lint/maple-rules.mjs';

const root = fileURLToPath(new URL('./', import.meta.url));

// ---- TV engine bans (everywhere) ----
const TV_BANS = [
  { selector: "Property[kind='get'], Property[kind='set'], MethodDefinition[kind='get'], MethodDefinition[kind='set']", message: 'No getters/setters: ES3 / SpiderMonkey 1.6.' },
  { selector: "MemberExpression[property.name='measureText']", message: 'measureText().width crashes the whole TV (Maple libJi bug): use fontmetrics.ts.' },
  { selector: "MemberExpression[property.name='globalAlpha']", message: 'Reading ctx.globalAlpha crashes the TV; and no canvas in this app.' },
  { selector: "NewExpression[callee.name=/^(Map|Set|WeakMap|WeakSet|Proxy|Symbol)$/]", message: 'Not available on SpiderMonkey 1.6.' },
  { selector: "CallExpression[callee.object.name='Object'][callee.property.name=/^(defineProperty|freeze|keys|create)$/]", message: 'Not reliable on SpiderMonkey 1.6 (es5-sham).' },
  { selector: 'ForOfStatement', message: 'for..of needs Symbol.iterator (not on the TV).' },
  { selector: 'TaggedTemplateExpression', message: 'Not on the TV.' },
  { selector: "Literal[regex.flags=/[suy]/]", message: 'Regex flags s/u/y are not supported by SpiderMonkey 1.6.' },
];
// ---- Maple repaint quirks: DOM work that only the primitives (src/ui/dom.ts) may do ----
// (docs/PERFORMANCE.md; an intended exception: `// eslint-disable-next-line no-restricted-syntax -- <reason>`)
const PRIM = 'see docs/PERFORMANCE.md "Primitives"';
const DOM_BANS = [
  { selector: "AssignmentExpression[left.property.name='src']", message: 'Setting .src outside dom.ts: an <img> src change repaints from the screen origin unless the box has a fixed size; use photo() / setIcon() (' + PRIM + ').' },
  { selector: "CallExpression[callee.property.name='setAttribute'][arguments.0.value='src']", message: 'src change outside dom.ts: use setIcon() (' + PRIM + ').' },
  { selector: "AssignmentExpression[left.property.name='innerHTML']", message: 'innerHTML = outside dom.ts: use setHtml / setFlat (cached, flat markup) (' + PRIM + ').' },
  { selector: "AssignmentExpression[left.object.property.name='style'][left.property.name=/^(left|top)$/]", message: 'Moving an element outside dom.ts: Maple repaints a moved box from its parent origin; use move() on a box in a tight parent (' + PRIM + ').' },
  { selector: "CallExpression[callee.property.name='createElement'][arguments.0.value='img']", message: 'createElement("img") outside dom.ts: use asset() (fixed size) or photo() (' + PRIM + ').' },
  { selector: "NewExpression[callee.name='Image']", message: 'new Image() outside dom.ts: image loading goes through photo() / preloadUiPngs() (' + PRIM + ').' },
];

export default tseslint.config(
  { ignores: ['**/i18n-en.ts', '**/i18n-langs.ts'] },
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    files: ['**/*.ts'],
    plugins: { maple },
    languageOptions: { parserOptions: { project: root + 'tsconfig.json', tsconfigRootDir: root } },
    rules: {
      // ---- TV engine bans ----
      'no-restricted-syntax': ['error', ...TV_BANS, ...DOM_BANS],
      'maple/img-size': 'error',
      'maple/no-nested-markup': 'error',
      'no-restricted-globals': ['error', { name: 'Symbol', message: 'No Symbol on the TV.' }, { name: 'Reflect', message: 'No Reflect on the TV.' }],
      // ---- pragmatic relaxations for this code base (DOM host objects, plugin APIs) ----
      '@typescript-eslint/no-explicit-any': 'off', // Samsung plugin objects are untyped host objects
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off', // string building with numbers everywhere
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/prefer-nullish-coalescing': 'off', // ?? is lowered by Babel, but || reads clearer for strings
      '@typescript-eslint/prefer-optional-chain': 'off',
      '@typescript-eslint/no-unnecessary-condition': 'off', // defensive checks on host objects are intentional
      '@typescript-eslint/prefer-for-of': 'off', // indexed loops are the fast path on SM 1.6
      '@typescript-eslint/consistent-indexed-object-style': 'off',
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/prefer-regexp-exec': 'off',
      '@typescript-eslint/prefer-includes': 'off', // .indexOf: no polyfill needed on the TV
      '@typescript-eslint/prefer-string-starts-ends-with': 'off',
      '@typescript-eslint/use-unknown-in-catch-callback-variable': 'off',
      '@typescript-eslint/no-floating-promises': 'off', // fire-and-forget reports by design
      '@typescript-eslint/only-throw-error': 'off',
      '@typescript-eslint/no-dynamic-delete': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unnecessary-type-parameters': 'off',
      '@typescript-eslint/no-unnecessary-type-conversion': 'off', // String()/Number() on host-object values is defensive
      '@typescript-eslint/no-deprecated': 'off', // keyCode / onunload are what the 2010 engine has
      '@typescript-eslint/unbound-method': 'off', // callbacks in plain option objects never use this
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'none', argsIgnorePattern: '^_' }],
    },
  },
  // the primitives (the only place the quirk workarounds live) and the desktop-only emulator / TV bench code
  {
    files: ['src/ui/dom.ts', 'src/ui/focusring.ts', 'src/emu.ts', 'src/platform/emulator.ts', 'src/bench.ts'],
    rules: { 'no-restricted-syntax': ['error', ...TV_BANS], 'maple/img-size': 'off', 'maple/no-nested-markup': 'off' },
  },
);
