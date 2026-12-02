// Research: first open of an overlay panel (player "Info", track menu, scenes): is the text painted
// before the panel's PNG background? Paint timeline per key (shim UPD lines) + a shot right after.
//   node tvemu/run.mjs --tests research-panel     (results: <outdir>/research-panel.txt)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => { lines.push(s); console.log('[panel] ' + s); writeFileSync(OUTD + 'research-panel.txt', lines.join('\n') + '\n'); };
function updates(a, b) {
  const log = existsSync(OUTD + 'hw.log') ? readFileSync(OUTD + 'hw.log', 'latin1') : '';
  const base = a - (a % 1e9); const r = []; const re = /UPD (\d+) (\d+) (-?\d+),(-?\d+) (\d+)x(\d+)/g; let m;
  while ((m = re.exec(log))) { let t = base + Number(m[1]); if (t < a - 5e8) t += 1e9; if (t >= a && t <= b && !(Number(m[5]) === 16 && Number(m[6]) === 16)) r.push('+' + (t - a) + ' ' + m[3] + ',' + m[4] + ' ' + m[5] + 'x' + m[6]); }
  return r.join(' | ');
}
async function press(t, label, key, wait) {
  const a = await t.eval('var a = new Date().getTime(); EmuCtl.key(' + JSON.stringify(key) + '); return a;');
  await sleep(wait || 1500);
  out(label.padEnd(28) + updates(a, a + (wait || 1500)));
}
export const TESTS = [{
  name: 'research-panel',
  async run(t) {
    await t.eval('SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 300 }); return true;');
    await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
    await sleep(4500);
    await press(t, 'INFO (1st open)', 'INFO');
    await press(t, 'RETURN (close)', 'RETURN');
    await press(t, 'INFO (2nd open)', 'INFO');
    await press(t, 'RETURN (close)', 'RETURN');
    await press(t, 'TOOLS (track menu, 1st)', 'TOOLS');
    await press(t, 'RETURN', 'RETURN');
    await press(t, 'TOOLS (track menu, 2nd)', 'TOOLS');
    await press(t, 'RETURN', 'RETURN');
    t.expect(true, 'done');
  },
}];
