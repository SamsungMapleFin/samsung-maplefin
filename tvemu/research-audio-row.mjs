// Look: Settings -> Media playback in the UI language (--lang), the audio row and its drop-down.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TESTS = [{
  name: 'audio-row',
  async run(t) {
    await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "home" }); return true;');
    await sleep(3000);
    await t.key('UP', 'RIGHT', 'RIGHT', 'ENTER');
    await sleep(1500);
    await t.key('DOWN', 'ENTER');
    await sleep(1500);
    await t.key('DOWN', 'DOWN');
    await t.shot('playback', 1000);
    await t.key('ENTER');
    await t.shot('audio-dropdown', 1000);
    t.expect(true, 'done');
  },
}];
