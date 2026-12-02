// check-css: skip (dev / test only, never bundled for the TV)
// Images of the fixture "server" (screen gallery, tvemu fake Jellyfin): open-movie posters and stills
// from gallery/media (CREDITS.md), pre-sized to what the app requests. path = "/Items/<id>/Images/...",
// a trickplay thumbnail or a plugin video frame (sintel-still2-960x408: m2's 2.35:1 full-screen frame size)
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const dir = new URL('./media/', import.meta.url).pathname;

/** answers an image request (200 jpeg or 404) */
export function fxImage(path, res) {
  const req = { url: path };
  const u = new URL(req.url, 'http://x');
  const p = u.searchParams;
  const idx = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
  const w = Number(p.get('fillWidth') || p.get('w') || 320);
  const h = Number(p.get('fillHeight') || p.get('h') || 146);
  let m = /\/Items\/([^/]+)\/Images\/([A-Za-z]+)/.exec(u.pathname);
  let id = m ? m[1] : '';
  const type = m ? m[2] : 'Trickplay';
  if (!m) {
    m = /\/Trickplay\/([^/]+)\//.exec(u.pathname);
    id = m ? m[1] : '';
  }
  if (!m) {
    // the server plugin's video frame (/SamsungMapleFin/Frame/<id>.jpg?t=&w=&h=): the item's still
    m = /\/Frame\/([^/.]+)\.jpg/.exec(u.pathname);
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
}
