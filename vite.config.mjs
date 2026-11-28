// Dev: `vite` serves index.html = desktop emulator (src/emu.ts, ESM, modern browser).
// Build: lib-mode IIFE of src/tv.ts -> Babel (ES3, ie 6 target) -> terser (ie8) -> polyfills
// prepended raw -> dist/app.js (global `SamsungMapleFin`, aliases `MapleFin` + `JellyCast`), dist/app.css, dist/index.html (tv/index.html).
// Same toolchain as /home/lte/hobby/samsung/toolchain/es3tool (proven on SpiderMonkey 1.6).
import { defineConfig } from 'vite';
import { transformAsync } from '@babel/core';
import { minify } from 'terser';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const read = (id) => readFileSync(require.resolve(id), 'utf8');

// Raw ES3 scripts, concatenated BEFORE the IIFE (never through the bundler,
// so no interop helper using Object.defineProperty runs before the shims).
// Order matters: shim -> sham (Object.create/defineProperty via __defineGetter__) -> JSON -> Promise -> extras
export const POLYFILL_FILES = [
  'es5-shim/es5-shim.min.js',
  'es5-shim/es5-sham.min.js',
  'json3/lib/json3.min.js',
  'promise-polyfill/dist/polyfill.min.js',
  './polyfills/extra.js',
];
const POLYFILLS = POLYFILL_FILES.map(read).join('\n;\n');

/** Lower the final bundle to ES3 with Babel, then minify ES3-safely. */
function es3({ minify: doMinify = true } = {}) {
  return {
    name: 'es3-lower',
    apply: 'build',
    enforce: 'post',
    generateBundle() {
      // plain classic-script index.html for the TV widget zip (lib mode emits none)
      this.emitFile({ type: 'asset', fileName: 'index.html', source: readFileSync('tv/index.html', 'utf8') });
    },
    async renderChunk(code) {
      const out = await transformAsync(code, {
        babelrc: false,
        configFile: false,
        sourceType: 'script',
        compact: false,
        presets: [[
          '@babel/preset-env',
          {
            targets: { ie: '6' }, // lowest Babel/browserslist target -> enables every ES3 transform
            modules: false,
            exclude: ['transform-typeof-symbol'], // no Symbol on device; avoids _typeof helper everywhere
          },
        ]],
        assumptions: {
          setPublicClassFields: true,
          setClassMethods: true,
          privateFieldsAsProperties: true,
          constantSuper: true,
          noClassCalls: true,
          superIsCallableConstructor: true,
          iterableIsArray: true,
          skipForOfIteratorClosing: true,
          objectRestNoSymbols: true,
          setSpreadProperties: true,
          setComputedProperties: true,
          pureGetters: true,
          ignoreToPrimitiveHint: true,
          ignoreFunctionLength: true,
          noDocumentAll: true,
          mutableTemplateObject: true,
          noNewArrows: true,
        },
        plugins: [
          '@babel/plugin-transform-member-expression-literals', // o.default -> o["default"]
          '@babel/plugin-transform-property-literals', // {catch: 1} -> {"catch": 1}
          '@babel/plugin-transform-reserved-words', // var enum -> var _enum
        ],
      });
      let js = out.code;
      if (doMinify) {
        const m = await minify(js, {
          ecma: 5,
          ie8: true,
          safari10: false,
          compress: { arrows: false, unsafe_arrows: false, passes: 2 },
          mangle: true,
          format: { ascii_only: true, comments: false },
        });
        js = m.code;
      }
      // aliases: the installed loader calls JellyCast.boot/cmd/shutdown
      js += '\n;var MapleFin = SamsungMapleFin; var JellyCast = SamsungMapleFin;\n';
      return { code: process.env.ES3_NOPOLY ? js : POLYFILLS + '\n;\n' + js, map: null };
    },
  };
}

/** .env.debug: SERVER=..., BRIDGE=... (developer LAN values, never in src/) */
function readEnv(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

/**
 * dev server only: images of the screen gallery's fixture "server" (/fx/...): open-movie posters and
 * stills from gallery/media (CREDITS.md), pre-sized to what the app requests
 */
function galleryImages() {
  const dir = new URL('./gallery/media/', import.meta.url).pathname;
  return {
    name: 'gallery-images',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || req.url.indexOf('/fx/') !== 0) return next();
        const u = new URL(req.url, 'http://x');
        const p = u.searchParams;
        const idx = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
        let w = Number(p.get('fillWidth') || p.get('w') || 320);
        let h = Number(p.get('fillHeight') || p.get('h') || 146);
        let m = /\/Items\/([^/]+)\/Images\/([A-Za-z]+)/.exec(u.pathname);
        let id = m ? m[1] : '';
        const type = m ? m[2] : 'Trickplay';
        if (!m) {
          m = /\/Trickplay\/([^/]+)\//.exec(u.pathname);
          id = m ? m[1] : '';
        }
        const e = idx[id];
        if (!e || type === 'Logo') {
          res.statusCode = 404;
          return res.end();
        }
        const key = type === 'Backdrop' ? e.backdrop || e.still : h > w && e.poster ? e.poster : e.still || e.poster;
        let file = dir + key + '-' + w + 'x' + h + '.jpg';
        if (!existsSync(file)) {
          // nearest pre-sized variant of the same image
          const all = readdirSync(dir).filter((f) => f.indexOf(key + '-') === 0);
          all.sort((a, b) => Math.abs(parseInt(a.split('-').pop()) - w) - Math.abs(parseInt(b.split('-').pop()) - w));
          if (!all.length) {
            res.statusCode = 404;
            return res.end();
          }
          file = dir + all[0];
        }
        res.setHeader('Content-Type', 'image/jpeg');
        res.end(readFileSync(file));
      });
    },
  };
}

// `vite build` = RELEASE (dist/: no default server, no bridge, no remote console);
// `vite build --mode debug` = DEBUG (dist-debug/: + remote console, defaults from .env.debug);
// `vite` (dev server, desktop emulator) = debug code, but the emulator clears the bridge.
export default defineConfig(({ command, mode }) => {
  const debug = mode === 'debug' || command === 'serve';
  const env = mode === 'debug' ? readEnv('.env.debug') : {};
  return {
  define: {
    __DEBUG__: JSON.stringify(debug),
    __DEF_SERVER__: JSON.stringify(env.SERVER || ''),
    __DEF_BRIDGE__: JSON.stringify(env.BRIDGE || ''),
  },
  resolve: {
    // release: the remote console module is replaced by an empty stub (zero debug code shipped)
    alias: debug ? [] : [{ find: /^\.\/debug-remote$/, replacement: new URL('./src/debug-remote-off.ts', import.meta.url).pathname }],
  },
  plugins: [es3({ minify: process.env.ES3_MINIFY !== '0' }), galleryImages()],
  server: { port: 5180, strictPort: false, host: true },
  css: { transformer: 'postcss' },
  build: {
    target: 'esnext', // Oxc only strips TS; Babel does ALL lowering
    minify: false, // Vite's minifier is not ES3-aware; terser runs inside es3()
    cssMinify: false, // keep CSS 2.1 verbatim (no #rrggbbaa, no shorthand rewrites)
    cssTarget: false,
    sourcemap: false,
    outDir: mode === 'debug' ? 'dist-debug' : 'dist',
    emptyOutDir: true,
    lib: {
      entry: 'src/tv.ts',
      formats: ['iife'],
      name: 'SamsungMapleFin',
      fileName: () => 'app.js',
      cssFileName: 'app',
    },
    rolldownOptions: {
      // no Object.defineProperty(exports, Symbol.toStringTag, ...): there is no Symbol on the TV
      output: { esModule: false, exports: 'named', generatedCode: { symbols: false, preset: 'es5' } },
    },
  },
  };
});
