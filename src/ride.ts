import { S } from './settings';
// THE RIDE: pseudo-3D combat motorbike race between stages.
import { Atlas, drawFrame, drawFrameX } from './sprites';
import { HX } from './defs';
import { ART } from './assets';
import { Pad, blankPad, rumble, touch } from './input';
import * as sfx from './audio';

export const VW = 960, VH = 540;
const RIDERW = 250, SEG = 200, ROADW = 2000, LANES = 3, DRAW = 220, CAMH = 820, FOV = 100, PLAYERZ = SEG * 5.5;
const DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180);
const BASE = SEG / (1 / 60) * 1.05; // the old top speed: about one segment a frame
const MAXS = BASE * 1.32;          // top speed (units/s), a third quicker than the first version
const TICK = 0.55;                 // seconds per number in the 3-2-1 countdown
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (a: number, b: number, p: number) => a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5);

interface Seg { i: number; z: number; curve: number; y: number; y2: number; sprites: { k: string; x: number; f: number; s: number }[]; dark: boolean; city: number; finish?: boolean; start?: boolean;
  // scenery and hazards (stage 3)
  tunnel?: boolean; portal?: boolean; overpass?: boolean; arch?: string; crowd?: boolean; oil?: number; cross?: boolean; block?: number; barrel?: number; mark?: { name: string; side: number; col: string; neon: string }; shortcut?: boolean; scArrow?: boolean }
const G = 9000 * 1.32;                      // gravity for jumps (world units / s^2)
const TAUNTS: Record<string, string[]> = { JACKAL: ['EAT MY DUST!', 'NICE BIKE. MINE NOW.'], SAINT: ['TOO SLOW, SUGAR!', 'CATCH ME!'], RUSTY: ["YOU'RE SCRAP!", 'MOVE IT!'], OFFICER: ['PULL OVER!', 'LICENCE AND REGISTRATION!'], KAT: ['SEE YA!', 'TOO EASY!'], BRICK: ['OUTTA MY ROAD!', 'LATER!'] };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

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
  // stage 3: jumps, wobble, tuck, oil, shortcut, celebration, taunts, last screen position
  ay: number; vAir: number; air: number; inAir: boolean; airT: number; wob: number; tuckT: number; oilT: number; alley: number; usedShortcut: boolean;
  celebrate: number; wheelie: number; bubble: { text: string; t: number } | null; tauntCool: number; sx: number; sy: number; unit: number;
}
interface Car { z: number; x: number; speed: number; k: string; w: number }

export class Ride {
  sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  segs: Seg[] = []; len = 0; riders: Rider[] = []; heroes: Rider[] = []; cars: Car[] = [];
  scSeg = -99; secrets = 0; camZ = 0; camX = 0; t = 0; state: 'intro' | 'count' | 'race' | 'done' = 'intro'; countT = 0; introT = 0;
  result = ''; resultT = 0; banner = ''; bannerT = 0; shake = 0; skyOff = 0; fade = 1;
  finishOrder: Rider[] = []; onDone: () => void = () => {};
  smoke: { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number }[] = [];
  confetti: { x: number; y: number; vx: number; vy: number; t: number; c: string; r: number }[] = [];
  floats: { x: number; y: number; text: string; t: number; c: string }[] = [];
  crossSeg = 0; trainT = 0; trainStarted = false; bellT = 0; flashT = 0; boltT = 6; rain: { x: number; y: number }[] = [];
  nearLayer: HTMLCanvasElement | null = null; stars: [number, number, number][] = [];
  constructor(heroes: { hero: 'brick' | 'kat'; device: string; score?: number }[]) {
    this.build();
    heroes.forEach((h, i) => {
      const r = this.mkRider('hero', h.hero === 'kat' ? 'KAT' : 'BRICK', 'bike_' + h.hero, 0);
      r.slot = i; r.device = h.device; r.cpu = h.device === 'cpu'; r.cash = h.score || 0;
      r.maxSpeed = h.hero === 'kat' ? MAXS * 1.0 : MAXS * 0.95; r.accel = h.hero === 'kat' ? MAXS / 2.6 : MAXS / 3; r.maxHp = r.hp = h.hero === 'brick' ? 120 : 100;
      r.x = i === 0 ? -0.35 : 0.35; r.z = SEG * 6; this.heroes.push(r); this.riders.push(r);
    });
    const gangs: [string, number, string][] = [['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['RUSTY', 2, 'RUST DOGS'], ['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['OFFICER', 3, 'HARLOW PD']];
    const n = 8 - this.heroes.length;
    for (let i = 0; i < n; i++) {
      const [nm, t, gang] = gangs[i % gangs.length];
      const r = this.mkRider('rival', nm, 'rivals', t * 4); r.gang = gang;
      r.z = SEG * (8 + (i % 4) * 4 + Math.floor(i / 4) * 2); r.x = [-0.6, 0, 0.6, -0.3, 0.3, 0.7][i % 6];
      r.maxSpeed = MAXS * rnd(0.86, 0.97); r.accel = MAXS / rnd(2.6, 3.6); r.hp = r.maxHp = t === 3 ? 70 : 50; r.aggro = rnd(0.5, 1);
      r.weapon = t === 0 ? 'chain' : t === 2 ? 'wrench' : t === 3 ? 'baton' : null;
      this.riders.push(r);
    }
    for (let z = SEG * 40; z < this.len - SEG * 60; z += SEG * rnd(22, 40)) if (Math.abs(z / SEG - this.crossSeg) > 30) this.spawnCar(z);
    for (const r of this.riders) r.ay = this.groundY(r.z);
    for (let i = 0; i < 140; i++) this.rain.push({ x: Math.random() * VW, y: Math.random() * VH });
    for (let i = 0; i < 90; i++) this.stars.push([Math.random() * 2400, Math.random() * VH * 0.42, Math.random()]);
  }
  groundY(z: number) { const s = this.seg(z); return s.y + (s.y2 - s.y) * ((z % SEG) / SEG); }
  slopeAt(z: number) { return (this.groundY(z + SEG) - this.groundY(z - SEG)) / (2 * SEG); }
  say(r: Rider, text: string) { r.bubble = { text, t: 0 }; r.tauntCool = rnd(5, 9); }
  mkRider(kind: 'hero' | 'rival', name: string, atlas: string, frBase: number): Rider {
    return { id: Math.random(), kind, name, atlas, frBase, z: 0, x: 0, speed: 0, maxSpeed: MAXS, accel: MAXS / 5, hp: 100, maxHp: 100, act: 'ride', actT: 0, actSide: 1, crashT: 0, out: false, hitDone: false, place: 0,
      weapon: null, cpu: true, device: '', pad: blankPad(), slot: -1, cash: 0, kos: 0, finished: false, finishT: 0, aiLane: rnd(-0.7, 0.7), aiCool: rnd(1, 3), aggro: 1, gang: '', lastHit: null, flash: 0, lean: 0, crashSide: 1,
      ay: 0, vAir: 0, air: 0, inAir: false, airT: 0, wob: 0, tuckT: 0, oilT: 0, alley: 0, usedShortcut: false, celebrate: 0, wheelie: 0, bubble: null, tauntCool: rnd(2, 6), sx: -999, sy: -999, unit: 0 };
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
    // ---- stage 3 scenery and hazards ----
    const S = this.segs; const c1 = S.findIndex((q) => q.city === 1), c2 = S.findIndex((q) => q.city === 2);
    const tunnel = (a: number, b: number) => { for (let i = a; i < b; i++) { S[i].tunnel = true; S[i].sprites = []; } S[a].portal = true; };
    tunnel(900, 1040); tunnel(c2 + 1000, c2 + 1110);
    for (const e of [480, 1480, 1880]) { S[e].overpass = true; S[e].sprites = S[e].sprites.filter((q) => q.k !== 'board'); }
    S[14].arch = 'THE RIDE  ·  KESSLER AVE'; S[c1 + 4].arch = 'HARLOW BRIDGE'; S[c2 + 4].arch = 'RIVERTOWN DOCKS'; S[fin - 1].arch = 'FINISH';
    for (let i = 2; i < 46; i += 2) S[i].crowd = true;
    for (let i = fin - 44; i < Math.min(S.length, fin + 24); i += 2) S[i].crowd = true;
    this.crossSeg = c2 + 450; S[this.crossSeg].cross = true; S[this.crossSeg].sprites = [];
    const SC = 1250; S[SC].shortcut = true; this.scSeg = SC; for (let i = SC - 48; i < SC; i += 12) S[i].scArrow = true;
    for (let i = SC - 24; i < SC + 10; i++) S[i].sprites = S[i].sprites.filter((q) => q.x < 0 || q.x > 2.2);
    for (let i = 300; i < fin - 100; i += 150 + Math.floor(R() * 120)) { const q = S[i]; if (!q.tunnel && q.city !== 1 && Math.abs(i - this.crossSeg) > 40 && Math.abs(i - SC) > 20) q.oil = [-0.6, 0, 0.6][Math.floor(R() * 3)] + (R() - 0.5) * 0.2; }
    for (let i = c2 + 150; i < fin - 150; i += 230) { const q = S[i]; if (!q.tunnel && Math.abs(i - this.crossSeg) > 40 && q.oil === undefined) q.block = R() < 0.5 ? -0.66 : 0.66; }
    for (let i = c2 + 20; i < fin - 60; i += 37) if (!S[i].tunnel) S[i].barrel = i % 2 ? 1.5 : -1.5;
    const marks: [number, string, number, string, string][] = [[260, 'THE ROXY', -1, '#6a2030', '#ff4a8a'], [640, "DOT'S DINER", 1, '#2a4a6a', '#4af0ff'], [1700, 'PAWN', -1, '#4a3420', '#ffd24a'], [c2 + 700, 'PIER 9', 1, '#2a3238', '#9dff7a'], [c2 + 1400, 'CRANE CORP', -1, '#20202a', '#ff6a3a']];
    for (const [i, name, side, col, neon] of marks) { S[i].mark = { name, side, col, neon }; for (let j = i - 3; j < i + 4; j++) S[j].sprites = S[j].sprites.filter((q) => Math.sign(q.x) !== side || Math.abs(q.x) < 1.6); }
  }
  engineLevel() { if (this.state === 'intro') return 0.1; const me = this.heroes.find((h) => !h.cpu) || this.heroes[0]; return me.act === 'crash' ? 0.15 : 0.15 + 0.85 * me.speed / MAXS; }
  seg(z: number) { const n = this.segs.length; return this.segs[((Math.floor(z / SEG) % n) + n) % n]; }

  // ---------- update ----------
  update(dt: number, pads: Record<string, Pad>) {
    this.t += dt; if (this.bannerT > 0) this.bannerT -= dt;
    for (const p of this.sparks) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; }
    this.sparks = this.sparks.filter((p) => p.t < p.life); if (this.shake > 0) this.shake -= dt * 20;
    for (const p of this.smoke) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 40; } this.smoke = this.smoke.filter((p) => p.t < p.life);
    for (const p of this.confetti) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.vx *= 0.99; } this.confetti = this.confetti.filter((p) => p.t < 4 && p.y < VH + 20);
    for (const f of this.floats) f.t += dt; this.floats = this.floats.filter((f) => f.t < 1.4);
    if (this.flashT > 0) this.flashT -= dt;
    // level crossing: a freight train rolls across when the leading hero gets close
    const lead = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
    if (!this.trainStarted && this.state === 'race' && lead.z > (this.crossSeg - 225) * SEG) { this.trainStarted = true; this.trainT = 3.6; this.banner = 'TRAIN COMING!'; this.bannerT = 1.6; }
    if (this.trainT > 0) { this.trainT -= dt; this.bellT -= dt; if (this.bellT <= 0 && Math.abs(lead.z - this.crossSeg * SEG) < SEG * 290) { this.bellT = 0.45; sfx.play('bell'); } }
    // storm over the bridge
    if (this.seg(this.camZ + PLAYERZ).city === 1 && this.state === 'race') { this.boltT -= dt; if (this.boltT <= 0) { this.boltT = rnd(5, 9); this.flashT = 0.22; setTimeout(() => sfx.play('thunder'), 250); } }
    // burnout smoke on the grid
    if (this.state === 'count' || (this.state === 'intro' && this.introT > 0.6)) for (const h of this.heroes) if (h.sx > -900 && Math.random() < 0.6) this.smoke.push({ x: h.sx + rnd(-0.12, 0.12) * h.unit, y: h.sy - rnd(0, 0.06) * h.unit, vx: rnd(-90, 90), vy: -rnd(20, 70), t: 0, life: rnd(0.8, 1.4), r: h.unit * 0.1 });
    if (this.fade > 0 && this.state !== 'done') this.fade = Math.max(0, this.fade - dt * 1.5);
    for (const h of this.heroes) if (!h.cpu) h.pad = pads[h.device] || blankPad();
    if (this.state === 'intro') { this.introT += dt; if (this.introT > 1.3 || (this.introT > 0.3 && this.heroes.some((h) => !h.cpu && (h.pad.attackP || h.pad.startP)))) { this.state = 'count'; this.countT = TICK * 3 - 0.01; sfx.play('beep'); } }
    else if (this.state === 'count') { const was = Math.ceil(this.countT / TICK); this.countT -= dt; if (Math.ceil(this.countT / TICK) !== was && this.countT > 0) sfx.play('beep'); if (this.countT <= 0) { this.state = 'race'; sfx.play('go'); sfx.say('a_go', 2); this.banner = 'GO!'; this.bannerT = 1; for (const h of this.heroes) h.wheelie = 1.0; sfx.play('rev'); } }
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
    r.tauntCool -= dt; if (r.bubble) { r.bubble.t += dt; if (r.bubble.t > 1.8) r.bubble = null; }
    if (r.wob > 0) r.wob -= dt; if (r.celebrate > 0) r.celebrate -= dt; if (r.wheelie > 0) r.wheelie -= dt; if (r.oilT > 0) r.oilT -= dt;
    // the alley shortcut: off the main road for a couple of seconds, gaining ground
    if (r.alley > 0) {
      r.alley -= dt; r.speed = Math.max(r.speed, r.maxSpeed * 0.85); r.z += r.speed * dt * 1.9; r.ay = this.groundY(r.z); r.air = 0; r.inAir = false;
      if (r.alley <= 0) { r.x = 0.8; this.banner = 'BACK ON THE ROAD!'; this.bannerT = 1; sfx.play('whoosh'); }
      return;
    }
    if (r.out) { r.speed = Math.max(0, r.speed - MAXS * dt); r.z += r.speed * dt; return; }
    if (r.act === 'crash') {
      r.speed = Math.max(0, r.speed - MAXS * (r.kind === 'rival' && r.hp <= 0 ? 0.45 : 1.4) * dt); r.z += r.speed * dt; r.crashT -= dt;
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
      const ahead = this.cars.find((c) => c.z > r.z && c.z - r.z < SEG * 12 && Math.abs(c.x - r.x) < 0.45);
      if (ahead) r.aiLane = ahead.x > 0 ? ahead.x - 0.75 : ahead.x + 0.75;
      for (let k = 1; k < 14; k++) { const q = this.seg(r.z + SEG * k); if (q.block !== undefined && Math.abs(q.block - r.aiLane) < 0.5) { r.aiLane = q.block > 0 ? -0.1 : 0.1; break; } }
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
      const toCross = this.crossSeg * SEG - r.z; if (this.trainT > 0 && toCross > 0 && toCross < SEG * 40) { gas = false; if (toCross < SEG * 14) r.speed = Math.max(0, r.speed - MAXS * 1.5 * dt); }
      // rivals jeer as they pass a hero
      if (r.kind === 'rival' && r.tauntCool <= 0 && this.state === 'race' && this.heroes.some((h) => Math.abs(h.z - r.z) < SEG * 1.5 && r.speed > h.speed)) this.say(r, pick(TAUNTS[r.name] || ['HA!']));
    }
    if (!racing) { gas = false; steer = 0; punch = kick = false; }
    if (r.oilT > 0) { steer = clamp(steer * 0.3 + Math.sin(this.t * 9 + r.id * 20) * 0.9, -1, 1); r.speed *= 1 - 0.4 * dt; }
    if (r.inAir) steer *= 0.35;
    const sg = this.seg(r.z);
    // tuck down at full throttle on a straight for a little extra speed
    if (r.kind === 'hero' && gas && r.speed > r.maxSpeed * 0.93 && Math.abs(steer) < 0.25 && !r.inAir && r.act === 'ride') r.tuckT += dt; else r.tuckT = 0;
    const top = r.maxSpeed * (r.kind === 'rival' && r.z < this.camZ ? 1.15 : 1) * (r.tuckT > 0.6 ? 1.06 : 1);
    if (gas) r.speed += r.accel * dt; else if (brake) r.speed -= MAXS * 1.2 * dt; else r.speed -= MAXS * 0.25 * dt;
    const offroad = Math.abs(r.x) > 1.0;
    if (offroad && r.speed > MAXS * 0.35) r.speed -= MAXS * 0.9 * dt;
    r.speed = clamp(r.speed, 0, top);
    const sp = r.speed / MAXS;
    r.lean += ((r.kind === 'hero' ? steer : clamp(steer - sg.curve * 0.3, -1, 1)) - r.lean) * Math.min(1, dt * 7);
    r.x += steer * dt * 1.6 * Math.max(0.25, sp);
    r.x -= sg.curve * sp * sp * dt * 0.38; // centrifugal
    r.x = clamp(r.x, -1.9, 1.9);
    if (sg.tunnel && Math.abs(r.x) > 1.02) { r.x = Math.sign(r.x) * 1.02; r.speed *= 1 - dt * 1.5; r.wob = Math.max(r.wob, 0.3); if (r.sx > -900 && Math.random() < 0.6) for (let i = 0; i < 2; i++) this.sparks.push({ x: r.sx + Math.sign(r.x) * r.unit * 0.3, y: r.sy - r.unit * 0.3, vx: -Math.sign(r.x) * rnd(60, 240), vy: -rnd(60, 260), t: 0, life: rnd(0.2, 0.4) }); }
    const before = r.z; r.z += r.speed * dt;
    if (r.z >= this.len - SEG * 2) r.z = this.len - SEG * 2;
    // jumps: leave the road when it drops away faster than gravity over a crest
    const gy = this.groundY(r.z);
    if (!r.inAir) {
      const sl = this.slopeAt(r.z), k = (this.slopeAt(r.z + SEG) - sl) / SEG;
      if (racing && r.speed > MAXS * 0.6 && r.speed * r.speed * k < -G * 0.6) { r.inAir = true; r.airT = 0; r.vAir = Math.min(r.speed * sl + 900, 3400); r.ay = gy; }
      else { r.ay = gy; r.vAir = 0; }
    }
    if (r.inAir) {
      r.airT += dt; r.vAir -= G * dt; r.ay += r.vAir * dt;
      if (r.ay <= gy) { r.ay = gy; r.inAir = false; if (r.airT > 0.25) { r.wob = 0.35; r.speed *= 0.97; if (r.kind === 'hero') { this.shake = Math.max(this.shake, 4); sfx.play('thud'); rumble(r.device, 0.7, 120); } if (r.sx > -900) for (let i = 0; i < 10; i++) this.smoke.push({ x: r.sx + rnd(-0.3, 0.3) * r.unit, y: r.sy, vx: rnd(-160, 160), vy: -rnd(10, 60), t: 0, life: 0.7, r: r.unit * 0.06 }); } }
    }
    r.air = Math.max(0, r.ay - gy);
    if (r.kind === 'hero' && !r.cpu && r.z >= this.scSeg * SEG && r.z < (this.scSeg + 8) * SEG && r.x > 0.95 && !r.usedShortcut && racing) { r.usedShortcut = true; r.alley = 2.2; r.cash += 5000; this.secrets++; this.banner = 'SECRET SHORTCUT! +$5000'; this.bannerT = 1.6; sfx.play('whoosh'); sfx.play('cash'); return; }
    // finish line
    const fz = this.segs.findIndex((s) => s.finish) * SEG;
    if (!r.finished && before < fz && r.z >= fz && racing) { r.finished = true; r.finishT = this.t; if (r.kind === 'hero') { r.celebrate = 3.2; this.say(r, r.place === 1 ? 'YEAH!' : pick(TAUNTS[r.name])); for (let i = 0; i < 140; i++) this.confetti.push({ x: rnd(0, VW), y: rnd(-80, 0), vx: rnd(-80, 80), vy: rnd(40, 200), t: 0, c: pick(['#ff4a8a', '#ffe14a', '#4af0ff', '#9dff7a', '#ffffff']), r: rnd(3, 6) }); sfx.play('cheer'); }
      if (r.kind === 'hero' && !r.cpu) { sfx.play('confirm'); sfx.say('a_finish', 3); this.banner = r.place === 1 ? '1ST PLACE!' : `${r.place}${['ST', 'ND', 'RD'][r.place - 1] || 'TH'} PLACE`; this.bannerT = 2.5; r.cash += [5000, 3000, 2000, 1000][r.place - 1] || 500; } }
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
        if (dz < SEG * 0.6 && c.z - before > -SEG * 0.3 && Math.abs(c.x - r.x) < (c.w / ROADW) * 0.42 && r.speed > c.speed) {
          if (r.speed > MAXS * 0.4) { this.crash(r, 18); r.x += c.x > r.x ? -0.3 : 0.3; } else { r.speed = c.speed * 0.8; }
          break;
        }
      }
      if (offroad && r.speed > MAXS * 0.3) for (const s of sg.sprites) if (Math.abs(s.x - r.x) < 0.22 && ['lamp', 'sign', 'hydrant', 'cone'].includes(s.k)) { this.crash(r, 14); break; }
      // check every segment crossed this frame: at top speed a rider covers about one per frame
      if (r.air < 120) for (let i = Math.floor(before / SEG); i <= Math.floor(r.z / SEG) && r.act !== 'crash'; i++) {
        const sg = this.segs[i % this.segs.length];
        if (sg.block !== undefined && Math.abs(sg.block - r.x) < 0.3 && r.speed > MAXS * 0.25) { this.crash(r, 16); r.x += sg.block > r.x ? -0.35 : 0.35; }
        if (sg.oil !== undefined && Math.abs(sg.oil - r.x) < 0.18 && r.oilT <= 0) { r.oilT = 1.1; r.wob = 1.1; if (r.kind === 'hero') { sfx.play('skid'); if (!r.cpu) { this.banner = 'OIL SLICK!'; this.bannerT = 0.9; } } }
      }
      if (this.trainT > 0 && before < this.crossSeg * SEG + SEG * 0.8 && r.z > this.crossSeg * SEG - SEG * 0.8) { this.crash(r, 22); r.speed = 0; r.z = this.crossSeg * SEG - SEG * 1.5; }
    }
  }
  crash(r: Rider, dmg: number) {
    if (r.act === 'crash') return;
    r.act = 'crash'; r.crashT = r.kind === 'hero' ? 2.1 : 1.4; r.crashSide = Math.random() < 0.5 ? -1 : 1; r.hp = Math.max(0, r.hp - dmg); r.flash = 0;
    if (r.kind === 'hero') { this.shake = 8; sfx.play('crash'); rumble(r.device, 1, 300); } else { sfx.play('hitHeavy'); if (r.hp <= 0) { sfx.play('bikecrash'); r.crashT = 2.2; } }
  }
  combat() {
    for (const r of this.riders) {
      if ((r.act !== 'punch' && r.act !== 'kick') || r.hitDone || r.actT < 0.1) continue;
      r.hitDone = true;
      const reach = r.act === 'kick' ? 0.55 : r.weapon ? 0.6 : 0.42;
      const foe = this.riders.find((o) => o !== r && !o.out && o.act !== 'crash' && o.kind !== r.kind && Math.abs(o.z - r.z) < SEG * 0.9 && (o.x - r.x) * r.actSide > 0 && Math.abs(o.x - r.x) < reach);
      if (!foe) continue;
      const dmg = (r.act === 'kick' ? 12 : 8) + (r.weapon ? 6 : 0);
      foe.hp -= dmg; foe.flash = 0.15; foe.wob = 0.7; foe.x += r.actSide * (r.act === 'kick' ? 0.28 : 0.15); foe.lastHit = r;
      if (r.kind === 'rival' && r.tauntCool <= 0 && Math.random() < 0.4) this.say(r, pick(TAUNTS[r.name] || ['HA!']));
      sfx.play(r.act === 'kick' ? 'hitHeavy' : 'hit');
      if (r.kind === 'hero') { r.cash += dmg * 10; rumble(r.device, 0.5, 90); }
      // steal the weapon on a kick
      if (r.act === 'kick' && foe.weapon && r.kind === 'hero' && !r.weapon && Math.random() < 0.5) { r.weapon = foe.weapon; foe.weapon = null; this.banner = 'GOT A ' + r.weapon.toUpperCase() + '!'; this.bannerT = 1.2; sfx.play('pickup'); }
      if (foe.hp <= 0) { this.crash(foe, 0); if (r.kind === 'hero') { r.kos++; r.cash += 1000; if (foe.sx > -900) { this.floats.push({ x: foe.sx, y: foe.sy - foe.unit * 1.4, text: 'WIPEOUT! +$1000', t: 0, c: '#9dff7a' }); } if (Math.random() < 0.6) this.say(r, pick(TAUNTS[r.name])); } foe.speed *= 0.3; }
      else if (foe.kind === 'hero') { foe.speed *= 0.92; if (foe.hp <= 0) this.crash(foe, 0); if (foe.hp < 0) foe.hp = 0; }
      if (foe.kind === 'hero' && foe.hp <= 0) { this.crash(foe, 0); foe.hp = 0; }
    }
  }

  // ---------- draw ----------
  draw(g: CanvasRenderingContext2D) {
    const W = VW, H = VH;
    const ox = this.shake > 0 && S.shake ? rnd(-1, 1) * this.shake : 0;
    g.save(); g.translate(ox, 0);
    // sky + skyline
    // sunset to night over the length of the race
    const night = clamp(this.camZ / this.len * 1.15, 0, 1), storm = this.seg(this.camZ + PLAYERZ).city === 1;
    const mix = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * night)).join(',')})`;
    const sky = g.createLinearGradient(0, 0, 0, H * 0.6); sky.addColorStop(0, mix([27, 11, 58], [4, 3, 14])); sky.addColorStop(0.55, mix([122, 42, 122], [22, 16, 52])); sky.addColorStop(1, mix([255, 138, 74], [70, 30, 80]));
    g.fillStyle = sky; g.fillRect(-20, 0, W + 40, H);
    if (night > 0.25) { g.fillStyle = '#fff'; for (const [x, y, b] of this.stars) { g.globalAlpha = Math.min(1, (night - 0.25) * 2) * (0.4 + 0.6 * Math.abs(Math.sin(this.t * 2 + b * 9))) * (storm ? 0.2 : 1); g.fillRect(((x - this.skyOff * 300) % 2400 + 2400) % 2400 * W / 2400 * 1.4 - 40, y, 2, 2); } g.globalAlpha = 1; }
    const sk = ART.bg.skyline;
    const introLift = this.state === 'intro' ? Math.max(0, 1 - this.introT / 1.3) : 0;
    const camH = CAMH + introLift * 5200;
    // far layer: Crane Tower and its crane, blinking light
    { const tx = ((W * 0.72 - this.skyOff * 2000 * 0.25) % (W * 2) + W * 2) % (W * 2) - W * 0.3, ty = H * 0.08 + introLift * 140;
      g.fillStyle = mix([60, 30, 70], [14, 10, 30]); g.fillRect(tx, ty, 70, H * 0.45); g.fillRect(tx + 30, ty - 60, 6, 60); g.fillRect(tx - 60, ty - 60, 170, 6);
      g.fillStyle = '#ffcf6a'; for (let yy = ty + 12; yy < ty + H * 0.42; yy += 16) for (let xx = tx + 8; xx < tx + 62; xx += 14) if ((xx * 7 + yy * 3) % 5 < 2) g.fillRect(xx, yy, 5, 6);
      if (Math.floor(this.t * 1.5) % 2) { g.fillStyle = '#ff2a2a'; g.beginPath(); g.arc(tx + 33, ty - 64, 4, 0, 7); g.fill(); } }
    if (sk) {
      const sh = H * 0.5, sw = sk.width * (sh / sk.height); const off = ((this.skyOff * 2000) % sw + sw) % sw;
      for (let x = -off - sw; x < W + sw; x += sw) g.drawImage(sk, Math.floor(x), introLift * 140, Math.ceil(sw) + 1, sh);
      if (night > 0) { g.fillStyle = `rgba(8,4,26,${night * 0.55})`; g.fillRect(-20, introLift * 140, W + 40, sh); }
    }
    // near layer: lit tenement silhouettes scrolling faster than the skyline
    const nl = this.near(); const nw = nl.width, noff = ((this.skyOff * 2000 * 1.7) % nw + nw) % nw;
    for (let x = -noff - nw; x < W + nw; x += nw) g.drawImage(nl, Math.floor(x), H * 0.33 + introLift * 140);
    if (storm) { g.fillStyle = 'rgba(20,20,40,0.35)'; g.fillRect(-20, 0, W + 40, H * 0.55); }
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
      this.drawScenery(g, p, night);
      for (const sp of s.sprites) this.drawSprite(g, 'road', sp.f, p.sx1 + p.sc1 * sp.x * ROADW * W / 2, p.sy1, p.sc1, sp.k === 'bldg' ? 2600 : sp.k === 'board' ? 1500 : sp.k === 'lamp' ? 700 : sp.k === 'sign' ? 900 : sp.k === 'rail' ? 650 : 320, p.clip, sp.s < 0);
      for (const c of carsAt.get(s.i) || []) { const pc = (c.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc; const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * c.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc; this.drawSprite(g, 'traffic', ({ taxi: 0, sedan: 1, truck: 2, bus: 3 } as any)[c.k], sx, sy, sc, c.w, p.clip, false); }
      for (const r of this.riders) {
        if (this.seg(r.z).i !== s.i || r.out && r.speed <= 0 && r.z < this.camZ || r.alley > 0) continue;
        const pc = (r.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc;
        const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * r.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc;
        r.sx = sx; r.sy = sy - r.air * sc * VH / 2; r.unit = RIDERW * sc * VW / 2;
        this.drawRider(g, r, sx, sy, sc, p.clip);
      }
      if (night > 0.2) for (const sp of s.sprites) if (sp.k === 'lamp') { const lx = p.sx1 + p.sc1 * (sp.x * 0.93) * ROADW * W / 2, ly = p.sy1 - 640 * p.sc1 * W / 2, rr = 170 * p.sc1 * W / 2; if (rr > 1 && ly < p.clip) { g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(lx, ly, 0, lx, ly, rr); gr.addColorStop(0, `rgba(255,200,120,${0.55 * night})`); gr.addColorStop(1, 'rgba(255,160,80,0)'); g.fillStyle = gr; g.fillRect(lx - rr, ly - rr, rr * 2, rr * 2); g.restore(); } }
    }
    // sparks scraping off the tarmac
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const p of this.sparks) { const k = p.t / p.life; g.strokeStyle = k < 0.4 ? '#fff6c0' : '#ffaa30'; g.globalAlpha = 1 - k; g.lineWidth = 2; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); g.stroke(); }
    g.restore();
    // burnout / landing smoke
    for (const p of this.smoke) { const k = p.t / p.life; g.globalAlpha = 0.45 * (1 - k); g.fillStyle = '#d8d0e0'; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); } g.globalAlpha = 1;
    this.drawOverlays(g, storm);
    g.restore();
    const me = this.heroes.find((h) => !h.cpu) || this.heroes[0];
    if (me.alley > 0) this.drawAlley(g, me);
    if (this.flashT > 0) { g.fillStyle = `rgba(230,230,255,${this.flashT * 3})`; g.fillRect(0, 0, W, H); }
    this.drawHUD(g);
  }
  // ---------- stage 3 scenery ----------
  near() {
    if (this.nearLayer) return this.nearLayer;
    const c = document.createElement('canvas'); c.width = 1600; c.height = 130; const x = c.getContext('2d')!;
    let px = 0; let seed = 3; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    while (px < c.width) {
      const w = 50 + R() * 90, h = 50 + R() * 75; x.fillStyle = R() < 0.5 ? '#1d1230' : '#24183a'; x.fillRect(px, c.height - h, w, h);
      if (R() < 0.3) { x.fillRect(px + w * 0.3, c.height - h - 14, 6, 14); x.fillRect(px + w * 0.25, c.height - h - 16, 20, 4); } // water tower / aerial
      x.fillStyle = '#ffcf6a'; for (let yy = c.height - h + 8; yy < c.height - 6; yy += 12) for (let xx = px + 6; xx < px + w - 6; xx += 11) if (R() < 0.33) x.fillRect(xx, yy, 4, 5);
      px += w + 2;
    }
    this.nearLayer = c; return c;
  }
  drawScenery(g: CanvasRenderingContext2D, p: { sx1: number; sy1: number; w1: number; sx2: number; sy2: number; w2: number; sc1: number; sc2: number; clip: number; seg: Seg }, night: number) {
    const s = p.seg, W = VW; const h1 = (v: number) => v * p.sc1 * W / 2, h2 = (v: number) => v * p.sc2 * W / 2;
    if (p.sy2 > VH + 400 || h1(1) < 0.0004) return;
    const X = (x: number) => p.sx1 + p.sc1 * x * ROADW * W / 2;
    const clipped = p.sy1 > p.clip; if (clipped) { g.save(); g.beginPath(); g.rect(0, 0, W, p.clip); g.clip(); }
    const flash = Math.floor(this.t * 4) % 2 === 0;
    // tunnel: walls, ceiling, wall lamps; a portal face at the entrance
    if (s.tunnel) {
      const TH = 1500, e1 = p.w1 * 1.25, e2 = p.w2 * 1.25;
      const quad = (a: number[], c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(a[0], a[1]); for (let k = 2; k < a.length; k += 2) g.lineTo(a[k], a[k + 1]); g.closePath(); g.fill(); };
      const shade = s.dark ? '#2a2230' : '#322838';
      quad([p.sx1 - e1, p.sy1, p.sx1 - e1, p.sy1 - h1(TH), p.sx2 - e2, p.sy2 - h2(TH), p.sx2 - e2, p.sy2], shade);
      quad([p.sx1 + e1, p.sy1, p.sx1 + e1, p.sy1 - h1(TH), p.sx2 + e2, p.sy2 - h2(TH), p.sx2 + e2, p.sy2], shade);
      quad([p.sx1 - e1, p.sy1 - h1(TH), p.sx1 + e1, p.sy1 - h1(TH), p.sx2 + e2, p.sy2 - h2(TH), p.sx2 - e2, p.sy2 - h2(TH)], s.dark ? '#1c1622' : '#221a2a');
      if (s.i % 4 === 0) { g.fillStyle = '#ffb04a'; const lw = h1(90), lh = h1(40); g.fillRect(p.sx1 - e1 * 0.97, p.sy1 - h1(TH * 0.78), lw, lh); g.fillRect(p.sx1 + e1 * 0.97 - lw, p.sy1 - h1(TH * 0.78), lw, lh); g.fillRect(p.sx1 - lw, p.sy1 - h1(TH) + 1, lw * 2, lh * 0.6); }
      if (s.portal) { g.fillStyle = '#3a2e3e'; const top = p.sy1 - h1(TH); g.fillRect(-20, -20, W + 40, top + 20); g.fillRect(-20, top, p.sx1 - e1 + 20, p.sy1 - top); g.fillRect(p.sx1 + e1, top, W, p.sy1 - top);
        g.fillStyle = '#ffe14a'; g.font = `${Math.max(6, h1(150))}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.fillText('HOLLIS TUNNEL', p.sx1, top - h1(80)); }
    }
    // elevated railway crossing overhead, with a train now and then
    if (s.overpass) {
      const b0 = p.sy1 - h1(1550), b1 = p.sy1 - h1(1180); g.fillStyle = '#2a2236'; g.fillRect(-20, b0, W + 40, b1 - b0);
      g.fillStyle = '#3e3450'; for (let k = -2; k < 26; k++) { const gx = ((k * 60 - this.camX * 0.0) % (W + 120)); g.fillRect(gx, b0, 6, b1 - b0); }
      g.fillStyle = '#2a2236'; g.fillRect(X(-1.3) - h1(80), b1, h1(160), p.sy1 - b1); g.fillRect(X(1.3) - h1(80), b1, h1(160), p.sy1 - b1);
      if ((this.t + s.i) % 10 < 4) { const ty0 = b0 - h1(420), off = (((this.t + s.i) % 10) / 4) * (W + 900) - 900; g.fillStyle = '#6a7080'; g.fillRect(off, ty0, 900, h1(400)); g.fillStyle = '#ffe9a0'; for (let wx = off + 20; wx < off + 880; wx += h1(160)) g.fillRect(wx, ty0 + h1(110), h1(100), h1(110)); }
    }
    // overhead banner gantry
    if (s.arch) {
      const top = p.sy1 - h1(1550), bot = p.sy1 - h1(1250); g.fillStyle = '#3a3048'; g.fillRect(X(-1.25) - h1(40), top, h1(80), p.sy1 - top); g.fillRect(X(1.25) - h1(40), top, h1(80), p.sy1 - top);
      g.fillStyle = s.arch === 'FINISH' ? '#e8343c' : '#1a0d2a'; g.fillRect(X(-1.25), top, X(1.25) - X(-1.25), bot - top);
      g.strokeStyle = '#ffe14a'; g.lineWidth = Math.max(1, h1(16)); g.strokeRect(X(-1.25), top, X(1.25) - X(-1.25), bot - top);
      const fs = Math.max(5, (bot - top) * 0.5); g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.fillStyle = '#ffe14a'; g.fillText(s.arch, p.sx1, bot - (bot - top) * 0.28);
    }
    // crowds at the start and finish
    if (s.crowd) for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      const x = X(side * (1.32 + k * 0.22)), bob = Math.abs(Math.sin(this.t * 7 + s.i + k * 2)) * h1(40), bh = h1(150 + ((s.i + k) % 3) * 20), bw = h1(70);
      g.fillStyle = ['#e8343c', '#2f6fe0', '#ffe14a', '#9dff7a', '#ff4a8a'][(s.i + k * 3 + (side > 0 ? 1 : 0)) % 5]; g.fillRect(x - bw / 2, p.sy1 - bh - bob, bw, bh * 0.62);
      g.fillStyle = '#c88a5a'; g.beginPath(); g.arc(x, p.sy1 - bh - bob - bw * 0.25, bw * 0.38, 0, 7); g.fill();
      g.fillRect(x - bw * 0.7, p.sy1 - bh * 1.25 - bob, bw * 0.18, bh * 0.4); g.fillRect(x + bw * 0.52, p.sy1 - bh * 1.25 - bob, bw * 0.18, bh * 0.4);
      g.fillStyle = '#2a2236'; g.fillRect(x - bw / 2, p.sy1 - bh * 0.38 - bob, bw, bh * 0.38 + bob);
    }
    // landmark buildings with neon signs
    if (s.mark) {
      const m = s.mark, cx = X(m.side * 2.05), bw = h1(1300), bh = h1(1700); g.fillStyle = m.col; g.fillRect(cx - bw / 2, p.sy1 - bh, bw, bh);
      g.fillStyle = night > 0.3 ? '#ffcf6a' : '#5a5070'; for (let yy = 0.12; yy < 0.6; yy += 0.12) for (let xx = 0.12; xx < 0.9; xx += 0.16) g.fillRect(cx - bw / 2 + bw * xx, p.sy1 - bh + bh * yy, bw * 0.08, bh * 0.07);
      const fs = Math.max(5, bw / (m.name.length + 2)); g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center';
      g.save(); g.shadowColor = m.neon; g.shadowBlur = fs * 0.8; g.fillStyle = (Math.floor(this.t * 3 + s.i) % 7) ? m.neon : '#ffffff'; g.fillText(m.name, cx, p.sy1 - bh * 0.28); g.restore();
      g.fillStyle = '#120a1e'; g.fillRect(cx - bw * 0.12, p.sy1 - bh * 0.18, bw * 0.24, bh * 0.18);
    }
    // oil slick on the road
    if (s.oil !== undefined) { const ox = X(s.oil), rw = p.w1 * 0.16; g.fillStyle = 'rgba(8,6,14,0.85)'; g.beginPath(); g.ellipse(ox, p.sy1 - h1(4), rw, rw * 0.18, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(160,120,255,0.5)'; g.lineWidth = Math.max(1, rw * 0.05); g.beginPath(); g.ellipse(ox - rw * 0.15, p.sy1 - h1(6), rw * 0.5, rw * 0.07, 0, 0, 7); g.stroke(); }
    // police roadblock in one lane
    if (s.block !== undefined) { const bx = X(s.block), bw = p.w1 * 0.5, bh = h1(220); g.fillStyle = '#eee'; g.fillRect(bx - bw / 2, p.sy1 - bh, bw, bh * 0.4); g.fillStyle = '#e8343c'; for (let k = 0; k < 6; k++) g.fillRect(bx - bw / 2 + k * bw / 6, p.sy1 - bh, bw / 12, bh * 0.4); g.fillStyle = '#333'; g.fillRect(bx - bw * 0.4, p.sy1 - bh * 0.6, bw * 0.06, bh * 0.6); g.fillRect(bx + bw * 0.34, p.sy1 - bh * 0.6, bw * 0.06, bh * 0.6); g.fillStyle = flash ? '#3a8aff' : '#ff3a3a'; g.beginPath(); g.arc(bx, p.sy1 - bh * 1.1, bh * 0.14, 0, 7); g.fill(); }
    // burning oil drums on the docks
    if (s.barrel !== undefined) { const bx = X(s.barrel), bw = h1(80), bh = h1(120); g.fillStyle = '#5a3a2a'; g.fillRect(bx - bw / 2, p.sy1 - bh, bw, bh); g.fillStyle = '#7a5a3a'; g.fillRect(bx - bw / 2, p.sy1 - bh * 0.7, bw, bh * 0.08);
      g.save(); g.globalCompositeOperation = 'lighter'; for (let k = 0; k < 3; k++) { const fl = Math.sin(this.t * 12 + k * 2 + s.i) * 0.2 + 1; g.fillStyle = ['rgba(255,80,20,0.7)', 'rgba(255,170,40,0.6)', 'rgba(255,240,160,0.5)'][k]; g.beginPath(); g.ellipse(bx, p.sy1 - bh - bh * 0.35 * fl * (1 - k * 0.2), bw * (0.5 - k * 0.12), bh * 0.45 * fl * (1 - k * 0.2), 0, 0, 7); g.fill(); } g.restore(); }
    // level crossing: flashing lights, barrier arms, and the freight train
    if (s.cross) {
      for (const side of [-1, 1]) { const px = X(side * 1.15), ph = h1(520); g.fillStyle = '#ddd'; g.fillRect(px - h1(15), p.sy1 - ph, h1(30), ph); g.fillStyle = '#222'; g.fillRect(px - h1(70), p.sy1 - ph, h1(140), h1(60));
        const on = this.trainT > 0 || (this.trainStarted && this.trainT > -1); g.fillStyle = on && flash ? '#ff2a2a' : '#501010'; g.beginPath(); g.arc(px - h1(35), p.sy1 - ph + h1(30), h1(22), 0, 7); g.fill(); g.fillStyle = on && !flash ? '#ff2a2a' : '#501010'; g.beginPath(); g.arc(px + h1(35), p.sy1 - ph + h1(30), h1(22), 0, 7); g.fill();
        if (this.trainT > 0) { g.fillStyle = '#fff'; g.fillRect(Math.min(px, X(side * 0.15)), p.sy1 - h1(300), Math.abs(px - X(side * 0.15)), h1(30)); g.fillStyle = '#e8343c'; for (let k = 0; k < 4; k++) g.fillRect(Math.min(px, X(side * 0.15)) + k * Math.abs(px - X(side * 0.15)) / 4, p.sy1 - h1(300), Math.abs(px - X(side * 0.15)) / 8, h1(30)); } }
      if (this.trainT > 0) { const th = h1(1100), off = ((3.6 - this.trainT) * h1(9000)) % h1(1600); g.fillStyle = '#3a4a5a'; g.fillRect(-20, p.sy1 - th, W + 40, th * 0.9); g.fillStyle = '#c86a2a'; for (let k = -1; k < 20; k++) { const cx = k * h1(1600) - off; g.fillRect(cx + h1(40), p.sy1 - th * 0.95, h1(1520), th * 0.72); } g.fillStyle = '#111'; g.fillRect(-20, p.sy1 - th * 0.16, W + 40, th * 0.16); }
    }
    // the alley shortcut: arrow signs, then a dark gap between the buildings on the right
    if (s.scArrow) { const sx = X(1.55), sw = h1(420), sh = h1(160); g.fillStyle = '#ffe14a'; g.fillRect(sx - sw / 2, p.sy1 - h1(520), sw, sh); g.fillStyle = '#1a0d2a'; g.font = `${Math.max(4, sh * 0.32)}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.fillText('SHORTCUT >', sx, p.sy1 - h1(520) + sh * 0.65); g.fillStyle = '#555'; g.fillRect(sx - h1(12), p.sy1 - h1(360), h1(24), h1(360)); }
    if (s.shortcut) { const sx = X(1.6), sw = h1(700), sh = h1(1300); g.fillStyle = '#0a0612'; g.fillRect(sx - sw / 2, p.sy1 - sh, sw, sh); g.fillStyle = '#ff4a8a'; g.fillRect(sx - sw / 2, p.sy1 - sh, sw, h1(40)); }
    if (clipped) g.restore();
  }
  drawOverlays(g: CanvasRenderingContext2D, storm: boolean) {
    const W = VW, H = VH; const me = this.heroes.find((h) => !h.cpu) || this.heroes[0]; const spd = me.speed / MAXS;
    // speed lines when flat out or tucked
    if (this.state === 'race' && (spd > 0.85 || me.tuckT > 0.6)) { g.save(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; const n = me.tuckT > 0.6 ? 22 : 12;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + i * 1.7, ph = ((this.t * 3 + i * 0.37) % 1); const r0 = 260 + ph * 300, r1 = r0 + 80 + ph * 120; g.globalAlpha = 0.5 * (1 - ph); g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H * 0.45 + Math.sin(a) * r0 * 0.6); g.lineTo(W / 2 + Math.cos(a) * r1, H * 0.45 + Math.sin(a) * r1 * 0.6); g.stroke(); } g.restore(); }
    // rain on the bridge
    if (storm) { g.strokeStyle = 'rgba(180,200,255,0.45)'; g.lineWidth = 1.5; g.beginPath(); for (const d of this.rain) { d.y += 22 + spd * 10; d.x -= 6 + spd * 4; if (d.y > H) { d.y = -20; d.x = Math.random() * (W + 200); } g.moveTo(d.x, d.y); g.lineTo(d.x - 6, d.y + 22); } g.stroke(); }
    // a rival right behind you: warning chevron on that side
    if (this.state === 'race' && me.act !== 'crash') { const bh = this.riders.find((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && o.z < me.z && me.z - o.z < SEG * 4); if (bh && Math.floor(this.t * 6) % 2) { const side = bh.x < me.x ? -1 : 1, x = W / 2 + side * 150; g.fillStyle = '#ff3a4a'; g.beginPath(); g.moveTo(x, H - 110); g.lineTo(x - 14, H - 84); g.lineTo(x + 14, H - 84); g.closePath(); g.fill(); g.font = '8px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillText(bh.name + '!', x, H - 70); } }
    // floating score text, speech bubbles, confetti
    for (const f of this.floats) { g.globalAlpha = Math.min(1, (1.4 - f.t) * 2); g.font = '12px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a0d2a'; g.strokeText(f.text, f.x, f.y - f.t * 40); g.fillStyle = f.c; g.fillText(f.text, f.x, f.y - f.t * 40); } g.globalAlpha = 1;
    if (this.state !== 'done' || this.resultT < 1.5) for (const r of this.riders) if (r.bubble && r.sx > -900 && r.unit > 20 && r.alley <= 0) { const t = r.bubble.text, fs = 9, w = t.length * fs + 18, x = clamp(r.sx, w / 2 + 6, W - w / 2 - 6), y = r.sy - r.unit * 1.9; g.fillStyle = '#fff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.beginPath(); g.rect(x - w / 2, y - 22, w, 24); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 6, y + 2); g.lineTo(clamp(r.sx, x - 20, x + 20), y + 12); g.lineTo(x + 6, y + 2); g.fill(); g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.fillStyle = '#1a0d2a'; g.fillText(t, x, y - 6); }
    for (const c of this.confetti) { g.fillStyle = c.c; g.save(); g.translate(c.x, c.y); g.rotate(c.t * 8 + c.r); g.fillRect(-c.r, -c.r * 0.4, c.r * 2, c.r * 0.8); g.restore(); }
  }
  drawAlley(g: CanvasRenderingContext2D, r: Rider) {
    const W = VW, H = VH, vx = W / 2, vy = H * 0.42, sp = (this.t * 6) % 1;
    g.fillStyle = '#0a0612'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#3a2a40'; g.beginPath(); g.moveTo(0, H); g.lineTo(vx - 30, vy + 20); g.lineTo(vx + 30, vy + 20); g.lineTo(W, H); g.fill();
    for (const side of [-1, 1]) { g.fillStyle = side < 0 ? '#5a2a2a' : '#4a2424'; g.beginPath(); g.moveTo(vx + side * 30, vy - 70); g.lineTo(vx + side * W * 0.62, -40); g.lineTo(vx + side * W * 0.62, H); g.lineTo(vx + side * 30, vy + 20); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
    for (let k = 0; k < 9; k++) { const d = Math.pow((k + sp) / 9, 2.2); for (const side of [-1, 1]) { const x = vx + side * (30 + d * W * 0.6); g.beginPath(); g.moveTo(x, vy - 70 - d * 400); g.lineTo(x, vy + 20 + d * 600); g.stroke(); if (k % 3 === 0) { g.fillStyle = 'rgba(30,20,30,0.9)'; g.fillRect(x - side * d * 40, vy - 40 - d * 260, side * d * 90, d * 10 + 2); } } }
    for (let k = 0; k < 4; k++) { const d = Math.pow(((k * 0.25 + sp * 0.5) % 1), 2); const x = vx + (k % 2 ? 1 : -1) * (20 + d * W * 0.42), y = vy + 20 + d * (H - vy); g.fillStyle = '#4a5a4a'; g.fillRect(x - d * 40, y - d * 70, d * 80, d * 70); }
    g.fillStyle = 'rgba(255,180,90,0.25)'; g.beginPath(); g.arc(vx, vy - 20, 50, 0, 7); g.fill();
    const a = ART.atlas[r.atlas]; if (a) { const k = (H * 0.55) / a.frames[0][3]; drawFrameX(g, a, BF.straight, vx + Math.sin(this.t * 9) * 6, H - 4, false, k, k, Math.sin(this.t * 5) * 0.05); }
    g.font = '14px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a0d2a'; g.strokeText('BACK ALLEY SHORTCUT!', vx, 120); g.fillStyle = '#ffe14a'; g.fillText('BACK ALLEY SHORTCUT!', vx, 120);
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
    if (r.kind === 'hero' && r.celebrate > 0 && r.act === 'ride') f = Math.floor(this.t * 5) % 2 ? BF.punchL : BF.punchR;
    if (r.flash > 0 && r.kind === 'hero' && Math.floor(this.t * 16) % 2) return;
    const a = ART.atlas[r.atlas]; if (!a) return;
    const k = (RIDERW * 1.9 * sc * VW / 2) / a.frames[0][3];
    const unit = RIDERW * sc * VW / 2, spd = r.speed / MAXS;
    const gy = sy; sy = sy - r.air * sc * VH / 2; // lifted off the ground on jumps
    const sh = 1 / (1 + r.air / 300);
    g.fillStyle = `rgba(0,0,0,${0.35 * sh})`; g.beginPath(); g.ellipse(sx, gy, RIDERW * 0.36 * sc * VW / 2 * sh, RIDERW * 0.07 * sc * VW / 2 * sh, 0, 0, Math.PI * 2); g.fill();
    if (sy - a.frames[f][3] * k > clip) return;
    const spark = (n: number, dir: number) => { for (let i = 0; i < n; i++) this.sparks.push({ x: sx + rnd(-0.15, 0.15) * unit, y: sy - rnd(0, 0.05) * unit, vx: dir * rnd(60, 260) + rnd(-60, 60), vy: -rnd(120, 380), t: 0, life: rnd(0.2, 0.45) }); };
    if (r.kind === 'rival' && r.hp <= 0 && (r.act === 'crash' || r.out)) {
      // wipe-out: the bike cartwheels off the road, then lies there smoking
      const ct = r.out ? 2.2 : 2.2 - r.crashT, side = r.crashSide, p = Math.min(1, ct / 1.1);
      if (ct < 1.4 && Math.random() < 0.9) spark(3, -side);
      const bx = sx + side * unit * (p * 0.9), by = sy - Math.sin(p * Math.PI) * unit * 0.5;
      const rot = side * (p < 1 ? p * 7.5 : Math.PI / 2 + Math.sin(ct * 3) * 0.02);
      drawFrameX(g, a, f, bx, by, flip, k, k, rot, 1, a.frames[f][3] * k * 0.45);
      if (ct > 1.1 && Math.random() < 0.15) this.smoke.push({ x: bx + rnd(-0.1, 0.1) * unit, y: by - unit * 0.2, vx: rnd(-20, 20), vy: -rnd(30, 70), t: 0, life: 0.9, r: unit * 0.07 });
      // cartoon stars over the wreck
      if (ct > 0.8) { g.fillStyle = '#ffe14a'; for (let i = 0; i < 3; i++) { const an = this.t * 5 + i * 2.1; g.fillRect(bx + Math.cos(an) * unit * 0.25 - 2, by - unit * 0.55 + Math.sin(an) * unit * 0.07 - 2, Math.max(2, unit * 0.04), Math.max(2, unit * 0.04)); } }
      return;
    }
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
    let rot = r.lean * 0.13 + Math.sin(this.t * 40 + r.id * 7) * Math.min(1, r.wob) * 0.22;
    if (Math.abs(r.lean) > 0.85 && spd > 0.75 && Math.random() < 0.35) spark(1, -Math.sign(r.lean));
    let kx = k, ky = k, lift = 0;
    if (r.tuckT > 0.6) { kx = k * 1.05; ky = k * 0.9; } // tucked low for top speed
    if (r.wheelie > 0) { const w = Math.min(1, r.wheelie * 2.5); ky = k * (1 + 0.1 * w); lift = unit * 0.08 * w; rot += Math.sin(this.t * 20) * 0.03 * w; }
    if (r.celebrate > 0) lift += Math.abs(Math.sin(this.t * 10)) * unit * 0.06;
    drawFrameX(g, a, f, sx, sy + shakeY - lift, flip, kx, ky, rot);
    // weapon / fist swoosh arc on swings
    if ((r.act === 'punch' || r.act === 'kick') && r.actT < 0.24) {
      const q = r.actT / 0.24, side = r.actSide, cx = sx + side * unit * 0.12, cy = sy - unit * (r.act === 'kick' ? 0.45 : 0.8);
      const rad = unit * (r.act === 'kick' ? 0.5 : r.weapon ? 0.62 : 0.45);
      const a0 = side > 0 ? -1.4 : Math.PI + 1.4, sweep = side * 2.0;
      g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      g.strokeStyle = r.weapon === 'chain' ? '#d8d8f0' : r.weapon === 'wrench' ? '#ffb040' : r.weapon === 'baton' ? '#7aa0ff' : '#ffffff';
      g.globalAlpha = (1 - q) * (r.weapon ? 0.9 : 0.5); g.lineWidth = Math.max(2, unit * (r.weapon ? 0.07 : 0.045));
      g.beginPath(); g.arc(cx, cy, rad, a0 + sweep * Math.max(0, q - 0.35), a0 + sweep * q, side < 0); g.stroke();
      g.restore();
    }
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
    const mph = Math.round(me.speed / BASE * 150);
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(16, VH - 66, 170, 52); text(String(mph), 120, VH - 26, 22, '#ffe14a', 'right'); text('MPH', 170, VH - 26, 9, '#fff', 'right');
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(VW - 186, VH - 66, 170, 52); text(`${me.place}/${this.riders.length}`, VW - 100, VH - 26, 22, '#ffe14a'); text('POS', VW - 160, VH - 46, 8, '#fff');
    // progress bar
    const fz = this.segs.findIndex((s) => s.finish) * SEG; const bx = VW / 2 - 220, by = VH - 34;
    g.fillStyle = '#1a0d2a'; g.fillRect(bx - 3, by - 3, 446, 12); g.fillStyle = '#4a3a6a'; g.fillRect(bx, by, 440, 6);
    for (const r of this.riders) { const p = clamp(r.z / fz, 0, 1); g.fillStyle = r.kind === 'hero' ? (r.atlas === 'bike_kat' ? '#ff3a4a' : '#9db64a') : '#d8d0e8'; g.fillRect(bx + p * 440 - 3, by - (r.kind === 'hero' ? 7 : 3), 6, r.kind === 'hero' ? 14 : 8); }
    text('RIVERTOWN', bx + 440, by - 8, 7, '#fff', 'right'); text(`${Math.max(0, (fz - me.z) / fz * 4.6).toFixed(1)} MI`, VW / 2, VH - 44, 9, '#fff');
    if (this.state === 'intro') { g.fillStyle = 'rgba(10,4,25,0.55)'; g.fillRect(0, VH / 2 - 70, VW, 110); text('THE RIDE', VW / 2, VH / 2 - 26, 30, '#ff7a20'); text('SOUTHSIDE TO RIVERTOWN', VW / 2, VH / 2 + 14, 14, '#ffe14a'); }
    if (this.state === 'count') text(String(Math.ceil(this.countT / TICK)), VW / 2, VH / 2, 48, '#ffe14a');
    if (this.bannerT > 0 && !(this.state === 'done' && this.resultT > 1.5)) text(this.banner, VW / 2, VH / 2 - 60, 26, '#ffe14a');
    if (this.state === 'race' && this.t < 30 && this.introT >= 0) text(touch.active ? 'STICK STEER · HIT PUNCH · SPECIAL KICK · PULL DOWN BRAKE' : 'HOLD JUMP = GAS · ATTACK = PUNCH · SPECIAL = KICK · DOWN = BRAKE', VW / 2, 96, 9, '#e8e0ff');
    if (this.state === 'done' && this.resultT > 1.5) {
      g.fillStyle = `rgba(10,4,25,${Math.min(0.8, this.resultT - 1.5)})`; g.fillRect(0, 0, VW, VH);
      text('RIDE COMPLETE', VW / 2, 140, 30, '#ffe14a');
      this.heroes.forEach((h, i) => text(`${h.name}  ${h.place}${['ST', 'ND', 'RD'][h.place - 1] || 'TH'} PLACE  ·  RIVALS FLOORED ${h.kos}  ·  $${h.cash}`, VW / 2, 220 + i * 36, 12, i ? '#ff6a7a' : '#5ab4ff'));
      if (this.secrets) text('SECRET SHORTCUT FOUND!', VW / 2, 330, 12, '#9dff7a');
      text('ARRIVING AT RIVERTOWN DOCKS...', VW / 2, 380, 14, '#ff9ad0');
      if (this.resultT > 5) text('PRESS ATTACK', VW / 2, 460, 12, Math.floor(this.t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
    }
    if (this.fade > 0) { g.fillStyle = `rgba(0,0,0,${this.fade})`; g.fillRect(0, 0, VW, VH); }
  }
}
