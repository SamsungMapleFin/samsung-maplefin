// DEBUG BUILD ONLY (release builds alias this module to debug-remote-off.ts): remote console through
// the developer's bridge: log lines (/tv/event), state + a JS console (/tv/poll: the bridge queues
// snippets, we eval them and post the result back). Same /tv/* protocol as the debug bridge.
import { config } from './config';
import { type DebugCommand, debugState, log, runCommand, setLogSink } from './debug';
import { beacon, request } from './net';

const R = { seq: 0, hb: 0, polling: false };

function q(v: unknown): string {
  return encodeURIComponent(String(v));
}

function send(type: string, msg: string): void {
  R.seq++;
  beacon(config.bridge + '/tv/event?seq=' + R.seq + '&type=' + q(type) + '&msg=' + q(String(msg).substring(0, 1500)));
}

function poll(): void {
  R.hb++;
  if (R.polling || !config.bridge) return;
  R.polling = true;
  const st = debugState();
  let query = 'hb=' + R.hb;
  for (const k in st) query += '&' + k + '=' + q(st[k]);
  request('GET', config.bridge + '/tv/poll?' + query, {}, null, 8000).then(
    (r) => {
      R.polling = false;
      if (r.status !== 200 || !r.text) return;
      const cmds: DebugCommand[] = JSON.parse(r.text);
      for (let i = 0; i < cmds.length; i++) {
        const c = cmds[i];
        let res: string;
        try {
           
          res = c.cmd === 'eval' ? String((0, eval)(c.code || '')) : runCommand(c);
        } catch (e) {
          res = 'EXC ' + e;
        }
        log('result', (c.id || '') + ' ' + c.cmd + ': ' + res);
      }
    },
    () => {
      R.polling = false;
    },
  );
}

export function startRemote(): void {
  if (!config.bridge) return;
  setLogSink(send);
  setInterval(poll, 1000);
}
