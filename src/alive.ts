// Living backgrounds (Philip 30 Nov: "subtle ways to bring the background alive", faint, never distracting).
// Everything here is drawn over the painted background, under the fighters:
//  - lit windows (found in the art by tools/find_windows.py) now and then switch off, get a curtain drawn, or flicker with a TV
//  - red warning lights on masts and spires blink, slow clouds drift across the sky, a far plane's lights cross it
//  - rain rings in puddles, drips off the alley's fire escapes
//  - stage touches: a pool player's shadow in the pool hall window, specks off the rink's mirror ball, a train's lights in the
//    subway tunnel (the signal goes green), shimmer on the dock water, the atrium lift's floor number, the Floor 40 hook swaying
import type { Game } from './game';
import { ART } from './assets';
import WIN from './windows.json';
import hookPng from '../assets/sprites/hook.png';

type Box = number[];
interface Cfg {
  win?: boolean;
  beacons?: [number, number, number][];   // bg x, y, size: lights in the art that blink off (or tiny new ones on spire tips when size < 0)
  sky?: [number, number, number];          // cloud band in bg px: x0, x1, bottom y
  plane?: boolean;
  ripples?: boolean; drips?: [number, number, number][];   // drips: x, from y, to y (world)
  pool?: boolean; disco?: [number, number]; tunnel?: boolean; water?: Box; lift?: Box; hook?: boolean;
}
const CFG: Record<string, Cfg> = {
  street: { win: true, pool: true, ripples: true },
  alley: { win: true, ripples: true, drips: [[640, 940, 1395], [905, 936, 1410], [1086, 934, 1420], [700, 586, 905], [1020, 580, 900]] },
  roof: { win: true, ripples: true, sky: [0, 2172, 62], plane: true, beacons: [[47, 58, -1], [602, 84, -1], [838, 70, -1], [912, 134, -1], [716, 144, -1]] },
  quay: { win: true, water: [0, 452, 528, 574] },
  overpass: { win: true, sky: [0, 2592, 150], plane: true },
  helipad: { win: true, sky: [560, 1536, 120], plane: true, beacons: [[820, 25, 9], [859, 78, 9], [778, 121, 9], [787, 272, 9]] },
  site: { win: true, hook: true, beacons: [[907, 369, 3], [1020, 362, 3], [972, 382, 3]] },
  atrium: { win: true, lift: [1337, 268, 1369, 289] },
  rink: { disco: [708, 120] },
  platform: { tunnel: true },
  plaza: { win: true }, crane: { win: true }, penthouse: { win: true }, palace: { win: true }, lobby: { win: true },
  depot: { win: true }, workshop: { win: true }, clubhouse: { win: true }, ticket: { win: true },
};

interface WinFx { b: Box; kind: 'off' | 'curtain' | 'tv'; t: number; life: number; seed: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Alive {
  room = ''; t = 0; wins: WinFx[] = []; winT = 2; rip: number[][] = []; drops: number[][] = []; plane: number[] | null = null; planeT = 12;
  clouds: number[][] = []; train = -1; trainT = 9; lift = { n: 56, dir: -1, t: 0, wait: 3 }; hookImg: HTMLImageElement | null = null;
  pool = { x: 0.3, tx: 0.3, mode: 'walk' as 'walk' | 'lean' | 'shoot' | 'stand', t: 0, next: 3, face: 1 };

  update(dt: number, game: Game) {
    const id = game.room.id, c = CFG[id];
    if (id !== this.room) {
      this.room = id; this.wins = []; this.rip = []; this.drops = []; this.plane = null; this.train = -1;
      this.clouds = c?.sky ? Array.from({ length: 5 }, () => [Math.random(), Math.random(), rnd(0.6, 1.4), rnd(3, 7)]) : [];
      if (c?.hook && !this.hookImg) { const im = new Image(); im.src = hookPng; this.hookImg = im; }
    }
    this.t += dt; if (!c) return;
    const s = game.room.scale, L = game.cam.x, T = game.cam.y;
    // windows: every few seconds one in view changes (at most three at a time)
    if (c.win) {
      this.winT -= dt;
      const list = ((WIN as any)[game.room.bg]?.w || []) as Box[];
      if (this.winT <= 0 && list.length) {
        this.winT = rnd(1.5, 4);
        const vis = list.filter((b) => b[2] * s > L && b[0] * s < L + 960 && b[3] * s > T && b[1] * s < T + 540 && !this.wins.some((w) => w.b === b));
        if (vis.length && this.wins.length < 3) {
          const r = Math.random(), b = vis[Math.floor(Math.random() * vis.length)];
          this.wins.push({ b, kind: r < 0.5 ? 'off' : r < 0.75 ? 'curtain' : 'tv', t: 0, life: rnd(4, 11), seed: Math.random() * 100 });
        }
      }
      for (const w of this.wins) w.t += dt;
      this.wins = this.wins.filter((w) => w.t < w.life);
    }
    // rain rings: a few at a time on the floor in view
    if (c.ripples) {
      const fl = game.room.floors[0];
      if (Math.random() < dt * 9) { const x = L + Math.random() * 960, y = fl.y0 + 20 + Math.random() * (fl.y1 - fl.y0 - 20); if (y > T && y < T + 540) this.rip.push([x, y, 0]); }
      for (const r of this.rip) r[2] += dt; this.rip = this.rip.filter((r) => r[2] < 0.7);
    }
    if (c.drips) {
      for (const [x, y0, y1] of c.drips) if (Math.random() < dt * 0.7) this.drops.push([x + rnd(-6, 6), y0, y1, 0, 0]);
      for (const d of this.drops) { if (d[4]) d[4] += dt; else { d[3] += 900 * dt; d[1] += d[3] * dt; if (d[1] >= d[2]) { d[1] = d[2]; d[4] = dt; } } }
      this.drops = this.drops.filter((d) => d[4] < 0.25);
    }
    if (c.plane) {
      if (!this.plane) { this.planeT -= dt; if (this.planeT <= 0) { const d = Math.random() < 0.5 ? 1 : -1; this.plane = [d < 0 ? 1.05 : -0.05, rnd(0.15, 0.7), d]; } }
      else { this.plane[0] += this.plane[2] * dt / 38; if (this.plane[0] < -0.08 || this.plane[0] > 1.08) { this.plane = null; this.planeT = rnd(20, 40); } }
    }
    for (const k of this.clouds) { k[0] += dt * k[3] / 2600; if (k[0] > 1.15) { k[0] = -0.15; k[1] = Math.random(); } }
    if (c.tunnel) { if (this.train < 0) { this.trainT -= dt; if (this.trainT <= 0) this.train = 0; } else { this.train += dt / 4; if (this.train >= 1) { this.train = -1; this.trainT = rnd(16, 28); } } }
    if (c.lift) { const f = this.lift; if (f.wait > 0) f.wait -= dt; else { f.t += dt; if (f.t > 0.55) { f.t = 0; f.n += f.dir; if (f.n <= 2 || f.n >= 56) { f.dir = -f.dir; f.wait = rnd(4, 9); } } } }
    if (c.pool) {
      const p = this.pool; p.t += dt; p.next -= dt;
      if (p.mode === 'walk') { const d = p.tx - p.x; if (Math.abs(d) < 0.01) { p.mode = Math.random() < 0.7 ? 'lean' : 'stand'; p.t = 0; p.next = p.mode === 'lean' ? rnd(2.5, 4) : rnd(2, 4); } else { p.face = Math.sign(d); p.x += Math.sign(d) * Math.min(Math.abs(d), dt * 0.07); } }
      else if (p.next <= 0) { if (p.mode === 'lean') { p.mode = 'shoot'; p.t = 0; p.next = 0.5; } else { p.mode = 'walk'; p.tx = rnd(0.12, 0.88); } }
    }
  }

  draw(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    const c = CFG[game.room.id]; if (!c) return;
    const s = game.room.scale, X = (bx: number) => bx * s - cx, Y = (by: number) => by * s - cy;
    // slow clouds and the far plane, kept to the sky band
    if (c.sky) {
      const [x0, x1, yb] = c.sky;
      g.save(); g.beginPath(); g.rect(X(x0), Y(0) - 400, (x1 - x0) * s, yb * s + 400); g.clip();
      for (const k of this.clouds) {
        const w = 260 * k[2], x = X(x0) + (k[0] * (x1 - x0) * s - cx * 0.0), y = Y(0) + k[1] * yb * s * 0.8 + 6;
        g.fillStyle = 'rgba(16,10,40,0.11)';
        for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x + (i - 1.5) * w * 0.22, y + (i % 2) * 4, w * 0.22, 9 + 3 * k[2], 0, 0, 7); g.fill(); }
      }
      if (this.plane) {
        const px = X(x0) + this.plane[0] * (x1 - x0) * s, py = Y(0) + this.plane[1] * yb * s;
        g.fillStyle = 'rgba(255,250,235,0.75)'; g.fillRect(px, py, 2, 2);
        if (Math.floor(this.t * 1.4) % 2 === 0 && (this.t * 1.4) % 1 < 0.2) { g.fillStyle = 'rgba(255,60,60,0.9)'; g.fillRect(px - this.plane[2] * 5, py + 1, 2, 2); }
      }
      g.restore();
    }
    // blinking warning lights: art lights go dark for half of each beat; tiny new ones on the spires flash briefly
    if (c.beacons) c.beacons.forEach(([bx, by, r], i) => {
      const ph = (this.t * 0.8 + i * 0.37) % 1, x = X(bx), y = Y(by); if (x < -40 || x > 1000 || y < -40 || y > 580) return;
      if (r < 0) { if (ph < 0.18) { g.fillStyle = `rgba(255,40,50,${0.85 * (1 - ph / 0.18)})`; g.fillRect(x - 1, y - 1, 3, 3); } return; }
      if (ph < 0.5) return;
      const R = r * s * 1.8; const k = Math.min(1, (ph - 0.5) * 8) * Math.min(1, (1 - ph) * 8);
      g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.85 * k;
      const gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, 'rgb(70,40,90)'); gr.addColorStop(0.55, 'rgb(150,120,170)'); gr.addColorStop(1, 'rgb(255,255,255)');
      g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2); g.restore();
    });
    // windows
    for (const w of this.wins) {
      const [x0, y0, x1, y1] = w.b, x = X(x0), y = Y(y0), ww = (x1 - x0) * s, hh = (y1 - y0) * s;
      const k = Math.min(1, w.t * 3, (w.life - w.t) * 3);
      g.save(); g.beginPath(); g.rect(x, y, ww, hh); g.clip();
      if (w.kind === 'off') {
        // the light clicks off (with a flicker coming back on)
        const on = w.life - w.t < 0.4 && Math.floor(w.t * 20) % 2 === 0;
        if (!on) { g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(50,35,80,${0.8 * Math.min(1, w.t * 8)})`; g.fillRect(x, y, ww, hh); }
      } else if (w.kind === 'curtain') {
        const p = 0.5 + 0.5 * Math.sin(w.t * 0.6 + w.seed); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(90,60,110,${0.75 * k})`;
        g.fillRect(x, y, ww * (0.25 + 0.5 * p), hh);
      } else {
        g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(110,130,210,${0.7 * k})`; g.fillRect(x, y, ww, hh);
        g.globalCompositeOperation = 'lighter'; const f = Math.floor(this.t * 9 + w.seed) % 7; g.fillStyle = `rgba(150,180,255,${(0.08 + (f % 3) * 0.06) * k})`; g.fillRect(x, y, ww, hh);
      }
      g.restore();
    }
    if (c.ripples) { g.lineWidth = 1; for (const [x, y, t] of this.rip) { const k = t / 0.7; g.strokeStyle = `rgba(210,220,255,${0.22 * (1 - k)})`; g.beginPath(); g.ellipse(x - cx, y - cy, 3 + 14 * k, (3 + 14 * k) * 0.28, 0, 0, 7); g.stroke(); } }
    if (c.drips) for (const d of this.drops) {
      if (!d[4]) { g.fillStyle = 'rgba(200,215,255,0.55)'; g.fillRect(d[0] - cx, d[1] - cy - 5, 1.5, 5); }
      else { const k = d[4] / 0.25; g.fillStyle = `rgba(200,215,255,${0.5 * (1 - k)})`; g.fillRect(d[0] - cx - 4 * k - 1, d[1] - cy - 2 * k, 2, 2); g.fillRect(d[0] - cx + 4 * k, d[1] - cy - 2 * k, 2, 2); }
    }
    if (c.pool) this.drawPool(g, game, cx, cy);
    if (c.disco) this.drawDisco(g, c.disco, X, Y);
    if (c.tunnel) this.drawTunnel(g, X, Y, s);
    if (c.water) this.drawWater(g, c.water, X, Y, s);
    if (c.lift) this.drawLift(g, c.lift, X, Y, s);
    if (c.hook && this.hookImg?.complete) {
      // the chains and hook hang from the girder and sway a touch
      const a = 0.022 * Math.sin(this.t * 0.7) + 0.008 * Math.sin(this.t * 1.9);
      g.save(); g.translate(X(1027), Y(38)); g.rotate(a); g.scale(s, s); g.drawImage(this.hookImg, -45, 0); g.restore();
    }
  }

  // the pool hall: a faint player's shadow round the table, leaning in to take a shot; the lamps' light rocks gently
  drawPool(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    const s = game.room.scale, wx0 = 3757 * s - cx, wx1 = 3956 * s - cx, wy0 = 398 * s - cy, top = 466 * s - cy;
    if (wx1 < -20 || wx0 > 980) return;
    const p = this.pool, x = wx0 + 20 + p.x * (wx1 - wx0 - 40);
    g.save(); g.beginPath(); g.rect(wx0, wy0, wx1 - wx0, top - wy0); g.clip();
    // the lamps' glow on the wall swings a little
    const sw = Math.sin(this.t * 0.9) * 4;
    g.globalCompositeOperation = 'lighter';
    for (const lx of [3840, 3897]) { const X0 = lx * s - cx + sw, Y0 = 426 * s - cy; const gr = g.createLinearGradient(0, Y0, 0, top); gr.addColorStop(0, 'rgba(255,220,120,0.10)'); gr.addColorStop(1, 'rgba(255,220,120,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(X0 - 12, Y0); g.lineTo(X0 + 12, Y0); g.lineTo(X0 + 34, top); g.lineTo(X0 - 34, top); g.closePath(); g.fill(); }
    // the player's shadow
    g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(40,24,60,0.62)'; g.strokeStyle = 'rgba(40,24,60,0.62)';
    const lean = p.mode === 'lean' || p.mode === 'shoot' ? Math.min(1, p.t * 2) : p.mode === 'walk' ? 0 : 0;
    const bob = p.mode === 'walk' ? Math.abs(Math.sin(this.t * 6)) * 1.5 : Math.sin(this.t * 1.5) * 0.6;
    const hx = x + p.face * lean * 14, hy = top - 44 + lean * 16 - bob;
    g.beginPath(); g.arc(hx, hy, 6.5, 0, 7); g.fill();
    g.beginPath(); g.moveTo(hx - 9 - p.face * 2, hy + 7); g.lineTo(hx + 9, hy + 7); g.lineTo(x + 10, top + 2); g.lineTo(x - 10, top + 2); g.closePath(); g.fill();
    if (lean > 0.3) { // the cue along the table, drawn back and pushed through on the shot
      const st = p.mode === 'shoot' ? Math.sin(Math.min(1, p.t / 0.5) * Math.PI) * -10 : Math.sin(this.t * 3) * 3 - 4;
      g.lineWidth = 2; g.beginPath(); g.moveTo(hx - p.face * 18 + p.face * st, hy + 12); g.lineTo(hx + p.face * 46 + p.face * st, top - 3); g.stroke();
    }
    g.restore();
  }

  // specks of light thrown off the rink's mirror ball, turning slowly across the walls and floor
  drawDisco(g: CanvasRenderingContext2D, [bx, by]: number[], X: (n: number) => number, Y: (n: number) => number) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const C = ['255,255,255', '255,120,220', '120,220,255'];
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996 + this.t * 0.22, rr = 120 + (i * 97) % 760, x = X(bx) + Math.cos(a) * rr * 1.5, y = Y(by + 220) + Math.sin(a) * rr * 0.55;
      if (x < -10 || x > 970 || y < -10 || y > 550) continue;
      const tw = 0.5 + 0.5 * Math.sin(this.t * 3 + i * 1.7);
      g.fillStyle = `rgba(${C[i % 3]},${0.35 + 0.3 * tw})`; g.fillRect(x, y, 4, 3);
    }
    g.restore();
  }

  // a train's lights rushing past deep in the tunnel; the signal shows green while it goes by
  drawTunnel(g: CanvasRenderingContext2D, X: (n: number) => number, Y: (n: number) => number, s: number) {
    if (this.train < 0) return;
    const k = this.train;
    g.save(); g.beginPath(); g.moveTo(X(1292), Y(560)); g.lineTo(X(1292), Y(330)); g.quadraticCurveTo(X(1330), Y(236), X(1536), Y(222)); g.lineTo(X(1536), Y(560)); g.closePath(); g.clip();
    g.globalCompositeOperation = 'lighter';
    const fade = Math.min(1, k * 5, (1 - k) * 5), strobe = Math.floor(this.t * 11) % 2 ? 1 : 0.45;
    const gr = g.createLinearGradient(X(1536), 0, X(1292), 0); gr.addColorStop(0, `rgba(255,232,170,${0.2 * fade * strobe})`); gr.addColorStop(1, `rgba(255,232,170,${0.03 * fade})`);
    g.fillStyle = gr; g.fillRect(X(1292), Y(222), 244 * s, 338 * s);
    g.restore();
    // signal: red dims, green lamp lights
    g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.85 * fade; g.fillStyle = 'rgb(70,45,60)'; g.beginPath(); g.ellipse(X(1381), Y(351), 13 * s, 13 * s, 0, 0, 7); g.fill(); g.restore();
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = fade; g.fillStyle = 'rgba(60,255,120,0.75)'; g.beginPath(); g.ellipse(X(1381), Y(394), 7 * s, 7 * s, 0, 0, 7); g.fill(); g.restore();
  }

  // little glints coming and going on the dock water
  drawWater(g: CanvasRenderingContext2D, [x0, y0, x1, y1]: number[], X: (n: number) => number, Y: (n: number) => number, s: number) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 34; i++) {
      const life = 1.6 + (i % 5) * 0.4, ph = (this.t / life + i * 0.618) % 1, gen = Math.floor(this.t / life + i * 0.618);
      const h = Math.sin(i * 12.9898 + gen * 78.233) * 43758.5453, fx = h - Math.floor(h), fy = (h * 7.31) % 1;
      const bx = x0 + fx * (x1 - x0), by = y0 + Math.abs(fy) * (y1 - y0); if ((bx > 80 && bx < 150 || bx > 435 && bx < 510) && by > 515) continue;   // not over the bollards
      const a = Math.sin(ph * Math.PI) * 0.22, w = (6 + (i % 4) * 5) * s;
      g.fillStyle = i % 3 ? `rgba(255,200,140,${a})` : `rgba(255,140,230,${a})`; g.fillRect(X(bx) + ph * 6, Y(by), w, 1.5 * s);
    }
    g.restore();
  }

  // the lift's floor number counts down and back up
  drawLift(g: CanvasRenderingContext2D, [x0, y0, x1, y1]: number[], X: (n: number) => number, Y: (n: number) => number, s: number) {
    const f = this.lift;
    g.fillStyle = '#120a06'; g.fillRect(X(x0 - 14), Y(y0), (x1 - x0 + 14) * s, (y1 - y0) * s);
    g.save(); g.font = `${Math.round(15 * s)}px "Press Start 2P", monospace`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = '#f2b636';
    g.fillText(String(f.n), X(x1) - 1, Y((y0 + y1) / 2) + 1);
    // the arrow: up or down while moving, both dim while waiting
    const ax = X(x0 - 8), ay = Y((y0 + y1) / 2), up = f.dir > 0; g.globalAlpha = f.wait > 0 ? 0.35 : 1;
    g.beginPath(); if (up) { g.moveTo(ax - 5 * s, ay + 4 * s); g.lineTo(ax + 5 * s, ay + 4 * s); g.lineTo(ax, ay - 5 * s); } else { g.moveTo(ax - 5 * s, ay - 4 * s); g.lineTo(ax + 5 * s, ay - 4 * s); g.lineTo(ax, ay + 5 * s); } g.closePath(); g.fill();
    g.restore();
  }
}
