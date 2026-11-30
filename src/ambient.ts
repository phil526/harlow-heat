// Living backgrounds: neon flicker, lamp glow, fire, steam, rain, cinema projector, TV static and rooftop pigeons.
// Coordinates are world pixels for each room (see stage.ts).
import { Alive } from './alive';
import type { Game, Enemy } from './game';
import * as sfx from './audio';
import { ART } from './assets';
import { drawFrameX } from './sprites';
import { STREET_DX } from './stage';
import { StreetFx } from './streetfx';

type Glow = { x: number; y: number; r: number; c: string; f?: 'neon' | 'fire' | 'lamp' | 'tv' | 'juke'; w?: number; h?: number };
interface Cfg { rain?: boolean; glows: Glow[]; steam?: [number, number, number][]; birds?: [number, number][]; projector?: boolean; motes?: boolean; windows?: number[][]; trash?: number; cat?: boolean; cars?: boolean; train?: boolean; phone?: boolean; dot?: boolean; film?: boolean; crowd?: boolean }

const NO_PEEPS = true;
const CFG: Record<string, Cfg> = {
  street: {
    rain: true,
    glows: [
      { x: 514, y: 386, r: 260, c: '255,200,60', f: 'neon', w: 440, h: 84 },
      { x: 1144, y: 382, r: 280, c: '255,60,150', f: 'neon', w: 450, h: 74 },
      { x: 1984, y: 398, r: 260, c: '90,200,255', f: 'neon', w: 380, h: 94 },
      { x: 2580, y: 560, r: 240, c: '255,120,30', f: 'fire' },
      { x: 175, y: 118, r: 130, c: '255,210,120', f: 'lamp' },
    ],
    steam: [[345, 735, 1], [1700, 735, 0.7]],
    windows: [[338, 478, 462, 604], [596, 478, 698, 604], [942, 488, 1072, 638], [1218, 488, 1348, 638], [1814, 462, 1990, 560]],   // shop windows: staff and customers peek out
    birds: [[640, 690], [700, 694], [1480, 688], [1540, 692], [2060, 694]],
    trash: 3, cat: true, train: true, phone: true,   // no passing-car headlight sweep (Philip v55: read as a floating light)
  },
  diner: {
    dot: true,
    glows: [
      { x: 591, y: 146, r: 120, c: '255,60,170', f: 'neon' },
      { x: 360, y: 113, r: 220, c: '255,60,170', f: 'neon', w: 310, h: 8 },
      { x: 900, y: 113, r: 260, c: '255,60,170', f: 'neon', w: 490, h: 8 },
      { x: 220, y: 85, r: 120, c: '255,200,120', f: 'lamp' }, { x: 414, y: 104, r: 110, c: '255,200,120', f: 'lamp' },
      { x: 738, y: 115, r: 110, c: '255,200,120', f: 'lamp' }, { x: 857, y: 78, r: 120, c: '255,200,120', f: 'lamp' },
      { x: 1010, y: 115, r: 110, c: '255,200,120', f: 'lamp' }, { x: 1112, y: 78, r: 120, c: '255,200,120', f: 'lamp' },
      { x: 579, y: 320, r: 110, c: '255,180,60', f: 'juke' },
    ],
  },
  basement: {
    glows: [
      { x: 704, y: 111, r: 220, c: '255,190,90', f: 'lamp' }, { x: 1175, y: 135, r: 170, c: '80,255,160', f: 'lamp' },
      { x: 314, y: 420, r: 120, c: '255,110,30', f: 'fire' },
      { x: 425, y: 207, r: 40, c: '160,200,255', f: 'tv', w: 40, h: 30 }, { x: 487, y: 178, r: 45, c: '160,200,255', f: 'tv', w: 46, h: 36 },
      { x: 449, y: 280, r: 45, c: '160,200,255', f: 'tv', w: 56, h: 36 }, { x: 434, y: 352, r: 40, c: '160,200,255', f: 'tv', w: 44, h: 30 },
    ],
    steam: [[405, 140, 0.8]],
  },
  alley: {
    rain: true,
    glows: [{ x: 1177, y: 1030, r: 150, c: '255,190,90', f: 'lamp' }, { x: 322, y: 798, r: 140, c: '255,190,90', f: 'lamp' }, { x: 160, y: 590, r: 150, c: '255,190,90', f: 'lamp' }],
    steam: [[1191, 760, 1], [419, 1300, 0.5]], trash: 2,
  },
  roof: {
    rain: true,
    glows: [
      { x: 2390, y: 220, r: 380, c: '255,60,170', f: 'neon', w: 540, h: 300 },
      { x: 2380, y: 560, r: 300, c: '255,200,90', f: 'fire' },
    ],
    steam: [[146, 120, 1.3]],
    birds: [[450, 372], [520, 376], [940, 368], [1260, 372], [1880, 376], [2080, 370]], trash: 2,
  },
  cinema: {
    glows: [
      { x: 682, y: 520, r: 170, c: '255,120,30', f: 'fire' }, { x: 1620, y: 515, r: 170, c: '255,120,30', f: 'fire' },
      { x: 1420, y: 330, r: 330, c: '170,190,255', f: 'tv', w: 440, h: 250 },
    ],
    projector: true, motes: true, film: true, crowd: true,
  },
  // Stage 2: the docks' lamps (a thug slammed into the wall near one makes it splutter out)
  quay: { trash: 2, glows: [{ x: 653, y: 246, r: 150, c: '255,200,120', f: 'lamp' }, { x: 1418, y: 99, r: 170, c: '255,200,120', f: 'lamp' }, { x: 1615, y: 456, r: 130, c: '255,200,120', f: 'lamp' }, { x: 2182, y: 444, r: 130, c: '255,200,120', f: 'lamp' }] },
  warehouse: { glows: [{ x: 375, y: 108, r: 220, c: '255,190,90', f: 'lamp' }, { x: 1410, y: 108, r: 220, c: '255,190,90', f: 'lamp' }, { x: 868, y: 138, r: 120, c: '255,200,120', f: 'lamp' }], steam: [[1010, 250, 0.6]] },
  stacks: { glows: [{ x: 145, y: 102, r: 180, c: '255,240,200', f: 'lamp' }, { x: 304, y: 239, r: 150, c: '255,240,200', f: 'lamp' }] },
  crane: { glows: [{ x: 205, y: 282, r: 150, c: '255,190,90', f: 'lamp' }, { x: 1700, y: 250, r: 160, c: '255,190,90', f: 'lamp' }] },
  ship: { glows: [{ x: 503, y: 217, r: 140, c: '255,200,120', f: 'lamp' }, { x: 1252, y: 355, r: 130, c: '255,200,120', f: 'lamp' }, { x: 1637, y: 355, r: 130, c: '255,200,120', f: 'lamp' }] },
  // v75 living backgrounds: the rink's HALO sign and stars breathe, papers blow about outdoors
  rink: { glows: [{ x: 1730, y: 421, r: 260, c: '255,80,220', f: 'neon', w: 266, h: 200 }, { x: 543, y: 399, r: 120, c: '120,220,255', f: 'neon' }, { x: 876, y: 389, r: 120, c: '255,80,220', f: 'neon' }] },
  overpass: { glows: [], trash: 2 }, plaza: { glows: [], trash: 2 }, helipad: { glows: [], trash: 1 },
  coldstore: { glows: [{ x: 75, y: 168, r: 130, c: '255,180,90', f: 'lamp' }, { x: 1020, y: 207, r: 130, c: '255,180,90', f: 'lamp' }, { x: 651, y: 30, r: 160, c: '140,220,255', f: 'lamp', w: 230 }, { x: 1312, y: 30, r: 160, c: '140,220,255', f: 'lamp', w: 230 }] },
};
// the street art grew on the left (stage.ts STREET_DX): its lights and windows were placed on the old art
{ const c = CFG.street, d = STREET_DX; c.glows.forEach((g) => { g.x += d; }); c.steam!.forEach((q) => { q[0] += d; }); c.windows!.forEach((w) => { w[0] += d; w[2] += d; }); c.birds!.forEach((b) => { b[0] += d; });
  // and what the new stretch adds: the liquor store's bottle sign, the billboard's spotlights, the barber's sign and the bus shelter
  c.glows.push({ x: 337, y: 525, r: 120, c: '255,50,60', f: 'neon', w: 50, h: 90 }, { x: 587, y: 236, r: 120, c: '255,200,120', f: 'lamp' }, { x: 694, y: 236, r: 120, c: '255,200,120', f: 'lamp' },
    { x: 794, y: 236, r: 120, c: '255,200,120', f: 'lamp' }, { x: 1487, y: 375, r: 200, c: '255,80,200', f: 'neon', w: 225, h: 60 }, { x: 1762, y: 462, r: 150, c: '255,210,120', f: 'lamp' });
  // v59 block past the el: pool hall 8-ball neon and its two lamps, the alley lamp, the pawnbroker's diamond
  c.glows.push({ x: 4862, y: 375, r: 220, c: '255,60,170', f: 'neon', w: 260, h: 80 }, { x: 4760, y: 327, r: 120, c: '255,200,120', f: 'lamp' }, { x: 4994, y: 327, r: 120, c: '255,200,120', f: 'lamp' },
    { x: 5337, y: 412, r: 130, c: '255,200,120', f: 'lamp' }, { x: 5544, y: 387, r: 150, c: '255,200,60', f: 'neon', w: 150, h: 60 });
  c.windows!.push([4694, 494, 5031, 612]);
  c.steam!.push([1000, 735, 0.8]); c.windows!.push([1392, 494, 1528, 580]); c.birds!.push([880, 690], [940, 694]);
}

interface Puff { x: number; y: number; vx: number; vy: number; t: number; life: number; s: number }
interface Bird { x: number; y: number; hx: number; hy: number; vx: number; vy: number; fly: number; flap: number; back: number }

interface Peep { r: number[]; up: number; want: number; next: number; cheer: number; kind: number }
interface Food { x0: number; y0: number; e: Enemy; t: number; dur: number; k: number }
// Dot, the diner's owner: a little pixel sprite built once (K outline, H hair, S skin, E eyes, L lips, P uniform, W collar)
const DOT = [
  '.....KKKKKK.....', '....KHHHHHHK....', '...KHHhHHHHHK...', '...KHHHHHHhHK...', '...KHhHHHHHHK...', '..KHHHHHHHHHHK..',
  '..KHHSSSSSSHHK..', '..KHSSSSSSSSHK..', '..KSSESSSSESSK..', '..KSSSSSSSSSSK..', '...KSSSLLSSSK...', '....KsSSSSsK....',
  '...KKWWKKWWKK...', '.KKPPWWWWWWPPKK.', 'KPPPPPWWWWPPPPPK', 'KPPpPPWWWWPPpPPK', 'KPPpPPPWWPPPpPPK', 'KPPpPPPPPPPPpPPK',
  'KSSpPPPPPPPPpSSK', 'KSSKPPPPPPPPKSSK', 'KKKKPPPPPPPPKKKK', '...KPPPPPPPPK...',
];
const DOTC: Record<string, string> = { K: '#2a1020', H: '#d8c8e8', h: '#a898c0', S: '#f0b890', s: '#c88a68', E: '#2a1a2a', L: '#c02a4a', P: '#ff6aa8', p: '#c84a80', W: '#f8f0f0' };
let dotImg: HTMLCanvasElement | null = null;
function dotSprite(throwing: boolean) {
  if (!dotImg) {
    dotImg = document.createElement('canvas'); dotImg.width = 40; dotImg.height = 24; const g = dotImg.getContext('2d')!;
    for (let k = 0; k < 2; k++) DOT.forEach((row, y) => [...row].forEach((ch, x) => { if (DOTC[ch]) { g.fillStyle = DOTC[ch]; g.fillRect(k * 20 + x + 2, y + 2, 1, 1); } }));
    // second pose: right arm thrown up over her head
    g.clearRect(20 + 14, 20, 4, 4); g.fillStyle = '#2a1020'; g.fillRect(20 + 15, 2, 3, 19); g.fillStyle = '#f0b890'; g.fillRect(20 + 16, 3, 1, 17); g.fillRect(20 + 15, 1, 3, 2);
    g.fillStyle = '#ff6aa8'; g.fillRect(20 + 16, 14, 1, 6);
  }
  return [dotImg, throwing ? 20 : 0] as const;
}

export class Ambient {
  room = ''; t = 0; puffs: Puff[] = []; birds: Bird[] = []; drops: number[][] = []; splash: number[][] = []; steamT = 0; flick: Record<number, number> = {};
  // living streets: people at the windows, passing cars, the el train, a dying neon sign, rubbish blowing about, a stray cat
  peeps: Peep[] = []; kos = 0; trash: number[][] = []; cat: { x: number; y: number; dir: number; run: boolean; t: number; next: number; mode: 'walk' | 'stop' | 'sit' | 'groom'; modeT: number; gait: number; ty: number } = { x: 0, y: 690, dir: 1, run: false, t: 0, next: 4, mode: 'walk', modeT: 2, gait: 0, ty: 690 };
  cars: number[][] = []; carT = 3; trainT = 14; trainX = -1; dead: Record<number, number> = {}; joltT = 0; sparks: number[][] = [];
  dot = { pose: 'stand', t: 0, next: 2, thrown: false }; food: Food[] = []; crowd: Peep[] = [];
  street = new StreetFx(); alive = new Alive(); outs: Record<number, number[]> = {};

  update(dt: number, game: Game) {
    const id = game.room.id; const cfg = CFG[id];
    this.alive.update(dt, game);
    if (id !== this.room) {
      this.room = id; this.puffs = []; this.splash = []; this.outs = {};
      this.birds = (cfg?.birds || []).map(([x, y]) => ({ x, y, hx: x, hy: y, vx: 0, vy: 0, fly: 0, flap: Math.random() * 6, back: 0 }));
      this.drops = Array.from({ length: 90 }, () => [Math.random() * 960, Math.random() * 540, 700 + Math.random() * 300]);
      this.peeps = (cfg?.windows || []).map((r, i) => ({ r, up: 0, want: 0, next: 1 + Math.random() * 6, cheer: 0, kind: i % 3 }));
      this.crowd = cfg?.crowd ? [...[150, 205, 262, 330, 395, 470, 540, 600].map((x) => [x, 95 + (x - 120) * 0.3]), [60, 512], [122, 512], [745, 564], [1060, 549], [1185, 549], [1535, 549]].map((r, i) => ({ r, up: 0, want: 0, next: Math.random() * 3, cheer: 0, kind: i % 3 })) : [];   // balcony seats, then behind the flight cases and the stage lip
      this.trash = Array.from({ length: cfg?.trash || 0 }, () => [game.cam.x + Math.random() * 960, 0, 0, 0]);
      this.trash.forEach((r) => this.resetTrash(r, game, true));
      this.cars = []; this.food = []; this.sparks = []; this.dead = {}; this.kos = game.stats.kos; this.trainX = -1; this.cat.x = -999; this.cat.next = 3 + Math.random() * 5;
      this.dot = { pose: 'stand', t: 0, next: 2, thrown: false };
    }
    this.t += dt;
    if (id === 'street') this.street.update(dt, game);
    if (!cfg) return;
    // steam / smoke puffs
    this.steamT -= dt;
    if (cfg.steam && this.steamT <= 0) {
      this.steamT = 0.12;
      for (const [x, y, s] of cfg.steam) this.puffs.push({ x: x + (Math.random() - 0.5) * 10, y, vx: 8 + Math.random() * 14, vy: -(28 + Math.random() * 24) * s, t: 0, life: 2.4 + Math.random(), s });
    }
    for (const p of this.puffs) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx += 6 * dt; }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
    // rain
    if (cfg.rain) {
      for (const d of this.drops) {
        d[1] += d[2] * dt; d[0] -= d[2] * 0.12 * dt;
        if (d[1] > 540) { if (Math.random() < 0.5) this.splash.push([d[0], 300 + Math.random() * 240, 0]); d[1] = -20; d[0] = Math.random() * 1060; }
      }
      for (const s of this.splash) s[2] += dt;
      this.splash = this.splash.filter((s) => s[2] < 0.25);
    }
    this.updateLife(dt, game, cfg);
    // pigeons: flutter off when a hero comes close, drift back later
    for (const b of this.birds) {
      b.flap += dt * (b.fly ? 22 : 0.6);
      const near = game.heroes.some((h) => !h.out && Math.abs(h.x - b.hx) < 190);
      if (!b.fly && near) { b.fly = 1; b.vx = (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 80); b.vy = -(160 + Math.random() * 60); }
      if (b.fly === 1) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 30 * dt; if (b.y < -60) { b.fly = 2; b.back = 6 + Math.random() * 6; } }
      else if (b.fly === 2) { b.back -= dt; if (b.back <= 0 && !near) { b.fly = 3; b.x = b.hx + (b.vx > 0 ? -400 : 400); b.y = b.hy - 260; } }
      else if (b.fly === 3) { const dx = b.hx - b.x, dy = b.hy - b.y; const d = Math.hypot(dx, dy); if (d < 6) { b.fly = 0; b.x = b.hx; b.y = b.hy; } else { b.x += dx / d * 160 * dt; b.y += dy / d * 160 * dt; b.vx = dx; } }
    }
  }

  drawBack(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    this.alive.draw(g, game, cx, cy);
    const cfg = CFG[game.room.id]; if (!cfg) return;
    if (game.room.id === 'street') this.street.draw(g, game, cx, cy);
    g.save(); g.globalCompositeOperation = 'lighter';
    cfg.glows.forEach((gl, i) => {
      const x = gl.x - cx, y = gl.y - cy; if (x < -gl.r - 300 || x > 960 + gl.r + 300 || y < -gl.r || y > 540 + gl.r) return;
      let a = 0.18;
      const dd = this.dead[i]; if (dd && dd > this.t) { const left = dd - this.t; if (left > 6.3 || left < 0.5 ? Math.floor(this.t * 24) % 2 : true) return; }
      if (gl.f === 'neon') { // mostly steady, with the odd stutter
        if (!this.flick[i] || this.flick[i] < this.t) this.flick[i] = this.t + 2 + Math.random() * 5;
        const left = this.flick[i] - this.t; a = left < 0.35 ? (Math.floor(left * 30) % 2 ? 0.02 : 0.2) : 0.15 + 0.045 * Math.sin(this.t * 1.7 + i * 1.3) + 0.01 * Math.sin(this.t * 9 + i);   // breathing slowly, with the odd stutter
      } else if (gl.f === 'fire') a = 0.16 + 0.07 * Math.sin(this.t * 13 + i) * Math.sin(this.t * 7.3 + i * 2);
      else if (gl.f === 'lamp') a = 0.12 + 0.025 * Math.sin(this.t * 2 + i);
      else if (gl.f === 'juke') { const h = (this.t * 60) % 360; g.fillStyle = `hsla(${h},100%,60%,0.22)`; g.beginPath(); g.arc(x, y, gl.r, 0, 7); g.fill(); return; }
      else if (gl.f === 'tv') a = 0.08 + Math.random() * 0.1;
      const rg = g.createRadialGradient(x, y, 0, x, y, gl.r);
      rg.addColorStop(0, `rgba(${gl.c},${a})`); rg.addColorStop(1, `rgba(${gl.c},0)`);
      g.fillStyle = rg;
      if (gl.w) g.fillRect(x - gl.w / 2 - gl.r * 0.5, y - gl.r, gl.w + gl.r, gl.r * 2);
      else g.fillRect(x - gl.r, y - gl.r, gl.r * 2, gl.r * 2);
      if (gl.f === 'tv' && gl.w && gl.w < 100) { // snow on the little screens
        for (let k = 0; k < 14; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.35})`; g.fillRect(x - gl.w / 2 + Math.random() * gl.w, y - gl.h! / 2 + Math.random() * gl.h!, 3, 2); }
      }
    });
    if (cfg.projector) { // flickering beam from the old projector to the torn screen
      const a = 0.07 + Math.random() * 0.04;
      const px = 250 - cx, py = 448 - cy;
      const gr = g.createLinearGradient(px, py, 1420 - cx, 330 - cy); gr.addColorStop(0, `rgba(255,250,220,${a * 2})`); gr.addColorStop(1, `rgba(200,210,255,${a * 0.6})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(px, py - 6); g.lineTo(1200 - cx, 210 - cy); g.lineTo(1200 - cx, 460 - cy); g.lineTo(px, py + 6); g.closePath(); g.fill();
    }
    g.restore();
    // a letter or two of a big neon sign drops out now and then, buzzing back after a while
    cfg.glows.forEach((gl, i) => {
      if (gl.f !== 'neon' || !gl.w || gl.w < 100 || !gl.h) return;
      const x = gl.x - cx, y = gl.y - cy; if (x < -gl.w || x > 960 + gl.w || y < -200 || y > 740) return;
      let o = this.outs[i];
      if (!o) { o = this.outs[i] = [0, 0, this.t + 3 + Math.random() * 9]; }
      if (this.t > o[2]) { o[0] = Math.random() * 0.8; o[1] = 0.12 + Math.random() * 0.12; o[2] = this.t + 6 + Math.random() * 14; o[3] = this.t + 1.5 + Math.random() * 3; o[4] = this.t; }
      if (!(o[3] > this.t)) return;
      const flick = o[3] - this.t < 0.4 || this.t - o[4] < 0.3 ? Math.floor(this.t * 26) % 2 : 1;
      if (!flick) return;
      g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(70,52,92,0.55)';
      g.fillRect(x - gl.w / 2 + o[0] * gl.w, y - gl.h / 2, gl.w * o[1], gl.h); g.restore();
    });
    this.drawLife(g, game, cx, cy, cfg);
    // steam / smoke
    for (const p of this.puffs) {
      const k = p.t / p.life; const r = (10 + 40 * k) * p.s;
      g.fillStyle = `rgba(215,205,230,${0.22 * (1 - k) * Math.min(1, p.t * 4)})`;
      g.beginPath(); g.arc(p.x - cx, p.y - cy, r, 0, 7); g.fill();
    }
    // pigeons
    for (const b of this.birds) this.drawBird(g, b, b.x - cx, b.y - cy);
  }

  resetTrash(r: number[], game: Game, first = false) {
    const fl = game.room.floors[0];
    r[0] = first ? game.cam.x + Math.random() * 960 : game.cam.x + 1000 + Math.random() * 300; r[1] = fl.y0 + 10 + Math.random() * (fl.y1 - fl.y0 - 20);
    r[2] = 0; r[3] = 60 + Math.random() * 90;
  }
  // a thug slammed into a wall: the nearest neon sign sparks, splutters and dies for a few seconds
  jolt(x: number, game: Game) {
    if (game.room.id === 'street') this.street.jolt(x, game);
    const cfg = CFG[game.room.id]; if (!cfg || this.joltT > this.t) return;
    let best = -1, bd = 520;
    cfg.glows.forEach((gl, i) => { if ((gl.f === 'neon' && gl.w || gl.f === 'lamp') && Math.abs(gl.x - x) < bd && !(this.dead[i] > this.t)) { bd = Math.abs(gl.x - x); best = i; } });
    if (best < 0) return;
    const gl = cfg.glows[best]; this.dead[best] = this.t + 7; this.joltT = this.t + 1.5;
    for (let k = 0; k < 22; k++) this.sparks.push([gl.x + (Math.random() - 0.5) * (gl.w || 50), gl.y + (Math.random() - 0.3) * (gl.h || 20), (Math.random() - 0.5) * 260, -Math.random() * 160, 0]);
    sfx.play('block'); sfx.play('glass');
  }
  updateLife(dt: number, game: Game, cfg: Cfg) {
    // big hits make the watchers duck; a knockout makes them cheer
    const scare = game.quake > 9 || game.hitstop > 0.12, ko = game.stats.kos > this.kos; this.kos = game.stats.kos;
    const fight = game.enemies.some((e) => e.hp > 0 && !e.entering);
    for (const pp of [...this.peeps, ...this.crowd]) {
      pp.next -= dt; if (pp.cheer > 0) pp.cheer -= dt;
      if (scare && pp.up > 0.3) { pp.want = 0; pp.next = 1.2 + Math.random() * 2; }
      else if (ko && Math.random() < 0.7) { pp.want = 1; pp.cheer = 1.6 + Math.random(); pp.next = 3; }
      else if (pp.next <= 0) { pp.want = pp.want ? 0 : 1; pp.next = pp.want ? 3 + Math.random() * 6 : 1 + Math.random() * (fight ? 5 : 2); }
      if (game.bossDead && this.crowd.includes(pp)) { pp.want = 1; if (pp.cheer <= 0) pp.cheer = 2; }
      pp.up += Math.sign(pp.want - pp.up) * dt * (pp.want ? 2.5 : 7); pp.up = Math.max(0, Math.min(1, pp.up));
    }
    // rubbish blowing along the ground
    for (const r of this.trash) { r[2] += dt; r[0] -= r[3] * dt * (0.7 + 0.5 * Math.sin(r[2] * 1.3)); if (r[0] < game.cam.x - 80) this.resetTrash(r, game); }
    // a stray cat wanders along the pavement and bolts when a fighter comes near
    if (cfg.cat) {
      const c = this.cat; c.t += dt;
      if (c.x < -900) { c.next -= dt; if (c.next <= 0) { c.dir = Math.random() < 0.5 ? 1 : -1; c.x = c.dir > 0 ? game.cam.x - 40 : game.cam.x + 1000; c.run = false; c.mode = 'walk'; c.modeT = 1 + Math.random() * 2; c.y = c.ty = 682 + Math.random() * 16; } }
      else {
        if (!c.run && [...game.heroes, ...game.enemies].some((a) => Math.abs(a.x - c.x) < 200 && a.y < 760)) { c.run = true; c.mode = 'walk'; c.dir = Math.sign(c.x - game.heroes[0].x) || 1; sfx.play('swing'); }
        if (c.run) c.x += c.dir * 420 * dt;
        else {
          // a wandering cat: little steps in fits and starts, stops to look about, sits, licks a paw, wanders back the other way
          c.modeT -= dt;
          if (c.modeT <= 0) {
            const r = Math.random();
            if (c.mode !== 'walk') { c.mode = 'walk'; c.modeT = 0.6 + Math.random() * 2.2; if (Math.random() < 0.3) c.dir = -c.dir; c.ty = 682 + Math.random() * 16; }
            else if (r < 0.45) { c.mode = 'stop'; c.modeT = 0.4 + Math.random() * 1.4; }
            else if (r < 0.7) { c.mode = 'sit'; c.modeT = 1.5 + Math.random() * 3; }
            else if (r < 0.85) { c.mode = 'groom'; c.modeT = 1.2 + Math.random() * 2; }
            else { c.modeT = 0.5 + Math.random() * 1.5; c.dir = -c.dir; }
          }
          if (c.mode === 'walk') { c.gait += dt * 5.5; const step = Math.max(0, Math.sin(c.gait * Math.PI)); c.x += c.dir * 110 * step * dt; c.y += (c.ty - c.y) * Math.min(1, dt * 2); }
        }
        if (c.x < game.cam.x - 120 || c.x > game.cam.x + 1080) { c.x = -999; c.next = 12 + Math.random() * 14; }
      }
    }
    // headlights of passing traffic sweep across the shop fronts
    if (cfg.cars) { this.carT -= dt; if (this.carT <= 0) { this.carT = 3 + Math.random() * 6; const d = Math.random() < 0.5 ? 1 : -1; this.cars.push([d > 0 ? game.cam.x - 400 : game.cam.x + 1360, d, 700 + Math.random() * 400]); } for (const c of this.cars) c[0] += c[1] * c[2] * dt; this.cars = this.cars.filter((c) => c[0] > game.cam.x - 600 && c[0] < game.cam.x + 1600); }
    // the el train rumbles past every so often
    if (cfg.train) {
      if (this.trainX < 0) { this.trainT -= dt; if (this.trainT <= 0) { this.trainX = 0; if (game.cam.x > 1300 + STREET_DX) { sfx.play('thunder'); } } }
      else { this.trainX += dt / 3.2; if (game.cam.x > 1300 + STREET_DX) game.quake = Math.max(game.quake, 1.6); if (Math.random() < dt * 14) { const q = 1 - this.trainX * 1.6; if (q > 0) this.sparks.push([2200 + STREET_DX + 515 * q, 345, (Math.random() - 0.5) * 140, Math.random() * 60, 0]); } if (this.trainX >= 0.7) { this.trainX = -1; this.trainT = 18 + Math.random() * 14; } }
    }
    for (const sp of this.sparks) { sp[4] += dt * 1.6; sp[0] += sp[2] * dt; sp[1] += sp[3] * dt; sp[3] += 600 * dt; }
    this.sparks = this.sparks.filter((sp) => sp[4] < 1);
    // Dot ducks behind the counter while the fight is close, pops up between hits and throws whatever is to hand
    if (cfg.dot) {
      const d = this.dot; d.t += dt; d.next -= dt;
      const near = game.enemies.some((e) => e.hp > 0 && Math.abs(e.x - 1080) < 160 && e.y < 520);
      if (!fight) { if (d.pose !== 'stand' && d.pose !== 'cheer') { d.pose = 'stand'; d.t = 0; } if (ko && d.pose === 'stand') { d.pose = 'cheer'; d.t = 0; } if (d.pose === 'cheer' && d.t > 2) d.pose = 'stand'; }
      else if (near || scare) { if (d.pose !== 'duck') { d.pose = 'duck'; d.t = 0; d.next = 1.5 + Math.random() * 2; } }
      else if (d.next <= 0) {
        if (d.pose === 'duck' || d.pose === 'stand' || d.pose === 'cheer') { d.pose = 'peek'; d.t = 0; d.next = 0.7; }
        else if (d.pose === 'peek') { d.pose = 'throw'; d.t = 0; d.thrown = false; d.next = 0.6; }
        else { d.pose = 'duck'; d.t = 0; d.next = 2 + Math.random() * 3; }
      }
      if (d.pose === 'throw' && !d.thrown && d.t > 0.2) {
        d.thrown = true;
        const tg = game.enemies.filter((e) => game.hittable(e) && !e.def.boss).sort((a, b) => Math.abs(a.x - 1080) - Math.abs(b.x - 1080))[0];
        if (tg) { this.food.push({ x0: 1094, y0: 222, e: tg, t: 0, dur: 0.6 + Math.abs(tg.x - 1080) / 2400, k: Math.floor(Math.random() * 3) }); sfx.play('swing'); }
      }
    }
    for (const f of this.food) {
      f.t += dt;
      if (f.t >= f.dur) {
        if (game.hittable(f.e)) { game.damage(f.e, 5, null, false, 12, 0); game.callout(game.heroes[0], "DOT'S SPECIAL!"); }
        for (let k = 0; k < 8; k++) game.fx.push({ kind: 'shard', x: f.e.x, y: f.e.y, z: f.e.height * 0.6, vx: (Math.random() - 0.5) * 300, vy: 0, vz: 100 + Math.random() * 250, t: 0, life: 0.7, s: 3 + Math.random() * 3, c: ['#ffffff', '#d89040', '#b0182a', '#4aa040'][k % 4], rot: Math.random() * 6 });
        sfx.play(f.k === 0 ? 'glass' : 'thud');
      }
    }
    this.food = this.food.filter((f) => f.t < f.dur);
  }
  drawLife(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number, cfg: Cfg) {
    // people at the windows: lean in to watch, duck when it gets heavy, throw their arms up at a knockout
    for (const pp of this.peeps) {
      if (NO_PEEPS || pp.up <= 0.01) continue;   // Philip v61: no black figures in the windows
      const [x0, y0, x1, y1] = pp.r, w = x1 - x0, h = y1 - y0, x = x0 + w * (0.3 + 0.4 * ((pp.kind * 0.37) % 1)) - cx, base = y1 - cy, s = 1.15;
      if (x < -80 || x > 1040 || game.broken.has(game.room.id + (this.peeps.indexOf(pp) + 1))) continue;
      g.save(); g.beginPath(); g.rect(x0 - cx, y0 - cy, w, h); g.clip();
      const yy = base - pp.up * 34 * s, wave = pp.cheer > 0 ? Math.sin(this.t * 14) * 4 * s : 0;
      g.fillStyle = 'rgba(22,8,30,0.92)';
      g.beginPath(); g.ellipse(x, yy + 30 * s, 20 * s, 14 * s, 0, Math.PI, 0); g.fill();   // shoulders
      g.fillRect(x - 20 * s, yy + 30 * s, 40 * s, 20 * s);
      g.beginPath(); g.arc(x, yy + 8 * s, 10 * s, 0, 7); g.fill();   // head
      if (pp.kind === 1) { g.beginPath(); g.arc(x, yy + 2 * s, 12 * s, Math.PI, 0); g.fill(); }   // big hair
      if (pp.kind === 2) { g.fillRect(x - 13 * s, yy - 1 * s, 26 * s, 3 * s); g.fillRect(x - 8 * s, yy - 9 * s, 16 * s, 9 * s); }   // hat
      if (pp.cheer > 0) { g.lineWidth = 6 * s; g.strokeStyle = 'rgba(22,8,30,0.92)'; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 14 * s, yy + 24 * s); g.lineTo(x - 22 * s + wave, yy - 8 * s); g.moveTo(x + 14 * s, yy + 24 * s); g.lineTo(x + 22 * s - wave, yy - 8 * s); g.stroke(); }
      g.restore();
    }
    // headlights sweeping across the shop fronts
    if (this.cars.length) {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (const c of this.cars) {
        const x = c[0] - cx, y = 560 - cy; const gr = g.createRadialGradient(x, y, 0, x, y, 220);
        gr.addColorStop(0, 'rgba(255,245,210,0.16)'); gr.addColorStop(1, 'rgba(255,245,210,0)'); g.fillStyle = gr; g.fillRect(x - 220, y - 220, 440, 440);
        g.fillStyle = 'rgba(255,240,200,0.12)'; g.beginPath(); g.moveTo(x - c[1] * 160, 700 - cy); g.lineTo(x + c[1] * 60, 430 - cy); g.lineTo(x + c[1] * 260, 470 - cy); g.lineTo(x - c[1] * 40, 700 - cy); g.closePath(); g.fill();
      }
      g.restore();
    }
    // the el train: a run of light along its windows as it rolls through
    if (cfg.train && this.trainX >= 0) {
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 14; k++) {
        const q = 1 - this.trainX * 1.6 + k * 0.04; if (q < 0 || q > 1) continue;
        const x = 2200 + STREET_DX + 515 * q - cx; g.fillStyle = `rgba(255,230,150,${(0.22 - k * 0.012) * (0.6 + 0.4 * Math.random())})`;
        g.beginPath(); g.moveTo(x - 16, 330 - cy); g.lineTo(x + 16, 330 - cy); g.lineTo(x + 50, 640 - cy); g.lineTo(x + 10, 640 - cy); g.closePath(); g.fill();
      }
      g.restore();
    }
    // the phone box: its lamp blinks and the strip light inside stutters
    if (cfg.phone) {
      const x = 258 + STREET_DX - cx; if (x > -100 && x < 1060) {
        g.save(); g.globalCompositeOperation = 'lighter';
        if (Math.floor(this.t * 1.6) % 2) { g.fillStyle = 'rgba(255,90,60,0.55)'; g.beginPath(); g.arc(x, 446 - cy, 7, 0, 7); g.fill(); g.fillStyle = 'rgba(255,90,60,0.12)'; g.beginPath(); g.arc(x, 446 - cy, 22, 0, 7); g.fill(); }
        const fl = Math.sin(this.t * 3) > 0.92 ? (Math.random() < 0.5 ? 0 : 0.14) : 0.09; g.fillStyle = `rgba(170,220,255,${fl})`; g.fillRect(216 + STREET_DX - cx, 470 - cy, 82, 170);
        g.restore();
      }
    }
    // dead neon: a dark sign
    cfg.glows.forEach((gl, i) => { const dd = this.dead[i]; if (!dd || dd <= this.t || !gl.w) return; const left = dd - this.t; if ((left > 6.3 || left < 0.5) && Math.floor(this.t * 24) % 2) return; g.fillStyle = 'rgba(14,4,24,0.55)'; g.fillRect(gl.x - gl.w / 2 - cx, gl.y - (gl.h || 20) / 2 - cy, gl.w, gl.h || 20); });
    // rubbish
    for (const r of this.trash) {
      const x = r[0] - cx, y = r[1] - cy - Math.abs(Math.sin(r[2] * 2.3)) * 26, a = Math.sin(r[2] * 5);
      g.save(); g.translate(x, y); g.rotate(a * 0.8); g.scale(1, 0.4 + Math.abs(Math.cos(r[2] * 4)) * 0.6);
      g.fillStyle = '#d8d0c0'; g.strokeStyle = '#4a4050'; g.lineWidth = 1.5; g.fillRect(-11, -8, 22, 16); g.strokeRect(-11, -8, 22, 16);
      g.strokeStyle = '#8a8090'; g.beginPath(); g.moveTo(-7, -3); g.lineTo(7, -3); g.moveTo(-7, 2); g.lineTo(5, 2); g.stroke(); g.restore();
    }
    // the stray cat
    if (cfg.cat && this.cat.x > -900) {
      const c = this.cat, x = c.x - cx, y = c.y - cy, f = c.run ? Math.floor(c.t * 16) % 2 : Math.floor(c.gait) % 2;
      const sway = Math.sin(this.t * 2.3 + c.x * 0.01) * 5;   // the tail never quite keeps still
      g.save(); g.translate(x, y); g.scale(c.dir, 1); g.fillStyle = '#1e1824'; g.strokeStyle = '#1e1824'; g.lineWidth = 4; g.lineCap = 'round';
      if (c.mode === 'sit' || c.mode === 'groom') {
        // sitting up: haunches down, chest up, tail curled round the feet; grooming dips the head to a raised paw
        const lick = c.mode === 'groom' ? Math.sin(this.t * 9) : 0, hy = c.mode === 'groom' ? -24 + lick * 2 : -32, hx = c.mode === 'groom' ? 10 : 8;
        g.beginPath(); g.ellipse(-4, -9, 13, 9, 0, 0, 7); g.fill();
        g.beginPath(); g.ellipse(3, -20, 7, 12, -0.25, 0, 7); g.fill();
        g.beginPath(); g.arc(hx, hy, 7, 0, 7); g.fill();
        g.beginPath(); g.moveTo(hx - 5, hy - 5); g.lineTo(hx - 3, hy - 12); g.lineTo(hx, hy - 6); g.moveTo(hx + 1, hy - 6); g.lineTo(hx + 5, hy - 12); g.lineTo(hx + 6, hy - 4); g.fill();
        g.fillRect(6, -10, 4, 10);
        if (c.mode === 'groom') { g.beginPath(); g.moveTo(9, -10); g.lineTo(13, hy + 6); g.stroke(); }
        g.beginPath(); g.moveTo(-15, -4); g.quadraticCurveTo(-8, 2 + sway * 0.3, 8, 0); g.stroke();
        if (c.mode === 'sit' && Math.sin(this.t * 0.9 + c.x) > -0.85) { g.fillStyle = '#9dff7a'; g.fillRect(hx + 2, hy - 2, 2, 2); }
      } else {
        const bob = c.mode === 'walk' && !c.run ? Math.abs(Math.sin(c.gait * Math.PI)) * 1.5 : 0, look = c.mode === 'stop' ? Math.sin(this.t * 1.7 + c.x) * 3 : 0;
        // four legs in a proper cat walk: diagonal pairs move together (near front with far back), each foot lifting as it swings forward
        const ph = c.run ? c.t * 16 : c.gait * Math.PI, amp = c.mode === 'stop' ? 0 : c.run ? 0.75 : 0.45;
        const leg = (bx: number, off: number, col: string) => {
          const a = Math.sin(ph + off) * amp, lift = Math.max(0, Math.cos(ph + off)) * (c.run ? 4 : 2) * (amp ? 1 : 0);
          const kx = bx + Math.sin(a) * 4, ky = -5 - bob * 0.5, fx = bx + Math.sin(a) * 9, fy = -lift;
          g.strokeStyle = col; g.lineWidth = 3.5; g.beginPath(); g.moveTo(bx, -11 - bob); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
        };
        leg(10, Math.PI, '#120d17'); leg(-11, 0, '#120d17');            // far side, a shade darker, behind the body
        g.beginPath(); g.ellipse(0, -14 - bob, 18, 8, 0, 0, 7); g.fill();
        g.beginPath(); g.arc(17 - Math.abs(look) * 0.3, -22 - bob + look * 0.4, 7, 0, 7); g.fill();
        g.beginPath(); g.moveTo(12, -27 - bob); g.lineTo(14, -34 - bob); g.lineTo(17, -28 - bob); g.moveTo(18, -28 - bob); g.lineTo(22, -34 - bob); g.lineTo(23, -26 - bob); g.fill();
        leg(7, 0, '#1e1824'); leg(-14, Math.PI, '#1e1824');            // near side
        g.strokeStyle = '#1e1824'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(-16, -16 - bob); g.quadraticCurveTo(-28, c.run ? -18 : -30, -24 + (c.run ? 0 : sway * 0.6), c.run ? -20 : -38); g.stroke();
        g.fillStyle = '#9dff7a'; g.fillRect(19, -24 - bob, 2, 2);
      }
      g.restore();
    }
    // the Roxy's old film still flickers on the torn screen
    if (cfg.film) {
      const x0 = 1215 - cx, y0 = 175 - cy, w = 420, h = 170;
      if (x0 < 980 && x0 + w > -20) {
        g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
        g.fillStyle = `rgba(230,235,255,${0.04 + Math.random() * 0.05})`; g.fillRect(x0, y0, w, h);
        const scene = Math.floor(this.t / 6) % 3, q = (this.t % 6) / 6;
        g.fillStyle = 'rgba(20,20,40,0.42)';
        if (scene === 0) { const fx = x0 + w * (0.1 + 0.8 * q), fy = y0 + h - 10, b = Math.abs(Math.sin(this.t * 6)) * 4; g.fillRect(fx - 8, fy - 70 - b, 16, 44); g.beginPath(); g.arc(fx, fy - 80 - b, 9, 0, 7); g.fill(); g.fillRect(fx - 16, fy - 92 - b, 32, 4); g.fillRect(fx - 8, fy - 100 - b, 16, 9); g.fillRect(fx - 8, fy - 28, 6, 28 - b); g.fillRect(fx + 2, fy - 28, 6, 28 + b - 4); }
        else if (scene === 1) { const r = 30 + Math.sin(this.t * 2) * 4; g.beginPath(); g.arc(x0 + w * 0.32, y0 + h * 0.5, r, 0, 7); g.fill(); g.beginPath(); g.arc(x0 + w * 0.68, y0 + h * 0.5, r, 0, 7); g.fill(); g.fillStyle = `rgba(230,235,255,0.18)`; g.font = '14px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillText('THE END?', x0 + w / 2, y0 + h - 24); }
        else { for (let k = 0; k < 6; k++) { const bx = x0 + ((k * 90 + this.t * 140) % (w + 60)) - 30; g.fillRect(bx, y0 + h - 40 - (k % 3) * 22, 40, 40 + (k % 3) * 22); } }
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < 3; k++) { const sx = x0 + ((this.t * 37 + k * 131) % w); g.moveTo(sx, y0); g.lineTo(sx + 2, y0 + h); } g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.3)'; for (let k = 0; k < 8; k++) g.fillRect(x0 + Math.random() * w, y0 + Math.random() * h, 2, 2);
        if (Math.random() < 0.02) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x0, y0, w, h); }
        g.restore();
      }
    }
    // scared cinema-goers peeking over the balcony seats
    for (const pp of this.crowd) {
      if (pp.up <= 0.01) continue;
      const [sx, sy] = pp.r, x = sx - cx, top = sy - cy, wave = pp.cheer > 0 ? Math.sin(this.t * 14 + sx) * 3 : 0;
      g.save(); g.beginPath(); g.rect(x - 30, top - 60, 60, 60 + 6); g.clip();
      const y = top + 14 - pp.up * 26;
      g.fillStyle = '#2a1624'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillRect(x - 12, y + 7, 24, 20);
      if (pp.kind === 1) { g.beginPath(); g.arc(x, y - 4, 11, Math.PI, 0); g.fill(); }
      g.fillStyle = 'rgba(255,190,110,0.5)'; g.fillRect(x + 4, y - 6, 3, 8);   // lamplight on one cheek
      if (pp.up > 0.6) { g.fillStyle = '#f8f0e0'; g.fillRect(x - 4, y - 2, 2, 2); g.fillRect(x + 2, y - 2, 2, 2); }
      if (pp.cheer > 0) { g.strokeStyle = '#2a1624'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 9, y + 10); g.lineTo(x - 15 + wave, y - 14); g.moveTo(x + 9, y + 10); g.lineTo(x + 15 - wave, y - 14); g.stroke(); }
      g.restore();
    }
    // Dot behind her counter
    if (cfg.dot) {
      const d = this.dot, x = 1094 - cx, top = 300 - cy; let rise = 1;
      if (d.pose === 'duck') rise = Math.max(0, 1 - d.t * 6); else if (d.pose === 'peek') rise = Math.min(0.35, d.t * 3); else rise = Math.min(1, (d.pose === 'throw' ? d.t * 8 : 1));
      if (rise > 0.01 && x > -60 && x < 1020) {
        const a = ART.atlas.dot;
        if (a) {
          // Dot, drawn in the game's own art: idle at the counter, a wipe with her cloth now and then, the plate wind-up, a fist up for a knockout, a peek over the top
          const f = d.pose === 'peek' ? 4 : d.pose === 'throw' ? 2 : d.pose === 'cheer' ? 3 : Math.floor(this.t / 2.6) % 3 === 2 ? 1 : 0;
          const tg = d.pose === 'throw' ? game.enemies.find((e) => game.hittable(e) && !e.def.boss) : null, face = (tg ? tg.x : game.heroes[0]?.x ?? 1200) < 1094;
          const hgt = a.frames[f][5], bob = d.pose === 'cheer' ? Math.abs(Math.sin(this.t * 9)) * 4 : 0;
          g.save(); g.beginPath(); g.rect(x - 130, top - 260, 260, 260 + 12); g.clip();
          drawFrameX(g, a, f, x, top + 12 + (1 - (d.pose === 'peek' ? Math.min(1, d.t * 4) : rise)) * hgt - bob, face, 1, 1, 0);
          g.restore();
        } else {
          const [img, ox] = dotSprite(d.pose === 'throw' || (d.pose === 'cheer' && Math.floor(this.t * 6) % 2 === 0)), S = 5, H = 24 * S;
          g.save(); g.beginPath(); g.rect(x - 80, top - 200, 160, 200); g.clip(); g.imageSmoothingEnabled = false;
          g.drawImage(img, ox, 0, 20, 24, x - 10 * S, top - rise * (H - 18), 20 * S, H);
          g.restore();
        }
      }
    }
  }
  drawBird(g: CanvasRenderingContext2D, b: Bird, x: number, y: number) {
    if (b.fly === 2) return;
    const dir = b.vx < 0 ? -1 : 1;
    g.save(); g.translate(x, y); g.scale(dir, 1);
    g.fillStyle = '#7d7f95'; g.strokeStyle = '#2a2235'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(0, -8, 10, 6, 0, 0, 7); g.fill(); g.stroke(); // body
    g.fillStyle = '#5d6078'; g.beginPath(); g.arc(9, -14, 4.5, 0, 7); g.fill(); g.stroke(); // head
    g.fillStyle = '#e8a040'; g.fillRect(13, -14, 4, 2);
    if (b.fly) { const w = Math.sin(b.flap) * 12; g.fillStyle = '#9aa0b8'; g.beginPath(); g.moveTo(-4, -10); g.lineTo(-14, -10 - w); g.lineTo(4, -10 - w * 0.6); g.closePath(); g.fill(); g.stroke(); }
    else { const bob = Math.sin(b.flap * 3) > 0.9 ? 2 : 0; g.translate(0, bob); g.strokeStyle = '#e8a040'; g.beginPath(); g.moveTo(-2, -2); g.lineTo(-2, 1); g.moveTo(3, -2); g.lineTo(3, 1); g.stroke(); }
    g.restore();
  }

  drawFront(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    const cfg = CFG[game.room.id]; if (!cfg) return;
    if (cfg.rain) {
      g.save(); g.strokeStyle = 'rgba(190,200,255,0.32)'; g.lineWidth = 1.5; g.beginPath();
      for (const d of this.drops) { g.moveTo(d[0], d[1]); g.lineTo(d[0] + 3, d[1] - 18); }
      g.stroke();
      g.strokeStyle = 'rgba(200,210,255,0.4)';
      for (const s of this.splash) { const k = s[2] / 0.25; g.globalAlpha = 1 - k; g.beginPath(); g.ellipse(s[0], s[1], 3 + 8 * k, 1 + 2 * k, 0, 0, 7); g.stroke(); }
      g.restore();
    }
    // Dot's food in flight, and sparks off a dying sign
    for (const f of this.food) {
      const q = f.t / f.dur, tx = f.e.x, ty = f.e.y - f.e.z - f.e.height * 0.6, x = f.x0 + (tx - f.x0) * q - cx, y = f.y0 + (ty - f.y0) * q - Math.sin(q * Math.PI) * 120 - cy;
      g.save(); g.translate(x, y); g.rotate(f.t * 14);
      if (f.k === 0) { g.fillStyle = '#ffffff'; g.strokeStyle = '#6a6a7a'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 13, 5, 0, 0, 7); g.fill(); g.stroke(); }
      else if (f.k === 1) { g.fillStyle = '#d89040'; g.beginPath(); g.ellipse(0, -3, 10, 6, 0, Math.PI, 0); g.fill(); g.fillStyle = '#6a3a1a'; g.fillRect(-10, -2, 20, 4); g.fillStyle = '#4aa040'; g.fillRect(-10, 1, 20, 2); g.fillStyle = '#d89040'; g.fillRect(-9, 3, 18, 3); }
      else { g.fillStyle = '#e8b060'; g.beginPath(); g.moveTo(-11, 5); g.lineTo(11, 5); g.lineTo(0, -9); g.closePath(); g.fill(); g.fillStyle = '#b0182a'; g.fillRect(-7, 1, 14, 3); }
      g.restore();
    }
    for (const sp of this.sparks) { g.strokeStyle = `rgba(255,${200 + (sp[4] * 50 | 0)},120,${1 - sp[4]})`; g.lineWidth = 2; g.beginPath(); g.moveTo(sp[0] - cx, sp[1] - cy); g.lineTo(sp[0] - sp[2] * 0.03 - cx, sp[1] - sp[3] * 0.03 - cy); g.stroke(); }
    if (cfg.motes) { // dust floating in the moonlight under the skylight
      g.save(); g.fillStyle = 'rgba(220,230,255,0.5)';
      for (let i = 0; i < 40; i++) {
        const x = 520 + ((i * 97) % 520) + Math.sin(this.t * 0.4 + i) * 20 - cx, y = 160 + ((i * 53 + this.t * 12) % 560) - cy;
        g.globalAlpha = 0.25 + 0.25 * Math.sin(this.t * 2 + i); g.fillRect(x, y, 2, 2);
      }
      g.restore();
    }
  }
}
