// npm run gallery:shots [-- lang1,lang2] : starts the vite dev server, opens every gallery state in
// headless Chromium (Playwright) and saves gallery/shots/<lang>/<state>.png (960x540 TV area).
// Chromium, not Maple: fonts / AA / some CSS differ from the TV - it is a layout + overflow check.
import { mkdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer } from 'vite';
import { chromium } from 'playwright-core';

// English by default (public screenshots); GALLERY_LANG=pl,de (or an argument) for our checks
const langs = (process.argv[2] || process.env.GALLERY_LANG || 'en').split(',');
const exe = [process.env.CHROME, homedir() + '/.cache/ms-playwright/chromium-1187/chrome-linux/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).find((p) => existsSync(p));
const server = await createServer({ server: { port: 5199, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ executablePath: exe, headless: true });
const page = await browser.newPage({ viewport: { width: 1240, height: 640 } });
// public screenshots show a neutral server address: route it to the dev server's fixture server
const SERVER = 'http://jellyfin.local:8096';
await page.route(SERVER + '/**', async (route) => {
  const r = await fetch(base + '/fx' + route.request().url().slice(SERVER.length));
  await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
});
await page.goto(base + '/gallery.html?state=home');
await page.waitForFunction(() => window.__galleryStates && window.__galleryStates.length);
const states = await page.evaluate(() => window.__galleryStates);
let n = 0;
for (const lang of langs) {
  mkdirSync('gallery/shots/' + lang, { recursive: true });
  for (const st of states) {
    await page.goto(base + '/gallery.html?state=' + st + '&lang=' + lang + '&server=' + encodeURIComponent(SERVER));
    try {
      await page.waitForFunction(() => window.__galleryReady === true, null, { timeout: 15000 });
    } catch (e) {
      console.log('timeout: ' + lang + ' ' + st);
    }
    await page.waitForTimeout(300);
    await page.locator('#tv').screenshot({ path: 'gallery/shots/' + lang + '/' + st + '.png' });
    n++;
  }
}
await browser.close();
await server.close();
console.log('[gallery] ' + n + ' screenshots -> gallery/shots/<lang>/<state>.png (' + langs.join(', ') + ')');
