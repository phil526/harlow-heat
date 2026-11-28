// THE RIDE: pseudo-3D combat motorbike race between stages.
import { Atlas, drawFrame, drawFrameX } from './sprites';
import { HX } from './defs';
import { ART } from './assets';
import { Pad, blankPad, rumble, touch } from './input';
import * as sfx from './audio';

export const VW = 960, VH = 540;
const RIDERW = 250, SEG = 200, ROADW = 2000, LANES = 3, DRAW = 220, CAMH = 820, FOV = 100, PLAYERZ = SEG * 5.5;
const DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180);
const MAXS = SEG / (1 / 60) * 1.05; // ~ max speed (units/s)
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (a: number, b: number, p: number) => a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5);

interface Seg { i: number; z: number; curve: number; y: number; y2: number; sprites: { k: string; x: number; f: number; s: number }[]; dark: boolean; city: number; finish?: boolean; start?: boolean }

// road atlas: lamp 0, hydrant 1, sign 2, billboard 3, cone 4, rail 5, buildings 6-8. traffic atlas: taxi 0, sedan 1, truck 2, bus 3
// frames in the bike sheets
export const BF = { straight: 0, leanL: 1, leanR: 2, punchL: 3, punchR: 4, kickL: 5, kickR: 6, crash: 7 };
export interface Rider {
  id: number; kind: 'hero' | 'rival'; name: string; atlas: string; frBase: number; frames?: number[]; // rivals: [straight, lean, attack, fall]
  z: number; x: number; speed: number; maxSpeed: number; accel: number; hp: number; maxHp: number;
  act: string; actT: number; actSide: number; crashT: number; out: boolean; hitDone: boolean; place: number;
  weapon: string | null; cpu: boolean; device: string; pad: Pad; slot: number; cash: number; kos: number; finished: boolean; finishT: number;
  aiLane: number; aiCool: number; aggro: number; gang: string; lastHit: Rider | null; flash: number;
  lean: number; crashSide: number;
}
interface Car { z: number; x: number; speed: number; k: string; w: number }

export class Ride {
  sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  segs: Seg[] = []; len = 0; riders: Rider[] = []; heroes: Rider[] = []; cars: Car[] = [];
  camZ = 0; camX = 0; t = 0; state: 'intro' | 'count' | 'race' | 'done' = 'intro'; countT = 0; introT = 0;
  result = ''; resultT = 0; banner = ''; bannerT = 0; shake = 0; skyOff = 0; fade = 1;
  finishOrder: Rider[] = []; onDone: () => void = () => {};
  constructor(heroes: { hero: 'brick' | 'kat'; device: string; score?: number }[]) {
    this.build();
    heroes.forEach((h, i) => {
      const r = this.mkRider('hero', h.hero === 'kat' ? 'KAT' : 'BRICK', 'bike_' + h.hero, 0);
      r.slot = i; r.device = h.device; r.cpu = h.device === 'cpu'; r.cash = h.score || 0;
      r.maxSpeed = h.hero === 'kat' ? MAXS * 1.0 : MAXS * 0.95; r.accel = h.hero === 'kat' ? MAXS / 4.2 : MAXS / 5; r.maxHp = r.hp = h.hero === 'brick' ? 120 : 100;
      r.x = i === 0 ? -0.35 : 0.35; r.z = SEG * 6; this.heroes.push(r); this.riders.push(r);
    });
    const gangs: [string, number, string][] = [['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['RUSTY', 2, 'RUST DOGS'], ['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['OFFICER', 3, 'HARLOW PD']];
    const n = 8 - this.heroes.length;
    for (let i = 0; i < n; i++) {
      const [nm, t, gang] = gangs[i % gangs.length];
      const r = this.mkRider('rival', nm, 'rivals', t * 4); r.gang = gang;
      r.z = SEG * (8 + (i % 4) * 4 + Math.floor(i / 4) * 2); r.x = [-0.6, 0, 0.6, -0.3, 0.3, 0.7][i % 6];
      r.maxSpeed = MAXS * rnd(0.86, 0.97); r.accel = MAXS / rnd(4, 6); r.hp = r.maxHp = t === 3 ? 70 : 50; r.aggro = rnd(0.5, 1);
      r.weapon = t === 0 ? 'chain' : t === 2 ? 'wrench' : t === 3 ? 'baton' : null;
      this.riders.push(r);
    }
    for (let z = SEG * 40; z < this.len - SEG * 60; z += SEG * rnd(22, 40)) this.spawnCar(z);
  }
  mkRider(kind: 'hero' | 'rival', name: string, atlas: string, frBase: number): Rider {
    return { id: Math.random(), kind, name, atlas, frBase, z: 0, x: 0, speed: 0, maxSpeed: MAXS, accel: MAXS / 5, hp: 100, maxHp: 100, act: 'ride', actT: 0, actSide: 1, crashT: 0, out: false, hitDone: false, place: 0,
      weapon: null, cpu: true, device: '', pad: blankPad(), slot: -1, cash: 0, kos: 0, finished: false, finishT: 0, aiLane: rnd(-0.7, 0.7), aiCool: rnd(1, 3), aggro: 1, gang: '', lastHit: null, flash: 0, lean: 0, crashSide: 1 };
  }
  spawnCar(z: number) {
    const kinds: [string, number][] = [['taxi', 720], ['sedan', 700], ['truck', 900], ['bus', 980], ['taxi', 720]];
    const [k, w] = kinds[Math.floor(rnd(0, kinds.length))];
    this.cars.push({ z, x: [-0.66, 0, 0.66][Math.floor(rnd(0, 3))], speed: MAXS * rnd(0.25, 0.45), k, w });
  }

  // ---------- track ----------
  build() {
    const add = (enter: number, hold: number, leave: number, curve: number, hill: number, city: number) => {
      const startY = this.segs.length ? this.segs[this.segs.length - 1].y2 : 0, endY = startY + hill * SEG, total = enter + hold + leave;
      for (let n = 0; n < total; n++) {
        const curveV = n < enter ? ease(0, curve, n / enter) : n < enter + hold ? curve : ease(curve, 0, (n - enter - hold) / leave);
        const i = this.segs.length; const y = this.segs.length ? this.segs[i - 1].y2 : 0;
        this.segs.push({ i, z: i * SEG, curve: curveV, y, y2: ease(startY, endY, (n + 1) / total), sprites: [], dark: Math.floor(i / 3) % 2 === 0, city });
      }
    };
    // city: 0 Southside streets, 1 the river bridge, 2 docks road. ~5000 segments = about 1m40s flat out
    let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    add(10, 40, 10, 0, 0, 0);
    const plan: [number, number][] = [[0, 2100], [1, 1000], [2, 1900]];
    for (const [city, n] of plan) {
      const target = this.segs.length + n;
      while (this.segs.length < target) {
        const k = R(); const len = 20 + Math.floor(R() * 40);
        const curve = city === 1 ? (k < 0.5 ? 0 : (R() - 0.5) * 3) : k < 0.3 ? 0 : (R() < 0.5 ? -1 : 1) * (1.5 + R() * 3.5);
        const hill = city === 1 ? (R() - 0.3) * 30 : (R() - 0.5) * 70;
        add(len, len + Math.floor(R() * 60), len, curve, hill, city);
      }
    }
    add(20, 120, 20, 0, 0, 2);
    this.len = this.segs.length * SEG;
    this.segs[6].start = true;
    const fin = this.segs.length - 40; for (let i = fin; i < fin + 2; i++) this.segs[i].finish = true;
    // roadside dressing
    for (const s of this.segs) {
      if (s.i % 8 === 0) { s.sprites.push({ k: 'lamp', x: -1.25, f: 0, s: 1 }); s.sprites.push({ k: 'lamp', x: 1.25, f: 0, s: -1 }); }
      if (s.city === 1) { if (s.i % 4 === 2) { s.sprites.push({ k: 'rail', x: -1.15, f: 5, s: 1 }); s.sprites.push({ k: 'rail', x: 1.15, f: 5, s: -1 }); } continue; }
      if (s.i % 23 === 5) s.sprites.push({ k: 'sign', x: s.i % 2 ? -1.9 : 1.9, f: 2, s: 1 });
      if (s.i % 31 === 11) s.sprites.push({ k: 'board', x: s.i % 3 ? 2.3 : -2.3, f: 3, s: 1 });
      if (s.i % 17 === 3) s.sprites.push({ k: 'hydrant', x: s.i % 2 ? 1.15 : -1.15, f: 1, s: 1 });
      if (s.i % 6 === 1) { s.sprites.push({ k: 'bldg', x: -2.6 - (s.i % 4) * 0.15, f: 6 + (s.i % 3), s: 1 }); s.sprites.push({ k: 'bldg', x: 2.6 + (s.i % 5) * 0.12, f: 6 + ((s.i + 1) % 3), s: -1 }); }
      if (s.city === 0 && s.i > 60 && s.i % 97 === 40) { s.sprites.push({ k: 'cone', x: -0.25, f: 4, s: 1 }); s.sprites.push({ k: 'cone', x: 0.05, f: 4, s: 1 }); }
    }
  }
  engineLevel() { if (this.state === 'intro') return 0.1; const me = this.heroes.find((h) => !h.cpu) || this.heroes[0]; return me.act === 'crash' ? 0.15 : 0.15 + 0.85 * me.speed / MAXS; }
  seg(z: number) { const n = this.segs.length; return this.segs[((Math.floor(z / SEG) % n) + n) % n]; }

  // ---------- update ----------
  update(dt: number, pads: Record<string, Pad>) {
    this.t += dt; if (this.bannerT > 0) this.bannerT -= dt;
    for (const p of this.sparks) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; }
    this.sparks = this.sparks.filter((p) => p.t < p.life); if (this.shake > 0) this.shake -= dt * 20;
    if (this.fade > 0 && this.state !== 'done') this.fade = Math.max(0, this.fade - dt * 1.5);
    for (const h of this.heroes) if (!h.cpu) h.pad = pads[h.device] || blankPad();
    if (this.state === 'intro') { this.introT += dt; if (this.introT > 2.6 || (this.introT > 0.8 && this.heroes.some((h) => !h.cpu && (h.pad.attackP || h.pad.startP)))) { this.state = 'count'; this.countT = 2.99; sfx.play('beep'); } }
    else if (this.state === 'count') { const was = Math.ceil(this.countT); this.countT -= dt; if (Math.ceil(this.countT) !== was && this.countT > 0) sfx.play('beep'); if (this.countT <= 0) { this.state = 'race'; sfx.play('go'); sfx.say('a_go', 2); this.banner = 'GO!'; this.bannerT = 1; } }
    const racing = this.state === 'race' || this.state === 'done';
    for (const r of this.riders) this.updateRider(r, dt, racing);
    for (const c of this.cars) { c.z += c.speed * dt; if (c.z > this.len) c.z -= this.len; }
    this.combat();
    // places
    const order = [...this.riders].sort((a, b) => (b.finished ? 1e9 - b.finishT * 1000 : b.z) - (a.finished ? 1e9 - a.finishT * 1000 : a.z));
    order.forEach((r, i) => (r.place = i + 1));
    // camera: behind the rear-most human hero (both stay on screen)
    const hs = this.heroes.filter((h) => !h.cpu); const ref = hs.length ? hs : this.heroes;
    const rear = ref.reduce((a, b) => (a.z < b.z ? a : b));
    const front = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
    if (front.z - rear.z > SEG * 24) front.speed = Math.min(front.speed, rear.speed); // keep the pair together
    this.camZ = rear.z - PLAYERZ; this.camX += ((ref.reduce((s, h) => s + h.x, 0) / ref.length) * ROADW * 0.75 - this.camX) * Math.min(1, dt * 4);
    if (this.state === 'race' && this.heroes.filter((h) => !h.cpu).every((h) => h.finished)) { this.state = 'done'; this.resultT = 0; this.onDone(); }
    if (this.state === 'done') this.resultT += dt;
    this.skyOff += this.seg(this.camZ + SEG * 4).curve * rear.speed / MAXS * dt * 0.02;
  }
  updateRider(r: Rider, dt: number, racing: boolean) {
    r.actT += dt; if (r.flash > 0) r.flash -= dt;
    if (r.out) { r.speed = Math.max(0, r.speed - MAXS * dt); r.z += r.speed * dt; return; }
    if (r.act === 'crash') {
      r.speed = Math.max(0, r.speed - MAXS * 1.4 * dt); r.z += r.speed * dt; r.crashT -= dt;
      if (r.crashT <= 0) { if (r.kind === 'rival' && r.hp <= 0) { r.out = true; return; } r.act = 'ride'; r.x = clamp(r.x, -0.8, 0.8); if (r.kind === 'hero') { r.hp = Math.max(r.hp, r.maxHp * 0.6); r.flash = 2; } }
      return;
    }
    let gas = false, brake = false, steer = 0, punch = false, kick = false;
    if (r.kind === 'hero' && !r.cpu) {
      const p = r.pad; steer = p.x; gas = p.jump || (touch.active && r.device === 'touch' && !(p.y > 0.5)); brake = p.y > 0.5; punch = p.attackP; kick = p.specialP;
      if (r.finished) { gas = false; brake = true; }
    } else {
      // AI: hold a lane, dodge cars, pick fights
      gas = true; r.aiCool -= dt;
      const ahead = this.cars.find((c) => c.z > r.z && c.z - r.z < SEG * 8 && Math.abs(c.x - r.x) < 0.45);
      if (ahead) r.aiLane = ahead.x > 0 ? ahead.x - 0.75 : ahead.x + 0.75;
      const foes = this.riders.filter((o) => o !== r && !o.out && o.act !== 'crash' && (r.kind === 'hero' ? o.kind === 'rival' : o.kind === 'hero') && Math.abs(o.z - r.z) < SEG * 1.2);
      const near = foes.sort((a, b) => Math.abs(a.z - r.z) - Math.abs(b.z - r.z))[0];
      if (near && this.state === 'race') {
        r.aiLane = near.x + (r.x < near.x ? -0.32 : 0.32);
        if (Math.abs(near.x - r.x) < 0.5 && r.aiCool <= 0 && r.act === 'ride') { (Math.random() < 0.6 ? (punch = true) : (kick = true)); r.aiCool = rnd(0.8, 2.2) / r.aggro; }
        // match the target's speed while fighting
        if (r.z > near.z + SEG * 0.3) gas = false;
      } else if (r.kind === 'rival') {
        const lead = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
        if (r.z > lead.z + SEG * 30) gas = Math.random() < 0.5; // rubber band
      } else {
        const leader = this.heroes.find((h) => !h.cpu);
        if (leader && r.z > leader.z + SEG * 6) gas = false;
      }
      steer = clamp((r.aiLane - r.x) * 4, -1, 1);
      if (r.kind === 'rival' && r.z < this.camZ - SEG * 6) gas = true;
    }
    if (!racing) { gas = false; steer = 0; punch = kick = false; }
    const sg = this.seg(r.z);
    const top = r.maxSpeed * (r.kind === 'rival' && r.z < this.camZ ? 1.15 : 1);
    if (gas) r.speed += r.accel * dt; else if (brake) r.speed -= MAXS * 1.2 * dt; else r.speed -= MAXS * 0.25 * dt;
    const offroad = Math.abs(r.x) > 1.0;
    if (offroad && r.speed > MAXS * 0.35) r.speed -= MAXS * 0.9 * dt;
    r.speed = clamp(r.speed, 0, top);
    const sp = r.speed / MAXS;
    r.lean += ((r.kind === 'hero' ? steer : clamp(steer - sg.curve * 0.3, -1, 1)) - r.lean) * Math.min(1, dt * 7);
    r.x += steer * dt * 1.6 * Math.max(0.25, sp);
    r.x -= sg.curve * sp * sp * dt * 0.38; // centrifugal
    r.x = clamp(r.x, -1.9, 1.9);
    const before = r.z; r.z += r.speed * dt;
    if (r.z >= this.len - SEG * 2) r.z = this.len - SEG * 2;
    // finish line
    const fz = this.segs.findIndex((s) => s.finish) * SEG;
    if (!r.finished && before < fz && r.z >= fz && racing) { r.finished = true; r.finishT = this.t; if (r.kind === 'hero' && !r.cpu) { sfx.play('confirm'); sfx.say('a_finish', 3); this.banner = r.place === 1 ? '1ST PLACE!' : `${r.place}${['ST', 'ND', 'RD'][r.place - 1] || 'TH'} PLACE`; this.bannerT = 2.5; r.cash += [5000, 3000, 2000, 1000][r.place - 1] || 500; } }
    // actions
    if (r.act !== 'ride' && r.actT > 0.32) r.act = 'ride';
    if (r.act === 'ride' && (punch || kick)) {
      const foe = this.riders.filter((o) => o !== r && !o.out && o.act !== 'crash' && o.kind !== r.kind && Math.abs(o.z - r.z) < SEG * 0.9).sort((a, b) => Math.abs(a.x - r.x) - Math.abs(b.x - r.x))[0];
      r.actSide = foe ? (foe.x < r.x ? -1 : 1) : (steer < 0 ? -1 : 1);
      r.act = kick ? 'kick' : 'punch'; r.actT = 0; r.hitDone = false; sfx.play('swing');
    }
    // traffic & roadside crashes
    if (r.act !== 'crash' && racing) {
      for (const c of this.cars) {
        const dz = c.z - r.z;
        if (dz > -SEG * 0.3 && dz < SEG * 0.6 && Math.abs(c.x - r.x) < (c.w / ROADW) * 0.42 && r.speed > c.speed) {
          if (r.speed > MAXS * 0.4) { this.crash(r, 18); r.x += c.x > r.x ? -0.3 : 0.3; } else { r.speed = c.speed * 0.8; }
          break;
        }
      }
      if (offroad && r.speed > MAXS * 0.3) for (const s of sg.sprites) if (Math.abs(s.x - r.x) < 0.22 && ['lamp', 'sign', 'hydrant', 'cone'].includes(s.k)) { this.crash(r, 14); break; }
    }
  }
  crash(r: Rider, dmg: number) {
    if (r.act === 'crash') return;
    r.act = 'crash'; r.crashT = r.kind === 'hero' ? 2.1 : 1.4; r.crashSide = Math.random() < 0.5 ? -1 : 1; r.hp = Math.max(0, r.hp - dmg); r.flash = 0;
    if (r.kind === 'hero') { this.shake = 8; sfx.play('crash'); rumble(r.device, 1, 300); } else { sfx.play('hitHeavy'); }
  }
  combat() {
    for (const r of this.riders) {
      if ((r.act !== 'punch' && r.act !== 'kick') || r.hitDone || r.actT < 0.1) continue;
      r.hitDone = true;
      const reach = r.act === 'kick' ? 0.55 : r.weapon ? 0.6 : 0.42;
      const foe = this.riders.find((o) => o !== r && !o.out && o.act !== 'crash' && o.kind !== r.kind && Math.abs(o.z - r.z) < SEG * 0.9 && (o.x - r.x) * r.actSide > 0 && Math.abs(o.x - r.x) < reach);
      if (!foe) continue;
      const dmg = (r.act === 'kick' ? 12 : 8) + (r.weapon ? 6 : 0);
      foe.hp -= dmg; foe.flash = 0.15; foe.x += r.actSide * (r.act === 'kick' ? 0.28 : 0.15); foe.lastHit = r;
      sfx.play(r.act === 'kick' ? 'hitHeavy' : 'hit');
      if (r.kind === 'hero') { r.cash += dmg * 10; rumble(r.device, 0.5, 90); }
      // steal the weapon on a kick
      if (r.act === 'kick' && foe.weapon && r.kind === 'hero' && !r.weapon && Math.random() < 0.5) { r.weapon = foe.weapon; foe.weapon = null; this.banner = 'GOT A ' + r.weapon.toUpperCase() + '!'; this.bannerT = 1.2; sfx.play('pickup'); }
      if (foe.hp <= 0) { this.crash(foe, 0); if (r.kind === 'hero') { r.kos++; r.cash += 1000; } foe.speed *= 0.3; }
      else if (foe.kind === 'hero') { foe.speed *= 0.92; if (foe.hp <= 0) this.crash(foe, 0); if (foe.hp < 0) foe.hp = 0; }
      if (foe.kind === 'hero' && foe.hp <= 0) { this.crash(foe, 0); foe.hp = 0; }
    }
  }

  // ---------- draw ----------
  draw(g: CanvasRenderingContext2D) {
    const W = VW, H = VH;
    const ox = this.shake > 0 ? rnd(-1, 1) * this.shake : 0;
    g.save(); g.translate(ox, 0);
    // sky + skyline
    const sky = g.createLinearGradient(0, 0, 0, H * 0.6); sky.addColorStop(0, '#1b0b3a'); sky.addColorStop(0.55, '#7a2a7a'); sky.addColorStop(1, '#ff8a4a');
    g.fillStyle = sky; g.fillRect(-20, 0, W + 40, H);
    const sk = ART.bg.skyline;
    const introLift = this.state === 'intro' ? Math.max(0, 1 - this.introT / 2.6) : 0;
    const camH = CAMH + introLift * 5200;
    if (sk) {
      const sh = H * 0.5, sw = sk.width * (sh / sk.height); const off = ((this.skyOff * 2000) % sw + sw) % sw;
      for (let x = -off - sw; x < W + sw; x += sw) g.drawImage(sk, Math.floor(x), introLift * 140, Math.ceil(sw) + 1, sh);
    }
    const base = this.seg(this.camZ), basePct = (this.camZ % SEG) / SEG;
    const playerSeg = this.seg(this.camZ + PLAYERZ);
    const camY = camH + ease(playerSeg.y, playerSeg.y2, ((this.camZ + PLAYERZ) % SEG) / SEG);
    let x = 0, dx = -(base.curve * basePct); let maxy = H;
    const proj: { sx1: number; sy1: number; w1: number; sx2: number; sy2: number; w2: number; sc1: number; sc2: number; clip: number; seg: Seg; looped: number }[] = [];
    const n = this.segs.length;
    for (let i = 0; i < DRAW; i++) {
      const s = this.segs[(base.i + i) % n]; const looped = s.i < base.i ? this.len : 0;
      const z1 = s.z + looped - this.camZ, z2 = z1 + SEG;
      const cx1 = -this.camX - x, cx2 = -this.camX - x - dx;
      x += dx; dx += s.curve;
      if (z1 <= 1) { continue; }
      const sc1 = DEPTH / z1, sc2 = DEPTH / z2;
      const sx1 = W / 2 + sc1 * cx1 * W / 2, sy1 = H / 2 - sc1 * (s.y - camY) * H / 2, w1 = sc1 * ROADW * W / 2;
      const sx2 = W / 2 + sc2 * cx2 * W / 2, sy2 = H / 2 - sc2 * (s.y2 - camY) * H / 2, w2 = sc2 * ROADW * W / 2;
      proj.push({ sx1, sy1, w1, sx2, sy2, w2, sc1, sc2, clip: maxy, seg: s, looped });
      if (sy2 >= maxy || sy2 >= sy1) continue;
      this.drawSeg(g, s, sx1, sy1, w1, sx2, sy2, w2);
      maxy = sy2;
    }
    // sprites back to front
    const carsAt = new Map<number, Car[]>(); for (const c of this.cars) { const i = this.seg(c.z).i; const l = carsAt.get(i); if (l) l.push(c); else carsAt.set(i, [c]); }
    for (let i = proj.length - 1; i >= 0; i--) {
      const p = proj[i]; const s = p.seg;
      for (const sp of s.sprites) this.drawSprite(g, 'road', sp.f, p.sx1 + p.sc1 * sp.x * ROADW * W / 2, p.sy1, p.sc1, sp.k === 'bldg' ? 2600 : sp.k === 'board' ? 1500 : sp.k === 'lamp' ? 700 : sp.k === 'sign' ? 900 : sp.k === 'rail' ? 650 : 320, p.clip, sp.s < 0);
      for (const c of carsAt.get(s.i) || []) { const pc = (c.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc; const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * c.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc; this.drawSprite(g, 'traffic', ({ taxi: 0, sedan: 1, truck: 2, bus: 3 } as any)[c.k], sx, sy, sc, c.w, p.clip, false); }
      for (const r of this.riders) {
        if (this.seg(r.z).i !== s.i || r.out && r.speed <= 0 && r.z < this.camZ) continue;
        const pc = (r.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc;
        const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * r.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc;
        this.drawRider(g, r, sx, sy, sc, p.clip);
      }
    }
    // sparks scraping off the tarmac
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) { const k = p.t / p.life; g.strokeStyle = k < 0.4 ? '#fff6c0' : '#ffaa30'; g.globalAlpha = 1 - k; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); g.stroke(); }
    g.restore();
    g.restore();
    this.drawHUD(g);
  }
  drawSeg(g: CanvasRenderingContext2D, s: Seg, x1: number, y1: number, w1: number, x2: number, y2: number, w2: number) {
    const W = VW;
    const side = s.city === 1 ? (s.dark ? '#2a2440' : '#332c4c') : s.city === 2 ? (s.dark ? '#3a3230' : '#463c38') : (s.dark ? '#4a3a52' : '#56465e');
    g.fillStyle = side; g.fillRect(0, y2, W, y1 - y2 + 1);
    const quad = (ax: number, aw: number, bx: number, bw: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(ax - aw, y1); g.lineTo(ax + aw, y1); g.lineTo(bx + bw, y2); g.lineTo(bx - bw, y2); g.closePath(); g.fill(); };
    const r1 = w1 / 6, r2 = w2 / 6;
    quad(x1, w1 + r1, x2, w2 + r2, s.finish ? '#fff' : s.dark ? '#c8c0d0' : '#6a5a78'); // kerb
    quad(x1, w1, x2, w2, s.start || s.finish ? (Math.floor(s.i) % 2 ? '#eee' : '#222') : s.dark ? '#3c3848' : '#433f50');
    if (!s.dark && !s.finish) {
      const l1 = w1 / 40, l2 = w2 / 40;
      for (let k = 1; k < LANES; k++) { const f = -1 + (2 * k) / LANES; quad(x1 + w1 * f, l1, x2 + w2 * f, l2, '#d8d0b0'); }
    }
    if (s.city === 1 && s.i % 4 < 2) { g.fillStyle = '#1a1430'; g.fillRect(0, y2, Math.max(0, x2 - w2 * 1.9), y1 - y2 + 1); g.fillRect(x2 + w2 * 1.9, y2, W, y1 - y2 + 1); }
  }
  drawSprite(g: CanvasRenderingContext2D, atlasK: string, f: number, sx: number, sy: number, sc: number, worldW: number, clip: number, flip: boolean) {
    const a: Atlas = ART.atlas[atlasK]; if (!a) return; const fr = a.frames[f]; if (!fr) return;
    const destW = worldW * sc * VW / 2; const k = destW / fr[2]; if (k < 0.02 || sy - fr[3] * k > clip) return;
    if (sy > clip) { g.save(); g.beginPath(); g.rect(0, 0, VW, clip); g.clip(); drawFrame(g, a, f, sx, sy, flip, k); g.restore(); }
    else drawFrame(g, a, f, sx, sy, flip, k);
  }
  drawRider(g: CanvasRenderingContext2D, r: Rider, sx: number, sy: number, sc: number, clip: number) {
    let f: number, flip = false;
    if (r.kind === 'hero') {
      f = BF.straight;
      const steer = r.cpu ? 0 : r.pad.x;
      if (r.act === 'crash') f = BF.crash;
      else if (r.act === 'punch') f = r.actSide < 0 ? BF.punchL : BF.punchR;
      else if (r.act === 'kick') f = r.actSide < 0 ? BF.kickL : BF.kickR;
      else if (steer < -0.3) f = BF.leanL; else if (steer > 0.3) f = BF.leanR;
    } else {
      f = r.frBase + (r.act === 'crash' || r.out ? 3 : r.act === 'punch' || r.act === 'kick' ? 2 : Math.abs(this.seg(r.z).curve) > 1 ? 1 : 0);
      flip = r.act === 'punch' || r.act === 'kick' ? r.actSide < 0 : this.seg(r.z).curve < -1;
    }
    if (r.flash > 0 && r.kind === 'hero' && Math.floor(this.t * 16) % 2) return;
    const a = ART.atlas[r.atlas]; if (!a) return;
    const k = (RIDERW * 1.9 * sc * VW / 2) / a.frames[0][3];
    const unit = RIDERW * sc * VW / 2, spd = r.speed / MAXS;
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(sx, sy, RIDERW * 0.36 * sc * VW / 2, RIDERW * 0.07 * sc * VW / 2, 0, 0, Math.PI * 2); g.fill();
    if (sy - a.frames[f][3] * k > clip) return;
    const spark = (n: number, dir: number) => { for (let i = 0; i < n; i++) this.sparks.push({ x: sx + rnd(-0.15, 0.15) * unit, y: sy - rnd(0, 0.05) * unit, vx: dir * rnd(60, 260) + rnd(-60, 60), vy: -rnd(120, 380), t: 0, life: rnd(0.2, 0.45) }); };
    if (r.act === 'crash') {
      const ct = (r.kind === 'hero' ? 2.1 : 1.4) - r.crashT; const side = r.crashSide;
      const heroA = r.kind === 'hero' ? ART.atlas[r.atlas === 'bike_kat' ? 'kat' : 'brick'] : null;
      if (ct < 0.9 && Math.random() < 0.8) spark(2, -side);
      if (!heroA || heroA.frames.length < HX.count || ct < 0.3) { drawFrameX(g, a, f, sx + side * ct * unit * 0.3, sy, flip, k, k, side * Math.min(ct, 0.3) * 0.5); return; }
      // the bike lies where it fell; the rider tumbles up the road, gets up and runs back
      const bikeX = sx + side * 0.09 * unit, fh = a.frames[f][3] * k;
      g.save(); g.beginPath(); g.rect(0, sy - fh * 0.42, VW, fh); g.clip(); drawFrameX(g, a, f, bikeX, sy, flip, k, k, side * 0.15); g.restore();
      const hk = (RIDERW * 1.1 * sc * VW / 2) / heroA.frames[0][3];
      const far = 1.25 * unit;
      if (ct < 1.0) { const p = (ct - 0.3) / 0.7; drawFrameX(g, heroA, p < 0.75 ? HX.tumble : HX.bounce, sx + side * far * Math.min(1, p * 1.1), sy - Math.sin(Math.min(1, p) * Math.PI) * unit * 0.7 - unit * 0.15 * (1 - p), side < 0, hk, hk, p < 0.75 ? side * p * 9 : 0, 1, heroA.frames[HX.tumble][3] * hk * 0.4); }
      else if (ct < 1.35) drawFrameX(g, heroA, ct < 1.18 ? HX.knee : HX.rise, sx + side * far, sy, side > 0, hk, hk, 0);
      else if (ct < 1.85) { const p = (ct - 1.35) / 0.5; drawFrameX(g, heroA, HX.walk[Math.floor(ct * 16) % 8], sx + side * far * (1 - p * 0.85), sy - Math.abs(Math.sin(ct * 16)) * unit * 0.03, side > 0, hk, hk, -side * 0.12); }
      else drawFrameX(g, heroA, HX.crouch, sx + side * far * 0.15 * (1 - (ct - 1.85) / 0.25), sy - unit * 0.25 * Math.sin((ct - 1.85) / 0.25 * Math.PI), side > 0, hk, hk, 0);
      return;
    }
    // engine shake, lean blend, sparks on hard leans
    const shakeY = Math.sin(this.t * 70 + r.id * 10) * (0.4 + spd) * unit * 0.012;
    const rot = r.lean * 0.13;
    if (Math.abs(r.lean) > 0.85 && spd > 0.75 && Math.random() < 0.35) spark(1, -Math.sign(r.lean));
    drawFrameX(g, a, f, sx, sy + shakeY, flip, k, k, rot);
    // spinning tyre tread on the straight-on frames
    if (r.kind === 'hero' && (f === BF.straight || f >= BF.punchL) && spd > 0.05 && Math.abs(rot) < 0.04) {
      const tw = unit * 0.16, th = unit * 0.3, ty = sy + shakeY - th;
      g.save(); g.beginPath(); g.rect(sx - tw / 2, ty, tw, th); g.clip(); g.fillStyle = 'rgba(10,8,20,0.45)';
      const off = (this.t * (6 + spd * 30)) % 1;
      for (let i = -1; i < 4; i++) g.fillRect(sx - tw / 2, ty + (i + off) * th / 3.5, tw, th * 0.07);
      g.restore();
    }
    if (r.kind === 'rival' && r.flash > 0) { g.globalAlpha = 0.6; g.fillStyle = '#fff'; g.beginPath(); g.arc(sx, sy - RIDERW * 0.6 * sc * VW / 2, RIDERW * 0.14 * sc * VW / 2, 0, 7); g.fill(); g.globalAlpha = 1; }
  }
  drawHUD(g: CanvasRenderingContext2D) {
    const FONT = '"Press Start 2P", monospace';
    const text = (s: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'center') => { g.font = `${size}px ${FONT}`; g.textAlign = align; g.lineWidth = Math.max(3, size / 3); g.strokeStyle = '#1a0d2a'; g.lineJoin = 'round'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
    this.heroes.forEach((h, i) => {
      const x = i === 0 ? 16 : VW - 16 - 300;
      const r = ART.faceRects[h.atlas === 'bike_kat' ? 'kat' : 'brick'];
      if (r) { g.fillStyle = '#1a0d2a'; g.fillRect(x - 2, 10, 52, 52); g.drawImage(ART.faces, r[0], r[1], r[2], r[3], x, 12, 48, 48); }
      text(`${i ? 'P2' : 'P1'} ${h.name}${h.cpu ? ' (CPU)' : ''}`, x + 58, 26, 11, i ? '#ff6a7a' : '#5ab4ff', 'left');
      g.fillStyle = '#1a0d2a'; g.fillRect(x + 55, 33, 236, 14); g.fillStyle = '#c0182a'; g.fillRect(x + 58, 36, 230, 8); g.fillStyle = '#ffe14a'; g.fillRect(x + 58, 36, 230 * h.hp / h.maxHp, 8);
      text(`$${String(h.cash).padStart(6, '0')}${h.weapon ? '  ' + h.weapon.toUpperCase() : ''}`, x + 58, 62, 9, '#9dff7a', 'left');
    });
    const me = this.heroes.find((h) => !h.cpu) || this.heroes[0];
    // speedo + place
    const mph = Math.round(me.speed / MAXS * 150);
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(16, VH - 66, 170, 52); text(String(mph), 120, VH - 26, 22, '#ffe14a', 'right'); text('MPH', 170, VH - 26, 9, '#fff', 'right');
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(VW - 186, VH - 66, 170, 52); text(`${me.place}/${this.riders.length}`, VW - 100, VH - 26, 22, '#ffe14a'); text('POS', VW - 160, VH - 46, 8, '#fff');
    // progress bar
    const fz = this.segs.findIndex((s) => s.finish) * SEG; const bx = VW / 2 - 220, by = VH - 34;
    g.fillStyle = '#1a0d2a'; g.fillRect(bx - 3, by - 3, 446, 12); g.fillStyle = '#4a3a6a'; g.fillRect(bx, by, 440, 6);
    for (const r of this.riders) { const p = clamp(r.z / fz, 0, 1); g.fillStyle = r.kind === 'hero' ? (r.atlas === 'bike_kat' ? '#ff3a4a' : '#9db64a') : '#d8d0e8'; g.fillRect(bx + p * 440 - 3, by - (r.kind === 'hero' ? 7 : 3), 6, r.kind === 'hero' ? 14 : 8); }
    text('RIVERTOWN', bx + 440, by - 8, 7, '#fff', 'right'); text(`${Math.max(0, (fz - me.z) / fz * 4.6).toFixed(1)} MI`, VW / 2, VH - 44, 9, '#fff');
    if (this.state === 'intro') { g.fillStyle = 'rgba(10,4,25,0.55)'; g.fillRect(0, VH / 2 - 70, VW, 110); text('THE RIDE', VW / 2, VH / 2 - 26, 30, '#ff7a20'); text('SOUTHSIDE TO RIVERTOWN', VW / 2, VH / 2 + 14, 14, '#ffe14a'); }
    if (this.state === 'count') text(String(Math.ceil(this.countT)), VW / 2, VH / 2, 48, '#ffe14a');
    if (this.bannerT > 0) text(this.banner, VW / 2, VH / 2 - 60, 26, '#ffe14a');
    if (this.state === 'race' && this.t < 30 && this.introT >= 0) text(touch.active ? 'STICK STEER · HIT PUNCH · SPECIAL KICK · PULL DOWN BRAKE' : 'HOLD JUMP = GAS · ATTACK = PUNCH · SPECIAL = KICK · DOWN = BRAKE', VW / 2, 96, 9, '#e8e0ff');
    if (this.state === 'done' && this.resultT > 1.5) {
      g.fillStyle = `rgba(10,4,25,${Math.min(0.8, this.resultT - 1.5)})`; g.fillRect(0, 0, VW, VH);
      text('RIDE COMPLETE', VW / 2, 140, 30, '#ffe14a');
      this.heroes.forEach((h, i) => text(`${h.name}  ${h.place}${['ST', 'ND', 'RD'][h.place - 1] || 'TH'} PLACE  ·  RIVALS FLOORED ${h.kos}  ·  $${h.cash}`, VW / 2, 220 + i * 36, 12, i ? '#ff6a7a' : '#5ab4ff'));
      text('NEXT: STAGE 2  RIVERTOWN DOCKS', VW / 2, 330, 14, '#ff9ad0');
      text('TO BE CONTINUED...', VW / 2, 380, 14, '#c9bde8');
      if (this.resultT > 5) text('PRESS ATTACK', VW / 2, 460, 12, Math.floor(this.t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
    }
    if (this.fade > 0) { g.fillStyle = `rgba(0,0,0,${this.fade})`; g.fillRect(0, 0, VW, VH); }
  }
}
