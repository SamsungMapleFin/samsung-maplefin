// Research: how do server images look in the firmware's Maple at the card size: exact size at
// different JPEG qualities vs a bigger image scaled down by Maple (<img width/height>).
//   IMGQ=<json {server,id,bt,pt}> IMGQ_KEY=<api key> node tvemu/run.mjs --tests research-imgq
// Shot: <outdir>/shots/research-imgq-01-variants.png (crop it and zoom to compare).
import { readFileSync } from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TESTS = [{
  name: 'research-imgq',
  async run(t) {
    const c = JSON.parse(readFileSync(process.env.IMGQ, 'utf8'));
    const key = process.env.IMGQ_KEY;
    const u = (type, tag, w, h, q) => c.server + '/Items/' + c.id + '/Images/' + type + '?fillWidth=' + w + '&fillHeight=' + h + '&quality=' + q + '&format=Jpg&tag=' + tag + '&ApiKey=' + key;
    // [label, type, tag, request w, h, quality, shown w, h]
    const V = [
      ['exact q60', 'Backdrop', c.bt, 208, 117, 60, 208, 117],
      ['exact q90', 'Backdrop', c.bt, 208, 117, 90, 208, 117],
      ['1.5x q85 scaled', 'Backdrop', c.bt, 312, 176, 85, 208, 117],
      ['2x q75 scaled', 'Backdrop', c.bt, 416, 234, 75, 208, 117],
      ['exact q75', 'Primary', c.pt, 130, 195, 75, 130, 195],
      ['exact q90', 'Primary', c.pt, 130, 195, 90, 130, 195],
      ['1.5x q85 scaled', 'Primary', c.pt, 195, 293, 85, 130, 195],
      ['2x q75 scaled', 'Primary', c.pt, 260, 390, 75, 130, 195],
    ];
    let js = 'var r = document.createElement("div"); r.id = "imgq"; r.style.position = "absolute"; r.style.left = "0px"; r.style.top = "0px"; r.style.width = "960px"; r.style.height = "540px"; r.style.backgroundColor = "#101018"; r.style.zIndex = 9999; document.body.appendChild(r); var h = "";';
    for (let i = 0; i < V.length; i++) {
      const v = V[i];
      const x = 16 + (i % 4) * 236, y = i < 4 ? 40 : 250;
      js += 'h += \'<div style="position:absolute;left:' + x + 'px;top:' + (y - 24) + 'px;width:230px;height:20px;color:#fff;font-size:14px">' + v[0] + '</div><img style="position:absolute;left:' + x + 'px;top:' + y + 'px" width="' + v[6] + '" height="' + v[7] + '" src="' + u(v[1], v[2], v[3], v[4], v[5]) + '">\';';
    }
    js += 'r.innerHTML = h; return 1;';
    await t.eval(js);
    await sleep(6000);
    await t.shot('variants', 1500);
    t.expect(true, 'done');
  },
}];
