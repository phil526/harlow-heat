import { S, diffK } from './settings';
import { HEROES, ENEMIES, HeroDef, EnemyDef, Hit, EnemyAttack, HX, EX, HX2, HX3, HX4, HX6, TX, WEAPONS, HAND, KAT_WALK, BRICK_WALK } from './defs';
// side-on walk frame for a walk counter k measured in eighths of a stride (both heroes' cycles are six frames)
// stage 3+ bosses: who runs in beside them, what they shout for backup, and their arena hazard
const BOSS_CREW: Record<string, { flank: string[]; call: string; backup: string[]; haz: 'drum' | 'chand'; hazText: string }> = {
  halo: { flank: ['strobe', 'vixie'], call: 'SAINTS! HIT THE FLOOR!', backup: ['strobe', 'static'], haz: 'chand', hazText: 'DROP THE LIGHTS!' },
  torque: { flank: ['spoke', 'grease'], call: 'JACKALS! RIDE OUT!', backup: ['spoke', 'grease'], haz: 'drum', hazText: 'ROLL EM OUT!' },
  switch: { flank: ['rivet', 'static'], call: 'NEXT TRAIN, BOYS!', backup: ['rivet', 'spoke'], haz: 'chand', hazText: 'DROP THE LAMPS!' },
  ironside: { flank: ['rivet', 'grease'], call: 'SECURITY! FLOOR 40!', backup: ['grease', 'rivet'], haz: 'chand', hazText: 'CUT THE CABLES!' },
  victor: { flank: ['grease', 'strobe'], call: 'GET ME THEIR HEADS!', backup: ['spoke', 'vixie'], haz: 'chand', hazText: 'BRING IT DOWN!' },
};
function walk4(h: { def: { id: string } }, k: number) { const a = h.def.id === 'kat' ? KAT_WALK : h.def.id === 'brick' ? BRICK_WALK : HX4.walk, n = a.length; return a[((Math.floor(k * n / 8) % n) + n) % n]; }
import { Atlas, drawFrame, drawFrameX, silhouette, tinted, battered } from './sprites';
import { Ambient } from './ambient';
import { Foreground } from './foreground';
import { Pad, blankPad, rumble } from './input';
import { STAGE, Room, Rect, Wave, Exit, Spawn } from './stage';
import { ART } from './assets';
import * as sfx from './audio';
import './pfx.js';
declare const PFX: { add(id: string, x: number, y: number, o?: any): any; step(dt: number): void; drawCtx(g: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, s: number): void; clear(): void };
// pixelfx (patch-gg/pixelfx, MIT) effects are pixel-sized for small sprites, so they play at half scale and draw 2x
const pfx = (id: string, x: number, y: number, o?: any) => PFX.add(id, x / 2, y / 2, o);

export const VW = 960, VH = 540;
const GRAV = 2000;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// stairs: a ladder rect with sx = [x at bottom (y1), x at top (y0)]; you stand within 26px of that diagonal line
const cyOf = (r: Rect) => (r.y0 + r.y1) / 2;
const stairX = (r: Rect, y: number) => r.sx![0] + (r.sx![1] - r.sx![0]) * (r.y1 - y) / (r.y1 - r.y0);
// a sloping floor (sk) shifts its y band by sk per pixel left of its right edge
const skOff = (r: Rect, x: number) => r.sk ? r.sk * (Math.min(r.x1, Math.max(r.x0, x)) - r.x1) : 0;
const skTop = (r: Rect) => r.y0 + Math.min(0, skOff(r, r.x0));
const inR = (r: Rect, x: number, y: number) => r.sx ? y >= r.y0 && y <= r.y1 && Math.abs(x - stairX(r, y)) <= 26 : x >= r.x0 && x <= r.x1 && y >= r.y0 + skOff(r, x) && y <= r.y1 + skOff(r, x);

// a thug's front hand on a frame, found from the sprite itself: the furthest-forward solid pixel in the arm band
const handCache = new Map<Atlas, Map<number, [number, number]>>();
function enemyHand(at: Atlas, frame: number, height: number): [number, number] {
  let m = handCache.get(at); if (!m) { m = new Map(); handCache.set(at, m); }
  const hit = m.get(frame); if (hit) return hit;
  let res: [number, number] = [26, -height * 0.55];
  try {
    const f = at.frames[frame] || at.frames[0]; const [fx, fy, w, h, ax, ay] = f;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
    g.drawImage(at.img, fx, fy, w, h, 0, 0, w, h); const px = g.getImageData(0, 0, w, h).data;
    let best = -1, by = 0;
    for (let y = Math.max(0, Math.round(ay - height * 0.8)); y < Math.min(h, Math.round(ay - height * 0.42)); y++) {
      for (let x = w - 1; x > best; x--) if (px[(y * w + x) * 4 + 3] > 128) { best = x; by = y; break; }
    }
    if (best >= 0) res = [best - ax - 7, by - ay + 2];
  } catch { /* keep the estimate */ }
  m.set(frame, res); return res;
}

type Kind = 'hero' | 'enemy' | 'prop' | 'item';
let NEXT_ID = 1;

export class Actor {
  id = NEXT_ID++; kind: Kind = 'prop';
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0; face = 1;
  t = 0; state = 'idle'; hp = 1; maxHp = 1; invuln = 0; shake = 0; gone = false;
  frame = 0; atlas!: Atlas; height = 180; mirror = false;
  // animation polish: hit flash, squash, run lean, knockdown bounce, high/low hurt, special afterimages
  flash = 0; flashN = -1; fadeOut = 0; squash = 0; lean = 0; px = 0; py = 0; walkD = 0; bounced = false; hitLow = false; seedA = Math.random(); trail: number[][] = []; trailT = 0; dustT = 0;
  // turn pinch, head snap, finisher spin, footstep counter, idle time
  turnT = 0; snap = 0; spinFall = 0; stepN = 0; idleT = 0;
  set(s: string) { this.state = s; this.t = 0; this.mirror = false; }
  get hx() { return this.atlas.frames.length >= HX.count; }
  get hw() { return this.atlas.frames.length >= 23; }
  get ex() { return this.atlas.frames.length >= EX.count; }
  get h2() { return this.atlas.frames.length >= HX2.count; }
  get h3() { return this.atlas.frames.length >= HX3.count; }
  get h4() { return this.atlas.frames.length >= HX4.count; }
  get tx() { return this.atlas.frames.length >= TX.count; }
}

export class Hero extends Actor {
  kind: Kind = 'hero'; def: HeroDef; slot: number; device: string; pad: Pad = blankPad();
  cheerT = 0;   // Brick's mid-fight brags
  lives = 3; score = 0; step = 0; chainT = 0; landed = false; buffered = false; hitIds = new Set<number>();
  held: Enemy | null = null; grabHits = 0; contactT = 0; contactWith = 0;
  foe: Enemy | null = null; foeT = 0; out = false; continueT = 0; respawnT = 0; downT = 0;
  hurtCount = 0; hurtWindow = 0; cpu = false; cpuThink = 0; cpuGoal = { x: 0, y: 0 };
  // the CPU partner's own plan: scout, size a thug up, go in, back off
  cpuMode = 'scout'; cpuT = 0; cpuFoe: Enemy | null = null; cpuSide = 1; cpuSpot = { x: 0, y: 0 }; cpuOpen = '';
  // heat meter, weapons, running, Kat's air moves, being held from behind, team-ups
  heat = 0; weapon: string | null = null; wuses = 0; outfit = 0; tapDir = 0; tapT = -9; airDashed = false; walls = 0; superX = 0;
  combo = 0; comboT = 0; comboBest = 0; comboPop = 0; comboMsg = ''; comboMsgT = 0;
  // leaving and entering rooms: how they arrive, and where the skylight is
  arrive = ''; exitX = 0;
  dashCool = 0; dashCharges = 2; dashRe = 0; gbT = 0; spBuf = 0; dvx = 0; dvy = 0; grabbedBy: Enemy | null = null; escape = 0; team: { mate: Hero; kind: 'launch' | 'drop' } | null = null;
  // combat extras: weapon swing pattern, held-attack charge, taunt cooldown, giant swing angle, stomp target
  wstep = 0; chargeT = 0; charged = false; noCharge = false; chargeFull = false; tauntCool = 0; spinA = 0; spinSnd = 0; stompOn: Enemy | null = null;
  constructor(def: HeroDef, slot: number, device: string, outfit = 0) {
    super(); this.def = def; this.slot = slot; this.device = device; this.cpu = device === 'cpu'; this.outfit = outfit;
    this.hp = this.maxHp = 100; this.atlas = ART.heroAtlas(def.id, outfit); this.height = def.height;
  }
}

export class Enemy extends Actor {
  // the block/taunt/hold sheet, counted without the v58 taunt-loop sheet that may follow it
  get tx() { const k = this.def.id, tb = ART.at[k]?.[k + '_tt']; return (tb ?? this.atlas.frames.length) >= TX.count; }
  kind: Kind = 'enemy'; def: EnemyDef; atk: EnemyAttack | null = null; cool = rnd(0.6, 1.6); token: Hero | null = null;
  hitIds = new Set<number>(); hurtCount = 0; hurtWindow = 0; armourDmg = 0; holder: Hero | null = null; heldT = 0; dropped = false;
  hover = rnd(-1, 1); entering = false; moto: { tx: number; ph: number; t: number; v: number } | null = null; wave = -1; thrownBy: Hero | null = null; lastHitBy: Hero | null = null; variant = 0; seed = Math.random();
  flank = 0; holdHero: Hero | null = null; taunt = false; rage = false; hatGone = false;
  // elites (Stage 2 on): a bit bigger, a darker outfit, a gold health bar, tougher, and they guard almost everything until a guard break
  elite = false; guardOff = 0; guardN = 0;
  // head snaps alternate on each blow; the health bar's red chunk drains a moment after the hit
  hurtAlt = false; hpTrail = -1; trailWait = 0;
  // v66 throws: tilt while being hauled about (held), and the tilt carried into the flight (thrown)
  hRot = 0; rot0 = 0;
  // juggles, wall bounce, dizzy meter, stomps taken, a weapon picked up off the floor, extra slam damage from a hero's throw
  juggle = 0; wallB = false; stun = 0; dizzyCool = 0; stomps = 0; weapon: string | null = null; wuses = 0; slam = 0;
  // bosses: backup called, last stand, next arena hazard, the moves they've seen you spam, battle damage shown
  // the test stage's training dummy: never attacks, never goes down for good
  dummy = false; kneeDone = false;
  backup = false; last = false; showF = -1; showT = rnd(3, 6); hazT = rnd(5, 7); reads: [string, number][] = []; scar = 0;
  constructor(def: EnemyDef, variant = 0) {
    super(); this.def = def; this.hp = this.maxHp = Math.round(def.hp * diffK().hp); this.variant = variant; this.height = def.height;
    this.atlas = ART.enemyAtlas(def.id, variant);
  }
}

export class Prop extends Actor {
  kind: Kind = 'prop'; type: string; drop: string | undefined;
  wreck = false; dropped = 0;
  /** half the prop's width: the big breakables (car, phone box) can be hit anywhere along their length */
  get half() { return this.type === 'car' ? 180 : this.type === 'phone' ? 40 : this.type === 'moto' ? 90 : 0; }
  get big() { return this.type === 'car' || this.type === 'phone'; }
  constructor(type: string, drop?: string) { super(); this.type = type; this.drop = drop; this.hp = this.maxHp = type === 'car' ? 16 : type === 'phone' ? 8 : type === 'wall' ? 4 : type === 'drum' ? 3 : type === 'moto' ? 3 : type === 'bin' ? 1 : 2; }
}
export class Item extends Actor {
  kind: Kind = 'item'; type: string; life = 14;
  constructor(type: string) { super(); this.type = type; }
}

interface Shot { kind: 'knife' | 'molotov' | 'wheel' | 'wave' | 'spark' | 'bike'; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; rot: number; by: Hero | Enemy; gone: boolean; rider?: string; hits?: Set<number> }
interface Fx { kind: 'streak' | 'wburst' | 'gem' | 'cash' | 'spark' | 'dust' | 'shard' | 'text' | 'ring' | 'whoosh' | 'flame' | 'burst' | 'lines' | 'glow' | 'smear' | 'drop' | 'hat' | 'crack' | 'glint'; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; s: number; c?: string; text?: string; rot?: number; f?: number; w?: string; h?: number; hx?: number; hy?: number }

export const ITEM_INFO: Record<string, { heal: number; score: number; label: string }> = {
  chicken: { heal: 70, score: 0, label: 'ROAST CHICKEN' }, burger: { heal: 35, score: 0, label: 'BURGER' }, soda: { heal: 15, score: 0, label: 'SODA' },
  cash: { heal: 0, score: 2000, label: '$2000' }, gold: { heal: 0, score: 5000, label: 'GOLD WATCH' }, '1up': { heal: 0, score: 1000, label: 'EXTRA LIFE!' },
};
// words shown in a speech bubble when a voice line plays
export const LINES: Record<string, string> = {
  k_special: 'WHIRLWIND KICK!', k_throw: 'GET OUTTA HERE!', k_win: 'THAT ALL YOU GOT?', k_start: "LET'S CLEAN UP THESE STREETS.", k_super: 'TIGER STORM!', k_team: 'NOW, BRICK!', k_taunt: 'TOO SLOW!',
  b_special: 'SPINNING LARIAT!', b_throw: 'OUTTA MY WAY, FOOL!', b_throw2: 'HEAVE HO!', b_throw3: 'UP YOU GO, SUCKA!', b_win: "HAH! DON'T MESS WITH BRICK!", b_start: "ALRIGHT, FOOL. LET'S GO TO WORK!", b_super: 'WRECKING BALL!', b_team: 'KAT! NOW!',
  b_taunt: 'COME ON, SUCKA! BRING IT!', b_taunt2: 'THAT ALL YOU GOT, CHUMP?', b_taunt3: 'YOU BEST STEP OFF!', b_like: 'LIKE IT! LOVE IT!', b_ooh: 'OOH YEAH, BABY!',
  t_taunt1: "GET 'EM, BOYS!", t_taunt2: "YOU'RE DEAD MEAT!", t_taunt3: 'THIS IS OUR TURF!', t_taunt4: 'COME HERE, HERO!',
  bh_intro: 'NOBODY WALKS OUT OF HERE.', bh_taunt1: 'IS THAT IT?', bh_taunt2: "I'LL CRUSH YOU FLAT!", bh_ko: 'IMPOSSIBLE!',
  v_taunt: 'HEY SUGAR, WANNA DANCE?', st_taunt: 'CHECK THIS OUT!', g_taunt: 'BURN, BABY, BURN!', g_ko: 'MY BIKE...',
};
const DASH_HIT: Record<string, Hit> = { brick: { f: 0, dur: 0.46, at: 0, reach: 84, dmg: 14, kd: true, push: 80, lift: 260 }, kat: { f: 0, dur: 0.46, at: 0, reach: 92, dmg: 12, kd: true, push: 70, lift: 320 } };
// DASH twice: Kat slides in feet first and trips them; Brick drops his shoulder and ploughs into them
const SLIDE_HIT: Hit = { f: 0, dur: 0.56, at: 0, reach: 104, dmg: 11, kd: true, low: true, push: 90, lift: 300 };
const LARIAT_HIT: Hit = { f: 0, dur: 0.56, at: 0, reach: 84, dmg: 15, kd: true, push: 110, lift: 160 };
// ATTACK + SPECIAL together: a slow, flashing wind-up, then a blow that can't be blocked and leaves them seeing stars
const GB_WIND = 0.42, GB_T = 0.78, GB_REACH = 118;
const BACK_HIT: Hit = { f: 0, dur: 0.36, at: 0.09, reach: 104, dmg: 10, kd: true, push: 50, lift: 240 };
const AIR_HIT: Hit = { f: 0, dur: 0.3, at: 0, reach: 96, dmg: 11, kd: true, push: 60, lift: 260 };
// held-ATTACK charge time, and the extra moves: UP+ATTACK launcher, DOWN+ATTACK sweep, released charge punch
const CHARGE_T = 0.55;
const MOVES: Record<string, Hit> = {
  launch: { f: 0, dur: 0.44, at: 0.11, reach: 96, dmg: 9, kd: true, push: 6, lift: 780 },
  sweep: { f: 0, dur: 0.42, at: 0.1, reach: 120, dmg: 7, kd: true, low: true, push: 26, lift: 200 },
  charge: { f: 0, dur: 0.52, at: 0.17, reach: 124, dmg: 24, kd: true, push: 130, lift: 330 },
};
// weapons a thug with empty hands will walk over and pick up
const ARMABLE = new Set(['static']);

let stairCv: HTMLCanvasElement | null = null;
export class Game {
  room!: Room; heroes: Hero[] = []; enemies: Enemy[] = []; props: Prop[] = []; motos: Prop[] = []; bikePair: string | null = null; bikeN = 0; items: Item[] = []; fx: Fx[] = []; drawN = 0;
  cam = { x: 0, y: 0 }; lock: { x: number; y: number } | null = null; waveI = 0; waveLive = false; pending: { at: number; s: any; wave: number }[] = [];
  time = 0; timer = 99; timerAcc = 0; hitstop = 0; quake = 0; fade = 1; fadeDir = -1; nextRoom: { exit: Exit; t: number; kind: string; glass: boolean } | null = null;
  // the hole the hero smashes in the skylight on the way down to the cinema
  skyHole: { x: number; y: number; t: number } | null = null; skyY0 = 0;
  // God mode: endless health, heat and lives, no clock; freeze = every enemy just stands there
  god = false; godFreeze = false; gbHit = false;
  // God mode extras: full heat, every hit a KO, waves normal / off / one thug type only, game speed, hitboxes, info readout
  godHeat = false; godOneHit = false; godWaves = 'normal'; godSpeed = 1; godBoxes = false; godInfo = false;
  goT = 0; banner = ''; bannerT = 0; result: '' | 'clear' | 'over' = ''; resultT = 0; slow = 1; slowT = 0; bossDead = false;
  pre: { room: string; wave: number; idx: Set<number> } | null = null;   // a gang already hanging about where the next wave starts
  waveProg: Record<string, number> = {}; visited = new Set<string>(); roomsDone = new Set<string>(); stats = { kos: 0, items: 0, secrets: 0 };
  onEvent: (e: string, data?: any) => void = () => {};
  autoGoal: { x: number; y: number } | null = null;
  continues = 0; dmgTaken = 0; playT = 0; hintsShown = new Set<string>();
  vs: { boss: Enemy; t: number } | null = null;
  // the boss's entrance (music cut, lights down, thugs line up, the arrival, a name card, the hero squares up)
  intro: { boss: Enemy; t: number; flank: { e: Enemy; x: number; y: number }[]; landed: boolean; landT: number; slamT: number; lineT: number; hero: Hero; line: string; said: number; heli?: { x: number; y: number; x0: number; beat: number; vol: number } } | null = null;
  // after a boss goes down: a spotlight on the winners
  spot: { t: number } | null = null; flashT = 0; koT = 0; kdN = 0; koAt = { x: 0, y: 0 };
  zoom = 1; zoomAt = { x: 0, y: 0 }; amb = new Ambient(); fgl = new Foreground();
  shots: Shot[] = []; fires: { x: number; y: number; t: number; life: number; ph?: number; fl?: boolean; smash?: boolean }[] = []; bubbles: { a: Actor; text: string; t: number; life: number }[] = [];
  freezeT = 0; superBy: Hero | null = null;
  // fight visuals: anime impact frames, directional camera kick, zoom pulse, super cut-ins, smashed scenery
  impactT = 0; impactCool = 0; impactA: Actor[] = []; kickX = 0; kickY = 0; kickT = 9; pulse = 0;
  cutin: { a: Hero; b?: Hero; t: number; life: number; name: string } | null = null; broken = new Set<string>();
  // boss arena hazards: Mama's burning drums, the Roxy chandelier
  hazards: { kind: 'drum' | 'chand'; cargo?: boolean; x: number; y: number; z: number; vx: number; vy: number; t: number; warn: number; rot: number; hit: Set<number>; landed: boolean; gone: boolean }[] = [];

  stage = 1;
  constructor(players: { hero: 'brick' | 'kat'; device: string; outfit?: number; score?: number; lives?: number }[], stage = 1) {
    this.stage = stage;
    players.forEach((p, i) => this.heroes.push(new Hero(HEROES[p.hero], i, p.device, p.outfit || 0)));
    this.heroes.forEach((h, i) => { h.lives = Math.max(diffK().lives, players[i].lives || 0); h.score = players[i].score || 0; });
    this.enterRoom(STAGE.starts[stage] || STAGE.start, null);
  }

  // ---------- rooms ----------
  enterRoom(id: string, exit: Exit | null) {
    this.skyHole = null;
    const room = STAGE.rooms[id];
    PFX.clear(); this.room = room; this.pre = null; this.enemies = []; this.motos = []; this.items = []; this.fx = []; this.pending = []; this.shots = []; this.fires = []; this.bubbles = []; this.hazards = []; sfx.intense(false); this.lock = null; this.waveLive = false;
    const done = this.roomsDone.has(id);
    this.waveI = done ? room.waves.length : this.waveProg[id] || 0;
    this.props = this.visited.has(id) ? [] : room.props.map((p) => { const o = new Prop(p.type, p.drop); o.x = p.x; o.y = p.y; o.atlas = ART.atlas.props; return o; });
    const [sx, sy] = exit ? exit.spawn : room.start;
    this.heroes.forEach((h, i) => {
      h.x = sx + (i === 0 ? 0 : (exit && exit.spawnDX ? exit.spawnDX : -60)); h.y = sy + (i === 0 ? 0 : 16); h.z = 0; h.vx = h.vy = h.vz = 0;
      if (!this.walkable(h.x, h.y)) { h.x = sx; h.y = sy; }
      this.snapToFloor(h);
      if (h.held) { h.held = null; }
      h.grabbedBy = null; h.team = null;
      if (h.state !== 'dead' && !h.out) h.set('idle');
      if (exit && exit.face) h.face = exit.face;
      h.fadeOut = 0;
      if (exit && h.state !== 'dead' && !h.out) {
        if (exit.fall) { h.set('dropin'); h.z = 520 + i * 120; h.vz = -200; h.invuln = 0; if (!i) sfx.play('shatter'); }
        else { h.set('arrive'); h.arrive = exit.sound === 'climb' ? 'climb' : exit.mode === 'walk' ? 'walk' : 'door'; h.fadeOut = 1; h.invuln = 0; if (h.arrive === 'door') h.y -= 22; }
      }
    });
    this.timer = 99; this.timerAcc = 0;
    this.snapCam();
    if (!this.visited.has(id)) { this.visited.add(id); this.banner = room.name; this.bannerT = 2.6; }
    this.fade = 1; this.fadeDir = -1;
    this.onEvent('room', id);
  }
  snapCam() {
    const t = this.camTarget(); this.cam.x = t.x; this.cam.y = t.y;
  }
  camTarget() {
    const live = this.heroes.filter((h) => !h.out && h.state !== 'dead');
    const hs = live.length ? live : this.heroes;
    const ax = hs.reduce((s, h) => s + h.x, 0) / hs.length, ay = hs.reduce((s, h) => s + h.y, 0) / hs.length;
    let x = ax - VW / 2, y = ay - VH * 0.68;
    if (this.lock) { x = this.lock.x; if (this.lock.y >= 0) y = this.lock.y; }
    return { x: clamp(x, 0, this.room.w - VW), y: clamp(y, 0, this.room.h - VH) };
  }
  rectsAt(x: number, y: number) { return this.room.floors.filter((r) => inR(r, x, y)); }
  /** if an actor ends up off every floor (bad spawn, knocked through a gap), put it on the nearest walkable floor */
  snapToFloor(a: Actor) {
    if (this.walkable(a.x, a.y)) return;
    let best: [number, number] | null = null, bd = Infinity;
    for (const r of this.room.floors) { if (r.ladder) continue; const x = clamp(a.x, r.x0 + 4, r.x1 - 4), o = skOff(r, x), y = clamp(a.y, r.y0 + o + 4, r.y1 + o - 4); const d = Math.hypot(x - a.x, y - a.y); if (d < bd) { bd = d; best = [x, y]; } }
    if (best) { a.x = best[0]; a.y = best[1]; }
  }
  walkable(x: number, y: number) { return this.room.floors.some((r) => inR(r, x, y)); }
  onLadder(a: Actor) { const rs = this.rectsAt(a.x, a.y); return rs.length > 0 && rs.every((r) => r.ladder); }
  tryMove(a: Actor, dx: number, dy: number, free = false) {
    let moved = false;
    // walking along a sloping floor follows the slope
    const sr = dx && !free ? this.room.floors.find((r) => r.sk && inR(r, a.x, a.y)) : undefined;
    if (sr && this.walkable(a.x + dx, a.y + sr.sk! * dx)) { a.x += dx; a.y += sr.sk! * dx; moved = true; dx = 0; }
    if (dx && (free || this.walkable(a.x + dx, a.y))) { a.x += dx; moved = true; }
    if (dy && (free || this.walkable(a.x, a.y + dy))) { a.y += dy; moved = true; }
    if (moved && !free) { const rs = this.rectsAt(a.x, a.y); if (rs.length && rs.every((r) => r.ladder)) { const st = rs.find((r) => r.sx); if (st) a.x = stairX(st, a.y); } }
    // keep heroes on screen
    if (a.kind === 'hero' && !free) {
      const m = 28; a.x = clamp(a.x, this.cam.x + m, this.cam.x + VW - m);
      if (this.lock) a.y = clamp(a.y, this.cam.y + 60, this.cam.y + VH);
    }
    return moved;
  }
  // nav graph over floor rects (ladders included). Returns a point to walk towards.
  navStep(a: Actor, tx: number, ty: number): { x: number; y: number } {
    const F = this.room.floors;
    const idx = (x: number, y: number) => { let best = -1; F.forEach((r, i) => { if (inR(r, x, y) && (best < 0 || F[best].ladder)) best = i; }); return best; };
    let g = idx(tx, ty); const s = idx(a.x, a.y);
    if (g < 0) {
      // target is off the floor (a hover spot above the stalls, past a landing edge): aim for the nearest floor point instead
      let bd = Infinity; const ox = tx, oy = ty;   // measure every floor from the original target (not from the best so far)
      for (const r of F) { if (r.ladder) continue; const cx = clamp(ox, r.x0 + 4, r.x1 - 4), co = skOff(r, cx), cy = clamp(oy, r.y0 + co + 2, r.y1 + co - 2), dd = Math.hypot(cx - ox, (cy - oy) * 2); if (dd < bd) { bd = dd; tx = cx; ty = cy; } }
      g = idx(tx, ty);
    }
    if (s < 0 || g < 0 || s === g || inR(F[s], tx, ty)) return { x: tx, y: ty };
    const touch = (p: Rect, q: Rect) => p.x0 <= q.x1 + 2 && q.x0 <= p.x1 + 2 && skTop(p) <= q.y1 + 2 && skTop(q) <= p.y1 + 2;
    const prev = new Map<number, number>([[s, -1]]); const q = [s];
    while (q.length) { const c = q.shift()!; if (c === g) break; F.forEach((r, i) => { if (!prev.has(i) && touch(F[c], r)) { prev.set(i, c); q.push(i); } }); }
    if (!prev.has(g)) return { x: tx, y: a.y };
    let n = g; while (prev.get(n) !== s) n = prev.get(n)!;
    const A = F[s], B = F[n];
    const ox0 = Math.max(A.x0, B.x0), ox1 = Math.min(A.x1, B.x1);
    let px = clamp(a.x, ox0 + 6, ox1 - 6);
    if (ox1 - ox0 < 12) px = (ox0 + ox1) / 2;
    const oy0 = Math.max(A.y0 + skOff(A, px), B.y0 + skOff(B, px)), oy1 = Math.min(A.y1 + skOff(A, px), B.y1 + skOff(B, px));
    let py = clamp(a.y, oy0 + 2, oy1 - 2);
    if (ox1 - ox0 < 12) px = (ox0 + ox1) / 2; if (oy1 - oy0 < 4) py = (oy0 + oy1) / 2;
    const S = A.sx ? A : B.sx ? B : null;
    if (S) {
      // stairs: walk to the stair end that touches the other rect, then step along the stair
      const other = S === A ? B : A;
      const atTop = S.y0 >= other.y0 - 2 && S.y0 <= other.y1 + 2;
      const ex = atTop ? S.sx![1] : S.sx![0], ey = atTop ? S.y0 + 3 : S.y1 - 3;
      if (S === B && (inR(S, a.x, a.y) || (Math.abs(a.x - ex) < 14 && Math.abs(a.y - ey) < 10))) { const y = clamp(a.y + (atTop ? 30 : -30), S.y0, S.y1); return { x: stairX(S, y), y }; }
      if (S === A) return { x: ex, y: atTop ? S.y0 - 10 : S.y1 + 10 };
      return { x: ex, y: ey };
    }
    // step a little into the next rect so we actually cross
    const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
    if (Math.abs(a.x - px) < 12 && Math.abs(a.y - py) < 8) { px += Math.sign(cx - px) * 14 * (B.ladder || A.ladder ? 0 : 1); py += Math.sign(cy - py) * 14; }
    return { x: px, y: py };
  }

  // ---------- main update ----------
  update(dtReal: number) {
    if (this.slowT > 0) { this.slowT -= dtReal; if (this.slowT <= 0) this.slow = 1; }
    let dt = Math.min(dtReal, 1 / 30) * this.slow;
    this.time += dt; if (!this.result) this.playT += dt;
    if (this.god) { this.timer = 99; for (const h of this.heroes) if (!h.out && h.state !== 'dead') { h.hp = h.maxHp; h.lives = Math.max(h.lives, 3); } }
    if (this.godHeat) for (const h of this.heroes) if (!h.out && h.state !== 'dead' && h.state !== 'super') h.heat = 100;
    if (this.fadeDir) { this.fade = clamp(this.fade + this.fadeDir * dtReal * 3.2, 0, 1); if (this.fade === 0 && this.fadeDir < 0) this.fadeDir = 0; }
    if (this.nextRoom) {
      // the hero walks in through the door, climbs out of sight or leaps through the skylight, then the screen fades
      const nr = this.nextRoom; nr.t += dtReal; this.exitAnim(nr, dtReal); this.updateFx(dtReal);
      if (this.quake > 0) this.quake = Math.max(0, this.quake - dtReal * 30);
      if (nr.t >= Game.EXIT_T[nr.kind] && this.fadeDir === 0) this.fadeDir = 1;
      if (this.fade >= 1 && this.fadeDir === 1) { const ex = nr.exit; this.nextRoom = null; this.enterRoom(ex.to, ex); }
      return;
    }
    this.kickT += dtReal; this.pulse *= Math.exp(-dtReal * 9); if (this.impactCool > 0) this.impactCool -= dtReal;
    if (this.cutin) { this.cutin.t += dtReal; if (this.cutin.t > this.cutin.life) this.cutin = null; }
    if (this.impactT > 0) { this.impactT -= dtReal; return; }
    if (this.hitstop > 0) { this.hitstop -= dtReal; for (const h of this.heroes) if (h.pad.attackP && (h.state === 'attack' || h.state === 'wswing')) h.buffered = true; return; }
    if (this.bannerT > 0) this.bannerT -= dt; if (this.flashT > 0) this.flashT -= dtReal;
    if (this.quake > 0) this.quake = Math.max(0, this.quake - dt * 30);
    if (this.result) { this.resultT += dtReal; }
    // timer
    if (!this.result && !this.room.noTimer) {
      this.timerAcc += dt; if (this.timerAcc > 1.6) { this.timerAcc = 0; this.timer--; if (this.timer === 10) sfx.play('beep'); }
      if (this.timer <= 0) { this.timer = 99; for (const h of this.heroes) if (!h.out && h.state !== 'dead') { h.hp = 0; this.knock(h, h.face * -1, 10, 300); } this.banner = 'TIME OVER'; this.bannerT = 2; }
    }
    // the boss VS card holds the action until it has played
    if (this.spot) { this.spot.t += dtReal; if (this.spot.t > 2.8) this.spot = null; }
    if (this.intro) { this.updateIntro(dtReal); return; }
    if (this.vs) { this.vs.t += dtReal; if (this.vs.t > 2.6 || (this.vs.t > 0.8 && this.heroes.some((h) => !h.cpu && (h.pad.attackP || h.pad.startP)))) this.vs = null; else return; }
    // a super move freezes everyone else for a moment
    if (this.freezeT > 0) { this.freezeT -= dtReal; if (this.superBy) { this.updateHero(this.superBy, dt); this.tickAnim(this.superBy, dt); } this.updateFx(dt); this.zoom += (1.14 - this.zoom) * Math.min(1, dt * 10); if (this.superBy) { this.zoomAt.x = this.superBy.x; this.zoomAt.y = this.superBy.y - this.superBy.height * 0.5; } return; }
    for (const h of this.heroes) this.updateHero(h, dt);
    for (const e of this.enemies) this.updateEnemy(e, dt);
    this.updateShots(dt); this.updateHazards(dt);
    for (const b of this.bubbles) b.t += dt; this.bubbles = this.bubbles.filter((b) => b.t < b.life && !b.a.gone);
    for (const a of [...this.heroes, ...this.enemies]) this.tickAnim(a, dt);
    this.amb.update(dt, this); this.fgl.update(dt, this);
    for (const p of this.props) this.updateBody(p, dt);
    for (const it of this.items) { this.updateBody(it, dt); it.life -= dt; if (it.life < 0) it.gone = true; }
    this.enemies = this.enemies.filter((e) => !e.gone); this.props = this.props.filter((p) => !p.gone); this.items = this.items.filter((i) => !i.gone);
    this.updateFx(dt); PFX.step(dt);
    this.updateWaves(dt);
    this.updateExits();
    // camera
    const t = this.camTarget();
    const k = 1 - Math.pow(0.0015, dt);
    this.cam.x += (t.x - this.cam.x) * k; this.cam.y += (t.y - this.cam.y) * k;
    if (this.goT > 0) this.goT -= dt;
    const sp = this.heroes.find((h) => (h.state === 'special' || h.state === 'super' || (h.state === 'team' && h.def.id === 'brick')) && !h.out);
    if (sp && this.zoom < 1.005) { this.zoomAt.x = sp.x; this.zoomAt.y = sp.y - sp.height * 0.5; }
    if (sp) { this.zoomAt.x += ((sp.x) - this.zoomAt.x) * 0.3; this.zoomAt.y += ((sp.y - sp.height * 0.5) - this.zoomAt.y) * 0.3; }
    if (this.koT > 0) { this.koT -= dtReal; this.zoomAt.x += (this.koAt.x - this.zoomAt.x) * 0.2; this.zoomAt.y += (this.koAt.y - this.zoomAt.y) * 0.2; this.zoom += (1.35 - this.zoom) * Math.min(1, dtReal * 6); }
    else this.zoom += ((sp ? 1.09 : 1) - this.zoom) * Math.min(1, dt * (sp ? 9 : 5));
    // all out?
    const humans = this.heroes.filter((h) => !h.cpu);
    if (!this.result && humans.length && humans.every((h) => h.out && h.continueT <= 0)) { this.result = 'over'; this.resultT = 0; this.onEvent('over'); }
  }

  tickAnim(a: Actor, dt: number) {
    if (a.flash > 0) a.flash -= dt; if (a.squash > 0) a.squash -= dt; if (a.turnT > 0) a.turnT -= dt; if (a.snap > 0) a.snap -= dt;
    a.idleT = a.state === 'idle' ? a.idleT + dt : 0;
    const dx = a.x - a.px; a.px = a.x; a.walkD += Math.hypot(dx, (a.y - a.py) * 1.4); a.py = a.y;
    const target = a.state === 'walk' && dt > 0 ? clamp(dx / dt * 0.00035, -0.075, 0.075) : 0;
    a.lean += (target - a.lean) * Math.min(1, dt * 12);
    // footfalls: a scuff of dust each step on a run, and the big ones shake the floor as they walk
    if ((a.state === 'walk' || a.state === 'run') && a.z <= 0 && (a.kind === 'hero' || a.kind === 'enemy')) {
      const id = a.kind === 'hero' ? (a as Hero).def.id : (a as Enemy).def.id, heavy = id === 'brick' || id === 'mama' || id === 'bulkhead';
      const n = Math.floor(a.walkD / (a.kind === 'hero' ? (id === 'kat' ? 105 : 88) * (a.state === 'run' ? 1.65 : 1) : 80));
      if (n !== a.stepN) { a.stepN = n;
        if (a.state === 'run' || heavy) this.puff(a.x - Math.sign(dx || a.face) * 8, a.y, heavy ? 0.75 : 0.5);
        if (heavy && a.kind === 'enemy') this.quake = Math.max(this.quake, 1.6);
        if (id === 'brick' && a.state === 'run') this.quake = Math.max(this.quake, 1.2);
      }
    }
    // special-move afterimages
    if (a.state === 'special' || a.state === 'super' || a.state === 'dash' || a.state === 'slide' || a.state === 'lariat' || a.state === 'dashatk' || a.state === 'airdash' || (a.state === 'team' && a.z > 20)) { a.trailT -= dt; if (a.trailT <= 0) { a.trailT = 0.03; a.trail.push([a.x, a.y, a.z, a.frame, a.mirror ? -a.face : a.face]); if (a.trail.length > 6) a.trail.shift(); } }
    else if (a.trail.length) { a.trailT -= dt; if (a.trailT <= 0) { a.trailT = 0.03; a.trail.shift(); } }
  }
  // walk cycle frames driven by distance covered, so the feet keep pace with the ground (stride = px per full 8-frame cycle)
  // v58 sheets: idle breathing + cheer (NAME_ix), salute + idle gestures (NAME_sx); -1 when the sheet isn't there
  heroSheet(h: Hero, which: 'ix' | 'sx' | 'th', i: number) { const b = ART.at[h.def.id]?.[h.def.id + '_' + which]; return b !== undefined && h.atlas.frames.length > b + i ? b + i : -1; }
  static IDLE: Record<string, number[]> = { brick: [1, 2, 3, 2], kat: [0, 3] };
  static CHEER: Record<string, number[]> = { brick: [4, 5, 6, 5], kat: [4, 5, 4, 6] };
  static GESTURE: Record<string, number[]> = { brick: [4, 5, 7], kat: [4, 5, 7] };
  // standing still: breathing in the fighting stance; every few seconds a gesture (neck roll, knuckles, nose wipe...);
  // panting, bent over, when nearly out of energy
  idleFrame(h: Hero): number {
    const id = h.def.id, L = Game.IDLE[id]; if (!L || h.weapon || this.heroSheet(h, 'ix', 0) < 0) return h.def.fr.idle;
    if (h.hp > 0 && h.hp < h.maxHp * 0.25) { const p = this.heroSheet(h, 'sx', 6); if (p >= 0) return p; }
    if (h.idleT > 3.5 && !h.cpu) { const u = (h.idleT - 3.5) % 6; if (u < 1.5) { const G = Game.GESTURE[id], f = this.heroSheet(h, 'sx', G[Math.floor((h.idleT - 3.5) / 6) % G.length]); if (f >= 0) return f; } }
    return this.heroSheet(h, 'ix', L[Math.floor(this.time * (id === 'kat' ? 3.2 : 2.4) + h.seedA * 4) % L.length]);
  }
  cheerFrame(h: Hero, t: number): number {
    const C = Game.CHEER[h.def.id], f = C && !h.weapon ? this.heroSheet(h, 'ix', C[Math.floor(t / 0.17) % C.length]) : -1;
    return f >= 0 ? f : h.h2 ? HX2.victory : h.def.fr.special;
  }
  stepFrame(h: Hero, k: number, run = false) {
    const stride = (h.def.id === 'kat' ? 210 : 176) * k;
    // the new side-on walk and sprint (the old walk frames when carrying a weapon: their grips are measured)
    if (h.h4 && !h.weapon) return (run ? HX4.run[Math.floor(h.walkD / stride * 8) & 7] : walk4(h, h.walkD / stride * 8));
    return h.hw ? HX.walk[Math.floor(h.walkD / stride * 8) & 7] : h.def.fr.walk[Math.floor(h.walkD / stride * 4) & 3];
  }
  // a ladder from behind, per rung: reach up with one hand (and the opposite knee) while holding, then pull up hands
  // together; the next rung reaches with the other hand (the reach pose mirrored)
  ladderFrame(h: Hero, q: number) {
    const k = Math.floor(q), f = q - k;
    h.frame = f < 0.55 ? HX4.reach : HX4.pulled; h.face = k & 1 ? -1 : 1;
  }
  // knockback slide along the ground, kicking up dust
  slide(a: Actor, dt: number, k = 7) {
    if (Math.abs(a.vx) < 25) { a.vx = 0; return; }
    if (!this.tryMove(a, a.vx * dt, 0)) a.vx = 0;
    a.vx *= Math.exp(-k * dt);
    a.dustT -= dt; if (a.dustT <= 0) { a.dustT = 0.05; this.puff(a.x - Math.sign(a.vx) * 14, a.y, 0.7); }
  }
  puff(x: number, y: number, s = 1) { this.fx.push({ kind: 'dust', x: x + rnd(-6, 6), y: y + rnd(-3, 3), z: rnd(0, 6), vx: rnd(-30, 30), vy: 0, vz: rnd(20, 60), t: 0, life: rnd(0.3, 0.45), s: rnd(6, 11) * s }); }
  // landing from a knockdown: one bounce, then lie there
  groundHit(a: Actor, boss: boolean) {
    if (a instanceof Enemy && (a.bounced || a.vz >= -240)) { a.juggle = 0; a.wallB = false; }
    if (!a.bounced && a.vz < -240) {
      const heavy = a.vz < -560 || boss || a.state === 'thrown';
      a.bounced = true; a.set('bounce'); a.vz = Math.min(300, -a.vz * 0.45); a.z = 1; a.vx *= 0.7;
      this.dust(a.x, a.y, 6); sfx.play('thud'); this.quake = Math.max(this.quake, boss ? 9 : 4);
      if (heavy) this.slamFx(a.x, a.y, boss ? 1.3 : 0.9);
      return;
    }
    a.z = 0; a.vz = 0; a.set('down'); this.dust(a.x, a.y, 5); if (!a.bounced) { sfx.play('thud'); this.quake = Math.max(this.quake, boss ? 10 : 4); }
  }
  updateBody(a: Actor, dt: number) {
    if (a.z > 0 || a.vz) { a.vz -= GRAV * dt; a.z += a.vz * dt; if (a.z <= 0) { a.z = 0; a.vz = 0; } }
    if (a.shake > 0) a.shake -= dt;
  }

  // ---------- heroes ----------
  updateHero(h: Hero, dt: number) {
    const d = h.def; const p = h.cpu ? this.cpuPad(h, dt) : h.pad;
    h.t += dt; if (h.invuln > 0) h.invuln -= dt; if (h.dashCool > 0) h.dashCool -= dt; if (h.dashCharges < 2) { h.dashRe += dt; if (h.dashRe >= 5) { h.dashRe = 0; h.dashCharges++; } } else h.dashRe = 0; if (h.gbT > 0) h.gbT -= dt; if (h.state !== 'idle' && h.state !== 'walk' && h.state !== 'climb') h.spBuf = 0; if (h.shake > 0) h.shake -= dt; if (h.foeT > 0) h.foeT -= dt;
    if (h.chainT > 0) h.chainT -= dt;
    if (h.comboPop > 0) h.comboPop -= dt; if (h.comboMsgT > 0) h.comboMsgT -= dt;
    if (h.combo > 0) { h.comboT -= dt; if (h.comboT <= 0) this.endCombo(h); }
    if (h.hurtWindow > 0) h.hurtWindow -= dt; else h.hurtCount = 0;
    if (h.out) { if (h.continueT > 0) { h.continueT -= dt; } return; }
    if (h.z === 0 && (h.state === 'idle' || h.state === 'walk')) this.snapToFloor(h);
    if (h.tauntCool > 0) h.tauntCool -= dt;
    // charged blow: hold ATTACK (through a jab, or walking), let go when it glows
    h.charged = !p.attack && h.chargeT >= CHARGE_T;
    // after a guard break ATTACK is still held from the button pair: no charging until it's let go
    if (!p.attack) h.noCharge = false;
    if (!p.attack || h.weapon || h.noCharge) h.chargeT = 0;
    else if (['idle', 'walk', 'attack', 'land'].includes(h.state)) { const was = h.chargeT; h.chargeT += dt; if (was < CHARGE_T && h.chargeT >= CHARGE_T) { sfx.play('confirm'); h.flash = 0.08; this.fx.push({ kind: 'ring', x: h.x, y: h.y, z: h.height * 0.5, vx: 0, vy: 0, vz: 0, t: 0, life: 0.25, s: 90, c: h.def.colour }); } }
    const st = h.state;
    // crashing in through the skylight: glass rains down with you, then a heavy three-point landing
    if (st === 'dropin') {
      h.vz -= GRAV * 0.6 * dt; h.z += h.vz * dt; h.frame = h.h3 ? HX3.drop : d.fr.jump;
      if (Math.random() < 0.5) this.fx.push({ kind: 'shard', x: h.x + rnd(-80, 80), y: h.y + rnd(-10, 10), z: h.z + rnd(40, 160), vx: rnd(-60, 60), vy: 0, vz: rnd(-200, 0), t: 0, life: 0.8, s: rnd(3, 7), c: Math.random() < 0.6 ? '#bfe6ff' : '#ffffff', rot: rnd(0, 6) });
      if (h.z <= 0) { h.z = 0; h.vz = 0; h.set('landing'); this.slamFx(h.x, h.y, 1.1); this.quake = Math.max(this.quake, 11); sfx.play('slam'); this.dust(h.x, h.y, 10); rumble(h.device, 1, 220); }
      return;
    }
    if (st === 'landing') { h.frame = h.h3 ? HX3.landing : h.hx ? HX.crouch : d.fr.idle; if (h.t > 0.5) h.set('idle'); return; }
    // walking out of a doorway, or stepping off the top of a ladder, out of the dark
    if (st === 'arrive') {
      h.fadeOut = Math.max(0, 1 - h.t / 0.35);
      if (h.arrive === 'door') { h.y += 50 * dt; h.frame = h.h4 ? walk4(h, h.t * 14) : h.hw ? HX.walk[Math.floor(h.t * 14) % 8] : d.fr.walk[Math.floor(h.t * 9) % 4]; }
      else if (h.arrive === 'walk') { this.tryMove(h, h.face * 200 * dt, 0); h.frame = h.h4 ? walk4(h, h.t * 14) : h.hw ? HX.walk[Math.floor(h.t * 14) % 8] : d.fr.walk[Math.floor(h.t * 9) % 4]; }
      else h.frame = h.t < 0.2 && h.hx ? HX.crouch : d.fr.idle;
      if (h.t > 0.44) { h.fadeOut = 0; h.set('idle'); }
      return;
    }
    if (st === 'respawn') {
      h.vz -= GRAV * 0.6 * dt; h.z += h.vz * dt; h.frame = d.fr.jump;
      if (h.z <= 0) { h.z = 0; h.vz = 0; h.set('idle'); h.invuln = 2; this.dust(h.x, h.y, 6); }
      return;
    }
    if (st === 'victory') { h.frame = this.cheerFrame(h, h.t); h.z = 0; if (!this.result && h.t > 2.2) h.set('idle'); return; }
    if (st === 'idle' || st === 'walk' || st === 'climb') {
      if (p.dashP && h.dashCool <= 0 && !this.onLadder(h)) { this.startDash(h, p); return; }
      if ((p.guardP || (p.specialP && p.attack) || (p.attackP && (p.special || h.spBuf > 0))) && !this.onLadder(h)) { this.startGuardBreak(h); return; }
      // SPECIAL waits a few frames in case ATTACK comes with it (that's the guard break)
      if (p.specialP) h.spBuf = 0.07;
      if (h.spBuf > 0) { h.spBuf -= dt; if (h.spBuf <= 0) { this.startSpecial(h); return; } }
      if ((p.attackP && p.jump) || (p.jumpP && p.attack)) { this.startBack(h); return; }
      if (p.tauntP) { this.startTaunt(h); return; }
      if (h.charged) { this.startMove(h, 'charge'); return; }
      if (p.attackP) {
        if (this.grabWeapon(h)) return;
        if (h.weapon) { this.weaponAttack(h); return; }
        // UP + ATTACK = launcher, DOWN + ATTACK = stomp a thug on the floor, or a low sweep
        if (Math.abs(p.x) < 0.5 && p.y < -0.5 && !this.onLadder(h)) { this.startMove(h, 'launch'); return; }
        if (Math.abs(p.x) < 0.5 && p.y > 0.5 && !this.onLadder(h)) { const v = this.stompTarget(h); if (v) { h.stompOn = v; h.set('stomp'); h.landed = false; sfx.play('jump'); } else this.startMove(h, 'sweep'); return; }
        this.startCombo(h); return;
      }
      const ladder = this.onLadder(h);
      // double-tap a direction to run
      const tap = p.rightP ? 1 : p.leftP ? -1 : 0;
      if (tap && !ladder) { if (h.tapDir === tap && this.time - h.tapT < 0.3) { h.face = tap; h.set('run'); h.tapDir = 0; sfx.play('dash'); return; } h.tapDir = tap; h.tapT = this.time; }
      if (p.jumpP && !ladder) { this.heroJump(h, p.x * d.jumpVX); return; }
      const slow = h.chargeT > 0.2 ? 0.6 : 1;
      let mx = p.x * d.speed * slow * dt, my = p.y * d.speedY * slow * dt;
      const stair = ladder ? this.rectsAt(h.x, h.y).find((r) => r.sx) : undefined;
      const sdir = stair ? Math.sign(stair.sx![1] - stair.sx![0]) : 0;
      const vy = stair ? (p.y || -p.x * sdir) : p.y;
      if (ladder) { mx = 0; my = vy * (stair ? 140 : 90) * dt; }
      // walking straight up or down off the foot of a flight of stairs: carry on along its slope across the floor (no sharp turn at the bottom)
      if (!ladder && my && !p.x) for (const r of this.room.floors) {
        if (!r.sx || h.y < r.y1 - 2 || h.y > r.y1 + 240) continue;
        const k = -(r.sx[1] - r.sx[0]) / (r.y1 - r.y0), ext = stairX(r, h.y);
        if (Math.abs(h.x - ext) < 30) { mx = my * k + (ext - h.x) * Math.min(1, dt * 10); if (mx) h.face = mx > 0 ? 1 : -1; break; }
      }
      if (stair && vy) h.face = Math.sign(sdir * -vy) || h.face;
      else if (p.x) { const f = p.x > 0 ? 1 : -1; if (f !== h.face && !ladder) h.turnT = 0.09; h.face = f; }
      const moving = !!(mx || my);
      if (moving) this.tryMove(h, mx, my);
      // stepping off the top of a flight of stairs: a little hop up onto the landing
      if (stair && my < 0 && !this.onLadder(h)) { h.set('hop'); h.vx = h.face * 150; sfx.play('jump'); return; }
      h.state = this.onLadder(h) ? 'climb' : moving ? 'walk' : 'idle';
      if (h.state === 'climb' && !stair && ladder) {
        // ladder: hand over hand (both arms up, then one), body pulled onto the rungs
        const lr = this.rectsAt(h.x, h.y).find((r) => r.ladder && !r.sx); if (lr) h.x += ((lr.x0 + lr.x1) / 2 - h.x) * Math.min(1, dt * 12);
        // with the new art: back to the camera, reaching up hand over hand (the pose mirrored on each pull)
        if (h.h4) this.ladderFrame(h, -h.y / 26);
        else if (h.h3) { const pull = Math.floor(h.y / 26) & 1; h.frame = HX3.climb[pull]; h.face = pull ? -1 : 1; }
        else h.frame = h.h2 ? (Math.floor(h.y / 26) & 1 ? HX.lift : HX2.victory) : d.fr.jump;
      } else if (h.state === 'climb') {
        const sr = this.rectsAt(h.x, h.y).find((r) => r.sx && r.step);
        // measured treads: four frames per tread, so each footfall lands as the body steps up (see the draw)
        if (sr && sr.step && h.h4 && !h.weapon) { const q = (sr.step[1] - h.y) / sr.step[0]; h.frame = walk4(h, q * 4 + 2); }
        else h.frame = this.stepFrame(h, 62 / (h.def.id === 'kat' ? 210 : 176));   // one footfall per step
      }
      else if (h.state === 'walk') h.frame = this.stepFrame(h, 1);
      else h.frame = this.idleFrame(h);
      // grab: walk into a standing enemy
      if (h.state === 'walk' && p.x) {
        const e = this.enemies.find((e) => this.grabbable(e, h) && Math.abs(e.y - h.y) < 26 && Math.abs(e.x - h.x) < 78 && Math.sign(e.x - h.x) === h.face);
        if (e) { if (h.contactWith === e.id) h.contactT += dt; else { h.contactWith = e.id; h.contactT = 0; } if (h.contactT > 0.14) this.startGrab(h, e); }
        else h.contactT = 0;
      }
      this.pickUp(h);
      return;
    }
    if (st === 'attack') {
      if ((p.specialP && h.step === 0 && h.t < 0.12 && !h.weapon) || p.guardP) { this.startGuardBreak(h); return; }
      // the dodge beats everything: a dash press cuts any punch short (the combo count carries on)
      if (p.dashP && h.dashCool <= 0 && !this.onLadder(h)) { h.buffered = false; this.startDash(h, p); return; }
      const hit = d.combo[h.step];
      // wind-up -> strike -> follow-through
      const recAt = hit.at + (hit.dur - hit.at) * 0.55;
      h.frame = h.hx && hit.w && h.t < hit.at * 0.85 ? HX.wind[hit.w] : h.hx && hit.w && h.t > recAt ? HX.rec[hit.w] : hit.f;
      if (p.attackP && h.t > 0.03) h.buffered = true;
      if (h.charged && h.t > hit.at) { this.startMove(h, 'charge'); return; }
      if (!h.landed && h.t >= hit.at) { h.landed = true; this.smear(h, hit.w || 'jab', hit.reach); const n = this.heroStrike(h, hit, false); if (n === 0) { sfx.play('swing'); } }
      if (h.t >= hit.dur) {
        const connected = h.hitIds.size > 0;
        if (h.buffered && connected && h.step < d.combo.length - 1) { h.step++; this.beginAttack(h); }
        else if (h.buffered && !connected) { h.step = 0; this.beginAttack(h); }
        else { h.chainT = connected && h.step < d.combo.length - 1 ? 0.35 : 0; if (!h.chainT) h.step = 0; else h.step++; h.set('idle'); h.frame = d.fr.idle; }
      }
      return;
    }
    if (st === 'dash') {
      // burst out, ease to a stop, then a short skid you can cancel; never rolls on into a run
      const T = 0.24, skid = h.t > T;
      h.frame = skid ? (h.hw ? HX.crouch : d.fr.idle) : h.h2 ? HX2.dash : h.hw ? HX.walk[2] : d.fr.walk[1];
      if (!skid) { const k = 1 - h.t / T, sp = d.speed * 4.2 * (0.15 + 0.85 * k * k); this.tryMove(h, h.dvx * sp * dt, h.dvy * sp * 0.7 * dt); }
      else this.tryMove(h, h.dvx * d.speed * 0.5 * Math.max(0, 1 - (h.t - T) / 0.1) * dt, 0);
      h.dustT -= dt; if (h.dustT <= 0) { h.dustT = skid ? 0.03 : 0.05; this.puff(h.x - h.face * (skid ? -14 : 18), h.y, skid ? 0.9 : 0.7); }
      if (p.dashP && h.t > 0.02 && !h.weapon && h.dashCharges > 0) { h.dashCharges--; this.startDashMove(h); return; }
      if (p.attackP && h.t > 0.04) { if (h.weapon) { this.weaponAttack(h); return; } h.set('dashatk'); h.hitIds.clear(); sfx.say(this.vo(h, 'atk3')); return; }
      if (p.jumpP) { this.heroJump(h, h.face * d.jumpVX * 1.5); return; }
      if (skid && p.specialP) { this.startSpecial(h); return; }
      if (h.t > T + 0.1 || (skid && h.t > T + 0.04 && (p.x || p.y))) { h.dashCool = 0.12; h.set('idle'); }
      return;
    }
    if (st === 'run') {
      h.frame = this.stepFrame(h, h.def.id === 'kat' ? 1.7 : 1.6, true);
      if (p.dashP && h.dashCool <= 0) { this.startDash(h, p); return; }
      if (p.x * h.face < -0.3) { h.set('skid'); sfx.play('skid'); return; }
      if (p.x * h.face < 0.3) { h.set('idle'); return; }
      if (p.attackP) { if (h.weapon) { this.weaponAttack(h); return; } h.set('dashatk'); h.hitIds.clear(); sfx.play('dash'); sfx.say(this.vo(h, 'atk3')); return; }
      if (p.jumpP) { this.heroJump(h, h.face * d.jumpVX * 1.6); return; }
      if (p.specialP) { this.startSpecial(h); return; }
      this.tryMove(h, h.face * d.speed * 1.85 * dt, p.y * d.speedY * dt);
      h.dustT -= dt; if (h.dustT <= 0) { h.dustT = 0.08; this.puff(h.x - h.face * 18, h.y, 0.6); }
      // running grab: no need to push against them first
      const e = this.enemies.find((o) => this.grabbable(o, h) && Math.abs(o.y - h.y) < 28 && (o.x - h.x) * h.face > 0 && (o.x - h.x) * h.face < 80);
      if (e) { this.startGrab(h, e); this.damage(e, 4, h, false, 0, 0); if (e.state !== 'dead' && e.hp > 0) e.set('held'); }
      this.pickUp(h);
      return;
    }
    if (st === 'skid') {
      // dig the heels in, slide on a little, then spin round; still holding the other way = straight into a run
      h.frame = h.hx ? HX.crouch : d.fr.idle; const k = Math.max(0, 1 - h.t / 0.2);
      this.tryMove(h, h.face * d.speed * 1.5 * k * dt, 0);
      h.dustT -= dt; if (h.dustT <= 0) { h.dustT = 0.03; this.puff(h.x + h.face * 16, h.y, 0.9); }
      if (h.t > 0.2) { h.face = -h.face; h.turnT = 0.09; h.set(p.x * h.face > 0.5 ? 'run' : 'idle'); }
      return;
    }
    if (st === 'scoop') { h.frame = h.t < 0.14 ? HX.crouch : HX.rise; if (h.t > 0.24) h.set('idle'); return; }
    if (st === 'slide') {
      // like a fighting-game slide: a quick drop, then a low feet-first slide under their swings that trips anyone
      // in the way, easing to a stop, then a short get-up where she's open
      const DROP = 0.07, END = 0.4, T = 0.56, own = h.atlas.frames.length > HX6.slide[4];
      h.z = 0; h.mirror = false;
      if (own) h.frame = HX6.slide[h.t < DROP ? 0 : h.t < 0.16 ? 1 : h.t < 0.33 ? 2 : h.t < END ? 3 : 4];
      else { h.frame = h.t < DROP ? HX.crouch : h.t < END ? (h.h2 ? HX2.air : d.fr.jumpAtk) : HX.rise; h.mirror = h.t >= DROP && h.t < END && h.h2; }
      const u = Math.min(1, Math.max(0, (h.t - DROP) / (END - DROP)));
      const sp = h.t < DROP ? d.speed * 1.2 : h.t < END ? d.speed * 3.3 * (1 - u * u) : 0;
      this.tryMove(h, h.face * sp * dt, 0);
      if (h.t >= DROP && h.t < END) { h.dustT -= dt; if (h.dustT <= 0) { h.dustT = 0.03; this.puff(h.x + h.face * 34, h.y, 0.9); } }
      if (h.t >= DROP && h.t < END - 0.04) { const n = this.heroStrike(h, SLIDE_HIT, false); if (n) { sfx.play('hitHeavy'); this.callout(h, 'SLIDE KICK!'); } }
      if (h.t > T) h.set('idle');
      return;
    }
    if (st === 'lariat') {
      // shoulder barge: head down, leaning into it, a few heavy strides that plough into anyone in the way and flatten them
      const T = LARIAT_HIT.dur, k = Math.max(0, 1 - h.t / T);
      h.frame = h.t < 0.06 ? HX.crouch : h.t < T - 0.12 ? (h.h2 ? HX2.dash : d.fr.walk[1]) : d.fr.idle;
      this.tryMove(h, h.face * d.speed * 3.3 * (0.3 + 0.7 * k) * dt, 0);
      h.dustT -= dt; if (h.dustT <= 0) { h.dustT = 0.045; this.puff(h.x - h.face * 18, h.y, 0.8); }
      if (h.t > 0.06 && h.t < T - 0.12) { const n = this.heroStrike(h, LARIAT_HIT, false);
        if (n) { sfx.play('slam'); this.quake = Math.max(this.quake, 6); this.callout(h, 'SHOULDER BARGE!'); } }
      if (h.t > T) h.set('idle');
      return;
    }
    if (st === 'gbreak') {
      // the wind-up: rooted, shaking and flashing so everyone can see it coming; then one unblockable blow
      if (h.t < GB_WIND) { h.frame = HX.wind.fin; if (h.t - dt <= 0) sfx.play('special'); return; }
      h.frame = h.h2 ? HX2.dashAtk : d.combo[d.combo.length - 1].f;
      if (!h.landed) {
        h.landed = true; this.tryMove(h, h.face * 34, 0); sfx.play('whoosh'); this.smear(h, 'fin', GB_REACH);
        for (const e of this.enemies) {
          if (h.hitIds.has(e.id) || (!this.hittable(e) && e.state !== 'block')) continue;
          const dx = (e.x - h.x) * h.face; if (dx < -30 || dx > GB_REACH + 30 || Math.abs(e.y - h.y) > 40 || e.z > 70) continue;
          h.hitIds.add(e.id); this.guardBreak(e, h);
        }
      }
      if (h.t > GB_T) h.set('idle');
      return;
    }
    if (st === 'dashatk') {
      h.frame = h.h2 ? HX2.dashAtk : d.fr.jumpAtk;
      const k = Math.max(0, 1 - h.t / 0.44);
      this.tryMove(h, h.face * d.speed * 2.6 * k * dt, 0);
      if (d.id === 'kat') h.z = Math.sin(Math.min(1, h.t / 0.44) * Math.PI) * 40;
      if (h.t < 0.32) this.heroStrike(h, DASH_HIT[d.id], false);
      if (h.t > 0.46) { h.z = 0; h.set('land'); }
      return;
    }
    if (st === 'back') {
      h.frame = h.h2 ? HX2.back : d.combo[d.combo.length - 1].f;
      if (!h.landed && h.t >= BACK_HIT.at) { h.landed = true; this.smear(h, 'back', BACK_HIT.reach); h.face = -h.face; const n = this.heroStrike(h, BACK_HIT, false); h.face = -h.face; if (!n) sfx.play('swing'); }
      if (h.t > BACK_HIT.dur) h.set('idle');
      return;
    }
    if (st === 'wswing') {
      const w = h.weapon ? WEAPONS[h.weapon] : null; if (!w) { h.set('idle'); return; }
      // swings alternate: an overhead chop, then a flat backhand swing
      const bat = h.weapon === 'bat', side = !bat && h.wstep % 2 === 1;
      const fin = d.combo[d.combo.length - 1].f;
      if (bat) {
        // the bat: raised high overhead, then chopped down onto the opponent with a step into it
        h.frame = !h.hx ? fin : h.t < w.at - 0.03 ? HX.lift : h.t < w.at + 0.18 ? HX.release : HX.rec.fin;
        if (h.t < w.at - 0.05) this.tryMove(h, -h.face * 50 * dt, 0); else if (h.t < w.at + 0.05) this.tryMove(h, h.face * 220 * dt, 0);
      } else {
        h.frame = !h.hx ? fin : side ? (h.t < w.at ? d.fr.idle : d.combo[0].f) : (h.t < w.at ? HX.lift : HX.release);
        if (side && h.t < w.at) this.tryMove(h, -h.face * 40 * dt, 0); else if (h.t < w.at + 0.06) this.tryMove(h, h.face * 120 * dt, 0);
      }
      if (!h.landed && h.t >= w.at) {
        h.landed = true; if (!bat) this.smear(h, 'w_' + h.weapon, w.reach);
        const n = this.heroStrike(h, { f: 0, dur: w.dur, at: w.at, reach: w.reach * (side ? 1.08 : 1), dmg: w.dmg, low: side, kd: h.wuses % 3 === 1 || bat || (side && h.wstep % 4 === 3), push: bat ? 120 : side ? 90 : 60, lift: bat ? 200 : side ? 220 : 300 }, false);
        if (n && bat) {
          // WHACK: a wooden crack on top of the hit, a longer freeze, the screen jolts
          sfx.play('wood'); sfx.play('hitHeavy'); this.hitstop = Math.max(this.hitstop, 0.12); this.quake = Math.max(this.quake, 7);
          this.fx.push({ kind: 'text', x: h.x + h.face * w.reach * 0.75, y: h.y, z: h.height * 0.95, vx: h.face * 40, vy: 0, vz: 90, t: 0, life: 0.7, s: 1.3, text: 'WHACK!', c: '#ffe14a' });
        }
        if (n) { if (!bat) sfx.play('pipe'); h.wuses--; if (h.wuses <= 0) this.breakWeapon(h); } else sfx.play('swing');
      }
      if (p.attackP && h.t > w.at) h.buffered = true;
      if (h.t >= w.dur) { if (h.buffered && h.weapon) this.weaponAttack(h); else h.set('idle'); }
      return;
    }
    if (st === 'wthrow') {
      h.frame = h.hx ? (h.t < 0.12 ? HX.lift : HX.release) : d.fr.throw;
      if (!h.landed && h.t >= 0.12) { h.landed = true; const hp = this.handPos(h, h.frame); this.shots.push({ kind: 'knife', x: h.x + h.face * hp[0], y: h.y, z: -hp[1], vx: h.face * 950, vy: 0, vz: 0, t: 0, rot: 0, by: h, gone: false }); h.weapon = null; sfx.play('knife'); this.smear(h, 'w_knife', 90); }
      if (h.t > 0.32) h.set('idle');
      return;
    }
    if (st === 'grabbed') {
      const e = h.grabbedBy; h.frame = h.hx ? HX.hurtHigh : d.fr.hurt;
      if (!e || e.gone || (e.state !== 'hold' && e.state !== 'bgrab')) { h.grabbedBy = null; h.z = 0; h.set('idle'); return; }
      if (p.leftP || p.rightP || p.attackP || p.jumpP || p.upP || p.downP || p.specialP) { h.escape++; h.shake = 0.12; }
      if (h.cpu && Math.random() < 0.12) h.escape++;
      if (e.state === 'bgrab') { if (h.escape >= 9) this.bossBreak(e, h); return; }
      if (h.escape >= 7 || h.t > 2.6) this.releaseHold(e, true);
      return;
    }
    if (st === 'super') { this.updateSuper(h, dt); return; }
    if (st === 'team') { this.updateTeam(h, dt); return; }
    if (st === 'wall') { h.frame = h.h2 ? HX2.wall : d.fr.jump; h.vz -= GRAV * 0.5 * dt; h.z += h.vz * dt; this.tryMove(h, h.vx * dt, 0); if (h.t > 0.14) h.state = 'jump'; return; }
    if (st === 'airdash') {
      h.frame = h.h2 ? HX2.air : d.fr.jumpAtk; h.vz -= GRAV * 0.25 * dt; h.z = Math.max(4, h.z + h.vz * dt);
      this.tryMove(h, h.vx * dt, 0); this.heroStrike(h, AIR_HIT, true);
      if (h.t > 0.3) { h.state = 'jump'; h.vx *= 0.4; }
      return;
    }
    if (st === 'jump' || st === 'jumpatk') {
      h.vz -= GRAV * dt; h.z += h.vz * dt;
      this.tryMove(h, h.vx * dt, p.y * d.speedY * 0.5 * dt);
      // Kat: wall kick off a wall / screen edge, or an air dash
      if (d.id === 'kat' && p.jumpP && h.z > 20) {
        const wallSide = h.x < this.cam.x + 44 ? -1 : h.x > this.cam.x + VW - 44 ? 1 : !this.walkable(h.x + 34, h.y) ? 1 : !this.walkable(h.x - 34, h.y) ? -1 : 0;
        if (wallSide && h.walls < 2) { h.face = -wallSide; h.vx = -wallSide * d.jumpVX * 1.7; h.vz = d.jumpV * 0.8; h.set('wall'); h.hitIds.clear(); h.walls++; this.puff(h.x + wallSide * 20, h.y, 0.8); sfx.play('jump'); return; }
        if (!h.airDashed) { h.airDashed = true; if (p.x) h.face = Math.sign(p.x); h.vx = h.face * 640; h.vz = Math.max(h.vz, 140); h.set('airdash'); h.hitIds.clear(); sfx.play('dash'); return; }
      }
      if (st === 'jump') { h.frame = d.fr.jump; if (p.attackP) { h.set('jumpatk'); h.state = 'jumpatk'; sfx.play('swing'); this.smear(h, 'air', d.jumpAtk.reach); } }
      else { h.frame = d.fr.jumpAtk; this.heroStrike(h, d.jumpAtk, true); }
      if (h.z <= 0) { h.z = 0; h.vz = 0; h.set('land'); this.puff(h.x - 12, h.y); this.puff(h.x + 12, h.y); }
      return;
    }
    if (st === 'land') {
      h.frame = h.hx ? HX.crouch : d.fr.idle;
      if (h.t > 0.12) h.set('idle');
      else if (h.t > 0.05 && (p.attackP || p.specialP || p.jumpP)) { h.set('idle'); this.updateHero(h, 0); }
      return;
    }
    if (st === 'special') {
      h.frame = d.fr.special; h.invuln = Math.max(h.invuln, 0.05);
      if (d.id === 'brick') h.face = Math.floor(h.t * 14) % 2 ? 1 : -1;
      if (d.id === 'kat') { h.z = Math.sin(Math.min(1, h.t / d.special.dur) * Math.PI) * 120; }
      if (h.t > 0.08 && !h.landed) { h.landed = true; this.specialHit(h); }
      if (h.t > d.special.dur * 0.55 && h.hitIds.size === 0 && !h.buffered) { h.buffered = true; this.specialHit(h); }
      if (h.t >= d.special.dur) { h.z = 0; h.set('idle'); }
      return;
    }
    if (st === 'grab') {
      const e = h.held;
      if (!e || e.gone || e.state !== 'held') { h.held = null; h.set('idle'); return; }
      const holdF = h.hx && h.t > 0.1 ? HX.hold : d.fr.grab;
      // Brick: two jabs to the face while holding on; Kat: two knees
      const hitF = d.id === 'brick' ? d.combo[0].f : d.fr.grabAtk;
      h.frame = h.t < 0.06 ? d.fr.grab : (h.grabHits > 0 && h.t - h.contactT < 0.22 ? hitF : holdF);
      e.x = h.x + h.face * 58; e.y = h.y - 1; e.face = -h.face;   // just behind the hero, so the knees and jabs show in front
      if (p.attackP) {
        const dir = p.x ? Math.sign(p.x) : 0;
        // grab and throw straight away (ATTACK + a direction): hurled into the rest of the gang
        if (dir !== 0) { this.throwEnemy(h, e, dir); return; }
        // the third press finishes it: Brick's suplex, Kat's spinning kick
        if (h.grabHits >= 2) { if (d.id === 'brick') { h.set('suplex'); sfx.play('grab'); } else { h.set('gkick'); h.turnT = 0.09; sfx.play('swing'); } h.landed = false; return; }
        h.grabHits++; h.contactT = h.t;
        this.damage(e, d.grabAtk.dmg, h, false, 0, 0); if (e.hp > 0 && e.state === 'held') e.heldT = Math.max(0, e.heldT - 0.3);
        if (d.id === 'brick') sfx.say(this.vo(h, 'atk1'));
        if (e.hp <= 0) { h.held = null; h.set('idle'); }
      }
      // JUMP: Brick back suplex / Kat scissor takedown; SPECIAL: Brick giant swing
      if (p.jumpP) { if (d.id === 'brick') { h.set('suplex'); sfx.play('grab'); } else { h.set('scissor'); sfx.play('jump'); } h.landed = false; return; }
      if (p.specialP && d.id === 'brick') { h.set('gswing'); h.spinA = h.face > 0 ? 0 : Math.PI; h.spinSnd = 0; h.hitIds.clear(); e.heldT = 0; this.speak(h, this.vo(h, 'throw'), 2); return; }
      if (h.t - (h.grabHits ? h.contactT : 0) > 2.4) { e.set('idle'); e.holder = null; h.held = null; h.set('idle'); }
      return;
    }
    if (st === 'suplex' || st === 'scissor' || st === 'gswing' || st === 'gkick' || st === 'toss') { this.updateGrabMove(h, dt); return; }
    if (st === 'launch' || st === 'sweep' || st === 'charge') { this.updateMove(h, dt); return; }
    if (st === 'stomp') { this.updateStomp(h, dt); return; }
    if (st === 'hop') {
      const T = 0.26; h.frame = h.t < T * 0.7 ? d.fr.jump : h.hx ? HX.crouch : d.fr.idle; h.z = Math.max(0, Math.sin(Math.min(1, h.t / T) * Math.PI) * 26);
      this.tryMove(h, h.vx * dt * Math.max(0, 1 - h.t / T), 0);
      if (h.t >= T) { h.z = 0; h.vx = 0; h.set('land'); this.puff(h.x - 10, h.y, 0.6); this.puff(h.x + 10, h.y, 0.6); }
      return;
    }
    if (st === 'taunt') { h.frame = this.cheerFrame(h, h.t); if (h.t > 0.85) h.set('idle'); return; }
    if (st === 'pickup') { h.frame = h.t < 0.12 ? HX.knee : h.t < 0.24 ? HX.rise : d.fr.idle; if (h.t > 0.3) { h.set('idle'); this.fx.push({ kind: 'glint', x: h.x + h.face * 40, y: h.y, z: h.height * 0.9, vx: 0, vy: 0, vz: 0, t: 0, life: 0.25, s: 1, f: h.face }); } return; }
    if (st === 'throw') { h.frame = !h.hx ? d.fr.throw : h.t < 0.1 ? HX.lift : h.t < 0.3 ? HX.release : d.fr.throw; if (h.t > 0.42) h.set('idle'); return; }
    if (st === 'hurt') { h.frame = h.hx ? (h.hitLow ? HX.hurtLow : HX.hurtHigh) : d.fr.hurt; this.slide(h, dt, 9); if (h.t > 0.32) h.set('idle'); return; }
    if (st === 'fall') {
      h.frame = h.hx ? HX.tumble : d.fr.hurt; h.vz -= GRAV * dt; h.z += h.vz * dt; this.tryMove(h, h.vx * dt, 0);
      if (h.z <= 0) this.groundHit(h, false);
      return;
    }
    if (st === 'bounce') {
      h.frame = h.hx ? HX.bounce : d.fr.down; h.vz -= GRAV * dt; h.z += h.vz * dt; this.tryMove(h, h.vx * dt, 0);
      if (h.z <= 0) { h.z = 0; h.vz = 0; h.set('down'); this.puff(h.x, h.y, 1.2); }
      return;
    }
    if (st === 'down') {
      h.frame = d.fr.down; this.slide(h, dt, 6);
      if (h.t > (h.hx ? 0.6 : 0.85)) {
        if (h.hp <= 0) { h.set('dead'); }
        else if (h.hx) { h.set('getup'); h.invuln = 1.4; }
        else { h.set('idle'); h.invuln = 1.2; }
      }
      return;
    }
    if (st === 'getup') { h.frame = h.t < 0.18 ? HX.knee : HX.rise; if (h.t > 0.34) h.set('idle'); return; }
    if (st === 'dead') {
      h.frame = d.fr.down;
      if (h.t > 1.2) {
        if (h.lives > 0) { h.lives--; this.respawn(h); }
        else { h.out = true; const c = diffK().cont; h.continueT = c < 0 || this.continues < c ? 9.99 : 0; this.onEvent('heroOut', h); }
      }
    }
  }
  respawn(h: Hero) {
    h.hp = h.maxHp; h.set('respawn'); h.z = 420; h.vz = 0; h.invuln = 3;
    h.x = clamp(this.cam.x + VW * (h.slot === 0 ? 0.35 : 0.55), this.cam.x + 60, this.cam.x + VW - 60);
    let tries = 0; while (!this.walkable(h.x, h.y) && tries++ < 60) { h.y += 6; if (h.y > this.room.h) h.y = this.cam.y + 300; }
    if (!this.walkable(h.x, h.y)) { const f = this.room.floors.find((r) => !r.ladder)!; h.x = (f.x0 + f.x1) / 2; h.y = (f.y0 + f.y1) / 2; }
    for (const e of this.enemies) if (Math.abs(e.x - h.x) < 160 && e.state !== 'dead') this.knock(e, Math.sign(e.x - h.x) || 1, 0, 200);
  }
  continueHero(h: Hero) { this.continues++; h.out = false; h.lives = Math.max(2, diffK().lives - 1); h.score = 0; h.continueT = 0; this.respawn(h); }

  grabbable(e: Enemy, h: Hero) {
    if (e.def.boss && !h.def.canGrabBoss) return false;
    if (e.def.boss && e.hp > e.maxHp * 0.5) return false;
    return (e.state === 'idle' || e.state === 'walk' || e.state === 'hurt' || e.state === 'hover' || e.state === 'block' || e.state === 'taunt' || e.state === 'dizzy') && e.z === 0 && !e.entering;
  }
  startGrab(h: Hero, e: Enemy) { h.held = e; e.holder = h; e.set('held'); e.heldT = 0; h.grabHits = 0; h.set('grab'); h.contactT = 0; sfx.play('grab'); }
  throwEnemy(h: Hero, e: Enemy, dir: number) {
    // v66: a real grapple and throw when the hero has the throw sheet (Brick's hip toss, Kat's shoulder throw)
    if (this.heroSheet(h, 'th', 7) >= 0) { h.face = dir; h.set('toss'); h.landed = false; e.hRot = 0; e.heldT = 0; sfx.play('grab'); return; }
    this.releaseThrow(h, e, dir);
  }
  releaseThrow(h: Hero, e: Enemy, dir: number, keep = false) {
    h.face = dir; if (!keep) h.set('throw'); h.held = null; e.holder = null;
    e.set('thrown'); e.rot0 = keep ? e.hRot : 0; e.hRot = 0; e.x = h.x + dir * 20; e.vx = dir * 560; e.vz = 470; e.z = 20; e.thrownBy = h; e.hitIds.clear(); e.face = -dir; e.vy = 0;
    // aim along the floor at the nearest thug on that side, so the body crashes into him
    const T = 2 * e.vz / GRAV, tgt = this.enemies.filter((o) => o !== e && this.hittable(o) && (o.x - h.x) * dir > 40 && (o.x - h.x) * dir < 560 * T + 60).sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0];
    if (tgt) { const tt = Math.max(0.15, Math.abs(tgt.x - e.x) / 560); e.vy = clamp((tgt.y - e.y) / tt, -260, 260); }
    sfx.play('throw'); if (Math.random() < 0.6) this.speak(h, this.vo(h, 'throw')); this.onEvent('throw');
  }
  startCombo(h: Hero) {
    if (h.chainT <= 0) h.step = 0;
    h.step = Math.min(h.step, h.def.combo.length - 1);
    this.beginAttack(h);
  }
  // the hit chain ends: long chains pay a bonus and get a shout-out
  endCombo(h: Hero, broken = false) {
    const n = h.combo; h.combo = 0; h.comboT = 0;
    if (n >= 5 && !broken) { const b = n * 100; h.score += b; h.comboMsg = (n >= 20 ? 'INSANE! ' : n >= 12 ? 'AWESOME! ' : n >= 8 ? 'GREAT! ' : 'NICE! ') + '+' + b; h.comboMsgT = 1.6; }
  }
  beginAttack(h: Hero) { const big = h.def.id === 'brick'; if (Math.random() < (h.step >= h.def.combo.length - 1 ? (big ? 0.9 : 0.7) : big ? 0.4 : 0.15)) sfx.say(this.vo(h, 'atk' + Math.min(3, h.step + 1)));
    h.set('attack'); h.landed = false; h.buffered = false; h.hitIds.clear(); h.chainT = 0; }
  startDash(h: Hero, p: Pad) {
    let dx = p.x, dy = p.y; if (!dx && !dy) dx = h.face;
    const m = Math.hypot(dx, dy) || 1; h.dvx = dx / m; h.dvy = dy / m; if (dx) h.face = dx > 0 ? 1 : -1;
    h.set('dash'); h.invuln = Math.max(h.invuln, 0.16); h.dustT = 0; sfx.play('dash'); this.puff(h.x, h.y, 1);
  }
  startDashMove(h: Hero) {
    h.hitIds.clear(); h.landed = false; h.dustT = 0; sfx.play('dash'); sfx.say(this.vo(h, 'atk3'));
    if (h.def.id === 'kat') { h.set('slide'); h.invuln = Math.max(h.invuln, 0.36); sfx.play('skid'); } else h.set('lariat');
  }
  startGuardBreak(h: Hero) {
    if (h.gbT > 0) return;
    h.set('gbreak'); h.landed = false; h.hitIds.clear(); h.spBuf = 0; h.gbT = 1.1; h.chargeT = 0; h.charged = false; h.noCharge = true;
  }
  guardBreak(e: Enemy, h: Hero) {
    this.gbHit = true; const was = e.state;
    this.damage(e, e.elite || e.def.boss ? 10 : 8, h, false, 16, 0);
    this.gbHit = false;
    if (e.hp <= 0 || e.state === 'fall' || e.state === 'bossdie') return;
    e.atk = null; e.armourDmg = 0; e.stun = 0; e.set('dizzy'); e.t = e.def.boss ? 0.1 : -0.5; e.vx = h.face * 120; e.guardOff = 4;
    if (e.holdHero) this.releaseHold(e, false);
    this.callout(h, was === 'block' ? 'GUARD BROKEN!' : 'GUARD BREAK!'); h.score += 200;
    sfx.play('block'); sfx.play('hitHeavy'); this.quake = Math.max(this.quake, 7); this.hitstop = Math.max(this.hitstop, 0.18);
    for (let i = 0; i < 7; i++) this.fx.push({ kind: 'spark', x: e.x - h.face * 10, y: e.y, z: e.height * 0.62, vx: rnd(-140, 140), vy: 0, vz: rnd(-60, 160), t: 0, life: 0.35, s: rnd(0.5, 0.9), c: '#ffd23a', rot: rnd(0, 6), w: 'hit' });
  }
  heroJump(h: Hero, vx: number) { h.set('jump'); h.vz = h.def.jumpV; h.vx = vx; h.hitIds.clear(); h.landed = false; h.airDashed = false; h.walls = 0; sfx.play('jump'); }
  startBack(h: Hero) { h.set('back'); h.landed = false; h.hitIds.clear(); sfx.play('swing'); }
  // ---- weapons ----
  grabWeapon(h: Hero) {
    const it = this.items.find((i) => WEAPONS[i.type] && !i.gone && i.z < 10 && Math.abs(i.x - h.x) < 52 && Math.abs(i.y - h.y) < 24);
    if (!it) return false;
    if (h.weapon) this.dropWeapon(h);
    it.gone = true; h.weapon = it.type; h.wuses = WEAPONS[it.type].uses; h.wstep = 0; h.set(h.hx ? 'pickup' : 'land'); sfx.play('pickup');
    this.callout(h, WEAPONS[it.type].label);
    return true;
  }
  weaponAttack(h: Hero) { if (h.state === 'wswing') h.wstep++; else h.wstep = 0; h.set(h.weapon === 'knife' ? 'wthrow' : 'wswing'); h.landed = false; h.buffered = false; h.hitIds.clear(); if (Math.random() < 0.4) sfx.say(this.vo(h, 'atk2')); }
  dropWeapon(h: Hero) {
    if (!h.weapon) return;
    const it = new Item(h.weapon); it.x = h.x; it.y = h.y; it.z = 40; it.vz = 320; it.life = 12; it.atlas = ART.atlas.props; this.items.push(it); h.weapon = null;
  }
  breakWeapon(h: Hero) {
    for (let i = 0; i < 7; i++) this.fx.push({ kind: 'shard', x: h.x + h.face * 50, y: h.y, z: h.height * 0.5, vx: rnd(-200, 200), vy: rnd(-20, 20), vz: rnd(150, 420), t: 0, life: 0.8, s: rnd(4, 9), c: h.weapon === 'bat' ? '#b07a3a' : '#9aa2b0', rot: rnd(0, 6) });
    this.callout(h, 'BROKEN!');
    h.weapon = null; sfx.play('crash');
  }
  // ---- extra moves ----
  startMove(h: Hero, kind: 'launch' | 'sweep' | 'charge') {
    h.set(kind); h.landed = false; h.buffered = false; h.hitIds.clear(); h.chainT = 0; h.chargeT = 0;
    if (kind === 'charge') { sfx.say(this.vo(h, 'atk3')); this.fx.push({ kind: 'ring', x: h.x, y: h.y, z: h.height * 0.55, vx: 0, vy: 0, vz: 0, t: 0, life: 0.3, s: 140, c: '#ffffff' }); }
    else if (Math.random() < 0.5) sfx.say(this.vo(h, 'atk2'));
  }
  updateMove(h: Hero, dt: number) {
    const d = h.def, st = h.state, hit = MOVES[st];
    const kat = d.id === 'kat';
    const wind = st === 'launch' ? HX.crouch : st === 'sweep' ? (kat ? HX.crouch : HX.rise) : HX.wind.fin;
    const strike = st === 'launch' ? (kat ? d.fr.special : 6) : st === 'sweep' ? (kat ? (h.h2 ? HX2.wall : d.fr.jumpAtk) : HX.crouch) : d.combo[d.combo.length - 1].f;
    h.frame = !h.hx ? d.combo[d.combo.length - 1].f : h.t < hit.at ? wind : strike;
    if (st === 'charge') { const T = hit.at + 0.1; if (h.t < T) this.tryMove(h, h.face * 620 * Math.max(0, 1 - h.t / T) * (h.t < hit.at * 0.5 ? 0.2 : 1) * dt, 0); }
    const p = h.pad;
    if (st === 'launch' && h.landed && h.t > hit.at + 0.12 && p.attackP) { h.z = 0; h.step = 0; this.beginAttack(h); return; }
    if (st === 'launch' && h.t >= hit.at && h.t < hit.at + 0.2) h.z = Math.sin((h.t - hit.at) / 0.2 * Math.PI) * (kat ? 26 : 12);
    else h.z = 0;
    if (!h.landed && h.t >= hit.at) {
      h.landed = true; this.smear(h, st === 'sweep' ? 'kick' : 'fin', hit.reach);
      const n = this.heroStrike(h, hit, false);
      if (!n) sfx.play('swing');
      else if (st === 'charge') { this.quake = Math.max(this.quake, 10); this.hitstop = Math.max(this.hitstop, 0.14); this.fx.push({ kind: 'text', x: h.x + h.face * 80, y: h.y, z: h.height + 10, vx: 0, vy: 0, vz: 60, t: 0, life: 0.9, s: 1, text: 'POWER!', c: '#ffb03a' }); }
      else if (st === 'launch') this.callout(h, 'LAUNCH!');
    }
    if (h.t >= hit.dur) { h.z = 0; h.set('idle'); }
  }
  // a thug lying on the floor right in front of (or under) you
  stompTarget(h: Hero) {
    return this.enemies.find((e) => e.state === 'down' && e.hp > 0 && e.stomps < 2 && e.invuln <= 0 && Math.abs(e.y - h.y) < 28 && (e.x - h.x) * h.face > -40 && (e.x - h.x) * h.face < 110) || null;
  }
  updateStomp(h: Hero, dt: number) {
    const d = h.def, e = h.stompOn, T = 0.26;
    if (h.t < T) {
      h.frame = d.fr.jump; h.z = Math.sin(h.t / T * Math.PI) * 46;
      if (e) { const tx = e.x - h.face * 8; this.tryMove(h, clamp((tx - h.x) * 10 * dt, -12, 12), clamp((e.y + 1 - h.y) * 10 * dt, -6, 6)); }
      return;
    }
    h.z = 0; h.frame = h.hx ? HX.crouch : d.fr.idle;
    if (!h.landed) {
      h.landed = true; this.dust(h.x, h.y, 5); this.quake = Math.max(this.quake, 5); sfx.play('thud');
      if (e && e.state === 'down' && e.hp > 0 && Math.abs(e.x - h.x) < 70 && Math.abs(e.y - h.y) < 30) {
        e.stomps++; this.damage(e, d.id === 'brick' ? 9 : 7, h, true, 4, 170, true);
        this.callout(h, 'STOMP!');
      }
      h.stompOn = null;
    }
    if (h.t > T + 0.2) h.set('idle');
  }
  // TAUNT: strike a pose and shout; fills HEAT (once every few seconds) but makes the thugs rush you
  startTaunt(h: Hero) {
    h.set('taunt'); this.speak(h, this.vo(h, 'taunt'), 2);
    const near = this.enemies.filter((e) => e.hp > 0 && !e.gone && Math.abs(e.x - h.x) < 600);
    if (h.tauntCool <= 0 && near.length) {
      h.tauntCool = 5; this.addHeat(h, 25); h.score += 100;
      this.callout(h, '+HEAT');
      for (const e of near) { e.cool = Math.min(e.cool, rnd(0.05, 0.35)); e.token = null; }
    }
  }
  // grab moves: Brick's back suplex and giant swing, Kat's scissor takedown
  updateGrabMove(h: Hero, dt: number) {
    const d = h.def, e = h.held, st = h.state;
    const drop = () => { h.held = null; if (e) e.holder = null; };
    const fling = (vx: number, vz: number, z: number, slam: number) => {
      if (!e) return; drop(); e.set('thrown'); e.rot0 = e.hRot; e.hRot = 0; e.vx = vx; e.vz = vz; e.z = z; e.thrownBy = h; e.hitIds.clear(); e.slam = slam; e.face = -Math.sign(vx) || 1; sfx.play('throw');
    };
    // v66 drawn throws: the thug is hauled along a path of key poses (x ahead of the hero, height, tilt) between the hero's frames
    const TH = this.heroSheet(h, 'th', 7) >= 0, f = h.face;
    const haul = (keys: number[][], t: number, behind = false) => {
      if (!e) return; let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
      const a = keys[i], b = keys[i + 1], k = clamp((t - a[0]) / Math.max(0.001, b[0] - a[0]), 0, 1), q = k * k * (3 - 2 * k);
      e.x = h.x + f * (a[1] + (b[1] - a[1]) * q); e.z = a[2] + (b[2] - a[2]) * q; e.hRot = -f * (a[3] + (b[3] - a[3]) * q); e.y = h.y + (behind ? -1 : 1); e.face = -f; e.heldT = 0;
    };
    const slamFx = (x: number, big: number) => { this.quake = Math.max(this.quake, big); this.hitstop = Math.max(this.hitstop, 0.08); sfx.play('hitHeavy'); this.puff(x - 16, h.y, 1); this.puff(x + 16, h.y, 1); };
    if (TH && st === 'toss') {
      // Brick's hip toss / Kat's shoulder throw: grip, load them onto the back, heave over the top, slam them out in front
      const brick = d.id === 'brick', H = brick ? 1 : 0.75, T1 = 0.1, T2 = 0.22, T3 = 0.34;
      h.invuln = Math.max(h.invuln, 0.1);
      if (h.t < T3) {
        if (!e || e.state !== 'held') { drop(); h.set('idle'); return; }
        h.frame = this.heroSheet(h, 'th', h.t < T1 ? 0 : h.t < T2 ? 1 : 2);
        haul([[0, 56, 0, 0], [T1, 50, 4, -0.1], [T2, -10, 84 * H, -1.5], [T3, 40, 150 * H, -2.9]], h.t, h.t > T1 && h.t < T2);   // tilt < 0: head first over the shoulder
        if (h.t > T1 && !h.landed) { h.landed = true; sfx.play('swing'); this.puff(h.x, h.y, 0.7); }
        return;
      }
      if (e && e.state === 'held' && e.holder === h) {
        // let fly, aimed along the floor at the nearest thug ahead (Kat slams hers down short and hard)
        if (brick) { this.releaseThrow(h, e, f, true); e.z = 140; e.vz = 300; }
        else { this.releaseThrow(h, e, f, true); e.vx = f * 380; e.vz = 120; e.z = 70; e.slam = 9; e.vy = 0; slamFx(h.x + f * 60, 5); }
      }
      h.frame = this.heroSheet(h, 'th', 3);
      if (h.t > T3 + 0.28) h.set('idle');
      return;
    }
    if (TH && st === 'suplex') {
      // Brick: waist lock, lift, bridge right over and drive them into the floor behind, then back up off one knee
      h.invuln = Math.max(h.invuln, 0.1);
      const T1 = 0.12, T2 = 0.28, T3 = 0.44;
      if (h.t < T3) {
        if (!e || e.state !== 'held') { drop(); h.set('idle'); return; }
        h.frame = this.heroSheet(h, 'th', h.t < T1 ? 4 : h.t < T2 + 0.06 ? 5 : 6);
        haul([[0, 50, 0, 0], [T1, 44, 6, 0.05], [T2, 6, 124, 1.5], [T3, -128, 24, 3.0]], h.t);
        return;
      }
      if (!h.landed) { h.landed = true; if (e && e.state === 'held') { fling(-f * 80, 120, 20, 14); slamFx(e.x, 9); } if (Math.random() < 0.6) this.speak(h, this.vo(h, 'throw')); this.onEvent('throw'); this.callout(h, 'SUPLEX!'); }
      h.frame = this.heroSheet(h, 'th', h.t < T3 + 0.22 ? 6 : 7);
      if (h.t > T3 + 0.44) h.set('idle');
      return;
    }
    if (TH && st === 'scissor') {
      // Kat: leap, clamp the head between her legs, roll back and flip them over her onto their head, land on one knee
      h.invuln = Math.max(h.invuln, 0.1);
      const T1 = 0.12, T2 = 0.24, T3 = 0.42;
      if (h.t < T3) {
        if (!e || e.state !== 'held') { drop(); h.z = 0; h.set('idle'); return; }
        h.frame = this.heroSheet(h, 'th', h.t < T1 ? 4 : h.t < T2 ? 5 : 6);
        // up to his head height, legs locked round it, then she drops back onto her hands and he goes over the top
        h.z = h.t < T1 ? 125 * Math.sin(h.t / T1 * Math.PI / 2) : h.t < T2 ? 125 : 125 * (1 - ((h.t - T2) / (T3 - T2)) ** 2);
        haul([[0, 56, 0, 0], [T1, 62, 0, 0], [T2, 62, 6, 0.35], [(T2 + T3) / 2, 10, 70, 1.6], [T3, -56, 16, 3.0]], h.t, true);
        return;
      }
      h.z = 0;
      if (!h.landed) { h.landed = true; if (e && e.state === 'held') { fling(-f * 160, 160, 16, 9); slamFx(e.x, 7); } if (Math.random() < 0.6) this.speak(h, 'k_throw'); this.onEvent('throw'); this.callout(h, 'SCISSOR TAKEDOWN!'); }
      h.frame = this.heroSheet(h, 'th', 7);
      if (h.t > T3 + 0.32) h.set('idle');
      return;
    }
    if (st === 'suplex') {
      if (h.t < 0.2) {
        h.frame = h.hx ? HX.lift : d.fr.grab;
        if (!e || e.state !== 'held') { drop(); h.set('idle'); return; }
        const k = h.t / 0.2; e.x = h.x + h.face * (58 - 46 * k); e.y = h.y + 1; e.z = 150 * k; e.face = -h.face;
        return;
      }
      if (!h.landed) { h.landed = true; if (e) { e.x = h.x - h.face * 6; fling(-h.face * 330, 420, 170, 12); } if (Math.random() < 0.6) this.speak(h, this.vo(h, 'throw')); this.onEvent('throw'); }
      h.frame = h.hx ? HX.hurtHigh : d.fr.throw;
      if (h.t > 0.62) h.set('idle');
      return;
    }
    if (st === 'scissor') {
      const T = 0.16;
      if (h.t < T) {
        h.frame = d.fr.jump; h.z = 70 * h.t / T;
        if (!e || e.state !== 'held') { drop(); h.z = 0; h.set('idle'); return; }
        e.x = h.x + h.face * 50; e.y = h.y + 1;
        return;
      }
      if (!h.landed) { h.landed = true; if (e) fling(h.face * 250, 360, 60, 7); if (Math.random() < 0.6) this.speak(h, 'k_throw'); this.onEvent('throw'); }
      const k = Math.min(1, (h.t - T) / 0.3);
      h.frame = k < 1 ? (h.h2 ? HX2.wall : d.fr.jumpAtk) : HX.crouch; h.z = 70 * (1 - k) * (1 + k);
      if (k < 1) this.tryMove(h, h.face * 160 * dt, 0);
      if (h.t > T + 0.42) { h.z = 0; h.set('idle'); }
      return;
    }
    if (st === 'gkick') {
      // Kat lets go, spins on the spot and drives a back kick through them: they fly off and take out anyone behind
      if (h.t < 0.13) { h.frame = HX.wind.kick; h.mirror = false; if (!e || e.state !== 'held') { drop(); h.set('idle'); } else { e.x = h.x + h.face * 58; e.y = h.y - 1; } return; }
      h.frame = h.h2 ? HX2.back : d.fr.jumpAtk; h.mirror = !!h.h2;
      if (!h.landed) { h.landed = true; if (e) { this.damage(e, 9, h, false, 0, 0); if (e.hp > 0 || e.state === 'held') { e.state = 'held'; fling(h.face * 640, 300, 40, 6); } else drop(); }
        this.smear(h, 'kick', 110); sfx.play('hitHeavy'); this.quake = Math.max(this.quake, 6); this.hitstop = Math.max(this.hitstop, 0.12); this.callout(h, 'SPINNING KICK!'); if (Math.random() < 0.6) this.speak(h, 'k_throw'); this.onEvent('throw'); }
      if (h.t > 0.5) { h.mirror = false; h.set('idle'); }
      return;
    }
    // giant swing: spin round faster and faster, the thug's feet clip anyone close, then let go
    h.invuln = Math.max(h.invuln, 0.1);
    if (!e || e.state !== 'held') { drop(); h.set('idle'); return; }
    const w = 6 + 12 * Math.min(1, h.t / 0.9); h.spinA += w * dt;
    const c = Math.cos(h.spinA); h.face = c >= 0 ? 1 : -1; h.frame = h.hx ? HX.hold : d.fr.grab;
    e.x = h.x + c * 84; e.y = h.y + Math.sin(h.spinA) * 14; e.z = 22 + 10 * Math.min(1, h.t * 2); e.face = -h.face; e.heldT = 0;
    h.spinSnd -= dt; if (h.spinSnd <= 0) { h.spinSnd = Math.PI / w; sfx.play('swing'); this.puff(h.x, h.y, 0.8); }
    for (const o of this.enemies) if (o !== e && this.hittable(o) && !h.hitIds.has(o.id) && Math.abs(o.x - e.x) < 64 && Math.abs(o.y - e.y) < 34) { h.hitIds.add(o.id); this.damage(o, 12, h, true, 80, 330); }
    if (h.t > 1.35) { h.face = c >= 0 ? 1 : -1; e.x = h.x + h.face * 40; e.y = h.y; fling(h.face * 760, 380, 40, 8); h.set('throw'); h.t = 0.2; this.quake = Math.max(this.quake, 6); this.onEvent('throw'); }
  }
  // the front hand on this frame, from the feet (x forward, y up negative)
  handPos(a: Actor, frame: number): [number, number] {
    if (a instanceof Hero) { const t = HAND[a.def.id]?.[frame]; if (t) return t; return [22, -a.height * 0.58]; }
    return enemyHand(a.atlas, frame, a.height);
  }

  // ---- held from behind ----
  releaseHold(e: Enemy, escaped: boolean) {
    const h = e.holdHero; e.holdHero = null;
    if (h) { h.grabbedBy = null; if (h.state === 'grabbed') { h.set('idle'); h.invuln = 0.5; h.z = 0; } }
    if (e.state === 'hold' || e.state === 'bgrab') { if (escaped && h) { e.set('hurt'); e.vx = -h.face * 420; this.spark(e.x, e.y, e.height * 0.6, 0.8); sfx.play('hit'); } else e.set('idle'); }
    e.cool = 1.2;
  }
  // ---- heat: supers and team-ups ----
  addHeat(h: Hero, n: number) {
    if (h.state === 'super' || h.state === 'team') return;
    const was = h.heat; h.heat = Math.min(100, h.heat + n / 1.5);
    if (was < 100 && h.heat >= 100) { sfx.play('confirm'); this.fx.push({ kind: 'text', x: h.x, y: h.y, z: h.height + 30, vx: 0, vy: 0, vz: 50, t: 0, life: 1.4, s: 1, text: 'HEAT MAX!', c: '#ff7a20' }); }
  }
  teamMate(h: Hero) {
    return this.heroes.find((o) => o !== h && !o.out && o.def.id !== h.def.id && ['idle', 'walk', 'run', 'land'].includes(o.state) && Math.abs(o.x - h.x) < 190 && Math.abs(o.y - h.y) < 44);
  }
  startSuper(h: Hero) {
    h.heat = 0; h.set('super'); h.landed = false; h.hitIds.clear(); h.invuln = 2.2; h.superX = h.x; h.step = 0;
    this.freezeT = 0.6; this.superBy = h; sfx.play('special'); this.cutin = { a: h, t: 0, life: 0.75, name: h.def.id === 'kat' ? 'TIGER STORM!' : 'WRECKING BALL!' };
    this.speak(h, this.vo(h, 'super'), 3);
    this.onEvent('super', h);
  }
  updateSuper(h: Hero, dt: number) {
    const d = h.def; const T = h.t; h.invuln = Math.max(h.invuln, 0.2);
    const foes = () => this.enemies.filter((e) => this.hittable(e) || e.state === 'block' || e.state === 'hold');
    if (T < 0.6) { h.frame = h.h2 ? HX2.superc : d.fr.special; if (Math.random() < 0.6) this.puff(h.x + rnd(-50, 50), h.y, 0.7); return; }
    if (d.id === 'kat') {
      const pass = Math.floor((T - 0.6) / 0.26);
      if (pass < 3) {
        const u = ((T - 0.6) % 0.26) / 0.26; const dir = pass % 2 ? -1 : 1;
        const x0 = this.cam.x + 70, x1 = this.cam.x + VW - 70;
        h.face = dir; h.frame = h.h2 ? HX2.air : d.fr.jumpAtk; h.z = 46; h.x = dir > 0 ? x0 + (x1 - x0) * u : x1 - (x1 - x0) * u;
        if (h.step !== pass + 10) { h.step = pass + 10; h.hitIds.clear(); sfx.play('dash'); }
        for (const e of foes()) if (!h.hitIds.has(e.id) && Math.abs(e.x - h.x) < 80) { h.hitIds.add(e.id); this.damage(e, 11, h, pass === 2, 70, 380); }
        return;
      }
      h.z = 0; h.step = 0; if (h.x !== h.superX) { h.x = h.superX; this.puff(h.x, h.y, 1.2); }
      h.frame = h.h2 ? HX2.victory : d.fr.idle; if (T > 1.75) { h.set('idle'); h.invuln = 0.5; }
      return;
    }
    // Brick: leaps up, then slams down with a shockwave across the screen
    if (T < 1.0) { h.frame = d.fr.jump; h.z = Math.sin(((T - 0.6) / 0.4) * Math.PI / 2) * 240; return; }
    if (T < 1.12) { h.frame = h.h2 ? HX2.splash : d.fr.jumpAtk; h.z = Math.max(0, 240 * (1 - (T - 1.0) / 0.12)); return; }
    if (!h.landed) {
      h.landed = true; h.z = 0; this.quake = 18; sfx.play('slam'); this.dust(h.x, h.y, 16); this.slamFx(h.x, h.y, 2.2);
      [0.4, 0.55, 0.7].forEach((l, i) => this.fx.push({ kind: 'ring', x: h.x, y: h.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: l, s: 300 + i * 160, c: i % 2 ? '#ffffff' : d.colour }));
      for (const e of foes()) if (e.x > this.cam.x - 40 && e.x < this.cam.x + VW + 40) { if (e.state === 'hold') this.releaseHold(e, false); this.damage(e, 32, h, true, 90, 440); }
    }
    h.frame = h.h2 ? HX2.victory : d.fr.idle; if (T > 1.7) { h.set('idle'); h.invuln = 0.5; }
  }
  startTeam(h: Hero, m: Hero) {
    h.heat = Math.max(0, h.heat - 50);
    const kind = h.def.id === 'brick' ? 'launch' : 'drop';
    for (const a of [h, m]) { if (a.held) { a.held.set('idle'); a.held.holder = null; a.held = null; } a.set('team'); a.hitIds.clear(); a.landed = false; a.invuln = 1.6; a.vx = a.vz = 0; }
    h.team = { mate: m, kind }; m.team = { mate: h, kind };
    const lead = kind === 'launch' ? h : m; // Brick
    const kat = lead === h ? m : h; kat.face = lead.face = kind === 'launch' ? lead.face : kat.face;
    this.speak(h, this.vo(h, 'team'), 3); sfx.play('special');
    this.cutin = { a: kat, b: lead, t: 0, life: 0.65, name: kind === 'launch' ? 'TIGER LAUNCH!' : 'BRICK DROP!' }; this.freezeT = 0; this.hitstop = 0.3;
    this.onEvent('team', h);
  }
  updateTeam(h: Hero, dt: number) {
    const tm = h.team; const d = h.def;
    if (!tm || tm.mate.out) { h.team = null; h.z = 0; h.set('idle'); return; }
    const m = tm.mate;
    if (tm.kind === 'launch') {
      if (d.id === 'brick') { h.frame = h.t < 0.32 ? (h.hx ? HX.lift : d.fr.grab) : h.h2 ? HX2.heave : d.fr.throw; if (h.t > 0.65) { h.team = null; h.set('idle'); } return; }
      // Kat is thrown like a missile
      if (h.t < 0.32) { const k = h.t / 0.32; h.face = m.face; h.x += ((m.x + m.face * 34) - h.x) * Math.min(1, dt * 14); h.y += (m.y + 1 - h.y) * Math.min(1, dt * 14); h.z = 90 * k; h.frame = d.fr.jump; return; }
      if (!h.landed) { h.landed = true; h.vx = h.face * 980; h.hitIds.clear(); sfx.play('dash'); }
      h.frame = h.h2 ? HX2.air : d.fr.jumpAtk; h.z = 70;
      const bx = h.x; this.tryMove(h, h.vx * dt, 0);
      for (const e of this.enemies) if ((this.hittable(e) || e.state === 'block' || e.state === 'hold') && !h.hitIds.has(e.id) && Math.abs(e.x - h.x) < 70 && Math.abs(e.y - h.y) < 34) { h.hitIds.add(e.id); if (e.state === 'hold') this.releaseHold(e, false); this.damage(e, 24, h, true, 90, 400); }
      if (h.t > 1.0 || Math.abs(h.x - bx) < Math.abs(h.vx * dt) * 0.4) { h.team = null; h.state = 'jump'; h.t = 0; h.vz = 200; h.vx = h.face * 120; h.airDashed = true; }
      return;
    }
    // drop: Kat boosts Brick high into the air, he comes down belly-first
    if (d.id === 'kat') { h.frame = h.h2 ? HX2.boost : d.fr.grab; if (h.t > 0.7) { h.team = null; h.set('idle'); } return; }
    if (h.t < 0.3) { h.face = m.face; h.frame = h.h2 ? HX2.dash : d.fr.walk[Math.floor(h.t * 20) % 4]; h.x += (m.x - m.face * 6 - h.x) * Math.min(1, dt * 12); h.y += (m.y + 1 - h.y) * Math.min(1, dt * 12); return; }
    if (!h.landed) { h.landed = true; h.vz = 1150; h.vx = h.face * 240; h.z = 10; sfx.play('jump'); this.puff(h.x, h.y, 1.4); }
    h.vz -= GRAV * dt; h.z += h.vz * dt; this.tryMove(h, h.vx * dt, 0);
    h.frame = h.vz > 0 ? d.fr.jump : h.h2 ? HX2.splash : d.fr.jumpAtk;
    if (h.z <= 0) {
      h.z = 0; h.vz = 0; this.quake = 16; sfx.play('slam'); this.dust(h.x, h.y, 14); this.slamFx(h.x, h.y, 1.8);
      [0.4, 0.6].forEach((l, i) => this.fx.push({ kind: 'ring', x: h.x, y: h.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: l, s: 260 + i * 150, c: i ? '#ffffff' : '#ffd070' }));
      for (const e of this.enemies) if ((this.hittable(e) || e.state === 'block' || e.state === 'hold') && Math.abs(e.x - h.x) < 240 && Math.abs(e.y - h.y) < 70) { if (e.state === 'hold') this.releaseHold(e, false); this.damage(e, 28, h, true, 90, 420); }
      h.team = null; h.set('land');
    }
  }
  speak(a: Actor | null, line: string, pri = 1) { sfx.say(line, pri); this.bubble(a, line); }
  bubble(a: Actor | null, line: string) {
    const txt = LINES[line];
    if (txt && a) { this.bubbles = this.bubbles.filter((b) => b.a !== a); this.bubbles.push({ a, text: txt, t: 0, life: 1.4 + txt.length * 0.03 }); }
  }
  startSpecial(h: Hero) {
    if (h.heat >= 100) { this.startSuper(h); return; }
    const mate = h.heat >= 50 ? this.teamMate(h) : undefined;
    if (mate) { this.startTeam(h, mate); return; }
    const c = h.def.special;
    h.set('special'); h.landed = false; h.buffered = false; h.hitIds.clear();
    h.hp = Math.max(1, h.hp - c.cost);
    sfx.play('special'); this.speak(h, this.vo(h, 'special'), 2);   // (no ring round the hero: Philip, 29 Nov)
    this.onEvent('special', h);
  }
  specialHit(h: Hero) {
    const c = h.def.special;
    for (const e of this.enemies) {
      if (h.hitIds.has(e.id) || !this.hittable(e)) continue;
      if (Math.abs(e.x - h.x) < c.radius * 1.15 && Math.abs(e.y - h.y) < 54) { h.hitIds.add(e.id); this.damage(e, c.dmg, h, true, 80, 380); }
    }
    for (const pr of this.props) if (!pr.wreck && Math.abs(pr.x - h.x) < c.radius + pr.half && Math.abs(pr.y - h.y) < 40) this.hitProp(pr, h, 3);
  }
  vo(h: Hero, line: string) {
    if (h.def.id === 'kat') return 'k_' + line;
    // Brick has three takes of his throw and taunt lines
    return 'b_' + line + ((line === 'throw' || line === 'taunt') ? ['', '2', '3'][Math.floor(Math.random() * 3)] : '');
  }
  hittable(e: Enemy) { return !e.gone && e.state !== 'intro' && e.state !== 'bossdie' && e.state !== 'flee' && e.state !== 'dead' && e.state !== 'down' && e.state !== 'fall' && e.state !== 'bounce' && e.state !== 'getup' && e.state !== 'thrown' && e.invuln <= 0 && !e.entering; }
  heroStrike(h: Hero, hit: Hit, air: boolean) {
    let n = 0;
    for (const e of this.enemies) {
      const jug = this.juggleable(e);
      if (h.hitIds.has(e.id) || (!this.hittable(e) && !jug) || e.state === 'held') continue;
      const dx = (e.x - h.x) * h.face;
      if (dx < -36 || dx > hit.reach * 1.2 + 24) continue;
      if (Math.abs(e.y - h.y) > 42) continue;
      if (!air && e.z > (jug ? 200 : 70)) continue;
      if (air && Math.abs(e.z - h.z) > 170) continue;
      h.hitIds.add(e.id);
      // 1. juggle: a thug still in the air can be hit again, each hit pops them up a little less
      if (jug) {
        n++; e.juggle++;
        this.damage(e, Math.max(3, Math.round(hit.dmg * 0.8)), h, true, 22, Math.max(240, (h.state === 'launch' ? 760 : 560) - e.juggle * 90), false);
        if (e.state === 'fall') e.vx = h.face * (h.state === 'attack' && h.def.combo[h.step]?.kd ? 260 : 70);
        if (e.juggle >= 2) { h.score += 100 * e.juggle; this.callout(h, 'JUGGLE x' + e.juggle); }
        continue;
      }
      if (this.tryBlock(e, h, hit)) continue;
      n++;
      // 3. counter: hit a thug while they wind up (or right as they swing) for a crushing blow
      if (e.state === 'wind' || (e.state === 'strike' && e.t < 0.06 && e.atk?.kind !== 'spin')) { this.counterHit(e, h, hit); continue; }
      this.damage(e, hit.dmg, h, !!hit.kd, hit.push || 0, hit.lift || 0, !!hit.low);
      if (h.state === 'launch' && e.state === 'fall') { e.vx = h.face * 40; e.juggle = 0; }
    }
    // a thrown molotov can be punched out of the air: it bursts harmlessly overhead instead of setting the floor alight
    for (const sh of this.shots) {
      if (sh.gone || sh.kind !== 'molotov' || sh.by instanceof Hero) continue;
      const dx = (sh.x - h.x) * h.face;
      if (dx < -30 || dx > hit.reach * 1.2 + 40 || Math.abs(sh.y - h.y) > 44 || sh.z < 20 || sh.z > 170) continue;
      sh.gone = true; n++; h.score += 300; this.addHeat(h, 6); this.callout(h, 'SWATTED!'); sfx.play('glass'); this.hitstop = Math.max(this.hitstop, 0.06);
      for (let i = 0; i < 8; i++) this.fx.push({ kind: 'shard', x: sh.x, y: sh.y, z: sh.z, vx: h.face * rnd(60, 260), vy: rnd(-30, 30), vz: rnd(60, 260), t: 0, life: 0.6, s: rnd(3, 6), c: '#8adf9a', rot: rnd(0, 6) });
      for (let i = 0; i < 6; i++) this.fx.push({ kind: 'flame', x: sh.x + rnd(-14, 14), y: sh.y, z: sh.z + rnd(-10, 10), vx: h.face * rnd(20, 90), vy: 0, vz: rnd(30, 90), t: 0, life: 0.3, s: rnd(4, 7) });
    }
    for (const pr of this.props) {
      if (h.hitIds.has(pr.id) || pr.wreck) continue;
      const dx = (pr.x - h.x) * h.face;
      if (dx > -24 - pr.half && dx < hit.reach * 1.2 + 30 + pr.half && Math.abs(pr.y - h.y) < (pr.big ? 46 : 40)) { h.hitIds.add(pr.id); this.hitProp(pr, h, hit.kd ? 2 : 1); n++; }
    }
    if (n) { h.chainT = 0; this.score(h, 0); rumble(h.device, hit.kd ? 0.8 : 0.4, hit.kd ? 160 : 70); }
    return n;
  }
  juggleable(e: Enemy) { return (e.state === 'fall' || e.state === 'bounce') && e.z > 10 && e.hp > 0 && !e.def.boss && e.juggle < 4 && e.invuln <= 0 && !e.gone; }
  counterHit(e: Enemy, h: Hero, hit: Hit) {
    const boss = !!e.def.boss;
    this.damage(e, Math.round(hit.dmg * 1.6) + 3, h, !boss || !!hit.kd, (hit.push || 20) + 40, Math.max(hit.lift || 0, 340), !!hit.low);
    if (boss && (e.state === 'wind' || e.state === 'strike')) { e.atk = null; e.set('hurt'); }
    this.hitstop = Math.max(this.hitstop, 0.16); this.addHeat(h, 8); h.score += 300; sfx.play('hitHeavy');
    this.callout(h, 'COUNTER!');
  }
  // 2. wall bounce: knocked hard into a wall or the edge of the fight, they bounce back into reach
  wallBounce(e: Enemy) {
    this.amb.jolt(e.x, this);
    const vx = e.vx; e.wallB = true; e.juggle = Math.max(0, e.juggle - 1);
    const x = e.x + Math.sign(vx) * 24;
    this.damage(e, 6, e.lastHitBy, true, 0, Math.max(360, e.vz)); e.vx = -vx * 0.5; e.face = Math.sign(vx) || 1;
    this.quake = Math.max(this.quake, 9); this.hitstop = Math.max(this.hitstop, 0.08); sfx.play('slam');
    for (let i = 0; i < 8; i++) this.fx.push({ kind: 'shard', x, y: e.y, z: e.z + e.height * 0.5, vx: -Math.sign(vx) * rnd(60, 240), vy: rnd(-20, 20), vz: rnd(100, 340), t: 0, life: 0.7, s: rnd(3, 6), c: i % 2 ? '#8a7a8a' : '#c8b8a8', rot: rnd(0, 6) });
    this.fx.push({ kind: 'ring', x, y: e.y, z: e.z + e.height * 0.5, vx: 0, vy: 0, vz: 0, t: 0, life: 0.25, s: 90, c: '#ffffff' });
    this.callout(e.lastHitBy, 'WALL BOUNCE!');
    if (e.lastHitBy) e.lastHitBy.score += 300;
  }
  // 7. dizzy: soak up enough damage quickly and a thug staggers about seeing stars, wide open to a free grab
  stunCap(e: Enemy) { return e.def.boss ? 80 : 20 + e.maxHp * 0.3; }
  startDizzy(e: Enemy) {
    e.set('dizzy'); e.stun = 0; e.dizzyCool = 7; e.atk = null; e.vx = 0;
    if (e.holdHero) this.releaseHold(e, false);
    this.callout(e.lastHitBy, 'DIZZY!');
    sfx.play('confirm');
  }
  // smarter thugs: a light hit to the front can be blocked (finishers, weapons, specials and grabs get through)
  tryBlock(e: Enemy, h: Hero, hit: Hit) {
    // elites block heavy blows and knockdowns too, from the front, until a guard break opens them up
    const elite = e.elite && e.guardOff <= 0 && !['slide', 'lariat', 'special', 'super', 'team', 'charge'].includes(h.state);
    if (e.face !== -h.face || (!elite && (!e.def.block || hit.kd || hit.dmg >= 12))) return false;
    if (e.state !== 'block') { if ((e.state !== 'idle' && e.state !== 'walk') || Math.random() > (elite ? 0.7 : e.def.block || 0)) return false; e.set('block'); }
    if (elite && ++e.guardN % 3 === 1) this.callout(h, 'GUARDED! ATTACK + SPECIAL');
    e.vx = h.face * 140; sfx.play('block');
    this.fx.push({ kind: 'spark', x: e.x + e.face * 30, y: e.y, z: e.height * 0.6, vx: 0, vy: 0, vz: 0, t: 0, life: 0.08, s: 0.8, c: '#8ad8ff', rot: rnd(0, 6), w: 'hit' });
    return true;
  }
  damage(e: Enemy | Hero, dmg: number, from: Hero | Enemy | null, kd: boolean, push: number, lift: number, low = false) {
    if (e.invuln > 0 || e.state === 'dead') return;
    if (e instanceof Enemy && e.def.boss && from instanceof Hero && e.hp > 0 && !this.gbHit && this.readMove(e, from)) return;
    if (e instanceof Hero && e.combo) this.endCombo(e, true);
    if (e instanceof Hero) { dmg = Math.max(1, Math.round(dmg * diffK().dmg * (from instanceof Enemy && from.elite ? 1.25 : 1))); if (this.god) dmg = 0; if (!e.cpu) this.dmgTaken += dmg; }
    if (e instanceof Enemy && this.godOneHit && from instanceof Hero && !e.dummy) dmg = Math.max(dmg, e.hp);
    const dir = from ? (Math.sign(e.x - from.x) || from.face) : 1;
    if (e instanceof Enemy) { if (e.hpTrail < e.hp) e.hpTrail = e.hp; e.trailWait = 0.4; }
    e.hp = Math.max(0, e.hp - dmg); e.shake = 0.18; e.flash = 0.09; e.flashN = -1; e.squash = 0.16; e.hitLow = low;
    // both fighters freeze for a few frames: 4-5 on a jab, 9 on a knockdown blow
    this.hitstop = Math.max(this.hitstop, kd ? 0.13 + Math.min(0.06, dmg * 0.003) : 0.05 + Math.min(0.06, dmg * 0.004));
    this.impact(e, dir, dmg, kd, from, low);
    sfx.hit(this.hitStyle(from), kd);
    if (e instanceof Enemy) {
      if (from instanceof Hero && from.def.id === 'brick' && !e.def.boss && this.time > from.cheerT && (e.hp <= 0 || from.combo + 1 === 5 || from.combo + 1 === 10) && Math.random() < 0.6) { from.cheerT = this.time + 7; this.speak(from, Math.random() < 0.5 ? 'b_like' : 'b_ooh', 2); }
      if (from instanceof Hero) { from.combo++; from.comboT = 1.4; from.comboPop = 0.2; from.comboBest = Math.max(from.comboBest, from.combo); from.foe = e; from.foeT = 3; from.score += dmg * 10; e.lastHitBy = from; this.addHeat(from, dmg * 1.15); }
      if (e.state === 'hold' || e.state === 'bgrab') this.releaseHold(e, false);
      e.hurtCount++; e.hurtWindow = 1.1; if (e.dizzyCool <= 0) e.stun += dmg;
      // jabs snap the head back, body blows fold them over, a finisher spins them round as they go down
      if (from instanceof Hero) { if (!low && !kd && dmg <= 8) e.snap = 0.18; else if (!kd && dmg >= 10) e.hitLow = true; if (kd && !e.def.boss && ++this.kdN % 10 === 0) e.spinFall = 0.42; }   // the spinning fall is a rare treat (Philip: about 1 in 10); normally they go over on their backs
      if (e.def.rage && !e.rage && e.hp > 0 && e.hp <= e.maxHp * 0.5) this.enrage(e);
      if (e.def.boss && !e.backup && e.hp > 0 && e.hp <= e.maxHp * 0.34) this.callBackup(e);
      if (e.def.boss && !e.last && e.hp > 0 && e.hp <= e.maxHp * 0.15) this.lastStand(e);
      if (e.def.boss) { const lv = e.hp <= e.maxHp * 0.33 ? 2 : e.hp <= e.maxHp * 0.66 ? 1 : 0; if (lv > e.scar) { e.scar = lv; this.bossTear(e, lv); } }
      if (e.def.boss && e.hp <= 0) this.bossKO(e, from);
      if (e.def.boss && e.hp <= 0) { if (e.def.id !== 'bulkhead') { setTimeout(() => this.onEvent('bossdown', e.def.id), 2500); this.pending = this.pending.filter((p) => p.wave !== e.wave); } this.koT = 2.2; this.koAt = { x: e.x, y: e.y - e.height * 0.5 }; this.slow = 0.3; this.slowT = 0.9; this.bossFall(e, dir); this.hitstop = 0.35; this.quake = 14; this.flashT = 0.25; this.fx.push({ kind: 'ring', x: e.x, y: e.y, z: e.height * 0.5, vx: 0, vy: 0, vz: 0, t: 0, life: 0.6, s: 260, c: '#ffffff' }); }
      if (e.def.armour && !this.gbHit) {
        e.armourDmg += dmg;
        const attacking = e.state === 'wind' || e.state === 'strike';
        if (!kd && e.hp > 0) { if (e.armourDmg < e.def.armour) { if (!attacking) { e.set('hurt'); } return; } }
        if (kd || e.armourDmg >= e.def.armour) { e.armourDmg = 0; kd = true; }
      }
      if (e.state === 'held') { if (e.hp <= 0) { if (e.holder) { e.holder.held = null; e.holder.set('idle'); } e.holder = null; this.knock(e, dir, 60, 300); } return; }
      if (e.state === 'bossdie') { /* staggers and collapses by itself */ }
      else if (e.state === 'dizzy' && !kd && e.hp > 0) { e.vx = dir * 40; e.t = Math.min(e.t + 0.25, 2); e.hurtCount = 0; }
      else if (e.hp <= 0 || kd || e.hurtCount >= 4) { e.hurtCount = 0; this.knock(e, dir, push, lift || 280); }
      else if (e.stun >= this.stunCap(e) && e.dizzyCool <= 0) { this.startDizzy(e); e.vx = dir * 60; }
      else { e.set('hurt'); e.hurtAlt = !e.hurtAlt; e.vx = dir * (push || 8) * 9; }
      if (e.hp <= 0 && from instanceof Hero) { from.score += e.def.score * (e.elite ? 2 : 1); this.stats.kos++; if (!e.def.boss) this.gangReact(e); }
      if (e.hp <= 0 && e.def.drops && !e.dropped && Math.random() < (e.def.drops === 'bat' ? 0.75 : 0.45)) { e.dropped = true; const it = new Item(e.def.drops); it.x = e.x; it.y = e.y; it.z = 50; it.vz = 360; it.life = 16; it.atlas = ART.atlas.props; this.items.push(it); }
      const v = e.def.voice;
      if (e.hp <= 0) { const k = e.def.id === 'bulkhead' ? 'bh_ko' : v === 'v' ? 'v_ko' : v === 'g' ? 'g_ko' : Math.random() < 0.5 ? 't_ko' : 't_ko2'; if (e.def.boss) sfx.scream(k); this.bubble(e, k); }   // only bosses get the echoing death scream
      else if (Math.random() < (e.def.boss ? 0.15 : 0.25)) sfx.say(e.def.id === 'bulkhead' ? 'bh_hurt' : v === 'v' ? 'v_hurt' : ['t_hurt1', 't_hurt2', 't_hurt3'][Math.floor(Math.random() * 3)]);
    } else {
      const h = e as Hero;
      this.addHeat(h, dmg * 0.7);
      // Brick shrugs off light hits while he is attacking
      if (h.def.id === 'brick' && ['attack', 'dashatk', 'back', 'wswing'].includes(h.state) && !kd && dmg <= 13 && h.hp > 0) {
        h.hp = Math.min(h.maxHp, h.hp + dmg * 0.5); h.flash = 0.06; h.squash = 0.08;
        
        return;
      }
      if (h.state === 'grabbed') { if (!kd && h.hp > 0) return; if (h.grabbedBy) this.releaseHold(h.grabbedBy, false); }
      if (from instanceof Enemy && (kd || h.hp <= 0) && !from.def.boss && Math.random() < 0.45) from.taunt = true;
      if (from instanceof Enemy && from.def.id === 'bulkhead' && (kd || h.hp <= 0) && Math.random() < 0.5) this.speak(from, 'bh_taunt1', 2);
      if (h.state === 'grab' && h.held) { h.held.set('idle'); h.held.holder = null; h.held = null; }
      rumble(h.device, 0.9, 200);
      h.hurtCount++; h.hurtWindow = 1.0;
      if (h.hp <= 0 || kd || h.hurtCount >= 3) { h.hurtCount = 0; this.knock(h, dir, push || 40, lift || 300); sfx.say(this.vo(h, h.hp <= 0 ? 'ko' : 'hurt'), h.hp <= 0 ? 3 : 1); }
      else { h.set('hurt'); h.vx = dir * 95; h.invuln = Math.max(h.invuln, 0.22); if (Math.random() < 0.4) sfx.say(this.vo(h, 'hurt')); }   // a short breather so two attackers can't chain hits
    }
  }
  // the rest of the gang see a mate go down: some flinch and back off, one may point and laugh, then they come on
  gangReact(ko: Enemy) {
    let n = 0;
    for (const o of this.enemies) {
      if (o === ko || o.hp <= 0 || o.gone || o.def.boss || o.dummy || o.entering || (o.state !== 'idle' && o.state !== 'walk') || Math.abs(o.x - ko.x) > 460 || Math.abs(o.y - ko.y) > 160) continue;
      if (n >= 2 || Math.random() < 0.3) continue; n++;
      o.atk = null; o.face = Math.sign(ko.x - o.x) || o.face;
      if ((o.tx || ART.at[o.def.id]?.[o.def.id + '_tt'] !== undefined) && Math.random() < 0.4) { o.set('taunt'); this.bubbles = this.bubbles.filter((b) => b.a !== o); this.bubbles.push({ a: o, text: ['HA! LOSER!', 'HE WAS SOFT ANYWAY.', 'GET UP, CHUMP!'][Math.floor(Math.random() * 3)], t: 0, life: 1.1 }); }
      else { o.set('flinch'); o.vx = -o.face * rnd(140, 220); }
      o.cool = rnd(0.15, 0.4);
    }
  }
  knock(a: Actor, dir: number, push: number, lift: number) {
    if (a instanceof Hero) { this.dropWeapon(a); a.team = null; a.grabbedBy = null; a.stompOn = null; }
    if (a instanceof Enemy && a.weapon) { const it = new Item(a.weapon); it.x = a.x; it.y = a.y; it.z = 60; it.vz = 340; it.life = 12; it.atlas = ART.atlas.props; this.items.push(it); a.weapon = null; }
    if (a instanceof Enemy) a.hitIds.clear();
    a.set('fall'); a.vz = lift; a.z = Math.max(a.z, 2); a.vx = dir * (push * 3 + 140); a.face = -dir; a.bounced = false;
  }
  score(h: Hero, n: number) { h.score += n; }
  // the parked cars and phone boxes: they dent, lose their glass and end up wrecked (they stay as wrecks), paying out on the way
  hitBig(p: Prop, h: Hero | null, n: number) {
    const before = this.bigStage(p);
    p.hp = Math.max(0, p.hp - n); p.shake = 0.25; this.quake = Math.max(this.quake, 2);
    const car = p.type === 'car', glass = car ? '#cfe6ff' : '#bfe0ff', body = car ? '#6a1a24' : '#5a6470';
    const at = (k: number) => p.x + rnd(-p.half, p.half) * k;
    sfx.play(car ? 'pipe' : 'bin');
    for (let i = 0; i < 4; i++) this.fx.push({ kind: 'shard', x: at(0.8), y: p.y, z: rnd(30, car ? 90 : 160), vx: rnd(-200, 200), vy: rnd(-20, 20), vz: rnd(150, 420), t: 0, life: 0.8, s: rnd(3, 7), c: Math.random() < 0.5 ? glass : body, rot: rnd(0, 6) });
    const after = this.bigStage(p);
    if (after > before) {
      sfx.play('glass'); if (after === 2) sfx.play('crash');
      for (let i = 0; i < (after === 2 ? 16 : 10); i++) this.fx.push({ kind: 'shard', x: at(1), y: p.y, z: rnd(40, car ? 110 : 200), vx: rnd(-280, 280), vy: rnd(-40, 40), vz: rnd(250, 600), t: 0, life: 1, s: rnd(4, 10), c: i % 3 ? glass : body, rot: rnd(0, 6) });
      this.quake = Math.max(this.quake, after === 2 ? 8 : 5); this.hitstop = Math.max(this.hitstop, 0.08);
      // a payout at each stage: something to eat when the glass goes, the stage's own prize when it's wrecked
      const prize = after === 2 ? (p.drop || 'cash') : 'cash';
      const it = new Item(prize); it.x = p.x + rnd(-p.half, p.half) * 0.5; it.y = p.y + 8; it.z = 40; it.vz = 320; it.atlas = ART.atlas.props; this.items.push(it);
      if (after === 2) { p.wreck = true; this.callout(h, car ? 'CAR TRASHED!' : 'PHONE BOX DOWN!'); if (h) h.score += car ? 2000 : 800; for (let i = 0; i < 6; i++) this.fx.push({ kind: 'dust', x: at(0.9), y: p.y, z: 10, vx: rnd(-60, 60), vy: 0, vz: rnd(20, 80), t: 0, life: 1, s: rnd(14, 24) } as Fx); }
    }
    if (h) h.score += 50;
  }
  bigStage(p: Prop) { return p.hp <= 0 ? 2 : p.hp <= p.maxHp * 0.55 ? 1 : 0; }
  // a short call-out under the player's combo counter, never floating over the action
  callout(h: Hero | null, text: string) { if (h) { h.comboMsg = text; h.comboMsgT = 1.3; } }
  hitProp(p: Prop, h: Hero | null, n: number) {
    if (p.wreck) return;
    if (p.big) { this.hitBig(p, h, n); return; }
    if (p.type === 'moto') { this.hitMoto(p, h, n); return; }
    p.hp -= n; p.shake = 0.2; sfx.play('wood');
    if (p.hp <= 0 && !p.gone) {
      p.gone = true;
      for (let i = 0; i < 9; i++) this.fx.push({ kind: 'shard', x: p.x, y: p.y, z: 30, vx: rnd(-220, 220), vy: rnd(-30, 30), vz: rnd(200, 520), t: 0, life: 0.9, s: rnd(5, 12), c: p.type === 'crate' ? '#a8703a' : p.type === 'drum' ? '#8a3a20' : p.type === 'wall' ? '#8a4a3a' : '#9aa2a8', rot: rnd(0, 6) });
      sfx.play('crash');
      if (p.drop) { const it = new Item(p.drop); it.x = p.x; it.y = p.y + (p.type === 'wall' ? 30 : 0); it.z = 30; it.vz = 300; it.atlas = ART.atlas.props; it.life = p.drop === '1up' ? 30 : it.life; this.items.push(it); }
      if (p.drop === '1up') { this.stats.secrets++; this.banner = 'SECRET FOUND!'; this.bannerT = 1.8; sfx.play('cheer'); if (p.type === 'wall') { const c = new Item('gold'); c.x = p.x + 50; c.y = p.y + 34; c.z = 30; c.vz = 260; c.atlas = ART.atlas.props; this.items.push(c); } }
      if (h) h.score += 100;
    }
  }
  // a parked motorbike (Philip 30 Nov): Kat smashes it in three hits; Brick, after a couple of jabs, lifts it overhead and hurls it
  hitMoto(p: Prop, h: Hero | null, n: number) {
    p.hp -= n; p.shake = 0.25; sfx.play('clang'); this.spark(p.x + rnd(-40, 40), p.y, 60, 0.8);
    const near = h && !h.out && Math.abs(h.x - p.x) < 170 && Math.abs(h.y - p.y) < 50 && !['fall', 'bounce', 'down', 'getup', 'dead'].includes(h.state);
    if (h && near && h.def.id === 'brick' && p.hp <= p.maxHp - 2 && !p.gone) {
      p.gone = true; h.face = p.x >= h.x ? 1 : -1; h.set('throw'); h.vx = 0;
      this.shots.push({ kind: 'bike', x: h.x + h.face * 10, y: h.y, z: 130, vx: h.face * 640, vy: 0, vz: 160, t: 0, rot: 0, by: h, gone: false, rider: (p as any).rider || 'rivet', hits: new Set() });
      sfx.play('throw'); this.callout(h, 'BIKE TOSS!'); h.score += 300; return;
    }
    if (p.hp <= 0 && !p.gone) { p.gone = true; this.wreckBike(p.x, p.y, 0); this.callout(h, 'BIKE WRECKED!'); if (h) h.score += 500;
      const it = new Item('cash'); it.x = p.x; it.y = p.y + 6; it.z = 30; it.vz = 300; it.atlas = ART.atlas.props; this.items.push(it); }
  }
  wreckBike(x: number, y: number, z: number) {
    sfx.play('crash'); sfx.play('clang'); this.quake = Math.max(this.quake, 7); this.hitstop = Math.max(this.hitstop, 0.06);
    const C = ['#1a1a22', '#9aa2a8', '#c8d0d8', '#2a2a34', '#b0402a'];
    for (let i = 0; i < 16; i++) this.fx.push({ kind: 'shard', x: x + rnd(-80, 80), y, z: z + 30, vx: rnd(-280, 280), vy: rnd(-30, 30), vz: rnd(200, 560), t: 0, life: 1, s: rnd(5, 14), c: C[i % C.length], rot: rnd(0, 6) });
    this.spark(x, y, z + 40, 1.4); this.dust(x, y, 6);
  }
  pickUp(h: Hero) {
    for (const it of this.items) {
      if (it.gone || it.z > 10) continue;
      if (Math.abs(it.x - h.x) < 46 && Math.abs(it.y - h.y) < 22) {
        const info = ITEM_INFO[it.type]; if (!info) continue;
        if (info.heal && h.hp >= h.maxHp && !h.cpu) continue;
        if (it.type === '1up') { h.lives++; sfx.play('cheer'); }
        it.gone = true; h.hp = Math.min(h.maxHp, h.hp + info.heal); h.score += info.score + 200; this.stats.items++;
        this.fx.push({ kind: 'text', x: h.x, y: h.y, z: h.height + 20, vx: 0, vy: 0, vz: 60, t: 0, life: 1.2, s: 1, text: info.label, c: '#ffe14a' });
        sfx.play('pickup');
        if (info.heal) pfx('holy/heal', h.x, h.y - h.z, { palette: 'heal' }); else pfx('pickups/collect-burst', it.x, it.y - 20, { palette: 'gold' });
        if (h.hx && (h.state === 'idle' || h.state === 'walk')) h.set('scoop');
      }
    }
  }

  // ---------- CPU partner ----------
  cpuPad(h: Hero, dt: number): Pad {
    const p = h.pad; p.attackP = p.jumpP = p.specialP = p.startP = p.upP = p.dashP = p.tauntP = p.guardP = false; p.guard = p.special = p.attack = false; p.x = p.y = 0;
    h.cpuT -= dt;
    // openers: a jump kick or a dash attack straight out of sizing them up
    if (h.state === 'jump' && h.cpuOpen === 'jump' && h.vz < 120 && h.z > 30) { p.attackP = true; h.cpuOpen = ''; return p; }
    if (h.state === 'dash' && h.cpuOpen === 'dash' && h.t > 0.06) { if (Math.random() < 0.35) p.dashP = true; else p.attackP = true; h.cpuOpen = ''; return p; }
    // hit and run: after a finisher, or after taking a hit, back off and circle again
    if (h.cpuMode === 'engage' && ((h.state === 'attack' && h.step >= 3 && Math.random() < (h.def.id === 'kat' ? 1 : 0.35)) || h.state === 'hurt' || h.state === 'fall')) { h.cpuMode = 'retreat'; h.cpuT = h.def.id === 'kat' ? rnd(0.5, 0.9) : rnd(0.3, 0.5); }
    if (!['idle', 'walk', 'climb'].includes(h.state)) { if (h.state === 'attack' && Math.random() < 0.5 && this.enemies.some((e) => this.hittable(e) && Math.abs(e.x - h.x) < 140 && Math.abs(e.y - h.y) < 30)) p.attackP = true; if (h.state === 'grab') { p.attackP = Math.random() < 0.08; } return p; }
    h.cpuThink -= dt;
    const leader = this.heroes.find((o) => o !== h && !o.cpu && !o.out);
    const foes = this.enemies.filter((e) => this.hittable(e) || e.state === 'wind' || e.state === 'strike');
    if (leader) return this.cpuPartner(h, p, leader, foes);
    let goal: { x: number; y: number } | null = null;
    const near = foes.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
    if (h.hp < 55) { const it = this.items.find((i) => (ITEM_INFO[i.type]?.heal || 0) > 0); if (it) goal = { x: it.x, y: it.y }; }
    // dodge a charging enemy that is lined up with us
    const charger = this.enemies.find((e) => e.state === 'wind' && e.atk && (e.atk.kind === 'dash' || e.atk.kind === 'lunge') && Math.abs(e.y - h.y) < 30 && Math.abs(e.x - h.x) < 700);
    if (charger) { const up = this.walkable(h.x, h.y - 40); p.y = up && (h.y <= charger.y || !this.walkable(h.x, h.y + 40)) ? -1 : 1; return p; }
    if (!goal && near && Math.abs(near.x - this.cam.x - VW / 2) < VW / 2 + 40) {
      const mate = this.heroes.find((o) => o !== h && !o.out);
      let side = Math.sign(h.x - near.x) || 1;
      if (h.cpu && mate && Math.sign(mate.x - near.x) === side && Math.abs(mate.x - near.x) < 160 && this.walkable(near.x - side * 78, near.y)) side = -side; // flank the other side
      if (!this.walkable(near.x + side * 78, near.y)) side = -side;   // no floor on that side (stair landing edge): use the other
      goal = { x: near.x + side * 78, y: near.y };
      if (!this.walkable(goal.x, goal.y)) goal = { x: near.x, y: near.y };
      const adx = Math.abs(h.x - near.x); const close = (Math.abs(h.x - goal.x) < 18 || (adx < 90 && adx > 30)) && Math.abs(h.y - near.y) < 13;
      if (close) {
        h.face = -side;
        const crowd = foes.filter((e) => Math.abs(e.x - h.x) < 140 && Math.abs(e.y - h.y) < 40).length;
        if ((crowd >= 3 || (near.def.boss && near.state !== 'down')) && h.hp > h.maxHp * 0.5 && Math.random() < 0.012) p.specialP = true;
        else if (Math.random() < 0.25) p.attackP = true;
        return p;
      }
    }
    if (!goal && !leader && this.autoGoal) goal = this.autoGoal; // test autopilot
    if (!goal) return p;
    const step = this.navStep(h, goal.x, goal.y);
    const dx = step.x - h.x, dy = step.y - h.y;
    if (Math.abs(dx) > 5) p.x = Math.sign(dx); if (Math.abs(dy) > 4) p.y = Math.sign(dy) * Math.min(1, Math.abs(dy) / 20 + 0.4);
    return p;
  }

  // where the partner stands when tagging along: behind you on the same floor, or right where you are on stairs and ladders
  followPoint(h: Hero, l: Hero) {
    const fx = l.x - l.face * 110, fy = l.y + 10;
    if (this.onLadder(l) || this.rectsAt(l.x, l.y).some((r) => r.ladder) || !this.walkable(fx, fy) || this.onLadder(h)) return { x: l.x, y: l.y };
    return { x: fx, y: fy };
  }
  cpuPartner(h: Hero, p: Pad, leader: Hero, foes: Enemy[]): Pad {
    const view = (x: number) => Math.abs(x - this.cam.x - VW / 2) < VW / 2 + 40, kat = h.def.id === 'kat';
    const live = foes.filter((e) => view(e.x) && Math.abs(e.y - h.y) < 260);
    const D = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, (a.y - b.y) * 2);
    let goal: { x: number; y: number } | null = null;
    if (h.hp < 55) { const it = this.items.find((i) => (ITEM_INFO[i.type]?.heal || 0) > 0 && view(i.x)); if (it) goal = { x: it.x, y: it.y }; }
    const charger = this.enemies.find((e) => e.state === 'wind' && e.atk && (e.atk.kind === 'dash' || e.atk.kind === 'lunge' || e.atk.kind === 'super') && Math.abs(e.y - h.y) < 30 && Math.abs(e.x - h.x) < 700);
    if (charger) { if (charger.atk!.kind === 'super' && Math.abs(charger.x - h.x) < 360) { if (charger.t > charger.atk!.wind - 0.3) p.jumpP = true; return p; } const up = this.walkable(h.x, h.y - 40); p.y = up && (h.y <= charger.y || !this.walkable(h.x, h.y + 40)) ? -1 : 1; return p; }
    if (h.grabbedBy) return p;
    // the leader on another floor, or far away: catch up (up the stairs and ladders by itself)
    const apart = Math.abs(leader.y - h.y) > 150 || Math.abs(leader.x - h.x) > 560 || this.onLadder(leader);
    if (!goal && live.length && !apart) {
      // pick its own thug: free a grabbed partner first, otherwise one the leader isn't already fighting
      const grabber = live.find((e) => e.holdHero === leader);
      let foe = grabber || (h.cpuFoe && live.includes(h.cpuFoe) && h.cpuFoe.hp > 0 ? h.cpuFoe : null);
      if (!foe) {
        const theirs = live.slice().sort((a, b) => D(a, leader) - D(b, leader))[0];
        const pool = live.filter((e) => e !== theirs || live.length === 1 || e.def.boss);
        foe = pool.sort((a, b) => D(a, h) - D(b, h))[0];
        h.cpuFoe = foe; h.cpuMode = 'stalk'; h.cpuT = rnd(0.5, 1.3) * (kat ? 1 : 0.6); h.cpuOpen = '';
        h.cpuSide = Math.sign(h.x - foe.x) || 1;
        if (Math.sign(leader.x - foe.x) === h.cpuSide && Math.abs(leader.x - foe.x) < 260 && this.walkable(foe.x - h.cpuSide * 170, foe.y)) h.cpuSide = -h.cpuSide;   // come at them from the other side
      }
      if (grabber) { h.cpuFoe = grabber; h.cpuMode = 'engage'; }
      const fit = (x: number, y: number) => this.walkable(x, y) ? { x, y } : this.walkable(x, foe!.y) ? { x, y: foe!.y } : { x: foe!.x, y: foe!.y };
      if (h.cpuMode === 'stalk') {
        // size them up: hover at a distance, drifting up and down the street
        const r = kat ? 200 : 165, sw = Math.sin(this.time * 2.3 + h.id) * 48;
        if (!this.walkable(foe.x + h.cpuSide * r, foe.y)) h.cpuSide = -h.cpuSide;
        goal = fit(foe.x + h.cpuSide * r, foe.y + sw);
        if (Math.abs(h.x - goal.x) < 40) h.face = Math.sign(foe.x - h.x) || h.face;
        if (h.cpuT <= 0) {
          h.cpuMode = 'engage'; h.cpuT = rnd(2.5, 4.5);
          const adx = Math.abs(h.x - foe.x), ady = Math.abs(h.y - foe.y), roll = Math.random(), dir = Math.sign(foe.x - h.x) || 1;
          if (ady < 18 && adx > 120 && adx < 270 && roll < (kat ? 0.3 : 0.4) && h.dashCool <= 0) { p.x = dir; p.dashP = true; h.cpuOpen = 'dash'; return p; }
          if (ady < 18 && adx > 90 && adx < 210 && roll < 0.6) { h.face = dir; p.x = dir; p.jumpP = true; h.cpuOpen = 'jump'; return p; }
          if (roll > 0.93 && foe.state !== 'wind' && foe.state !== 'strike') { p.tauntP = true; return p; }
        }
      } else if (h.cpuMode === 'retreat') {
        goal = fit(foe.x + h.cpuSide * 240, foe.y + (h.id % 2 ? 44 : -44));
        if (h.cpuT <= 0) { h.cpuMode = 'stalk'; h.cpuT = rnd(0.3, 0.9) * (kat ? 1 : 0.6); }
      } else {
        let side = Math.sign(h.x - foe.x) || h.cpuSide;
        if (!this.walkable(foe.x + side * 78, foe.y)) side = -side;
        goal = fit(foe.x + side * 78, foe.y);
        const adx = Math.abs(h.x - foe.x); const close = (Math.abs(h.x - goal.x) < 18 || (adx < 90 && adx > 30)) && Math.abs(h.y - foe.y) < 13;
        if (close) {
          h.face = -side;
          const crowd = foes.filter((e) => Math.abs(e.x - h.x) < 140 && Math.abs(e.y - h.y) < 40).length;
          if ((crowd >= 3 || (foe.def.boss && foe.state !== 'down')) && h.hp > h.maxHp * 0.5 && Math.random() < 0.012) p.specialP = true;
          else if ((foe.elite || foe.state === 'block') && h.gbT <= 0 && Math.random() < 0.05) { p.guardP = true; }
          else if (Math.random() < 0.25) p.attackP = true;
          return p;
        }
        if (h.cpuT <= 0 && !grabber) { h.cpuMode = 'retreat'; h.cpuT = rnd(0.4, 0.8); }
      }
    }
    if (!goal && !live.length) h.cpuFoe = null;
    if (!goal && (apart || live.length)) goal = this.followPoint(h, leader);
    if (!goal) {
      // nothing to fight: its own business. Smash a crate nearby, or wander to a spot near you and look about
      const pr = this.props.find((q) => !q.gone && !q.wreck && q.type !== 'wall' && view(q.x) && Math.abs(q.x - h.x) < 380 && Math.abs(q.y - h.y) < 110 && Math.abs(q.x - leader.x) < 520);
      if (pr) {
        const side = Math.sign(h.x - pr.x) || 1; goal = { x: pr.x + side * 64, y: pr.y };
        if (!this.walkable(goal.x, goal.y)) goal = { x: pr.x - side * 64, y: pr.y };
        if (Math.abs(h.x - goal.x) < 16 && Math.abs(h.y - pr.y) < 14) { h.face = Math.sign(pr.x - h.x) || h.face; if (Math.random() < 0.2) p.attackP = true; return p; }
      } else {
        if (h.cpuT <= 0 || Math.hypot(h.x - h.cpuSpot.x, h.y - h.cpuSpot.y) > 600) {
          h.cpuT = rnd(2.2, 4.5);
          const ahead = Math.random() < 0.7 ? leader.face : -leader.face;
          const x = clamp(leader.x + ahead * rnd(90, 260), this.cam.x + 60, this.cam.x + VW - 60), y = leader.y + rnd(-70, 70);
          h.cpuSpot = this.walkable(x, y) && !this.rectsAt(x, y).some((r) => r.ladder) ? { x, y } : this.followPoint(h, leader);
        }
        goal = h.cpuSpot;
        if (Math.abs(h.x - goal.x) < 12 && Math.abs(h.y - goal.y) < 8) { if (Math.random() < 0.01) h.face = -h.face; if (Math.random() < 0.0015) p.tauntP = true; return p; }
      }
    }
    const step = this.navStep(h, goal.x, goal.y);
    const dx = step.x - h.x, dy = step.y - h.y;
    if (Math.abs(dx) > 5) p.x = Math.sign(dx) * (h.cpuMode === 'stalk' && live.length ? 0.6 : 1); if (Math.abs(dy) > 4) p.y = Math.sign(dy) * Math.min(1, Math.abs(dy) / 20 + 0.4);
    return p;
  }

  // ---------- enemies ----------
  spawnEnemy(type: string, x: number, y: number, enter: string, wave: number, variant = 0) {
    const e = new Enemy(ENEMIES[type], variant); e.wave = wave; e.y = y; e.x = x;
    if (this.stage >= 2 && !ENEMIES[type].boss && wave >= 0 && Math.random() < 0.3) this.makeElite(e);
    if (enter === 'left') { e.x = this.lockX() - 80; e.entering = true; e.face = 1; }
    else if (enter === 'right') { e.x = this.lockX() + VW + 80; e.entering = true; e.face = -1; }
    else if (enter === 'bikeL' || enter === 'bikeR') {
      // riding in on a motorbike from the side, braking, getting off (Philip 30 Nov): falls back to walking on if the floor won't carry the bike
      const side = enter === 'bikeL' ? -1 : 1, L = this.lockX(), sx = side < 0 ? L - 220 : L + VW + 220;
      const tx = side < 0 ? L + VW * rnd(0.28, 0.42) : L + VW * rnd(0.58, 0.72);
      let ok = this.walkable(tx, y) && this.walkable(tx - side * 130, y);
      for (let k = 0; ok && k <= 8; k++) { const xx = (side < 0 ? L + 10 : L + VW - 10) + (tx - (side < 0 ? L + 10 : L + VW - 10)) * k / 8; if (!this.walkable(xx, y)) ok = false; }
      e.x = sx; e.entering = true; e.face = -side;
      // the second of a pair rides a lane apart and pulls up a bike-length further back
      const mate = this.enemies.find((o) => o.moto && o.face === e.face);
      if (mate && ok) { for (const dy of [50, -50, 90, -90]) if (Math.abs(mate.y - y) < 40 && this.walkable(tx - side * 150, y + dy)) { e.y = y + dy; break; } }
      if (mate && ok) { const t2 = tx + (side < 0 ? -150 : 150); if (this.walkable(t2, e.y)) (e as any)._tx = t2; }
      if (ok) { e.moto = { tx: (e as any)._tx ?? tx, ph: 0, t: 0, v: 560 }; sfx.play('rev'); }
      else e.x = side < 0 ? L - 80 : L + VW + 80;
    }
    else if (enter === 'drop') { const tx = this.landX(x, y); if (tx !== null) e.x = tx; e.z = 520; e.set('drop'); }
    else if (enter === 'leap') {
      // a running jump in from the side of the screen, landing in the fight
      const tx = this.landX(x, y), side = Math.random() < 0.5 ? -1 : 1;
      if (tx === null) { e.x = side < 0 ? this.lockX() - 80 : this.lockX() + VW + 80; e.entering = true; e.face = -side; }
      else { e.x = side < 0 ? this.lockX() - 70 : this.lockX() + VW + 70; e.face = -side; e.z = 90; const g = GRAV * 0.7, vz = 640, T = (vz + Math.sqrt(vz * vz + 2 * g * 90)) / g; e.vz = vz; e.vx = (tx - e.x) / T; e.set('drop'); sfx.play('jump'); }
    }
    else if (enter === 'door') { e.set('door'); e.invuln = 0.6; this.doorBurst(x, y); }
    if (ARMABLE.has(type) && !e.def.boss && Math.random() < 0.3) { e.weapon = Math.random() < 0.7 ? 'pipe' : 'bat'; e.wuses = 5; }
    this.enemies.push(e);
    if (e.def.boss) this.startIntro(e);
    return e;
  }
  // the motorbike entrance: ride in (2 frames), brake hard with a boot down and a skid, swing a leg over, stand by the bike, then fight
  updateMoto(e: Enemy, dt: number) {
    const m = e.moto!; m.t += dt;
    if (m.ph === 0) {
      e.x += e.face * m.v * dt;
      if ((m.tx - e.x) * e.face < 150) { m.ph = 1; m.t = 0; sfx.play('skid'); }
    } else if (m.ph === 1) {
      const rem = (m.tx - e.x) * e.face; m.v = Math.max(0, Math.min(m.v, rem * 3.6 + 20)); e.x += e.face * m.v * dt;
      if (Math.random() < 0.25) this.dust(e.x - e.face * 105, e.y, 1);
      if (m.v < 25 || rem <= 1) { m.ph = 2; m.t = 0; m.v = 0; this.dust(e.x - e.face * 100, e.y, 2); }
    } else if (m.ph === 2) { if (m.t > 0.32) { m.ph = 3; m.t = 0; sfx.play('grab'); } }
    else if (m.t > 0.4) {
      // leave the bike parked where it stopped; the rider steps off it towards the fight
      const b = new Prop('moto'); b.x = e.x; b.y = e.y - 3; b.face = e.face; (b as any).rider = e.def.id; this.props.push(b);
      e.moto = null; e.entering = false; e.y += 4; e.x -= e.face * 8; e.set('idle'); e.cool = rnd(0.3, 0.7);
    }
  }
  // somewhere on the floor inside the fight's view to land: the authored spot if it is in view, otherwise a random one
  landX(x: number, y: number): number | null {
    const L = this.lockX();
    if (x > L + 60 && x < L + VW - 60 && this.walkable(x, y)) return x;
    for (let i = 0; i < 10; i++) { const tx = L + VW * rnd(0.22, 0.78); if (this.walkable(tx, y)) return tx; }
    return null;
  }
  // how a wave's thug arrives: walking on from either side, a running jump in, or dropping from above outdoors (the rooftop mostly jumps)
  entryMode(s: Spawn, w: Wave): string {
    if (ENEMIES[s.type]?.boss || s.enter === 'door' || s.enter === 'here' || w.boss || this.room.id === 'test') return s.enter || 'here';
    if (s.roof) return 'drop';   // dropping off the roof onto the alley's first landing (Philip 30 Nov 18:47)
    if (w.side) return w.side;   // a wave that must come from one side (the alley's fire escape: from the right only)
    // now and then a punk or biker roars in on a motorbike (at most one per wave, outdoors on the street-level floors)
    // bikers ride in as a pair (Philip 30 Nov 19:14), decided per wave when it has two punks or bikers to give them
    if (this.bikePair && ART.motoFrame[s.type + '0'] !== undefined && this.bikeN < 2) { this.bikeN++; return this.bikePair; }
    // walking on from either side (Philip 30 Nov: no jumping or dropping in)
    return Math.random() < 0.5 ? 'left' : 'right';
  }
  wakeGang(wave: number) {
    let first = true;
    for (const o of this.enemies) if (o.state === 'loiter' && o.wave === wave) {
      o.set('idle'); o.cool = rnd(0.1, 0.6);
      if (first) { first = false; this.bubbles = this.bubbles.filter((b) => b.a !== o); this.bubbles.push({ a: o, text: ["GET 'EM, BOYS!", 'LOOK WHO IT IS...', 'WRONG STREET, PAL!'][Math.floor(Math.random() * 3)], t: 0, life: 1.3 }); }
    }
  }
  // ---------- boss entrance ----------
  startIntro(b: Enemy) {
    const tx = b.x, ty = b.y, mama = b.def.id === 'mama';
    b.entering = false; b.set('intro'); b.z = mama ? 640 : 820; b.vz = 0; b.vx = 0; b.invuln = 0;
    const hero = this.heroes.find((x) => !x.out && !x.cpu) || this.heroes.find((x) => !x.out) || this.heroes[0];
    b.face = hero && hero.x < tx ? -1 : 1;
    // two of the gang run in first and wait either side of where the boss will land
    const flank = (BOSS_CREW[b.def.id]?.flank || (mama || b.def.id === 'hook' ? ['rivet', 'rivet'] : b.def.id === 'kane' ? ['spoke', 'spoke'] : ['strobe', 'spoke'])).map((type, i) => {
      const side = i ? 1 : -1; const e = this.spawnEnemy(type, 0, ty, side < 0 ? 'left' : 'right', b.wave, Math.floor(Math.random() * 4));
      let x = tx + side * 190, y = ty + (i ? 34 : -34);
      if (!this.walkable(x, y)) y = ty; if (!this.walkable(x, y)) x = tx - side * 190; if (!this.walkable(x, y)) x = tx + side * 110;
      if (!this.walkable(x, y)) { x = tx; y = ty; }
      e.y = y; e.entering = false; e.set('intro'); return { e, x, y };
    });
    for (const h of this.heroes) if (!h.out && !['dead', 'respawn'].includes(h.state)) { if (h.held) { h.held.set('idle'); h.held.holder = null; h.held = null; } h.grabbedBy = null; h.team = null; h.z = 0; h.vx = h.vy = 0; h.set('idle'); }
    this.hazards = []; sfx.stopMusic(); sfx.intense(false);
    this.intro = { boss: b, t: 0, flank, landed: false, landT: 0, slamT: 0, lineT: 0, hero, line: hero.def.id === 'kat' ? 'THIS ENDS NOW.' : "YOU'RE GOING DOWN!", said: 0 };
  }
  introLand(I: NonNullable<Game['intro']>) {
    const b = I.boss; I.landed = true; I.landT = I.t; b.z = 0; b.vz = 0;
    this.quake = Math.max(this.quake, 14); this.hitstop = Math.max(this.hitstop, 0.08); this.dust(b.x, b.y, 16);
    this.fx.push({ kind: 'crack', x: b.x, y: b.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 6, s: 1.5, rot: Math.random() * 1000 });
    sfx.play('slam'); sfx.play('drum'); sfx.play('boss'); this.onEvent('boss', b);
  }
  updateIntro(dt: number) {
    const I = this.intro!, b = I.boss, mama = b.def.id === 'mama'; I.t += dt; const t = I.t;
    if (this.quake > 0) this.quake = Math.max(0, this.quake - dt * 30);
    if (this.hitstop > 0) this.hitstop -= dt;
    // the gang runs in and lines up
    for (const f of I.flank) {
      const e = f.e; if (e.gone) continue; const dx = f.x - e.x;
      if (Math.abs(dx) > 6) { e.x += Math.sign(dx) * Math.min(Math.abs(dx), 360 * dt); e.y += (f.y - e.y) * Math.min(1, dt * 5); e.face = Math.sign(dx); e.frame = this.enemyWalk(e); }
      else { e.frame = e.def.fr.idle; this.faceTarget(e, I.hero); }
    }
    // the boss arrives
    const T0 = 0.8;
    if (!I.landed) {
      b.frame = b.def.fr.idle;
      if (mama) {
        // a gang helicopter thunders in over the roof, searchlight on the landing spot, and she slides down her chain from its door
        const Hl = I.heli || (I.heli = { x: this.cam.x + VW + 480, y: this.cam.y + 116, x0: this.cam.x + VW + 480, beat: 0, vol: 0 });
        const k = clamp((t - 0.1) / 2.0, 0, 1), ez = 1 - (1 - k) * (1 - k) * (1 - k);
        Hl.x = Hl.x0 + (b.x + 40 - Hl.x0) * ez; Hl.vol = Math.min(1, t / 1.6);
        const DROP = 2.25, hands = Hl.y + 40 + Math.sin(t * 3) * 4;
        const z0 = b.y - hands - 194;
        if (b.ex) b.frame = 17;   // hanging off the chain slung over her shoulder
        this.faceTarget(b, I.hero);
        if (t < DROP) b.z = 3000;
        else { b.z = Math.max(0, z0 * (1 - (t - DROP) / 1.0)); if (Math.floor(t / 0.16) !== Math.floor((t - dt) / 0.16)) sfx.play('chain'); }
        if (t > 1.5 && Math.random() < 0.5) this.puff(b.x + rnd(-160, 160), b.y + rnd(-20, 20), 0.9);   // rotor wash
        if (t > DROP && b.z <= 0) this.introLand(I);
      } else {
        // straight down through the cinema screen, the torn canvas raining after him
        if (t > T0 && t - dt <= T0 && b.def.id === 'bulkhead') {
          sfx.play('rip'); sfx.play('crash'); this.quake = Math.max(this.quake, 6);
          for (let i = 0; i < 22; i++) this.fx.push({ kind: 'shard', x: b.x + rnd(-150, 150), y: b.y + rnd(-30, 20), z: rnd(420, 760), vx: rnd(-80, 80), vy: 0, vz: rnd(-60, 120), t: 0, life: 2.4, s: rnd(8, 18), c: i % 3 ? '#e8e0cc' : '#b8b0a0', rot: rnd(0, 6) });
        }
        if (t > T0 + 0.2) { b.vz -= GRAV * 0.9 * dt; b.z = Math.max(0, b.z + b.vz * dt); if (b.z <= 0) this.introLand(I); }
      }
    } else {
      const L = t - I.landT;
      b.frame = L < 0.4 ? (b.ex ? EX.knee : b.def.fr.idle) : b.def.fr.idle; this.faceTarget(b, I.hero);
      // signature taunt and the name card
      if (L > 0.45 && !I.slamT) { I.slamT = t; sfx.play('slam'); this.quake = Math.max(this.quake, 8); sfx.say(mama ? 'v_taunt' : 'bh_intro', 3); }   // voice only: a bubble would sit under the name card
      if (!mama && I.said < 2 && L > 0.75 + I.said * 0.32) { I.said++; sfx.play('thud'); }   // cracks his neck, one side then the other
      if (mama && L > 0.45 && L < 1.9 && Math.floor(L / 0.25) !== Math.floor((L - dt) / 0.25)) sfx.play('swing');
      // the hero squares up
      if (L > 2.0 && !I.lineT) { I.lineT = t; this.bubbles = this.bubbles.filter((x) => x.a !== I.hero); this.bubbles.push({ a: I.hero, text: I.line, t: 0, life: 1.7 }); }
      if (L > 3.5) this.endIntro();
    }
    if (I.heli) {
      const Hl = I.heli;
      if (I.landed && t - I.landT > 0.6) { Hl.x -= 300 * dt; Hl.y -= 110 * dt; Hl.vol = Math.max(0, Hl.vol - dt * 0.45); }
      Hl.beat -= dt; if (Hl.beat <= 0) { Hl.beat = 1 / 11; sfx.rotor(Hl.vol); }
    }
    for (const h of this.heroes) if (!h.out && h.state === 'idle') { h.face = Math.sign(b.x - h.x) || h.face; h.frame = h.def.fr.idle; }
    // skip with ATTACK or START once it has started
    if (t > 1 && this.heroes.some((h) => !h.cpu && (h.pad.attackP || h.pad.startP))) { if (!I.landed) this.introLand(I); this.endIntro(); return; }
    for (const a of [...this.heroes, ...this.enemies]) this.tickAnim(a, dt);
    for (const b2 of this.bubbles) b2.t += dt; this.bubbles = this.bubbles.filter((x) => x.t < x.life && !x.a.gone);
    this.updateFx(dt); PFX.step(dt); this.amb.update(dt, this); this.fgl.update(dt, this);
    const c = this.camTarget(); this.cam.x += (c.x - this.cam.x) * Math.min(1, dt * 6); this.cam.y += (c.y - this.cam.y) * Math.min(1, dt * 6);
  }
  endIntro() {
    const I = this.intro!; this.intro = null;
    I.boss.z = 0; I.boss.set('idle'); I.boss.cool = 0.9; I.boss.invuln = 0;
    for (const f of I.flank) { if (f.e.gone) continue; f.e.x = f.x; f.e.y = f.y; f.e.set('idle'); f.e.cool = rnd(0.6, 1.4); }
  }
  // ---------- boss defeat ----------
  bossFall(e: Enemy, dir: number) {
    if (e.holdHero) this.releaseHold(e, false);
    e.set('bossdie'); e.atk = null; e.vx = dir * 90; e.kneeDone = false; this.hazards = [];
  }
  // a boss's falling-over frames, if her sheet has them
  fallF(e: Enemy) { const F = e.def.fall; return F && e.atlas && e.atlas.frames.length > F[4] ? F : null; }
  updateBossDie(e: Enemy, dt: number) {
    if (e.z > 0) { e.vz -= GRAV * dt; e.z = Math.max(0, e.z + e.vz * dt); }
    const T = e.t, d = e.def, F = this.fallF(e);
    if (T < 0.9) {
      // staggering back, a heavy step at a time
      e.frame = F ? F[0] : e.ex ? EX.hurtLow : d.fr.hurt; this.tryMove(e, e.vx * dt, 0); e.vx *= Math.exp(-2.5 * dt);
      if (Math.floor(T / 0.3) !== Math.floor((T - dt) / 0.3)) { sfx.play('thud'); this.dust(e.x, e.y, 2); }
    } else if (F) {
      // toppling over backwards: tipping, off the ground, then the back hits the floor and the boots bounce up
      const k = T - 0.9; e.frame = k < 0.32 ? F[1] : k < 0.48 ? F[2] : F[3]; this.tryMove(e, -e.face * (k < 0.48 ? 150 : 20) * dt, 0);
      if (k >= 0.48 && k - dt < 0.48) { this.dust(e.x, e.y, 18); this.quake = Math.max(this.quake, 15); sfx.play('slam'); sfx.play('drum'); this.fx.push({ kind: 'crack', x: e.x, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 6, s: 1.6, rot: Math.random() * 1000 }); }
      if (k >= 0.95) { e.set('down'); e.t = 0; e.invuln = 9; e.frame = F[4]; this.gangFlee(e); this.victorySpot(); }
    } else if (T < 1.85) {
      // down on one knee, reaching out
      e.frame = e.ex ? EX.knee : d.fr.hurt;
      if (!e.kneeDone) { e.kneeDone = true; sfx.play('thud'); this.quake = Math.max(this.quake, 5); this.dust(e.x, e.y, 5); }
    }
    else if (T < 2.2) e.frame = d.fr.hurt;   // toppling over
    else {
      // flat on the floor: dust, a big shake, and the rest of the gang legs it
      e.set('down'); e.t = 0; e.invuln = 9; e.frame = d.fr.down;
      this.dust(e.x, e.y, 18); this.quake = Math.max(this.quake, 15); sfx.play('slam'); sfx.play('drum');
      this.fx.push({ kind: 'crack', x: e.x, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 6, s: 1.6, rot: Math.random() * 1000 });
      this.gangFlee(e); this.victorySpot();
    }
  }
  gangFlee(boss: Enemy) {
    this.pending = this.pending.filter((p) => p.wave !== boss.wave);
    let first = true;
    for (const e of this.enemies) {
      if (e === boss || e.hp <= 0 || e.gone || e.dummy || ['fall', 'bounce', 'down', 'thrown'].includes(e.state)) continue;
      if (e.holdHero) this.releaseHold(e, false);
      if (e.state === 'held' && e.holder) { e.holder.held = null; e.holder.set('idle'); e.holder = null; }
      if (e.weapon) { const it = new Item(e.weapon); it.x = e.x; it.y = e.y; it.z = 60; it.vz = 300; it.life = 16; it.atlas = ART.atlas.props; this.items.push(it); e.weapon = null; sfx.play('pipe'); }
      e.set('flee'); e.atk = null; e.face = e.x < this.cam.x + VW / 2 ? -1 : 1;
      if (first) { first = false; this.bubbles = this.bubbles.filter((x) => x.a !== e); this.bubbles.push({ a: e, text: 'RUN FOR IT!', t: 0, life: 1.4 }); }
    }
  }
  victorySpot() {
    this.spot = { t: 0 }; let said = false;
    for (const h of this.heroes) if (!h.out && !['dead', 'respawn'].includes(h.state)) {
      if (h.held) { h.held.set('idle'); h.held.holder = null; h.held = null; } h.grabbedBy = null; h.team = null; h.z = 0; h.vx = h.vy = 0; h.set('victory');
      if (!said && !h.cpu) { said = true; setTimeout(() => this.speak(h, this.vo(h, 'win'), 3), 450); }
    }
  }
  makeElite(e: Enemy) {
    e.elite = true; e.variant = 4; e.atlas = ART.enemyAtlas(e.def.id, 4);
    e.hp = e.maxHp = Math.round(e.maxHp * 1.7); e.height = Math.round(e.height * 1.14);
  }
  // God mode: drop any thug or boss in next to the first player (or a training dummy)
  godSpawn(type: string) {
    const h = this.heroes.find((x) => !x.out && !x.cpu) || this.heroes[0];
    let x = h.x + h.face * 230, y = h.y;
    if (!this.walkable(x, y)) x = h.x - h.face * 230; if (!this.walkable(x, y)) x = h.x;
    if (type === 'dummy') {
      const e = this.spawnEnemy('rivet', x, y, 'here', -1, 0); e.dummy = true; e.weapon = null; e.hp = e.maxHp = e.hpTrail = 2000;
      e.def = { ...e.def, name: 'TRAINING DUMMY' }; return e;
    }
    const e = this.spawnEnemy(type, x, y, ENEMIES[type].boss ? 'here' : 'right', -1, Math.floor(Math.random() * 4));
    return e;
  }
  // a thug kicks the door open: splinters, dust and a flash
  doorBurst(x: number, y: number) {
    for (let i = 0; i < 12; i++) this.fx.push({ kind: 'shard', x: x + rnd(-30, 30), y: y + rnd(0, 20), z: rnd(40, 160), vx: rnd(-260, 260), vy: rnd(20, 90), vz: rnd(150, 450), t: 0, life: 1, s: rnd(5, 13), c: Math.random() < 0.5 ? '#7a3a22' : '#a8703a', rot: rnd(0, 6) });
    this.dust(x, y + 10, 8);
    this.fx.push({ kind: 'ring', x, y: y + 10, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0.3, s: 110, c: '#ffe0a0' });
    sfx.play('crash'); this.quake = Math.max(this.quake, 6);
  }
  lockX() { return this.lock ? this.lock.x : this.cam.x; }
  pickTarget(e: Enemy) {
    const hs = this.heroes.filter((h) => !h.out && h.state !== 'dead' && h.state !== 'respawn');
    if (!hs.length) return null;
    return hs.sort((a, b) => Math.hypot(a.x - e.x, (a.y - e.y) * 2) - Math.hypot(b.x - e.x, (b.y - e.y) * 2))[0];
  }
  updateEnemy(e: Enemy, dt: number) {
    if (e.dummy && e.hp < e.maxHp * 0.5) { e.hp = e.maxHp; e.hpTrail = e.maxHp; }
    if (e.trailWait > 0) e.trailWait -= dt; else if (e.hpTrail > e.hp) e.hpTrail = Math.max(e.hp, e.hpTrail - e.maxHp * 0.7 * dt);
    const d = e.def; e.t += dt; if (e.invuln > 0) e.invuln -= dt; if (e.shake > 0) e.shake -= dt; if (e.hurtWindow > 0) e.hurtWindow -= dt; else e.hurtCount = 0;
    const st = e.state;
    if (e.last && (st === 'wind' || st === 'recover')) e.t += dt * 0.45;   // last stand: everything comes faster
    if (st === 'bgrab') { this.updateBossGrab(e, dt); return; }
    if (st === 'bossdie') { this.updateBossDie(e, dt); return; }
    if (st === 'flee') { e.frame = this.enemyWalk(e); e.x += e.face * d.speed * 1.9 * dt; if (e.x < this.cam.x - 160 || e.x > this.cam.x + VW + 160) { e.gone = true; e.hp = 0; } return; }
    if (st === 'intro') return;
    if (st === 'haz') { this.updateBossHaz(e, dt); return; }
    if (e.dizzyCool > 0) e.dizzyCool -= dt; if (e.guardOff > 0) e.guardOff -= dt;
    if (!['fall', 'bounce', 'down', 'getup', 'thrown', 'held', 'dizzy'].includes(st)) e.stun = Math.max(0, e.stun - 7 * dt);
    if (st === 'dizzy') {
      e.frame = e.hitLow && e.ex ? EX.hurtLow : d.fr.hurt; this.slide(e, dt, 8);
      // little birds tweeting round their head
      if (Math.floor((e.t + dt) / 0.7) !== Math.floor(e.t / 0.7) || e.t <= dt) sfx.play('chirp');
      if (e.t > (d.boss ? 1.3 : 2.3)) { e.set('idle'); e.cool = rnd(0.2, 0.5); e.stun = 0; }
      return;
    }
    // knocked off the edge of a stair or landing: put them back on the nearest floor so they can't hide out of reach
    if (!e.entering && e.z <= 0 && (st === 'idle' || st === 'walk' || st === 'getup') && !this.walkable(e.x, e.y)) this.snapToFloor(e);
    if (e.entering && e.moto) { this.updateMoto(e, dt); return; }
    if (e.entering) {
      e.frame = this.enemyWalk(e); e.x += e.face * d.speed * dt;
      if (e.x > this.lockX() + 40 && e.x < this.lockX() + VW - 40 && this.walkable(e.x, e.y)) e.entering = false;
      return;
    }
    if (st === 'loiter') {
      // hanging about with the gang until you get close, or one of them gets hit, or the fight starts
      e.frame = d.fr.idle;
      if (this.waveLive || this.heroes.some((h) => !h.out && Math.abs(h.x - e.x) < 340 && Math.abs(h.y - e.y) < 220) || this.enemies.some((o) => o.wave === e.wave && o.state !== 'loiter' && o.hp > 0)) this.wakeGang(e.wave);
      return;
    }
    if (st === 'drop') { e.frame = e.ex && e.vz < -500 ? EX.knee : d.fr.walk[0]; e.vz -= GRAV * 0.7 * dt; e.z += e.vz * dt; if (e.vx) e.x += e.vx * dt; if (e.z <= 0) { e.z = 0; e.vz = 0; e.vx = 0; if (!this.walkable(e.x, e.y)) this.snapToFloor(e); e.set('land'); this.dust(e.x, e.y, 6); sfx.play('thud'); this.quake = Math.max(this.quake, 3); } return; }
    if (st === 'land') { e.frame = e.ex ? EX.knee : d.fr.idle; this.faceTarget(e, this.pickTarget(e)); if (e.t > 0.3) e.set('idle'); return; }
    if (st === 'door') { this.faceTarget(e, this.pickTarget(e)); e.frame = e.t < 0.32 ? d.attacks[0].frStrike : d.fr.idle; if (e.t < 0.32) this.tryMove(e, 0, 160 * dt); if (e.t > 0.55) e.set('idle'); return; }
    if (st === 'hurt') { e.frame = (e.hitLow || e.hurtAlt) && e.ex ? EX.hurtLow : d.fr.hurt; this.slide(e, dt, 9);
      if (e.t > (d.boss ? 0.25 : 0.38)) { e.set('idle'); if (d.boss && this.cSheet(e) >= 0 && e.hp > 0 && Math.random() < 0.22 && !this.heroes.some((h) => !h.out && Math.abs(h.x - e.x) < 120 && Math.abs(h.y - e.y) < 40)) this.bossShow(e, d.id === 'bulkhead' ? 3 : 5); }
      return; }
    if (st === 'block') { e.frame = e.tx && !d.boss ? TX.block : d.fr.idle; this.slide(e, dt, 10); if (e.t > 0.5) { e.set('idle'); e.cool = Math.min(e.cool, 0.15); } return; }
    if (st === 'flinch') { e.frame = d.fr.hurt; this.slide(e, dt, 7); if (e.t > 0.32) { e.set('idle'); e.cool = Math.min(e.cool, 0.3); } return; }
    if (st === 'taunt' && e.showF >= 0) {
      // a boss showing some character: cracking knuckles, beckoning, laughing, wiping a bloody lip, pounding his chest...
      const cb = this.cSheet(e); if (cb < 0) e.showF = -1;
      else {
        const f = e.showF, dur = f === 5 ? 0.75 : 1.1; e.frame = cb + f; this.faceTarget(e, this.pickTarget(e));
        if ((f === 2 && d.id === 'bulkhead') && Math.floor(e.t / 0.18) % 2) e.frame = d.fr.idle;   // fist, chest, fist, chest
        if (f === 2 && d.id === 'bulkhead' && Math.floor(e.t / 0.18) !== Math.floor((e.t - dt) / 0.18) && Math.floor(e.t / 0.18) % 2 === 0) sfx.play('thud');
        if (e.t > dur) { e.showF = -1; e.set('idle'); e.cool = Math.min(e.cool, rnd(0.1, 0.4)); }
        return;
      }
    }
    if (st === 'taunt') { const tb = ART.at[d.id]?.[d.id + '_tt']; e.frame = tb !== undefined && e.atlas.frames.length >= tb + 4 ? tb + (Math.floor(e.t / 0.22 + e.seedA * 4) % 4) : e.tx ? TX.taunt : d.fr.idle; this.faceTarget(e, this.pickTarget(e)); if (e.t > 1.0) { e.set('idle'); e.cool = rnd(0.2, 0.6); } return; }
    if (st === 'hold') {
      const h = e.holdHero; e.frame = e.tx ? TX.hold : d.fr.idle;
      if (!h || h.state !== 'grabbed') { e.holdHero = null; e.set('idle'); e.cool = 0.8; return; }
      e.x = h.x - h.face * 44; e.y = h.y - 1; e.face = h.face; return;
    }
    if (st === 'held') {
      e.frame = d.fr.hurt; e.heldT += dt;
      if (!e.holder || e.holder.held !== e) { e.holder = null; if (e.hp <= 0) this.knock(e, -e.face || 1, 60, 300); else e.set('idle'); return; }   // let go of without a release: never stay frozen
      if (e.heldT > 2.2) { const h = e.holder; h.held = null; h.set('idle'); e.holder = null; e.set('idle'); }
      return;
    }
    if (st === 'fall' || st === 'thrown') {
      this.checkBreak(e);
      { const F = this.fallF(e); e.frame = F ? (e.vz > 120 ? F[1] : F[2]) : e.ex ? EX.tumble : d.fr.hurt; } e.vz -= GRAV * dt; e.z += e.vz * dt;
      // knocked flying into a crate / bin / drum smashes it
      if (st === 'fall' && Math.abs(e.vx) > 150) for (const pr of this.props) if (!pr.gone && !pr.wreck && Math.abs(pr.x - e.x) < 46 + pr.half && Math.abs(pr.y - e.y) < 26) { this.hitProp(pr, e.lastHitBy, 3); this.spark(pr.x, pr.y, 40, 1.2); e.vx *= 0.45; this.quake = Math.max(this.quake, 5); }
      const edge = !!this.lock && ((e.vx < 0 && e.x < this.lockX() + 24) || (e.vx > 0 && e.x > this.lockX() + VW - 24));
      if (st === 'thrown' && e.vy) { if (!this.tryMove(e, 0, e.vy * dt)) e.vy = 0; }
      if (!this.tryMove(e, e.vx * dt, 0) || edge) { if (Math.abs(e.vx) > 200) this.amb.jolt(e.x, this); if (st === 'fall' && !e.wallB && Math.abs(e.vx) > 300 && e.lastHitBy && e.hp > 0) this.wallBounce(e); else e.vx *= -0.3; }
      // a thug knocked flying bowls over anyone standing in the way
      if (st === 'fall' && Math.abs(e.vx) > 260 && e.z < 130) for (const o of this.enemies) {
        if (o === e || e.hitIds.has(o.id) || !this.hittable(o) || o.def.boss) continue;
        if (Math.abs(o.x - e.x) < 56 && Math.abs(o.y - e.y) < 28) { e.hitIds.add(o.id); this.damage(o, 6, e.lastHitBy, true, 50, 260); e.vx *= 0.6; }
      }
      if (st === 'thrown') {
        for (const o of this.enemies) {
          if (o === e || e.hitIds.has(o.id) || !this.hittable(o)) continue;
          if (Math.abs(o.x - e.x) < 60 && Math.abs(o.y - e.y) < 30) { e.hitIds.add(o.id); this.damage(o, 12, e.thrownBy, true, 60, 300); }
        }
        for (const pr of this.props) if (!pr.wreck && Math.abs(pr.x - e.x) < 50 + pr.half && Math.abs(pr.y - e.y) < 30) this.hitProp(pr, e.thrownBy, 3);
      }
      if (e.z <= 0) {
        const vz = e.vz; e.z = 0; e.vz = 0;
        if (st === 'thrown') {
          const by = e.thrownBy; e.thrownBy = null; e.vy = 0; e.set('fall');
          const dmg = (by ? by.def.throwDmg : 12) + e.slam;
          e.invuln = 0; e.hp = Math.max(0, e.hp - dmg); this.spark(e.x, e.y, 20, 1.6); sfx.play('slam'); this.quake = e.slam ? 12 : 8;
          if (e.slam) { this.slamFx(e.x, e.y, 1.2); this.hitstop = Math.max(this.hitstop, 0.1); } e.slam = 0;
          if (by) { by.score += dmg * 10; by.foe = e; by.foeT = 3; if (e.hp <= 0) { by.score += d.score; this.stats.kos++; } }
        }
        e.vz = vz; this.groundHit(e, !!d.boss);
      }
      return;
    }
    if (st === 'bounce') {
      { const F = this.fallF(e); e.frame = F ? F[3] : e.ex ? EX.bounce : d.fr.down; } e.vz -= GRAV * dt; e.z += e.vz * dt; this.tryMove(e, e.vx * dt, 0);
      if (e.z <= 0) { e.z = 0; e.vz = 0; e.set('down'); this.puff(e.x, e.y, 1.2); }
      return;
    }
    if (st === 'down') {
      { const F = this.fallF(e); e.frame = F ? F[4] : d.fr.down; } this.slide(e, dt, 4.5);
      if (e.hp <= 0) { if (e.t > 1.4) { e.gone = true; if (!d.boss) pfx('spawn/poof', e.x, e.y - 14); } if (e.t > 0.2 && !e.invuln) { e.invuln = 9; } return; }
      if (e.t > (d.boss ? 0.6 : 0.75)) { e.set('getup'); }
      return;
    }
    if (st === 'getup') { e.frame = e.ex ? EX.knee : d.fr.idle; e.stomps = 0; if (e.t > 0.3) { if (e.stun >= this.stunCap(e) && e.dizzyCool <= 0 && e.hp > 0) { this.startDizzy(e); return; } e.set('idle'); e.invuln = 0.3; e.cool = rnd(0.3, 0.9); } return; }
    // the dummy (or everyone, with God mode's freeze on) just stands and takes it, facing you
    if ((e.dummy || this.godFreeze) && (st === 'idle' || st === 'walk')) { if (st === 'walk') e.set('idle'); e.frame = d.fr.idle; e.atk = null; this.faceTarget(e, this.pickTarget(e)); this.slide(e, dt); return; }
    if (st === 'wind') {
      const a = e.atk!; e.frame = a.frWind >= TX.block && !e.tx ? d.fr.idle : a.frWind;
      { const cb = this.cSheet(e); if (cb >= 0) { if (a.kind === 'quake') e.frame = cb + (d.id === 'bulkhead' ? 4 : 6); else if (a.kind === 'spin' && d.id === 'mama') e.frame = cb + 6; } }
      if (a.kind === 'quake' && Math.random() < 0.5) this.dust(e.x + rnd(-40, 40), e.y, 1);
      if (e.t >= a.wind) { e.set('strike'); e.hitIds.clear(); if (a.kind === 'dash' || a.kind === 'lunge') sfx.play('dash'); else sfx.play('swing'); }
      return;
    }
    if (st === 'strike') {
      const a = e.atk!; e.frame = a.frStrike;
      if (a.kind === 'quake') { const cb = this.cSheet(e); if (cb >= 0) e.frame = cb + (d.id === 'bulkhead' ? 5 : 7); }
      if (a.kind === 'dash' || a.kind === 'lunge') {
        const sp = a.dashSpeed! * (a.kind === 'lunge' ? Math.max(0, 1 - e.t / a.strike) : 1);
        if (!this.tryMove(e, e.face * sp * dt, 0) && a.kind === 'dash') { if (d.id === 'bulkhead' && e.t > 0.18) { this.wallStuck(e); return; } e.t = a.strike; }
        this.enemyStrike(e, a, 70);
        if (a.kind === 'dash' && ((e.x < this.lockX() + 30 && e.face < 0) || (e.x > this.lockX() + VW - 30 && e.face > 0))) { if (d.id === 'bulkhead' && e.t > 0.18) { this.wallStuck(e); return; } e.t = a.strike; }
      } else if (a.kind === 'toss') { if (e.t <= dt * 1.01) this.toss(e); }
      else if (a.kind === 'quake') { if (e.t <= dt * 1.01) this.groundPound(e, a); }
      else if (a.kind === 'spin') {
        // whirl the anchor: hits all round, creeps after the nearest hero
        if (e.tx) { e.frame = a.frStrike; if (Math.floor(e.t * 10) % 2) e.face = -e.face; }
        const tg = this.pickTarget(e); if (tg) this.tryMove(e, clamp(tg.x - e.x, -150 * dt, 150 * dt), clamp(tg.y - e.y, -60 * dt, 60 * dt));
        if (Math.floor(e.t * 7) !== Math.floor((e.t - dt) * 7)) { sfx.play('swing'); e.hitIds.clear(); }
        for (const h of this.heroes) {
          if (h.out || e.hitIds.has(h.id) || h.invuln > 0 || h.z > 70 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special'].includes(h.state)) continue;
          if (Math.abs(h.x - e.x) < a.reach && Math.abs(h.y - e.y) < 30) { e.hitIds.add(h.id); this.damage(h, a.dmg, e, !!a.kd, 50, 320); }
        }
      }
      else if (a.kind === 'grab') { if (e.t < 0.14 && this.bossGrab(e, a)) return; }
      else if (a.kind === 'super') { if (e.t <= dt * 1.01) this.bossSuper(e, a); }
      else if (a.chain) {
        // the hook (or Kane's chain) flies out and back; caught on the way out, a hero is reeled in with it
        const q = Math.min(1, e.t / a.strike), ext = a.reach * Math.sin(q * Math.PI);
        if (q < 0.5) this.enemyStrike(e, a, ext);
        if (a.pull) for (const h of this.heroes) if (e.hitIds.has(h.id) && !h.out && h.state !== 'dead') { const tx = e.x + e.face * Math.max(80, ext); if (this.walkable(tx, h.y)) h.x += (tx - h.x) * Math.min(1, dt * 14); }
        if (q > 0.45 && q - dt / a.strike <= 0.45) sfx.play('chain');
      }
      else if (e.t < 0.1) this.enemyStrike(e, a, a.reach);
      if (a.kind === 'smash' && e.t < dt * 1.5) { this.quake = 10; this.fx.push({ kind: 'ring', x: e.x + e.face * 110, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0.35, s: 120, c: '#ffd070' }); sfx.play('slam'); }
      if (e.t >= a.strike) {
        // Mama spins herself dizzy: a free opening
        if (a.kind === 'spin' && d.id === 'mama' && e.hp > 0) { e.atk = null; e.set('dizzy'); e.t = 0.2; for (const h of this.heroes) this.callout(h, 'SHE\'S DIZZY! GO!'); }
        else e.set('recover');
      }
      return;
    }
    if (st === 'recover') {
      e.frame = e.t < 0.14 && e.atk ? e.atk.frStrike : d.fr.idle;
      if (e.t > 0.14) this.faceTarget(e, this.pickTarget(e));   // turn back round after a dash or lunge carried them past
      if (e.t >= (e.atk?.recover || 0.4)) {
        e.atk = null; e.set('idle'); e.cool = rnd(0.5, 1.6) / (d.aggression * diffK().aggr) * (e.rage ? 0.55 : 1) * (e.last ? 0.6 : 1);
        if (e.taunt) { e.taunt = false; e.set('taunt'); this.speak(e, d.voice === 'v' ? 'v_taunt' : d.voice === 's' ? 'st_taunt' : d.voice === 'g' ? 'g_taunt' : ['t_taunt1', 't_taunt2', 't_taunt3', 't_taunt4'][Math.floor(Math.random() * 4)], 2); }
      }
      return;
    }
    // thinking: idle / walk / hover
    const tgt = this.pickTarget(e);
    if (!tgt) { e.frame = d.fr.idle; return; }
    e.cool -= dt;
    // bosses use the arena against you every few seconds
    if (d.boss && e.hp > 0 && !this.vs && !this.intro) { e.hazT -= dt; const bh = d.id === 'bulkhead'; if (e.hazT <= 0 && this.hazards.length < (bh ? 2 : 1) && Math.abs(e.x - tgt.x) > (bh ? 90 : 140)) { e.hazT = bh ? (e.rage ? rnd(2.6, 3.6) : rnd(3.6, 5)) : e.rage ? rnd(4.5, 6) : rnd(6.5, 8.5); e.face = Math.sign(tgt.x - e.x) || e.face; e.atk = null; e.set('haz'); return; } }
    // attack tokens: at most 2 enemies pressing one hero (bosses always)
    if (e.token !== tgt) {
      const n = this.enemies.filter((o) => o !== e && o.token === tgt && o.state !== 'down' && !o.gone).length;
      if (n < 2 || d.boss || Math.random() < 0.002) {
        e.token = tgt;
        // surround: the second thug goes round to the other side
        const other = this.enemies.find((o) => o !== e && o.token === tgt && o.state !== 'down' && !o.gone && o.hp > 0);
        e.flank = other && !d.boss ? -(Math.sign(other.x - tgt.x) || 1) : 0;
      }
    }
    const pressing = e.token === tgt;
    let side = Math.sign(e.x - tgt.x) || (e.seed > 0.5 ? 1 : -1);
    if (pressing && e.flank && this.walkable(clamp(tgt.x + e.flank * 90, this.lockX() + 40, this.lockX() + VW - 40), tgt.y)) side = e.flank;
    // grab a hero from behind while a mate keeps them busy
    if (pressing && e.cool <= 0 && !d.boss && !tgt.grabbedBy && tgt.z === 0 && ['idle', 'walk', 'attack'].includes(tgt.state) && (e.x - tgt.x) * tgt.face < 0 && Math.abs(e.x - tgt.x) < 84 && Math.abs(e.y - tgt.y) < 16
      && this.enemies.some((o) => o !== e && o.hp > 0 && !o.entering && o.state !== 'down') && Math.random() < 0.03) {
      e.set('hold'); e.holdHero = tgt; tgt.grabbedBy = e; tgt.escape = 0; tgt.set('grabbed'); sfx.play('grab');
      if (Math.random() < 0.5) this.speak(e, d.voice === 'v' ? 'v_taunt' : 't_taunt4', 2);
      return;
    }
    let gx: number, gy: number;
    // 9. thugs with empty hands go for a pipe or bat lying about
    const wi = ARMABLE.has(d.id) && !e.weapon ? this.items.find((i) => (i.type === 'pipe' || i.type === 'bat') && !i.gone && i.z < 10 && Math.abs(i.x - e.x) < 320 && Math.abs(i.y - e.y) < 140) : undefined;
    if (wi && Math.abs(wi.x - e.x) < 34 && Math.abs(wi.y - e.y) < 18) {
      wi.gone = true; e.weapon = wi.type; e.wuses = 5; e.atk = null; sfx.play('pickup'); e.cool = Math.max(e.cool, 0.4);
      
    }
    const next = e.atk || this.chooseAttack(e);
    const reach = next.kind === 'dash' ? 300 : next.kind === 'lunge' ? 160 : next.reach * 0.75;
    if (wi && !wi.gone) { gx = wi.x; gy = wi.y; }
    else if (pressing) { gx = tgt.x + side * reach; gy = tgt.y; if (Math.sign(e.x - tgt.x) !== side && Math.abs(e.x - tgt.x) < 110) gy += e.seed > 0.5 ? 46 : -46; }
    else { gx = tgt.x + side * (230 + e.seed * 90); gy = tgt.y + e.hover * 50; }
    gx = clamp(gx, this.lockX() + 40, this.lockX() + VW - 40);
    const step = this.navStep(e, gx, gy);
    const dx = step.x - e.x, dy = step.y - e.y;
    const ladder = this.onLadder(e);
    let moving = false;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 5) {
      const sp = d.speed * (pressing ? 1 : 0.6) * (e.rage ? 1.35 : 1) * (e.last ? 1.15 : 1);
      const mx = ladder ? 0 : clamp(dx, -sp * dt, sp * dt), my = clamp(dy, -d.speedY * dt, d.speedY * dt);
      moving = this.tryMove(e, mx, my);
      if (!moving && Math.abs(dx) > 8) this.tryMove(e, 0, (e.seed > 0.5 ? 1 : -1) * d.speedY * dt);
    }
    // always keep eyes on the hero: walk backwards or sideways rather than turn their back
    this.faceTarget(e, tgt);
    e.state = moving ? 'walk' : 'idle';
    e.frame = moving ? this.enemyWalk(e) : this.bossIdle(e);
    // bosses with room to breathe show some character instead of just standing there
    if (d.boss && !moving && this.cSheet(e) >= 0 && e.hp > 0 && !this.intro && !this.vs) {
      e.showT -= dt;
      if (e.showT <= 0 && e.cool > 0.25 && Math.abs(e.x - tgt.x) > 180) { e.showT = e.rage ? rnd(4, 7) : rnd(5, 9); this.bossShow(e, pick(d.id === 'bulkhead' ? [2, 3, 6, 7] : [2, 3, 4])); return; }
    }
    if (pressing && !wi && e.cool <= 0 && Math.abs(e.y - tgt.y) < (next.kind === 'toss' && !next.proj ? 70 : 14) && tgt.z < 60) {
      const dist = Math.abs(e.x - tgt.x);
      if (dist < next.reach * 0.95 && dist > 30) { this.faceTarget(e, tgt); e.atk = next; e.set('wind'); this.telegraph(e); }
    }
  }
  // boss character sheets (assets/sprites/<id>_c.png): breathing, gestures, the floor slam
  cSheet(e: Enemy) { const b = ART.at[e.def.id]?.[e.def.id + '_c']; return b !== undefined && e.atlas.frames.length >= b + 8 ? b : -1; }
  bossIdle(e: Enemy) { const cb = this.cSheet(e); return cb < 0 ? e.def.fr.idle : cb + (Math.floor(this.time / (e.rage ? 0.32 : 0.48) + e.seedA * 2) % 2); }
  static SHOW: Record<string, Record<number, string[]>> = {
    mama: { 2: ['COME ON THEN!', 'WHO\'S NEXT?'], 3: ['COME TO MAMA.', 'C\'MERE, SWEETIE.'], 4: ['HA HA HA!', 'IS THAT IT?'], 5: ['THAT ALL YOU GOT?', 'CUTE.'], 7: ['NOW I\'M MAD!'] },
    bulkhead: { 2: ['RAAAGH!'], 3: ['YOU\'RE GONNA HURT.', 'MY TURN.'], 6: ['NEXT!', 'NO ENTRY.'], 7: ['YOU! OUT!', 'NOT ON THE LIST!'] },
  };
  bossShow(e: Enemy, f: number) {
    e.atk = null; e.set('taunt'); e.showF = f; this.faceTarget(e, this.pickTarget(e));
    const L = Game.SHOW[e.def.id]?.[f]; if (L) { this.bubbles = this.bubbles.filter((b) => b.a !== e); this.bubbles.push({ a: e, text: pick(L), t: 0, life: 1.1 }); }
    if (f === 2 && e.def.id === 'mama') sfx.play('knock'); else if (f === 6 && e.def.id === 'bulkhead') sfx.play('clank');
  }
  faceTarget(e: Enemy, t: Hero | null | undefined) { if (t && Math.abs(t.x - e.x) > 6) e.face = Math.sign(t.x - e.x); }
  // a boarded-up hole in the basement wall: planks splinter off one by one, something is hidden behind
  drawWall(g: CanvasRenderingContext2D, p: Prop, x: number, y: number) {
    const w = 84, h = 104, sx = p.shake > 0 ? rnd(-3, 3) : 0, top = y - h, gone = 4 - p.hp; g.save(); g.translate(sx, 0);
    g.fillStyle = '#120806'; g.fillRect(x - w / 2 + 6, top + 6, w - 12, h - 6);           // dark hole behind the boards
    const planks = [{ dy: 10, a: -0.08 }, { dy: 34, a: 0.05 }, { dy: 58, a: -0.04 }, { dy: 82, a: 0.07 }];
    planks.forEach((pl, i) => {
      if (i >= 4 - gone) return;                                                            // the lowest boards break first
      g.save(); g.translate(x, top + pl.dy + 9); g.rotate(pl.a);
      g.fillStyle = i % 2 ? '#8a6038' : '#7a5230'; g.fillRect(-w / 2 - 6, -9, w + 12, 18);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-w / 2 - 6, 5, w + 12, 4);
      g.fillStyle = '#3a2a1a'; g.fillRect(-w / 2, -2, 3, 3); g.fillRect(w / 2 - 3, -2, 3, 3);
      g.restore();
    });
    if (gone < 3) {                                                                          // spray-painted sign on the top boards
      g.save(); g.translate(x, top + 28); g.rotate(-0.04);
      g.font = 'bold 13px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillStyle = '#e8d24a'; g.fillText('KEEP', 0, -2); g.fillText('OUT', 0, 22); g.restore();
    }
    g.restore();
  }
  // phase 2: the boss roars, shoves everyone back and fights faster with new moves
  enrage(e: Enemy) {
    e.rage = true; e.atk = null; e.set('taunt'); e.showF = e.def.id === 'bulkhead' ? 2 : 7; e.invuln = 1.4; this.quake = 12; this.hitstop = 0.2;
    this.banner = e.def.name + ' IS ENRAGED!'; this.bannerT = 2; sfx.play('growl'); sfx.play('boss');
    if (e.def.id === 'bulkhead') this.speak(e, 'bh_taunt2', 3);
    this.fx.push({ kind: 'ring', x: e.x, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0.5, s: 300, c: '#ff4a3a' });
    for (const h of this.heroes) if (!h.out && h.state !== 'dead' && Math.abs(h.x - e.x) < 260 && Math.abs(h.y - e.y) < 80) { if (h.grabbedBy) this.releaseHold(h.grabbedBy, false); this.knock(h, Math.sign(h.x - e.x) || 1, 320, 260); }
  }
  // stamp the floor: a shockwave rolls out both ways, jump over it
  groundPound(e: Enemy, a: EnemyAttack) {
    this.quake = 16; sfx.play('slam'); sfx.play('thunder'); this.slamFx(e.x, e.y, 1.8);
    for (let i = 0; i < 3; i++) this.fx.push({ kind: 'ring', x: e.x, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: -i * 0.08, life: 0.5, s: a.reach * (0.6 + i * 0.25), c: i ? '#ff8a3a' : '#ffe0a0' });
    for (let i = 0; i < 14; i++) this.dust(e.x + rnd(-a.reach, a.reach), e.y + rnd(-20, 20), 1.4);
    // in the Roxy the whole ceiling feels it: a chandelier shakes loose over whoever he's after
    if (e.def.id === 'bulkhead' && this.hazards.length < 2 && Math.random() < (e.rage ? 0.8 : 0.55)) {
      const t = this.pickTarget(e); if (t) this.hazards.push({ kind: 'chand', x: t.x + rnd(-30, 30), y: t.y, z: 760, vx: 0, vy: 0, t: 0, warn: 1.1, rot: 0, hit: new Set(), landed: false, gone: false });
    }
    for (const h of this.heroes) {
      if (h.out || h.invuln > 0 || h.z > 24 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special', 'super'].includes(h.state)) continue;
      if (Math.abs(h.x - e.x) < a.reach && Math.abs(h.y - e.y) < 70) this.damage(h, a.dmg, e, true, 60, 380);
    }
  }
  // ---------- boss moves ----------
  // 1. grab and slam: Mama swings you round and lets go, Bulkhead lifts you overhead and body-slams you. Mash to break free.
  bossGrab(e: Enemy, a: EnemyAttack) {
    for (const h of this.heroes) {
      if (h.out || h.invuln > 0 || h.z > 60 || h.grabbedBy || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special', 'super', 'team', 'grabbed', 'exit'].includes(h.state)) continue;
      const dx = (h.x - e.x) * e.face;
      if (dx > -20 && dx < a.reach && Math.abs(h.y - e.y) < 28) { this.startBossGrab(e, h); return true; }
    }
    return false;
  }
  startBossGrab(e: Enemy, h: Hero) {
    this.dropWeapon(h); h.team = null; h.stompOn = null; if (h.held) { h.held.set('idle'); h.held.holder = null; h.held = null; }
    if (!e.atk || e.atk.kind !== 'grab') e.atk = (e.def.rage || []).concat(e.def.attacks).find((a) => a.kind === 'grab') || null;
    e.set('bgrab'); e.holdHero = h; h.grabbedBy = e; h.escape = 0; h.set('grabbed'); h.vx = 0; sfx.play('grab'); this.quake = Math.max(this.quake, 4);
    this.callout(h, 'MASH TO BREAK FREE!');
    this.speak(e, e.def.id === 'bulkhead' ? 'bh_taunt2' : 'v_taunt', 2);
  }
  updateBossGrab(e: Enemy, dt: number) {
    const h = e.holdHero, d = e.def, a = e.atk;
    if (!h || h.state !== 'grabbed' || h.grabbedBy !== e) { e.holdHero = null; e.set('recover'); return; }
    e.frame = a ? a.frStrike : d.fr.idle;
    if (d.id === 'mama') {
      const ang = e.t * 11, r = 78, c = Math.cos(ang);
      if (Math.sign(c) !== Math.sign(Math.cos((e.t - dt) * 11))) { sfx.play('swing'); }
      e.face = c >= 0 ? 1 : -1;
      h.x = e.x + c * r; h.y = e.y + Math.sin(ang) * 12 + 1; h.z = 46 + Math.abs(Math.sin(ang)) * 24; h.face = -e.face;
      if (e.t >= 1.15) {
        this.bossLetGo(e, h); this.damage(h, a?.dmg || 18, e, true, 150, 460);
        if ((h.state as string) === 'fall') h.vx = e.face * 640;
        this.quake = Math.max(this.quake, 8); sfx.play('throw'); e.set('recover');
      }
    } else {
      const up = Math.min(1, e.t / 0.45);
      h.x = e.x + e.face * (44 - 24 * up); h.y = e.y + 1; h.face = -e.face;
      h.z = e.t < 0.7 ? 30 + up * 140 : Math.max(0, 170 - (e.t - 0.7) * 1000);
      if (e.t >= 0.7 && h.z <= 0) {
        this.bossLetGo(e, h); this.slamFx(h.x, h.y, 1.4); this.quake = Math.max(this.quake, 13); sfx.play('slam'); this.hitstop = Math.max(this.hitstop, 0.12);
        this.damage(h, a?.dmg || 20, e, true, 30, 220); e.set('recover');
      }
    }
  }
  bossLetGo(e: Enemy, h: Hero) { e.holdHero = null; h.grabbedBy = null; h.set('idle'); }
  bossBreak(e: Enemy, h: Hero) {
    this.bossLetGo(e, h); h.z = 0; h.invuln = 0.7; h.vx = -e.face * 0; this.dust(h.x, h.y, 4);
    e.atk = null; e.set('dizzy'); e.t = 0.45; e.vx = (Math.sign(e.x - h.x) || 1) * 160;
    this.spark(e.x, e.y, e.height * 0.6, 1); sfx.play('hitHeavy'); this.quake = Math.max(this.quake, 6); this.hitstop = Math.max(this.hitstop, 0.08);
    this.callout(h, 'BROKE FREE!'); h.score += 500;
  }
  // 2. the unblockable super: the boss flashes red and white for a second, then the whole floor erupts. Jump or dash through it.
  bossSuper(e: Enemy, a: EnemyAttack) {
    this.quake = 18; this.flashT = Math.max(this.flashT, 0.18); sfx.play('slam'); sfx.play('thunder'); this.slamFx(e.x, e.y, 2);
    for (let i = 0; i < 3; i++) this.fx.push({ kind: 'ring', x: e.x, y: e.y, z: 0, vx: 0, vy: 0, vz: 0, t: -i * 0.08, life: 0.55, s: a.reach * (0.5 + i * 0.25), c: i % 2 ? '#ff3a2a' : '#ffffff' });
    for (let i = 0; i < 18; i++) this.fx.push({ kind: 'shard', x: e.x + rnd(-a.reach, a.reach), y: e.y + rnd(-30, 30), z: 0, vx: rnd(-80, 80), vy: 0, vz: rnd(260, 620), t: 0, life: 0.9, s: rnd(4, 9), c: i % 2 ? '#6a5a6a' : '#9a8a8a', rot: rnd(0, 6) });
    for (const h of this.heroes) {
      if (h.out || h.invuln > 0 || h.z > 40 || ['dash', 'dashatk', 'airdash', 'fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special', 'super', 'team', 'exit'].includes(h.state)) continue;
      if (Math.abs(h.x - e.x) < a.reach && Math.abs(h.y - e.y) < 90) { if (h.grabbedBy) this.releaseHold(h.grabbedBy, false); this.damage(h, a.dmg, e, true, 90, 430); }
    }
    for (const o of this.enemies) if (o !== e && !o.def.boss && this.hittable(o) && Math.abs(o.x - e.x) < a.reach && Math.abs(o.y - e.y) < 90) this.damage(o, 10, e, true, 60, 300);
  }
  // 3. at a third of their health the boss whistles up two more thugs
  callBackup(e: Enemy) {
    e.backup = true; sfx.play('whistle');
    this.bubbles = this.bubbles.filter((b) => b.a !== e); this.bubbles.push({ a: e, text: BOSS_CREW[e.def.id]?.call || (e.def.id === 'mama' ? 'BOYS! GET IN HERE!' : e.def.id === 'hook' ? 'DOGS! UP HERE!' : e.def.id === 'kane' ? 'JACKALS! RIDE OUT!' : 'DOOR CREW! NOW!'), t: 0, life: 1.8 });
    const yy = (dy: number) => this.walkable(this.lockX() + 160, e.y + dy) && this.walkable(this.lockX() + VW - 160, e.y + dy) ? e.y + dy : e.y;
    const live = this.enemies.filter((o) => !o.def.boss && o.hp > 0 && !o.gone).length;
    const bk = BOSS_CREW[e.def.id]?.backup;
    this.spawnEnemy(bk ? bk[0] : e.def.id === 'kane' ? 'spoke' : 'rivet', 0, yy(-36), 'left', e.wave, 2);
    if (live < 2) this.spawnEnemy(bk ? bk[1] : e.def.id === 'kane' ? 'static' : 'spoke', 0, yy(36), 'right', e.wave, 1);
  }
  // 4. arena hazards: Mama boots a burning oil drum along the roof, Bulkhead stamps and the Roxy's chandelier comes down
  updateBossHaz(e: Enemy, dt: number) {
    const d = e.def, m = d.attacks[0], cb = d.id === 'bulkhead' ? this.cSheet(e) : -1, T0 = cb >= 0 ? 0.32 : 0.16;
    e.frame = e.t < T0 ? (cb >= 0 ? cb + 4 : m.frWind) : (cb >= 0 ? cb + 5 : m.frStrike);
    if (e.t >= T0 && e.t - dt < T0) {
      const tgt = this.pickTarget(e);
      const crew = BOSS_CREW[d.id];
      if (crew ? crew.haz === 'drum' : d.id === 'mama' || d.id === 'kane') {
        this.hazards.push({ kind: 'drum', x: e.x + e.face * 70, y: e.y, z: 0, vx: e.face * 430, vy: tgt ? clamp((tgt.y - e.y) * 0.6, -45, 45) : 0, t: 0, warn: 0, rot: 0, hit: new Set(), landed: false, gone: false });
        sfx.play('wood'); sfx.play('whoosh'); this.dust(e.x + e.face * 70, e.y, 5);
        this.bubbles = this.bubbles.filter((b) => b.a !== e); this.bubbles.push({ a: e, text: crew?.hazText || (d.id === 'kane' ? 'ROLL OUT!' : 'HOT DELIVERY!'), t: 0, life: 1.3 });
      } else {
        this.hazards.push({ kind: 'chand', cargo: d.id === 'hook', x: tgt ? tgt.x : e.x, y: tgt ? tgt.y : e.y, z: 760, vx: 0, vy: 0, t: 0, warn: 1.0, rot: 0, hit: new Set(), landed: false, gone: false });
        // Bulkhead pounds the floor so hard a second chandelier shakes loose (always once he's raging)
        if (d.id === 'bulkhead' && (e.rage || Math.random() < 0.5)) {
          const o = this.heroes.find((h) => h !== tgt && !h.out); const ox = o ? o.x : clamp((tgt ? tgt.x : e.x) + rnd(-1, 1) * 260, this.lockX() + 120, this.lockX() + VW - 120);
          const oy = o ? o.y : (tgt ? tgt.y : e.y) + rnd(-40, 40);
          if (this.walkable(ox, oy)) this.hazards.push({ kind: 'chand', x: ox, y: oy, z: 760, vx: 0, vy: 0, t: 0, warn: 1.45, rot: 0, hit: new Set(), landed: false, gone: false });
        }
        sfx.play('slam'); this.quake = Math.max(this.quake, d.id === 'bulkhead' ? 14 : 8); this.dust(e.x, e.y, d.id === 'bulkhead' ? 12 : 6);
        this.bubbles = this.bubbles.filter((b) => b.a !== e); this.bubbles.push({ a: e, text: crew?.hazText || (d.id === 'hook' ? 'HEADS UP! CARGO!' : 'LOOK UP!'), t: 0, life: 1.3 });
      }
    }
    if (e.t > T0 + 0.34) { e.set('idle'); e.cool = Math.max(e.cool, 0.4); }
  }
  updateHazards(dt: number) {
    const hurt = (a: Hero | Enemy) => a instanceof Hero ? !a.out && !['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'exit'].includes(a.state) : this.hittable(a) && !a.def.boss;
    for (const hz of this.hazards) {
      hz.t += dt;
      if (hz.kind === 'drum') {
        hz.x += hz.vx * dt; const ny = hz.y + hz.vy * dt; if (this.walkable(hz.x, ny)) hz.y = ny; else hz.vy = 0;
        hz.rot += hz.vx * dt / 26;
        if (Math.random() < dt * 40) this.fx.push({ kind: 'flame', x: hz.x + rnd(-14, 14), y: hz.y + 1, z: rnd(36, 56), vx: -hz.vx * 0.15, vy: 0, vz: rnd(60, 140), t: 0, life: rnd(0.25, 0.45), s: rnd(7, 12) });
        for (const a of [...this.heroes, ...this.enemies]) {
          if (hz.hit.has(a.id) || !hurt(a) || a.z > 46 || Math.abs(a.x - hz.x) > 44 || Math.abs(a.y - hz.y) > 26) continue;
          hz.hit.add(a.id); this.damage(a, 12, null, true, 60, 360); if (a.state === 'fall') a.vx = Math.sign(hz.vx) * 360; sfx.play('thud');
        }
        if (hz.x < this.lockX() - 140 || hz.x > this.lockX() + VW + 140 || hz.t > 5) hz.gone = true;
      } else {
        if (hz.t >= hz.warn) hz.z = Math.max(0, 760 - (hz.t - hz.warn) * 2600);
        if (hz.t >= hz.warn && hz.z <= 0 && !hz.landed) {
          hz.landed = true; this.quake = Math.max(this.quake, 13); this.hitstop = Math.max(this.hitstop, 0.06); sfx.play('glass'); sfx.play('crash'); sfx.play('slam'); this.dust(hz.x, hz.y, 10);
          for (let i = 0; i < (ART.atlas.firefx ? 14 : 26); i++) this.fx.push({ kind: 'shard', x: hz.x + rnd(-50, 50), y: hz.y + rnd(-10, 10), z: rnd(5, 40), vx: rnd(-320, 320), vy: rnd(-40, 40), vz: rnd(150, 520), t: 0, life: 1.1, s: rnd(3, 8), c: i % 4 === 0 ? '#e8b040' : i % 4 === 1 ? '#b0182a' : i % 2 ? '#d8f0ff' : '#ffffff', rot: rnd(0, 6) });
          if (ART.atlas.firefx) for (let i = 0; i < 9; i++) this.fx.push({ kind: 'gem', x: hz.x + rnd(-40, 40), y: hz.y + rnd(-8, 8), z: rnd(10, 50), vx: rnd(-340, 340), vy: rnd(-40, 40), vz: rnd(180, 420), t: 0, life: 1.3, s: rnd(0.22, 0.4), rot: rnd(0, 6), f: Math.random() < 0.5 ? 1 : -1 });
          for (const a of [...this.heroes, ...this.enemies]) {
            if (!hurt(a) || a.z > 60 || Math.abs(a.x - hz.x) > 100 || Math.abs(a.y - hz.y) > 44) continue;
            this.damage(a, 16, null, true, 50, 320); if (a.state === 'fall') a.vx = (Math.sign(a.x - hz.x) || 1) * 300;
          }
        }
        if (hz.landed && hz.t > hz.warn + 2.4) hz.gone = true;
      }
    }
    this.hazards = this.hazards.filter((h) => !h.gone);
  }
  drawHazard(g: CanvasRenderingContext2D, hz: Game['hazards'][number], cx: number, cy: number, front: boolean) {
    const x = hz.x - cx, y = hz.y - cy;
    if (hz.kind === 'drum') {
      if (front) return;
      g.fillStyle = 'rgba(10,5,25,0.4)'; g.beginPath(); g.ellipse(x, y, 30, 8, 0, 0, 7); g.fill();
      g.save(); g.translate(x, y - 27); g.rotate(hz.rot);
      g.fillStyle = '#7a2e18'; g.strokeStyle = '#1a0d0a'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 26, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#b0502a'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 19, 0, 7); g.stroke();
      g.strokeStyle = '#3a1408'; g.lineWidth = 4; g.beginPath(); for (let k = 0; k < 3; k++) { const an = k * Math.PI / 3; g.moveTo(Math.cos(an) * -16, Math.sin(an) * -16); g.lineTo(Math.cos(an) * 16, Math.sin(an) * 16); } g.stroke();
      g.fillStyle = '#c86a3a'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill();
      g.restore();
      return;
    }
    if (!front && !hz.landed) {
      // the shadow grows and darkens under the chandelier before it drops
      const k = Math.min(1, hz.t / hz.warn), blink = Math.floor(hz.t * 10) % 2;
      g.fillStyle = `rgba(10,0,20,${0.25 + 0.4 * k})`; g.beginPath(); g.ellipse(x, y, 40 + 60 * k, (40 + 60 * k) * 0.3, 0, 0, 7); g.fill();
      g.strokeStyle = blink ? '#ff3a2a' : '#ffe14a'; g.lineWidth = 3; g.setLineDash([10, 8]); g.beginPath(); g.ellipse(x, y, 100, 30, 0, 0, 7); g.stroke(); g.setLineDash([]);
      return;
    }
    if (front === !hz.landed) {
      const lz = hz.landed ? 0 : hz.z, yy = y - lz, al = hz.landed ? Math.max(0, Math.min(1, (hz.warn + 2.4 - hz.t) / 0.6)) : 1;
      if (lz > 0 && hz.t < hz.warn) return;   // still up in the dark
      g.save(); g.globalAlpha = al;
      if (!hz.landed) { g.strokeStyle = '#3a2a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, yy - 70); g.lineTo(x, -20); g.stroke(); }
      if (hz.cargo) {
        // a cargo crate dropped off the crane, swinging on its cable; it lands and stays a moment
        const A = ART.atlas.props, k = 1.8; if (!hz.landed) { g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, yy - 120); g.lineTo(x, -20); g.stroke(); }
        if (A) drawFrame(g, A, ART.propFrame.crate, x, yy, false, k, al); g.restore(); return;
      }
      const F = ART.atlas.firefx;
      if (F) {
        if (!hz.landed) {
          // swinging on its snapped cable as it drops
          const sw = Math.sin(hz.t * 9) * 0.06; g.strokeStyle = '#2a1a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, yy - 190); g.lineTo(x, -20); g.stroke();
          drawFrameX(g, F, 9, x, yy, false, 0.9, 0.9, sw, 1, 100);
        } else {
          // crashed: squashes flat, bounces back a little, then lies there in a heap of glass
          const lt = hz.t - hz.warn - 760 / 2600, b = lt < 0.08 ? 0.72 : lt < 0.18 ? 0.72 + (lt - 0.08) * 3.6 : 1;
          drawFrameX(g, F, 10, x, y + 4, hz.x % 2 < 1, 0.9 * (2 - b) * 0.5 + 0.45, 0.9 * b, 0, 1);
          // the candles gutter for a moment
          if (lt < 1.2 && Math.floor(this.time * 20) % 3) { g.fillStyle = '#ffd060'; for (const o of [-60, -28, 50]) g.fillRect(x + o, y - 70 - (o & 7), 3, 5); }
        }
        g.restore(); return;
      }
      const sq = hz.landed ? 0.55 : 1;
      g.translate(x, yy); g.scale(1, sq);
      // gold frame with arms, candles and hanging crystals
      g.fillStyle = '#e8b040'; g.strokeStyle = '#4a2a08'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(0, -34, 74, 14, 0, 0, 7); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-6, -40); g.lineTo(-10, -78); g.lineTo(10, -78); g.lineTo(6, -40); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.ellipse(0, -52, 40, 8, 0, 0, 7); g.fill(); g.stroke();
      for (let k = -3; k <= 3; k++) {
        const cx2 = k * 22; g.fillStyle = '#f8f0e0'; g.fillRect(cx2 - 3, -50 - Math.abs(k) * 2, 6, 12);
        if (!hz.landed) { g.fillStyle = '#ffd060'; g.beginPath(); g.ellipse(cx2, -55 - Math.abs(k) * 2, 3, 5, 0, 0, 7); g.fill(); }
        g.strokeStyle = '#d8f0ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx2, -22); g.lineTo(cx2, -8 - (k & 1) * 6); g.stroke();
        g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(cx2, -10 - (k & 1) * 6); g.lineTo(cx2 - 3, -4 - (k & 1) * 6); g.lineTo(cx2, 2 - (k & 1) * 6); g.lineTo(cx2 + 3, -4 - (k & 1) * 6); g.closePath(); g.fill();
      }
      g.restore();
    }
  }
  // 5. stun openings: Bulkhead charging into a wall sticks there seeing stars
  wallStuck(e: Enemy) {
    e.atk = null; e.set('dizzy'); e.t = -0.8; e.vx = -e.face * 90;
    this.quake = Math.max(this.quake, 12); this.hitstop = Math.max(this.hitstop, 0.1); sfx.play('slam'); sfx.play('crash');
    for (let i = 0; i < 12; i++) this.fx.push({ kind: 'shard', x: e.x + e.face * 40, y: e.y, z: rnd(40, e.height * 0.8), vx: -e.face * rnd(40, 260), vy: rnd(-20, 20), vz: rnd(120, 380), t: 0, life: 0.9, s: rnd(3, 7), c: i % 2 ? '#8a7a8a' : '#c8b8a8', rot: rnd(0, 6) });
    for (const h of this.heroes) this.callout(h, 'HE\'S STUCK! GO!');
  }
  // 6. last stand at 15%: a slow-motion roar, then faster and meaner, and the music drops to drums
  lastStand(e: Enemy) {
    e.last = true; e.rage = true; e.invuln = 0.8; e.atk = null; e.set('taunt'); e.showF = e.def.id === 'bulkhead' ? 2 : 7; e.cool = 0.3;
    this.slow = 0.3; this.slowT = 0.9; this.quake = Math.max(this.quake, 12); this.flashT = 0.2;
    this.banner = 'LAST STAND!'; this.bannerT = 1.8; sfx.play('growl'); sfx.play('boss'); sfx.intense(true);
    this.speak(e, e.def.id === 'bulkhead' ? 'bh_taunt2' : 'v_taunt', 3);
  }
  // 7. reads: spam one move on a boss and they start blocking it, or catch your leg
  static READ = new Set(['attack', 'dashatk', 'jumpatk', 'back', 'launch', 'sweep', 'charge', 'airdash', 'wswing']);
  readMove(e: Enemy, h: Hero) {
    if (!Game.READ.has(h.state)) return false;
    const key = h.state + (h.state === 'attack' ? h.step : ''), now = this.time;
    e.reads = e.reads.filter((r) => now - r[1] < 7); e.reads.push([key, now]); if (e.reads.length > 6) e.reads.shift();
    if (e.reads.length < 5 || e.reads.filter((r) => r[0] === key).length < 4) return false;
    if (!['idle', 'walk', 'recover', 'hurt', 'block'].includes(e.state) || Math.random() > 0.75) return false;
    e.reads = [];
    const kick = ['jumpatk', 'dashatk', 'airdash', 'sweep'].includes(h.state) || (h.state === 'attack' && h.step === 2);
    e.face = Math.sign(h.x - e.x) || e.face; sfx.play('block');
    this.fx.push({ kind: 'spark', x: e.x + e.face * 30, y: e.y, z: Math.max(30, h.z + e.height * 0.5), vx: 0, vy: 0, vz: 0, t: 0, life: 0.08, s: 0.9, c: '#8ad8ff', rot: rnd(0, 6), w: 'hit' });
    if (kick && !h.grabbedBy && h.z < 100 && Math.abs(h.y - e.y) < 30) { h.z = Math.min(h.z, 40); this.startBossGrab(e, h); this.callout(h, 'LEG CAUGHT! MASH!'); return true; }
    e.atk = null; e.set('block'); e.vx = h.face * 100; e.cool = 0; this.hitstop = Math.max(this.hitstop, 0.06);
    this.callout(h, 'READ YOU! MIX IT UP!');
    return true;
  }
  // 8. battle damage: Mama's bandana tears, Bulkhead's spiked collar snaps, then cuts, bruises and torn clothes
  bossTear(e: Enemy, lv: number) {
    const bh = e.def.id === 'bulkhead', z = e.height * 0.88;
    for (let i = 0; i < (lv === 2 ? 12 : 7); i++) this.fx.push({ kind: 'shard', x: e.x + rnd(-10, 10), y: e.y, z: z + rnd(-6, 10), vx: rnd(-200, 200), vy: rnd(-20, 20), vz: rnd(200, 460), t: 0, life: 1, s: bh ? rnd(2, 5) : rnd(5, 10), c: bh ? (i % 2 ? '#c8c8d8' : '#5a5a6a') : (i % 2 ? '#c0282a' : '#8a1018'), rot: rnd(0, 6) });
    if (bh) sfx.play('pipe'); else sfx.play('whoosh');
    if (e.lastHitBy) this.callout(e.lastHitBy, bh ? (lv === 2 ? 'COLLAR SNAPPED!' : 'HE\'S BLEEDING!') : (lv === 2 ? 'BANDANA RIPPED!' : 'BANDANA TORN!'));
  }
  // 9. the big KO: freeze frame, slow-mo zoom, the scream, and cash raining down
  bossKO(e: Enemy, from: Hero | Enemy | null) {
    this.impactT = 0.32; this.impactA = from instanceof Hero ? [from, e] : [e]; this.impactCool = 1.2;
    this.banner = 'K.O.!'; this.bannerT = 2.6; sfx.intense(false); sfx.play('bell');
    for (let i = 0; i < 40; i++) this.fx.push({ kind: 'cash', x: e.x + rnd(-420, 420), y: e.y + rnd(-50, 50), z: rnd(300, 760), vx: rnd(-20, 20), vy: 0, vz: -rnd(70, 140), t: 0, life: 3.4, s: rnd(0.8, 1.2), rot: rnd(0, 6) });
    for (let i = 0; i < 3; i++) { const it = new Item('cash'); it.x = e.x + (i - 1) * 70; it.y = e.y + rnd(-10, 10); it.z = 200 + i * 60; it.vz = 0; it.atlas = ART.atlas.props; it.life = 20; this.items.push(it); }
  }
  enemyWalk(e: Enemy) {
    const d = e.def;
    const st = (d.skates ? 160 : 96) * (d.height / 190);   // one full 4-frame cycle every `st` pixels walked
    return e.ex ? EX.walk[Math.floor(e.walkD / st * 4 + e.seed * 4) & 3] : d.fr.walk[Math.floor(e.walkD / st * 2 + e.seed * 3) & 1];
  }
  chooseAttack(e: Enemy) {
    if (e.weapon) { e.atk = this.weaponAtk(e); return e.atk; }
    const as = e.rage && e.def.rage ? e.def.rage : e.def.attacks; const tot = as.reduce((s, a) => s + a.weight, 0); let r = Math.random() * tot;
    for (const a of as) { r -= a.weight; if (r <= 0) { e.atk = a; return a; } }
    e.atk = as[0]; return as[0];
  }
  // an armed thug swings the pipe / bat with its melee frames: longer reach, more damage
  weaponAtk(e: Enemy): EnemyAttack {
    const w = WEAPONS[e.weapon!]; const m = e.def.attacks.find((a) => a.kind === 'melee') || e.def.attacks[0];
    return { kind: 'melee', wind: 0.42, strike: 0.24, recover: 0.5, reach: Math.round(w.reach * 0.92), dmg: Math.round(w.dmg * 0.8), kd: e.weapon === 'bat', frWind: e.tx ? TX.block : m.frWind, frStrike: e.tx ? TX.hold : m.frStrike, weight: 1 };
  }
  telegraph(e: Enemy) {
    const v = e.def.voice;
    if (e.atk?.kind === 'super') { this.flashT = Math.max(this.flashT, 0.12); sfx.play('growl'); sfx.play('boss'); for (const h of this.heroes) this.callout(h, 'JUMP OR DASH!'); return; }
    if (e.def.boss) { sfx.play('growl'); if (Math.random() < 0.3) this.speak(e, e.def.id === 'bulkhead' ? (Math.random() < 0.5 ? 'bh_taunt1' : 'bh_taunt2') : 'v_taunt'); }
    else if (Math.random() < 0.06) this.speak(e, v === 'v' ? 'v_taunt' : v === 's' ? 'st_taunt' : v === 'g' ? 'g_taunt' : ['t_taunt1', 't_taunt2', 't_taunt3', 't_taunt4'][Math.floor(Math.random() * 4)]);
  }
  // Grease lobs a burning bottle at the nearest hero
  toss(e: Enemy) {
    const tgt = this.pickTarget(e); if (!tgt) return;
    // DJ Halo's boombox blast: a wall of neon equaliser bars that runs along the floor; jump it
    if (e.atk?.proj === 'wave' || e.atk?.proj === 'spark') { this.shots.push({ kind: e.atk.proj, x: e.x + e.face * 70, y: e.y, z: 0, vx: e.face * 430, vy: 0, vz: 0, t: 0, rot: 0, by: e, gone: false }); sfx.play('boss'); this.quake = Math.max(this.quake, 3); return; }
    if (e.atk?.proj === 'wheel') { this.shots.push({ kind: 'wheel', x: e.x + e.face * 60, y: e.y, z: 40, vx: e.face * 540, vy: 0, vz: 120, t: 0, rot: 0, by: e, gone: false }); sfx.play('swing'); return; }
    const T = 0.8, z = e.height * 0.8;
    this.shots.push({ kind: 'molotov', x: e.x + e.face * 30, y: e.y, z, vx: (tgt.x - e.x - e.face * 30) / T, vy: (tgt.y - e.y) / T, vz: -z / T + 0.5 * GRAV * T, t: 0, rot: 0, by: e, gone: false });
    sfx.play('swing'); if (Math.random() < 0.35) this.speak(e, 'g_taunt');
  }
  updateShots(dt: number) {
    for (const s of this.shots) {
      s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.kind === 'molotov') {
        s.vz -= GRAV * dt; s.z += s.vz * dt; s.rot += dt * 14;
        if (Math.random() < 0.5) this.fx.push({ kind: 'flame', x: s.x, y: s.y, z: s.z + 10, vx: 0, vy: 0, vz: 40, t: 0, life: 0.25, s: 6 });
        if (s.z <= 0) { s.gone = true; this.fires.push({ x: s.x, y: s.y, t: 0, life: 1.9, ph: rnd(0, 6), fl: Math.random() < 0.5, smash: true }); sfx.play('glass'); sfx.play('whoosh'); this.quake = Math.max(this.quake, 3);
          for (let i = 0; i < 8; i++) this.fx.push({ kind: 'shard', x: s.x, y: s.y, z: 6, vx: rnd(-200, 200), vy: rnd(-30, 30), vz: rnd(100, 300), t: 0, life: 0.6, s: rnd(3, 6), c: '#8adf9a', rot: rnd(0, 6) }); }
      } else if (s.kind === 'wave' || s.kind === 'spark') {
        const en = s.by as Enemy;
        for (const h of this.heroes) {
          if (h.out || h.invuln > 0 || h.z > 40 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special', 'super', 'team'].includes(h.state)) continue;
          if (Math.abs(h.y - s.y) < 34 && Math.abs(h.x - s.x) < 40) { this.damage(h, en.atk?.dmg || 12, en, true, 60, 300); h.invuln = Math.max(h.invuln, 0.5); }
        }
        if (s.x < this.cam.x - 120 || s.x > this.cam.x + VW + 120 || s.t > 3) s.gone = true;
      } else if (s.kind === 'bike') {
        // Brick's thrown motorbike: flattens every thug in its path, smashes where it lands
        s.vz -= GRAV * 0.55 * dt; s.z += s.vz * dt; s.rot += Math.sign(s.vx) * dt * 5;
        for (const e of this.enemies) {
          if (s.hits!.has(e.id) || !this.hittable(e) && e.state !== 'block' && e.state !== 'hold') continue;
          if (Math.abs(e.y - s.y) > 44 || Math.abs(e.x - s.x) > 80 || s.z > 190) continue;
          s.hits!.add(e.id); if (e.state === 'hold') this.releaseHold(e, false); this.damage(e, 24, s.by as Hero, true, 120, 360); this.quake = Math.max(this.quake, 6); sfx.play('hit');
        }
        if (s.z <= 0) { s.gone = true; this.wreckBike(s.x, s.y, 0); }
        if (s.x < this.cam.x - 200 || s.x > this.cam.x + VW + 200) s.gone = true;
      } else if (s.kind === 'wheel') {
        // Kane's wheel rolls along the floor, bouncing, flattening anyone in its way; jump it
        s.vz -= GRAV * dt; s.z += s.vz * dt; if (s.z <= 0) { s.z = 0; s.vz = Math.abs(s.vz) > 120 ? -s.vz * 0.45 : 0; this.dust(s.x, s.y, 0.6); }
        s.rot += s.vx * dt / 34;
        const en = s.by as Enemy;
        for (const h of this.heroes) {
          if (h.out || h.invuln > 0 || h.z > 46 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special', 'super', 'team'].includes(h.state)) continue;
          if (Math.abs(h.y - s.y) < 28 && Math.abs(h.x - s.x) < 44) { this.damage(h, en.atk?.dmg || 13, en, true, 50, 320); h.invuln = Math.max(h.invuln, 0.5); }
        }
        if (s.x < this.cam.x - 120 || s.x > this.cam.x + VW + 120 || s.t > 3) s.gone = true;
      } else {
        for (const e of this.enemies) {
          if (!this.hittable(e) && e.state !== 'block' && e.state !== 'hold') continue;
          if (Math.abs(e.y - s.y) > 40 || Math.abs(e.x - s.x) > 56) continue;
          s.gone = true; if (e.state === 'hold') this.releaseHold(e, false); this.damage(e, WEAPONS.knife.dmg, s.by as Hero, true, 50, 260); sfx.play('knife'); break;
        }
        if (s.x < this.cam.x - 80 || s.x > this.cam.x + VW + 80) s.gone = true;
      }
    }
    this.shots = this.shots.filter((s) => !s.gone);
    for (const f of this.fires) {
      f.t += dt;
      if (Math.random() < dt * (ART.atlas.firefx ? 8 : 40)) this.fx.push({ kind: 'flame', x: f.x + rnd(-60, 60), y: f.y + rnd(-14, 14), z: ART.atlas.firefx ? rnd(30, 70) : 0, vx: rnd(-10, 10), vy: 0, vz: rnd(60, 140), t: 0, life: rnd(0.2, 0.4), s: rnd(3, 6) });
      for (const h of this.heroes) {
        if (h.out || h.invuln > 0 || h.z > 40 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'super', 'team'].includes(h.state)) continue;
        if (Math.abs(h.x - f.x) < 72 && Math.abs(h.y - f.y) < 26) { this.damage(h, 8, null, true, 30, 330); h.invuln = 0.4; }
      }
    }
    this.fires = this.fires.filter((f) => f.t < f.life);
  }
  enemyStrike(e: Enemy, a: EnemyAttack, reach: number) {
    for (const h of this.heroes) {
      // just-dodge: dashing through a blow that would have landed = a beat of slow motion and some heat back
      if (!h.out && !e.hitIds.has(h.id) && h.state === 'dash' && h.invuln > 0 && !h.cpu) {
        const dx0 = (h.x - e.x) * e.face;
        if (dx0 >= -20 && dx0 <= reach && Math.abs(h.y - e.y) <= 24 && h.z <= 80) {
          e.hitIds.add(h.id); h.invuln = Math.max(h.invuln, 0.3); this.addHeat(h, 10); h.score += 200; this.callout(h, 'JUST DODGE!');
          if (this.slowT <= 0) { this.slow = 0.35; this.slowT = 0.3; } sfx.play('dash');
          this.fx.push({ kind: 'ring', x: h.x, y: h.y, z: h.height * 0.5, vx: 0, vy: 0, vz: 0, t: 0, life: 0.25, s: 70, c: '#8ad8ff' });
          continue;
        }
      }
      if (h.out || e.hitIds.has(h.id) || h.invuln > 0 || ['fall', 'bounce', 'down', 'getup', 'dead', 'respawn', 'dropin', 'landing', 'arrive', 'special'].includes(h.state)) continue;
      const dx = (h.x - e.x) * e.face;
      if (dx < -20 || dx > reach) continue;
      if (Math.abs(h.y - e.y) > 24 || h.z > 80) continue;
      e.hitIds.add(h.id);
      this.damage(h, a.dmg, e, !!a.kd, 40, 300, a.kind === 'smash' || a.kind === 'lunge' || a.reach < 110);
      if (e.weapon) { sfx.play('pipe'); if (--e.wuses <= 0) { for (let i = 0; i < 6; i++) this.fx.push({ kind: 'shard', x: e.x + e.face * 50, y: e.y, z: e.height * 0.5, vx: rnd(-200, 200), vy: rnd(-20, 20), vz: rnd(150, 400), t: 0, life: 0.8, s: rnd(4, 8), c: e.weapon === 'bat' ? '#b07a3a' : '#9aa2b0', rot: rnd(0, 6) }); e.weapon = null; sfx.play('crash'); } }
    }
  }

  // ---------- waves / exits ----------
  updateWaves(dt: number) {
    const W = this.room.waves;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]; p.at -= dt;
      if (p.at <= 0) { this.pending.splice(i, 1); this.spawnEnemy(p.s.type, p.s.x, p.s.y, p.s.enter || 'here', p.wave, p.s.v || 0); }
    }
    if (this.godWaves === 'off') { if (this.waveLive) { this.waveLive = false; this.lock = null; } return; }
    // God mode 'only one type': every thug in a normal wave is swapped for the picked one (boss waves stay as they are)
    const only = (s: any, w: any) => (this.godWaves !== 'normal' && !w.boss && !ENEMIES[s.type]?.boss ? { ...s, type: this.godWaves, v: 0 } : s);
    if (this.waveLive) {
      const cw = W[this.waveI];
      if (cw.boss && !this.pending.some((p) => p.wave === this.waveI && ENEMIES[p.s.type]?.boss) && !this.enemies.some((e) => e.def.boss && (e.hp > 0 || e.state === 'bossdie'))) {
        // the boss is down: the rest of the gang gives up
        this.pending = this.pending.filter((p) => p.wave !== this.waveI);
        for (const e of this.enemies) if (e.hp > 0 && e.state !== 'flee') { e.hp = 0; this.knock(e, e.x < this.cam.x + VW / 2 ? -1 : 1, 60, 260); }
      }
      const left = this.enemies.filter((e) => e.wave === this.waveI && (!(e.hp <= 0) || e.state === 'bossdie')).length + this.pending.filter((p) => p.wave === this.waveI).length;
      if (left === 0) {
        const w = W[this.waveI];
        this.waveLive = false; this.lock = null; this.waveI++; this.waveProg[this.room.id] = this.waveI;
        if (w.boss) { this.bossDead = true; this.slow = 0.35; this.slowT = 1.6; this.result = 'clear'; this.resultT = 0; this.onEvent('clear'); sfx.play('ko'); for (const h of this.heroes) if (!h.out && h.state !== 'dead') { if (h.held) { h.held = null; } h.team = null; h.grabbedBy = null; h.z = 0; h.set('victory'); } }
        else if (this.waveI < W.length || this.room.exits.length) { this.goT = 3; sfx.play('go'); sfx.say('a_go', 2); const hh = this.heroes.filter((h) => !h.out && !h.cpu); if (hh.length && Math.random() < 0.4) { const h = hh[Math.floor(Math.random() * hh.length)]; setTimeout(() => this.speak(h, this.vo(h, 'taunt'), 2), 1100); } }
        if (this.waveI >= W.length) this.roomsDone.add(this.room.id);
      }
      return;
    }
    if (this.waveI < W.length) {
      const w = W[this.waveI];
      // sometimes part of the next wave is already standing about in a gang, out of sight up ahead
      if ((!this.pre || this.pre.room !== this.room.id || this.pre.wave !== this.waveI) && w.cam && !w.boss && this.room.id !== 'test') {
        const pre = this.pre = { room: this.room.id, wave: this.waveI, idx: new Set<number>() };
        const gx = clamp(w.cam[0], 0, this.room.w - VW) + VW * rnd(0.62, 0.76);
        if (Math.random() < 0.45 && gx - 130 > this.cam.x + VW + 30) {
          const cand = w.spawns.map((s, i) => ({ s, i })).filter(({ s }) => !ENEMIES[s.type]?.boss && (s.delay || 0) <= 1.5 && s.enter !== 'door').slice(0, 3);
          if (cand.length >= 2) cand.forEach(({ s, i }, k) => {
            const x = gx + (k - (cand.length - 1) / 2) * 75 + rnd(-12, 12); if (!this.walkable(x, s.y)) return;
            const o = only(s, w); const e = this.spawnEnemy(o.type, x, s.y, 'here', this.waveI, o.v || 0); e.set('loiter'); e.face = Math.sign(gx - x) || -1; pre.idx.add(i);
          });
        }
      }
      if (this.heroes.some((h) => !h.out && inR(w.trigger, h.x, h.y))) {
        this.waveLive = true; this.lock = w.cam ? { x: clamp(w.cam[0], 0, this.room.w - VW), y: w.cam[1] < 0 ? -1 : clamp(w.cam[1], 0, this.room.h - VH) } : null;
        const pre = this.pre && this.pre.room === this.room.id && this.pre.wave === this.waveI ? this.pre.idx : null;
        { const can = w.spawns.filter((s, i) => !pre?.has(i) && ART.motoFrame[only(s, w).type + '0'] !== undefined && !s.roof && s.enter !== 'door' && s.enter !== 'here').length;
          this.bikePair = this.room.bikes && !w.side && !w.boss && can >= 2 && Math.random() < 0.5 ? (Math.random() < 0.5 ? 'bikeL' : 'bikeR') : null; this.bikeN = 0; }
        let firstBike = -1;
        w.spawns.forEach((s, i) => { if (pre?.has(i)) return; const o = only(s, w), enter = this.entryMode(o as Spawn, w); let at = s.delay || 0;
          if (enter === 'bikeL' || enter === 'bikeR') { if (firstBike < 0) firstBike = at; else at = firstBike + 0.45; }
          this.pending.push({ at, s: { ...o, enter }, wave: this.waveI }); });
        this.wakeGang(this.waveI);
        if (w.say) { this.banner = w.say; this.bannerT = 2; }
      }
    }
  }
  exitOpen(ex: Exit) { return ex.always || this.godWaves === 'off' || this.waveI >= this.room.waves.length || (ex.afterWave !== undefined && this.waveI > ex.afterWave && !this.waveLive); }
  updateExits() {
    if (this.nextRoom || this.result) return;
    for (const ex of this.room.exits) {
      if (!this.exitOpen(ex)) continue;
      for (const h of this.heroes) {
        if (h.out || h.cpu || !['idle', 'walk', 'climb'].includes(h.state)) continue;
        if (!inR(ex.r, h.x, h.y)) continue;
        if (ex.mode === 'walk' || h.pad.upP || (ex.mode === 'up' && h.state === 'climb' && h.pad.y < 0) || (ex.mode === 'down' && h.pad.downP) || h.pad.attackP && false) {
          const kind = ex.fall ? 'fall' : ex.sound === 'climb' || this.onLadder(h) ? 'climb' : ex.mode === 'walk' ? 'walk' : 'door';
          this.nextRoom = { exit: ex, t: 0, kind, glass: false }; this.fadeDir = 0; this.fade = 0;
          for (const o of this.heroes) { o.exitX = ex.mark ? ex.mark[0] : (ex.r.x0 + ex.r.x1) / 2; o.vx = o.vy = 0; if (o.held) { o.held.set('idle'); o.held.holder = null; o.held = null; } }
          sfx.play(kind === 'fall' ? 'jump' : ex.sound || 'door'); return;
        }
      }
    }
  }



  static EXIT_T: Record<string, number> = { fall: 0.95, door: 0.55, climb: 0.6, walk: 0.45 };
  exitAnim(nr: { exit: Exit; t: number; kind: string; glass: boolean }, dt: number) {
    const t = nr.t;
    for (const h of this.heroes) {
      if (h.out || h.state === 'dead') continue;
      const d = h.def; h.state = 'exit'; h.t = t;
      const walkF = h.h4 ? walk4(h, t * 14) : h.hw ? HX.walk[Math.floor(t * 14) % 8] : d.fr.walk[Math.floor(t * 9) % 4];
      if (nr.kind === 'door') {
        // walk into the doorway with your back to us and fade into the dark inside
        h.frame = h.h3 ? HX3.back[Math.floor(t * 9) % 4] : walkF;
        h.x += (h.exitX - h.x) * Math.min(1, dt * 6); h.y -= 46 * dt; h.fadeOut = Math.min(1, t / 0.5);
      } else if (nr.kind === 'climb') {
        // hand over hand up the ladder with your back to us (the climb pose mirrored on alternate pulls)
        const pull = Math.floor(t * 7) % 2; if (h.h4) this.ladderFrame(h, t * 4.6); else if (h.h3) { h.frame = HX3.climb[pull]; h.face = pull ? -1 : 1; } else h.frame = h.h2 ? (pull ? HX.lift : HX2.victory) : d.fr.jump;
        h.x += (h.exitX - h.x) * Math.min(1, dt * 8); h.y -= 120 * dt; h.fadeOut = Math.max(0, Math.min(1, (t - 0.2) / 0.4));
      } else if (nr.kind === 'walk') {
        const dir = nr.exit.arrow === 'left' ? -1 : nr.exit.arrow === 'right' ? 1 : h.face; h.face = dir;
        h.frame = walkF; h.x += dir * 260 * dt; h.fadeOut = Math.min(1, t / 0.45);
      } else {
        // the skylight: crouch, leap up onto the glass roof and crash feet first through a pane
        // (GZ = how high the glass is above the floor line the hero stands on)
        const GZ = 120;
        if (t < 0.02 || !this.skyY0) this.skyY0 = h.y;
        const gy = this.skyY0 - 40;
        h.x += (h.exitX - h.x) * Math.min(1, dt * 3);
        if (t < 0.16) { h.frame = h.hx ? HX.crouch : d.fr.idle; h.z = 0; }
        else if (t < 0.5) { h.frame = d.fr.jump; h.z = 230 * Math.sin(((t - 0.16) / 0.34) * Math.PI / 2); h.y += (gy - h.y) * Math.min(1, dt * 9); }
        else {
          const q = (t - 0.5) / 0.45; h.z = 230 - q * q * 900; h.y = gy; h.frame = h.h3 ? HX3.drop : d.fr.jump;
          if (h.z <= GZ && !nr.glass) {
            // feet hit the pane: it bursts, glass sprays up and rains down the slope, and the hero drops through the hole
            nr.glass = true; sfx.play('shatter'); sfx.play('glass'); sfx.play('crash'); this.quake = Math.max(this.quake, 10); this.hitstop = Math.max(this.hitstop, 0.05);
            this.skyHole = { x: h.x, y: gy - GZ, t: 0 };
            for (let i = 0; i < 26; i++) this.fx.push({ kind: 'shard', x: h.x + rnd(-55, 55), y: gy - GZ + rnd(-4, 30), z: rnd(0, 20), vx: rnd(-300, 300), vy: rnd(-10, 40), vz: rnd(150, 560), t: 0, life: rnd(0.7, 1.1), s: rnd(3, 9), c: i % 3 ? '#bfe6ff' : '#ffffff', rot: rnd(0, 6) });
            for (let i = 0; i < 8; i++) this.fx.push({ kind: 'spark', x: h.x + rnd(-40, 40), y: gy - GZ + 2, z: rnd(0, 30), vx: 0, vy: 0, vz: 0, t: 0, life: 0.12, s: 0.5, rot: rnd(0, 6) });
          }
          if (nr.glass && nr.t > 0.66 && !(nr as any).tinkle) { (nr as any).tinkle = true; sfx.play('glass'); }
        }
      }
    }
  }
  // ---------- where to go next ----------
  static ROUTE: Record<string, string> = { street: 'alley', diner: 'street', basement: 'street', alley: 'roof', roof: 'cinema', quay: 'warehouse', warehouse: 'stacks', coldstore: 'warehouse', stacks: 'crane', crane: 'ship' };
  static HOWTO: Record<string, string> = { quay: 'INTO WAREHOUSE 9: PRESS UP AT THE DOOR', warehouse: 'UP THE STAIRS TO THE YARD DOOR', coldstore: 'BACK OUT TO THE WAREHOUSE', stacks: 'CLIMB THE STACKS TO THE CRANE', crane: 'JUMP DOWN ONTO THE SHIP!', street: 'ON PAST THE ROADBLOCK TO THE ALLEY BY THE POOL HALL: PRESS UP', diner: 'BACK OUT TO THE STREET: PRESS UP AT THE DOOR', basement: 'BACK UP THE LADDER TO THE STREET', alley: 'CLIMB TO THE TOP: PRESS UP AT THE ROOF LADDER', roof: 'SMASH IN THROUGH THE SKYLIGHT: PRESS UP ON IT' };
  mainExit() { const to = Game.ROUTE[this.room.id]; return this.room.exits.find((e) => e.to === to) || null; }
  objective(): { text: string; target: { x: number; y: number } | null; exit: Exit | null; dir: string } | null {
    if (this.result || this.vs || this.intro || this.room.id === 'test') return null;
    const h = this.heroes.find((x) => !x.out && !x.cpu) || this.heroes.find((x) => !x.out); if (!h) return null;
    const R = this.room;
    if (this.waveLive) {
      const boss = this.enemies.find((e) => e.def.boss && e.hp > 0);
      const n = this.enemies.filter((e) => e.hp > 0 && !e.gone).length + this.pending.length;
      return { text: boss ? 'BEAT ' + boss.def.name + '!' : 'BEAT THE GANG: ' + n + ' LEFT', target: null, exit: null, dir: '' };
    }
    if (this.waveI < R.waves.length) {
      const w = R.waves[this.waveI].trigger;
      const tx = clamp(h.x, w.x0 + 90, w.x1 - 40), ty = clamp(h.y, w.y0 + 12, w.y1 - 10);
      const across = Math.abs(tx - h.x) >= Math.abs(ty - h.y);
      const dir = across ? (tx > h.x ? 'right' : 'left') : ty < h.y ? 'up' : 'down';
      const text = across ? 'KEEP GOING ' + (dir === 'right' ? '▶' : '◀') : dir === 'up' ? 'CLIMB UP THE STAIRS' : 'HEAD BACK DOWN';
      return this.guideStep(h, ty) || { text, target: { x: tx, y: ty }, exit: null, dir };
    }
    const ex = this.mainExit();
    if (!ex || !this.exitOpen(ex)) return R.id === 'cinema' || R.id === 'ship' ? null : { text: 'LOOK AROUND', target: null, exit: null, dir: '' };
    const m = ex.mark ? { x: ex.mark[0], y: (ex.r.y0 + ex.r.y1) / 2 } : { x: (ex.r.x0 + ex.r.x1) / 2, y: (ex.r.y0 + ex.r.y1) / 2 };
    return this.guideStep(h, m.y) || { text: Game.HOWTO[R.id] || 'NEXT: ' + (ex.label || ''), target: m, exit: ex, dir: 'exit' };
  }
  // the next step up when the goal is on a higher level: the stairs / ladder for the level you're standing on
  guideStep(h: Hero, goalY: number): { text: string; target: { x: number; y: number }; exit: null; dir: string; stair?: number[] } | null {
    const G = this.room.guide; if (!G || goalY > h.y - 50) return null;
    const lad = this.onLadder(h);
    const s = G.find((q) => !!q.ladder === lad && h.y >= q.y0 && h.y <= q.y1); if (!s) return null;
    const dx = s.x - h.x, dy = s.y - h.y; const near = Math.hypot(dx, dy) < 40;
    const dir = s.stair && (lad || near) ? 'stair' : Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy < 0 ? 'up' : 'down';
    return { text: s.text, target: { x: s.x, y: s.y }, exit: null, dir, stair: s.stair };
  }
  // off-screen pointer at the edge of the screen toward the next goal, or chevrons on the floor when it's on screen
  drawPointer(g: CanvasRenderingContext2D) {
    const o = this.objective(); if (!o || !o.target || this.nextRoom) return;
    const sx = o.target.x - this.cam.x, sy = o.target.y - this.cam.y, pul = 0.5 + 0.5 * Math.sin(this.time * 8), big = this.goT > 0 ? 1.4 : 1;
    const on = sx > 20 && sx < VW - 20 && sy > 60 && sy < VH - 10;
    g.save();
    if (!on) {
      const cx = VW / 2, cy = VH / 2 + 40, dx = sx - cx, dy = sy - cy;
      const k = Math.min((VW / 2 - 50) / Math.max(1, Math.abs(dx)), (VH / 2 - 90) / Math.max(1, Math.abs(dy)));
      const px = cx + dx * k, py = cy + dy * k, a = Math.atan2(dy, dx);
      g.translate(px, py); g.scale(big, big);
      g.fillStyle = 'rgba(10,4,25,0.65)'; g.beginPath(); g.arc(0, 0, 30, 0, Math.PI * 2); g.fill();
      g.rotate(a); g.translate(pul * 6, 0);
      g.fillStyle = '#ffe14a'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(22, 0); g.lineTo(-6, -18); g.lineTo(-6, -8); g.lineTo(-20, -8); g.lineTo(-20, 8); g.lineTo(-6, 8); g.lineTo(-6, 18); g.closePath(); g.stroke(); g.fill();
      g.rotate(-a); g.font = '9px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeText('GO', 0, 44); g.fillStyle = '#ffe14a'; g.fillText('GO', 0, 44);
    }
    // glowing steps running up the next flight of stairs, with a ring and a label at the foot
    const stp = (o as { stair?: number[] }).stair;
    if (stp) {
      const [xb, yb, xt, yt] = stp; const L = Math.hypot(xt - xb, yt - yb), a = Math.atan2(yt - yb, xt - xb);
      g.save(); g.translate(xb - this.cam.x, yb - this.cam.y);
      g.globalAlpha = 0.5 + 0.3 * pul; g.strokeStyle = '#ffe14a'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 0, 40 + pul * 6, 12 + pul * 2, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1; g.font = '10px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a0d2a'; g.strokeText('STAIRS', 0, 30); g.fillStyle = '#ffe14a'; g.fillText('STAIRS', 0, 30);
      g.rotate(a); g.lineCap = 'round'; g.lineJoin = 'round';
      const n = Math.floor(L / 46), ph = (this.time * 1.6) % 1;
      for (let i = 0; i < n; i++) {
        const u = (i + ph) / n; const px = u * L; const k = Math.sin(u * Math.PI);
        g.globalAlpha = 0.25 + 0.75 * k; g.strokeStyle = '#1a0d2a'; g.lineWidth = 9; g.beginPath(); g.moveTo(px - 10, -13); g.lineTo(px + 4, 0); g.lineTo(px - 10, 13); g.stroke();
        g.strokeStyle = '#ffe14a'; g.lineWidth = 5; g.stroke();
      }
      g.restore();
    }
    if (on && !o.exit && o.dir !== 'stair') {
      // chevrons on the floor pointing the way
      const d = o.dir, ang = d === 'right' ? 0 : d === 'left' ? Math.PI : d === 'up' ? -Math.PI / 2 : Math.PI / 2;
      g.translate(sx, sy); g.rotate(ang); g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + 0.65 * ((Math.floor(this.time * 6) + i) % 3 === 2 ? 1 : 0.3); g.strokeStyle = '#ffe14a'; g.beginPath(); g.moveTo(-26 + i * 18, -14); g.lineTo(-14 + i * 18, 0); g.lineTo(-26 + i * 18, 14); g.stroke(); }
    }
    g.restore();
  }

  // ---------- fight visuals ----------
  // what kind of blow landed, read from the attacker's state: drives burst colour, size and extras
  hitStyle(from: Hero | Enemy | null): string {
    if (!(from instanceof Hero)) return 'enemy';
    const st = from.state;
    if (st === 'super' || st === 'team') return 'super';
    if (st === 'special') return 'special';
    if (st === 'wswing' || st === 'wthrow') return 'weapon';
    if (st === 'attack') return from.def.combo[from.step]?.w || 'jab';
    if (st === 'grab' || st === 'sweep' || st === 'gswing') return 'kick';
    if (st === 'jumpatk' || st === 'airdash' || st === 'dashatk') return 'kick';
    return 'fin';
  }
  impact(e: Hero | Enemy, dir: number, dmg: number, kd: boolean, from: Hero | Enemy | null, low: boolean) {
    const st = this.hitStyle(from);
    const wpn = st === 'weapon' && from instanceof Hero ? from.weapon || 'pipe' : '';
    const big = kd || st === 'fin' || st === 'special' || st === 'super' || st === 'weapon';
    // the spark sits where the fist meets the body (the attacker's hand height), not in the middle of the target
    let z = e.z + e.height * (low ? 0.38 : 0.62);
    if (from instanceof Hero && !low && (st === 'jab' || st === 'fin' || st === 'kick')) { const hp = this.handPos(from, from.frame); z = clamp(from.z - hp[1], e.z + e.height * 0.3, e.z + e.height * 0.86); }
    const x = e.x - dir * Math.min(30, e.height * 0.13), y = e.y;
    const col = ({ jab: '#ffe14a', kick: '#ffe14a', fin: '#ffb03a', weapon: '#ffd23a', special: from instanceof Hero ? from.def.colour : '#ff6ad8', super: '#ff4ad0', enemy: '#ff5a4a' } as Record<string, string>)[st];
    const s = Math.min(2.3, 0.7 + dmg / 18 + (kd ? 0.35 : 0) + (st === 'super' ? 0.4 : 0));
    // 1. layered starburst + speed lines in the direction of the blow
    if (big) {
      // heavy blows: the same little gold hit star, just bigger and held a touch longer (no comic starburst box)
      this.fx.push({ kind: 'spark', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.11, s: Math.min(1.9, 1.2 + s * 0.2), c: '#ffe14a', rot: rnd(0, 6), w: 'hit' });
      this.fx.push({ kind: 'glow', x: e.x, y: e.y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.24 + s * 0.05, s, c: col });
    } else this.fx.push({ kind: 'spark', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.08, s: st === 'kick' ? 1.15 : 0.95, c: '#ffe14a', rot: rnd(0, 6), w: 'hit' });
    // white hit sparks (6 Dec, to match NEON WARD): fine white streaks spray off the contact point with the blow,
    // slow down and drop, over a quick thin white starburst; heavies throw more and longer ones. The gold star stays underneath.
    { const heavy = big || st === 'kick', ns = heavy ? 9 + Math.floor(Math.random() * 4) : 5 + Math.floor(Math.random() * 2), sp = heavy ? 1.35 : 1;
      this.fx.push({ kind: 'wburst', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: heavy ? 0.09 : 0.06, s: heavy ? 1.25 : 0.9, rot: rnd(0, 6) });
      for (let i = 0; i < ns; i++) { const a = rnd(-0.85, 0.85), v = rnd(260, 620) * sp; this.fx.push({ kind: 'streak', x, y: y + rnd(-3, 3), z: z + rnd(-6, 6), vx: dir * Math.cos(a) * v, vy: rnd(-40, 40), vz: Math.sin(a) * v * 0.8 + rnd(20, 120), t: 0, life: rnd(0.2, 0.34) * (heavy ? 1.3 : 1), s: heavy ? rnd(1, 1.6) : rnd(0.7, 1.1) }); } }
    const n = 0;
    for (let i = 0; i < n; i++) this.fx.push({ kind: 'drop', x, y: y + rnd(-5, 5), z: z + rnd(0, 24), vx: dir * rnd(140, 380), vy: rnd(-25, 25), vz: rnd(60, 300), t: 0, life: rnd(0.4, 0.65), s: rnd(2, 4.2), c: i % 3 ? '#d8ecff' : '#ffffff' });
    if (e instanceof Enemy && !e.hatGone && (e.hp <= 0 || (kd && Math.random() < 0.35))) {
      e.hatGone = true;
      const hat = ({ rivet: 'bandana', strobe: 'shades', spoke: 'cap', vixie: 'shades', static: 'cap', grease: 'cap', bulkhead: 'shades', mama: 'bandana' } as Record<string, string>)[e.def.id] || 'cap';
      const hc = ({ rivet: '#c8302a', strobe: '#1a1a24', spoke: '#2a2a34', vixie: '#ff4ad0', static: '#3a6aff', grease: '#e8e8e8', bulkhead: '#101018', mama: '#7a2a1a' } as Record<string, string>)[e.def.id] || '#333';
      this.fx.push({ kind: 'hat', x: e.x, y: e.y, z: e.z + e.height * 0.92, vx: dir * rnd(140, 280), vy: rnd(-12, 12), vz: rnd(360, 520), t: 0, life: 3.2, s: 1, w: hat, c: hc, rot: 0 });
    }
    // 10. weapons: pipe clangs with sparks, the bat splinters, the knife leaves a glint
    if (wpn === 'pipe') { for (let i = 0; i < 7; i++) this.fx.push({ kind: 'drop', x, y, z, vx: rnd(-1, 1) * 380, vy: rnd(-20, 20), vz: rnd(80, 420), t: 0, life: rnd(0.25, 0.45), s: 2.5, c: '#ffd860', w: 'spark' }); this.fx.push({ kind: 'ring', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.22, s: 70, c: '#ffffff' }); }
    if (wpn === 'bat') for (let i = 0; i < 6; i++) this.fx.push({ kind: 'shard', x, y, z, vx: dir * rnd(60, 300), vy: rnd(-20, 20), vz: rnd(150, 380), t: 0, life: 0.8, s: rnd(3, 6), c: i % 2 ? '#c08a48' : '#8a5a2a', rot: rnd(0, 6) });
    if (wpn === 'knife') this.fx.push({ kind: 'glint', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.2, s: 1, f: dir });
    // 5. camera kicks the way the blow travels; heavy blows punch the zoom in
    if (kd) { const k = 8 * Math.min(1.6, s); this.kickX = dir * k; this.kickY = -k * 0.3; this.kickT = 0; }
    if (kd && from instanceof Hero) { this.pulse = Math.max(this.pulse, st === 'super' ? 0.07 : 0.045); if (this.zoom < 1.01) { this.zoomAt.x = e.x; this.zoomAt.y = e.y - e.height * 0.5; } }
    // 2. anime impact frame on finishing blows
    const bigKO = st === 'fin' || st === 'special' || st === 'super' || st === 'weapon';
    if (from instanceof Hero && S.shake && this.impactCool <= 0 && ((e.hp <= 0 && bigKO) || (e instanceof Enemy && e.def.boss && kd && (st === 'super' || st === 'special')))) { this.impactT = 0.09; this.impactA = [from, e]; this.impactCool = 0.6; }
  }
  // 3. a swoosh that follows the shape of the move
  smear(h: Hero, w: string, reach: number) {
    const c = w.startsWith('w_') ? (w === 'w_bat' ? '#e8c890' : w === 'w_knife' ? '#ffffff' : '#d8e4f0') : w === 'fin' ? h.def.colour : '#ffffff';
    // the jab's streak sits right on the fist, measured from the punch frame itself
    const fist = w === 'jab' ? enemyHand(h.atlas, h.frame, h.height) : undefined;
    this.fx.push({ kind: 'smear', x: h.x, y: h.y + 1, z: h.z, vx: 0, vy: 0, vz: 0, t: 0, life: w === 'jab' ? 0.1 : 0.15, s: reach, c, f: h.face, w: h.def.id + ':' + w, h: h.height, hx: fist?.[0], hy: fist?.[1] });
  }
  // 7. heavy landings crack the floor, ring out dust and rattle the props
  slamFx(x: number, y: number, s: number) {
    this.fx.push({ kind: 'crack', x, y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 6, s, rot: Math.random() * 1000 });
    this.fx.push({ kind: 'ring', x, y, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0.45, s: 120 * s, c: '#e0d0b8' });
    for (let i = 0; i < 6 * s; i++) { const a = rnd(0, Math.PI * 2); this.fx.push({ kind: 'dust', x: x + Math.cos(a) * 30, y: y + Math.sin(a) * 8, z: 2, vx: Math.cos(a) * rnd(160, 280) * s, vy: Math.sin(a) * 40, vz: rnd(10, 40), t: 0, life: rnd(0.4, 0.6), s: rnd(10, 18) }); }
    for (let i = 0; i < 4 * s; i++) this.fx.push({ kind: 'shard', x: x + rnd(-30, 30), y: y + rnd(-6, 6), z: 2, vx: rnd(-200, 200), vy: rnd(-20, 20), vz: rnd(150, 330), t: 0, life: 0.7, s: rnd(2, 4), c: '#6a5a6a', rot: rnd(0, 6) });
    for (const p of this.props) if (!p.gone && Math.abs(p.x - x) < 220 * s && Math.abs(p.y - y) < 120) p.shake = Math.max(p.shake, 0.25);
  }
  // 8. a thug flying past a shop window / phone box / jukebox at speed smashes through it
  checkBreak(e: Enemy) {
    const B = this.room.breaks; if (!B || Math.abs(e.vx) < 240 || this.walkable(e.x, e.y - 46)) return;
    B.forEach((b, i) => {
      const key = this.room.id + i; if (this.broken.has(key) || e.x < b.x0 + 8 || e.x > b.x1 - 8 || e.y < b.y1 - 30 || e.y > b.y1 + 230) return;
      this.broken.add(key); this.quake = Math.max(this.quake, 9); this.hitstop = Math.max(this.hitstop, 0.07);
      const glass = b.kind === 'glass';
      if (b.kind === 'metal' || b.kind === 'brick') { this.wallDent(e, b); return; }
      sfx.play('crash');
      for (let j = 0; j < (glass ? 26 : 14); j++) {
        const yy = rnd(b.y0, b.y1);
        this.fx.push({ kind: 'shard', x: rnd(b.x0, b.x1), y: e.y + rnd(-6, 10), z: Math.max(4, e.y - yy), vx: Math.sign(e.vx) * rnd(20, 220), vy: rnd(10, 60), vz: rnd(40, 260), t: 0, life: 1.2, s: glass ? rnd(3, 7) : rnd(4, 8), c: glass ? (j % 3 ? '#bfe6ff' : '#ffffff') : (j % 2 ? '#8a5a2a' : '#3a3a4a'), rot: rnd(0, 6) });
      }
      this.fx.push({ kind: 'glow', x: e.x, y: e.y, z: e.height * 0.6, vx: 0, vy: 0, vz: 0, t: 0, life: 0.3, s: 1.6, c: glass ? '#bfe6ff' : '#ffb03a' });
      e.hp = Math.max(0, e.hp - 8); e.vx *= -0.3;
      const by = e.lastHitBy || e.thrownBy; if (by) by.score += 500;
      this.fx.push({ kind: 'text', x: e.x, y: e.y, z: e.height + 30, vx: 0, vy: 0, vz: 60, t: 0, life: 1.1, s: 1, text: 'SMASH! +500', c: '#bfe6ff' });
    });
  }

  // a thug slammed into a container, railing, motorbike or brick wall: it dents or caves in, with sparks or brick dust
  wallDent(e: Enemy, b: { x0: number; x1: number; y0: number; y1: number; kind: string }) {
    const metal = b.kind === 'metal', hx = clamp(e.x, b.x0 + 30, b.x1 - 30);
    (b as any).hx = hx;   // the dent is painted where he hit
    sfx.play(metal ? 'clang' : 'thud'); if (!metal) sfx.play('crash');
    for (let j = 0; j < (metal ? 5 : 16); j++) {
      const z = rnd(30, Math.min(150, e.y - b.y0));
      if (metal) this.fx.push({ kind: 'spark', x: hx + rnd(-34, 34), y: e.y - 2, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.14, s: rnd(0.35, 0.55), rot: rnd(0, 6) });
      else this.fx.push({ kind: 'shard', x: hx + rnd(-40, 40), y: e.y + rnd(-4, 10), z, vx: Math.sign(e.vx) * rnd(20, 200), vy: rnd(10, 50), vz: rnd(60, 260), t: 0, life: 1.1, s: rnd(5, 9), c: j % 3 ? '#8a3a2a' : '#5a2a22', rot: rnd(0, 6) });
    }
    if (metal) for (let j = 0; j < 10; j++) this.fx.push({ kind: 'shard', x: hx + rnd(-20, 20), y: e.y, z: rnd(40, 120), vx: rnd(-260, 260), vy: rnd(-20, 40), vz: rnd(120, 320), t: 0, life: 0.5, s: rnd(2, 3), c: j % 2 ? '#ffd23a' : '#ffffff', rot: rnd(0, 6) });
    else this.dust(hx, e.y, 14);
    this.amb.jolt(hx, this);
    e.hp = Math.max(0, e.hp - 8); e.vx *= -0.3;
    const by = e.lastHitBy || e.thrownBy; if (by) by.score += 300;
    this.fx.push({ kind: 'text', x: e.x, y: e.y, z: e.height + 30, vx: 0, vy: 0, vz: 60, t: 0, life: 1.1, s: 1, text: (metal ? 'CLANG!' : 'CRUNCH!') + ' +300', c: metal ? '#ffd23a' : '#ffb08a' });
  }

  // ---------- fx ----------
  spark(x: number, y: number, z: number, s: number) {
    this.fx.push({ kind: 'spark', x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.16, s, rot: rnd(0, 6) });
  }
  dust(x: number, y: number, n: number) {
    for (let i = 0; i < n; i++) this.fx.push({ kind: 'dust', x: x + rnd(-30, 30), y: y + rnd(-4, 4), z: rnd(0, 10), vx: rnd(-90, 90), vy: 0, vz: rnd(20, 90), t: 0, life: rnd(0.35, 0.6), s: rnd(8, 16) });
  }
  updateFx(dt: number) {
    for (const f of this.fx) {
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.kind === 'streak') { const dr = Math.exp(-dt * 5); f.vx *= dr; f.vy *= dr; f.vz = f.vz * dr - GRAV * 0.45 * dt; f.z = Math.max(0, f.z + f.vz * dt); }
      if (f.kind === 'gem') { f.vz -= GRAV * dt; f.z = Math.max(0, f.z + f.vz * dt); if (f.z === 0) { f.vx *= 0.6; f.vz = Math.abs(f.vz) * 0.35; } f.rot! += dt * 9 * f.f!; }
      if (f.kind === 'shard') { f.vz -= GRAV * dt; f.z = Math.max(0, f.z + f.vz * dt); if (f.z === 0) { f.vx *= 0.8; f.vz = Math.abs(f.vz) * 0.3; } f.rot! += dt * 10; }
      else if (f.kind === 'hat') { f.vz -= GRAV * dt; f.z = Math.max(0, f.z + f.vz * dt); if (f.z === 0) { f.vx *= 0.6; f.vz = Math.abs(f.vz) > 120 ? Math.abs(f.vz) * 0.35 : 0; f.rot! *= 0.5; } else f.rot! += dt * 14 * Math.sign(f.vx || 1); if (Math.abs(f.vx) < 8) f.vx = 0; }
      else if (f.kind === 'drop') { f.vz -= GRAV * dt; f.z += f.vz * dt; if (f.z < 0) f.t = f.life; }
      else if (f.kind === 'cash') { f.z = Math.max(0, f.z + f.vz * dt); f.x += Math.sin(f.t * 5 + f.rot!) * 60 * dt; }
      else f.z += f.vz * dt;
    }
    this.fx = this.fx.filter((f) => f.t < f.life);
  }

  // ---------- drawing ----------
  // God mode hitboxes: blue = a fighter's body, yellow = a hero's swing, red = a thug's attack, thin band = the lane a hit can reach
  drawGodBoxes(g: CanvasRenderingContext2D) {
    const cx = Math.round(this.cam.x), cy = Math.round(this.cam.y);
    g.save(); g.lineWidth = 2;
    const body = (a: Actor, col: string) => {
      const x = a.x - cx, y = a.y - cy - a.z;
      g.strokeStyle = col; g.strokeRect(x - 30, y - a.height, 60, a.height);
      g.fillStyle = col; g.fillRect(x - 3, a.y - cy - 3, 6, 6);
      g.globalAlpha = 0.25; g.strokeRect(x - 36, a.y - cy - 42, 72, 84); g.globalAlpha = 1;
    };
    for (const e of this.enemies) {
      if (e.gone || (e.hp <= 0 && e.state === 'dead')) continue;
      body(e, '#5cc8ff');
      if (e.atk && (e.state === 'wind' || e.state === 'strike')) {
        const r = e.atk.reach || 80, x0 = e.x - cx, y = e.y - cy - e.z;
        g.fillStyle = e.state === 'strike' ? 'rgba(255,60,60,0.35)' : 'rgba(255,60,60,0.12)'; g.strokeStyle = '#ff4040';
        const xa = e.face > 0 ? x0 : x0 - r; g.fillRect(xa, y - e.height * 0.8, r, e.height * 0.6); g.strokeRect(xa, y - e.height * 0.8, r, e.height * 0.6);
      }
    }
    for (const h of this.heroes) {
      if (h.out) continue;
      body(h, '#7cff8a');
      const hit = h.state === 'attack' ? h.def.combo[h.step] : null;
      if (hit) {
        const x0 = h.x - cx, y = h.y - cy - h.z, r = hit.reach * 1.2 + 24, live = h.t >= hit.at && !h.landed;
        const xa = h.face > 0 ? x0 - 36 : x0 - r; g.fillStyle = live ? 'rgba(255,225,74,0.45)' : 'rgba(255,225,74,0.15)'; g.strokeStyle = '#ffe14a';
        g.fillRect(xa, y - h.height * 0.85, r + 36, h.height * 0.6); g.strokeRect(xa, y - h.height * 0.85, r + 36, h.height * 0.6);
      }
    }
    for (const p of this.props) { if ((p as any).gone || p.hp <= 0) continue; g.strokeStyle = '#c08aff'; g.strokeRect(p.x - cx - 26, p.y - cy - p.height, 52, p.height); }
    g.restore();
  }
  draw(g: CanvasRenderingContext2D) {
    this.drawN++;
    const room = this.room; const bg = ART.bg[room.bg];
    const qk = S.shake ? 0.6 : 0, kk = S.shake ? Math.exp(-this.kickT * 16) * Math.cos(this.kickT * 55) : 0;
    const qx = (this.quake ? rnd(-1, 1) * this.quake * qk : 0) + this.kickX * kk, qy = (this.quake ? rnd(-1, 1) * this.quake * qk : 0) + this.kickY * kk;
    const cx = Math.round(this.cam.x + qx), cy = Math.round(this.cam.y + qy);
    g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
    g.save();
    const zm = this.zoom + (S.shake ? this.pulse : 0);
    if (zm > 1.001) { const fx = clamp(this.zoomAt.x - cx, VW * 0.2, VW * 0.8), fy = clamp(this.zoomAt.y - cy, VH * 0.3, VH * 0.8); g.translate(fx, fy); g.scale(zm, zm); g.translate(-fx, -fy); }
    const s = room.scale;
    g.imageSmoothingEnabled = true;
    g.drawImage(bg, cx / s, cy / s, VW / s, VH / s, 0, 0, VW, VH);
    this.amb.drawBack(g, this, cx, cy);
    // smashed windows and crates, then floor cracks: painted on the scenery, under everyone
    (room.breaks || []).forEach((b, i) => { if (this.broken.has(room.id + i)) this.drawBroken(g, b, i, cx, cy); });
    if (this.skyHole) this.drawSkyHole(g, this.skyHole, cx, cy);
    for (const f of this.fx) if (f.kind === 'crack') this.drawCrack(g, f, cx, cy);
    // shadows
    const all: Actor[] = [...this.props, ...this.items, ...this.enemies, ...this.heroes.filter((h) => !h.out)];
    g.fillStyle = 'rgba(10,5,25,0.38)';
    for (const a of all) {
      if (a.kind === 'item' || (a as any).entering === undefined && a.kind === 'enemy') { /* fallthrough */ }
      if ((a as Prop).type === 'moto' || (a as Enemy).moto) { g.beginPath(); g.ellipse(a.x - cx, a.y - cy, 118, 20, 0, 0, Math.PI * 2); g.fill(); continue; }
      const w = a.kind === 'prop' ? 40 : a.kind === 'item' ? 22 : 38 * (1 - Math.min(0.6, a.z / 500));
      g.beginPath(); g.ellipse(a.x - cx, a.y - cy, w, w * 0.28, 0, 0, Math.PI * 2); g.fill();
    }
    // burning petrol on the ground
    for (const f of this.fires) {
      const F = ART.atlas.firefx;
      if (F) {
        // painted fire: the bottle bursts, a fireball whooshes up, then the petrol burns and flickers and dies down
        const x = f.x - cx, y = f.y - cy, end = Math.min(1, (f.life - f.t) * 1.6);
        let fi: number, k = 0.82, ky = 1;
        if (f.smash && f.t < 0.42) { fi = f.t < 0.1 ? 6 : f.t < 0.26 ? 7 : 8; k = f.t < 0.1 ? 0.7 : 0.85; }
        else { fi = Math.floor(this.time * 13 + f.ph!) % 6; ky = (0.35 + 0.65 * end) * (1 + 0.06 * Math.sin(this.time * 23 + f.ph!)); k *= 0.75 + 0.25 * end; }
        drawFrameX(g, F, fi, x, y + 6, !!f.fl, k, k * ky, 0, Math.min(1, end * 1.5));
        continue;
      }
      const k = Math.min(1, f.t * 5) * Math.min(1, (f.life - f.t) * 2);
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55 * k * (0.85 + 0.15 * Math.sin(this.time * 40));
      const gr = g.createRadialGradient(f.x - cx, f.y - cy, 4, f.x - cx, f.y - cy, 80); gr.addColorStop(0, '#ffd060'); gr.addColorStop(0.5, '#ff6a10'); gr.addColorStop(1, 'rgba(255,60,0,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(f.x - cx, f.y - cy, 80, 24, 0, 0, Math.PI * 2); g.fill(); g.restore();
    }
    for (const hz of this.hazards) this.drawHazard(g, hz, cx, cy, false);
    all.sort((a, b) => a.y - b.y || (a.kind === 'hero' ? 1 : 0) - (b.kind === 'hero' ? 1 : 0));
    for (const a of all) this.drawActor(g, a, cx, cy);
    for (const hz of this.hazards) this.drawHazard(g, hz, cx, cy, true);
    if (this.freezeT > 0 && this.superBy) { g.fillStyle = 'rgba(20,0,30,' + (0.5 * Math.min(1, this.freezeT * 4)) + ')'; g.fillRect(-VW, -VH, VW * 3, VH * 3); this.drawActor(g, this.superBy, cx, cy); }
    for (const sh of this.shots) {
      const x = sh.x - cx, y = sh.y - sh.z - cy;
      g.fillStyle = 'rgba(10,5,25,0.35)'; g.beginPath(); g.ellipse(sh.x - cx, sh.y - cy, 12, 4, 0, 0, Math.PI * 2); g.fill();
      if (sh.kind === 'wave') this.drawWave(g, x, y, sh.t, Math.sign(sh.vx)); else if (sh.kind === 'spark') this.drawSpark(g, x, y, sh.t, Math.sign(sh.vx)); else if (sh.kind === 'wheel') this.drawWheel(g, x, y - 40, sh.rot, 40); else if (sh.kind === 'bike') { const M = ART.atlas.moto; if (M) drawFrameX(g, M, ART.motoFrame[sh.rider + '5'] ?? 0, x, y, sh.vx < 0, 1, 1, sh.rot, 1, 70); } else if (sh.kind === 'molotov') this.drawWeapon(g, 'molotov', x, y, sh.rot, 1, 0.5); else this.drawWeapon(g, 'knife', x - Math.sign(sh.vx) * 20, y, 0, Math.sign(sh.vx), 0);
    }
    for (const f of this.fx) this.drawFx(g, f, cx, cy);
    PFX.drawCtx(g, Math.ceil(VW / 2), Math.ceil(VH / 2), cx / 2, cy / 2, 2);
    if (this.intro) this.drawIntroWorld(g, cx, cy);
    for (const b of this.bubbles) this.drawBubble(g, b, cx, cy);
    // foreground overlay (e.g. railings)
    if (room.fg && ART.bg[room.fg]) g.drawImage(ART.bg[room.fg], cx / s, cy / s, VW / s, VH / s, 0, 0, VW, VH);
    this.amb.drawFront(g, this, cx, cy);
    this.fgl.draw(g, this, cx, cy);
    if (this.impactT > 0) this.drawImpact(g, cx, cy);
    g.restore();

    // exit markers
    if (this.impactT <= 0 && !this.nextRoom) for (const ex of room.exits) {
      if (!this.exitOpen(ex) || ex.hidden) continue;
      const mx = (ex.r.x0 + ex.r.x1) / 2 - cx, my = (ex.mark ? ex.mark[1] : ex.r.y0 - 150) - cy, mxx = ex.mark ? ex.mark[0] - cx : mx;
      if (mxx < -40 || mxx > VW + 40 || my < -40 || my > VH + 40) continue;
      const b = Math.sin(this.time * 6) * 5, main = ex === this.mainExit() && this.waveI >= room.waves.length;
      g.save(); g.translate(mxx, my + b);
      if (main) { const p = 0.5 + 0.5 * Math.sin(this.time * 7); g.strokeStyle = `rgba(255,225,74,${0.35 + 0.5 * p})`; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 30 + p * 8, 0, Math.PI * 2); g.stroke(); g.scale(1.3, 1.3); }
      else g.globalAlpha = 0.6;
      g.fillStyle = '#ffe14a'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 4;
      g.beginPath();
      const dir = ex.arrow || 'up';
      const pts = dir === 'up' ? [[0, -18], [16, 2], [6, 2], [6, 16], [-6, 16], [-6, 2], [-16, 2]] : dir === 'down' ? [[0, 18], [16, -2], [6, -2], [6, -16], [-6, -16], [-6, -2], [-16, -2]] : dir === 'right' ? [[18, 0], [-2, 16], [-2, 6], [-16, 6], [-16, -6], [-2, -6], [-2, -16]] : [[-18, 0], [2, 16], [2, 6], [16, 6], [16, -6], [2, -6], [2, -16]];
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke(); g.fill();
      if (ex.label) { g.font = '10px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; const lb = main ? 'GO! ' + ex.label : ex.label; g.strokeText(lb, 0, -26); g.fillText(lb, 0, -26); if (!main && (ex.to === 'basement' || ex.to === 'diner')) { g.font = '7px "Press Start 2P", monospace'; g.strokeText('SIDE ROOM', 0, -40); g.fillStyle = '#c9bde8'; g.fillText('SIDE ROOM', 0, -40); } }
      g.restore();
    }
    if (this.impactT <= 0 && !this.cutin) this.drawPointer(g);
    if (this.cutin) this.drawCutin(g);
  }

  // a smashed skylight pane: a jagged black hole with the cinema's warm light below, a glass rim and cracks running off it
  drawSkyHole(g: CanvasRenderingContext2D, hl: { x: number; y: number; t: number }, cx: number, cy: number) {
    hl.t += 1 / 60;
    const k = Math.min(1, hl.t * 14), x = hl.x - cx, y = hl.y - cy, W = 74 * k, H = 30 * k;
    if (ART.atlas.damage) {
      // the painted skylight pane smashed through, laid flat into the roof
      g.save(); g.translate(x, y); g.scale(1, 0.42); this.dmgPatch(g, 7, 0, 0, 190 * k); g.restore();
      return;
    }
    const pts: number[][] = []; const N = 18;
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, r = 0.62 + 0.38 * Math.abs(Math.sin(i * 7.3 + 1.1)); pts.push([x + Math.cos(a) * W * r, y + Math.sin(a) * H * r]); }
    g.save();
    // cracks out across the pane
    g.strokeStyle = 'rgba(235,250,255,0.85)'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + 0.3, L = (60 + (i * 37) % 50) * k; g.beginPath(); g.moveTo(x + Math.cos(a) * W * 0.8, y + Math.sin(a) * H * 0.8); g.lineTo(x + Math.cos(a + 0.12) * (W * 0.8 + L * 0.6), y + Math.sin(a + 0.12) * (H * 0.8 + L * 0.25)); g.lineTo(x + Math.cos(a - 0.05) * (W + L), y + Math.sin(a - 0.05) * (H + L * 0.4)); g.stroke(); }
    // the hole
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath();
    const gr = g.createLinearGradient(0, y - H, 0, y + H); gr.addColorStop(0, '#05020a'); gr.addColorStop(0.7, '#1c0a12'); gr.addColorStop(1, '#6a2a10');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = '#eaf8ff'; g.lineWidth = 3; g.stroke();
    // teeth of glass left in the frame
    g.fillStyle = 'rgba(200,235,255,0.9)';
    for (let i = 0; i < N; i += 2) { const p = pts[i], q = pts[(i + 1) % N]; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.lineTo((p[0] + q[0]) / 2 * 0.8 + x * 0.2, (p[1] + q[1]) / 2 * 0.8 + y * 0.2); g.closePath(); g.fill(); }
    g.restore();
  }
  // painted smash damage (ChatGPT decals, assets/sprites/damage): 0-1 smashed panes, 2 brick hole, 3 plaster, 4 dented sheet,
  // 5 door, 6 smashed planks, 7 skylight, 8 the dented sheet as a grey shading overlay that takes the colour of whatever it's on
  static DMG_IN: Record<number, [number, number, number, number]> = { 0: [0.12, 0.13, 0.88, 0.86], 1: [0.11, 0.12, 0.87, 0.86], 6: [0.12, 0.1, 0.88, 0.9] };
  dmgCover(g: CanvasRenderingContext2D, fi: number, x: number, y: number, w: number, h: number, flip = false) {
    // fill the box with the inside of a decal (cropped to the box's shape, never stretched)
    const A = ART.atlas.damage, f = A?.frames[fi]; if (!f) return false;
    const [ix0, iy0, ix1, iy1] = Game.DMG_IN[fi] || [0.1, 0.1, 0.9, 0.9];
    let sx = f[0] + f[2] * ix0, sy = f[1] + f[3] * iy0, sw = f[2] * (ix1 - ix0), sh = f[3] * (iy1 - iy0);
    if (sw / sh > w / h) { const nw = sh * w / h; sx += (sw - nw) / 2; sw = nw; } else { const nh = sw * h / w; sy += (sh - nh) / 2; sh = nh; }
    g.save(); if (flip) { g.translate(x + w, y); g.scale(-1, 1); x = 0; y = 0; } g.drawImage(A.img, sx, sy, sw, sh, x, y, w, h); g.restore();
    return true;
  }
  dmgPatch(g: CanvasRenderingContext2D, fi: number, x: number, y: number, w: number, flip = false, op: GlobalCompositeOperation = 'source-over', alpha = 1) {
    // a ragged patch centred on (x, y), w pixels wide
    const A = ART.atlas.damage, f = A?.frames[fi]; if (!f) return false;
    const k = w / f[2], h = f[3] * k;
    g.save(); g.globalCompositeOperation = op; g.globalAlpha *= alpha; g.translate(x, y); if (flip) g.scale(-1, 1);
    g.drawImage(A.img, f[0], f[1], f[2], f[3], -w / 2, -h / 2, w, h); g.restore();
    return true;
  }
  drawBroken(g: CanvasRenderingContext2D, b: { x0: number; x1: number; y0: number; y1: number; kind: string }, i: number, cx: number, cy: number) {
    const x0 = b.x0 - cx, y0 = b.y0 - cy, w = b.x1 - b.x0, h = b.y1 - b.y0; let sd = i * 977 + 13;
    const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    if (ART.atlas.damage && (b.kind === 'glass' || b.kind === 'wood')) {
      // the pane or the boards are gone: the painted smash fills the space, with a dark lip so it sits in the frame
      const fi = b.kind === 'wood' ? 6 : i % 2, ins = b.kind === 'wood' ? 0.08 : 0.03;
      const bx = x0 + w * ins, by = y0 + h * ins, bw = w * (1 - ins * 2), bh = h * (1 - ins * 2);
      this.dmgCover(g, fi, bx, by, bw, bh, i % 3 === 2);
      g.strokeStyle = 'rgba(10,4,16,0.6)'; g.lineWidth = 2; g.strokeRect(bx, by, bw, bh);
      return;
    }
    g.save();
    if (b.kind === 'metal' || b.kind === 'brick') { this.drawDent(g, b, cx, cy, r); g.restore(); return; }
    if (b.kind === 'glass') {
      // a jagged hole with shards still stuck in the frame
      const pts: [number, number][] = []; const n = 14;
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; const rr = 0.3 + r() * 0.2; pts.push([x0 + w / 2 + Math.cos(a) * w * rr, y0 + h / 2 + Math.sin(a) * h * rr]); }
      g.fillStyle = 'rgba(8,4,18,0.88)'; g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(220,240,255,0.85)'; g.lineWidth = 2; g.stroke();
      g.strokeStyle = 'rgba(220,240,255,0.55)'; g.lineWidth = 1.5; g.beginPath();
      pts.forEach(([x, y]) => { const ex = x + (x - (x0 + w / 2)) * 0.9, ey = y + (y - (y0 + h / 2)) * 0.9; g.moveTo(x, y); g.lineTo(clamp(ex, x0, x0 + w), clamp(ey, y0, y0 + h)); });
      g.stroke();
    } else {
      // a crate / flight case caved in: dark gap and snapped planks
      g.fillStyle = 'rgba(12,6,10,0.8)'; g.beginPath(); g.moveTo(x0 + w * 0.15, y0 + h * 0.2); g.lineTo(x0 + w * 0.5, y0 + h * 0.05); g.lineTo(x0 + w * 0.85, y0 + h * 0.3); g.lineTo(x0 + w * 0.75, y0 + h * 0.9); g.lineTo(x0 + w * 0.25, y0 + h * 0.85); g.closePath(); g.fill();
      g.strokeStyle = '#c08a48'; g.lineWidth = 4; g.beginPath();
      for (let k = 0; k < 4; k++) { const yy = y0 + h * (0.2 + k * 0.2); g.moveTo(x0 + w * 0.12, yy + r() * 8); g.lineTo(x0 + w * (0.35 + r() * 0.2), yy + (r() - 0.5) * 18); }
      g.stroke();
    }
    g.restore();
  }
  drawDent(g: CanvasRenderingContext2D, b: { x0: number; x1: number; y0: number; y1: number; kind: string }, cx: number, cy: number, r: () => number) {
    const hx = ((b as any).hx ?? (b.x0 + b.x1) / 2) - cx, h = b.y1 - b.y0, yc = b.y1 - cy - h * 0.42;
    if (ART.atlas.damage) {
      if (b.kind === 'metal') {
        // the sheet buckles: grey shading laid over the real metal (keeps its colour), then a little bare scraped metal
        const W = Math.min(150, (b.x1 - b.x0) * 0.8, h * 1.1), fl = r() < 0.5;
        this.dmgPatch(g, 8, hx, yc, W, fl, 'hard-light'); this.dmgPatch(g, 8, hx, yc, W, fl, 'multiply', 0.35);
        g.fillStyle = 'rgba(225,225,235,0.6)'; for (let k = 0; k < 5; k++) g.fillRect(hx + (r() - 0.5) * W * 0.6, yc + (r() - 0.5) * W * 0.4, 3, 2);
      } else this.dmgPatch(g, 2, hx, yc, Math.min(140, (b.x1 - b.x0) * 0.9, h * 1.2), r() < 0.5);
      return;
    }
    if (b.kind === 'metal') {
      // a dent: a crumpled hollow, the ribs bent in, bare metal scraped bright along the rim
      const W = 46, H = Math.min(56, h * 0.4), pts: [number, number][] = [];
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, q = 0.78 + r() * 0.28; pts.push([hx + Math.cos(a) * W * q, yc + Math.sin(a) * H * q]); }
      const path = () => { g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
      const gr = g.createLinearGradient(hx - W, yc - H, hx + W, yc + H); gr.addColorStop(0, 'rgba(6,2,12,0.75)'); gr.addColorStop(0.6, 'rgba(6,2,12,0.35)'); gr.addColorStop(1, 'rgba(6,2,12,0.1)');
      path(); g.fillStyle = gr; g.fill();
      g.save(); path(); g.clip();
      for (let k = -2; k <= 2; k++) { // corrugation ribs pushed in: dark crease beside a lit one, bowed towards the middle
        const x = hx + k * W * 0.36, bow = (3 - Math.abs(k)) * 7;
        g.lineWidth = 3; g.strokeStyle = 'rgba(8,3,14,0.55)'; g.beginPath(); g.moveTo(x, yc - H); g.quadraticCurveTo(x + bow, yc, x, yc + H); g.stroke();
        g.lineWidth = 1.5; g.strokeStyle = 'rgba(230,220,210,0.28)'; g.beginPath(); g.moveTo(x + 3, yc - H); g.quadraticCurveTo(x + 3 + bow, yc, x + 3, yc + H); g.stroke();
      }
      g.restore();
      g.strokeStyle = 'rgba(215,215,225,0.7)'; g.lineWidth = 2.5; g.beginPath(); pts.slice(10).concat(pts.slice(0, 4)).forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      g.fillStyle = 'rgba(225,225,235,0.75)'; for (let k = 0; k < 6; k++) { const p = pts[Math.floor(r() * 14)]; g.fillRect(p[0] + (r() - 0.5) * 8, p[1] + (r() - 0.5) * 8, 3, 2); }
    } else {
      // caved-in brickwork: a ragged dark hole, loose bricks round the rim, cracks running off
      const W = 52, H = Math.min(64, h * 0.4), pts: [number, number][] = [];
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, q = 0.7 + r() * 0.35; pts.push([hx + Math.cos(a) * W * q, yc + Math.sin(a) * H * q]); }
      g.fillStyle = 'rgba(14,6,12,0.85)'; g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      g.fillStyle = '#6a2a20'; g.strokeStyle = '#1a0a10'; g.lineWidth = 2;
      for (let k = 0; k < 7; k++) { const a = r() * Math.PI * 2, x = hx + Math.cos(a) * W * 0.85, y = yc + Math.sin(a) * H * 0.85; g.save(); g.translate(x, y); g.rotate((r() - 0.5) * 0.6); g.fillRect(-10, -5, 20, 10); g.strokeRect(-10, -5, 20, 10); g.restore(); }
      g.strokeStyle = 'rgba(12,6,14,0.8)'; g.lineWidth = 2.5; g.beginPath();
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + r(); let x = hx + Math.cos(a) * W * 0.9, y = yc + Math.sin(a) * H * 0.9; g.moveTo(x, y); for (let j = 0; j < 3; j++) { x += Math.cos(a) * 16 + (r() - 0.5) * 12; y += Math.sin(a) * 10 + (r() - 0.5) * 8; g.lineTo(x, y); } }
      g.stroke();
    }
  }
  drawCrack(g: CanvasRenderingContext2D, f: Fx, cx: number, cy: number) {
    const x = f.x - cx, y = f.y - cy, k = f.t / f.life; let sd = Math.floor(f.rot!) + 7;
    const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    g.save(); g.globalAlpha = Math.min(1, (1 - k) * 4) * 0.85; g.strokeStyle = '#120a18'; g.lineCap = 'round';
    g.fillStyle = 'rgba(10,5,20,0.35)'; g.beginPath(); g.ellipse(x, y, 34 * f.s, 9 * f.s, 0, 0, Math.PI * 2); g.fill();
    const n = 7 + Math.floor(f.s * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.5; let px = x, py = y; g.lineWidth = 3; g.beginPath(); g.moveTo(px, py);
      const len = (40 + r() * 50) * f.s;
      for (let j = 1; j <= 3; j++) { const d = len * j / 3, aa = a + (r() - 0.5) * 0.6; px = x + Math.cos(aa) * d; py = y + Math.sin(aa) * d * 0.28; g.lineTo(px, py); g.lineWidth = 3 - j * 0.6; }
      g.stroke();
    }
    g.restore();
  }
  // a split second of high-contrast silhouettes with speed lines, like an anime key frame
  drawImpact(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const ph = this.impactT > 0.045 ? 0 : 1, bg = ph ? '#fff2d8' : '#1a0d2a', fg = ph ? '#1a0d2a' : '#fff2d8';
    g.fillStyle = bg; g.fillRect(-VW, -VH, VW * 3, VH * 3);
    const v = this.impactA[1]; if (v) {
      const vx = v.x - cx, vy = v.y - v.z - cy - v.height * 0.55; g.fillStyle = fg;
      for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2 + (i % 3) * 0.05, r0 = 70 + (i % 4) * 30, r1 = 1400; g.beginPath(); g.moveTo(vx + Math.cos(a) * r0, vy + Math.sin(a) * r0); g.lineTo(vx + Math.cos(a + 0.012) * r1, vy + Math.sin(a + 0.012) * r1); g.lineTo(vx + Math.cos(a - 0.012) * r1, vy + Math.sin(a - 0.012) * r1); g.fill(); }
    }
    for (const a of this.impactA) drawFrameX(g, silhouette(a.atlas, fg), a.frame, a.x - cx, a.y - a.z - cy, a.face < 0, 1, 1, a.lean, 1);
  }
  // super / team-up cut-in: a slanted band slides across with the hero's portrait and the move name
  drawCutin(g: CanvasRenderingContext2D) {
    const c = this.cutin!; const t = c.t, L = c.life;
    const inK = Math.min(1, t / 0.14), outK = Math.max(0, (t - (L - 0.14)) / 0.14);
    const ease = (k: number) => 1 - Math.pow(1 - k, 3);
    const off = (1 - ease(inK)) * -VW * 1.2 + ease(outK) * VW * 1.2;
    const y0 = VH * 0.36, bh = 150, sk = 60;
    g.save(); g.translate(off, 0);
    g.fillStyle = 'rgba(10,4,25,0.92)'; g.beginPath(); g.moveTo(-40, y0 + sk - 8); g.lineTo(VW + 40, y0 - 8); g.lineTo(VW + 40, y0 + bh + 8); g.lineTo(-40, y0 + sk + bh + 8); g.closePath(); g.fill();
    const grd = g.createLinearGradient(0, 0, VW, 0); grd.addColorStop(0, c.a.def.colour); grd.addColorStop(1, c.b ? c.b.def.colour : '#1a0d2a');
    g.fillStyle = grd; g.beginPath(); g.moveTo(-40, y0 + sk); g.lineTo(VW + 40, y0); g.lineTo(VW + 40, y0 + bh); g.lineTo(-40, y0 + sk + bh); g.closePath(); g.fill();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2;
    for (let i = 0; i < 16; i++) { const yy = y0 + ((i * 37) % (bh + sk)); const xx = ((i * 211 + t * 2600) % (VW + 300)) - 150; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + 120 + (i % 3) * 60, yy - 8); g.stroke(); }
    const ports = c.b ? [c.a, c.b] : [c.a];
    ports.forEach((h, i) => {
      const r = ART.faceRects[h.def.id]; if (!r) return;
      const sz = bh + 30, px = c.b ? 60 + i * (VW - 2 * sz - 120 + sz) : 70 + t * 40, py = y0 + sk * (1 - (px + sz / 2) / VW) - 10;
      g.drawImage(ART.faces, r[0], r[1], r[2], r[3], px, py, sz, sz); g.strokeStyle = '#ffe14a'; g.lineWidth = 4; g.strokeRect(px, py, sz, sz);
    });
    g.restore();
    g.font = '30px "Press Start 2P", monospace'; g.textAlign = c.b ? 'center' : 'right'; g.lineWidth = 8; g.strokeStyle = '#1a0d2a'; g.fillStyle = '#ffe14a';
    const tx = c.b ? VW / 2 : VW - 50, ty = y0 + bh * 0.62 + (c.b ? sk / 2 : sk * 0.2);
    g.strokeText(c.name, tx, ty); g.fillText(c.name, tx, ty);
    g.restore();
  }
  drawActor(g: CanvasRenderingContext2D, a: Actor, cx: number, cy: number) {
    if (this.skyHole && a.state === 'exit' && a.z < 140) { g.save(); g.beginPath(); g.rect(-4000, -4000, 9000, this.skyHole.y - cy + 14 + 4000); g.clip(); this.drawActorBody(g, a, cx, cy); g.restore(); return; }
    if (a.z < 0) { g.save(); g.beginPath(); g.rect(-4000, -4000, 9000, a.y - cy + 4000); g.clip(); this.drawActorBody(g, a, cx, cy); g.restore(); return; }
    this.drawActorBody(g, a, cx, cy);
  }
  drawActorBody(g: CanvasRenderingContext2D, a: Actor, cx: number, cy: number) {
    let x = a.x - cx, y = a.y - a.z - cy;
    if (x < -300 || x > VW + 300 || y < -100 || y > VH + 400) return;
    if (a.shake > 0) x += this.hitstop > 0 ? (this.drawN & 1 ? 3 : -3) : Math.sin(a.shake * 90) * 3;
    let alpha = 1;
    if (a.invuln > 0 && a.kind === 'hero' && !['special', 'dash', 'slide', 'toss', 'suplex', 'scissor', 'gswing'].includes(a.state)) alpha = Math.floor(this.time * 20) % 2 ? 0.35 : 1;
    if (a.kind === 'enemy' && a.hp <= 0 && a.state === 'down' && a.t > 0.5) alpha = Math.floor(this.time * 18) % 2 ? 0 : 1;
    if (a.kind === 'enemy' && (a as Enemy).state === 'door') alpha = Math.min(1, a.t * 2);
    if (a.fadeOut > 0.6) alpha *= Math.max(0, 1 - (a.fadeOut - 0.6) / 0.4);
    if (a.kind === 'prop') { const p = a as Prop; if (p.type === 'wall') { this.drawWall(g, p, x, y); return; }
      if (p.type === 'moto') { const M = ART.atlas.moto; if (M) drawFrame(g, M, ART.motoFrame[(p as any).rider + '5'] ?? 0, x, y, p.face < 0, 1, 1); return; }
      if (p.big) { const B = ART.atlas.breakables; if (B) drawFrame(g, B, ART.bigFrame[p.type + this.bigStage(p)] ?? 0, x, y, false, 1, 1); return; } drawFrame(g, a.atlas, ART.propFrame[p.type], x, y, false, 1, 1); return; }
    if (a.kind === 'enemy' && (a as Enemy).moto) {
      const e = a as Enemy, m = e.moto!, M = ART.atlas.moto; if (!M) return;
      const f = m.ph === 0 ? Math.floor(this.time * 12 + e.id) % 2 : m.ph === 1 ? 2 : m.ph === 2 ? 3 : 4;
      const bob = m.ph === 0 && f ? -2 : 0;
      drawFrame(g, M, ART.motoFrame[e.def.id + f] ?? 0, x, y + bob, e.face < 0, 1, 1); return;
    }
    if (a.kind === 'item' && WEAPONS[(a as Item).type]) {
      const it = a as Item; if (it.life < 3 && Math.floor(this.time * 10) % 2) return;
      const bob = Math.sin(this.time * 4 + it.id) * 2;
      this.drawWeapon(g, it.type, x - WEAPONS[it.type].len * 0.45, y - 10 + bob, 0, 1, 0);
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.25 + 0.15 * Math.sin(this.time * 6); g.fillStyle = '#9fe6ff'; g.beginPath(); g.ellipse(x, y - 6, WEAPONS[it.type].len * 0.6, 10, 0, 0, Math.PI * 2); g.fill(); g.restore();
      return;
    }
    if (a.kind === 'item' && (a as Item).type === '1up') {
      const b = Math.sin(this.time * 5) * 3; g.save(); g.translate(x, y - 22 + b); g.fillStyle = '#1a0d2a'; g.fillRect(-26, -16, 52, 30); g.fillStyle = Math.floor(this.time * 6) % 2 ? '#3aff7a' : '#ffe14a'; g.fillRect(-23, -13, 46, 24);
      g.font = '12px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillStyle = '#1a0d2a'; g.fillText('1UP', 0, 6); g.restore(); return;
    }
    if (a.kind === 'item') {
      const it = a as Item; const al = it.life < 3 && Math.floor(this.time * 10) % 2 ? 0.3 : 1;
      drawFrame(g, a.atlas, ART.propFrame[it.type], x, y, false, 1, al); return;
    }
    // characters face right in the sheets (mirror = drawn the other way round, e.g. Kat's slide reuses a dive frame feet first)
    const fl = (a.face < 0) !== a.mirror;
    const st = a.state;
    let sx = 1, sy = 1, rot = a.lean, piv = 0, stairUp = 0, stairRise = 19;
    const hero = a.kind === 'hero' ? a as Hero : null, low = !!hero && hero.hp > 0 && hero.hp < hero.maxHp * 0.25;
    if (st === 'idle' && low) { const b = Math.sin(this.time * 2.2 + a.seedA * 6); sy = 1 + 0.034 * b; sx = 1 - 0.014 * b; if (this.heroSheet(hero!, 'sx', 6) < 0) rot += a.face * 0.05; }   // hunched over, heaving for breath
    else if (st === 'idle' || st === 'loiter') { const b = Math.sin(this.time * 3.3 + a.seedA * 6); sy = 1 + 0.016 * b; sx = 1 - 0.008 * b; }
    // idle personality after a few seconds standing about: Kat bounces on her toes, Brick rolls his shoulders
    if (st === 'idle' && hero && !low && a.idleT > 3 && this.heroSheet(hero, 'ix', 0) < 0) { const u = (a.idleT - 3) % 4.5; if (u < 1.3) { const w = Math.sin(u / 1.3 * Math.PI);
      if (hero.def.id === 'kat') y -= Math.abs(Math.sin(u * Math.PI * 3.1)) * 6 * w;
      else { const r = Math.sin(u * Math.PI * 3); sx *= 1 + 0.035 * r * w; sy *= 1 - 0.02 * r * w; rot += 0.045 * r * w; } } }
    if (st === 'jump' && a.t < 0.14) { const k = 1 - a.t / 0.14; sx *= 1 - 0.1 * k; sy *= 1 + 0.12 * k; }   // stretch on take-off
    if (st === 'down' && a.t < 0.14) { const k = 1 - a.t / 0.14; sx *= 1 + 0.1 * k; sy *= 1 - 0.14 * k; }   // flattened by the floor
    if (st === 'bounce') { sy *= 1.06; sx *= 0.96; }
    if (st === 'skid') { rot += -a.face * 0.13; }
    if (st === 'land') { const k = Math.max(0, 1 - a.t / (a.kind === 'hero' ? 0.14 : 0.3)); sx = 1 + 0.16 * k; sy = 1 - 0.16 * k; }
    if (st === 'hurt' && a.kind === 'enemy') { const k = Math.max(0, 1 - a.t / 0.22); rot += -a.face * ((a as Enemy).hurtAlt ? 0.16 : 0.09) * k; piv = a.height * 0.2; }
    if (st === 'getup' && a.t < 0.12) { const k = 1 - a.t / 0.12; sy = 1 + 0.06 * (1 - k); }
    if (a.squash > 0) { const k = a.squash / 0.16; sx *= 1 + 0.12 * k; sy *= 1 - 0.1 * k; }
    if (a.turnT > 0) sx *= 1 - 0.5 * (a.turnT / 0.09);   // turning round: a quick pinch rather than an instant flip
    if (a.snap > 0 && st === 'hurt') { const k = a.snap / 0.18; rot += -a.face * 0.2 * k * k; piv = a.height * 0.45; }
    if (st === 'fall') { rot = a.kind === 'enemy' && this.fallF(a as Enemy) ? 0 : -a.face * Math.min(1, a.t * 4) * (a.hx || a.ex ? 0.5 : 0.35); piv = a.height * 0.45; if (a.t < a.spinFall) sx *= Math.cos(a.t / a.spinFall * Math.PI * 2); else a.spinFall = 0; }
    if (st === 'thrown') { rot = (a instanceof Enemy ? a.rot0 : 0) - a.face * a.t * 12; piv = a.height * 0.4; }
    if (st === 'held' && a instanceof Enemy && a.hRot) { rot = a.hRot; piv = a.height * 0.5; }
    const drawnTh = a instanceof Hero && this.heroSheet(a, 'th', 7) >= 0;
    if (st === 'scissor' && !drawnTh && a.t > 0.16 && a.t < 0.46) { rot = a.face * (a.t - 0.16) / 0.3 * Math.PI * 2; piv = a.height * 0.45; }
    if (st === 'suplex' && !drawnTh && a.t > 0.2) { rot = -a.face * Math.min(0.45, (a.t - 0.2) * 2.4); piv = a.height * 0.2; }
    if (st === 'climb') {
      if (this.onLadder(a) && !this.rectsAt(a.x, a.y).some((r) => r.sx)) {
        // hand over hand: hold on a rung, then a quick pull up to the next one, swaying to the side of the hand that's reaching
        const q = -a.y / 26, k = Math.floor(q), f = q - k, e = f < 0.3 ? 0 : (f - 0.3) / 0.7, ez = e * e * (3 - 2 * e);
        y -= (ez - f) * 26; x += (k & 1 ? 3 : -3) * (1 - Math.abs(ez - 0.5) * 2);
      } else {
        const sr = this.rectsAt(a.x, a.y).find((r) => r.sx);
        stairUp = Math.sign((sr?.sx || [0, 1]).reduce((p, q) => q - p)) || 1;
        if (sr && sr.step && sr.sx) {
          // the alley's fire escapes: the feet stand on a tread, then the body steps up onto the next one (art-measured treads)
          const [rise, ty] = sr.step, q = (ty - a.y) / rise, k = Math.floor(q), f = q - k, e = f < 0.45 ? 0 : (f - 0.45) / 0.55, ez = e * e * (3 - 2 * e);
          const dy = (a.y - (ty - (k + ez) * rise)); y -= dy; x += dy * (sr.sx[1] - sr.sx[0]) / (sr.y1 - sr.y0);
          stairRise = rise;
        } else { const ph = ((a.y % 19.5) + 19.5) % 19.5 / 19.5; y -= Math.abs(Math.sin(ph * Math.PI)) * 3; }   // a lift onto each step (the cinema's steps are ~19.5px apart)
      }
    }
    if (st === 'run' && a.kind === 'hero') { const h4 = (a as Hero).h4 && !(a as Hero).weapon; if (!h4) { rot += a.face * 0.1; piv = 0; } y -= Math.abs(Math.sin(a.walkD / ((a as Hero).def.id === 'kat' ? 357 : 282) * 8 * Math.PI / 2)) * (h4 ? 2 : 5); }
    if (st === 'walk' && a.kind === 'hero') y -= Math.abs(Math.sin(a.walkD / ((a as Hero).def.id === 'kat' ? 210 : 176) * 8 * Math.PI / 2)) * 2.5;
    if (st === 'intro' && this.intro && this.intro.boss === a && this.intro.landed && (a as Enemy).def.id === 'bulkhead') { const L = this.intro.t - this.intro.landT; if (L > 0.7 && L < 1.45) { rot = (L < 1.05 ? 1 : -1) * a.face * 0.09 * Math.sin(Math.min(1, ((L - 0.7) % 0.35) / 0.12) * Math.PI / 2); piv = a.height * 0.75; } }
    if (st === 'bossdie') { const T = a.t, F = a.kind === 'enemy' && this.fallF(a as Enemy); if (T < 0.9) { rot = -a.face * 0.1 * Math.sin(T * 10); piv = a.height * 0.05; } else if (F) rot = 0; else if (T < 1.85) rot = a.face * 0.14; else { rot = -a.face * Math.min(1.45, (T - 1.85) / 0.35 * 1.45); piv = 0; } }
    if (st === 'dizzy') { x += Math.sin(a.t * 5.5) * 7; rot = Math.sin(a.t * 5.5 + 1) * 0.07; piv = 2; }
    if (st === 'wind' && a.kind === 'enemy') x += Math.sin(a.t * 70) * 1.6; // shaking with effort
    if (st === 'attack' && a.kind === 'hero') { const h = a as Hero; const hit = h.def.combo[h.step]; if (a.t >= hit.at && a.t < hit.dur * 0.7) x += a.face * 6; }
    if (a.kind === 'enemy' && (a as Enemy).elite) { sx *= 1.14; sy *= 1.14; }
    if (st === 'gbreak' && a.t < GB_WIND) x += Math.sin(a.t * 80) * 2;   // straining
    // special: afterimages + wind arcs
    if (a.kind === 'hero' && a.trail.length) {
      // a mirage, not a mist (Philip, 29 Nov): the last three copies of the real sprite, lightly tinted, close behind him
      const ghost = tinted(a.atlas, (a as Hero).def.colour, 0.35), n = a.trail.length;
      a.trail.forEach((t, i) => { const back = n - 1 - i; if (back > 2) return; drawFrameX(g, ghost, t[3], t[0] - cx, t[1] - t[2] - cy, t[4] < 0, 1, 1, 0, 0.5 - 0.14 * back); });
    }
    if (st === 'special' && a.kind === 'hero') this.drawWind(g, a as Hero, x, y);
    const hh = a.kind === 'hero' ? a as Hero : null;
    // weapons go behind the body with the grip in the front fist, so the hand closes over the handle
    const wpn = (a as Hero | Enemy).weapon;
    if (wpn && alpha > 0.5) { g.save(); if (rot) { g.translate(x, y - piv); g.rotate(rot); g.translate(-x, -(y - piv)); } this.drawHeld(g, a as Hero | Enemy, x, y, sx, sy); g.restore(); }
    // charging a power blow: the body glows hotter until it's ready
    if (hh && hh.chargeT > 0.18) { const k = Math.min(1, (hh.chargeT - 0.18) / (CHARGE_T - 0.18)); const full = hh.chargeT >= CHARGE_T; g.save(); g.globalCompositeOperation = 'lighter'; drawFrameX(g, silhouette(a.atlas, full ? '#ffe070' : hh.def.colour), a.frame, x + rnd(-1, 1) * k * 2, y, fl, sx * (1 + 0.04 * k), sy * (1 + 0.03 * k), rot, (full ? 0.35 + 0.25 * Math.sin(this.time * 30) : 0.3 * k), piv); g.restore(); if (Math.random() < 0.3 * k) this.fx.push({ kind: 'spark', x: a.x + rnd(-30, 30), y: a.y, z: a.z + rnd(20, a.height), vx: 0, vy: 0, vz: 0, t: 0, life: 0.1, s: 0.4, rot: rnd(0, 6) }); }
    const en = a.kind === 'enemy' ? a as Enemy : null;
    if (en && en.atk?.chain && st === 'strike') this.drawChain(g, en, x, y, sx);
    if (stairUp) this.drawOnStairs(g, a, x, y, sx, sy, rot, alpha, piv, stairUp, stairRise);
    else {
      drawFrameX(g, en && en.scar ? battered(a.atlas, en.scar) : a.atlas, a.frame, x, y, fl, sx, sy, rot, alpha, piv);
    }
    // the guard break's tell: the hero flashes gold and orange, brighter as the blow gets closer
    if (hh && st === 'gbreak' && a.t < GB_WIND) { const on = Math.floor(this.time * 16) % 2; drawFrameX(g, silhouette(a.atlas, on ? '#ffe14a' : '#ff7a20'), a.frame, x, y, fl, sx, sy, rot, 0.3 + 0.45 * (a.t / GB_WIND), piv); }
    // the unblockable super's tell: flashing red and white, with a warning sign overhead
    if (en && st === 'wind' && en.atk?.kind === 'super') {
      const on = Math.floor(this.time * 14) % 2; drawFrameX(g, silhouette(a.atlas, on ? '#ffffff' : '#ff2a1a'), a.frame, x, y, fl, sx, sy, rot, 0.6, piv);
      const wy = y - a.height * sy - 34 - Math.abs(Math.sin(this.time * 9)) * 6;
      g.save(); g.translate(x, wy); g.fillStyle = on ? '#ffe14a' : '#ff3a2a'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, -24); g.lineTo(22, 14); g.lineTo(-22, 14); g.closePath(); g.stroke(); g.fill();
      g.fillStyle = '#1a0d2a'; g.font = '20px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillText('!', 2, 11); g.restore();
    }
    if (st === 'dizzy') this.drawStars(g, x, y - a.height * 0.96, a.t);
    if ((a as Enemy).rage && a.hp > 0) drawFrameX(g, silhouette(a.atlas, '#ff2a1a'), a.frame, x, y, fl, sx, sy, rot, alpha * (0.22 + 0.14 * Math.sin(this.time * 9)), piv);
    if (a.fadeOut > 0) drawFrameX(g, silhouette(a.atlas, '#07030e'), a.frame, x, y, fl, sx, sy, rot, Math.min(1, a.fadeOut * 1.5) * alpha, piv);
    if (a.flash > 0) { if (a.flashN < 0) a.flashN = this.drawN; if (this.drawN - a.flashN <= 1) drawFrameX(g, silhouette(a.atlas, '#ffffff'), a.frame, x, y, fl, sx, sy, rot, alpha * 0.9, piv); }
  }
  // Hook's cargo hook / Kane's chain: links from the fist out to the tip, with the hook or a padlock on the end
  drawChain(g: CanvasRenderingContext2D, e: Enemy, x: number, y: number, sx: number) {
    const a = e.atk!, H = e.height * sx, f = e.face;
    const q = e.state === 'strike' ? Math.min(1, e.t / a.strike) : 0, ext = e.state === 'strike' ? a.reach * Math.sin(q * Math.PI) : 0;
    const hx = x + f * H * 0.2, hy = y - H * 0.6, tx = x + f * Math.max(H * 0.22, ext), ty = y - H * 0.55 + (e.state === 'wind' ? -H * 0.35 : Math.sin(q * Math.PI) * 6);
    if (e.state === 'wind') return;
    const n = Math.max(2, Math.floor(Math.hypot(tx - hx, ty - hy) / 11));
    for (let i = 0; i <= n; i++) { const k = i / n, px = hx + (tx - hx) * k, py = hy + (ty - hy) * k + Math.sin(k * Math.PI) * 8 * (1 - q); g.fillStyle = '#1a0d2a'; g.fillRect(px - 6, py - 4, 12, 8); g.fillStyle = i % 2 ? '#8a8a9a' : '#d8d8e8'; g.fillRect(px - 4, py - 2.5, 8, 5); }
    this.drawHookTip(g, tx, ty, f, a.chain!);
  }
  drawHookTip(g: CanvasRenderingContext2D, x: number, y: number, f: number, k: 'hook' | 'chain') {
    g.save(); g.translate(x, y); g.scale(f * 1.8, 1.8); g.lineCap = 'round';
    if (k === 'hook') {
      g.fillStyle = '#1a0d2a'; g.fillRect(-9, -16, 18, 14); g.fillStyle = '#e0b020'; g.fillRect(-7, -14, 14, 10); g.fillStyle = '#1a0d2a'; g.fillRect(-7, -10, 4, 3); g.fillRect(1, -10, 4, 3);
      g.strokeStyle = '#1a0d2a'; g.lineWidth = 9; g.beginPath(); g.arc(4, 8, 11, Math.PI * 1.05, Math.PI * 2.55); g.stroke();
      g.strokeStyle = '#b8b8c8'; g.lineWidth = 5; g.beginPath(); g.arc(4, 8, 11, Math.PI * 1.05, Math.PI * 2.55); g.stroke();
    } else { g.fillStyle = '#1a0d2a'; g.fillRect(-9, -9, 18, 18); g.fillStyle = '#d8d8e8'; g.fillRect(-7, -7, 14, 14); g.fillStyle = '#7a7a8a'; g.fillRect(-2, -2, 4, 6); }
    g.restore();
  }
  // DJ Halo's sound blast: a moving stack of equaliser bars, pink and cyan, flickering in height
  drawWave(g: CanvasRenderingContext2D, x: number, y: number, t: number, dir: number) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let col = 0; col < 4; col++) {
      const cx = x - dir * col * 16, n = 5 + Math.floor((Math.sin(t * 30 + col * 1.7) + 1) * 3), a = 0.85 - col * 0.18;
      for (let i = 0; i < n; i++) { g.fillStyle = i > 6 ? `rgba(255,80,200,${a})` : `rgba(80,230,255,${a})`; g.fillRect(cx - 6, y - 10 - i * 12, 12, 8); }
    }
    g.restore();
  }
  // Switch's rail spark: a crackling cyan bolt running low along the floor (jagged lines, no glow circles)
  drawSpark(g: CanvasRenderingContext2D, x: number, y: number, t: number, dir: number) {
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    const seed = Math.floor(t * 24);
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = k === 0 ? 'rgba(240,255,255,0.95)' : k === 1 ? 'rgba(90,220,255,0.8)' : 'rgba(150,120,255,0.55)'; g.lineWidth = k === 0 ? 2 : 4 - k;
      g.beginPath(); let px = x + dir * 30, py = y - 8; g.moveTo(px, py);
      for (let i = 1; i <= 8; i++) { const r = Math.sin((seed + i * 7 + k * 13) * 12.9898) * 43758.5453; const f = r - Math.floor(r); px = x + dir * (30 - i * 12); py = y - 8 - f * (26 + k * 8) - (i % 2) * 6; g.lineTo(px, py); }
      g.stroke();
    }
    g.fillStyle = 'rgba(200,250,255,0.9)'; for (let i = 0; i < 4; i++) { const r = Math.sin((seed + i * 31) * 78.233) * 9631.7; const f = r - Math.floor(r); g.fillRect(x - dir * f * 90, y - 4 - f * 30, 3, 3); }
    g.restore();
  }
  // a motorbike wheel: black tyre, chrome rim, spokes turning
  drawWheel(g: CanvasRenderingContext2D, x: number, y: number, rot: number, r: number) {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = '#121018'; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3a3448'; g.lineWidth = 3; g.setLineDash([4, 5]); g.beginPath(); g.arc(0, 0, r - 2, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#c8ccd8'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, r * 0.68, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66); g.stroke(); }
    g.fillStyle = '#8a8e9a'; g.fillRect(-5, -5, 10, 10); g.restore();
  }
  // walking up or down stairs: the body is drawn as usual, but the leg nearer the top of the stairs is lifted a whole
  // step, so each boot lands on its own tread instead of the front one sinking into the step above
  drawOnStairs(g: CanvasRenderingContext2D, a: Actor, x: number, y: number, sx: number, sy: number, rot: number, alpha: number, piv: number, up: number, RISE = 19) {
    const W = 360, H = 360, FY = H - 24, c = stairCv || (stairCv = document.createElement('canvas'));
    if (c.width !== W) { c.width = W; c.height = H; }
    const d = c.getContext('2d')!; d.clearRect(0, 0, W, H);
    drawFrameX(d, a.atlas, a.frame, W / 2, FY, a.face < 0, sx, sy, rot, 1, piv);
    const hgt = a.height * sy, hip = Math.round(FY - hgt * 0.5), knee = Math.round(FY - hgt * 0.26), ox = Math.round(x - W / 2), oy = Math.round(y - FY);
    g.save(); g.globalAlpha = alpha;
    g.drawImage(c, 0, 0, W, hip, ox, oy, W, hip);
    const bands: [number, number, number][] = []; const NB = 5;
    for (let i = 0; i < NB; i++) { const y0 = Math.round(hip + (knee - hip) * i / NB), y1 = Math.round(hip + (knee - hip) * (i + 1) / NB); bands.push([y0, y1, (i + 0.5) / NB]); }
    bands.push([knee, H, 1]);
    const CW = 3;
    for (let cx0 = 0; cx0 < W; cx0 += CW) {
      const dx = (cx0 + CW / 2 - W / 2) * up, lift = Math.min(RISE, Math.max(0, dx * 1.3 * RISE / 19));
      for (const [y0, y1, f] of bands) {
        const o = Math.round(lift * f);
        g.drawImage(c, cx0, y0, CW, y1 - y0, ox + cx0, oy + y0 - o, CW, y1 - y0 + (f < 1 ? 1 : 0));
      }
    }
    g.restore();
  }
  // a weapon sprite (sheet 'weapons': pipe, bat, knife, bottle lying flat, handle on the left) rotated about a point
  // `grip` along its length (0 = butt end, 0.5 = middle)
  drawWeapon(g: CanvasRenderingContext2D, type: string, x: number, y: number, ang: number, face: number, grip: number) {
    const at = ART.atlas.weapons; const fi = type === 'molotov' ? 3 : WEAPONS[type]?.frame ?? 0;
    const len = type === 'molotov' ? 30 : WEAPONS[type]?.len || 80;
    g.save(); g.translate(Math.round(x), Math.round(y)); g.scale(face || 1, 1); g.rotate(ang);
    if (at && at.frames[fi]) { const [fx, fy, w, h, bx, cy] = at.frames[fi]; g.drawImage(at.img, fx, fy, w, h, -bx - len * grip, -cy, w, h); }
    else {
      g.lineCap = 'round';
      g.strokeStyle = '#1a0d2a'; g.lineWidth = type === 'bat' ? 14 : 10; g.beginPath(); g.moveTo(-len * grip, 0); g.lineTo(len * (1 - grip), 0); g.stroke();
      g.strokeStyle = type === 'bat' ? '#b07a3a' : type === 'knife' ? '#d8e0ea' : type === 'molotov' ? '#4a9a4a' : '#8a92a0'; g.lineWidth = type === 'bat' ? 9 : 6; g.beginPath(); g.moveTo(-len * grip, 0); g.lineTo(len * (1 - grip), 0); g.stroke();
    }
    g.restore();
  }
  // where the weapon sits for this pose: grip point (from the feet) and angle (0 = pointing forward, -PI/2 = straight up)
  heldPose(a: Hero | Enemy): { hx: number; hy: number; ang: number } | null {
    const type = a.weapon!; const w = WEAPONS[type]; const st = a.state; const t = a.t;
    const knife = type === 'knife';
    const carry = knife ? -0.35 : type === 'bat' ? -2.1 : -1.9;
    const ease = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
    let ang = carry;
    if (a instanceof Hero) {
      if (['fall', 'bounce', 'down', 'getup', 'dead', 'grabbed', 'super', 'team', 'respawn', 'suplex', 'scissor', 'gswing', 'toss', 'special'].includes(st)) return null;
      if (st === 'walk' || st === 'climb') ang = carry + Math.sin(this.time * 10) * 0.08;
      else if (st === 'run' || st === 'dash' || st === 'dashatk') ang = knife ? -0.2 : -1.75;
      else if (st === 'jump' || st === 'wall' || st === 'airdash') ang = knife ? -0.6 : -1.65;
      else if (st === 'jumpatk') ang = knife ? 0.2 : 0.5;
      else if (st === 'hurt') ang = 0.9;
      else if (st === 'pickup') { if (t < 0.12) ang = 0; else ang = carry - (1 - ease((t - 0.12) / 0.16)) * Math.PI * 2; }
      else if (st === 'wthrow') ang = t < 0.12 ? -2.6 + t * 2 : -0.6;
      else if (st === 'wswing' && type === 'bat') {
        // the classic arcade overhead chop: raised high over the head, brought straight down onto the opponent's head
        // and shoulders, follow through low in front, then back up onto the shoulder
        const at = w.at;
        // the bat meets them exactly on the hit frame, so the hit-stop freezes it on top of their head
        if (t < at - 0.06) ang = -2.1 - 0.75 * ease(t / (at - 0.06));
        else if (t < at) ang = -2.85 + 2.45 * ease((t - at + 0.06) / 0.06);
        else if (t < at + 0.16) ang = -0.4 + 1.2 * ease((t - at) / 0.16);
        else ang = 0.8 - 2.9 * ease((t - at - 0.16) / (w.dur - at - 0.16));
      } else if (st === 'wswing') {
        if (a.wstep % 2 === 1) ang = t < w.at ? -2.3 - 0.7 * ease(t / w.at) : t < w.dur * 0.7 ? -1.2 + 1.3 * ease((t - w.at) / 0.06) : 0.1 - 0.4 * ease((t - w.dur * 0.7) / (w.dur * 0.3));
        else ang = t < w.at ? -2.0 - 0.95 * ease(t / w.at) : t < w.dur * 0.7 ? -1.35 + 1.95 * ease((t - w.at) / 0.06) : 0.6 - 0.3 * ease((t - w.dur * 0.7) / (w.dur * 0.3));
      } else ang = carry + Math.sin(this.time * 3) * 0.03;
    } else {
      if (!['idle', 'walk', 'hover', 'block', 'taunt', 'wind', 'strike', 'recover', 'hurt', 'dizzy', 'held', 'land', 'door', 'hold'].includes(st)) return null;
      if (st === 'wind') ang = -2.2 - 0.7 * ease(t / (a.atk?.wind || 0.4));
      else if (st === 'strike') ang = -1.3 + 1.8 * ease(t / 0.07);
      else if (st === 'recover') ang = t < 0.14 ? 0.5 : carry;
      else if (st === 'hurt' || st === 'held' || st === 'dizzy') ang = 1.0 + Math.sin(this.time * 6) * 0.1;
      else if (st === 'walk') ang = carry + Math.sin(this.time * 9 + a.id) * 0.08;
    }
    if (a instanceof Enemy && (st === 'hurt' || st === 'held' || st === 'dizzy')) { const hp = this.handPos(a, a.def.fr.idle); return { hx: hp[0] - 34, hy: hp[1] + 6, ang }; }
    const hp = this.handPos(a, a.frame);
    return { hx: hp[0], hy: hp[1], ang };
  }
  drawHeld(g: CanvasRenderingContext2D, a: Hero | Enemy, x: number, y: number, sx = 1, sy = 1) {
    const p = this.heldPose(a); if (!p) return;
    const type = a.weapon!; const w = WEAPONS[type];
    const hx = x + a.face * p.hx * sx, hy = y + p.hy * sy;
    // swing smear: an arc swept by the weapon's tip right after the blow
    const swinging = (a.state === 'wswing' && a.t > w.at - (type === 'bat' ? 0.05 : 0.03) && a.t < w.at + 0.1) || (a.state === 'strike' && a.t < 0.12);
    if (swinging && type === 'bat' && a instanceof Hero) {
      const q = clamp((a.t - w.at) / 0.1, 0, 1), r1 = w.len * 1.3, r0 = w.len * 0.85, a1 = p.ang, a0 = Math.max(-2.6, a1 - 1.9);
      // the trail swings round the shoulder, which sits behind the outstretched hand
      const ox = hx - a.face * w.len * 0.55, oy = hy + 4;
      if (a1 - a0 < 0.05) { this.drawWeapon(g, type, hx, hy, p.ang, a.face, 0.14); return; }
      g.save(); g.globalAlpha = 0.7 * (1 - q); g.fillStyle = '#fff4d8'; g.beginPath();
      const n = 14, pt = (ang: number, rr: number) => [ox + a.face * Math.cos(ang) * rr, oy + Math.sin(ang) * rr];
      for (let i = 0; i <= n; i++) { const t2 = a0 + (a1 - a0) * i / n; const [px, py] = pt(t2, r1); g.lineTo(px, py); }
      for (let i = n; i >= 0; i--) { const t2 = a0 + (a1 - a0) * i / n, rr = r1 - (r1 - r0) * Math.sin(Math.PI * 0.5 * i / n); const [px, py] = pt(t2, rr); g.lineTo(px, py); }
      g.closePath(); g.fill(); g.globalAlpha = 0.9 * (1 - q); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.beginPath();
      for (let i = Math.floor(n * 0.4); i <= n; i++) { const t2 = a0 + (a1 - a0) * i / n; const [px, py] = pt(t2, r1); g.lineTo(px, py); } g.stroke(); g.restore();
    } else if (swinging) {
      g.save(); g.strokeStyle = type === 'bat' ? 'rgba(255,230,180,0.55)' : 'rgba(225,240,255,0.6)'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath();
      const r = w.len * 0.92; const a0 = a instanceof Hero && a.wstep % 2 === 1 ? -0.9 : -2.4, a1 = p.ang;
      if (a.face > 0) g.arc(hx, hy, r, a0, a1); else g.arc(hx, hy, r, Math.PI - a1, Math.PI - a0);
      g.stroke(); g.restore();
    }
    this.drawWeapon(g, type, hx, hy, p.ang, a.face, type === 'knife' ? 0.22 : 0.14);
  }
  // little stars and birds circling a dizzy thug's head
  drawStars(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
    g.save();
    for (let i = 0; i < 4; i++) {
      const a = t * 5 + i * Math.PI / 2; const px = x + Math.cos(a) * 30, py = y + Math.sin(a) * 9; const front = Math.sin(a) > 0;
      g.globalAlpha = front ? 1 : 0.55; g.fillStyle = i % 2 ? '#ffe14a' : '#ffffff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 2;
      g.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 3 : 7.5, b = k * Math.PI / 5 - Math.PI / 2 + t * 4; g.lineTo(px + Math.cos(b) * r, py + Math.sin(b) * r); } g.closePath(); g.stroke(); g.fill();
    }
    // two little bluebirds flapping round the other way, between the stars
    for (let i = 0; i < 2; i++) {
      const a = -t * 3.6 + i * Math.PI + Math.PI / 4, px = x + Math.cos(a) * 40, py = y - 6 + Math.sin(a) * 11, dir = Math.sin(a) > 0 ? -1 : 1, flap = Math.sin(t * 26 + i * 2);
      g.globalAlpha = Math.sin(a) > 0 ? 1 : 0.6;
      g.save(); g.translate(Math.round(px), Math.round(py)); g.scale(dir * 1.45, 1.45);
      g.fillStyle = '#1a0d2a'; g.beginPath(); g.ellipse(0, 0, 8.5, 6, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#4ab4ff'; g.beginPath(); g.ellipse(0, 0, 7, 4.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(1.5, 1.5, 3.5, 2.2, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#1a0d2a'; g.fillRect(3, -2.5, 2, 2);                       // eye
      g.fillStyle = '#ffb02a'; g.beginPath(); g.moveTo(6.5, -1); g.lineTo(11, 0); g.lineTo(6.5, 1.5); g.closePath(); g.fill();   // beak
      g.fillStyle = '#2a7ad8'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-3, -1); g.lineTo(-7, -1 - 7 * flap); g.lineTo(1, -2); g.closePath(); g.fill(); g.stroke();   // wing
      g.fillStyle = '#2a7ad8'; g.beginPath(); g.moveTo(-6, 0); g.lineTo(-11, -3); g.lineTo(-10, 2); g.closePath(); g.fill();   // tail
      g.restore();
    }
    g.restore();
  }
  drawHeli(g: CanvasRenderingContext2D) {
    const I = this.intro; if (!I || !I.heli) return;
    const Hl = I.heli, b = I.boss, cx = this.cam.x, cy = this.cam.y, t = I.t;
    const x = Math.round(Hl.x - cx), y = Math.round(Hl.y - cy + Math.sin(t * 3) * 4);
    if (x < -480 || x > VW + 480 || y < -200) return;
    const moving = !I.landed ? Math.max(0, 1 - Math.min(1, (t - 0.1) / 2.0)) : I.t - I.landT > 0.6 ? 0.8 : 0, tilt = -0.1 * moving;
    g.save();
    const HS = 1.25, rot = (px: number, py: number): [number, number] => [x + HS * (px * Math.cos(tilt) - py * Math.sin(tilt)), y + HS * (px * Math.sin(tilt) + py * Math.cos(tilt))];
    const A = ART.atlas.heli;
    if (A) {
      // the black federal helicopter, drawn in the game's art; the code adds the spinning blades and the lights
      const f = A.frames[0], ox = -18 * HS - 234.2, oy = -43 * HS - 126.4 + 34; // placed so the winch hook sits where the chain starts
      g.save(); g.translate(x, y); g.rotate(tilt);
      g.drawImage(A.img, f[0], f[1], f[2], f[3], ox, oy, f[2], f[3]);
      const tx = ox + 539.9, ty = oy + 27.7, ta = t * 50; g.strokeStyle = 'rgba(8,8,12,0.8)'; g.lineWidth = 4; g.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const a = ta + i * Math.PI / 2, c = Math.cos(a) * 30, sn = Math.sin(a) * 30; g.beginPath(); g.moveTo(tx - c, ty - sn); g.lineTo(tx + c, ty + sn); g.stroke(); }
      if (Math.floor(t * 3) % 2 === 0) { g.fillStyle = '#ff3a2a'; g.fillRect(ox + 300, oy + 44, 6, 4); }
      if (Math.floor(t * 5) % 5 === 0) { g.fillStyle = '#ffffff'; g.fillRect(tx - 3, ty - 12, 6, 4); }
      const mx = ox + 215.9, my = oy + 9, R = 375;
      g.fillStyle = 'rgba(14,14,22,0.28)'; g.beginPath(); g.ellipse(mx, my, R, 11, 0, 0, Math.PI * 2); g.fill();
      const ra = t * 38;
      for (let i = 0; i < 4; i++) { const c = Math.cos(ra + i * Math.PI / 2); g.fillStyle = 'rgba(4,4,8,0.85)'; g.fillRect(mx + Math.min(0, c * R), my - 3, Math.abs(c * R), 6); }
      g.restore();
    } else {
    g.save(); g.translate(x, y); g.rotate(tilt); g.scale(HS, HS);
    // an unmarked black government helicopter: gloss black, smoked glass, a thin grey pinstripe, no markings
    const ink = '#030305', rim = '#56607a', stripe = '#8a94a6';
    const blackGr = (y0: number, y1: number) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, rim); q.addColorStop(0.12, '#262b36'); q.addColorStop(0.45, '#111319'); q.addColorStop(1, '#050608'); return q; };
    // tail boom, tapering back to the fin
    g.fillStyle = ink; g.beginPath(); g.moveTo(60, -32); g.lineTo(254, -16); g.lineTo(254, 4); g.lineTo(60, 28); g.closePath(); g.fill();
    g.fillStyle = blackGr(-28, 24); g.beginPath(); g.moveTo(62, -28); g.lineTo(250, -13); g.lineTo(250, 1); g.lineTo(62, 24); g.closePath(); g.fill();
    g.fillStyle = stripe; g.beginPath(); g.moveTo(62, 6); g.lineTo(240, -5); g.lineTo(240, -3); g.lineTo(62, 9); g.closePath(); g.fill();
    g.fillStyle = 'rgba(160,180,210,0.18)'; g.beginPath(); g.moveTo(70, -24); g.lineTo(236, -12); g.lineTo(236, -10); g.lineTo(70, -20); g.closePath(); g.fill();
    // swept fin with a ducted tail rotor, and the stabiliser
    g.fillStyle = ink; g.beginPath(); g.moveTo(214, -14); g.lineTo(246, -78); g.lineTo(266, -78); g.lineTo(266, 6); g.lineTo(230, 6); g.closePath(); g.fill();
    g.fillStyle = blackGr(-76, 4); g.beginPath(); g.moveTo(220, -13); g.lineTo(249, -74); g.lineTo(262, -74); g.lineTo(262, 2); g.lineTo(232, 2); g.closePath(); g.fill();
    g.fillStyle = ink; g.beginPath(); g.ellipse(246, -20, 15, 15, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(70,78,96,0.5)'; g.beginPath(); g.ellipse(246, -20, 12, 12, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(8,8,12,0.9)'; g.lineWidth = 2; const ta = t * 50;
    for (let i = 0; i < 4; i++) { const a = ta + i * Math.PI / 2; g.beginPath(); g.moveTo(246, -20); g.lineTo(246 + Math.cos(a) * 11, -20 + Math.sin(a) * 11); g.stroke(); }
    g.fillStyle = ink; g.beginPath(); g.moveTo(196, -4); g.lineTo(232, -6); g.lineTo(236, 2); g.lineTo(196, 4); g.closePath(); g.fill();
    // skids with cross tubes, upturned at the front
    g.strokeStyle = ink; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-70, 46); g.lineTo(-80, 70); g.moveTo(36, 46); g.lineTo(30, 70); g.stroke();
    g.beginPath(); g.moveTo(80, 70); g.lineTo(-110, 70); g.quadraticCurveTo(-130, 70, -134, 56); g.stroke();
    g.strokeStyle = '#4a5468'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(78, 68); g.lineTo(-110, 68); g.quadraticCurveTo(-128, 68, -132, 57); g.stroke();
    // engine cowling with intakes, twin exhausts heat-shimmering at the back
    g.fillStyle = ink; g.beginPath(); g.roundRect(-70, -74, 130, 30, 10); g.fill();
    g.fillStyle = blackGr(-72, -46); g.beginPath(); g.roundRect(-66, -70, 122, 24, 8); g.fill();
    g.fillStyle = '#020203'; g.beginPath(); g.roundRect(-58, -64, 22, 12, 4); g.fill(); g.beginPath(); g.roundRect(20, -64, 22, 12, 4); g.fill();
    g.fillStyle = 'rgba(110,120,140,0.35)'; for (let i = 0; i < 4; i++) { g.fillRect(-56 + i * 5, -62, 2, 8); g.fillRect(22 + i * 5, -62, 2, 8); }
    g.fillStyle = ink; g.beginPath(); g.roundRect(52, -70, 20, 10, 3); g.fill(); g.beginPath(); g.roundRect(52, -58, 20, 10, 3); g.fill();
    g.fillStyle = 'rgba(255,120,50,' + (0.25 + 0.2 * Math.sin(t * 20)) + ')'; g.fillRect(68, -68, 4, 6); g.fillRect(68, -56, 4, 6);
    // fuselage: long sloped nose, deep cabin, a clean sweep into the boom
    const body = () => { g.beginPath(); g.moveTo(-156, 22); g.bezierCurveTo(-158, -8, -134, -44, -90, -52); g.lineTo(44, -54); g.bezierCurveTo(70, -54, 80, -36, 82, -24); g.lineTo(82, 28); g.bezierCurveTo(64, 48, 22, 52, -20, 52); g.lineTo(-116, 50); g.bezierCurveTo(-142, 48, -154, 38, -156, 22); g.closePath(); };
    g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 8; body(); g.stroke(); g.fill();
    g.save(); body(); g.clip();
    g.fillStyle = blackGr(-54, 52); g.fillRect(-170, -60, 260, 120);
    // gloss: a long soft reflection along the shoulder, and the city's purple glow on the belly
    g.fillStyle = 'rgba(190,205,235,0.16)'; g.beginPath(); g.moveTo(-120, -40); g.bezierCurveTo(-80, -50, 20, -50, 76, -40); g.lineTo(76, -34); g.bezierCurveTo(20, -42, -80, -42, -120, -34); g.closePath(); g.fill();
    g.fillStyle = 'rgba(150,80,200,0.12)'; g.fillRect(-170, 40, 260, 14);
    g.fillStyle = stripe; g.fillRect(-170, 16, 260, 3);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(-170, 19, 260, 2);
    // panel seams
    g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-54, -54); g.lineTo(-54, 52); g.moveTo(66, -54); g.lineTo(66, 52); g.moveTo(-170, 34); g.lineTo(90, 34); g.stroke();
    g.strokeStyle = 'rgba(120,135,160,0.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-53, -54); g.lineTo(-53, 52); g.moveTo(67, -54); g.lineTo(67, 52); g.stroke();
    g.restore();
    // smoked cockpit glass, the crew barely visible behind it
    const glass = () => { g.beginPath(); g.moveTo(-150, 12); g.bezierCurveTo(-150, -16, -130, -42, -92, -46); g.lineTo(-62, -46); g.lineTo(-62, 12); g.closePath(); };
    let gr = g.createLinearGradient(-148, -46, -62, 12); gr.addColorStop(0, '#2c3e52'); gr.addColorStop(0.5, '#0e1620'); gr.addColorStop(1, '#05080c');
    g.fillStyle = gr; glass(); g.fill(); g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
    g.save(); glass(); g.clip();
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.arc(-88, -20, 10, 0, Math.PI * 2); g.fill(); g.fillRect(-102, -12, 30, 24);
    g.fillStyle = 'rgba(80,200,255,0.35)'; g.fillRect(-120, 2, 18, 4);
    g.fillStyle = 'rgba(200,225,255,0.28)'; g.beginPath(); g.moveTo(-140, -4); g.quadraticCurveTo(-130, -30, -98, -40); g.lineTo(-94, -34); g.quadraticCurveTo(-122, -24, -132, 0); g.closePath(); g.fill();
    g.fillStyle = 'rgba(200,225,255,0.14)'; g.fillRect(-76, -42, 5, 48);
    g.restore();
    g.fillStyle = ink; g.fillRect(-104, -46, 4, 58);
    // rear cabin window, smoked
    g.fillStyle = ink; g.beginPath(); g.roundRect(18, -40, 40, 28, 6); g.fill();
    gr = g.createLinearGradient(20, -38, 56, -14); gr.addColorStop(0, '#22303e'); gr.addColorStop(1, '#05080c'); g.fillStyle = gr; g.beginPath(); g.roundRect(21, -37, 34, 22, 5); g.fill();
    g.fillStyle = 'rgba(200,225,255,0.2)'; g.fillRect(25, -35, 4, 18);
    // open side door with a dim red cabin light, and the winch arm above it
    g.fillStyle = '#030206'; g.fillRect(-48, -40, 60, 66);
    gr = g.createRadialGradient(-18, -34, 2, -18, -20, 48); gr.addColorStop(0, 'rgba(255,50,40,0.4)'); gr.addColorStop(1, 'rgba(255,30,30,0)');
    g.fillStyle = gr; g.fillRect(-48, -40, 60, 66);
    g.fillStyle = ink; g.fillRect(-50, -42, 120, 4);
    g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(-40, -38); g.lineTo(-40, -48); g.lineTo(-18, -48); g.stroke();
    g.fillStyle = '#5a6272'; g.beginPath(); g.arc(-18, -43, 4, 0, Math.PI * 2); g.fill();
    // under the nose: a camera turret and the big searchlight
    g.fillStyle = ink; g.fillRect(-132, 40, 6, 10); g.beginPath(); g.arc(-129, 56, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a303c'; g.beginPath(); g.arc(-129, 56, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#0a1a2a'; g.beginPath(); g.arc(-134, 57, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(120,200,255,0.7)'; g.fillRect(-136, 55, 2, 2);
    g.fillStyle = ink; g.beginPath(); g.roundRect(-108, 42, 26, 14, 4); g.fill();
    g.fillStyle = '#fff6d0'; g.beginPath(); g.ellipse(-108, 50, 4, 7, 0, 0, Math.PI * 2); g.fill();
    // antennas
    g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(-30, 52); g.lineTo(-36, 64); g.moveTo(10, -74); g.lineTo(16, -84); g.moveTo(120, -20); g.lineTo(128, -32); g.stroke();
    // nav lights and strobes
    const blink = Math.floor(t * 3) % 2 === 0;
    if (blink) { g.fillStyle = '#ff3a2a'; g.beginPath(); g.arc(-10, -76, 4, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,60,40,0.3)'; g.beginPath(); g.arc(-10, -76, 12, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#3aff6a'; g.beginPath(); g.arc(76, 12, 3, 0, Math.PI * 2); g.fill();
    if (Math.floor(t * 5) % 5 === 0) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(262, -76, 4, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(262, -76, 12, 0, Math.PI * 2); g.fill(); }
    // rotor mast and four blurred blades
    g.fillStyle = ink; g.fillRect(-10, -92, 12, 20); g.beginPath(); g.ellipse(-4, -92, 14, 5, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(14,14,22,0.28)'; g.beginPath(); g.ellipse(-4, -94, 300, 11, 0, 0, Math.PI * 2); g.fill();
    const ra = t * 38;
    for (let i = 0; i < 4; i++) { const c = Math.cos(ra + i * Math.PI / 2); g.fillStyle = 'rgba(4,4,8,0.85)'; g.fillRect(-4 + Math.min(0, c * 300), -97, Math.abs(c * 300), 5); }
    g.restore();
    }
    // the chain from the winch: to her hands while she slides, then swinging free until it is gone
    const [wx, wy] = rot(-18, ART.atlas.heli ? -43 + 34 / HS : -43); // the new helicopter sits a little lower, with its hook in the door
    if (!I.landed && b.z < 2000) {
      const hx = b.x - cx - b.face * (b.ex ? 47 : -18), hy = b.y - b.z - cy - (b.ex ? 194 : b.height * 0.9);
      this.chainLinks(g, wx, wy, hx, hy);
    } else if (I.landed) {
      const L = I.t - I.landT, sw = Math.sin(L * 5) * 26 * Math.exp(-L * 0.8);
      this.chainLinks(g, wx, wy, wx + sw - (L > 0.6 ? 18 : 0), wy + 150);
    }
    g.restore();
  }
  chainLinks(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    const n = Math.max(2, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 11));
    for (let i = 0; i <= n; i++) { const k = i / n, px = x0 + (x1 - x0) * k, py = y0 + (y1 - y0) * k; g.fillStyle = '#1a0d2a'; g.beginPath(); g.ellipse(px, py, i % 2 ? 3 : 5.5, i % 2 ? 6 : 4, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = i % 2 ? '#8a7a6a' : '#b0a090'; g.beginPath(); g.ellipse(px, py, i % 2 ? 1.8 : 4, i % 2 ? 4.5 : 2.6, 0, 0, Math.PI * 2); g.fill(); }
  }
  // the chain Mama slides down on, and her anchor swung round her head once she lands
  drawIntroWorld(g: CanvasRenderingContext2D, cx: number, cy: number) {
    const I = this.intro!, b = I.boss; if (b.def.id !== 'mama') return;
    const hx = b.x - cx + b.face * 18, hy = b.y - b.z - cy - b.height * 0.9;
    const link = (x0: number, y0: number, x1: number, y1: number) => { const n = Math.max(2, Math.floor(Math.hypot(x1 - x0, y1 - y0) / 11)); for (let i = 0; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k; g.fillStyle = '#1a0d2a'; g.beginPath(); g.ellipse(x, y, i % 2 ? 3 : 5.5, i % 2 ? 6 : 4, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = i % 2 ? '#8a7a6a' : '#b0a090'; g.beginPath(); g.ellipse(x, y, i % 2 ? 1.8 : 4, i % 2 ? 4.5 : 2.6, 0, 0, Math.PI * 2); g.fill(); } };
    g.save();
    if (I.landed) { const L = I.t - I.landT; if (L > 0.45 && L < 1.95) { const a = L * 11, r = 95, ax = b.x - cx + Math.cos(a) * r, ay = b.y - cy - b.height * 1.05 + Math.sin(a) * r * 0.28; link(hx, hy, ax, ay); g.fillStyle = '#3a2a22'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.beginPath(); g.arc(ax, ay, 13, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillStyle = '#8a4a2a'; g.fillRect(ax - 3, ay - 16, 6, 22); } }
    g.restore();
  }
  drawBubble(g: CanvasRenderingContext2D, b: { a: Actor; text: string; t: number; life: number }, cx: number, cy: number) {
    const a = b.a; const k = Math.min(1, b.t * 8) * Math.min(1, (b.life - b.t) * 5);
    if (k <= 0) return;
    g.save(); g.font = '10px "Press Start 2P", monospace';
    const words = b.text.split(' '); const lines: string[] = []; let cur = '';
    for (const wd of words) { const t2 = cur ? cur + ' ' + wd : wd; if (g.measureText(t2).width > 190 && cur) { lines.push(cur); cur = wd; } else cur = t2; }
    lines.push(cur);
    const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 22, hgt = lines.length * 15 + 14;
    const ax = a.x - cx, ay = a.y - a.z - a.height - 18 - cy;
    let bx = clamp(ax - w / 2 + a.face * 30, 8, VW - w - 8), by = clamp(ay - hgt - 10, 96, VH - hgt - 8);
    g.globalAlpha = k; g.translate(bx + w / 2, by + hgt / 2); g.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k); g.translate(-(bx + w / 2), -(by + hgt / 2));
    g.fillStyle = '#fff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(bx, by, w, hgt, 10); g.fill(); g.stroke();
    const tx = clamp(ax, bx + 14, bx + w - 14);
    g.beginPath(); g.moveTo(tx - 8, by + hgt - 1); g.lineTo(tx + 2, by + hgt + 14); g.lineTo(tx + 8, by + hgt - 1); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(tx - 8, by + hgt); g.lineTo(tx + 2, by + hgt + 14); g.lineTo(tx + 8, by + hgt); g.stroke();
    g.fillStyle = a.kind === 'hero' ? (a as Hero).def.colour === '#9db64a' ? '#2a5a10' : '#b01828' : '#1a0d2a'; g.textAlign = 'center';
    lines.forEach((l, i) => g.fillText(l, bx + w / 2, by + 20 + i * 15));
    g.restore();
  }
  drawWind(g: CanvasRenderingContext2D, h: Hero, x: number, y: number) {
    const k = h.t / h.def.special.dur; const fade = Math.sin(Math.min(1, k) * Math.PI);
    g.save(); g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a0 = this.time * 16 + i * Math.PI / 2; const ry = h.def.id === 'brick' ? 26 : 34; const rx = (h.def.id === 'brick' ? 120 : 95) * (0.85 + 0.1 * i);
      const cyy = y - h.height * (h.def.id === 'brick' ? 0.62 : 0.3 + i * 0.12);
      g.strokeStyle = i % 2 ? 'rgba(255,255,255,' + (0.55 * fade) + ')' : h.def.colour; g.globalAlpha = i % 2 ? 1 : 0.6 * fade;
      g.lineWidth = 7 - i;
      g.beginPath(); g.ellipse(x, cyy, rx, ry, 0, a0, a0 + 1.9); g.stroke();
    }
    g.restore();
  }

  // swoosh shapes: jab = straight streak, kick = low arc, finisher = big haymaker / rising crescent, air = downward slash, weapons = wide overhead arc
  drawSmear(g: CanvasRenderingContext2D, f: Fx, x: number, gy: number, k: number) {
    const [who, w] = f.w!.split(':'); const H = f.h!, F = f.f!, R = f.s, z = f.z;
    const a = (1 - k) * (k < 0.2 ? k / 0.2 : 1);
    g.save(); g.translate(x, gy - z); g.scale(F, 1); g.globalAlpha = a * 0.9; g.lineCap = 'round';
    const crescent = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, th: number, col: string) => {
      const n = 18; g.beginPath();
      for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; g.lineTo(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry); }
      for (let i = n; i >= 0; i--) { const t = a0 + (a1 - a0) * i / n, q = th * Math.sin(Math.PI * i / n); g.lineTo(cx + Math.cos(t) * (rx - q), cy + Math.sin(t) * (ry - q * ry / rx)); }
      g.closePath(); g.fillStyle = col; g.fill();
    };
    const sweep = Math.min(1, k * 3);   // the arc draws itself in, then fades
    if (w === 'jab') {
      // a short, tight streak trailing the fist and ending at the knuckles (not out past them)
      const y = f.hy ?? -H * 0.66, tip = (f.hx ?? R * 0.8) + 3, tail = tip - 46; g.fillStyle = f.c!;
      g.beginPath(); g.moveTo(tail, y - 1); g.lineTo(tip - 9, y - 6); g.quadraticCurveTo(tip, y - 5, tip, y); g.quadraticCurveTo(tip, y + 5, tip - 9, y + 6); g.lineTo(tail, y + 1); g.closePath(); g.fill();
    } else if (w === 'kick') {
      crescent(10, -H * 0.36, R * 0.95, H * 0.2, -2.2, -2.2 + 2.6 * sweep, 22, f.c!);
    } else if (w === 'fin') {
      if (who === 'kat') crescent(0, -H * 0.5, R * 0.95, H * 0.48, 1.9, 1.9 - 3.4 * sweep, 30, f.c!);   // rising crescent kick
      else crescent(-10, -H * 0.6, R * 1.05, H * 0.2, -2.6, -2.6 + 3.2 * sweep, 30, f.c!);          // haymaker
      g.globalAlpha = a * 0.7; crescent(0, -H * 0.55, R * 0.8, H * 0.3, -1.6, -1.6 + 2.4 * sweep, 10, '#ffffff');
    } else if (w === 'back') {
      g.scale(-1, 1); crescent(-10, -H * 0.55, R * 0.95, H * 0.22, -2.6, -2.6 + 3.0 * sweep, 24, '#ffffff');
    } else if (w === 'air') {
      crescent(0, -H * 0.4, R * 0.9, H * 0.45, -1.8, -1.8 + 2.4 * sweep, 24, '#ffffff');
    } else if (w.startsWith('w_')) {
      const th = w === 'w_knife' ? 8 : w === 'w_bat' ? 30 : 24;
      crescent(0, -H * 0.55, R * 1.0, H * 0.5, -2.4, -2.4 + 3.0 * sweep, th, f.c!);
      if (w === 'w_knife') { g.globalAlpha = a; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -H * 0.55, R, H * 0.5, 0, -2.4, -2.4 + 3.0 * sweep); g.stroke(); }
    }
    g.restore();
  }
  drawFx(g: CanvasRenderingContext2D, f: Fx, cx: number, cy: number) {
    const x = f.x - cx, y = f.y - f.z - cy; const k = f.t / f.life;
    if (f.kind === 'crack') return;
    if (f.kind === 'cash') {
      const fl = Math.sin(f.t * 7 + f.rot!), al = f.t > f.life - 0.5 ? (f.life - f.t) / 0.5 : 1;
      g.save(); g.globalAlpha = al; g.translate(x, y); g.rotate(f.z > 0 ? fl * 0.6 : f.rot!); g.scale(f.s, f.s * (f.z > 0 ? Math.abs(Math.cos(f.t * 6 + f.rot!)) * 0.8 + 0.2 : 0.5));
      g.fillStyle = '#5ab85a'; g.strokeStyle = '#1a3a1a'; g.lineWidth = 1.5; g.fillRect(-11, -6, 22, 12); g.strokeRect(-11, -6, 22, 12);
      g.fillStyle = '#d8ffc8'; g.font = 'bold 9px monospace'; g.textAlign = 'center'; g.fillText('$', 0, 3.5); g.restore();
      return;
    }
    if (f.kind === 'streak') {
      // a white streak drawn back along its flight, thinning and shortening as it slows
      const sp = Math.hypot(f.vx, f.vz) || 1, L = Math.min(40, sp * 0.06) * f.s + 3, ux = f.vx / sp, uz = f.vz / sp;
      g.save(); g.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4; g.lineCap = 'round'; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1, 2.6 * f.s * (1 - k * 0.6));
      g.beginPath(); g.moveTo(Math.round(x), Math.round(y)); g.lineTo(Math.round(x - ux * L), Math.round(y + uz * L)); g.stroke(); g.restore();
      return;
    }
    if (f.kind === 'wburst') {
      // the flash at the moment of contact: thin white rays, a couple of frames, no glow
      g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(f.rot!); g.globalAlpha = 1 - k * 0.5; g.fillStyle = '#ffffff';
      const r = 30 * f.s * (0.7 + k * 0.5); g.beginPath();
      for (let i = 0; i < 16; i++) { const an = (i / 16) * Math.PI * 2, q = i % 2 ? r * 0.12 : r * (i % 4 ? 0.55 : 1); g.lineTo(Math.cos(an) * q, Math.sin(an) * q); }
      g.closePath(); g.fill(); g.restore();
      return;
    }
    if (f.kind === 'spark' && f.w === 'hit') {
      // a small, sharp hit spark: a hard white star with a yellow edge, gone in a few frames, no glow
      g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(f.rot!);
      const r = 22 * f.s * (k < 0.4 ? 1 : 1.15);
      const star = (rr: number, n: number, inner: number) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const an = (i / (n * 2)) * Math.PI * 2, q = i % 2 ? rr * inner : rr; g.lineTo(Math.cos(an) * q, Math.sin(an) * q); } g.closePath(); };
      g.fillStyle = '#1a0d2a'; star(r + 4, 4, 0.3); g.fill();
      g.fillStyle = f.c!; star(r, 4, 0.28); g.fill();
      if (k < 0.6) { g.fillStyle = '#fff0a0'; star(r * 0.6, 4, 0.3); g.fill(); g.rotate(Math.PI / 4); g.fillStyle = f.c!; star(r * 0.55, 4, 0.3); g.fill(); }
      g.restore();
    } else if (f.kind === 'spark') {
      g.save(); g.translate(x, y); g.rotate(f.rot!);
      const r = (26 + 30 * k) * f.s;
      g.fillStyle = k < 0.5 ? '#ffe98a' : '#ffd23a'; g.strokeStyle = '#ff7a20'; g.lineWidth = 3;
      g.beginPath(); for (let i = 0; i < 16; i++) { const rr = i % 2 ? r * 0.35 : r * (i % 4 ? 0.8 : 1); const an = (i / 16) * Math.PI * 2; g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } g.closePath(); g.stroke(); g.fill();
      g.restore();
    } else if (f.kind === 'dust') {
      g.fillStyle = `rgba(220,210,230,${0.55 * (1 - k)})`; g.beginPath(); g.arc(x, y, f.s * (1 + k), 0, Math.PI * 2); g.fill();
    } else if (f.kind === 'gem') {
      const F = ART.atlas.firefx; if (F) drawFrameX(g, F, 11, x, y, f.f! < 0, f.s, f.s, f.rot!, Math.min(1, (1 - k) * 3), 70);
      if (f.z === 0 && Math.floor(this.time * 12 + f.rot!) % 5 === 0) { g.fillStyle = '#ffffff'; g.fillRect(x - 1, y - 6, 2, 5); g.fillRect(x - 3, y - 4, 6, 1); }
    } else if (f.kind === 'shard') {
      g.save(); g.translate(x, y); g.rotate(f.rot!); g.fillStyle = f.c!; g.strokeStyle = '#2a140a'; g.lineWidth = 2; g.fillRect(-f.s, -f.s / 3, f.s * 2, f.s * 0.66); g.strokeRect(-f.s, -f.s / 3, f.s * 2, f.s * 0.66); g.restore();
    } else if (f.kind === 'ring') {
      g.strokeStyle = f.c!; g.globalAlpha = 1 - k; g.lineWidth = 8 * (1 - k) + 2;
      g.beginPath(); g.ellipse(x, y, f.s * (0.3 + k), f.s * (0.3 + k) * 0.3, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    } else if (f.kind === 'flame') {
      g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - k;
      g.fillStyle = k < 0.3 ? '#ffe070' : k < 0.6 ? '#ff8a20' : '#c02a10'; g.beginPath(); g.arc(x, y, f.s * (1 - k * 0.5), 0, Math.PI * 2); g.fill(); g.restore();
    } else if (f.kind === 'burst') {
      // layered comic starburst: dark rim, colour body, white-hot core
      const pop = k < 0.25 ? 0.7 + k * 1.6 : 1.1 - (k - 0.25) * 0.4, r = 34 * f.s * pop;
      g.save(); g.translate(x, y); g.rotate(f.rot!); g.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
      const star = (rr: number, sp: number, n: number) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2; const q = i % 2 ? rr * sp : rr * (i % 4 ? 0.82 : 1); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); };
      g.fillStyle = '#1a0d2a'; star(r * 1.12, 0.42, 9); g.fill();
      g.fillStyle = f.c!; star(r, 0.42, 9); g.fill();
      g.fillStyle = '#fff0a0'; star(r * 0.55, 0.5, 7); g.fill();
      g.restore();
    } else if (f.kind === 'lines' && false) {
      // speed lines blasting out the far side of the hit
      g.save(); g.globalAlpha = 1 - k; g.strokeStyle = '#ffffff'; g.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.16 + Math.sin(f.rot! + i) * 0.05, len = (60 + (i % 3) * 30) * f.s, st = 20 + k * 90 * f.s;
        g.lineWidth = i % 2 ? 2 : 4; g.beginPath(); g.moveTo(x + f.f! * Math.cos(a) * st, y + Math.sin(a) * st); g.lineTo(x + f.f! * Math.cos(a) * (st + len), y + Math.sin(a) * (st + len)); g.stroke(); }
      g.restore();
    } else if (f.kind === 'glow') {
      // light from the hit spills on the floor, and the wet floor reflects it
      const a = (1 - k) * (1 - k), gy = f.y - cy, R = 120 * f.s;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.45 * a; let gr = g.createRadialGradient(x, gy, 0, x, gy, R); gr.addColorStop(0, f.c!); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr;
      g.beginPath(); g.ellipse(x, gy, R, R * 0.3, 0, 0, Math.PI * 2); g.fill();
      if (this.room.id !== 'basement') { g.globalAlpha = 0.32 * a; g.translate(x, gy + 6); g.scale(1, 4); gr = g.createRadialGradient(0, 0, 0, 0, 0, 16 * f.s); gr.addColorStop(0, f.c!); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(-16 * f.s, 0, 32 * f.s, 16 * f.s); }
      g.restore();
    } else if (f.kind === 'smear') {
      this.drawSmear(g, f, x, f.y - cy, k);
    } else if (f.kind === 'drop') {
      g.save(); g.globalAlpha = 1 - k * 0.6;
      if (f.w === 'spark') { g.strokeStyle = f.c!; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x - f.vx * 0.03, y + f.vz * 0.03); g.stroke(); }
      else { g.fillStyle = f.c!; g.beginPath(); g.ellipse(x, y, f.s * 1.3, f.s, Math.atan2(-f.vz, f.vx), 0, Math.PI * 2); g.fill(); }
      g.restore();
    } else if (f.kind === 'hat') {
      const a = f.t > f.life - 0.5 ? (f.life - f.t) / 0.5 : 1; g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgba(10,5,25,0.3)'; g.beginPath(); g.ellipse(x, f.y - cy, 12, 3.5, 0, 0, Math.PI * 2); g.fill();
      g.translate(x, y - 4); g.rotate(f.rot!); g.fillStyle = f.c!; g.strokeStyle = '#0a0612'; g.lineWidth = 2;
      if (f.w === 'shades') { g.beginPath(); g.ellipse(-7, 0, 6, 4, 0, 0, Math.PI * 2); g.ellipse(7, 0, 6, 4, 0, 0, Math.PI * 2); g.fill(); g.stroke(); g.fillRect(-2, -1.5, 4, 2); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(-10, -2, 3, 1.5); }
      else if (f.w === 'bandana') { g.beginPath(); g.moveTo(-12, -3); g.lineTo(12, -3); g.lineTo(4, 6); g.lineTo(-4, 6); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.fillRect(-4, -1, 2, 2); g.fillRect(3, 0, 2, 2); }
      else { g.beginPath(); g.ellipse(0, 0, 10, 7, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillRect(0, -1, 15, 3); g.strokeRect(0, -1, 15, 3); }
      g.restore();
    } else if (f.kind === 'glint') {
      g.save(); g.globalAlpha = 1 - k; g.strokeStyle = '#ffffff'; g.lineCap = 'round'; g.lineWidth = 3 * (1 - k) + 1;
      const L = 70 + k * 40; g.beginPath(); g.moveTo(x - L * f.f!, y - L * 0.5); g.lineTo(x + L * f.f!, y + L * 0.5); g.stroke();
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x + 14, y); g.moveTo(x, y - 14); g.lineTo(x, y + 14); g.stroke(); g.restore();
    } else if (f.kind === 'text') {
      g.font = '12px "Press Start 2P", monospace'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#1a0d2a'; g.fillStyle = f.c!;
      g.globalAlpha = 1 - k * k; g.strokeText(f.text!, x, y); g.fillText(f.text!, x, y); g.globalAlpha = 1;
    }
  }
}
