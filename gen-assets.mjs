// Generates the UI's PNG assets into public/img (copied to dist/img by Vite).
// RULE (TV-measured, docs/PERFORMANCE.md): every asset is generated at the exact pixel size it is
// drawn at - scaled/stretched images cost 1.3-1.7x more to paint on Maple - and overlays of one
// layout are pre-composited into ONE image instead of stacked layers.
// The TV (Maple 5.1) has no border-radius / box-shadow / gradients / background-size, so rounded
// corners, focus glow, fades, pills and icons are pre-rendered images. Dependency-free:
// signed-distance shapes, 4x4 supersampling, zlib PNG encoder.
//   node gen-assets.mjs            (run by `npm run build` and `npm run dev`)
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = 'public/img';
mkdirSync(OUT, { recursive: true });

// ---- palette (keep in sync with src/ui/app.css) ----
const BG = [11, 11, 16];
const SURFACE = blend(BG, [255, 255, 255], 0.06); // rgba(255,255,255,0.06) over BG, pre-blended
const SURFACE2 = blend(BG, [255, 255, 255], 0.1);
const SURFACE_ROW = [29, 29, 39]; // focused episode row (dark, white text stays readable)
const A1 = [0, 164, 220]; // #00a4dc
const A2 = [170, 92, 195]; // #aa5cc3
const WHITE = [242, 242, 245];
const DARK = [11, 11, 16];
const RED = [232, 72, 85];

function blend(a, b, t) {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
}

// ---- PNG encoder ----
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Render w x h; shade(x, y) -> [r, g, b, a(0..1)] evaluated at SS x SS sub-samples
 * (premultiplied average for clean edges).
 */
function render(name, w, h, shade, ss = 4) {
  const buf = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const i = (y * w + x) * 4;
      if (a > 0) {
        buf[i] = Math.round(r / a);
        buf[i + 1] = Math.round(g / a);
        buf[i + 2] = Math.round(b / a);
      }
      buf[i + 3] = Math.round((a / (ss * ss)) * 255);
    }
  }
  const file = png(w, h, buf);
  writeFileSync(OUT + '/' + name + '.png', file);
  total += file.length;
  count++;
}
let total = 0;
let count = 0;

// ---- SDF helpers ----
function sdRoundRect(px, py, x, y, w, h, r) {
  const cx = x + w / 2, cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r);
  const qy = Math.abs(py - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}
function inPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const accentAt = (t) => blend(A1, A2, Math.max(0, Math.min(1, t)));

// ---- rounded image masks: BG-coloured corners over a w x h image ----
function mask(name, w, h, r, color = BG) {
  render(name, w, h, (x, y) => (sdRoundRect(x, y, 0, 0, w, h, r) > 0 ? [...color, 1] : [0, 0, 0, 0]));
}

// ---- focus frame for a focused w x h image: glow margin g, accent ring, BG-coloured corners ----
function focusFrame(name, w, h, r, g = 10, ring = 3, bg = BG) {
  const W = w + 2 * g, H = h + 2 * g;
  render(name, W, H, (x, y) => {
    const d = sdRoundRect(x, y, g, g, w, h, r); // <0 inside the image
    const col = accentAt(x / W);
    if (d < -ring) return [0, 0, 0, 0]; // image shows through
    if (d <= 0) return [...col, 1]; // ring (inside the image edge)
    // outside: glow over the page background (opaque)
    const glow = 0.55 * Math.exp(-d / 4.5);
    return [...blend(bg, col, glow), 1];
  });
}

// ---- pills / panels ----
function pill(name, w, h, r, fill, alpha = 1, border = null) {
  render(name, w, h, (x, y) => {
    const d = sdRoundRect(x, y, 0.5, 0.5, w - 1, h - 1, r);
    if (d > 0) return [0, 0, 0, 0];
    if (border && d > -border.width) return [...border.color, border.alpha === undefined ? 1 : border.alpha];
    return [...fill, alpha];
  });
}

/** ring only (transparent inside), BG outside the rounded corners */
function ring(name, w, h, r, width, gradient = true, outside = BG) {
  render(name, w, h, (x, y) => {
    const d = sdRoundRect(x, y, 0.5, 0.5, w - 1, h - 1, r);
    if (d > 0) {
      // only the corner areas need masking; edges are covered by the ring
      return [...outside, 1];
    }
    if (d > -width) return [...(gradient ? accentAt(x / w) : WHITE), 1];
    return [0, 0, 0, 0];
  });
}

// ---- gradients (stretched with <img width height>) ----
const smooth = (t) => t * t * (3 - 2 * t);
function gradH(name, w, h, color, aFrom, aTo, knee = 1) {
  render(name, w, h, (x) => {
    const t = Math.min(1, x / w / knee);
    return [...color, aFrom + (aTo - aFrom) * smooth(t)];
  }, 1);
}
function gradV(name, w, h, color, aFrom, aTo) {
  render(name, w, h, (_x, y) => [...color, aFrom + (aTo - aFrom) * smooth(y / h)], 1);
}

// ---- icons (white "l" and dark "d" variants) ----
function icon(name, size, shape) {
  for (const [suffix, col] of [['l', WHITE], ['d', DARK]]) {
    render('i-' + name + '-' + suffix, size, size, (x, y) => (shape(x / size, y / size) ? [...col, 1] : [0, 0, 0, 0]), 6);
  }
}
const tri = (pts) => (x, y) => inPoly(x, y, pts);
/**
 * inside a heart: two lobes (circles of radius r at 0.5 +- c, cy) joined by their outer tangent
 * lines down to the tip (0.5, tipY). Symmetric about x = 0.5 (the pixel edge between columns 9|10 of
 * the 20 px icon), lobes spanning exactly 0.5 +- (c + r).
 */
function heartShape(c, cy, r, tipY) {
  // outer tangent point on the left lobe as seen from the tip (the right one is its mirror)
  const dx = 0.5 - c - 0.5, dy = cy - tipY; // tip -> left centre
  const d = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx) - Math.asin(r / d); // direction tip -> tangent point (outer side)
  const len = Math.sqrt(d * d - r * r);
  const px = 0.5 + len * Math.cos(a), py = tipY + len * Math.sin(a);
  const body = [[0.5, tipY], [px, py], [0.5 - c, cy], [0.5 + c, cy], [1 - px, py]];
  const inside = (x, y) =>
    Math.hypot(x - 0.5 + c, y - cy) < r || Math.hypot(x - 0.5 - c, y - cy) < r || inPoly(x, y, body);
  inside.sinTip = Math.abs(Math.cos(a)); // sin of the half-angle at the tip (vs the vertical)
  return inside;
}
// lobes 0.1..0.9 (16 px, whole-pixel edges), top 0.16, tip 0.85 (= y 17 px, a pixel edge)
const HEART = [0.19, 0.37, 0.21, 0.85];
const inHeart = heartShape(...HEART);
// outline (favourite off): the exact inward offset of the same heart by a 2 px stroke, like 'circle'
const HEART_STROKE = 0.1;
const inHeartHole = heartShape(HEART[0], HEART[1], HEART[2] - HEART_STROKE, HEART[3] - HEART_STROKE / inHeart.sinTip);

const SHAPES = {
  play: tri([[0.28, 0.18], [0.82, 0.5], [0.28, 0.82]]),
  pause: (x, y) => y > 0.2 && y < 0.8 && ((x > 0.24 && x < 0.42) || (x > 0.58 && x < 0.76)),
  ff: (x, y) => inPoly(x, y, [[0.12, 0.22], [0.5, 0.5], [0.12, 0.78]]) || inPoly(x, y, [[0.5, 0.22], [0.88, 0.5], [0.5, 0.78]]),
  rw: (x, y) => inPoly(x, y, [[0.88, 0.22], [0.5, 0.5], [0.88, 0.78]]) || inPoly(x, y, [[0.5, 0.22], [0.12, 0.5], [0.5, 0.78]]),
  restart: (x, y) => (x > 0.2 && x < 0.32 && y > 0.2 && y < 0.8) || inPoly(x, y, [[0.8, 0.2], [0.34, 0.5], [0.8, 0.8]]),
  check: (x, y) => sdSegment(x, y, 0.2, 0.52, 0.42, 0.74) < 0.09 || sdSegment(x, y, 0.42, 0.74, 0.82, 0.28) < 0.09,
  star: (() => {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.2 : 0.46;
      pts.push([0.5 + r * Math.cos(a), 0.53 + r * Math.sin(a)]);
    }
    return tri(pts);
  })(),
  list: (x, y) => x > 0.18 && x < 0.82 && ((y > 0.24 && y < 0.34) || (y > 0.45 && y < 0.55) || (y > 0.66 && y < 0.76)),
  back: (x, y) => sdSegment(x, y, 0.62, 0.2, 0.32, 0.5) < 0.08 || sdSegment(x, y, 0.32, 0.5, 0.62, 0.8) < 0.08,
  audio: (x, y) =>
    inPoly(x, y, [[0.14, 0.38], [0.3, 0.38], [0.52, 0.18], [0.52, 0.82], [0.3, 0.62], [0.14, 0.62]]) ||
    Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.2) < 0.05 && x > 0.62 ||
    Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.34) < 0.05 && x > 0.7,
  // filled heart (favourite on); 'heart0' = its 2 px outline (off)
  heart: (x, y) => inHeart(x, y),
  heart0: (x, y) => inHeart(x, y) && !inHeartHole(x, y),
  // empty circle (not watched) next to 'check' (watched)
  circle: (x, y) => Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.3) < 0.05,
  // previous / next episode (OSD): triangle + bar
  prev: (x, y) => (x > 0.22 && x < 0.34 && y > 0.24 && y < 0.76) || inPoly(x, y, [[0.78, 0.24], [0.36, 0.5], [0.78, 0.76]]),
  next: (x, y) => (x > 0.66 && x < 0.78 && y > 0.24 && y < 0.76) || inPoly(x, y, [[0.22, 0.24], [0.64, 0.5], [0.22, 0.76]]),
  // quality: three sliders (line + knob)
  tune: (x, y) =>
    ((Math.abs(y - 0.26) < 0.045 || Math.abs(y - 0.5) < 0.045 || Math.abs(y - 0.74) < 0.045) && x > 0.14 && x < 0.86) ||
    (Math.abs(x - 0.64) < 0.07 && Math.abs(y - 0.26) < 0.1) || (Math.abs(x - 0.34) < 0.07 && Math.abs(y - 0.5) < 0.1) || (Math.abs(x - 0.56) < 0.07 && Math.abs(y - 0.74) < 0.1),
  // settings icons: play in a ring, a person, a chevron
  playc: (x, y) => Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.38) < 0.05 || inPoly(x, y, [[0.41, 0.33], [0.68, 0.5], [0.41, 0.67]]),
  person: (x, y) => Math.hypot(x - 0.5, y - 0.33) < 0.17 || (y > 0.62 && y < 0.84 && sdRoundRect(x, y, 0.17, 0.6, 0.66, 0.3, 0.14) < 0),
  chev: (x, y) => sdSegment(x, y, 0.4, 0.26, 0.64, 0.5) < 0.07 || sdSegment(x, y, 0.64, 0.5, 0.4, 0.74) < 0.07,
  // info: ring, dot, bar
  info: (x, y) =>
    Math.abs(Math.hypot(x - 0.5, y - 0.5) - 0.38) < 0.05 || Math.hypot(x - 0.5, y - 0.31) < 0.06 || (Math.abs(x - 0.5) < 0.05 && y > 0.42 && y < 0.72),
  sub: (x, y) => {
    const d = sdRoundRect(x, y, 0.08, 0.2, 0.84, 0.6, 0.1);
    if (d > 0) return false;
    if (d > -0.07) return true;
    return (y > 0.5 && y < 0.58 && ((x > 0.22 && x < 0.5) || (x > 0.56 && x < 0.78))) || (y > 0.64 && y < 0.72 && x > 0.22 && x < 0.66);
  },
};

// ================= assets =================
// card sizes (keep in sync with src/ui/cards.ts / details.ts): corner masks over server images
// drawn at their natural size. Focus is NOT a card asset any more (0.5.0): see the ring bars below.
const CARDS = {
  p: [120, 180, 8], // poster (Home latest rows, Library)
  s: [100, 150, 7], // small poster (Search)
  t: [208, 117, 8], // landscape thumb (Home resume / libraries)
  e: [112, 63, 6], // episode thumb (Details)
};
for (const k in CARDS) {
  const [w, h, r] = CARDS[k];
  mask('m-' + k, w, h, r);
}
mask('m-poster-l', 180, 270, 10); // details poster (no hardware backdrop)

// focus ring: horizontal bars with the accent gradient at the exact width (src/ui/focusring.ts
// RING_WIDTHS = image width + 2 * (BAR + 1)); the vertical bars are solid end colours
const RING_WIDTHS = [108, 128, 216, 904];
for (const W of RING_WIDTHS) render('fr-' + W, W, 3, (x) => [...accentAt(x / W), 1], 1);

// buttons
pill('btn', 210, 44, 22, [255, 255, 255], 0.12);
pill('btn-f', 210, 44, 22, WHITE, 1);
pill('btn-n', 186, 44, 22, [255, 255, 255], 0.12); // narrow pill: 3 in a 640 px card
pill('btn-nf', 186, 44, 22, WHITE, 1);
pill('tab-f', 150, 36, 18, WHITE, 1);
pill('key', 60, 40, 10, [255, 255, 255], 0.08);
pill('key-f', 60, 40, 10, WHITE, 1);
pill('keyw', 124, 40, 10, [255, 255, 255], 0.08);
pill('keyw-f', 124, 40, 10, WHITE, 1);
pill('field', 520, 46, 12, SURFACE2, 1, { width: 2, color: [58, 58, 70] });
pill('field-f', 520, 46, 12, SURFACE2, 1, { width: 2, color: A1 });
pill('field-s', 600, 46, 12, SURFACE2, 1, { width: 2, color: [58, 58, 70] });
pill('field-sf', 600, 46, 12, SURFACE2, 1, { width: 2, color: A1 });
pill('hbtn', 120, 32, 16, [255, 255, 255], 0.12); // header / OSD action buttons
pill('hbtn-f', 120, 32, 16, WHITE, 1);
// OSD icon buttons (player): round 44 px pill + 22 px icon pre-composited, normal / focused
function iconPill(name, w, h, r, fill, border, shape, col, s = 22) {
  const ox = (w - s) / 2, oy = (h - s) / 2;
  render(name, w, h, (x, y) => {
    const d = sdRoundRect(x, y, 0.5, 0.5, w - 1, h - 1, r);
    if (d > 0) return [0, 0, 0, 0];
    if (d > -border.width) return [...border.color, 1];
    const u = (x - ox) / s, v = (y - oy) / s;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 && shape(u, v) ? [...col, 1] : [...fill, 1];
  }, 6);
}
const OSD_ICONS = ['prev', 'rw', 'play', 'pause', 'ff', 'next', 'audio', 'sub', 'list', 'tune', 'info'];
for (const n of OSD_ICONS) {
  iconPill('ob-' + n, 44, 44, 22, [21, 21, 29], { width: 1, color: [74, 74, 92] }, SHAPES[n], WHITE);
  iconPill('ob-' + n + '-f', 44, 44, 22, WHITE, { width: 2, color: A1 }, SHAPES[n], DARK);
}
// side panel (sidepanel.ts, the Jellyfin Android TV settings look): panel, focused rows, icons
const SP_BG = [28, 32, 38]; // #1C2026
const SP_ROW = [54, 57, 63]; // #36393F
const SP_ICON = [207, 207, 207]; // #CFCFCF
const SP_CYAN = [0, 164, 221];
pill('sp-panel', 350, 508, 16, SP_BG, 1);
for (const h of [44, 58, 79]) pill('sp-row' + h, 334, h, 16, SP_ROW, 1);
mask('m-sp', 112, 63, 6, SP_BG);
mask('m-spf', 112, 63, 6, SP_ROW);
for (const n of ['tune', 'playc', 'sub', 'person', 'info', 'chev']) {
  render('sp-' + n, 24, 24, (x, y) => (SHAPES[n](x / 24, y / 24) ? [...SP_ICON, 1] : [0, 0, 0, 0]), 6);
}
// check box / radio, 20 px: on = cyan with a white check / dot, off = a grey ring
render('sp-on', 20, 20, (x, y) => {
  if (sdRoundRect(x, y, 1, 1, 18, 18, 4) > 0) return [0, 0, 0, 0];
  return SHAPES.check(x / 20, y / 20) ? [...WHITE, 1] : [...SP_CYAN, 1];
}, 6);
render('sp-off', 20, 20, (x, y) => {
  const d = sdRoundRect(x, y, 1, 1, 18, 18, 4);
  return d <= 0 && d > -2 ? [116, 116, 116, 1] : [0, 0, 0, 0];
}, 6);
render('sp-radio', 20, 20, (x, y) => {
  const r = Math.hypot(x - 10, y - 10);
  return r > 9 ? [0, 0, 0, 0] : r < 4 ? [...WHITE, 1] : [...SP_CYAN, 1];
}, 6);
render('sp-radio0', 20, 20, (x, y) => {
  const r = Math.hypot(x - 10, y - 10);
  return r <= 9 && r > 7 ? [116, 116, 116, 1] : [0, 0, 0, 0];
}, 6);
// next / previous episode card above the OSD buttons; its picture's rounded corners
pill('ncard', 328, 110, 12, [22, 22, 30], 1, { width: 1, color: [42, 42, 54] });
mask('m-nc', 160, 90, 6, [22, 22, 30]);
pill('row-f', 372, 34, 8, WHITE, 1); // side menu row (track menu)
pill('srow-f', 560, 36, 8, WHITE, 1); // settings row
pill('panel', 640, 440, 18, [22, 22, 30], 1, { width: 1, color: [42, 42, 54] }); // info / settings
pill('panel-tall', 640, 530, 18, [22, 22, 30], 1, { width: 1, color: [42, 42, 54] }); // info / settings
pill('panel-short', 640, 200, 18, [22, 22, 30], 1, { width: 1, color: [42, 42, 54] }); // settings: subtitles (sample below it)
pill('card', 640, 400, 18, SURFACE, 1);
pill('card-pw', 680, 440, 18, SURFACE, 1); // password login card (drawn at exactly this size)
pill('digit', 64, 84, 12, SURFACE2, 1);
pill('toast', 600, 52, 26, [21, 21, 29], 1, { width: 2, color: A1 });
pill('toast-e', 600, 52, 26, [40, 16, 22], 1, { width: 2, color: RED });
pill('busy', 260, 52, 26, [21, 21, 29], 1, { width: 1, color: [74, 74, 92] });
// seek / restart spinner: 12 frames of 48x48 in one strip (CSS sprite, background-position steps):
// a dark disc (contrast over any video frame) with 12 dots, the head in the accent colour and a
// fading tail behind it
render('spin', 48 * 12, 48, (x, y) => {
  const f = Math.floor(x / 48);
  const lx = x - f * 48, ly = y;
  const cx = 24, cy = 24;
  for (let k = 0; k < 12; k++) {
    const a = (2 * Math.PI * k) / 12 - Math.PI / 2;
    const dx = cx + 15 * Math.cos(a), dy = cy + 15 * Math.sin(a);
    if (Math.hypot(lx - dx, ly - dy) < 3.6) {
      const age = (f - k + 12) % 12; // 0 = head
      if (age === 0) return [...A1, 1];
      return [...WHITE, Math.max(0.18, 0.85 - age * 0.12)];
    }
  }
  const r = Math.hypot(lx - cx, ly - cy);
  return [...DARK, r < 23 ? 0.6 : 0];
});
pill('chip', 64, 24, 6, [255, 255, 255], 0, { width: 1, color: [160, 160, 176], alpha: 0.8 });
pill('knob', 16, 16, 8, WHITE, 1); // player knob, exact-size div background
pill('bubble', 80, 28, 14, WHITE, 1); // seek-time bubble above the knob
// ---- combined, native-size overlays (one image per layout, never stretched) ----
// full-screen backdrop overlay (backdrop = ImageViewer plane under the transparent canvas, or the
// canvas fallback): fades into the page colour on the left (text column) and below y~380 (rows),
// darkens the top (header). Drawn 1:1 into the background canvas.
render('ov-full', 960, 540, (x, y) => {
  const aL = x < 200 ? 0.96 : 0.96 * (1 - smooth(Math.min(1, (x - 200) / 460)));
  const aB = y < 180 ? 0 : smooth(Math.min(1, (y - 180) / 100)); // opaque from y=280 (strip area)
  const aT = 0.6 * (1 - smooth(Math.min(1, y / 90)));
  const a = 1 - (1 - aL) * (1 - aB) * (1 - aT);
  return [...BG, a];
}, 1);
// small canvas backdrop (ImageViewer off): 640x360 at (320,0) under this overlay
render('ov-hero', 640, 360, (x, y) => {
  const aL = x < 120 ? 1 : 1 - smooth(Math.min(1, (x - 120) / 320));
  const aB = y < 180 ? 0 : smooth(Math.min(1, (y - 180) / 100));
  const aT = 0.6 * (1 - smooth(Math.min(1, y / 80)));
  const a = 1 - (1 - aL) * (1 - aB) * (1 - aT);
  return [...BG, a];
}, 1);
// player OSD: top and bottom strips at their drawn size (the middle stays untouched)
gradV('ov-osd-top', 960, 110, [0, 0, 0], 0.75, 0);
// bottom OSD: quick ramp to a strong backing behind the titles / buttons / times (over video)
render('ov-osd-bot', 960, 250, (_x, y) => [11, 11, 16, y < 50 ? 0.9 * smooth(y / 50) : 0.9 + 0.06 * Math.min(1, (y - 50) / 60)], 1);
// "Szukaj" tile in the libraries row (208x117, like a library thumb)
render('tile-search', 208, 117, (x, y) => {
  const cx = 104, cy = 54;
  const d = Math.hypot(x - cx + 6, y - cy + 6);
  const lens = d > 17 && d < 24;
  const handle = sdSegment(x, y, cx + 11, cy + 11, cx + 26, cy + 26) < 4;
  if (lens || handle) return [...WHITE, 1];
  const t = (x / 208) * 0.6 + (y / 117) * 0.4;
  return [...blend(blend(A1, A2, t), BG, 0.55), 1];
});
// a library without its own image (playlists, collections ...): the same tile with a list mark
render('tile-lib', 208, 117, (x, y) => {
  const cx = 104, cy = 54;
  const bars = x > cx - 26 && x < cx + 26 && [cy - 16, cy, cy + 16].some((b) => Math.abs(y - b) < 3.5);
  const dots = [cy - 16, cy, cy + 16].some((b) => Math.hypot(x - (cx - 36), y - b) < 4.5);
  if (bars || dots) return [...WHITE, 1];
  const t = (x / 208) * 0.6 + (y / 117) * 0.4;
  return [...blend(blend(A2, A1, t), BG, 0.55), 1];
});
// logo mark (SamsungMapleFin): a maple leaf in the accent gradient (28-unit outline)
const LEAF = [[14, 1], [16.5, 7], [21, 5], [19.5, 11], [26, 10], [23, 15], [27, 17], [19, 20], [20, 23], [15, 21], [15, 27], [13, 27], [13, 21], [8, 23], [9, 20], [1, 17], [5, 15], [2, 10], [8.5, 11], [7, 5], [11.5, 7]];
// brand tile (brand/logo.svg): plain opaque SQUARE, vertical #1a1a24 -> #0b0b10, leaf in the
// diagonal accent gradient (leaf = 364/512 of the tile, centred). Non-square icons: tile background
// over the whole area, leaf sized by the shorter side.
function brandTile(name, w, h, dir) {
  if (dir) mkdirSync(dir, { recursive: true });
  const side = Math.min(w, h);
  const unit = (side * 13) / 512; // svg: 13 px per leaf unit at 512
  const ox = w / 2 - 14 * unit;
  const oy = h / 2 - 14 * unit;
  const buf = Buffer.alloc(w * h * 4);
  const ss = 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss, py = y + (sy + 0.5) / ss;
          const lx = (px - ox) / unit, ly = (py - oy) / unit;
          const c = inPoly(lx, ly, LEAF) ? accentAt((px / w + py / h) / 2) : blend([26, 26, 36], [11, 11, 16], py / h);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const i = (y * w + x) * 4;
      buf[i] = Math.round(r / (ss * ss)); buf[i + 1] = Math.round(g / (ss * ss)); buf[i + 2] = Math.round(b / (ss * ss)); buf[i + 3] = 255;
    }
  }
  const file = png(w, h, buf);
  writeFileSync((dir || OUT) + '/' + name + '.png', file);
  total += file.length;
  count++;
}
brandTile('logo', 28, 28); // header mark
brandTile('logo-96', 96, 96); // boot screen
// widget icons for the TV's app list (config.xml sizes)
function widgetIcon(name, w, h) {
  brandTile(name, w, h, 'public/icon');
}
widgetIcon('SMF_106_87', 106, 87);
widgetIcon('SMF_115_95', 115, 95);
widgetIcon('SMF_85_70', 85, 70);
widgetIcon('SMF_95_78', 95, 78);
// icons
for (const n in SHAPES) {
  icon(n, 20, SHAPES[n]);
}
render('i-star-16', 16, 16, (x, y) => (SHAPES.star(x / 16, y / 16) ? [...WHITE, 1] : [0, 0, 0, 0]), 6); // meta line
for (const n of ['play', 'pause', 'ff', 'rw']) {
  for (const [suffix, col] of [['l', WHITE]]) {
    render('i-' + n + '-28' + suffix, 28, 28, (x, y) => (SHAPES[n](x / 28, y / 28) ? [...col, 1] : [0, 0, 0, 0]), 6);
  }
}

console.log('[assets] ' + count + ' PNGs, ' + Math.round(total / 1024) + ' KB -> ' + OUT);
