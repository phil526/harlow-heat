// Foreground parallax: dark silhouettes (lamp posts, bollards, girders, hanging chains and lamps) that slide past
// in front of the fight, faster than the camera, to give each room depth. They fade out when a fighter is behind them,
// and anything hanging swings when something heavy hits the floor.
import type { Game } from './game';
import { ART } from './assets';

type Kind = 'post' | 'hydrant' | 'bin' | 'stool' | 'crate' | 'pipe' | 'vent' | 'seat' | 'bollard' | 'girder' | 'drum' | 'rail';
type Top = 'chain' | 'hlamp' | 'bulb' | 'ice';
interface Cfg { P: number; rim: string; lit: string; floor: Kind[]; gap: number; off?: number; top?: Top[]; tgap?: number; toff?: number }

const CFG: Record<string, Cfg> = {
  street: { P: 1.45, rim: '255,120,190', lit: '#ffd890', floor: ['post', 'hydrant', 'bin'], gap: 640, off: 260 },
  diner: { P: 1.4, rim: '255,80,170', lit: '#ffb0d8', floor: ['stool', 'stool'], gap: 430, off: 180 },
  basement: { P: 1.4, rim: '255,180,90', lit: '#ffd070', floor: ['crate', 'pipe'], gap: 560, off: 200, top: ['bulb'], tgap: 640, toff: 380 },
  alley: { P: 1.4, rim: '255,170,90', lit: '#ffc070', floor: ['bin', 'pipe'], gap: 520, off: 220 },
  roof: { P: 1.45, rim: '170,140,255', lit: '#ffd890', floor: ['vent', 'pipe'], gap: 700, off: 300 },
  cinema: { P: 1.4, rim: '255,140,60', lit: '#ffb060', floor: ['seat'], gap: 620, off: 250 },
  quay: { P: 1.45, rim: '255,120,200', lit: '#ffd890', floor: ['bollard', 'post', 'crate'], gap: 600, off: 240 },
  warehouse: { P: 1.4, rim: '255,190,90', lit: '#ffd070', floor: ['girder', 'drum'], gap: 640, off: 260, top: ['chain', 'hlamp'], tgap: 720, toff: 520 },
  stacks: { P: 1.4, rim: '255,140,90', lit: '#ffc070', floor: ['crate', 'bollard'], gap: 560, off: 200 },
  crane: { P: 1.45, rim: '255,170,70', lit: '#ffd070', floor: ['girder', 'rail'], gap: 760, off: 320, top: ['chain'], tgap: 900, toff: 700 },
  ship: { P: 1.4, rim: '255,120,160', lit: '#ffd890', floor: ['rail', 'bollard'], gap: 620, off: 260 },
  coldstore: { P: 1.4, rim: '120,180,255', lit: '#d8f0ff', floor: ['drum', 'pipe'], gap: 620, off: 240, top: ['ice', 'hlamp'], tgap: 560, toff: 300 },
};

const VW = 960, VH = 540;

// ChatGPT prop art (assets/sprites/fgprops), darkened when it was cut so it reads as close to the camera and in shadow.
// Height of each piece in game pixels before the parallax scale.
const H: Record<Kind | Top, number> = {
  post: 480, girder: 620, pipe: 340, chain: 300, hlamp: 250, bulb: 250, ice: 120, hydrant: 82, bin: 96, stool: 112, crate: 112, drum: 108,
  bollard: 78, vent: 122, seat: 104, rail: 98,
};
let NAMES: string[] | null = null;
function frame(k: string) {
  const at = ART.atlas.fgprops; if (!at) return null;
  if (!NAMES) NAMES = (at as any).names || ['post', 'girder', 'pipe', 'chain', 'hlamp', 'bulb', 'ice', 'hydrant', 'bin', 'stool', 'crate', 'drum', 'bollard', 'vent', 'seat', 'rail'];
  const i = NAMES!.indexOf(k); return i < 0 ? null : { img: at.img, f: at.frames[i] as number[] };
}

export class Foreground {
  room = ''; alpha: number[] = []; talpha: number[] = []; sway = 0; t = 0;
  items: { k: Kind; x: number }[] = []; tops: { k: Top; x: number }[] = []; groundY = 0;

  update(dt: number, game: Game) {
    const id = game.room.id, cfg = CFG[id];
    this.t += dt;
    if (id !== this.room) {
      this.room = id; this.items = []; this.tops = []; this.sway = 0;
      if (cfg) {
        const w = game.room.w;
        let i = 0; for (let x = cfg.off || 200; x < w - 120; x += cfg.gap, i++) this.items.push({ k: cfg.floor[i % cfg.floor.length], x: x + ((i * 97) % 90) - 45 });
        if (cfg.top) { let j = 0; for (let x = cfg.toff || 300; x < w - 120; x += cfg.tgap || 700, j++) this.tops.push({ k: cfg.top[j % cfg.top.length], x }); }
        this.groundY = Math.max(...game.room.floors.filter((f) => !f.ladder).map((f) => f.y1));
      }
      this.alpha = this.items.map(() => 1); this.talpha = this.tops.map(() => 1);
    }
    // a slam sets the hanging things swinging; it dies away over a couple of seconds
    this.sway = Math.max(this.sway * Math.exp(-dt * 1.4), Math.min(1, game.quake / 14));
  }

  draw(g: CanvasRenderingContext2D, game: Game, cx: number, cy: number) {
    const cfg = CFG[game.room.id]; if (!cfg || !this.items.length && !this.tops.length || !ART.atlas.fgprops) return;
    const P = cfg.P;
    // fighters' boxes on screen, so anything standing in front of them goes see-through
    const boxes = [...game.heroes.filter((h) => !h.out), ...game.enemies.filter((e) => e.def.boss)].map((a) => [a.x - cx - 50, a.y - cy - a.z - a.height - 10, a.x - cx + 50, a.y - cy + 10]);
    const hide = (x0: number, y0: number, x1: number, y1: number) => boxes.some((b) => b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0);
    const k = 1 / 6;
    const baseY = (this.groundY - 55 - cy - VH / 2) * P + VH / 2;
    g.save(); g.imageSmoothingEnabled = false;
    this.items.forEach((it, i) => {
      const fr = frame(it.k); if (!fr) return;
      const sx = (it.x - cx - VW / 2) * P + VW / 2, h = H[it.k] * P, w = h * fr.f[2] / fr.f[3];
      if (sx < -w || sx > VW + w) return;
      const x0 = sx - w / 2, y0 = baseY - h; if (y0 > VH) return;
      const want = hide(x0, y0, x0 + w, baseY) ? 0.28 : 1;
      this.alpha[i] += (want - this.alpha[i]) * k;
      g.globalAlpha = this.alpha[i]; g.drawImage(fr.img, fr.f[0], fr.f[1], fr.f[2], fr.f[3], x0, y0, w, h);
    });
    this.tops.forEach((it, i) => {
      const fr = frame(it.k); if (!fr) return;
      const sx = (it.x - cx - VW / 2) * P + VW / 2, h = H[it.k] * P, w = h * fr.f[2] / fr.f[3];
      if (sx < -w || sx > VW + w) return;
      const top = it.k === 'ice' ? -8 : -h * 0.35;   // hang from just above the screen
      const want = hide(sx - w / 2, 0, sx + w / 2, top + h) ? 0.3 : 1;
      this.talpha[i] += (want - this.talpha[i]) * k;
      const ang = it.k === 'ice' ? 0 : Math.sin(this.t * 1.3 + i * 2) * 0.02 + this.sway * 0.16 * Math.sin(this.t * 5.5 + i);
      g.globalAlpha = this.talpha[i]; g.save(); g.translate(sx, top); g.rotate(ang);
      g.drawImage(fr.img, fr.f[0], fr.f[1], fr.f[2], fr.f[3], -w / 2, 0, w, h); g.restore();
    });
    g.restore();
  }
}
