import { IMG } from './config';
// In-app DOM rendering micro-benchmarks (remote: SamsungMapleFin.cmd({cmd: 'bench'}); results as 'bench'
// log lines and via SamsungMapleFin.cmd({cmd: 'benchres'})). Port of bench/micro.js: each op is applied,
// then we wait for the next timer tick - on Maple layout + paint run before timers, so the tick
// latency approximates the op's render cost. See docs/PERFORMANCE.md for reference numbers.
import { log } from './debug';

type Op = (n: number) => void;

const BN = {
  running: false,
  ring: null as HTMLElement | null,
  hero: null as HTMLElement | null,
  root: null as HTMLElement | null,
  row: null as HTMLElement | null,
  box: null as HTMLElement | null,
  big: null as HTMLImageElement | null,
  tests: [] as [string, Op][],
  ti: 0,
  rep: 0,
  times: [] as number[],
  js: [] as number[],
  t0: 0,
  t1: 0,
  res: [] as string[],
  sink: 0 as unknown,
};

const REP = 6;
const BIMG = IMG.b + 'm-t.png'; // 208x117, drawn natively below

function card(i: number): string {
  return '<div style="position:absolute;left:' + i * 116 + 'px;top:0px;width:108px;height:160px">' +
    '<img src="' + IMG.b + 'm-p.png" width="120" height="180" style="position:absolute;left:0px;top:0px">' +
    '<div style="position:absolute;left:0px;top:184px;width:108px;color:#fff;font-size:13px">Tytul ' + i + '</div></div>';
}

function opNoop(): void {}
function opClass(n: number): void {
  (BN.box!).className = n % 2 ? 'x' : 'y';
}
function opLeft(n: number): void {
  (BN.box!).style.left = 20 + (n % 2) * 40 + 'px';
}
function opColor(n: number): void {
  (BN.box!).style.backgroundColor = n % 2 ? '#553' : '#335';
}
function opText(n: number): void {
  (BN.box!).innerHTML = 'T ' + n;
}
function opFrame(n: number): void {
  // class swap on one 210x44 pill button (buttons / tabs / keys focus)
  const im = (BN.row!).getElementsByTagName('img')[2] as HTMLImageElement | undefined;
  if (!im) return;
  im.src = n % 2 ? IMG.b + 'btn-f.png' : IMG.b + 'btn.png';
}
function opMoveRow(n: number): void {
  (BN.row!).style.left = 20 - (n % 2) * 116 + 'px';
}
function opRebuild(): void {
  let s = '';
  for (let j = 0; j < 8; j++) s += card(j);
  (BN.row!).innerHTML = s;
}
function opVisBig(n: number): void {
  (BN.big!).style.visibility = n % 2 ? 'visible' : 'hidden';
}
function opDisplayRow(n: number): void {
  (BN.row!).style.display = n % 2 ? 'none' : 'block';
}
function opRing(n: number): void {
  // what a focus move does in 0.5.0: 4 thin bars move by one card step
  const r = BN.ring!;
  r.style.position = 'absolute';
  r.style.left = (n % 2) * 144 + 'px';
  r.style.top = '0px';
}
function opHero(n: number): void {
  (BN.hero!).innerHTML =
    '<div style="font-size:30px;font-weight:bold;color:#f2f2f5">Title ' + n + '</div><div style="font-size:14px;color:#c0c0cc">Opis odcinka numer ' + n + ', dwie linie tekstu.</div>';
}
function opLoop(): void {
  let a = 0;
  for (let j = 0; j < 100000; j++) a += j;
  BN.sink = a;
}
function opConcat(): void {
  let s = '';
  for (let j = 0; j < 2000; j++) s += 'ab';
  BN.sink = s.length;
}

function setup(): void {
  const root = document.createElement('div');
  const st = root.style;
  st.position = 'absolute';
  st.left = '0px';
  st.top = '0px';
  st.width = '960px';
  st.height = '540px';
  st.zIndex = '9999';
  st.backgroundColor = '#101018';
  (document.getElementById('app')!).appendChild(root);
  const row = document.createElement('div');
  row.style.position = 'absolute';
  row.style.left = '20px';
  row.style.top = '200px';
  row.style.width = '960px';
  row.style.height = '220px';
  root.appendChild(row);
  const box = document.createElement('div');
  box.style.position = 'absolute';
  box.style.left = '20px';
  box.style.top = '20px';
  box.style.width = '120px';
  box.style.height = '60px';
  box.style.backgroundColor = '#335';
  root.appendChild(box);
  const big = document.createElement('img');
  big.src = BIMG;
  big.width = 208;
  big.height = 117;
  big.style.position = 'absolute';
  big.style.left = '600px';
  big.style.top = '20px';
  big.style.visibility = 'hidden';
  root.appendChild(big);
  const ring = document.createElement('div');
  root.appendChild(ring);
  ring.innerHTML =
    '<div style="position:absolute;left:16px;top:196px;width:128px;height:3px;background-color:#00a4dc"></div>' +
    '<div style="position:absolute;left:16px;top:381px;width:128px;height:3px;background-color:#00a4dc"></div>' +
    '<div style="position:absolute;left:16px;top:196px;width:3px;height:188px;background-color:#00a4dc"></div>' +
    '<div style="position:absolute;left:141px;top:196px;width:3px;height:188px;background-color:#aa5cc3"></div>';
  BN.ring = ring;
  const hero = document.createElement('div');
  hero.style.position = 'absolute';
  hero.style.left = '32px';
  hero.style.top = '420px';
  hero.style.width = '600px';
  hero.style.height = '100px';
  hero.style.overflow = 'hidden';
  root.appendChild(hero);
  BN.hero = hero;
  BN.root = root;
  BN.row = row;
  BN.box = box;
  BN.big = big;
  opRebuild();
  BN.tests = [
    ['noop (timer latency)', opNoop],
    ['className on 1 el', opClass],
    ['style.left on 1 box', opLeft],
    ['bg color on 1 box', opColor],
    ['text on 1 box', opText],
    ['pill image swap 210x44', opFrame],
    ['move row (8 cards)', opMoveRow],
    ['row innerHTML rebuild 8', opRebuild],
    ['visibility 208x117 img', opVisBig],
    ['display toggle row', opDisplayRow],
    ['js loop 100k', opLoop],
    ['string concat 2k', opConcat],
  ];
  BN.tests.push(['focus ring move (4 bars, 1 card step)', opRing], ['hero text swap 600x100', opHero]);
}

function median(a: number[]): number {
  a.sort(function (x, y) {
    return x - y;
  });
  return a[Math.floor(a.length / 2)];
}

function measured(): void {
  const t2 = new Date().getTime();
  BN.js.push(BN.t1 - BN.t0);
  BN.times.push(t2 - BN.t0);
  BN.rep++;
  if (BN.rep >= REP) {
    const line = BN.tests[BN.ti][0] + ': ' + median(BN.times) + ' ms (js ' + median(BN.js) + ' ms)';
    BN.res.push(line);
    log('bench', line);
    BN.ti++;
    BN.rep = 0;
    BN.times = [];
    BN.js = [];
  }
  setTimeout(step, 30);
}

function step(): void {
  if (BN.ti >= BN.tests.length) {
    if (BN.root && BN.root.parentNode) BN.root.parentNode.removeChild(BN.root);
    BN.running = false;
    log('bench', 'done');
    return;
  }
  BN.t0 = new Date().getTime();
  BN.tests[BN.ti][1](BN.rep);
  BN.t1 = new Date().getTime();
  setTimeout(measured, 0);
}

export function runBench(): string {
  if (BN.running) return 'already running';
  BN.running = true;
  BN.ti = 0;
  BN.rep = 0;
  BN.res = [];
  setup();
  setTimeout(step, 500);
  return 'bench started (' + BN.tests.length + ' tests x ' + REP + ')';
}

export function benchResults(): string {
  return (BN.running ? '(running) ' : '') + BN.res.join(' | ');
}
