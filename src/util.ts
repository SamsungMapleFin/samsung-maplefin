export function esc(s: unknown): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const TICKS_PER_SEC = 10000000;

export function ticksToSec(t: number | undefined | null): number {
  return t ? Math.floor(t / TICKS_PER_SEC) : 0;
}

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = (m < 10 && h ? '0' : '') + m;
  const ss = (s < 10 ? '0' : '') + s;
  return (h ? h + ':' : '') + mm + ':' + ss;
}

export function fmtRuntime(ticks: number | undefined): string {
  const min = Math.round(ticksToSec(ticks) / 60);
  if (!min) return '';
  const h = Math.floor(min / 60);
  return (h ? h + ' h ' : '') + (min % 60) + ' min';
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function byId(id: string): HTMLElement {
  return document.getElementById(id)!;
}

/** query string from a flat object, skipping null/undefined */
export function qs(params: { [k: string]: string | number | boolean | null | undefined }): string {
  const out: string[] = [];
  for (const k in params) {
    const v = params[k];
    if (v !== null && v !== undefined && v !== '') out.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
  }
  return out.length ? '?' + out.join('&') : '';
}
