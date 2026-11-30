import { S } from './settings';
// THE RIDE: pseudo-3D combat motorbike race between stages.
import { Atlas, drawFrame, drawFrameX } from './sprites';
import { HX, HX2, HX3, HX5 } from './defs';
import { BLDG_WIN, BLDG_LIGHT, SKY_WIN, SKY_TOPS } from './lifeData';
import { ART } from './assets';
import { Pad, blankPad, rumble, touch } from './input';
import * as sfx from './audio';

export const VW = 960, VH = 540;
const RIDERW = 250, SEG = 200, ROADW = 2000, LANES = 3, DRAW = 220, CAMH = 820, FOV = 100, PLAYERZ = SEG * 5.5;
const DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180);
const BASE = SEG / (1 / 60) * 1.05; // the old top speed: about one segment a frame
const MAXS = BASE * 1.32;          // top speed (units/s), a third quicker than the first version
const EDGE = 0.9;                   // how far a player's bike can go from the centre line (1 = the road's edge)
const SIZE_UP = 1.75;              // seconds a gang rider rides alongside before attacking
const HERO_K = 1.6;                // a hero off the bike, standing height in bike widths (in proportion with the bike)
const TICK = 0.55;                 // seconds per number in the 3-2-1 countdown
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (a: number, b: number, p: number) => a + (b - a) * ((-Math.cos(p * Math.PI) / 2) + 0.5);

interface Seg { i: number; z: number; curve: number; y: number; y2: number; sprites: { k: string; x: number; f: number; s: number }[]; dark: boolean; city: number; finish?: boolean; start?: boolean;
  // scenery and hazards (stage 3)
  tunnel?: boolean; portal?: boolean; overpass?: boolean; arch?: string; crowd?: boolean; oil?: number; cross?: boolean; block?: number; barrel?: number; mark?: { name: string; side: number; col: string; neon: string }; shortcut?: boolean; scArrow?: boolean;
  // ride 2: spike strips (lane centres), launch ramps, slalom cones, checkpoints
  spikes?: number[]; ramp?: number; cone?: number[]; checkpoint?: boolean; police?: boolean; works?: number }
const G = 9000 * 1.32;                      // gravity for jumps (world units / s^2)
const AIR_MAX = 340;                        // highest a bike can get above the road (world units)
const TAUNTS: Record<string, string[]> = { JACKAL: ['NOBODY GETS THROUGH!', 'END OF THE ROAD!'], SAINT: ['GOING SOMEWHERE, SUGAR?', 'NOT THIS WAY!'], RUSTY: ["YOU'RE SCRAP!", 'THIS ROAD IS OURS!'], OFFICER: ['PULL OVER!', 'LICENCE AND REGISTRATION!'], KAT: ['SEE YA!', 'TOO EASY!'], BRICK: ['OUTTA MY ROAD!', 'LATER!'] };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// road atlas: lamp 0, hydrant 1, sign 2, billboard 3, cone 4, rail 5, buildings 6-8. traffic atlas: taxi 0, sedan 1, truck 2, bus 3
// frames in the bike sheets
export const BF = { straight: 0, leanL: 1, leanR: 2, punchL: 3, punchR: 4, kickL: 5, kickR: 6, crash: 7, glanceL: 8, backL: 9, glanceR: 10, backR: 11 };
const LOOK = 0.75; // seconds a look over the shoulder lasts
export interface Rider {
  id: number; kind: 'hero' | 'rival'; name: string; atlas: string; frBase: number; frames?: number[]; // rivals: [straight, lean, attack, fall]
  z: number; x: number; speed: number; maxSpeed: number; accel: number; hp: number; maxHp: number;
  act: string; actT: number; actSide: number; crashT: number; out: boolean; hitDone: boolean; place: number;
  weapon: string | null; cpu: boolean; device: string; pad: Pad; slot: number; cash: number; kos: number; finished: boolean; finishT: number;
  aiLane: number; aiCool: number; aggro: number; gang: string; lastHit: Rider | null; flash: number;
  lean: number; crashSide: number; steerS: number; combo: number; comboT: number;
  // stage 3: jumps, wobble, tuck, oil, shortcut, celebration, taunts, last screen position
  ay: number; vAir: number; air: number; inAir: boolean; airT: number; wob: number; tuckT: number; oilT: number; alley: number; usedShortcut: boolean;
  celebrate: number; wheelie: number; bubble: { text: string; t: number } | null; tauntCool: number; sx: number; sy: number; unit: number;
  // ride 2: nitro, slipstream, shoves, crash style, auto-aim target, grabs, rocket start, boss, weapon wear
  nitro: number; boostT: number; slipT: number; pushX: number; crashKind: string; crashVX: number; lastHitT: number; target: Rider | null; grabFoe: Rider | null;
  gasAt: number; rev: number; revCool: number; closeT: number; siren: boolean; stunT: number; bumpCool: number; startDone: boolean; bogT: number; whooshCool: number; boss: boolean; wuses: number; bigAir: boolean; bottleCool: number;
  // fair play: attack wind-up, safe time after a knock, soft lanes, kerb rumble
  dismT: number; saluted: boolean; skid: number; skidDir: number; tellT: number; tellKick: boolean; safeT: number; laneTo: number; stickDir: number; stickT: number; edgeT: number; brk: boolean; guard: Rider | null; guardT: number;
  // a glance over the shoulder at whatever is coming up behind
  look?: number; lookSide?: number; lookCd?: number;
}
interface Car { z: number; x: number; speed: number; k: string; w: number; wrong?: [number, number] }

// the rides between stages: the same road, each leg with its own route names
export const RIDE_LEGS: Record<number, { title: string; to: string; arrive: string; arch: [string, string, string] }> = {
  1: { title: 'SOUTHSIDE TO RIVERTOWN', to: 'RIVERTOWN', arrive: 'ARRIVING AT RIVERTOWN DOCKS...', arch: ['THE RIDE  ·  KESSLER AVE', 'HARLOW BRIDGE', 'RIVERTOWN DOCKS'] },
  2: { title: 'RIVERTOWN TO MIDTOWN', to: 'MIDTOWN', arrive: 'ARRIVING AT THE ROLLER PALACE...', arch: ['THE RIDE  ·  PIER ROAD', 'HARLOW BRIDGE', 'MIDTOWN'] },
  3: { title: 'MIDTOWN TO ROUTE 9', to: 'ROUTE 9', arrive: 'ARRIVING AT THE ROUTE 9 OVERPASS...', arch: ['THE RIDE  ·  NEON STRIP', 'EAST RIVER BRIDGE', 'ROUTE 9'] },
  4: { title: 'ROUTE 9 TO THE GREY LINE', to: 'GREY LINE', arrive: 'ARRIVING AT GREY LINE STATION...', arch: ['THE RIDE  ·  ROUTE 9', 'HARLOW BRIDGE', 'CENTRAL'] },
  5: { title: 'CENTRAL TO CRANE TOWER', to: 'CRANE TOWER', arrive: 'ARRIVING AT CRANE TOWER...', arch: ['THE RIDE  ·  CENTRAL', 'FINANCIAL DISTRICT', 'CRANE TOWER'] },
};
export class Ride {
  static leg = 1;
  leg = Ride.leg;
  sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  god = false;
  segs: Seg[] = []; len = 0; riders: Rider[] = []; heroes: Rider[] = []; cars: Car[] = [];
  scSeg = -99; secrets = 0; camZ = 0; camX = 0; t = 0; state: 'intro' | 'count' | 'race' | 'done' = 'intro'; countT = 0; introT = 0;
  get dimAt() { return this.timeUp ? 1.5 : 4.6; } // the results card waits for the salute
  skyEvt: { k: string; t: number; dur: number; y: number; dir: number; msg?: string } | null = null; skyNext = 10; // a plane, the blimp or the black helicopter crossing the sky now and then
  result = ''; resultT = 0; banner = ''; bannerT = 0; shake = 0; skyOff = 0; fade = 1;
  finishOrder: Rider[] = []; onDone: () => void = () => {};
  smoke: { x: number; y: number; vx: number; vy: number; t: number; life: number; r: number }[] = [];
  confetti: { x: number; y: number; vx: number; vy: number; t: number; c: string; r: number }[] = [];
  floats: { x: number; y: number; text: string; t: number; c: string }[] = [];
  crossSeg = 0; trainT = 0; trainStarted = false; bellT = 0; flashT = 0; boltT = 6; rain: { x: number; y: number }[] = [];
  nearLayer: HTMLCanvasElement | null = null; stars: [number, number, number][] = [];
  // ride 2
  stopT = 0; fovK = 1; timeLeft = 75; respawnT = 0; engaged = new Set<Rider>(); timeUp = false; tickS = 99; cps: number[] = []; cpNext = 0; goAt = -9; respawns = 0; wrongA = 0; wrongB = 0; police: number[] = []; policeNext = 0; sirenBeat = 0;
  impacts: { x: number; y: number; t: number; big: boolean }[] = [];
  bottles: { z: number; x: number; z0: number; x0: number; tz: number; tx: number; t: number; dur: number }[] = [];
  fires: { z: number; x: number; t: number }[] = [];
  works: [number, number][] = []; worksNext = 0;
  calmT = 0; warmEnd = 1400 * SEG; // a breather after each knockdown; the warm-up stretch has lone, unarmed riders and no police
  boss: Rider | null = null; bossSeg = 0; bossEnd = 0; bossState: 'wait' | 'on' | 'done' = 'wait';
  // VIPER's chase in stages: chain from range, ramming, calling the pack, then one on one
  vPhase = 0; vT = 0; vStage = 0; vCool = 2; vPack: Rider[] = []; lash: { from: Rider; to: Rider; t: number; hit: boolean } | null = null;
  constructor(heroes: { hero: 'brick' | 'kat'; device: string; score?: number }[]) {
    this.build();
    heroes.forEach((h, i) => {
      const r = this.mkRider('hero', h.hero === 'kat' ? 'KAT' : 'BRICK', 'bike_' + h.hero, 0);
      r.slot = i; r.device = h.device; r.cpu = h.device === 'cpu'; r.cash = h.score || 0;
      r.maxSpeed = h.hero === 'kat' ? MAXS * 1.0 : MAXS * 0.95; r.accel = h.hero === 'kat' ? MAXS / 4.2 : MAXS / 4.8; r.maxHp = r.hp = h.hero === 'brick' ? 120 : 100;
      r.x = i === 0 ? -0.3 : 0.3; r.z = SEG * 6; this.heroes.push(r); this.riders.push(r);
    });
    const gangs: [string, number, string][] = [['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['RUSTY', 2, 'RUST DOGS'], ['JACKAL', 0, 'CHROME JACKALS'], ['SAINT', 1, 'NEON SAINTS'], ['OFFICER', 3, 'HARLOW PD']];
    const n = 8 - this.heroes.length;
    for (let i = 0; i < n; i++) {
      const [nm, t, gang] = gangs[i % gangs.length];
      const r = this.mkRider('rival', nm, 'rivals', t * 4); r.gang = gang;
      r.z = SEG * (4.9 - (i % 3) * 0.35 - Math.floor(i / 3) * 0.6); r.x = [-0.75, 0.75, -0.75, 0.75, -0.8, 0.8][i % 6];   // the gangs wait just out of sight behind you and roll straight up beside you
      r.maxSpeed = MAXS * rnd(0.86, 0.97); r.accel = MAXS / rnd(2.6, 3.6); r.hp = r.maxHp = t === 3 ? 20 : 16; r.aggro = rnd(0.5, 1);
      r.weapon = null; // the opening pack rides empty-handed; weapons come out after the warm-up
      if (nm === 'OFFICER') { r.out = true; r.z = 0; r.speed = 0; } // the police join in later
      this.riders.push(r);
    }
    // traffic: none on the grid, and spread well apart so the ride is about fighting the gangs
    for (let z = SEG * 300; z < this.len - SEG * 60; z += SEG * rnd(75, 125)) if (Math.abs(z / SEG - this.crossSeg) > 30 && (z / SEG < this.wrongA - 20 || z / SEG > this.wrongB + 20)) this.spawnCar(z);
    // a one-way street the wrong way round: oncoming cars in the left two lanes
    for (let i = 0; i < 5; i++) this.cars.push({ z: (this.wrongA + 20 + i * 50) * SEG, x: i % 2 ? -0.66 : 0, speed: -MAXS * rnd(0.22, 0.32), k: i % 3 ? 'taxi' : 'sedan', w: 720, wrong: [this.wrongA * SEG, this.wrongB * SEG] });
    for (const r of this.riders) r.ay = this.groundY(r.z);
    for (let i = 0; i < 140; i++) this.rain.push({ x: Math.random() * VW, y: Math.random() * VH });
    for (let i = 0; i < 90; i++) this.stars.push([Math.random() * 2400, Math.random() * VH * 0.42, Math.random()]);
  }
  groundY(z: number) { const s = this.seg(z); return s.y + (s.y2 - s.y) * ((z % SEG) / SEG); }
  slopeAt(z: number) { return (this.groundY(z + SEG) - this.groundY(z - SEG)) / (2 * SEG); }
  say(r: Rider, text: string) { r.bubble = { text, t: 0 }; r.tauntCool = rnd(5, 9); }
  mkRider(kind: 'hero' | 'rival', name: string, atlas: string, frBase: number): Rider {
    return { id: Math.random(), kind, name, atlas, frBase, z: 0, x: 0, speed: 0, maxSpeed: MAXS, accel: MAXS / 5, hp: 100, maxHp: 100, act: 'ride', actT: 0, actSide: 1, crashT: 0, out: false, hitDone: false, place: 0,
      weapon: null, cpu: true, device: '', pad: blankPad(), slot: -1, cash: 0, kos: 0, finished: false, finishT: 0, aiLane: rnd(-0.7, 0.7), aiCool: rnd(1, 3), aggro: 1, gang: '', lastHit: null, flash: 0, lean: 0, crashSide: 1, steerS: 0, combo: 0, comboT: -9,
      ay: 0, vAir: 0, air: 0, inAir: false, airT: 0, wob: 0, tuckT: 0, oilT: 0, alley: 0, usedShortcut: false, celebrate: 0, wheelie: 0, bubble: null, tauntCool: rnd(2, 6), sx: -999, sy: -999, unit: 0,
      nitro: 0, boostT: 0, slipT: 0, pushX: 0, crashKind: 'tumble', crashVX: 0, lastHitT: -9, target: null, grabFoe: null, gasAt: 99, rev: 0, revCool: 0, closeT: 0, siren: false, stunT: 0, bumpCool: 0, startDone: true, bogT: 0, whooshCool: 0, boss: false, wuses: 8, bigAir: false, bottleCool: rnd(6, 10), dismT: 0, saluted: false, skid: 0, skidDir: 1, tellT: 0, tellKick: false, safeT: 0, laneTo: 9, stickDir: 0, stickT: 0, edgeT: 0, brk: false, guard: null, guardT: 0 };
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
    }
    // ---- stage 3 scenery and hazards ----
    const S = this.segs; const c1 = S.findIndex((q) => q.city === 1), c2 = S.findIndex((q) => q.city === 2);
    const tunnel = (a: number, b: number) => { for (let i = a; i < b; i++) { S[i].tunnel = true; S[i].sprites = []; } S[a].portal = true; };
    tunnel(900, 1040); tunnel(c2 + 1000, c2 + 1110);
    for (const e of [480, 1480, 1880]) { S[e].overpass = true; S[e].sprites = S[e].sprites.filter((q) => q.k !== 'board'); }
    { const L = (RIDE_LEGS[Ride.leg] || RIDE_LEGS[1]).arch; S[14].arch = L[0]; S[c1 + 4].arch = L[1]; S[c2 + 4].arch = L[2]; } S[fin - 1].arch = 'FINISH';
    for (let i = 2; i < 46; i += 2) S[i].crowd = true;
    for (let i = fin - 44; i < Math.min(S.length, fin + 24); i += 2) S[i].crowd = true;
    this.crossSeg = c2 + 450; // the level crossing and its train were taken out (Philip, 28 Nov); the spot just keeps the road clear
    const SC = 1250; S[SC].shortcut = true; this.scSeg = SC; for (let i = SC - 48; i < SC; i += 12) S[i].scArrow = true;
    for (let i = SC - 24; i < SC + 10; i++) S[i].sprites = S[i].sprites.filter((q) => q.x < 0 || q.x > 2.2);
    for (let i = 300; i < fin - 100; i += 150 + Math.floor(R() * 120)) { const q = S[i]; if (!q.tunnel && q.city !== 1 && Math.abs(i - this.crossSeg) > 40 && Math.abs(i - SC) > 20) q.oil = [-0.6, 0, 0.6][Math.floor(R() * 3)] + (R() - 0.5) * 0.2; }
    for (let i = c2 + 150; i < fin - 150; i += 230) { const q = S[i]; if (!q.tunnel && Math.abs(i - this.crossSeg) > 40 && q.oil === undefined) q.block = R() < 0.5 ? -0.66 : 0.66; }
    for (let i = c2 + 20; i < fin - 60; i += 37) if (!S[i].tunnel) S[i].barrel = i % 2 ? 1.5 : -1.5;
    const marks: [number, string, number, string, string][] = [[260, 'THE ROXY', -1, '#6a2030', '#ff4a8a'], [640, "DOT'S DINER", 1, '#2a4a6a', '#4af0ff'], [1700, 'PAWN', -1, '#4a3420', '#ffd24a'], [c2 + 700, 'PIER 9', 1, '#2a3238', '#9dff7a'], [c2 + 1400, 'CRANE CORP', -1, '#20202a', '#ff6a3a']];
    for (const [i, name, side, col, neon] of marks) { S[i].mark = { name, side, col, neon }; for (let j = i - 3; j < i + 4; j++) S[j].sprites = S[j].sprites.filter((q) => Math.sign(q.x) !== side || Math.abs(q.x) < 1.6); }
    // ---- ride 2 pacing ----
    const clearAt = (i: number) => { for (let j = i - 6; j < i + 6; j++) { delete S[j].oil; delete S[j].block; } };
    // launch ramps in one lane
    for (const i of [360, 760, 1360, 1820, c2 + 300, c2 + 1250, c2 + 1650]) if (S[i] && !S[i].tunnel && i < fin - 60) { clearAt(i); S[i].ramp = [-0.66, 0, 0.66][Math.floor(R() * 3)]; }
    // road works: cones taper in and tape off one outer lane, and beyond them the road isn't finished (bare dirt and rubble)
    for (const [a, L] of [[420, 0.66], [1150, -0.66], [c2 + 560, 0.66]] as [number, number][]) {
      const n = 80, edge = L > 0 ? 0.36 : -0.36, outer = L > 0 ? 0.95 : -0.95; this.works.push([a, L]);
      for (let i = a - 6; i < a + n + 6; i++) { delete S[i].oil; delete S[i].block; delete S[i].ramp; delete S[i].spikes; }
      for (let i = a + 6; i < a + n - 6; i++) S[i].works = L;
      const put = (i: number, x: number) => { (S[i].cone ||= []).push(x); S[i].sprites.push({ k: 'cone', x, f: 4, s: 1 }); };
      for (let k = 0; k <= 10; k += 2) put(a + k, outer + (edge - outer) * k / 10);
      for (let i = a + 14; i < a + n - 12; i += 5) put(i, edge);
      for (let k = 0; k <= 10; k += 2) put(a + n - 10 + k, edge + (outer - edge) * k / 10);
    }
    // the wrong-way stretch at the end of Southside
    this.wrongA = 1900; this.wrongB = 2120; S[this.wrongA - 4].arch = 'WRONG WAY!  ONCOMING TRAFFIC';
    // checkpoints add time to the clock
    for (const i of [1100, 2200, 3300, 4400]) if (i < fin - 120) { let j = i; while (S[j].arch || S[j].tunnel || S[j].overpass) j += 3; S[j].checkpoint = true; S[j].arch = 'CHECKPOINT'; this.cps.push(j); }
    // police blocks on the docks: spike strips across two lanes, one gap to find
    for (const i of [c2 + 820, c2 + 1330]) { clearAt(i); const gap = Math.floor(R() * 3); S[i].spikes = [-0.66, 0, 0.66].filter((_, k) => k !== gap); for (let j = i - 2; j < i + 3; j++) S[j].police = true; this.police.push(i); }
    // the Chrome Jackals' leader rides out on the bridge
    this.bossSeg = c2 + 700; this.bossEnd = fin - 60;
  }
  engineLevel() { const me = this.heroes.find((h) => !h.cpu) || this.heroes[0]; if (this.state === 'intro' || this.state === 'count') return Math.max(this.state === 'intro' ? 0.1 : 0.15, 0.15 + 0.8 * me.rev); return me.act === 'crash' ? 0.15 : 0.15 + 0.85 * me.speed / MAXS; }
  seg(z: number) { const n = this.segs.length; return this.segs[((Math.floor(z / SEG) % n) + n) % n]; }

  // ---------- update ----------
  update(dt: number, pads: Record<string, Pad>) {
    if (this.god) for (const h of this.heroes) { h.hp = h.maxHp; h.out = false; }
    this.t += dt; if (this.bannerT > 0) this.bannerT -= dt;
    for (const p of this.sparks) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; }
    this.sparks = this.sparks.filter((p) => p.t < p.life); if (this.shake > 0) this.shake -= dt * 20;
    for (const p of this.smoke) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 40; } this.smoke = this.smoke.filter((p) => p.t < p.life);
    for (const p of this.confetti) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; p.vx *= 0.99; } this.confetti = this.confetti.filter((p) => p.t < 4 && p.y < VH + 20);
    for (const f of this.floats) f.t += dt; this.floats = this.floats.filter((f) => f.t < 1.4);
    if (this.flashT > 0) this.flashT -= dt;
    for (const f of this.impacts) f.t += dt; this.impacts = this.impacts.filter((f) => f.t < 0.28);
    // hit-stop: the world nearly freezes for a few frames when a blow lands
    if (this.stopT > 0) { this.stopT -= dt; dt *= 0.08; }
    // level crossing: a freight train rolls across when the leading hero gets close
    const lead = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
    if (this.trainT > 0) { this.trainT -= dt; this.bellT -= dt; if (this.bellT <= 0 && Math.abs(lead.z - this.crossSeg * SEG) < SEG * 290) { this.bellT = 0.45; sfx.play('bell'); } }
    // storm over the bridge
    if (this.seg(this.camZ + PLAYERZ).city === 1 && this.state === 'race') { this.boltT -= dt; if (this.boltT <= 0) { this.boltT = rnd(5, 9); this.flashT = 0.22; setTimeout(() => sfx.play('thunder'), 250); } }
    // burnout smoke on the grid
    if (this.state === 'count' || (this.state === 'intro' && this.introT > 0.6)) for (const h of this.heroes) if (h.sx > -900 && Math.random() < 0.6) this.smoke.push({ x: h.sx + rnd(-0.12, 0.12) * h.unit, y: h.sy - rnd(0, 0.06) * h.unit, vx: rnd(-90, 90), vy: -rnd(20, 70), t: 0, life: rnd(0.8, 1.4), r: h.unit * 0.1 });
    if (this.fade > 0 && this.state !== 'done') this.fade = Math.max(0, this.fade - dt * 1.5);
    for (const h of this.heroes) if (!h.cpu) h.pad = pads[h.device] || blankPad();
    // revving on the grid: hold GAS before the start and the engine screams, let go and it drops back to idle
    if (this.state === 'intro' || this.state === 'count') for (const h of this.heroes) {
      if (h.cpu) continue;
      h.revCool -= dt; h.rev = h.pad.jump ? Math.min(1, h.rev + dt * 3.2) : Math.max(0, h.rev - dt * 2.4);
      if (h.pad.jumpP && h.revCool <= 0) { sfx.play('rev'); h.revCool = 0.45; rumble(h.device, 0.35, 120); }
      if (h.rev > 0.4 && h.sx > -900 && Math.random() < h.rev) this.smoke.push({ x: h.sx + rnd(-0.15, 0.15) * h.unit, y: h.sy - rnd(0, 0.05) * h.unit, vx: rnd(-130, 130), vy: -rnd(20, 80), t: 0, life: rnd(0.6, 1.1), r: h.unit * 0.09 });
    } else for (const h of this.heroes) h.rev = 0;
    if (this.state === 'intro') { this.introT += dt; if (this.introT > 1.3 || (this.introT > 0.3 && this.heroes.some((h) => !h.cpu && (h.pad.attackP || h.pad.startP)))) { this.state = 'count'; this.countT = TICK * 3 - 0.01; sfx.play('beep'); for (const h of this.heroes) h.gasAt = 99; } }
    else if (this.state === 'count') {
      // rocket start: hit the gas right as the lights go, not before
      for (const h of this.heroes) if (!h.cpu) { if (h.pad.jumpP) h.gasAt = this.countT; if (!h.pad.jump) h.gasAt = 99; }
      if (this.countT - dt <= 0) { this.goAt = this.t; for (const h of this.heroes) { if (h.cpu) continue; if (h.gasAt <= 0.3) this.rocket(h); else if (h.gasAt < 99) { h.bogT = 0.9; h.startDone = true; this.banner = 'TOO EARLY!'; this.bannerT = 0.9; sfx.play('skid'); } else h.startDone = false; } }
      const was = Math.ceil(this.countT / TICK); this.countT -= dt; if (Math.ceil(this.countT / TICK) !== was && this.countT > 0) sfx.play('beep'); if (this.countT <= 0) { this.state = 'race'; sfx.play('go'); sfx.say('a_go', 2); this.banner = 'GO!'; this.bannerT = 1; for (const h of this.heroes) h.wheelie = 1.0; sfx.play('rev'); } }
    const racing = this.state === 'race' || this.state === 'done';
    if (this.state === 'race') this.raceEvents(dt);
    // only the two closest gang riders (plus VIPER) take you on at once; the rest circle and wait their turn
    this.engaged.clear(); if (this.calmT > 0) this.calmT -= dt;
    const warm = lead.z < this.warmEnd;
    if (this.calmT <= 0) for (const h of this.heroes) this.riders.filter((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && !o.boss && Math.abs(o.z - h.z) < SEG * 9).sort((a, b) => Math.abs(a.z - h.z) - Math.abs(b.z - h.z)).slice(0, warm ? 1 : 2).forEach((o) => this.engaged.add(o));
    if (this.boss) { if (this.vPhase === 3 && this.bossState === 'on') this.engaged.clear(); this.engaged.add(this.boss); }
    for (const r of this.riders) this.updateRider(r, dt, racing);
    // traffic waits until GO; wrong-way cars loop round their one-way stretch
    // once a player is over the line, clear the traffic behind them so nothing drives through the finish
    { const fin = this.heroes.filter((h) => h.finished && !h.cpu); if (fin.length) { const hz = Math.max(...fin.map((h) => h.z)); this.cars = this.cars.filter((c) => !c.wrong && c.z > hz + SEG * 40); } }
    if (racing) for (const c of this.cars) { const wk = this.seg(c.z + SEG * 14).works ?? this.seg(c.z).works; if (wk !== undefined && c.x * wk > 0) c.x = Math.sign(c.x) * Math.max(0, Math.abs(c.x) - dt * 0.8); c.z += c.speed * dt; if (c.wrong) { if (c.z < c.wrong[0]) c.z = c.wrong[1]; } else if (c.z > this.len) c.z -= this.len; }
    for (const b of this.bottles) { b.t += dt; const p = Math.min(1, b.t / b.dur); b.z = b.z0 + (b.tz - b.z0) * p; b.x = b.x0 + (b.tx - b.x0) * p; if (p >= 1) { this.fires.push({ z: b.tz, x: b.tx, t: 3.2 }); sfx.play('glass'); } }
    this.bottles = this.bottles.filter((b) => b.t < b.dur); for (const f of this.fires) f.t -= dt; this.fires = this.fires.filter((f) => f.t > 0);
    this.combat();
    // places
    const order = [...this.riders].sort((a, b) => (b.finished ? 1e9 - b.finishT * 1000 : b.z) - (a.finished ? 1e9 - a.finishT * 1000 : a.z));
    order.forEach((r, i) => (r.place = i + 1));
    // camera: behind the rear-most human hero (both stay on screen)
    const hs = this.heroes.filter((h) => !h.cpu); const ref = hs.length ? hs : this.heroes;
    const rear = ref.reduce((a, b) => (a.z < b.z ? a : b));
    const front = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
    if (front.z - rear.z > SEG * 24) front.speed = Math.min(front.speed, rear.speed); // keep the pair together
    // the camera pulls in and the view widens as the speed builds (keeps your bike the same size)
    { const me = ref[0], sp = me.speed / MAXS; const want = 1 - 0.1 * clamp((sp - 0.7) / 0.3, 0, 1) - (me.boostT > 0 ? 0.16 : 0); this.fovK += (want - this.fovK) * Math.min(1, dt * 3); }
    this.camZ = rear.z - PLAYERZ * this.fovK; this.camX += ((ref.reduce((s, h) => s + h.x, 0) / ref.length) * ROADW * 0.75 - this.camX) * Math.min(1, dt * 4);
    if (this.state === 'race' && (this.heroes.some((h) => !h.cpu) ? this.heroes.filter((h) => !h.cpu) : this.heroes).every((h) => h.finished)) { this.state = 'done'; this.resultT = 0; this.onDone(); }
    if (this.state === 'done') this.resultT += dt;
    if (this.skyEvt) { this.skyEvt.t += dt; if (this.skyEvt.t > this.skyEvt.dur) { this.skyEvt = null; this.skyNext = rnd(18, 28); } }
    else if (this.state === 'race' && (this.skyNext -= dt) <= 0) { const k = pick(['plane', 'blimp', 'heli', 'banner']); this.skyEvt = { k, t: 0, dur: k === 'blimp' ? 24 : k === 'plane' ? 15 : k === 'banner' ? 17 : 11, y: rnd(0.21, 0.3), dir: Math.random() < 0.5 ? 1 : -1, msg: pick(["EAT AT DOT'S", 'ROXY TONITE', 'GO KAT GO!', 'HARLOW FM']) }; }
    this.skyOff += this.seg(this.camZ + SEG * 4).curve * rear.speed / MAXS * dt * 0.02;
  }
  rocket(h: Rider) {
    h.startDone = true; h.speed = Math.max(h.speed, MAXS * 0.72); h.nitro = Math.min(100, h.nitro + 30); h.wheelie = 1.3;
    this.banner = 'ROCKET START!'; this.bannerT = 1.2; sfx.play('dash'); sfx.play('rev'); rumble(h.device, 0.8, 200);
    if (h.sx > -900) for (let i = 0; i < 14; i++) this.smoke.push({ x: h.sx + rnd(-0.2, 0.2) * h.unit, y: h.sy, vx: rnd(-200, 200), vy: -rnd(10, 80), t: 0, life: rnd(0.6, 1.1), r: h.unit * 0.09 });
  }
  float(r: Rider, text: string, c = '#ffe14a') { if (r.sx > -900) this.floats.push({ x: r.sx, y: r.sy - r.unit * 1.4, text, t: 0, c }); }
  // per-frame race rules: clock, checkpoints, the gang boss, police warnings, fresh rivals
  raceEvents(dt: number) {
    const hs = this.heroes.filter((h) => !h.cpu); const ref = hs.length ? hs : this.heroes; const lead = ref.reduce((a, b) => (a.z > b.z ? a : b));
    for (const h of this.heroes) if (!h.startDone && this.t - this.goAt < 0.3 && h.pad.jumpP) this.rocket(h); else if (this.t - this.goAt >= 0.3) h.startDone = true;
    // the cops: once a player blows past one, his lights and siren come on and he gives chase
    for (const o of this.riders) if (o.name === 'OFFICER' && !o.out && !o.siren && o.act !== 'crash' && ref.some((h) => h.z > o.z - SEG * 0.5 && h.z - o.z < SEG * 3 && Math.abs(h.x - o.x) < 1.2)) { o.siren = true; o.aggro *= 1.4; this.say(o, 'PULL OVER!'); }
    this.sirenBeat -= dt;
    if (this.sirenBeat <= 0) { this.sirenBeat = 1.1; let v = 0; for (const o of this.riders) if (o.siren && !o.out) v = Math.max(v, 1 - Math.abs(o.z - lead.z) / (SEG * 35)); sfx.siren(Math.max(0, v) * (this.state === 'race' ? 1 : 0)); }
    // the clock
    if (!ref.every((h) => h.finished)) {
      this.timeLeft -= dt; const s = Math.ceil(this.timeLeft); if (s !== this.tickS) { this.tickS = s; if (s <= 10 && s > 0) sfx.play('beep'); }
      if (this.timeLeft <= 0) { this.timeLeft = 0; this.timeUp = true; this.banner = 'TIME UP!'; this.bannerT = 3; sfx.play('error'); for (const h of this.heroes) if (!h.finished) { h.finished = true; h.finishT = this.t; } this.state = 'done'; this.resultT = 0; this.onDone(); return; }
    }
    if (this.cpNext < this.cps.length && lead.z >= this.cps[this.cpNext] * SEG) { this.cpNext++; this.timeLeft += 35; this.banner = 'CHECKPOINT! +35 SEC'; this.bannerT = 1.4; sfx.play('confirm'); for (const h of this.heroes) h.cash += 1000; }
    // VIPER, the Chrome Jackals' leader, rides out on the bridge and sticks with you until one of you goes down
    if (this.bossState === 'wait' && lead.z > this.bossSeg * SEG) {
      const b = this.mkRider('rival', 'VIPER', 'rivals', 0); b.boss = true; b.gang = 'CHROME JACKALS'; b.hp = b.maxHp = 80; b.weapon = 'chain'; b.maxSpeed = MAXS * 1.02; b.accel = MAXS / 2.2; b.aggro = 1.8;
      b.z = lead.z + SEG * 9; b.x = lead.x > 0 ? -0.5 : 0.5; b.speed = MAXS * 0.9; b.ay = this.groundY(b.z); this.riders.push(b); this.boss = b; this.bossState = 'on';
      this.banner = 'VIPER AHEAD! CATCH HIM!'; this.bannerT = 2.2; sfx.play('boss'); this.say(b, 'CATCH ME IF YOU CAN!');
    }
    if (this.bossState === 'on' && this.boss) this.viper(dt);
    if (this.bossState === 'on' && this.boss) { const b = this.boss; if (b.hp <= 0 || b.out) this.bossState = 'done'; else if (lead.z > this.bossEnd * SEG) { this.riders = this.riders.filter((o) => o !== b); this.bossState = 'done'; this.banner = 'VIPER GOT AWAY!'; this.bannerT = 1.6; } }
    // road works warning
    if (this.worksNext < this.works.length && lead.z > (this.works[this.worksNext][0] - 70) * SEG) { const L = this.works[this.worksNext][1]; this.worksNext++; this.banner = `ROAD WORKS! ${L > 0 ? 'RIGHT' : 'LEFT'} LANE CLOSED`; this.bannerT = 1.6; sfx.play('bell'); }
    // police block warning
    if (this.policeNext < this.police.length && lead.z > (this.police[this.policeNext] - 140) * SEG) { const sp = this.segs[this.police[this.policeNext]].spikes || []; const gap = [-0.66, 0, 0.66].findIndex((l) => !sp.includes(l)); this.policeNext++; this.banner = 'POLICE BLOCK! GAP ' + (['LEFT', 'MIDDLE', 'RIGHT'][gap] || 'AHEAD') + '!'; this.bannerT = 1.8; sfx.play('bell'); }
    // keep the fight going: when fewer than two gang riders are near, a fresh one roars in from behind
    const fin = (this.segs.length - 40) * SEG;
    this.respawnT -= dt;
    const warm = lead.z < this.warmEnd;
    if (lead.z < fin - SEG * 250 && this.respawns < 30 && this.respawnT <= 0 && this.calmT <= 0) {
      const near = this.riders.filter((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && Math.abs(o.z - lead.z) < SEG * 45).length;
      const spare = this.riders.find((o) => o.kind === 'rival' && !o.boss && !(warm && o.name === 'OFFICER') && (o.out || o.z < this.camZ - SEG * 80 || o.z > lead.z + SEG * 70));
      if (near < 2 && spare) {
        this.respawns++; this.respawnT = 2.5; const t = Math.floor(spare.frBase / 4);
        Object.assign(spare, { out: false, act: 'ride', actT: 0, crashT: 0, hp: spare.maxHp, z: lead.z - SEG * rnd(1.6, 2.4), x: lead.x > 0 ? -0.8 : 0.8, speed: lead.speed + MAXS * 0.12, wob: 0, flash: 0, pushX: 0, inAir: false, air: 0, finished: false, lastHit: null, target: null, grabFoe: null });
        spare.ay = this.groundY(spare.z); spare.weapon = warm ? null : t === 0 ? 'chain' : t === 2 ? 'wrench' : t === 3 ? 'baton' : null; spare.siren = false; spare.tauntCool = 0; this.say(spare, pick(TAUNTS[spare.name] || ['HEY!']));
      }
    }
  }
  vTarget() { const b = this.boss; if (!b) return null; return this.heroes.filter((h) => !h.out && h.act !== 'crash').sort((a, c) => Math.abs(a.z - b.z) - Math.abs(c.z - b.z))[0] || null; }
  viper(dt: number) {
    const b = this.boss!; const k = b.hp / b.maxHp; this.vCool -= dt;
    if (this.lash) {
      const l = this.lash; l.t += dt;
      if (!l.hit && l.t >= 0.4) { l.hit = true; if (l.to.act !== 'crash' && !l.to.out && Math.abs(l.to.z - b.z) < SEG * 3 && Math.abs(l.to.x - b.x) < 1.35) this.landHit(b, l.to, 11, Math.sign(l.to.x - b.x) || 1, true, 'CHAIN LASH!'); else sfx.play('swing'); }
      if (l.t > 0.6) this.lash = null;
    }
    if (b.act === 'crash' || b.stunT > 0) return;
    const tg = this.vTarget(); if (!tg || this.vCool > 0 || this.state !== 'race') return;
    const ahead = b.z - tg.z, dx = Math.abs(tg.x - b.x);
    if (ahead > SEG * 1.6 && ahead < SEG * 14) {
      // out in front: a Molotov over his shoulder into your path
      this.vCool = k < 0.5 ? rnd(1.5, 2.2) : rnd(2.2, 3.2);
      const tz = tg.z + tg.speed * 0.9 + SEG * rnd(2, 4);
      this.bottles.push({ z: b.z, x: b.x, z0: b.z, x0: b.x, tz, tx: clamp(tg.x + rnd(-0.12, 0.12), -0.85, 0.85), t: 0, dur: 0.8 });
      this.say(b, pick(['BURN!', 'HEADS UP!', 'COME AND GET ME!', 'TOO SLOW!'])); sfx.play('swing');
    } else if (Math.abs(ahead) < SEG * 2.5 && dx > 0.3 && dx < 1.3 && !this.lash) { this.lash = { from: b, to: tg, t: 0, hit: false }; this.vCool = rnd(1.8, 2.6); this.say(b, 'EAT CHAIN!'); sfx.play('whoosh'); }
  }
  // every so often a hero checks over a shoulder: towards a gang rider or car coming up behind if there is one
  updateLook(r: Rider, dt: number) {
    if (r.look === undefined) { r.look = 0; r.lookSide = 1; r.lookCd = rnd(3, 5); }
    if (r.look! > 0) { r.look! -= dt; if (r.act !== 'ride' || r.out || r.finished) r.look = 0; return; }
    r.lookCd! -= dt;
    const behind = (z: number) => z < r.z - SEG * 0.5 && z > r.z - SEG * 16;
    const near = [...this.riders.filter((o) => o.kind === 'rival' && !o.out && behind(o.z)).map((o) => o.x), ...this.cars.filter((c) => !c.wrong && behind(c.z)).map((c) => c.x)];
    // something new closing in gets a quick look sooner
    if (near.length && r.lookCd! > 1.2 && Math.random() < dt * 0.5) r.lookCd = 0;
    if (r.lookCd! > 0 || r.act !== 'ride' || r.out || r.finished || this.state !== 'race' || Math.abs(r.cpu ? 0 : r.pad.x) > 0.3 || r.inAir || r.celebrate > 0) return;
    const nx = near.length ? near.reduce((a, b) => Math.abs(b - r.x) < Math.abs(a - r.x) ? b : a) : r.x + rnd(-1, 1);
    r.lookSide = nx < r.x ? -1 : 1; r.look = LOOK; r.lookCd = near.length ? rnd(3.5, 6) : rnd(6, 10);
  }
  updateRider(r: Rider, dt: number, racing: boolean) {
    r.actT += dt; if (r.flash > 0) r.flash -= dt;
    if (r.kind === 'hero') this.updateLook(r, dt);
    r.tauntCool -= dt; if (r.bubble) { r.bubble.t += dt; if (r.bubble.t > 1.8) r.bubble = null; }
    if (r.kind === 'hero' && r.finished && !this.timeUp && r.act === 'ride' && r.speed < MAXS * 0.06 && (r.skid >= 1 || r.dismT > 0)) r.dismT += dt; // stopped past the line: off the bike for the salute
    // past the line: lay the bike into a skid, back wheel stepping out, rubber smoke, until it stops side-on
    if (r.kind === 'hero' && r.finished && !this.timeUp && r.act === 'ride' && r.dismT <= 0) {
      if (r.skid === 0) { r.skidDir = r.x > 0.2 ? -1 : 1; sfx.play('skid'); rumble(r.device, 0.5, 200); }
      const was = r.skid; r.skid = Math.min(1, r.skid + dt * 1.5); if (was < 0.5 && r.skid >= 0.5) sfx.play('skid');
      r.speed = Math.max(0, r.speed + MAXS * 0.45 * dt * (r.speed > MAXS * 0.1 ? 1 : 0));   // eases off the brakes' bite so the slide lasts if (r.speed > MAXS * 0.05) r.x = clamp(r.x + r.skidDir * dt * 0.55, -EDGE, EDGE); // the back end slides out
      if (r.sx > -900 && r.speed > MAXS * 0.05) for (let i = 0; i < 2; i++) this.smoke.push({ x: r.sx - r.skidDir * r.unit * 0.2 + rnd(-0.1, 0.1) * r.unit, y: r.sy, vx: rnd(-90, 90), vy: -rnd(10, 50), t: 0, life: 0.8, r: r.unit * rnd(0.06, 0.1) });
    }
    if (r.wob > 0) r.wob -= dt; if (r.celebrate > 0) r.celebrate -= dt; if (r.wheelie > 0) r.wheelie -= dt; if (r.oilT > 0) r.oilT -= dt;
    if (r.bogT > 0) r.bogT -= dt; if (r.whooshCool > 0) r.whooshCool -= dt; r.bottleCool -= dt;
    // shoves from hits carry the bike sideways for a moment instead of teleporting it
    if (r.pushX) { r.x += r.pushX * dt; r.pushX *= Math.exp(-dt * 6); if (Math.abs(r.pushX) < 0.02) r.pushX = 0; if (r.kind === 'hero' && !r.cpu) r.x = clamp(r.x, -EDGE, EDGE); }
    // the alley shortcut: off the main road for a couple of seconds, gaining ground
    if (r.alley > 0) {
      r.alley -= dt; r.speed = Math.max(r.speed, r.maxSpeed * 0.85); r.z += r.speed * dt * 1.9; r.ay = this.groundY(r.z); r.air = 0; r.inAir = false;
      if (r.alley <= 0) { r.x = 0.8; this.banner = 'BACK ON THE ROAD!'; this.bannerT = 1; sfx.play('whoosh'); }
      return;
    }
    if (r.out) { r.speed = Math.max(0, r.speed - MAXS * dt); r.z += r.speed * dt; return; }
    if (r.act === 'crash') {
      r.speed = Math.max(0, r.speed - MAXS * (r.kind === 'rival' && r.hp <= 0 ? 0.45 : 1.4) * dt); r.z += r.speed * dt; r.crashT -= dt * (r.kind === 'hero' ? 1.85 : 1); // a hero is back on in about 1.3 seconds
      // the bike skids sideways as it goes down; it stays on the tarmac so the remount happens where it lies
      r.x = clamp(r.x + r.crashVX * dt, -0.95, 0.95); r.crashVX *= Math.exp(-dt * 2.5);
      if (r.crashT <= 0) { if (r.kind === 'rival' && r.hp <= 0) { r.out = true; return; } r.act = 'ride'; r.x = clamp(r.x, -0.95, 0.95); r.pushX = 0;
        if (r.kind === 'hero') { r.hp = Math.max(r.hp, r.maxHp * 0.6); r.flash = 2; r.safeT = 2; r.wheelie = 0.5; r.speed = MAXS * 0.55; sfx.play('rev'); if (r.cash > 0) { r.cash = Math.max(0, r.cash - 250); this.float(r, '-$250', '#ff6a7a'); } if (r.sx > -900) for (let i = 0; i < 8; i++) this.smoke.push({ x: r.sx + rnd(-0.2, 0.2) * r.unit, y: r.sy, vx: rnd(-140, 140), vy: -rnd(10, 60), t: 0, life: 0.8, r: r.unit * 0.08 }); } }
      return;
    }
    let gas = false, brake = false, steer = 0, punch = false, kick = false;
    if (r.kind === 'hero' && !r.cpu) {
      const p = r.pad; steer = p.x; gas = p.jump; brake = p.special || p.y > 0.5; punch = p.attackP;
      // soft lanes: let go of the stick and the bike settles into the nearest lane; a quick tap hops one lane across
      const lane = (x: number) => [-0.66, 0, 0.66].reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
      const sd = Math.abs(p.x) > 0.5 ? Math.sign(p.x) : 0;
      if (r.laneTo === 9) r.laneTo = lane(r.x);
      if (sd && sd !== r.stickDir) { r.stickDir = sd; r.stickT = 0; r.laneTo = clamp(lane(r.x) + sd * 0.66, -0.66, 0.66); }
      if (sd) r.stickT += dt;
      else if (Math.abs(p.x) < 0.2) { if (r.stickDir && r.stickT >= 0.22) r.laneTo = lane(r.x + Math.sign(r.steerS) * 0.15); r.stickDir = 0; if (Math.abs(r.pushX) < 0.1) steer = clamp((r.laneTo - r.x) * 3.2, -0.8, 0.8); }
      // every third blow in a quick run of hits is a kick
      if (punch) { r.combo = this.t - r.comboT < 0.9 ? r.combo + 1 : 1; r.comboT = this.t; if (r.combo >= 3) { r.combo = 0; punch = false; kick = true; } }
      if (p.tauntP && racing && r.tauntCool <= 0 && r.act === 'ride') {
        const v = r.name === 'KAT' ? 'k_taunt' : pick(['b_taunt', 'b_taunt2', 'b_taunt3']); sfx.say(v, 2);
        this.say(r, ({ k_taunt: 'TOO SLOW!', b_taunt: 'COME ON, SUCKA! BRING IT!', b_taunt2: 'THAT ALL YOU GOT, CHUMP?', b_taunt3: 'YOU BEST STEP OFF!' } as Record<string, string>)[v]); r.tauntCool = 4; r.wheelie = 0.7;
        if (this.riders.some((o) => o.kind === 'rival' && !o.out && Math.abs(o.z - r.z) < SEG * 6)) { r.nitro = Math.min(100, r.nitro + 15); r.cash += 100; this.float(r, '+NITRO', '#4af0ff'); }
      }
      if (p.dashP && racing && r.nitro >= 25 && r.boostT <= 0 && r.act !== 'crash') this.fireNitro(r);
      // brakes: a short tyre screech and a puff of rubber smoke the moment you squeeze them
      if (brake && !r.brk && racing && !r.finished && r.speed > MAXS * 0.3) { sfx.play('skid'); rumble(r.device, 0.3, 90); if (r.sx > -900) for (let i = 0; i < 5; i++) this.smoke.push({ x: r.sx + rnd(-0.1, 0.1) * r.unit, y: r.sy, vx: rnd(-60, 60), vy: -rnd(10, 40), t: 0, life: 0.6, r: r.unit * 0.06 }); }
      r.brk = brake;
      if (r.finished) { gas = false; brake = true; }
    } else {
      // AI: hold a lane, dodge cars, pick fights
      gas = true; r.aiCool -= dt;
      const ahead = this.cars.find((c) => c.z > r.z && c.z - r.z < SEG * 12 && Math.abs(c.x - r.x) < 0.45);
      if (ahead) r.aiLane = ahead.x > 0 ? ahead.x - 0.75 : ahead.x + 0.75;
      for (let k = 1; k < 14; k++) { const q = this.seg(r.z + SEG * k); if (q.block !== undefined && Math.abs(q.block - r.aiLane) < 0.5) { r.aiLane = q.block > 0 ? -0.1 : 0.1; break; } if (q.works !== undefined && r.aiLane * q.works > 0 && Math.abs(r.aiLane) > 0.3) { r.aiLane = q.works > 0 ? 0.1 : -0.1; break; } }
      const foes = this.riders.filter((o) => o !== r && !o.out && o.act !== 'crash' && (r.kind === 'hero' ? o.kind === 'rival' : o.kind === 'hero') && Math.abs(o.z - r.z) < SEG * (r.kind === 'rival' ? 9 : 3));
      let near = foes.sort((a, b) => Math.abs(a.z - r.z) - Math.abs(b.z - r.z))[0];
      if (r.kind === 'rival') { const you = foes.find((o) => !o.cpu); if (you) near = you; } // the gang are after YOU, not your partner: they ride beside you, not her
      if (near && this.state === 'race' && r.kind === 'rival' && !this.engaged.has(r)) {
        // waiting their turn: drop back a couple of lengths behind you, out of sight, ready to roll up beside you next
        const dz = r.z + r.speed * dt - near.z, want = Math.max(MAXS * 0.3, near.speed + clamp((-SEG * 2.5 - dz) / SEG, -2, 2) * MAXS * 0.15);
        r.aiLane = clamp(near.x + (r.x < near.x ? -0.6 : 0.6), -0.85, 0.85); gas = false;
        r.speed += clamp(want - r.speed, -MAXS * 0.8 * dt, MAXS * 0.6 * dt) + MAXS * 0.25 * dt;
      } else if (near && this.state === 'race') {
        r.aiLane = near.x + (r.x < near.x ? -0.24 : 0.24);
        // a gang rider pulls up right alongside and sizes you up for a moment before swinging: your chance to hit first
        const sizing = r.kind === 'rival' && !r.boss && near.kind === 'hero' && r.closeT < SIZE_UP;
        if (r.kind === 'rival' && !r.boss) { const dz = Math.abs(near.z - r.z); if (dz < SEG * 1.3 && Math.abs(near.x - r.x) < 0.7) r.closeT += dt; else if (dz > SEG * 5) r.closeT = 0; }
        if (sizing && Math.abs(near.z - r.z) < SEG * 1.3) { r.z += (near.z - near.speed * dt - r.z) * Math.min(1, dt * 3); r.speed = near.speed; }
        if (!sizing && !(r.stunT > 0) && Math.abs(near.x - r.x) < 0.55 && Math.abs(near.z - r.z) < SEG * 1.3 && r.aiCool <= 0 && r.tellT <= 0 && r.act === 'ride') {
          if (r.kind === 'rival') { r.tellT = 0.5; r.tellKick = Math.random() >= 0.6; r.aiCool = rnd(0.8, 2.2) / r.aggro + 0.5; } // a half-second wind-up you can see coming
          else { (Math.random() < 0.6 ? (punch = true) : (kick = true)); r.aiCool = r.cpu && r.kind === 'hero' ? rnd(4.5, 5.5) : rnd(0.8, 2.2) / r.aggro; } }
        // match the target's speed while fighting; rivals behind put the throttle down to catch up
        if (r.kind === 'rival' && !r.boss && near.kind === 'hero') {
          // a gang rider in the fight pulls up right beside you and stays there, matching your speed, until he's knocked off
          const dz = near.z + (r.id - 0.5) * SEG * 0.3 - (r.z + r.speed * dt), want = Math.max(MAXS * 0.35, near.speed + clamp(dz / SEG, -1.5, 1.5) * MAXS * 0.22); // never brakes you to a standstill
          r.speed += clamp(want - r.speed, -MAXS * 1.2 * dt, MAXS * 0.9 * dt) + MAXS * 0.25 * dt; gas = false;
        } else {
          if (r.z > near.z + SEG * 0.3) gas = false;
          if (r.kind === 'rival' && r.z < near.z - SEG * 0.5) r.speed = Math.min(r.speed + r.accel * 0.6 * dt, r.maxSpeed * 1.15);
        }
        // Rust Dogs lob fire bottles into your path when they're ahead of you
        if (r.name === 'RUSTY' && r.bottleCool <= 0 && r.z > near.z + SEG * 1.5 && this.t - this.goAt > 8) { r.bottleCool = rnd(6, 10); const tz = near.z + near.speed * 0.9 + SEG * rnd(3, 5); this.bottles.push({ z: r.z, x: r.x, z0: r.z, x0: r.x, tz, tx: clamp(near.x + rnd(-0.1, 0.1), -0.85, 0.85), t: 0, dur: 0.85 }); this.say(r, 'HEADS UP!'); sfx.play('swing'); }
        // the CPU partner grabs now and then, and hits nitro on open road
        if (r.kind === 'hero' && punch && Math.abs(near.z - r.z) < SEG * 0.7 && Math.random() < 0.25) { r.act = 'grab'; r.grabFoe = near; r.actSide = near.x < r.x ? -1 : 1; r.actT = 0; punch = false; sfx.play('grab'); }
      } else if (r.kind === 'rival') {
        const lead = this.heroes.reduce((a, b) => (a.z > b.z ? a : b));
        if (r.z > lead.z + SEG * 4) { gas = false; r.speed = Math.min(r.speed, lead.speed * 0.75); r.aiLane = clamp(lead.x + (r.x < lead.x ? -0.6 : 0.6), -0.85, 0.85); } // they're here to stop you, not race you: never ride off ahead, drop back and come at you from the side
      } else {
        const leader = this.heroes.find((h) => !h.cpu);
        if (leader && r.z > leader.z + SEG * 6) gas = false;
      }
      // the CPU partner rides shotgun: picks off whichever gang rider is bothering you (the one winding up first), switches targets every few seconds,
      // surging ahead or dropping back to get at him; with nobody about she drifts forwards and back on your far side
      if (r.kind === 'hero' && r.cpu && this.state === 'race' && !r.finished) {
        const pl = this.heroes.find((h) => !h.cpu);
        if (pl) {
          r.guardT -= dt;
          const ok = (o: Rider | null) => !!o && o.kind === 'rival' && !o.out && o.act !== 'crash' && Math.abs(o.z - pl.z) < SEG * (o.boss ? 4 : 10);
          if (!ok(r.guard) || r.guardT <= 0) {
            const c = this.riders.filter((o) => ok(o)).sort((a, b) => (Math.abs(a.z - pl.z) + Math.abs(a.x - pl.x) * SEG - (a.tellT > 0 ? SEG * 4 : 0)) - (Math.abs(b.z - pl.z) + Math.abs(b.x - pl.x) * SEG - (b.tellT > 0 ? SEG * 4 : 0)));
            r.guard = c.length ? c[Math.random() < 0.7 || c.length < 2 ? 0 : 1] : null; r.guardT = rnd(2.5, 4.5);
          }
          let wantZ: number, wantSp: number;
          if (r.guard) { const gd = r.guard; r.aiLane = clamp(gd.x + (gd.x > pl.x ? 0.32 : -0.32) * (Math.abs(gd.x) > 0.6 ? -1 : 1), -0.85, 0.85); wantZ = gd.z; wantSp = gd.speed; }
          else { const side = pl.x > 0 ? -1 : 1; r.aiLane = clamp(pl.x + side * 0.66, -0.8, 0.8); wantZ = pl.z + Math.sin(this.t * 0.45 + r.id * 9) * SEG * 3; wantSp = pl.speed; }
          wantZ = clamp(wantZ, pl.z - SEG * 7, pl.z + SEG * 7); // never strays far from you
          const dz = wantZ - r.z, sp = clamp(wantSp + clamp(dz / SEG, -2, 2) * MAXS * 0.12, MAXS * 0.3, r.maxSpeed * 1.12);
          r.speed += clamp(sp - r.speed, -MAXS * 0.9 * dt, MAXS * 0.7 * dt) + MAXS * 0.25 * dt; gas = false;
          const car = this.cars.find((c) => c.z > r.z && c.z - r.z < SEG * 12 && Math.abs(c.x - r.aiLane) < 0.45); if (car) r.aiLane = car.x > 0 ? car.x - 0.75 : car.x + 0.75;
        }
      }
      steer = clamp((r.aiLane - r.x) * 4, -1, 1);
      if (r.boss) {
        // Viper runs: a few lengths ahead, weaving, just slower than you flat out, so you need the gas to catch him; alongside he fights, then tries to pull away again
        punch = kick = false; const tg = this.vTarget();
        if (tg) {
          const ahead = r.z - tg.z, alongside = Math.abs(ahead) < SEG * 1.4;
          r.aiLane = alongside ? clamp(tg.x + (r.x < tg.x ? -0.42 : 0.42), -0.85, 0.85) : clamp(tg.x * 0.4 + Math.sin(this.t * 0.6) * 0.5, -0.8, 0.8);
          for (let q = 1; q < 16; q++) { const sq = this.seg(r.z + SEG * q); const lanes = sq.spikes ? [-0.66, 0, 0.66].filter((l) => !sq.spikes!.includes(l)) : sq.block !== undefined ? [-0.66, 0, 0.66].filter((l) => Math.abs(l - sq.block!) > 0.5) : sq.works !== undefined ? [-0.66, 0, 0.66].filter((l) => Math.abs(l - sq.works!) > 0.4) : null; if (lanes && lanes.length) { r.aiLane = lanes.sort((m, n) => Math.abs(m - r.x) - Math.abs(n - r.x))[0]; break; } }   // he knows where the spikes and roadblocks are
          const want = r.stunT > 0 ? tg.speed * 0.85 : ahead < -SEG * 0.5 ? MAXS * 1.12 : alongside ? Math.max(tg.speed * 0.97, MAXS * 0.86) : ahead > SEG * 26 ? tg.speed * 0.6 : ahead > SEG * 8 ? Math.min(MAXS * 0.9, tg.speed * 0.75) : MAXS * 0.9;
          r.speed += clamp(want - r.speed, -MAXS * 0.6 * dt, MAXS * 0.8 * dt) + MAXS * 0.25 * dt; gas = false; steer = clamp((r.aiLane - r.x) * 4, -1, 1);
          if (ahead > SEG * 37) { r.z = tg.z + SEG * 37; r.speed = Math.min(r.speed, tg.speed); } // never more than about 150 m up the road
          if (alongside && !(r.stunT > 0) && r.aiCool <= 0 && r.tellT <= 0 && Math.abs(tg.x - r.x) < 0.55 && r.act === 'ride') { r.tellT = 0.45; r.tellKick = Math.random() < 0.5; r.aiCool = rnd(1.0, 1.8) + 0.45; }
        }
      }
      // the wind-up runs out: the blow comes (cancelled if he got shoulder-barged or knocked about meanwhile)
      if (r.tellT > 0) { if (r.stunT > 0 || r.act !== 'ride') r.tellT = 0; else { r.tellT -= dt; if (r.tellT <= 0) { if (r.tellKick) kick = true; else punch = true; } } }
      if (r.kind === 'hero' && r.nitro >= 60 && r.boostT <= 0 && racing && !this.cars.some((c) => c.z > r.z && c.z - r.z < SEG * 20) && this.heroes.some((h) => !h.cpu && h.z - r.z > SEG * 25)) this.fireNitro(r);
      if (r.kind === 'hero' && r.cpu && r.boostT > 0 && this.heroes.some((h) => !h.cpu && r.z > h.z - SEG * 3)) r.boostT = 0; // caught you up: off the nitro, no shooting past // the partner only uses nitro to catch you up
      if (r.kind === 'rival' && r.z < this.camZ - SEG * 6) { gas = true; r.speed = Math.min(r.speed + r.accel * dt, r.maxSpeed * 1.3); }
      const toCross = this.crossSeg * SEG - r.z; if (this.trainT > 0 && toCross > 0 && toCross < SEG * 40) { gas = false; if (toCross < SEG * 14) r.speed = Math.max(0, r.speed - MAXS * 1.5 * dt); }
      // rivals jeer as they pass a hero
      if (r.kind === 'rival' && r.tauntCool <= 0 && this.state === 'race' && this.heroes.some((h) => Math.abs(h.z - r.z) < SEG * 1.5 && r.speed > h.speed)) this.say(r, pick(TAUNTS[r.name] || ['HA!']));
    }
    if (!racing) { gas = false; steer = 0; punch = kick = false; }
    { const wk = this.seg(r.z).works; if (wk !== undefined && r.x * wk > 0 && Math.abs(r.x) > 0.36 && racing && !r.inAir) { r.wob = Math.max(r.wob, 0.25); r.speed -= r.speed * 0.6 * dt; if (r.kind === 'hero' && !r.cpu) { this.shake = Math.max(this.shake, 2); if (Math.random() < 0.3) rumble(r.device, 0.3, 60); if (r.sx > -900 && Math.random() < 0.4) this.smoke.push({ x: r.sx + rnd(-0.15, 0.15) * r.unit, y: r.sy, vx: rnd(-80, 80), vy: -rnd(10, 50), t: 0, life: 0.6, r: r.unit * 0.07 }); } } } // bumping over the unfinished road
    if (r.oilT > 0) { steer = clamp(steer * 0.3 + Math.sin(this.t * 9 + r.id * 20) * 0.9, -1, 1); r.speed *= 1 - 0.4 * dt; }
    if (r.inAir) steer *= 0.75; // still steerable in the air, so a jump never takes control away
    const sg = this.seg(r.z);
    // tuck down at full throttle on a straight for a little extra speed
    if (r.kind === 'hero' && gas && r.speed > r.maxSpeed * 0.93 && Math.abs(steer) < 0.25 && !r.inAir && r.act === 'ride') r.tuckT += dt; else r.tuckT = 0;
    // slipstream: tuck in right behind a rival and the air pulls you along
    if (r.kind === 'hero' && racing && r.act === 'ride' && !r.inAir && this.riders.some((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && o.z - r.z > SEG * 0.6 && o.z - r.z < SEG * 4 && Math.abs(o.x - r.x) < 0.2)) { r.slipT += dt; if (r.slipT > 0.5) r.nitro = Math.min(100, r.nitro + 10 * dt); } else r.slipT = Math.max(0, r.slipT - dt * 2);
    if (r.boostT > 0) { r.boostT -= dt; gas = true; brake = false; }
    const top = r.maxSpeed * (r.kind === 'rival' && (r.z < this.camZ || this.engaged.has(r)) ? 1.15 : 1) * (r.tuckT > 0.6 ? 1.06 : 1) * (r.slipT > 0.5 ? 1.1 : 1) * (r.boostT > 0 ? 1.3 : 1);
    if (r.kind === 'hero' && !r.cpu && racing && !r.finished) {
      // on rails: the bike settles at a steady cruise by itself; GAS eases it up to top speed, BRAKE scrubs it off
      const cruise = r.maxSpeed * 0.8, pull = (r.bogT > 0 ? 0.25 : 1) * (r.slipT > 0.5 ? 1.6 : 1);
      if (r.boostT > 0) r.speed += (r.accel + MAXS * 1.2) * dt;
      else if (brake) r.speed = Math.max(MAXS * 0.3, r.speed - MAXS * 0.45 * dt); // a gentle squeeze, not an emergency stop
      else if (!gas && this.lockFoe(r)) { const o = this.lockFoe(r)!; r.speed += (clamp(o.speed, cruise * 0.85, top) - r.speed) * Math.min(1, dt * 4); } // speed lock: alongside a rider you hold station with him, GAS or BRAKE breaks it
      else if (r.speed < cruise) r.speed = Math.min(gas ? top : cruise, r.speed + r.accel * pull * dt);
      else if (gas) r.speed += r.accel * 0.5 * pull * dt;
      else r.speed = Math.max(cruise, r.speed - MAXS * 0.12 * dt);
    } else if (gas) r.speed += r.accel * (r.bogT > 0 ? 0.25 : 1) * (r.slipT > 0.5 ? 1.6 : 1) * dt + (r.boostT > 0 ? MAXS * 1.2 * dt : 0); else if (brake) r.speed -= MAXS * 1.2 * dt; else r.speed -= MAXS * 0.25 * dt;
    const offroad = Math.abs(r.x) > 1.0;
    if (offroad && r.speed > MAXS * 0.35) r.speed -= MAXS * 0.9 * dt;
    r.speed = clamp(r.speed, 0, Math.max(top, r.speed - MAXS * 0.8 * dt));
    const sp = r.speed / MAXS;
    const human = r.kind === 'hero' && !r.cpu;
    if (human) { r.steerS += (steer - r.steerS) * Math.min(1, dt * (Math.abs(steer) > Math.abs(r.steerS) ? 3.6 : 8)); steer = r.steerS; }
    r.lean += ((r.kind === 'hero' ? steer : clamp(steer - sg.curve * 0.3, -1, 1)) - r.lean) * Math.min(1, dt * 6);
    r.x += steer * dt * (human ? 1.15 : 1.6) * Math.max(0.25, human ? Math.min(1, sp) : sp); // nitro doesn't make the steering twitchy
    r.x -= sg.curve * sp * sp * dt * (human ? 0.22 : 0.38); // centrifugal
    // players can't leave the road: the kerb holds the bike on the tarmac, so they can weave through traffic without running wide
    r.x = human ? clamp(r.x, -EDGE, EDGE) : clamp(r.x, -1.9, 1.9);
    if (human && racing && Math.abs(r.x) > EDGE - 0.03 && sp > 0.3) { r.edgeT -= dt; this.shake = Math.max(this.shake, 1.2); if (r.edgeT <= 0) { r.edgeT = 0.12; rumble(r.device, 0.25, 70); if (r.sx > -900) this.sparks.push({ x: r.sx + Math.sign(r.x) * r.unit * 0.25, y: r.sy - r.unit * 0.05, vx: -Math.sign(r.x) * rnd(40, 160), vy: -rnd(40, 160), t: 0, life: 0.25 }); } } // the rumble strip
    if (sg.tunnel && Math.abs(r.x) > 1.02) { r.x = Math.sign(r.x) * 1.02; r.speed *= 1 - dt * 1.5; r.wob = Math.max(r.wob, 0.3); if (r.sx > -900 && Math.random() < 0.6) for (let i = 0; i < 2; i++) this.sparks.push({ x: r.sx + Math.sign(r.x) * r.unit * 0.3, y: r.sy - r.unit * 0.3, vx: -Math.sign(r.x) * rnd(60, 240), vy: -rnd(60, 260), t: 0, life: rnd(0.2, 0.4) }); }
    const before = r.z; r.z += r.speed * dt;
    // shoulder barge: steer into a rider alongside and the bikes knock together, a small shove that leaves him wobbling for a moment, open to a punch or kick
    if (r.stunT > 0) r.stunT -= dt; if (r.bumpCool > 0) r.bumpCool -= dt; if (r.safeT > 0) r.safeT -= dt;
    // nitro ram: under nitro, ride into a gang rider and he's sent flying
    if (r.kind === 'hero' && racing && r.boostT > 0 && r.act === 'ride') for (const o of this.riders) if (o.kind === 'rival' && !o.out && o.act === 'ride' && !(o.safeT > 0) && Math.abs(o.z - r.z) < SEG * 0.8 && Math.abs(o.x - r.x) < 0.42) { const side = Math.sign(o.x - r.x) || 1; o.safeT = 0.5; this.landHit(r, o, o.boss ? 20 : 40, side, true, 'NITRO RAM!'); if ((o.act as string) !== 'crash') o.pushX = side * 3; rumble(r.device, 0.9, 160); }
    if (human && racing && r.act === 'ride' && r.bumpCool <= 0 && Math.abs(r.pad.x) > 0.3) { const o = this.riders.find((q) => q.kind === 'rival' && !q.out && q.act === 'ride' && Math.abs(q.z - r.z) < SEG * 0.6 && Math.abs(q.x - r.x) < 0.3 && (q.x - r.x) * r.pad.x > 0);
      if (o) { const side = Math.sign(o.x - r.x) || 1; o.pushX += side * (o.boss ? 0.35 : 0.6); o.wob = Math.max(o.wob, 0.5); o.stunT = o.boss ? 0.6 : 1.0; r.pushX -= side * 0.25; r.bumpCool = 0.6; this.shake = Math.max(this.shake, 2); sfx.play('thud'); rumble(r.device, 0.3, 80); if (o.sx > -900) this.impacts.push({ x: (o.sx + r.sx) / 2, y: o.sy - o.unit * 0.45, t: 0, big: false }); } }
    // a gang rider sat right in front of you won't let you through: you get stuck on his back wheel until you go round or knock him off
    if (human && racing) { const wall = this.riders.find((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && o.z > before && o.z - r.z < SEG * 0.35 && Math.abs(o.x - r.x) < 0.15); if (wall && r.speed > wall.speed) { r.z = Math.min(r.z, wall.z - SEG * 0.35); r.speed = wall.speed; if (r.wob <= 0) { r.wob = 0.3; sfx.play('thud'); this.say(wall, pick(TAUNTS[wall.name] || ['HA!'])); } } }
    if (r.z >= this.len - SEG * 2) r.z = this.len - SEG * 2;
    // jumps: leave the road when it drops away faster than gravity over a crest
    const gy = this.groundY(r.z);
    if (!r.inAir) {
      const sl = this.slopeAt(r.z), k = (this.slopeAt(r.z + SEG) - sl) / SEG;
      if (racing && r.speed > MAXS * 0.6 && Math.min(r.speed, MAXS) ** 2 * k < -G * 0.6) { r.inAir = true; r.airT = 0; r.vAir = Math.min(Math.min(r.speed, MAXS) * sl + 500, 1800); r.ay = gy; }
      else { r.ay = gy; r.vAir = 0; }
    }
    if (r.inAir) {
      // gravity bites harder on the way down and the bike never climbs more than a car's height above the road,
      // so a nitro jump stays short and you land where you're steering
      r.airT += dt; r.vAir -= G * (r.vAir < 0 ? 1.45 : 1) * dt; if (r.ay - gy > AIR_MAX * 0.7 && r.vAir > 0) r.vAir -= G * 1.5 * dt; r.ay += r.vAir * dt;
      if (r.ay - gy > AIR_MAX) { r.ay = gy + AIR_MAX; r.vAir = Math.min(r.vAir, 0); }
      if (r.airT > 0.9) r.vAir -= G * 1.5 * dt;
      if (r.ay <= gy) { r.ay = gy; r.inAir = false; if (r.bigAir && r.airT > 0.6 && r.kind === 'hero') { r.cash += 500; r.nitro = Math.min(100, r.nitro + 15); this.float(r, 'BIG AIR! +$500', '#4af0ff'); } r.bigAir = false; if (r.airT > 0.25) { r.wob = 0.35; r.speed *= 0.97; if (r.kind === 'hero') { this.shake = Math.max(this.shake, 4); sfx.play('thud'); rumble(r.device, 0.7, 120); } if (r.sx > -900) for (let i = 0; i < 10; i++) this.smoke.push({ x: r.sx + rnd(-0.3, 0.3) * r.unit, y: r.sy, vx: rnd(-160, 160), vy: -rnd(10, 60), t: 0, life: 0.7, r: r.unit * 0.06 }); } }
    }
    r.air = Math.max(0, r.ay - gy);
    if (r.kind === 'hero' && !r.cpu && r.z >= this.scSeg * SEG && r.z < (this.scSeg + 8) * SEG && r.x > EDGE - 0.04 && !r.usedShortcut && racing) { r.usedShortcut = true; r.alley = 2.2; r.cash += 5000; this.secrets++; this.banner = 'SECRET SHORTCUT! +$5000'; this.bannerT = 1.6; sfx.play('whoosh'); sfx.play('cash'); return; }
    // finish line
    const fz = this.segs.findIndex((s) => s.finish) * SEG;
    if (r.kind === 'rival' && r.z > fz - SEG * 4) { r.z = Math.min(r.z, fz - SEG * 4); r.speed = Math.min(r.speed, MAXS * 0.3); }
    if (!r.finished && r.kind === 'hero' && before < fz && r.z >= fz && racing) { r.finished = true; r.finishT = this.t; if (r.kind === 'hero') { r.celebrate = 3.2; this.say(r, 'YEAH!'); for (let i = 0; i < 140; i++) this.confetti.push({ x: rnd(0, VW), y: rnd(-80, 0), vx: rnd(-80, 80), vy: rnd(40, 200), t: 0, c: pick(['#ff4a8a', '#ffe14a', '#4af0ff', '#9dff7a', '#ffffff']), r: rnd(3, 6) }); sfx.play('cheer'); }
      if (r.kind === 'hero' && !r.cpu) { sfx.play('confirm'); sfx.say('a_finish', 3); this.banner = 'YOU MADE IT!'; this.bannerT = 2.5; r.cash += 2000 + Math.max(0, Math.round(this.timeLeft)) * 50; } }
    // actions
    if (r.act === 'grab') this.updateGrab(r, dt);
    else if (r.act !== 'ride' && r.actT > 0.32) { r.act = 'ride'; r.target = null; }
    if (r.act === 'ride' && (punch || kick)) {
      // auto-aim: lock on to the best rival in a generous window, on the side you're steering if there's a choice
      const foe = this.riders.filter((o) => o !== r && !o.out && o.act !== 'crash' && o.kind !== r.kind && Math.abs(o.z - r.z) < SEG * (r.kind === 'hero' ? 2.8 : 2.4) && Math.abs(o.x - r.x) < (r.kind === 'hero' ? 1.25 : 1.0))
        .sort((a, b) => (Math.abs(a.x - r.x) + Math.abs(a.z - r.z) / SEG * 0.25 + (steer && (a.x - r.x) * steer < 0 ? 0.4 : 0)) - (Math.abs(b.x - r.x) + Math.abs(b.z - r.z) / SEG * 0.25 + (steer && (b.x - r.x) * steer < 0 ? 0.4 : 0)))[0];
      r.actSide = foe ? (foe.x < r.x ? -1 : 1) : (steer < 0 ? -1 : 1); r.target = foe || null;
      // punch while pushing the stick into a rival right alongside: grab him
      if (punch && r.kind === 'hero' && !r.cpu && foe && Math.abs(foe.z - r.z) < SEG * 0.8 && Math.abs(foe.x - r.x) < 0.5 && r.pad.x * r.actSide > 0.5) { r.act = 'grab'; r.grabFoe = foe; r.actT = 0; sfx.play('grab'); }
      else { r.act = kick ? 'kick' : 'punch'; r.actT = 0; r.hitDone = false; sfx.play('swing'); }
    }
    // lunge: during the wind-up the attacker leans in and the two bikes line up, so the blow lands where it looks like it should
    if ((r.act === 'punch' || r.act === 'kick') && r.target && r.actT < 0.2 && !r.target.out && r.target.act !== 'crash') {
      const tg = r.target, k = Math.min(1, dt * 10);
      r.x += (tg.x - r.actSide * 0.34 - r.x) * k * (r.kind === 'hero' ? 0.85 : 0.6);
      if (r.kind === 'hero') tg.z += (r.z - tg.z) * k * 0.5; else r.z += (tg.z - r.z) * k * 0.5;
    }
    // traffic & roadside crashes
    if (r.act !== 'crash' && racing) {
      for (const c of this.cars) {
        const dz = c.z - r.z;
        const coll = (c.w / ROADW) * 0.42, adx = Math.abs(c.x - r.x);
        if (dz < SEG * 0.6 - c.speed * dt && c.z - before > -SEG * 0.3 && adx < coll && r.speed > c.speed && r.air < 150) {
          if (r.speed > MAXS * 0.4 || c.wrong) { if (this.hurt(r, c.wrong ? 22 : 18, 'SMASH!', c.x > r.x ? -1 : 1, 2)) r.speed = c.wrong ? MAXS * 0.25 : Math.min(r.speed, c.speed * 0.9); else { this.crash(r, c.wrong ? 22 : 18, true); r.crashVX = (c.x > r.x ? -1 : 1) * 0.9; } } else { r.speed = c.speed * 0.8; }
          break;
        }
        // passing a car: a whoosh, and a close call pays out
        if (r.kind === 'hero' && c.z - before > 0 && dz <= 0 && r.speed > MAXS * 0.5) {
          if (adx >= coll && adx < coll + 0.36 && r.air < 60) { r.cash += 200; r.nitro = Math.min(100, r.nitro + 12); this.float(r, 'CLOSE CALL! +$200', '#4af0ff'); sfx.play('whoosh'); r.whooshCool = 0.3; }
          else if (adx < coll + 0.7 && r.whooshCool <= 0) { sfx.play('whoosh'); r.whooshCool = 0.3; }
        }
      }
      if (offroad && r.speed > MAXS * 0.3) for (const s of sg.sprites) if (Math.abs(s.x - r.x) < 0.22 && ['lamp', 'sign', 'hydrant', 'cone'].includes(s.k)) { this.crash(r, 14, true); break; }
      for (const f of this.fires) if (f.z > before - SEG * 0.6 && f.z < r.z + SEG * 0.6 && Math.abs(f.x - r.x) < 0.2 && r.air < 60 && r.act !== 'crash') { if (!this.hurt(r, 12, 'FIRE!', 0, 0)) this.crash(r, 12, true, 'FIRE!'); break; }
      // check every segment crossed this frame: at top speed a rider covers about one per frame
      if (r.air < 120) for (let i = Math.floor(before / SEG); i <= Math.floor(r.z / SEG) && r.act !== 'crash'; i++) {
        const sg = this.segs[i % this.segs.length];
        if (sg.block !== undefined && Math.abs(sg.block - r.x) < 0.3 && r.speed > MAXS * 0.25) { if (this.hurt(r, 16, 'ROADBLOCK!', sg.block > r.x ? -1 : 1, 2)) r.speed = Math.min(r.speed, MAXS * 0.35); else { this.crash(r, 16, true); r.crashVX = sg.block > r.x ? -0.9 : 0.9; } }
        if (sg.spikes && r.air < 40 && sg.spikes.some((l) => Math.abs(l - r.x) < 0.36) && r.speed > MAXS * 0.2 && !this.hurt(r, 14, 'SPIKES!', 0, 0)) this.crash(r, 14, true, 'SPIKES!');
        if (sg.ramp !== undefined && !r.inAir && Math.abs(sg.ramp - r.x) < 0.3 && r.speed > MAXS * 0.3) { r.inAir = true; r.airT = 0; r.vAir = Math.min(r.speed, MAXS) * (Math.max(0, this.slopeAt(r.z)) + 0.06) + 1500; r.ay = this.groundY(r.z); r.bigAir = true; if (r.kind === 'hero') sfx.play('whoosh'); }
        if (sg.cone && !r.inAir) { const ci = sg.cone.findIndex((cx) => Math.abs(cx - r.x) < 0.13); if (ci >= 0) { const cx = sg.cone[ci]; sg.cone.splice(ci, 1); sg.sprites = sg.sprites.filter((q) => !(q.k === 'cone' && q.x === cx)); r.wob = 0.5; r.speed *= 0.85; if (r.kind === 'hero') { sfx.play('thud'); this.float(r, 'CONE!', '#ff9a3a'); } } }
        if (sg.oil !== undefined && Math.abs(sg.oil - r.x) < 0.18 && r.oilT <= 0) { r.oilT = 1.1; r.wob = 1.1; if (r.kind === 'hero') { sfx.play('skid'); if (!r.cpu) { this.banner = 'OIL SLICK!'; this.bannerT = 0.9; } } }
      }
      if (this.trainT > 0 && before < this.crossSeg * SEG + SEG * 0.8 && r.z > this.crossSeg * SEG - SEG * 0.8) { r.safeT = 0; this.crash(r, 22, true); r.speed = 0; r.z = this.crossSeg * SEG - SEG * 1.5; }
    }
  }
  crash(r: Rider, dmg: number, env = false, why = '') {
    if (r.act === 'crash' || r.out || (r.kind === 'hero' && r.safeT > 0 && r.hp > 0)) return;
    r.act = 'crash'; r.crashT = r.kind === 'hero' ? 2.45 : 1.4; r.crashSide = r.pushX ? Math.sign(r.pushX) : Math.random() < 0.5 ? -1 : 1; r.flash = 0;
    r.crashKind = r.kind === 'hero' ? pick(['tumble', 'highside', 'slide']) : pick(['cart', 'slide']);
    r.crashVX = r.crashSide * (r.crashKind === 'slide' ? 1.1 : 0.35); r.boostT = 0; r.grabFoe = null; r.target = null; r.pushX = 0; r.slipT = 0;
    r.hp = Math.max(0, r.hp - dmg);
    // knocked into a car, a lamp post or a roadblock right after you hit him: that's a KO with a bonus
    const smashed = env && r.kind === 'rival' && r.lastHit && r.lastHit.kind === 'hero' && this.t - r.lastHitT < 1.6;
    if (smashed) r.hp = 0;
    if (r.kind === 'hero') { this.shake = 8; sfx.play('crash'); rumble(r.device, 1, 300); if (why && !r.cpu) { this.banner = why; this.bannerT = 1; } }
    else { sfx.play('hitHeavy'); if (r.hp <= 0) { sfx.play('bikecrash'); r.crashT = 2.2; } }
    if (smashed) this.award(r.lastHit!, r, 'SMASHED!', 2500);
  }
  // a hero's bike soaks up a knock: damage, a wobble and lost speed, and you only come off when the bar is empty
  hurt(r: Rider, dmg: number, why: string, side: number, push: number) {
    if (r.kind !== 'hero') return false;
    if (r.safeT > 0) return true;
    if (r.hp - dmg <= 0) return false;
    r.hp -= dmg; r.wob = Math.max(r.wob, 0.8); r.flash = 0.3; r.safeT = 0.8; r.speed *= 0.7; if (side) r.pushX += side * push;
    this.shake = Math.max(this.shake, 6); sfx.play('hitHeavy'); rumble(r.device, 0.8, 160); this.float(r, why, '#ff6a7a');
    if (!r.cpu) { this.banner = why; this.bannerT = 0.8; }
    if (r.sx > -900) for (let i = 0; i < 8; i++) this.sparks.push({ x: r.sx + rnd(-0.2, 0.2) * r.unit, y: r.sy - r.unit * 0.3, vx: rnd(-240, 240), vy: -rnd(80, 300), t: 0, life: rnd(0.2, 0.4) });
    return true;
  }
  // the rider a player is fighting right alongside, for the speed lock
  lockFoe(r: Rider) { return this.riders.find((o) => o.kind === 'rival' && !o.out && o.act === 'ride' && (this.engaged.has(o) || o.boss) && Math.abs(o.z - r.z) < SEG * 1.5 && Math.abs(o.x - r.x) < 0.9) || null; }
  fireNitro(r: Rider) {
    r.nitro -= 30; r.boostT = 1.5; sfx.play('dash'); sfx.play('rev'); rumble(r.device, 0.6, 250);
    if (!r.cpu) { this.banner = 'NITRO!'; this.bannerT = 0.7; }
  }
  // a blow connects: damage, a shove that carries the bike sideways, hit-stop, a flash at the contact point
  landHit(r: Rider, foe: Rider, dmg: number, side: number, heavy: boolean, label = '') {
    if (foe.kind === 'hero' && foe.safeT > 0) return;
    if (foe.boss) { foe.stunT = Math.max(foe.stunT, 1); foe.speed *= 0.85; foe.tellT = 0; } // Viper wobbles and drops back for a second after every blow
    foe.hp -= dmg; foe.flash = 0.15; foe.wob = heavy ? 0.9 : 0.6; foe.pushX += side * (foe.kind === 'rival' && !foe.boss ? (heavy ? 0.9 : 0.5) : heavy ? 1.7 : 1.0); foe.lastHit = r; foe.lastHitT = this.t;
    if (r.kind === 'hero' || foe.kind === 'hero') { this.stopT = Math.max(this.stopT, heavy ? 0.09 : 0.055); this.shake = Math.max(this.shake, heavy ? 5 : 3); }
    if (foe.sx > -900) this.impacts.push({ x: foe.sx - side * foe.unit * 0.12, y: foe.sy - foe.unit * 0.8, t: 0, big: heavy });
    sfx.play(heavy ? 'hitHeavy' : 'hit');
    if (label) this.float(foe, label, '#ffe14a');
    if (r.kind === 'hero') {
      r.cash += dmg * 10; r.nitro = Math.min(100, r.nitro + 6); rumble(r.device, heavy ? 0.7 : 0.5, 90);
      if (r.weapon && --r.wuses <= 0) { this.banner = r.weapon.toUpperCase() + ' BROKE!'; this.bannerT = 1; r.weapon = null; }
    }
    if (foe.kind === 'hero') { foe.speed *= 0.93; rumble(foe.device, 0.6, 120); }
    if (r.kind === 'rival' && r.tauntCool <= 0 && Math.random() < 0.4) this.say(r, pick(TAUNTS[r.name] || ['HA!']));
    if (foe.hp <= 0) this.knockOut(r, foe, foe.boss ? 'VIPER IS DOWN!' : 'WIPEOUT!');
  }
  knockOut(r: Rider, foe: Rider, how: string) {
    foe.hp = 0; this.crash(foe, 0); foe.speed *= 0.3;
    if (r.kind === 'hero' && foe.kind === 'rival') this.award(r, foe, how, foe.boss ? 10000 : 1000);
  }
  award(r: Rider, foe: Rider, how: string, cash: number) {
    r.kos++; r.cash += cash; r.nitro = Math.min(100, r.nitro + 30);
    if (r.kind === 'hero') { r.hp = Math.min(r.maxHp, r.hp + 12); if (!foe.boss) this.calmT = 3.5; } // a breather before the next one rides up, and a bit of the bike back this.float(foe, `${how} +$${cash}`, '#9dff7a');
    if (foe.weapon && !r.weapon) { r.weapon = foe.weapon; r.wuses = 8; this.banner = 'GOT A ' + r.weapon.toUpperCase() + '!'; this.bannerT = 1.2; sfx.play('pickup'); }
    if (foe.boss) { this.bossState = 'done'; this.banner = 'VIPER IS DOWN!'; this.bannerT = 2; sfx.play('cheer'); }
    if (Math.random() < 0.6) this.say(r, pick(TAUNTS[r.name]));
  }
  snatch(r: Rider, foe: Rider) {
    if (!foe.weapon || r.weapon) return;
    r.weapon = foe.weapon; r.wuses = 8; foe.weapon = null; this.banner = 'GOT THE ' + r.weapon.toUpperCase() + '!'; this.bannerT = 1.2; this.float(foe, 'SNATCHED!', '#9fe6ff'); sfx.play('pickup');
  }
  // grabs: Brick drags a rival alongside and headbutts him; Kat leaps across and boots him off his bike
  updateGrab(r: Rider, dt: number) {
    const f = r.grabFoe, side = r.actSide;
    if (!f || f.out || f.act === 'crash') { r.act = 'ride'; r.grabFoe = null; return; }
    const at = (t: number) => r.actT - dt < t && r.actT >= t;
    if (r.name === 'BRICK') {
      const k = Math.min(1, dt * 12); f.z += (r.z - f.z) * k; f.x += (r.x + side * 0.3 - f.x) * k; f.speed = r.speed;
      if (at(0.18)) { if (!f.boss && f.hp > 13) this.snatch(r, f); this.landHit(r, f, 13, side, true, 'HEADBUTT!'); }
      if (at(0.38) && f.act !== 'crash') this.landHit(r, f, 13, side, true);
      if (r.actT >= 0.56) { if (f.act !== 'crash') { f.pushX = side * 2.6; f.wob = 0.9; } r.act = 'ride'; r.grabFoe = null; }
    } else {
      const k = Math.min(1, dt * 10); f.z += (r.z - f.z) * k; f.speed = r.speed;
      if (at(0.26)) { if (!f.boss && f.hp > 40) this.snatch(r, f); this.landHit(r, f, f.boss ? 28 : 40, side, true, 'FLYING KICK!'); if (f.act !== 'crash') f.pushX = side * 3; }
      if (r.actT >= 0.56) { r.act = 'ride'; r.grabFoe = null; }
    }
  }
  combat() {
    for (const r of this.riders) {
      if ((r.act !== 'punch' && r.act !== 'kick') || r.hitDone || r.actT < 0.06 || r.actT > 0.24 || r.out) continue;
      // the swing is live for a few frames and the reach is generous, so a blow that looks like it lands does land
      const reach = r.act === 'kick' ? 0.66 : r.weapon ? 0.72 : 0.56;
      const ok = (o: Rider | null): o is Rider => !!o && o !== r && !o.out && o.act !== 'crash' && o.kind !== r.kind && Math.abs(o.z - r.z) < SEG * 1.5 && (o.x - r.x) * r.actSide > -0.05 && Math.abs(o.x - r.x) < reach;
      const foe = ok(r.target) ? r.target : this.riders.filter(ok).sort((a, b) => Math.abs(a.x - r.x) - Math.abs(b.x - r.x))[0];
      if (!foe) continue;
      r.hitDone = true;
      const dmg = r.kind === 'rival' ? Math.round(((r.act === 'kick' ? 12 : 8) + (r.weapon ? 6 : 0)) * 0.75) : (r.act === 'kick' ? 16 : 10) + (r.weapon ? 6 : 0);
      // any blow from an empty-handed player rips a gang rider's weapon off him (Viper hangs on to his chain unless it's a kick, half the time)
      const steal = foe.weapon && r.kind === 'hero' && !r.weapon && foe.hp > dmg && (!foe.boss || (r.act === 'kick' && Math.random() < 0.5));
      this.landHit(r, foe, dmg, r.actSide, r.act === 'kick' || !!r.weapon);
      if (steal) this.snatch(r, foe);
    }
  }

  // ---------- draw ----------
  draw(g: CanvasRenderingContext2D) {
    const W = VW, H = VH;
    const ox = this.shake > 0 && S.shake ? rnd(-1, 1) * this.shake : 0;
    const meS = this.heroes.find((h) => !h.cpu) || this.heroes[0], meZ = Math.min(...this.heroes.filter((h) => !h.cpu).map((h) => h.z), meS.z), spdS = this.state === 'race' ? meS.speed / MAXS : 0;
    // a fine judder at top speed and under nitro
    const oy = S.shake && (spdS > 0.9 || meS.boostT > 0) ? Math.sin(this.t * 61) * (meS.boostT > 0 ? 2.2 : 1) : 0;
    g.save(); g.translate(ox, oy);
    { const tilt = this.state === 'race' ? -meS.lean * 0.022 * clamp(spdS, 0, 1) : 0; if (tilt) { g.translate(W / 2, H * 0.6); g.rotate(tilt); g.scale(1.04, 1.04); g.translate(-W / 2, -H * 0.6); } } // the camera tilts a touch into the lean
    // sky + skyline
    // sunset to night over the length of the race
    const night = clamp(this.camZ / this.len * 1.15, 0, 1), storm = this.seg(this.camZ + PLAYERZ).city === 1;
    const mix = (a: number[], b: number[]) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * night)).join(',')})`;
    const sky = g.createLinearGradient(0, 0, 0, H * 0.6); sky.addColorStop(0, mix([27, 11, 58], [4, 3, 14])); sky.addColorStop(0.55, mix([122, 42, 122], [22, 16, 52])); sky.addColorStop(1, mix([255, 138, 74], [70, 30, 80]));
    g.fillStyle = sky; g.fillRect(-20, 0, W + 40, H);
    if (night > 0.25) { g.fillStyle = '#fff'; for (const [x, y, b] of this.stars) { g.globalAlpha = Math.min(1, (night - 0.25) * 2) * (0.4 + 0.6 * Math.abs(Math.sin(this.t * 2 + b * 9))) * (storm ? 0.2 : 1); g.fillRect(((x - this.skyOff * 300) % 2400 + 2400) % 2400 * W / 2400 * 1.4 - 40, y, 2, 2); } g.globalAlpha = 1; }
    const sk = ART.bg.skyline;
    const introLift = this.state === 'intro' ? Math.max(0, 1 - this.introT / 1.3) : 0;
    const camH = CAMH * (1 - 0.12 * clamp(spdS, 0, 1)) + introLift * 5200; // camera drops lower as you go faster
    const depth = DEPTH * this.fovK, pz = PLAYERZ * this.fovK;
    // far layer: Crane Tower and its crane, blinking light
    { const tx = ((W * 0.72 - this.skyOff * 2000 * 0.25) % (W * 2) + W * 2) % (W * 2) - W * 0.3, ty = H * 0.08 + introLift * 140;
      g.fillStyle = mix([60, 30, 70], [14, 10, 30]); g.fillRect(tx, ty, 70, H * 0.45); g.fillRect(tx + 30, ty - 60, 6, 60); g.fillRect(tx - 60, ty - 60, 170, 6);
      g.fillStyle = '#ffcf6a'; for (let yy = ty + 12; yy < ty + H * 0.42; yy += 16) for (let xx = tx + 8; xx < tx + 62; xx += 14) if ((xx * 7 + yy * 3) % 5 < 2) g.fillRect(xx, yy, 5, 6);
      if (Math.floor(this.t * 1.5) % 2) { g.fillStyle = '#ff2a2a'; g.beginPath(); g.arc(tx + 33, ty - 64, 4, 0, 7); g.fill(); } }
    if (sk) {
      const sh = H * 0.5, sw = sk.width * (sh / sk.height); const off = ((this.skyOff * 2000) % sw + sw) % sw;
      for (let x = -off - sw; x < W + sw; x += sw) { g.drawImage(sk, Math.floor(x), introLift * 140, Math.ceil(sw) + 1, sh); if (x < W && x + sw > 0) this.skyLife(g, Math.floor(x), introLift * 140, sh / sk.height); }
      if (night > 0) { g.fillStyle = `rgba(8,4,26,${night * 0.55})`; g.fillRect(-20, introLift * 140, W + 40, sh); }
    }
    if (this.skyEvt) this.drawSkyEvt(g, W, H, night);
    // near layer: lit tenement silhouettes scrolling faster than the skyline
    const nl = this.near(); const nw = nl.width, noff = ((this.skyOff * 2000 * 1.7) % nw + nw) % nw;
    for (let x = -noff - nw; x < W + nw; x += nw) g.drawImage(nl, Math.floor(x), H * 0.33 + introLift * 140);
    if (storm) { g.fillStyle = 'rgba(20,20,40,0.35)'; g.fillRect(-20, 0, W + 40, H * 0.55); }
    const base = this.seg(this.camZ), basePct = (this.camZ % SEG) / SEG;
    const playerSeg = this.seg(this.camZ + pz);
    const camY = camH + ease(playerSeg.y, playerSeg.y2, ((this.camZ + pz) % SEG) / SEG);
    let x = 0, dx = -(base.curve * basePct); let maxy = H;
    const proj: { sx1: number; sy1: number; w1: number; sx2: number; sy2: number; w2: number; sc1: number; sc2: number; clip: number; seg: Seg; looped: number }[] = [];
    const n = this.segs.length;
    for (let i = 0; i < DRAW; i++) {
      const s = this.segs[(base.i + i) % n]; const looped = s.i < base.i ? this.len : 0;
      const z1 = s.z + looped - this.camZ, z2 = z1 + SEG;
      const cx1 = -this.camX - x, cx2 = -this.camX - x - dx;
      x += dx; dx += s.curve;
      if (z1 <= 1) { continue; }
      const sc1 = depth / z1, sc2 = depth / z2;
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
      if (s.works !== undefined && p.sy2 < p.clip) { const e = s.works > 0 ? 0.36 : -0.36; g.strokeStyle = (s.i >> 1) % 2 ? '#ff2a2a' : '#f4f4f4'; g.lineWidth = Math.max(1, p.w1 * 0.008); g.beginPath(); g.moveTo(p.sx1 + p.w1 * e, p.sy1 - p.w1 * 0.11); g.lineTo(p.sx2 + p.w2 * e, p.sy2 - p.w2 * 0.11); g.stroke(); } // red-and-white tape strung along the cones
      for (const sp of s.sprites) this.drawSprite(g, 'road', sp.f, p.sx1 + p.sc1 * sp.x * ROADW * W / 2, p.sy1, p.sc1, sp.k === 'bldg' ? 2600 : sp.k === 'board' ? 1500 : sp.k === 'lamp' ? 700 : sp.k === 'sign' ? 900 : sp.k === 'rail' ? 650 : 320, p.clip, sp.s < 0);
      for (const sp of s.sprites) if (sp.k === 'bldg') this.bldgLife(g, sp.f, p.sx1 + p.sc1 * sp.x * ROADW * W / 2, p.sy1, p.sc1, p.clip, sp.s < 0, s.i);
      for (const c of carsAt.get(s.i) || []) { const pc = (c.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc; const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * c.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc; this.drawSprite(g, 'traffic', ({ taxi: 0, sedan: 1, truck: 2, bus: 3 } as any)[c.k], sx, sy, sc, c.w, p.clip, false);
        const mh = this.heroes.find((h) => !h.cpu) || this.heroes[0], cdz = c.z - mh.z; if (cdz > SEG * 4 && cdz < SEG * 45 && Math.abs(c.x - mh.x) < 0.45 && Math.floor(this.t * 5) % 2) { const ts = Math.max(10, c.w * 0.15 * sc * W / 2), ty = sy - c.w * 0.62 * sc * W / 2 - ts * 1.2; if (ty < p.clip) { g.save(); g.fillStyle = '#ffb02a'; g.strokeStyle = '#1a0d2a'; g.lineWidth = Math.max(1.5, ts * 0.18); g.beginPath(); g.moveTo(sx, ty - ts); g.lineTo(sx + ts, ty + ts * 0.7); g.lineTo(sx - ts, ty + ts * 0.7); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#1a0d2a'; g.fillRect(sx - ts * 0.09, ty - ts * 0.45, ts * 0.18, ts * 0.65); g.fillRect(sx - ts * 0.09, ty + ts * 0.3, ts * 0.18, ts * 0.18); g.restore(); } } } // a warning over a car in your lane
      for (const f of this.fires) if (this.seg(f.z).i === s.i) this.drawFire(g, p.sx1 + p.sc1 * f.x * ROADW * W / 2, p.sy1, p.sc1, Math.min(1, f.t * 2));
      for (const b of this.bottles) if (this.seg(b.tz).i === s.i) { const q = b.t / b.dur, mx = p.sx1 + p.sc1 * b.tx * ROADW * W / 2, rw = 0.2 * ROADW * p.sc1 * W / 2 * (1.3 - q * 0.3); if (rw > 1) { g.save(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(mx, p.sy1, rw, rw * 0.22, 0, 0, 7); g.fill(); g.lineWidth = Math.max(1.5, rw * 0.06); g.strokeStyle = Math.floor(this.t * 10) % 2 ? '#ff3a2a' : '#ffb02a'; g.stroke(); g.restore(); } } // where the bottle will land
      for (const b of this.bottles) if (this.seg(b.z).i === s.i) { const q = b.t / b.dur, h = Math.sin(q * Math.PI) * 700 + 260 * (1 - q), bx = p.sx1 + p.sc1 * b.x * ROADW * W / 2, by = p.sy1 - h * p.sc1 * W / 2, bs = Math.max(2, 60 * p.sc1 * W / 2);
        const HZ = ART.atlas.hazards; if (HZ) { const bk = bs * 4.5 / HZ.frames[2][3]; drawFrameX(g, HZ, 2, bx, by + HZ.frames[2][3] * bk * 0.5, false, bk, bk, b.t * 11, 1, HZ.frames[2][3] * bk * 0.5); } // the bottle tumbles end over end, rag blazing
        else { g.save(); g.translate(bx, by); g.rotate(b.t * 14); g.fillStyle = '#6a8a3a'; g.fillRect(-bs * 0.3, -bs * 0.6, bs * 0.6, bs * 1.2); g.fillStyle = '#ff9a2a'; g.beginPath(); g.arc(0, -bs * 0.8, bs * 0.35, 0, 7); g.fill(); g.restore(); } }
      for (const r of this.riders) {
        if (this.seg(r.z).i !== s.i || r.out && r.speed <= 0 && r.z < this.camZ || r.alley > 0) continue;
        const pc = (r.z % SEG) / SEG; const sc = p.sc1 + (p.sc2 - p.sc1) * pc;
        const sx = p.sx1 + (p.sx2 - p.sx1) * pc + sc * r.x * ROADW * W / 2; const sy = p.sy1 + (p.sy2 - p.sy1) * pc;
        r.sx = sx; r.sy = sy - r.air * sc * VH / 2; r.unit = RIDERW * sc * VW / 2;
        const back = r.kind === 'rival' ? (meZ - r.z) / SEG : -9; // how far behind you he is
        if (back > 1) { r.sx = -999; continue; } // out of sight behind you
        if (back > 0.4) { g.save(); g.globalAlpha = (1 - back) / 0.6; this.drawRider(g, r, sx, sy, sc, p.clip); g.restore(); }
        else this.drawRider(g, r, sx, sy, sc, p.clip);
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
      g.fillStyle = s.arch === 'FINISH' ? '#e8343c' : s.checkpoint ? '#1a6a3a' : s.arch.startsWith('WRONG') ? '#a01a1a' : '#1a0d2a'; g.fillRect(X(-1.25), top, X(1.25) - X(-1.25), bot - top);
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
    if (s.oil !== undefined && ART.atlas.hazards) { const ox = X(s.oil), wd = p.w1 * 0.42, f = s.i % 2, kx = wd / ART.atlas.hazards.frames[f][2]; drawFrameX(g, ART.atlas.hazards, f, ox, p.sy1 + wd * 0.02, s.i % 4 > 1, kx, kx * 0.75, 0); } // a cartoon oil slick with a rainbow sheen
    else if (s.oil !== undefined) { const ox = X(s.oil), rw = p.w1 * 0.16; g.fillStyle = 'rgba(8,6,14,0.85)'; g.beginPath(); g.ellipse(ox, p.sy1 - h1(4), rw, rw * 0.18, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(160,120,255,0.5)'; g.lineWidth = Math.max(1, rw * 0.05); g.beginPath(); g.ellipse(ox - rw * 0.15, p.sy1 - h1(6), rw * 0.5, rw * 0.07, 0, 0, 7); g.stroke(); }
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
    // launch ramp: a yellow and black wedge in one lane
    if (s.ramp !== undefined) { const rx = X(s.ramp), rw = p.w1 * 0.3, rh = h1(150); g.fillStyle = '#2a2236'; g.beginPath(); g.moveTo(rx - rw / 2, p.sy1); g.lineTo(rx + rw / 2, p.sy1); g.lineTo(rx + rw * 0.42, p.sy1 - rh); g.lineTo(rx - rw * 0.42, p.sy1 - rh); g.closePath(); g.fill();
      g.fillStyle = '#ffe14a'; for (let k = 0; k < 5; k++) if (k % 2 === 0) g.fillRect(rx - rw * 0.42 + k * rw * 0.168, p.sy1 - rh, rw * 0.168, rh * 0.35); g.fillStyle = '#ff7a20'; g.fillRect(rx - rw * 0.42, p.sy1 - rh - h1(8), rw * 0.84, h1(10)); }
    // police block: spike strips in two lanes, squad cars on the kerbs with lights going
    if (s.spikes) for (const l of s.spikes) { const lx = X(l), lw = p.w1 * 0.3, sh = h1(26); g.fillStyle = '#2a2a30'; g.fillRect(lx - lw / 2, p.sy1 - sh * 0.5, lw, sh * 0.5); g.fillStyle = '#d8d8e8'; const n = 10; for (let k = 0; k < n; k++) { const tx = lx - lw / 2 + (k + 0.5) * lw / n; g.beginPath(); g.moveTo(tx - lw / n * 0.4, p.sy1 - sh * 0.5); g.lineTo(tx, p.sy1 - sh * 1.4); g.lineTo(tx + lw / n * 0.4, p.sy1 - sh * 0.5); g.fill(); } }
    if (s.police && s.spikes) for (const side of [-1, 1]) { const cx = X(side * 1.35), cw = h1(520), ch = h1(260); g.fillStyle = '#e8e8f0'; g.fillRect(cx - cw / 2, p.sy1 - ch, cw, ch * 0.75); g.fillStyle = '#1a1a2a'; g.fillRect(cx - cw / 2, p.sy1 - ch * 0.62, cw, ch * 0.22); g.fillRect(cx - cw * 0.4, p.sy1 - ch * 0.25, cw * 0.18, ch * 0.25); g.fillRect(cx + cw * 0.22, p.sy1 - ch * 0.25, cw * 0.18, ch * 0.25);
      g.fillStyle = flash ? '#3a8aff' : '#ff3a3a'; g.fillRect(cx - cw * 0.2, p.sy1 - ch * 1.12, cw * 0.18, ch * 0.14); g.fillStyle = flash ? '#ff3a3a' : '#3a8aff'; g.fillRect(cx + cw * 0.02, p.sy1 - ch * 1.12, cw * 0.18, ch * 0.14); }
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
    // nitro: orange streaks and a hot vignette
    if (me.boostT > 0) { g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(255,150,50,0.6)'; g.lineWidth = 3; for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2 + i * 0.9, ph = ((this.t * 5 + i * 0.29) % 1); const r0 = 180 + ph * 360, r1 = r0 + 120 + ph * 160; g.globalAlpha = 0.6 * (1 - ph); g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H * 0.45 + Math.sin(a) * r0 * 0.6); g.lineTo(W / 2 + Math.cos(a) * r1, H * 0.45 + Math.sin(a) * r1 * 0.6); g.stroke(); }
      g.globalAlpha = 1; const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.65); vg.addColorStop(0, 'rgba(255,90,20,0)'); vg.addColorStop(1, 'rgba(255,90,20,0.28)'); g.fillStyle = vg; g.fillRect(0, 0, W, H); g.restore(); }
    // slipstream: wind lines wrapping round your bike
    if (me.slipT > 0.5 && me.sx > -900 && me.act === 'ride') { g.save(); g.strokeStyle = 'rgba(220,240,255,0.55)'; g.lineWidth = 2; for (let i = 0; i < 8; i++) { const side = i % 2 ? 1 : -1, ph = (this.t * 4 + i * 0.23) % 1, x = me.sx + side * me.unit * (0.35 + 0.1 * (i % 3)), y = me.sy - me.unit * (1.3 - ph * 1.2); g.globalAlpha = 0.7 * (1 - ph); g.beginPath(); g.moveTo(x, y); g.lineTo(x + side * me.unit * 0.06, y + me.unit * 0.35); g.stroke(); }
      g.globalAlpha = 1; g.font = '9px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillStyle = '#bfe8ff'; g.fillText('SLIPSTREAM', me.sx, me.sy - me.unit * 1.55); g.restore(); }
    // impact bursts where blows land
    if (this.lash && this.lash.from.sx > -900 && this.lash.to.sx > -900) {
      const l = this.lash, a = l.from, b = l.to, q = Math.min(1, l.t / 0.4), ax = a.sx, ay = a.sy - a.unit * 1.1, bx = ax + (b.sx - ax) * q, by = ay + (b.sy - b.unit * 0.8 - ay) * q - Math.sin(q * Math.PI) * a.unit * 0.6;
      g.save(); g.strokeStyle = '#d8d8f0'; g.lineWidth = Math.max(2, a.unit * 0.05); g.setLineDash([Math.max(3, a.unit * 0.06), Math.max(2, a.unit * 0.03)]);
      g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - a.unit * 0.5, bx, by); g.stroke(); g.setLineDash([]); g.restore();
    }
    for (const f of this.impacts) { const q = f.t / 0.28, rr = (f.big ? 46 : 32) * (0.5 + q); g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; g.strokeStyle = '#fff6c0'; g.lineWidth = f.big ? 4 : 3; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + f.x; g.moveTo(f.x + Math.cos(a) * rr * 0.3, f.y + Math.sin(a) * rr * 0.3); g.lineTo(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr); } g.stroke(); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(f.x, f.y, rr * 0.28 * (1 - q), 0, 7); g.fill(); g.restore(); }
    // the rival you'd hit right now gets a marker over his head
    if (this.state === 'race' && me.act === 'ride' && !me.cpu) { const tg = this.riders.filter((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && Math.abs(o.z - me.z) < SEG * 2.4 && Math.abs(o.x - me.x) < 0.75 && o.sx > -900).sort((a, b) => Math.abs(a.z - me.z) - Math.abs(b.z - me.z))[0];
      if (tg) { const y = tg.sy - tg.unit * (tg.boss ? 2.2 : 1.75) - Math.abs(Math.sin(this.t * 8)) * 5; g.fillStyle = '#ffe14a'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(tg.sx - 9, y - 12); g.lineTo(tg.sx + 9, y - 12); g.lineTo(tg.sx, y); g.closePath(); g.fill(); g.stroke(); } }
    // rain on the bridge
    if (storm) { g.strokeStyle = 'rgba(180,200,255,0.45)'; g.lineWidth = 1.5; g.beginPath(); for (const d of this.rain) { d.y += 22 + spd * 10; d.x -= 6 + spd * 4; if (d.y > H) { d.y = -20; d.x = Math.random() * (W + 200); } g.moveTo(d.x, d.y); g.lineTo(d.x - 6, d.y + 22); } g.stroke(); }
    // a rival right behind you: warning chevron on that side
    if (this.state === 'race' && me.act !== 'crash') { const bh = this.riders.find((o) => o.kind === 'rival' && !o.out && o.act !== 'crash' && o.z < me.z && me.z - o.z < SEG * 4); if (bh && Math.floor(this.t * 6) % 2) { const side = bh.x < me.x ? -1 : 1, x = W / 2 + side * 150; g.fillStyle = '#ff3a4a'; g.beginPath(); g.moveTo(x, H - 110); g.lineTo(x - 14, H - 84); g.lineTo(x + 14, H - 84); g.closePath(); g.fill(); g.font = '8px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillText(bh.name + '!', x, H - 70); } }
    // floating score text, speech bubbles, confetti
    for (const f of this.floats) { g.globalAlpha = Math.min(1, (1.4 - f.t) * 2); g.font = '12px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a0d2a'; g.strokeText(f.text, f.x, f.y - f.t * 40); g.fillStyle = f.c; g.fillText(f.text, f.x, f.y - f.t * 40); } g.globalAlpha = 1;
    if (this.state !== 'done' || this.resultT < this.dimAt) for (const r of this.riders) if (r.bubble && r.sx > -900 && r.unit > 20 && r.alley <= 0) { const t = r.bubble.text, fs = 9, w = t.length * fs + 18, x = clamp(r.sx, w / 2 + 6, W - w / 2 - 6), y = r.sy - r.unit * 1.9; g.fillStyle = '#fff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.beginPath(); g.rect(x - w / 2, y - 22, w, 24); g.fill(); g.stroke(); g.beginPath(); g.moveTo(x - 6, y + 2); g.lineTo(clamp(r.sx, x - 20, x + 20), y + 12); g.lineTo(x + 6, y + 2); g.fill(); g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.fillStyle = '#1a0d2a'; g.fillText(t, x, y - 6); }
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
    if (s.works !== undefined) { const f = s.works > 0 ? 0.667 : -0.667; quad(x1 + w1 * f, w1 / 3, x2 + w2 * f, w2 / 3, s.dark ? '#5e4834' : '#6a523a'); if (s.i % 7 === 0) quad(x1 + w1 * f, w1 / 4, x2 + w2 * f, w2 / 4, '#4a3828'); if (s.i % 11 === 3) quad(x1 + w1 * (f + 0.08), w1 / 14, x2 + w2 * (f + 0.08), w2 / 14, '#8a7458'); } // the unfinished lane: bare dirt and rubble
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
  // the bike on its own: the lower part of the frame, so the rider isn't on it
  drawBike(g: CanvasRenderingContext2D, a: Atlas, f: number, x: number, y: number, k: number, rot: number) {
    const fr = a.frames[f]; if (!fr) return; const h = fr[3] * k, w = fr[2] * k;
    g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.beginPath(); g.rect(-w, -h * 0.42, w * 2, h * 0.5); g.clip(); drawFrameX(g, a, f, 0, 0, false, k, k, 0); g.restore();
  }
  drawFire(g: CanvasRenderingContext2D, x: number, y: number, sc: number, alpha: number) {
    const s = sc * VW / 2, w = 380 * s, h = 300 * s; if (w < 1) return;
    const HZ = ART.atlas.hazards; if (HZ) { const f = 4 + (Math.floor(this.t * 11 + x * 0.013) % 4 + 4) % 4, k = w * 1.6 / HZ.frames[f][2]; drawFrameX(g, HZ, f, x, y + w * 0.03, Math.floor(this.t * 3 + x * 0.01) % 2 === 0, k, k * (0.9 + 0.1 * Math.sin(this.t * 9 + x)), 0, alpha); return; } // cartoon flames, four frames on a loop
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = alpha;
    for (let k = 0; k < 3; k++) { const fl = Math.sin(this.t * 13 + k * 2 + x * 0.05) * 0.2 + 1; g.fillStyle = ['rgba(255,80,20,0.7)', 'rgba(255,170,40,0.6)', 'rgba(255,240,160,0.5)'][k]; g.beginPath(); g.ellipse(x, y - h * 0.45 * fl * (1 - k * 0.2), w * (0.5 - k * 0.12), h * 0.5 * fl * (1 - k * 0.2), 0, 0, 7); g.fill(); }
    g.restore();
  }
  // past the finish: the bike rolls to a stop, the hero hops off, takes in the docks with their back to you,
  // then turns to face the camera and salutes
  drawSalute(g: CanvasRenderingContext2D, r: Rider, sx: number, sy: number, sc: number, clip: number) {
    const a = ART.atlas[r.atlas], heroA = ART.atlas[r.atlas === 'bike_kat' ? 'kat' : 'brick']; if (!a || !heroA) return;
    const k = (RIDERW * 1.9 * sc * VW / 2) / a.frames[0][3], unit = RIDERW * sc * VW / 2;
    const hk = (RIDERW * HERO_K * sc * VW / 2) / heroA.frames[0][3], T = r.dismT, side = r.x > 0.2 ? -1 : 1; // step off on the roomier side
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(sx, sy, RIDERW * 0.36 * sc * VW / 2, RIDERW * 0.07 * sc * VW / 2, 0, 0, Math.PI * 2); g.fill();
    if (sy - a.frames[0][3] * k > clip) return;
    this.drawBike(g, a, BF.straight, sx, sy, k, r.skid > 0 ? r.skidDir * 0.24 * ease(0, 1, r.skid) : 0); // the bike left where it skidded to a stop
    const stand = sx + side * unit * (r.name === 'BRICK' ? 0.78 : 0.62), has = (i: number) => !!heroA.frames[i];
    const hid = r.atlas === 'bike_kat' ? 'kat' : 'brick', sb = ART.at[hid]?.[hid + '_sx'], s4 = sb !== undefined && has(sb + 3);   // v58: the four-frame salute
    const front = s4 ? sb! : has(HX5.front) ? HX5.front : HX2.victory, salute = s4 ? sb! + 2 : has(HX5.salute) ? HX5.salute : HX2.victory, grin = s4 ? sb! + 3 : has(HX5.salute2) ? HX5.salute2 : salute;
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(stand, sy, unit * 0.22, unit * 0.05, 0, 0, Math.PI * 2); g.fill();
    if (T < 0.42) { // swing a leg over and hop down beside the bike
      const p = ease(0, 1, T / 0.42);
      drawFrameX(g, heroA, HX2.air, sx + (stand - sx) * p, sy - unit * 0.35 * (1 - p) - Math.sin(p * Math.PI) * unit * 0.3, side < 0, hk, hk, side * 0.25 * (1 - p));
    } else if (T < 0.6) drawFrameX(g, heroA, HX.crouch, stand, sy, side < 0, hk, hk * (1 - 0.06 * Math.sin((T - 0.42) / 0.18 * Math.PI)), 0); // land
    else if (T < 0.75) drawFrameX(g, heroA, HX3.back[0], stand, sy, false, hk, hk, 0); // a beat with the back to us
    else if (T < 1.0) { // turn round to face the camera
      const q = (T - 0.75) / 0.25, w = Math.abs(Math.cos(q * Math.PI));
      drawFrameX(g, heroA, q < 0.5 ? HX3.back[0] : front, stand, sy, false, Math.max(0.01, hk * w), hk, 0);
    } else if (T < 1.2) drawFrameX(g, heroA, front, stand, sy, false, hk, hk, 0);
    else { const hop = T < 1.45 ? Math.sin((T - 1.2) / 0.25 * Math.PI) * unit * 0.04 : 0; drawFrameX(g, heroA, T > 2.05 ? grin : s4 && T < 1.32 ? sb! + 1 : salute, stand, sy - hop, false, hk, hk, 0); } // snap the salute, then a grin
    if (T >= 1.2 && !r.saluted) { r.saluted = true; sfx.play('confirm'); if (!r.cpu) this.say(r, r.name === 'KAT' ? 'MISSION DONE!' : 'ALL CLEAR!'); }
    r.sx = stand; r.sy = sy; r.unit = unit;
  }
  // the city at night: a few windows go dark and light up again, aerial lights blink
  winOff(id: number, i: number) { const h = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); }; const per = 3 + h(id * 7.1 + i) * 6, ep = Math.floor((this.t + h(i * 3.3 + id) * per) / per); return h(id * 1.7 + i * 9.3 + ep * 0.77) < 0.14; }
  bldgLife(g: CanvasRenderingContext2D, f: number, sx: number, sy: number, sc: number, clip: number, flip: boolean, id: number) {
    const a = ART.atlas.road, fr = a && a.frames[f]; if (!fr) return;
    const k = 2600 * sc * VW / 2 / fr[2]; if (k < 0.04 || sy - fr[3] * k > clip) return;
    const ax = fr[4], ay = fr[5], X = (px: number) => (flip ? sx - (px - ax) * k : sx + (px - ax) * k), Y = (py: number) => sy + (py - ay) * k;
    const ws = BLDG_WIN[f] || []; g.fillStyle = '#1d1233';
    for (let i = 0; i < ws.length; i++) { if (!this.winOff(id * 31 + f, i)) continue; const w = ws[i], y0 = Y(w[1]); if (y0 + w[3] * k > clip) continue; const x0 = X(w[0]), x1 = X(w[0] + w[2]); g.fillRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), w[3] * k); }
    const L = BLDG_LIGHT[f]; if (L) { const on = (this.t * 0.8 + id * 0.37) % 1 < 0.5, x = X(L[0]), y = Y(L[1]), r = Math.max(2, L[2] * k); if (y + r / 2 < clip && (L[3] ? !on : on)) { g.fillStyle = L[3] ? '#5a1a2a' : '#ff2a2a'; g.fillRect(x - r / 2, y - r / 2, r, r); } }
  }
  skyLife(g: CanvasRenderingContext2D, ox: number, oy: number, s: number) {
    g.fillStyle = '#1a1036';
    for (let i = 0; i < SKY_WIN.length; i++) if (this.winOff(5, i)) { const w = SKY_WIN[i]; g.fillRect(ox + w[0] * s, oy + w[1] * s, Math.max(1, w[2] * s), Math.max(1, w[3] * s)); }
    const r = Math.max(2, Math.round(5 * s));
    for (let i = 0; i < SKY_TOPS.length; i++) if ((this.t * 0.7 + i * 0.29) % 1 < 0.45) { const [x, y] = SKY_TOPS[i]; g.fillStyle = '#ff2a2a'; g.fillRect(Math.round(ox + x * s - r / 2), Math.round(oy + y * s - r - 1), r, r); }
  }
  // something slow crossing the sky behind the towers: an airliner's blinking lights, the Harlow blimp with its ticker, the black helicopter
  drawSkyEvt(g: CanvasRenderingContext2D, W: number, H: number, night: number) {
    const e = this.skyEvt!, q = e.t / e.dur, x = e.dir > 0 ? -160 + (W + 320) * q : W + 160 - (W + 320) * q, y = H * e.y + Math.sin(e.t * 0.6) * 4;
    const blink = Math.floor(this.t * 2.2) % 2 === 0;
    g.save(); g.globalAlpha = Math.min(1, e.t / 0.8, (e.dur - e.t) / 0.8);
    const SA = ART.atlas.sky, fl = e.dir < 0;
    // map a point in a sky frame (frame pixels) to the screen
    const fx = (f: number, px: number, k: number) => x + (px - SA!.frames[f][4]) * k * (fl ? -1 : 1), fy = (f: number, py: number, k: number) => y + (py - SA!.frames[f][5]) * k;
    if (e.k === 'plane' && SA) {
      const k = 0.34; drawFrameX(g, SA, 1, x, y, fl, k, k, 0);
      if (blink) { g.fillStyle = '#ff3030'; g.fillRect(fx(1, 36, k) - 1, fy(1, 17, k) - 1, 3, 3); }
      if (Math.floor(this.t * 1.3) % 2) { g.fillStyle = '#ffffff'; g.fillRect(fx(1, 330, k) - 1, fy(1, 78, k) - 1, 2, 2); }
    } else if (e.k === 'banner' && SA) {
      const k = 0.5; drawFrameX(g, SA, 2, x, y, fl, k, k, Math.sin(e.t * 1.7) * 0.015);
      const l = Math.min(fx(2, 6, k), fx(2, 180, k)), t = fy(2, 17, k), bw = 174 * k, bh = 47 * k; // text on the towed banner
      g.save(); g.beginPath(); g.rect(l, t, bw, bh); g.clip(); const m = e.msg || "EAT AT DOT'S", fs = Math.max(6, Math.min(10, Math.floor(bw * 0.94 / m.length))); g.fillStyle = '#d0202a'; g.font = fs + 'px "Press Start 2P", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(m, l + bw / 2 + Math.sin(e.t * 3) * 0.6, t + bh / 2 + 1); g.restore();
    } else if (e.k === 'blimp' && SA) {
      const k = 0.28; drawFrameX(g, SA, 0, x, y, fl, k, k, 0);
      const l = Math.min(fx(0, 173, k), fx(0, 583, k)), t = fy(0, 82, k), bw = 410 * k, bh = 74 * k; // the neon sign on its side
      g.save(); g.beginPath(); g.rect(l, t, bw, bh); g.clip(); g.font = '12px "Press Start 2P", monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
      const msg = "HARLOW HEAT * EAT AT DOT'S * ROXY TONIGHT * RIVERTOWN DOCKS * ", tw = g.measureText(msg).width, sh = (this.t * 26) % tw, ty = t + bh / 2 + 1;
      const hue = Math.floor(this.t / 3) % 2, core = hue ? '#ff5ce0' : '#5cf4ff', edge = hue ? '#8a1a7a' : '#1a6a8a';
      const flick = Math.sin(this.t * 31) > 0.93; // the odd neon stutter
      if (!flick) { g.fillStyle = edge; g.fillText(msg + msg, l + 4 - sh + 1, ty + 1); g.fillStyle = core; g.fillText(msg + msg, l + 4 - sh, ty); }
      g.restore();
      if (blink) { g.fillStyle = '#ff3030'; g.fillRect(fx(0, 415, k) - 1, fy(0, 12, k) - 1, 3, 3); }
    } else if (e.k === 'plane') {
      g.save(); g.translate(x, y); g.scale(e.dir * 1.6, 1.6); // an airliner, side on, nav lights blinking
      g.fillStyle = night > 0.4 ? '#120c22' : '#2a1c40'; g.fillRect(-14, -2, 28, 4); g.fillRect(12, -1, 4, 2); g.fillRect(-5, -9, 6, 16); g.fillRect(-15, -8, 4, 7);
      g.fillStyle = blink ? '#ff3030' : '#ffffff'; g.fillRect(-5, -10, 2, 2); g.fillStyle = blink ? '#ffffff' : '#30ff60'; g.fillRect(-5, 7, 2, 2);
      if (Math.floor(this.t * 1.3) % 2) { g.fillStyle = '#ffffff'; g.fillRect(-15, -9, 2, 2); } g.restore();
    } else if (e.k === 'blimp') {
      const bw = 120, bh = 34; g.fillStyle = '#1a1030'; g.beginPath(); g.ellipse(x, y, bw / 2 + 2, bh / 2 + 2, 0, 0, 7); g.fill();
      g.fillStyle = '#8a86a8'; g.beginPath(); g.ellipse(x, y, bw / 2, bh / 2, 0, 0, 7); g.fill(); g.fillStyle = '#aaa6c8'; g.fillRect(x - bw * 0.3, y - bh * 0.38, bw * 0.6, 4);
      g.fillStyle = '#5a5678'; g.fillRect(x - e.dir * bw * 0.5 - 6, y - bh * 0.55, 12, 9); g.fillRect(x - e.dir * bw * 0.5 - 6, y + bh * 0.3, 12, 9); g.fillRect(x - 10, y + bh / 2, 20, 7);
      g.fillStyle = '#120a1e'; g.fillRect(x - bw * 0.36, y - 6, bw * 0.72, 12); // the ticker band
      g.save(); g.beginPath(); g.rect(x - bw * 0.36, y - 6, bw * 0.72, 12); g.clip(); g.fillStyle = '#ffb02a'; g.font = '8px "Press Start 2P", monospace'; g.textAlign = 'left';
      const msg = "HARLOW HEAT * EAT AT DOT'S * ROXY TONIGHT * RIVERTOWN DOCKS * ", tw = msg.length * 8, sh = (this.t * 22) % tw; g.fillText(msg + msg, x - bw * 0.36 - sh, y + 4); g.restore();
      if (blink) { g.fillStyle = '#ff3030'; g.fillRect(x - 2, y + bh / 2 + 6, 3, 3); }
    } else if (e.k === 'heli') {
      const HA = ART.atlas.heli; const k = 0.13;
      if (HA) drawFrameX(g, HA, 0, x, y + 14, fl, k, k, Math.sin(e.t * 0.9) * 0.03); else { g.fillStyle = '#0e0a16'; g.fillRect(x - 30, y - 6, 60, 14); }
      g.fillStyle = '#0e0a16'; const rl = 50 * (0.5 + 0.5 * Math.abs(Math.sin(this.t * 40))); g.fillRect(x - rl, y - 16, rl * 2, 2);
      if (blink) { g.fillStyle = '#ff3030'; g.fillRect(x + (fl ? 24 : -26), y - 6, 3, 3); }
    }
    g.restore();
  }
  // Kat's flying kick: she springs off her bike, boots the rival, and lands back in the saddle
  drawKatLeap(g: CanvasRenderingContext2D, r: Rider, a: Atlas, f: number, sx: number, sy: number, k: number, unit: number, sc: number) {
    this.drawBike(g, a, BF.straight, sx, sy, k, 0);
    const heroA = ART.atlas.kat, foe = r.grabFoe; if (!heroA || !foe) return;
    const q = r.actT / 0.52, out = q < 0.5 ? q * 2 : (1 - q) * 2;
    const tx = foe.sx > -900 ? foe.sx - r.actSide * foe.unit * 0.2 : sx + r.actSide * unit * 0.8, ty = foe.sx > -900 ? foe.sy : sy;
    const hk = (RIDERW * HERO_K * sc * VW / 2) / heroA.frames[0][3];
    const x = sx + (tx - sx) * out, y = sy + (ty - sy) * out - Math.sin(out * Math.PI / 2) * unit * 0.45 - unit * 0.5;
    drawFrameX(g, heroA, r.actT > 0.18 && r.actT < 0.36 ? HX2.wall : HX2.air, x, y, r.actSide < 0, hk, hk, 0);
  }
  drawRider(g: CanvasRenderingContext2D, r: Rider, sx: number, sy: number, sc: number, clip: number) {
    let f: number, flip = false; const a0 = ART.atlas[r.atlas] || { frames: [] };
    if (r.kind === 'hero') {
      f = BF.straight;
      const steer = r.cpu ? 0 : r.pad.x;
      if (r.act === 'crash') f = BF.crash;
      else if (r.act === 'punch' || (r.act === 'grab' && r.name === 'BRICK')) f = r.actSide < 0 ? BF.punchL : BF.punchR;
      else if (r.act === 'kick') f = r.actSide < 0 ? BF.kickL : BF.kickR;
      else if (steer < -0.3) f = BF.leanL; else if (steer > 0.3) f = BF.leanR;
      else if (r.look && r.look > 0 && a0.frames.length > BF.backR) { const p = 1 - r.look / LOOK, full = p > 0.22 && p < 0.78; f = r.lookSide! < 0 ? (full ? BF.backL : BF.glanceL) : (full ? BF.backR : BF.glanceR); }
    } else {
      f = r.frBase + (r.act === 'crash' || r.out ? 3 : r.act === 'punch' || r.act === 'kick' ? 2 : Math.abs(this.seg(r.z).curve) > 1 ? 1 : 0);
      flip = r.act === 'punch' || r.act === 'kick' ? r.actSide < 0 : this.seg(r.z).curve < -1;
    }
    if (r.kind === 'hero' && r.dismT > 0) { this.drawSalute(g, r, sx, sy, sc, clip); return; }
    if (r.kind === 'hero' && r.celebrate > 0 && r.act === 'ride') f = Math.floor(this.t * 5) % 2 ? BF.punchL : BF.punchR;
    if (r.flash > 0 && r.kind === 'hero' && Math.floor(this.t * 16) % 2) return;
    const a = ART.atlas[r.atlas]; if (!a) return;
    const big = r.boss ? 1.35 : 1; // VIPER is a size bigger than his gang
    const k = (RIDERW * 1.9 * sc * VW / 2) / a.frames[0][3] * big;
    const unit = RIDERW * sc * VW / 2 * big, spd = r.speed / MAXS;
    const gy = sy; sy = sy - r.air * sc * VH / 2; // lifted off the ground on jumps
    const sh = 1 / (1 + r.air / 300);
    g.fillStyle = `rgba(0,0,0,${0.35 * sh})`; g.beginPath(); g.ellipse(sx, gy, RIDERW * 0.36 * sc * VW / 2 * sh, RIDERW * 0.07 * sc * VW / 2 * sh, 0, 0, Math.PI * 2); g.fill();
    if (sy - a.frames[f][3] * k > clip) return;
    const spark = (n: number, dir: number) => { for (let i = 0; i < n; i++) this.sparks.push({ x: sx + rnd(-0.15, 0.15) * unit, y: sy - rnd(0, 0.05) * unit, vx: dir * rnd(60, 260) + rnd(-60, 60), vy: -rnd(120, 380), t: 0, life: rnd(0.2, 0.45) }); };
    if (r.kind === 'rival' && r.hp <= 0 && (r.act === 'crash' || r.out)) {
      // wipe-out: the bike cartwheels off the road, then lies there smoking
      const ct = r.out ? 2.2 : 2.2 - r.crashT, side = r.crashSide, p = Math.min(1, ct / 1.1);
      if (ct < 1.4 && Math.random() < 0.9) spark(3, -side);
      const slide = r.crashKind === 'slide', e = 1 - (1 - p) * (1 - p);
      // cartwheel: the bike flips end over end off the road; slide: it goes down flat and spins along the tarmac in a shower of sparks
      const bx = sx + side * unit * (slide ? e * 1.2 : p * 0.9), by = sy - (slide ? 0 : Math.sin(p * Math.PI) * unit * 0.5);
      const rot = slide ? side * (Math.PI / 2) + Math.sin(ct * 22) * 0.25 * (1 - p) : side * (p < 1 ? p * 7.5 : Math.PI / 2 + Math.sin(ct * 3) * 0.02);
      if (slide && p < 1) spark(2, -side);
      drawFrameX(g, a, f, bx, by, flip, k, k, rot, 1, a.frames[f][3] * k * 0.45);
      if (ct > 1.1 && Math.random() < 0.15) this.smoke.push({ x: bx + rnd(-0.1, 0.1) * unit, y: by - unit * 0.2, vx: rnd(-20, 20), vy: -rnd(30, 70), t: 0, life: 0.9, r: unit * 0.07 });
      // cartoon stars over the wreck
      if (ct > 0.8) { g.fillStyle = '#ffe14a'; for (let i = 0; i < 3; i++) { const an = this.t * 5 + i * 2.1; g.fillRect(bx + Math.cos(an) * unit * 0.25 - 2, by - unit * 0.55 + Math.sin(an) * unit * 0.07 - 2, Math.max(2, unit * 0.04), Math.max(2, unit * 0.04)); } }
      return;
    }
    if (r.act === 'crash') {
      const side = r.crashSide;
      const heroA = r.kind === 'hero' ? ART.atlas[r.atlas === 'bike_kat' ? 'kat' : 'brick'] : null;
      if (!heroA || heroA.frames.length < HX.count) { const ct = 1.4 - r.crashT; if (ct < 0.9 && Math.random() < 0.8) spark(2, -side); drawFrameX(g, a, f, sx, sy, flip, k, k, side * Math.min(ct, 0.3) * 1.2 * (1 - Math.max(0, ct - 1) / 0.4)); return; }
      // three ways to come off: a sideways tumble, a high-side over the bars, a low slide along the tarmac
      const ct = 2.45 - r.crashT, kind = r.crashKind;
      const hk = (RIDERW * HERO_K * sc * VW / 2) / heroA.frames[0][3], fhH = heroA.frames[HX.tumble][3] * hk;
      const lie = side * 1.3, far = (kind === 'highside' ? 1.5 : kind === 'slide' ? 0.95 : 1.2) * unit;
      // the bike goes down, lies there, then gets hauled upright for the remount
      let bRot = lie;
      if (ct < 0.2) bRot = lie * (ct / 0.2);
      else if (ct > 1.85 && ct < 2.1) bRot = lie * (1 - ease(0, 1, (ct - 1.85) / 0.25));
      else if (ct >= 2.1) bRot = 0;
      if (ct < 0.18) drawFrameX(g, a, f, sx, sy, flip, k, k, bRot);
      else this.drawBike(g, a, BF.straight, sx, sy, k, bRot);
      if (((kind === 'slide' && ct < 1.0) || ct < 0.45) && Math.random() < 0.8) spark(2, -side);
      if (ct < 0.18) return;
      const face = side > 0;
      if (ct < 1.2) {
        if (kind === 'highside') {
          // thrown high over the bars, two full turns in the air, then a thump
          const p = Math.min(1, (ct - 0.18) / 0.87);
          if (ct < 1.05) drawFrameX(g, heroA, HX.tumble, sx + side * far * p, sy - Math.sin(p * Math.PI) * unit * 1.5 - unit * 0.3 * p, side < 0, hk, hk, side * p * 12.6, 1, fhH * 0.4);
          else drawFrameX(g, heroA, HX.bounce, sx + side * far, sy - unit * 0.3 - Math.sin((ct - 1.05) / 0.15 * Math.PI) * unit * 0.12, side < 0, hk, hk, 0);
        } else if (kind === 'slide') {
          // flat on the back, skidding along beside the bike in a shower of sparks
          const p = Math.min(1, (ct - 0.18) / 0.9), e = 1 - (1 - p) * (1 - p);
          drawFrameX(g, heroA, HX.bounce, sx + side * far * e, sy, side < 0, hk, hk, side * 0.08 * Math.sin(ct * 30) * (1 - p));
          if (p < 1 && Math.random() < 0.7) this.sparks.push({ x: sx + side * far * e, y: sy - unit * 0.05, vx: -side * rnd(80, 260), vy: -rnd(60, 200), t: 0, life: rnd(0.15, 0.35) });
        } else {
          const p = Math.min(1, (ct - 0.18) / 0.8);
          if (ct < 0.98) drawFrameX(g, heroA, p < 0.75 ? HX.tumble : HX.bounce, sx + side * far * Math.min(1, p * 1.1), sy - Math.sin(Math.min(1, p) * Math.PI) * unit * 0.7 - unit * 0.15 * (1 - p), side < 0, hk, hk, p < 0.75 ? side * p * 9 : 0, 1, fhH * 0.4);
          else drawFrameX(g, heroA, HX.bounce, sx + side * far, sy, side < 0, hk, hk, 0);
        }
        return;
      }
      const back = kind === 'highside' ? sy - unit * 0.3 : sy;
      if (ct < 1.45) { drawFrameX(g, heroA, ct < 1.32 ? HX.knee : HX.rise, sx + side * far, back, face, hk, hk, 0); return; }
      // run back to the bike, haul it upright, vault into the saddle
      const near = side * unit * 0.42;
      if (ct < 1.85) { const p = ease(0, 1, (ct - 1.45) / 0.4); drawFrameX(g, heroA, HX.walk[Math.floor(ct * 18) % 8], sx + side * far + (near - side * far) * p, back + (sy - back) * p - Math.abs(Math.sin(ct * 18)) * unit * 0.03, face, hk, hk, -side * 0.12); return; }
      if (ct < 2.1) { drawFrameX(g, heroA, HX.lift, sx + near, sy, face, hk, hk, 0); return; }
      const p = ease(0, 1, (ct - 2.1) / 0.35); // a smooth hop back into the saddle
      drawFrameX(g, heroA, HX2.air, sx + near * (1 - p), sy - Math.sin(p * Math.PI) * unit * 0.45 - unit * 0.2 * p, face, hk, hk, -side * 0.3 * (1 - p));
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
    if (r.skid > 0) { const q = ease(0, 1, r.skid); f = BF.straight; flip = false; rot = r.skidDir * 0.24 * q + Math.sin(this.t * 50) * 0.015 * (1 - q); lift = 0; }
    if (r.act === 'grab' && r.name === 'KAT' && r.grabFoe && r.actT < 0.52) { this.drawKatLeap(g, r, a, f, sx, sy + shakeY, k, unit, sc); return; }
    if (r.boss) { g.save(); g.globalCompositeOperation = 'lighter'; const gr = g.createRadialGradient(sx, sy - unit * 0.7, 0, sx, sy - unit * 0.7, unit * 0.9); gr.addColorStop(0, 'rgba(255,40,60,0.28)'); gr.addColorStop(1, 'rgba(255,40,60,0)'); g.fillStyle = gr; g.fillRect(sx - unit, sy - unit * 1.6, unit * 2, unit * 1.8); g.restore(); }
    // Brick's headbutt: a quick forward snap on each blow
    if (r.act === 'grab' && r.name === 'BRICK') { const q = r.actT; rot += r.actSide * (q < 0.18 || (q > 0.26 && q < 0.38) ? -0.06 : 0.14) ; }
    drawFrameX(g, a, f, sx, sy + shakeY - lift, flip, kx, ky, rot);
    // police lights flashing red and blue on the back of the bike
    if (r.siren && !r.out && r.act !== 'crash') { const on = Math.floor(this.t * 7) % 2; g.save(); g.globalCompositeOperation = 'lighter'; g.translate(sx, sy + shakeY - lift); g.rotate(rot);
      for (const ex of [-1, 1]) { const lit = (ex < 0) === !!on, c = ex < 0 ? '255,40,50' : '60,110,255', lx = ex * unit * 0.2, ly = -unit * 1.0;
        const gr = g.createRadialGradient(lx, ly, 0, lx, ly, unit * (lit ? 0.75 : 0.18)); gr.addColorStop(0, `rgba(${c},1)`); gr.addColorStop(0.3, `rgba(${c},${lit ? 0.7 : 0.3})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(lx - unit * 0.8, ly - unit * 0.8, unit * 1.6, unit * 1.6);
        g.fillStyle = lit ? '#ffffff' : `rgb(${c})`; g.fillRect(lx - unit * 0.07, ly - unit * 0.04, unit * 0.14, unit * 0.08); }
      g.restore(); }
    // nitro flames out of the exhaust: drawn over the bike, right in each silencer mouth either side of the back wheel, blasting back at the camera
    if (r.boostT > 0) { g.save(); g.globalCompositeOperation = 'lighter'; g.translate(sx, sy + shakeY - lift); g.rotate(rot); for (const ex of [-1, 1]) {
      const fl = unit * (0.17 + Math.random() * 0.08);
      g.save(); g.translate(ex * unit * 0.325 * kx / k, -unit * 0.62 * ky / k); g.rotate(-ex * 0.55);
      for (let q = 0; q < 3; q++) { g.fillStyle = ['rgba(255,80,20,0.7)', 'rgba(255,170,40,0.8)', 'rgba(255,250,210,0.95)'][q]; const m = 1 - q * 0.3; g.beginPath(); g.ellipse(0, fl * 0.55 * m, unit * 0.065 * m, fl * m, 0, 0, 7); g.fill(); }
      g.restore();
    } g.restore(); }
    if ((r.tellT > 0 || (r.boss && this.lash && this.lash.t < 0.4)) && r.act === 'ride' && Math.floor(this.t * 14) % 2) { const fs = Math.max(14, Math.round(unit * 0.5)); g.font = `${fs}px "Press Start 2P", monospace`; g.textAlign = 'center'; g.lineWidth = Math.max(3, fs / 3); g.strokeStyle = '#1a0d2a'; g.strokeText('!', sx, sy - unit * (r.boss ? 2.2 : 1.85)); g.fillStyle = '#ff3a2a'; g.fillText('!', sx, sy - unit * (r.boss ? 2.2 : 1.85)); } // wind-up: he's about to swing
    if (r.boss && r.unit > 18) { g.font = '9px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#1a0d2a'; g.strokeText('VIPER', sx, sy - unit * 1.75); g.fillStyle = '#ff4a5a'; g.fillText('VIPER', sx, sy - unit * 1.75); }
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
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(16, VH - 66, 170, 52); text(String(mph), 120, VH - 26, 22, me.boostT > 0 ? '#ff9a3a' : '#ffe14a', 'right'); text('MPH', 170, VH - 26, 9, '#fff', 'right');
    // nitro gauge: each blast uses 30
    { const nx = 16, ny = VH - 88; g.fillStyle = '#1a0d2a'; g.fillRect(nx, ny, 170, 16); g.fillStyle = '#3a2a4a'; g.fillRect(nx + 3, ny + 3, 164, 10); g.fillStyle = me.boostT > 0 ? (Math.floor(this.t * 20) % 2 ? '#fff' : '#ff9a3a') : '#ff6a1a'; g.fillRect(nx + 3, ny + 3, 164 * me.nitro / 100, 10);
      g.fillStyle = '#1a0d2a'; for (const q of [0.3, 0.6, 0.9]) g.fillRect(nx + 3 + 164 * q, ny + 3, 2, 10); text('NITRO', nx + 4, ny - 4, 8, '#fff', 'left'); if (me.nitro >= 30 && me.boostT <= 0 && Math.floor(this.t * 3) % 2) text(touch.active ? 'DASH!' : 'DASH = NITRO', nx + 166, ny - 4, 7, '#ff9a3a', 'right'); }
    // mirror arrows: gang riders coming up from behind, on the side they'll arrive
    if (this.state === 'race') for (const o of this.riders) { if (o.kind !== 'rival' || o.out || o.act === 'crash' || o.z > me.z - SEG * 0.7 || o.z < me.z - SEG * 16) continue;
      const near = 1 - clamp((me.z - o.z) / (SEG * 16), 0, 1), ax = VW / 2 + clamp((o.x - me.x) * 380, -330, 330), ay = VH - 104, as = 9 + near * 9;
      g.save(); g.globalAlpha = 0.45 + 0.55 * near * (Math.floor(this.t * 6) % 2 ? 1 : 0.6); g.fillStyle = o.siren ? (Math.floor(this.t * 7) % 2 ? '#ff3a4a' : '#5a8aff') : o.name === 'SAINT' ? '#ff5ab0' : o.name === 'RUSTY' ? '#ff8a3a' : '#d8d8f0'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(ax, ay - as); g.lineTo(ax + as, ay + as * 0.6); g.lineTo(ax, ay + as * 0.1); g.lineTo(ax - as, ay + as * 0.6); g.closePath(); g.stroke(); g.fill(); g.restore(); }
    // the clock
    if (this.state === 'race' || this.state === 'done') { const tl = Math.ceil(this.timeLeft), low = tl <= 10 && this.state === 'race'; text('TIME', VW / 2, 22, 8, '#fff'); text(String(tl), VW / 2, 50, 24, low ? (Math.floor(this.t * 4) % 2 ? '#ff3a3a' : '#fff') : '#ffe14a'); }
    // the gang boss's health
    if (this.bossState === 'on' && this.boss) { const b = this.boss, bw = 300, bx0 = VW / 2 - bw / 2, by0 = 112; text('VIPER  ·  CHROME JACKALS', VW / 2, by0 - 6, 9, '#ff6a7a'); g.fillStyle = '#1a0d2a'; g.fillRect(bx0 - 3, by0 - 1, bw + 6, 14); g.fillStyle = '#5a1020'; g.fillRect(bx0, by0 + 2, bw, 8); g.fillStyle = '#ff3a4a'; g.fillRect(bx0, by0 + 2, bw * Math.max(0, b.hp) / b.maxHp, 8);
      const gap = Math.round((b.z - me.z) / SEG * 4); if (gap > 8 && b.act !== 'crash') text(`▲ ${gap}M AHEAD  ·  GAS TO CATCH HIM`, VW / 2, by0 + 30, 9, Math.floor(this.t * 3) % 2 ? '#ffe14a' : '#ff9ad0'); }
    g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(VW - 186, VH - 66, 170, 52); text(String(me.kos), VW - 100, VH - 26, 22, '#ffe14a'); text('FLOORED', VW - 150, VH - 46, 8, '#fff');
    // progress bar
    const fz = this.segs.findIndex((s) => s.finish) * SEG; const bx = VW / 2 - 220, by = VH - 34;
    g.fillStyle = '#1a0d2a'; g.fillRect(bx - 3, by - 3, 446, 12); g.fillStyle = '#4a3a6a'; g.fillRect(bx, by, 440, 6);
    for (const r of this.riders) { const p = clamp(r.z / fz, 0, 1); g.fillStyle = r.kind === 'hero' ? (r.atlas === 'bike_kat' ? '#ff3a4a' : '#9db64a') : '#d8d0e8'; g.fillRect(bx + p * 440 - 3, by - (r.kind === 'hero' ? 7 : 3), 6, r.kind === 'hero' ? 14 : 8); }
    text((RIDE_LEGS[this.leg] || RIDE_LEGS[1]).to, bx + 440, by - 8, 7, '#fff', 'right'); text(`${Math.max(0, (fz - me.z) / fz * 4.6).toFixed(1)} MI`, VW / 2, VH - 44, 9, '#fff');
    if (this.state === 'intro') { g.fillStyle = 'rgba(10,4,25,0.55)'; g.fillRect(0, VH / 2 - 70, VW, 110); text('THE RIDE', VW / 2, VH / 2 - 26, 30, '#ff7a20'); text((RIDE_LEGS[this.leg] || RIDE_LEGS[1]).title, VW / 2, VH / 2 + 14, 14, '#ffe14a'); }
    if (this.state === 'count') { text(String(Math.ceil(this.countT / TICK)), VW / 2, VH / 2, 48, '#ffe14a'); text(touch.active ? 'HIT GAS ON GO FOR A ROCKET START!' : 'PRESS GAS RIGHT ON GO FOR A ROCKET START!', VW / 2, VH / 2 + 44, 10, '#ff9ad0'); }
    if (this.bannerT > 0 && !(this.state === 'done' && this.resultT > this.dimAt)) text(this.banner, VW / 2, VH / 2 - 60, 26, '#ffe14a');
    if (this.state === 'race' && this.t - this.goAt < 14 && this.introT >= 0) { text(touch.active ? 'STICK STEER · GAS SPEED UP · BRAKE SLOW DOWN · HIT PUNCH · NITRO BOOST' : 'JUMP = GAS · SPECIAL = BRAKE · ATTACK = PUNCH (3RD HIT KICKS) · DASH = NITRO · TAUNT', VW / 2, 82, 9, '#e8e0ff'); text('PUNCH WHILE PUSHING INTO A RIVAL ALONGSIDE = GRAB', VW / 2, 96, 8, '#bfe8ff'); }
    if (this.state === 'done' && this.resultT > this.dimAt) {
      g.fillStyle = `rgba(10,4,25,${Math.min(0.8, this.resultT - this.dimAt)})`; g.fillRect(0, 0, VW, VH);
      text(this.timeUp ? 'TIME UP!' : 'RIDE COMPLETE', VW / 2, 140, 30, this.timeUp ? '#ff6a7a' : '#ffe14a');
      this.heroes.forEach((h, i) => text(`${h.name}  ${h.finished ? 'MADE IT' : 'STOPPED'}  ·  GANG RIDERS FLOORED ${h.kos}  ·  $${h.cash}`, VW / 2, 220 + i * 36, 12, i ? '#ff6a7a' : '#5ab4ff'));
      if (this.secrets) text('SECRET SHORTCUT FOUND!', VW / 2, 330, 12, '#9dff7a');
      text((RIDE_LEGS[this.leg] || RIDE_LEGS[1]).arrive, VW / 2, 380, 14, '#ff9ad0');
      if (this.resultT > this.dimAt + 3.5) text('PRESS ATTACK', VW / 2, 460, 12, Math.floor(this.t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
    }
    if (this.fade > 0) { g.fillStyle = `rgba(0,0,0,${this.fade})`; g.fillRect(0, 0, VW, VH); }
  }
}
