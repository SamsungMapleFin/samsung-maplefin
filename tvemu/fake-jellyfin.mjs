// Fake Jellyfin for the TV render tests (and anything else that needs a server): the screen gallery's
// fixture data (gallery/fixtures.ts: Blender open movies, a series, next up, segments ...) over real
// HTTP, images from gallery/media (gallery/fx-images.mjs). Writes (POST/DELETE) answer with the same
// fixtures, so toggles "work" without changing anything.
//   node tvemu/fake-jellyfin.mjs [port=8096]      (Node >= 22.18: loads the .ts fixtures directly)
import { createServer } from 'node:http';
import { fixture } from '../gallery/fixtures.ts';
import { fxImage } from '../gallery/fx-images.mjs';

/** start on port (0 = any free one); resolves { port, close, log } (log = every request "METHOD path") */
export function startFakeJellyfin(port = 0) {
  const log = [];
  const srv = createServer((req, res) => {
    const url = req.url || '/';
    log.push(req.method + ' ' + url);
    // the body is not needed: read and drop it
    req.on('data', () => {});
    req.on('end', () => {
      if (/\/Items\/[^/]+\/Images\/|\/Trickplay\/|\/SamsungMapleFin\/Frame\//.test(url)) return fxImage(url, res);
      // no 204: Maple's XHR never completes an empty 204 (see api.ts fire())
      const r = fixture(req.method || 'GET', url);
      res.statusCode = r.status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(r.body);
    });
  });
  return new Promise((resolve) => {
    srv.listen(port, '127.0.0.1', () => {
      const a = srv.address();
      resolve({ port: a.port, log, close: () => new Promise((r) => srv.close(() => r())) });
    });
  });
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const s = await startFakeJellyfin(Number(process.argv[2] || 8096));
  console.log('fake Jellyfin on http://127.0.0.1:' + s.port + '/');
}
