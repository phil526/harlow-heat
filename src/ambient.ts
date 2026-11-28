// Living backgrounds: neon flicker, lamp glow, fire, steam, rain, cinema projector, TV static and rooftop pigeons.
// Coordinates are world pixels for each room (see stage.ts).
import type { Game } from './game';

type Glow = { x: number; y: number; r: number; c: string; f?: 'neon' | 'fire' | 'lamp' | 'tv' | 'juke'; w?: number; h?: number };
interface Cfg { rain?: boolean; glows: Glow[]; steam?: [number, number, number][]; birds?: [number, number][]; projector?: boolean; motes?: boolean }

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
  },
  diner: {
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
    glows: [{ x: 908, y: 1030, r: 150, c: '255,190,90', f: 'lamp' }, { x: 53, y: 798, r: 140, c: '255,190,90', f: 'lamp' }],
    steam: [[922, 760, 1], [150, 1300, 0.5]],
  },
  roof: {
    rain: true,
    glows: [
      { x: 2390, y: 220, r: 380, c: '255,60,170', f: 'neon', w: 540, h: 300 },
      { x: 2380, y: 560, r: 300, c: '255,200,90', f: 'fire' },
    ],
    steam: [[146, 120, 1.3]],
    birds: [[450, 372], [520, 376], [940, 368], [1260, 372], [1880, 376], [2080, 370]],
  },
  cinema: {
    glows: [
      { x: 682, y: 520, r: 170, c: '255,120,30', f: 'fire' }, { x: 1620, y: 515, r: 170, c: '255,120,30', f: 'fire' },
      { x: 1420, y: 330, r: 330, c: '170,190,255', f: 'tv', w: 440, h: 250 },
    ],
    projector: true, motes: true,
  },
};

interface Puff { x: number; y: number; vx: number; vy: number; t: number; life: number; s: number }
interface Bird { x: number; y: number; hx: number; hy: number; vx: number; vy: number; fly: number; flap: number; back: number }

export class Ambient {
  room = ''; t = 0; puffs: Puff[] = []; birds: Bird[] = []; drops: number[][] = []; splash: number[][] = []; steamT = 0; flick: Record<number, number> = {};

  update(dt: number, game: Game) {
    const id = game.room.id; const cfg = CFG[id];
    if (id !== this.room) {
      this.room = id; this.puffs = []; this.splash = [];
      this.birds = (cfg?.birds || []).map(([x, y]) => ({ x, y, hx: x, hy: y, vx: 0, vy: 0, fly: 0, flap: Math.random() * 6, back: 0 }));
      this.drops = Array.from({ length: 90 }, () => [Math.random() * 960, Math.random() * 540, 700 + Math.random() * 300]);
    }
    this.t += dt;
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
    const cfg = CFG[game.room.id]; if (!cfg) return;
    g.save(); g.globalCompositeOperation = 'lighter';
    cfg.glows.forEach((gl, i) => {
      const x = gl.x - cx, y = gl.y - cy; if (x < -gl.r - 300 || x > 960 + gl.r + 300 || y < -gl.r || y > 540 + gl.r) return;
      let a = 0.18;
      if (gl.f === 'neon') { // mostly steady, with the odd stutter
        if (!this.flick[i] || this.flick[i] < this.t) this.flick[i] = this.t + 2 + Math.random() * 5;
        const left = this.flick[i] - this.t; a = left < 0.35 ? (Math.floor(left * 30) % 2 ? 0.02 : 0.2) : 0.16 + 0.03 * Math.sin(this.t * 9 + i);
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
    // steam / smoke
    for (const p of this.puffs) {
      const k = p.t / p.life; const r = (10 + 40 * k) * p.s;
      g.fillStyle = `rgba(215,205,230,${0.22 * (1 - k) * Math.min(1, p.t * 4)})`;
      g.beginPath(); g.arc(p.x - cx, p.y - cy, r, 0, 7); g.fill();
    }
    // pigeons
    for (const b of this.birds) this.drawBird(g, b, b.x - cx, b.y - cy);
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
