// Kessler Avenue's small touches (v56): the corner crossing signal and traffic light cycle, the barber's pole turns,
// the TVs in the pawn shop window flicker, a far-off flash lifts the sky now and then, and the shop signs and
// awnings shudder when a thug is slammed into the wall below them. (The sky and upstairs windows sit above the camera.)
// Every rectangle here is in background-art pixels (street.jpg); the room scale turns them into world pixels.
import type { Game } from './game';
import { ART } from './assets';
import * as sfx from './audio';

type R4 = [number, number, number, number];
// signs and awnings that shake: [x0, y0, x1, y1]
const SIGNS: R4[] = [
  [1095, 272, 1280, 338], [1100, 338, 1280, 370], [1490, 300, 1530, 350], [1315, 335, 1505, 372],
  [1762, 272, 2125, 350], [1770, 350, 2115, 380], [2265, 270, 2635, 345], [2275, 345, 2640, 375],
  [2655, 270, 2925, 330], [2970, 280, 3275, 358],
];
const TVS: R4[] = [[1833, 420, 1856, 440], [1866, 461, 1893, 478], [2021, 418, 2046, 440]];
const WALK: R4 = [64, 381, 84, 404];   // the crossing signal box on the light pole
const LIGHT = { x: 42, red: 224, amber: 247, green: 271, r: 9 };
const POLE: R4 = [1090, 368, 1110, 413];

export class StreetFx {
  t = 0; shake: number[] = SIGNS.map(() => 0); tv = TVS.map(() => ({ a: 0, want: 0.15, next: 0, hue: 0, off: 0 }));
  flash = 0; flashAt = 18 + Math.random() * 20; rumbleAt = -1;

  update(dt: number, game: Game) {
    this.t += dt;
    for (let i = 0; i < this.shake.length; i++) this.shake[i] = Math.max(0, this.shake[i] - dt);
    // TV: a new shot every so often (brighter or darker, bluer or warmer), now and then switched off for a while
    for (const tv of this.tv) {
      tv.next -= dt;
      if (tv.next <= 0) {
        if (tv.off > 0) { tv.off = 0; }
        else if (Math.random() < 0.04) { tv.off = 1; tv.want = 0; tv.next = 6 + Math.random() * 10; continue; }
        tv.want = 0.08 + Math.random() * 0.22; tv.hue = Math.random(); tv.next = 0.15 + Math.random() * (Math.random() < 0.3 ? 2.5 : 0.6);
      }
      tv.a += (tv.want - tv.a) * Math.min(1, dt * 18);
    }
    // a distant flash: two quick pulses, the rumble arrives a moment later
    this.flashAt -= dt;
    if (this.flashAt <= 0) { this.flashAt = 22 + Math.random() * 30; this.flash = 0.0001; this.rumbleAt = this.t + 1.2 + Math.random() * 1.2; }
    if (this.flash > 0) { this.flash += dt; if (this.flash > 0.6) this.flash = 0; }
    if (this.rumbleAt > 0 && this.t >= this.rumbleAt) { this.rumbleAt = -1; if (!game.result) sfx.farThunder(); }
  }

  /** a thug hit the wall at world x: signs and awnings near it shudder */
  jolt(x: number, game: Game) {
    const s = game.room.scale;
    SIGNS.forEach((r, i) => { const d = Math.abs((r[0] + r[2]) / 2 * s - x); if (d < 380) this.shake[i] = Math.max(this.shake[i], 0.55 * (1 - d / 520)); });
  }

  draw(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    const s = game.room.scale, bg = ART.bg[game.room.bg]; if (!bg) return;
    const X = (x: number) => x * s - cx, Y = (y: number) => y * s - cy;
    const on = (r: R4) => X(r[2]) > -20 && X(r[0]) < 980;
    // a faint lift over the whole top of the scene when the sky flashes
    if (this.flash > 0 && this.flash < 0.35) {
      const a = this.flash < 0.1 ? 0.07 : this.flash < 0.22 ? 0.0 : 0.045;
      g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createLinearGradient(0, 0, 0, 300); gr.addColorStop(0, `rgba(180,160,255,${a})`); gr.addColorStop(1, 'rgba(180,160,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 960, 300); g.restore();
    }
    // upstairs TVs
    TVS.forEach((r, i) => {
      if (!on(r)) return; const tv = this.tv[i]; if (tv.a < 0.01) return;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = tv.hue < 0.7 ? `rgba(110,160,255,${tv.a})` : `rgba(200,220,255,${tv.a})`;
      g.fillRect(X(r[0]), Y(r[1]), (r[2] - r[0]) * s, (r[3] - r[1]) * s);
      g.restore();
    });
    // the traffic light: green 6 s, amber 1.6 s, red 6 s
    if (X(LIGHT.x) > -60 && X(LIGHT.x) < 1020) {
      const ph = this.t % 13.6, lit = ph < 6 ? 'green' : ph < 7.6 ? 'amber' : 'red';
      const col: Record<string, string> = { red: '255,60,50', amber: '255,170,40', green: '60,255,120' };
      const lx = X(LIGHT.x), rr = LIGHT.r * s;
      (['red', 'amber', 'green'] as const).forEach((k) => {
        const ly = Y(LIGHT[k]);
        g.beginPath(); g.arc(lx, ly, rr, 0, 7);
        if (k === lit) { g.fillStyle = `rgba(${col[k]},0.85)`; g.fill(); g.fillStyle = 'rgba(255,255,230,0.5)'; g.fillRect(lx - rr * 0.45, ly - rr * 0.55, rr * 0.5, rr * 0.35); }
        else { g.fillStyle = 'rgba(28,14,20,0.88)'; g.fill(); g.fillStyle = `rgba(${col[k]},0.12)`; g.fillRect(lx - rr * 0.5, ly - rr * 0.5, rr * 0.6, rr * 0.4); }
      });
      // the crossing signal: a white walker on red, an orange hand otherwise (blinking for the last seconds of green)
      { const x0 = X(WALK[0]), y0 = Y(WALK[1]), w = (WALK[2] - WALK[0]) * s, h = (WALK[3] - WALK[1]) * s, u = w / 8;
        g.fillStyle = '#140a10'; g.fillRect(x0, y0, w, h);
        const walk = lit === 'red', blink = lit === 'green' && ph > 4 && Math.floor(this.t * 3) % 2;
        if (walk) { g.fillStyle = '#f4f4ff'; g.fillRect(x0 + 3.5 * u, y0 + 1.2 * u, 1.4 * u, 1.4 * u); g.fillRect(x0 + 3.2 * u, y0 + 2.8 * u, 1.8 * u, 3.4 * u); g.fillRect(x0 + 2 * u, y0 + 3.2 * u, 1.3 * u, 0.9 * u); g.fillRect(x0 + 4.8 * u, y0 + 3.8 * u, 1.3 * u, 0.9 * u); g.fillRect(x0 + 2.4 * u, y0 + 6.2 * u, 1 * u, 2.6 * u); g.fillRect(x0 + 4.6 * u, y0 + 6.2 * u, 1 * u, 2.6 * u); }
        else if (!blink) { g.fillStyle = '#ff8a1c'; g.fillRect(x0 + 2.4 * u, y0 + 3.6 * u, 3.4 * u, 3.6 * u); for (let f = 0; f < 4; f++) g.fillRect(x0 + (2.4 + f * 0.9) * u, y0 + 1.4 * u, 0.7 * u, 2.4 * u); g.fillRect(x0 + 1.4 * u, y0 + 4.2 * u, 1.1 * u, 1.4 * u); }
      }
      // its colour streaked on the wet road below the kerb
      g.save(); g.globalCompositeOperation = 'lighter';
      const top = Y(578), gr = g.createLinearGradient(0, top, 0, top + 90); gr.addColorStop(0, `rgba(${col[lit]},0.22)`); gr.addColorStop(1, `rgba(${col[lit]},0)`);
      g.fillStyle = gr; g.fillRect(lx - 14, top, 28, 90); g.fillStyle = `rgba(${col[lit]},0.08)`; g.fillRect(lx - 30, top + 6, 60, 4);
      g.restore();
    }
    // the barber's pole: stripes wind upwards round the glass
    if (on(POLE)) {
      const x0 = X(POLE[0]), y0 = Y(POLE[1]), w = (POLE[2] - POLE[0]) * s, h = (POLE[3] - POLE[1]) * s;
      g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      g.fillStyle = '#f2ecf2'; g.fillRect(x0, y0, w, h);
      const per = 22, off = (this.t * 16) % per;
      for (let k = -2; k < h / per + 3; k++) {
        const yy = y0 + h - k * per + off;
        g.fillStyle = '#d42a3e'; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + w, yy - w * 0.9); g.lineTo(x0 + w, yy - w * 0.9 - 6); g.lineTo(x0, yy - 6); g.fill();
        g.fillStyle = '#2e46c8'; g.beginPath(); g.moveTo(x0, yy - 11); g.lineTo(x0 + w, yy - 11 - w * 0.9); g.lineTo(x0 + w, yy - 17 - w * 0.9); g.lineTo(x0, yy - 17); g.fill();
      }
      const sh = g.createLinearGradient(x0, 0, x0 + w, 0);
      sh.addColorStop(0, 'rgba(20,10,30,0.55)'); sh.addColorStop(0.3, 'rgba(20,10,30,0)'); sh.addColorStop(0.42, 'rgba(255,255,255,0.28)'); sh.addColorStop(0.55, 'rgba(20,10,30,0)'); sh.addColorStop(1, 'rgba(20,10,30,0.6)');
      g.fillStyle = sh; g.fillRect(x0, y0, w, h);
      g.restore();
    }
    // shaking signs: redraw that bit of the art a pixel or three off, dying away
    SIGNS.forEach((r, i) => {
      const k = this.shake[i]; if (k <= 0 || !on(r)) return;
      const a = k / 0.55, dy = Math.sin(this.t * 55 + i) * 3 * a, dx = Math.sin(this.t * 37 + i * 2) * 1.5 * a;
      g.drawImage(bg, r[0], r[1], r[2] - r[0], r[3] - r[1], Math.round(X(r[0]) + dx), Math.round(Y(r[1]) + dy), (r[2] - r[0]) * s, (r[3] - r[1]) * s);
    });
  }
}
