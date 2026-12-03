// Logging (always): an in-memory ring buffer (last 50 lines, shown in Settings -> log) plus
// optional sinks. The remote debug console (bridge /tv/* protocol) is a separate module that only
// the DEBUG build contains (src/debug-remote.ts; release builds alias it to debug-remote-off.ts).

const recent: string[] = [];
const sinks: ((type: string, msg: string) => void)[] = [];
const lineSinks: ((line: string) => void)[] = [];

const H = {
  state: (() => ({ state: 'ui' })) as () => { [k: string]: string | number },
  command: ((c: DebugCommand) => 'unhandled ' + c.cmd) as (c: DebugCommand) => string,
};

export interface DebugCommand {
  id?: number;
  cmd: string;
  code?: string;
  url?: string;
  text?: string;
}

/** every formatted line ("HH:MM:SS type: msg", not shortened): the server log upload */
export function setLineSink(fn: (line: string) => void): void {
  lineSinks.push(fn);
}

/** extra log output (emulator panel, debug build: the bridge) */
export function setLogSink(fn: (type: string, msg: string) => void): void {
  sinks.push(fn);
}

function two(n: number): string {
  return (n < 10 ? '0' : '') + n;
}

export function log(type: string, msg: unknown): void {
  const d = new Date();
  const line = two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + ' ' + type + ': ' + String(msg);
  recent.push(line.length > 300 ? line.substring(0, 300) + '\u2026' : line);
  if (recent.length > 50) recent.shift();
  for (let i = 0; i < lineSinks.length; i++) {
    try {
      lineSinks[i](line);
    } catch (e) {
      /* ignore */
    }
  }
  for (let i = 0; i < sinks.length; i++) {
    try {
      sinks[i](type, String(msg));
    } catch (e) {
      /* ignore */
    }
  }
}

export function recentLog(): string {
  return recent.join('\n');
}

export function recentLines(): string[] {
  return recent.slice(0);
}

export function setStateProvider(fn: () => { [k: string]: string | number }): void {
  H.state = fn;
}

export function debugState(): { [k: string]: string | number } {
  return H.state();
}

export function setCommandHandler(fn: (c: DebugCommand) => string): void {
  H.command = fn;
}

export function runCommand(c: DebugCommand): string {
  return H.command(c);
}

/**
 * crash breadcrumb that survives a TV reset: the TV page is the dev loader, whose Loader.crumb(text)
 * writes to flash. No-op elsewhere. Call right BEFORE risky native calls.
 */
export function crumb(text: string): void {
  try {
    const L = (window as unknown as { Loader?: { crumb?: (t: string) => void } }).Loader;
    if (L && L.crumb) L.crumb(text);
  } catch (e) {
    /* ignore */
  }
}
