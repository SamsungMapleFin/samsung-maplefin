// Playback info panel (player OSD "Informacje"): what is playing and how. Solid PNG panel over the
// video; rows are rebuilt from a provider every second but only lines whose text changed are
// touched (small repaints). Closed with RETURN / OK / INFO.
import { app, uiGen } from '../app';
import type { Key } from '../platform/types';
import { asset, buildOnce, byId, esc, mk, setHtml, vis } from './dom';

const ROWS = 20;
const ROW_H = 19;

export interface InfoProvider {
  title?: string;
  rows(): [string, string][];
  /** every 3 s while open (e.g. the server's session / transcoding info) */
  slowTick?(): void;
}

const PI = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  open: false,
  made: false,
  root: null as HTMLElement | null,
  p: null as InfoProvider | null,
  timer: 0 as unknown as ReturnType<typeof setInterval>,
  ticks: 0,
  lines: [] as string[],
};

function make(): void {
  if (PI.made && PI.uiGen === uiGen()) return;
  PI.uiGen = uiGen();
  PI.made = true;
  const r = mk(byId('app')!, 'pinfo', '', 160, 50, 640, 440);
  r.style.zIndex = '37'; // above the focus ring (30)
  r.style.visibility = 'hidden';
  let h = asset('panel', 0, 0, 640, 440) + '<div id="pi-title" class="t s19 b c1" style="left:28px;top:16px;width:580px;height:24px"></div>';
  for (let i = 0; i < ROWS; i++) {
    h += '<div id="pi-k' + i + '" class="t s12 c2" style="left:28px;top:' + (48 + i * ROW_H) + 'px;width:170px;height:17px"></div>';
    h += '<div id="pi-v' + i + '" class="t s12 c1" style="left:200px;top:' + (48 + i * ROW_H) + 'px;width:412px;height:17px"></div>';
  }
  buildOnce(r, h);
  PI.root = r;
}

/**
 * build the (hidden) panel ahead of its first open (boot): the first open is then a visibility change
 * of a ready panel (its box only) instead of a new subtree (invalidated from the screen origin)
 */
export function preparePlayInfo(): void {
  make();
}

function render(): void {
  const p = PI.p;
  if (!p) return;
  const rows = p.rows();
  for (let i = 0; i < ROWS; i++) {
    const row = rows[i];
    const line = row ? row[0] + '\u0001' + row[1] : '';
    if (PI.lines[i] === line) continue;
    PI.lines[i] = line;
    setHtml(byId('pi-k' + i), row ? esc(row[0]) : '');
    setHtml(byId('pi-v' + i), row ? esc(row[1]) : '');
  }
}

function tick(): void {
  if (!PI.open) return;
  PI.ticks++;
  if (PI.ticks % 3 === 0 && PI.p && PI.p.slowTick) PI.p.slowTick();
  render();
}

export function playInfoOpen(): boolean {
  return PI.open;
}

export function openPlayInfo(p: InfoProvider): void {
  make();
  PI.p = p;
  PI.open = true;
  PI.lines = [];
  setHtml(byId('pi-title'), esc(p.title || 'Playback info'));
  PI.ticks = 0;
  if (p.slowTick) p.slowTick();
  render();
  vis(PI.root, true);
  clearInterval(PI.timer);
  PI.timer = setInterval(tick, 1000);
}

export function closePlayInfo(): void {
  if (!PI.open) return;
  PI.open = false;
  clearInterval(PI.timer);
  vis(PI.root, false);
  app.platform.focusAnchor();
}

export function playInfoKey(k: Key): boolean {
  if (k === 'back' || k === 'enter' || k === 'info' || k === 'exit' || k === 'blue') closePlayInfo();
  return true;
}
