// Character data. Frame numbers refer to the cut sprite sheets (tools/cut.py order).

export interface Hit { w?: 'jab' | 'kick' | 'fin'; low?: boolean; f: number; dur: number; at: number; reach: number; dmg: number; kd?: boolean; push?: number; lift?: number }

export interface HeroDef {
  id: 'brick' | 'kat'; name: string; full: string; colour: string;
  speed: number; speedY: number; jumpV: number; jumpVX: number;
  fr: { idle: number; walk: number[]; jump: number; jumpAtk: number; grab: number; grabAtk: number; throw: number; hurt: number; down: number; special: number };
  combo: Hit[]; jumpAtk: Hit; grabAtk: Hit; throwDmg: number;
  special: { name: string; dmg: number; radius: number; cost: number; dur: number };
  canGrabBoss: boolean; height: number;
}

export const HEROES: Record<'brick' | 'kat', HeroDef> = {
  brick: {
    id: 'brick', name: 'BRICK', full: "Theo 'Brick' Bellamy", colour: '#9db64a',
    speed: 235, speedY: 145, jumpV: 620, jumpVX: 250,
    fr: { idle: 0, walk: [1, 2, 3, 4], jump: 8, jumpAtk: 9, grab: 10, grabAtk: 7, throw: 11, hurt: 12, down: 13, special: 14 },
    combo: [
      { w: 'jab', f: 5, dur: 0.22, at: 0.07, reach: 92, dmg: 6, push: 8 },
      { w: 'jab', f: 5, dur: 0.22, at: 0.07, reach: 92, dmg: 6, push: 8 },
      { w: 'kick', low: true, f: 6, dur: 0.28, at: 0.10, reach: 96, dmg: 7, push: 12 },
      { w: 'fin', f: 7, dur: 0.46, at: 0.14, reach: 104, dmg: 14, kd: true, push: 60, lift: 260 },
    ],
    jumpAtk: { f: 9, dur: 9, at: 0, reach: 110, dmg: 14, kd: true, push: 50, lift: 220 },
    grabAtk: { f: 7, dur: 0.28, at: 0.1, reach: 70, dmg: 7 },
    throwDmg: 22,
    special: { name: 'SPINNING LARIAT', dmg: 18, radius: 150, cost: 6, dur: 0.75 },
    canGrabBoss: true, height: 200,
  },
  kat: {
    id: 'kat', name: 'KAT', full: 'Kat Navarro', colour: '#e8343c',
    speed: 300, speedY: 175, jumpV: 700, jumpVX: 320,
    fr: { idle: 0, walk: [1, 2, 3, 4], jump: 8, jumpAtk: 9, grab: 10, grabAtk: 6, throw: 11, hurt: 12, down: 13, special: 14 },
    combo: [
      { w: 'jab', f: 5, dur: 0.18, at: 0.05, reach: 88, dmg: 4, push: 8 },
      { w: 'jab', f: 5, dur: 0.18, at: 0.05, reach: 88, dmg: 4, push: 8 },
      { w: 'kick', low: true, f: 6, dur: 0.24, at: 0.08, reach: 118, dmg: 6, push: 12 },
      { w: 'fin', f: 7, dur: 0.40, at: 0.12, reach: 128, dmg: 12, kd: true, push: 70, lift: 300 },
    ],
    jumpAtk: { f: 9, dur: 9, at: 0, reach: 130, dmg: 12, kd: true, push: 60, lift: 240 },
    grabAtk: { f: 6, dur: 0.22, at: 0.08, reach: 70, dmg: 5 },
    throwDmg: 17,
    special: { name: 'WHIRLWIND KICK', dmg: 15, radius: 150, cost: 6, dur: 0.7 },
    canGrabBoss: false, height: 192,
  },
};

export interface EnemyAttack { kind: 'melee' | 'lunge' | 'dash' | 'smash' | 'toss' | 'quake' | 'spin' | 'grab' | 'super'; low?: boolean; wind: number; strike: number; recover: number; reach: number; dmg: number; kd?: boolean; frWind: number; frStrike: number; dashSpeed?: number; weight: number; chain?: 'hook' | 'chain'; pull?: boolean; proj?: 'wheel' | 'wave' | 'spark' }
export interface EnemyDef {
  id: string; name: string; gang: string; hp: number; speed: number; speedY: number; score: number; height: number;
  fr: { idle: number; walk: number[]; hurt: number; down: number };
  attacks: EnemyAttack[]; boss?: boolean; armour?: number; skates?: boolean; aggression: number;
  block?: number; drops?: string; voice?: string; spin?: boolean;
  fall?: number[]; // bosses: falling over backwards (stagger, tip, airborne, slam, flat) when the frames are loaded
  rage?: EnemyAttack[]; title?: string; // phase-2 moves once a boss drops under half health; VS card subtitle
}

export const ENEMIES: Record<string, EnemyDef> = {
  rivet: {
    id: 'rivet', name: 'RIVET', gang: 'RUST DOGS', hp: 30, speed: 150, speedY: 95, score: 300, height: 180, aggression: 0.8, block: 0.2, drops: 'knife',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'melee', wind: 0.38, strike: 0.22, recover: 0.45, reach: 100, dmg: 8, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'lunge', wind: 0.45, strike: 0.32, recover: 0.6, reach: 190, dmg: 10, kd: true, frWind: 3, frStrike: 5, dashSpeed: 520, weight: 1 },
    ],
  },
  strobe: {
    id: 'strobe', name: 'STROBE', gang: 'NEON SAINTS', hp: 34, speed: 240, speedY: 120, score: 400, height: 185, aggression: 0.7, skates: true, block: 0.15,
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'melee', wind: 0.45, strike: 0.25, recover: 0.5, reach: 150, dmg: 9, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'dash', wind: 0.4, strike: 0.6, recover: 0.5, reach: 420, dmg: 9, kd: true, frWind: 0, frStrike: 5, dashSpeed: 640, weight: 2 },
    ],
  },
  spoke: {
    id: 'spoke', name: 'SPOKE', gang: 'CHROME JACKALS', hp: 48, speed: 120, speedY: 80, score: 500, height: 190, aggression: 0.6, block: 0.3, drops: 'bat',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'melee', wind: 0.55, strike: 0.25, recover: 0.6, reach: 125, dmg: 13, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'melee', wind: 0.3, strike: 0.22, recover: 0.4, reach: 100, dmg: 7, frWind: 0, frStrike: 5, weight: 2 },
    ],
  },
  vixie: {
    id: 'vixie', name: 'VIXIE', gang: 'NEON SAINTS', hp: 36, speed: 175, speedY: 105, score: 450, height: 186, aggression: 0.75, block: 0.35, voice: 'v',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'melee', wind: 0.4, strike: 0.24, recover: 0.45, reach: 165, dmg: 9, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'melee', low: true, wind: 0.5, strike: 0.26, recover: 0.55, reach: 150, dmg: 8, kd: true, frWind: 3, frStrike: 5, weight: 2 },
    ],
  },
  static: {
    id: 'static', name: 'STATIC', gang: 'NEON SAINTS', hp: 32, speed: 205, speedY: 120, score: 450, height: 180, aggression: 0.85, block: 0.1, voice: 's', spin: true,
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'dash', wind: 0.45, strike: 0.55, recover: 0.55, reach: 320, dmg: 9, kd: true, frWind: 3, frStrike: 5, dashSpeed: 430, weight: 2 },
      { kind: 'melee', wind: 0.35, strike: 0.24, recover: 0.45, reach: 120, dmg: 10, frWind: 3, frStrike: 4, weight: 3 },
    ],
  },
  grease: {
    id: 'grease', name: 'GREASE', gang: 'CHROME JACKALS', hp: 70, speed: 100, speedY: 70, score: 700, height: 200, aggression: 0.6, armour: 14, voice: 'g',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 },
    attacks: [
      { kind: 'toss', wind: 0.6, strike: 0.3, recover: 0.7, reach: 520, dmg: 10, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'melee', wind: 0.5, strike: 0.26, recover: 0.6, reach: 112, dmg: 12, kd: true, frWind: 3, frStrike: 4, weight: 3 },
    ],
  },
  mama: {
    id: 'mama', name: 'MAMA RUST', gang: 'RUST DOGS', hp: 170, speed: 112, speedY: 74, score: 3000, height: 228, aggression: 0.75, boss: true, armour: 22, block: 0.2, voice: 'v',
    title: 'LEADER OF THE RUST DOGS',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.55, strike: 0.26, recover: 0.6, reach: 240, dmg: 13, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 170, dmg: 15, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'spin', wind: 0.45, strike: 1.2, recover: 0.8, reach: 170, dmg: 10, kd: true, frWind: 17, frStrike: 18, weight: 1 },
      { kind: 'grab', wind: 0.32, strike: 0.25, recover: 0.6, reach: 125, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'melee', wind: 0.4, strike: 0.26, recover: 0.45, reach: 250, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'spin', wind: 0.35, strike: 1.8, recover: 0.6, reach: 180, dmg: 11, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'quake', wind: 0.6, strike: 0.3, recover: 0.8, reach: 280, dmg: 12, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'grab', wind: 0.26, strike: 0.25, recover: 0.5, reach: 130, dmg: 20, kd: true, frWind: 3, frStrike: 4, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.1, reach: 330, dmg: 22, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  bulkhead: {
    id: 'bulkhead', name: 'BULKHEAD', gang: 'RUST DOGS', hp: 220, speed: 105, speedY: 70, score: 5000, height: 245, aggression: 0.8, boss: true, armour: 28,
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [16, 17, 18, 19, 20],
    attacks: [
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 150, dmg: 16, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'dash', wind: 0.7, strike: 0.9, recover: 1.1, reach: 600, dmg: 14, kd: true, frWind: 0, frStrike: 5, dashSpeed: 560, weight: 1 },
      { kind: 'grab', wind: 0.36, strike: 0.25, recover: 0.7, reach: 120, dmg: 20, kd: true, frWind: 3, frStrike: 4, weight: 1 },
      { kind: 'quake', wind: 0.7, strike: 0.35, recover: 0.9, reach: 300, dmg: 12, kd: true, frWind: 3, frStrike: 4, weight: 2 },
    ],
    title: 'THE ROXY BOUNCER',
    rage: [
      { kind: 'smash', wind: 0.42, strike: 0.3, recover: 0.5, reach: 160, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'dash', wind: 0.5, strike: 0.9, recover: 0.8, reach: 700, dmg: 16, kd: true, frWind: 0, frStrike: 5, dashSpeed: 740, weight: 2 },
      { kind: 'quake', wind: 0.75, strike: 0.35, recover: 0.9, reach: 320, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'grab', wind: 0.3, strike: 0.25, recover: 0.6, reach: 125, dmg: 22, kd: true, frWind: 3, frStrike: 4, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 24, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
  },
  // ---- Stage 2 ----
  // HOOK: the Rust Dogs' crane driver. Throws his cargo hook on a chain and reels you in; swings it overhead.
  hook: {
    id: 'hook', name: 'HOOK', gang: 'RUST DOGS', hp: 190, speed: 108, speedY: 72, score: 4000, height: 236, aggression: 0.75, boss: true, armour: 22, block: 0.25,
    title: 'THE CRANE DRIVER',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.5, strike: 0.26, recover: 0.55, reach: 175, dmg: 12, kd: true, frWind: 3, frStrike: 5, weight: 3 },
      { kind: 'melee', chain: 'hook', pull: true, wind: 0.55, strike: 0.7, recover: 0.5, reach: 430, dmg: 8, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 170, dmg: 15, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'grab', wind: 0.32, strike: 0.25, recover: 0.6, reach: 125, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'melee', chain: 'hook', pull: true, wind: 0.42, strike: 0.62, recover: 0.4, reach: 470, dmg: 9, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'spin', wind: 0.4, strike: 1.5, recover: 0.7, reach: 185, dmg: 11, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'smash', wind: 0.45, strike: 0.3, recover: 0.55, reach: 180, dmg: 16, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.1, reach: 330, dmg: 22, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // ---- Stage 3 ----
  // DJ HALO: leader of the Neon Saints, on roller skates. Swings and smashes his boombox, blasts a wall of sound along
  // the floor (jump it), skates straight through you and spins with the boombox held out.
  halo: {
    id: 'halo', name: 'DJ HALO', gang: 'NEON SAINTS', hp: 240, speed: 135, speedY: 82, score: 7000, height: 240, aggression: 0.8, boss: true, armour: 24, block: 0.3, voice: 's',
    title: 'LEADER OF THE NEON SAINTS',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.5, strike: 0.26, recover: 0.55, reach: 190, dmg: 13, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'toss', proj: 'wave', wind: 0.6, strike: 0.3, recover: 0.7, reach: 760, dmg: 12, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'dash', wind: 0.55, strike: 0.9, recover: 0.9, reach: 640, dmg: 13, kd: true, frWind: 0, frStrike: 4, dashSpeed: 640, weight: 2 },
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 175, dmg: 15, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'grab', wind: 0.32, strike: 0.25, recover: 0.6, reach: 125, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'spin', wind: 0.4, strike: 1.6, recover: 0.7, reach: 200, dmg: 12, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'toss', proj: 'wave', wind: 0.45, strike: 0.3, recover: 0.55, reach: 760, dmg: 13, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'dash', wind: 0.42, strike: 0.9, recover: 0.7, reach: 700, dmg: 14, kd: true, frWind: 0, frStrike: 4, dashSpeed: 760, weight: 2 },
      { kind: 'melee', wind: 0.4, strike: 0.26, recover: 0.4, reach: 200, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 24, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // KNUCKLES KANE: leader of the Chrome Jackals. A motorbike wheel on a chain: smashes, whips, rolls it at you, whirls it round.
  kane: {
    id: 'kane', name: 'KNUCKLES KANE', gang: 'CHROME JACKALS', hp: 250, speed: 112, speedY: 74, score: 6000, height: 250, aggression: 0.8, boss: true, armour: 28, block: 0.3, voice: 'g',
    title: 'LEADER OF THE CHROME JACKALS',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 175, dmg: 16, kd: true, frWind: 3, frStrike: 5, weight: 3 },
      { kind: 'melee', chain: 'chain', wind: 0.45, strike: 0.42, recover: 0.5, reach: 320, dmg: 11, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'toss', proj: 'wheel', wind: 0.6, strike: 0.3, recover: 0.8, reach: 700, dmg: 13, kd: true, frWind: 3, frStrike: 4, weight: 1 },
      { kind: 'dash', wind: 0.7, strike: 0.9, recover: 1.0, reach: 600, dmg: 14, kd: true, frWind: 0, frStrike: 5, dashSpeed: 600, weight: 1 },
      { kind: 'grab', wind: 0.34, strike: 0.25, recover: 0.7, reach: 125, dmg: 20, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'spin', wind: 0.4, strike: 1.6, recover: 0.7, reach: 200, dmg: 12, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'toss', proj: 'wheel', wind: 0.45, strike: 0.3, recover: 0.6, reach: 700, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'melee', chain: 'chain', wind: 0.36, strike: 0.4, recover: 0.4, reach: 340, dmg: 12, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'quake', wind: 0.7, strike: 0.35, recover: 0.9, reach: 320, dmg: 14, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 24, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // TORQUE: road captain of the Chrome Jackals (stage 4). A giant tyre iron; rolls tyres at you, ploughs in shoulder-first.
  torque: {
    id: 'torque', name: 'TORQUE', gang: 'CHROME JACKALS', hp: 260, speed: 118, speedY: 76, score: 8000, height: 250, aggression: 0.82, boss: true, armour: 30, block: 0.32, voice: 'g',
    title: 'ROAD CAPTAIN OF THE CHROME JACKALS',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.5, strike: 0.28, recover: 0.6, reach: 200, dmg: 15, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'smash', wind: 0.65, strike: 0.3, recover: 0.75, reach: 180, dmg: 17, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'toss', proj: 'wheel', wind: 0.6, strike: 0.3, recover: 0.8, reach: 720, dmg: 13, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'dash', wind: 0.6, strike: 0.9, recover: 0.9, reach: 620, dmg: 15, kd: true, frWind: 0, frStrike: 4, dashSpeed: 640, weight: 2 },
      { kind: 'grab', wind: 0.34, strike: 0.25, recover: 0.7, reach: 125, dmg: 20, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'spin', wind: 0.4, strike: 1.6, recover: 0.7, reach: 210, dmg: 13, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'toss', proj: 'wheel', wind: 0.45, strike: 0.3, recover: 0.6, reach: 720, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'dash', wind: 0.45, strike: 0.9, recover: 0.7, reach: 680, dmg: 15, kd: true, frWind: 0, frStrike: 4, dashSpeed: 780, weight: 2 },
      { kind: 'quake', wind: 0.7, strike: 0.35, recover: 0.9, reach: 320, dmg: 15, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 25, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // SWITCH: Crane's tunnel enforcer on the Grey Line (stage 5). A live rail spike: sparks along the floor, quick lunges.
  switch: {
    id: 'switch', name: 'SWITCH', gang: 'CRANE HOLDINGS', hp: 250, speed: 150, speedY: 90, score: 9000, height: 240, aggression: 0.86, boss: true, armour: 26, block: 0.36, voice: 's',
    title: "CRANE'S TUNNEL ENFORCER",
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.42, strike: 0.24, recover: 0.5, reach: 210, dmg: 14, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'toss', proj: 'spark', wind: 0.55, strike: 0.3, recover: 0.65, reach: 760, dmg: 13, kd: true, frWind: 3, frStrike: 5, weight: 3 },
      { kind: 'dash', wind: 0.5, strike: 0.8, recover: 0.8, reach: 640, dmg: 14, kd: true, frWind: 0, frStrike: 4, dashSpeed: 720, weight: 2 },
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 180, dmg: 16, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'grab', wind: 0.3, strike: 0.25, recover: 0.6, reach: 125, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'toss', proj: 'spark', wind: 0.4, strike: 0.3, recover: 0.5, reach: 760, dmg: 14, kd: true, frWind: 3, frStrike: 5, weight: 3 },
      { kind: 'spin', wind: 0.4, strike: 1.5, recover: 0.7, reach: 210, dmg: 13, kd: true, frWind: 17, frStrike: 18, weight: 2 },
      { kind: 'dash', wind: 0.4, strike: 0.8, recover: 0.6, reach: 700, dmg: 15, kd: true, frWind: 0, frStrike: 4, dashSpeed: 840, weight: 2 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 25, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // IRONSIDE: Victor Crane's bodyguard at Crane Tower (stage 6). Huge and slow; bear hugs, stomps, a charge that flattens you.
  ironside: {
    id: 'ironside', name: 'IRONSIDE', gang: 'CRANE HOLDINGS', hp: 300, speed: 100, speedY: 66, score: 10000, height: 265, aggression: 0.78, boss: true, armour: 36, block: 0.34, voice: 'g',
    title: "VICTOR CRANE'S BODYGUARD",
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.55, strike: 0.3, recover: 0.6, reach: 200, dmg: 17, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'grab', wind: 0.36, strike: 0.25, recover: 0.7, reach: 135, dmg: 22, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'smash', wind: 0.7, strike: 0.3, recover: 0.8, reach: 190, dmg: 19, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'dash', wind: 0.7, strike: 1.0, recover: 1.0, reach: 640, dmg: 17, kd: true, frWind: 0, frStrike: 4, dashSpeed: 620, weight: 2 },
    ],
    rage: [
      { kind: 'quake', wind: 0.6, strike: 0.35, recover: 0.8, reach: 340, dmg: 16, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'dash', wind: 0.5, strike: 1.0, recover: 0.8, reach: 700, dmg: 18, kd: true, frWind: 0, frStrike: 4, dashSpeed: 760, weight: 2 },
      { kind: 'grab', wind: 0.3, strike: 0.25, recover: 0.6, reach: 140, dmg: 24, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'spin', wind: 0.45, strike: 1.4, recover: 0.8, reach: 210, dmg: 14, kd: true, frWind: 17, frStrike: 18, weight: 1 },
      { kind: 'super', wind: 1.0, strike: 0.3, recover: 1.2, reach: 340, dmg: 27, kd: true, frWind: 3, frStrike: 5, weight: 1 },
    ],
  },
  // VICTOR CRANE, THE LANDLORD (stage 7, final boss). Steel piston arm: long piston punches, ground pounds, charges.
  victor: {
    id: 'victor', name: 'VICTOR CRANE', gang: 'CRANE HOLDINGS', hp: 360, speed: 125, speedY: 80, score: 30000, height: 255, aggression: 0.88, boss: true, armour: 34, block: 0.4, voice: 'g',
    title: 'THE LANDLORD',
    fr: { idle: 0, walk: [1, 2], hurt: 6, down: 7 }, fall: [19, 20, 21, 22, 23],
    attacks: [
      { kind: 'melee', wind: 0.5, strike: 0.3, recover: 0.55, reach: 260, dmg: 17, kd: true, frWind: 3, frStrike: 4, weight: 3 },
      { kind: 'smash', wind: 0.6, strike: 0.3, recover: 0.7, reach: 190, dmg: 19, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'dash', wind: 0.55, strike: 0.9, recover: 0.8, reach: 660, dmg: 17, kd: true, frWind: 0, frStrike: 4, dashSpeed: 720, weight: 2 },
      { kind: 'toss', proj: 'spark', wind: 0.6, strike: 0.3, recover: 0.7, reach: 760, dmg: 14, kd: true, frWind: 3, frStrike: 5, weight: 1 },
      { kind: 'grab', wind: 0.32, strike: 0.25, recover: 0.6, reach: 130, dmg: 22, kd: true, frWind: 3, frStrike: 4, weight: 1 },
    ],
    rage: [
      { kind: 'quake', wind: 0.55, strike: 0.35, recover: 0.7, reach: 360, dmg: 17, kd: true, frWind: 3, frStrike: 5, weight: 2 },
      { kind: 'melee', wind: 0.38, strike: 0.28, recover: 0.4, reach: 280, dmg: 18, kd: true, frWind: 3, frStrike: 4, weight: 2 },
      { kind: 'dash', wind: 0.42, strike: 0.9, recover: 0.6, reach: 720, dmg: 18, kd: true, frWind: 0, frStrike: 4, dashSpeed: 860, weight: 2 },
      { kind: 'spin', wind: 0.4, strike: 1.5, recover: 0.7, reach: 220, dmg: 15, kd: true, frWind: 17, frStrike: 18, weight: 1 },
      { kind: 'super', wind: 0.9, strike: 0.3, recover: 1.1, reach: 360, dmg: 28, kd: true, frWind: 3, frStrike: 5, weight: 2 },
    ],
  },
};

// Extra animation frames, appended after each sheet's original frames when the new sheets are loaded.
// Heroes: 8-frame walk sheet (15-22) then the 5x3 action sheet (23-37).
export const HX = {
  walk: [15, 16, 17, 18, 19, 20, 21, 22],
  wind: { jab: 23, kick: 25, fin: 27 } as Record<string, number>, rec: { jab: 24, kick: 26, fin: 26 } as Record<string, number>,
  tumble: 28, bounce: 29, knee: 30, rise: 31, crouch: 32, hold: 33, lift: 34, release: 35, hurtLow: 36, hurtHigh: 37, count: 38,
};
// Thugs: one 4x2 sheet (8-15): 4 walk frames, tumble, bounce, get-up, low hurt.
export const EX = { walk: [8, 9, 10, 11], tumble: 12, bounce: 13, knee: 14, hurtLow: 15, count: 16 };
// Second hero extras sheet (38-45): victory, dash, dash attack, back attack, wall kick / armour, air dash / heave, super charge, boost / splash.
export const HX2 = { victory: 38, dash: 39, dashAtk: 40, back: 41, wall: 42, armour: 42, air: 43, heave: 43, superc: 44, boost: 45, splash: 45, count: 46 };
// Third hero extras sheet (46-53): walking away from the camera, climbing seen from behind, dropping in feet first, a three-point landing.
export const HX3 = { back: [46, 47, 48, 49], climb: [50, 51], drop: 52, landing: 53, count: 54 };
// Fourth hero sheet (54-65): a side-on 8-frame walk, then a ladder climb from behind (reach up with one hand and the
// opposite knee, pulled up with hands together; the reach is mirrored for the other side), then an 8-frame sprint (66-73).
// Kat's v66 walk: six frames, the near leg then the far leg each take a full step (54..61 hold the sheet in drawn order)
export const KAT_WALK = [57, 59, 60, 58, 55, 56];
// Brick's v67 walk: six of the eight drawn frames (3 and 7 repeat 4 and 0)
export const BRICK_WALK = [54, 55, 56, 57, 59, 60];
export const HX4 = { walk: [54, 55, 56, 57, 58, 59, 60, 61], reach: 62, pulled: 63, run: [66, 67, 68, 69, 70, 71, 72, 73], count: 74 };
// Second thug extras sheet (16-18): block, taunt, hold a hero from behind.
export const TX = { block: 16, taunt: 17, hold: 18, count: 19 };
// Weapons a hero can pick up. uses = hits before it breaks (knife = one throw).
export const WEAPONS: Record<string, { dmg: number; reach: number; uses: number; dur: number; at: number; label: string; frame: number; len: number }> = {
  pipe: { dmg: 12, reach: 128, uses: 10, dur: 0.34, at: 0.12, label: 'LEAD PIPE', frame: 0, len: 96 },
  bat: { dmg: 15, reach: 138, uses: 3, dur: 0.4, at: 0.15, label: 'SPIKED BAT', frame: 1, len: 104 },
  knife: { dmg: 18, reach: 0, uses: 1, dur: 0.3, at: 0.1, label: 'KNIFE', frame: 2, len: 50 },
};
// Hero colour schemes picked on the select screen (hue shift, saturation, brightness). 0 = the original look.
export const OUTFITS: { name: string; v: number[] }[] = [
  { name: 'CLASSIC', v: [0, 1, 1] }, { name: 'MIDNIGHT', v: [215, 0.9, 0.85] }, { name: 'TOXIC', v: [95, 1.1, 1] }, { name: 'ROYAL', v: [270, 1, 0.95] },
];
// Where the front hand is on each hero frame, measured from the feet anchor in sprite pixels (facing right).
// Weapons are drawn with their grip on this point, behind the sprite, so the fist closes over the handle.
export const HAND: Record<string, Record<number, [number, number]>> = {
  kat: {
    0: [52, -135], 1: [30, -90], 2: [50, -105], 3: [42, -97], 4: [30, -85], 8: [47, -102], 9: [80, -80], 10: [67, -130],
    15: [51, -115], 16: [42, -92], 17: [42, -115], 18: [45, -112], 19: [54, -110], 20: [38, -100], 21: [44, -105], 22: [43, -112],
    30: [65, -8], 31: [55, -22], 32: [30, -12], 33: [60, -132], 34: [38, -190], 35: [75, -135], 36: [8, -90], 37: [55, -115],
    38: [27, -187], 39: [130, -92], 40: [50, -127], 5: [80, -139], 25: [30, -145],
  },
  brick: {
    0: [50, -155], 1: [47, -110], 2: [50, -120], 3: [47, -112], 4: [45, -105], 8: [50, -125], 9: [85, -77], 10: [82, -150],
    15: [57, -155], 16: [57, -110], 17: [57, -125], 18: [53, -117], 19: [55, -155], 20: [57, -122], 21: [51, -117], 22: [54, -117],
    30: [80, -10], 31: [52, -57], 32: [100, -82], 33: [80, -152], 34: [55, -202], 35: [97, -145], 36: [30, -110], 37: [52, -140],
    38: [45, -195], 39: [47, -120], 40: [110, -97], 5: [95, -165], 25: [75, -107],
  },
};

// Fifth hero sheet (74-76): standing facing the camera, a salute, a salute with a grin.
export const HX5 = { front: 74, salute: 75, salute2: 76, count: 77 };
// Sixth hero sheet (Kat only, 77-81): the slide kick: drop, slide start, full slide, slowing, back up
export const HX6 = { slide: [77, 78, 79, 80, 81], count: 82 };
