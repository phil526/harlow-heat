import { loadAll, ART, needStage, stageLoaded } from './assets';
import { Game, Hero, VW, VH } from './game';
import { HEROES, OUTFITS, WEAPONS, ENEMIES, HX2 } from './defs';
import { skinButtons } from './buttons';
import { pollInput, initTouch, Device, testInput, blankPad, touch, applyDpad } from './input';
import * as sfx from './audio';
import { drawFrame, drawFrameX } from './sprites';
import { Ride, RIDE_LEGS } from './ride';
import { stageOf, LAST_STAGE, STAGE } from './stage';
import { S, saveSettings, DIFFS, diffK, scores, qualifies, addScore, ACTIONS, resetControls, Action } from './settings';
import { lastKey, lastBtn, clearLast, keyName, XBOX } from './input';
if (XBOX) document.documentElement.style.cursor = 'none';   // on the console the pad plays the game; no stray pointer over it

const canvas = document.getElementById('game') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
let K = 1;
function resize() {
  const s = Math.min(innerWidth / VW, innerHeight / VH);
  const cw = Math.floor(VW * s), ch = Math.floor(VH * s);
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  K = Math.min(2, Math.max(1, (cw * (devicePixelRatio || 1)) / VW));
  canvas.width = Math.round(VW * K); canvas.height = Math.round(VH * K);
}
addEventListener('resize', resize); resize();
skinButtons(); initTouch(document.getElementById('touch')!);

const FONT = '"Press Start 2P", monospace';
type Scene = 'loading' | 'godsetup' | 'title' | 'select' | 'game' | 'help' | 'ride' | 'comic' | 'options' | 'levelend' | 'scores';
let scene: Scene = 'loading'; let loadF = 0; let t = 0;
let game: Game | null = null; let paused = false; let pauseSel = 0;
// Played from the Trocadero Arcade website (phil526.github.io): the title and pause menus then offer
// BACK TO ARCADE, which opens the arcade's home page. Hidden on the Claude link and elsewhere (?arcade shows it anywhere).
const ARCADE = /^(phil526\.github\.io|(www\.)?trocaderoarcade\.com)$/.test(location.hostname) || new URLSearchParams(location.search).has('arcade');
const goToArcade = () => { setTimeout(() => { location.href = (/trocaderoarcade\.com$/.test(location.hostname) ? location.origin + '/' : 'https://www.trocaderoarcade.com/'); }, 200); };
let menuSel = 0; const MENU = ['1 PLAYER', '1 PLAYER + CPU PARTNER', '2 PLAYERS', 'SKIP TO THE RIDE', 'GOD MODE', 'OPTIONS', 'HIGH SCORES', 'CONTROLS', ...(ARCADE ? ['BACK TO ARCADE'] : [])]; const MY0 = VH - 222, MDY = ARCADE ? 24 : 26;
let testStage = false;
let rideOnly = false; let ride: Ride | null = null; let trans: { img: HTMLCanvasElement; t: number } | null = null;
let mode = 0; let sel = { p1dev: '', p1: 0, p2dev: '', p2: 1, p1ok: false, p2ok: false, o1: 0, o2: 0 };
const params = new URLSearchParams(location.search);
const TEST = params.has('test');

function text(s: string, x: number, y: number, size = 16, col = '#fff', align: CanvasTextAlign = 'center', outline = '#1a0d2a') {
  g.font = `${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'alphabetic';
  if (outline) { g.lineWidth = Math.max(3, size / 3); g.strokeStyle = outline; g.lineJoin = 'round'; g.strokeText(s, x, y); }
  g.fillStyle = col; g.fillText(s, x, y);
}
function face(k: string, x: number, y: number, s: number, dim = false) {
  const r = ART.faceRects[k];
  if (!r) { // no portrait yet: crop the head from the character's idle frame
    const at = ART.atlas[k]; const f = at?.frames?.[0]; if (!f) return;
    const sw = Math.min(f[2], f[3] * 0.3); g.fillStyle = '#1a0d2a'; g.fillRect(x - 3, y - 3, s + 6, s + 6);
    g.globalAlpha = dim ? 0.35 : 1; g.drawImage(at.img, f[0] + f[4] - sw / 2, f[1], sw, sw, x, y, s, s); g.globalAlpha = 1;
    g.strokeStyle = '#ffe14a'; g.lineWidth = 2; g.strokeRect(x - 1, y - 1, s + 2, s + 2); return;
  }
  g.fillStyle = '#1a0d2a'; g.fillRect(x - 3, y - 3, s + 6, s + 6);
  g.globalAlpha = dim ? 0.35 : 1; g.drawImage(ART.faces, r[0], r[1], r[2], r[3], x, y, s, s); g.globalAlpha = 1;
  g.strokeStyle = '#ffe14a'; g.lineWidth = 2; g.strokeRect(x - 1, y - 1, s + 2, s + 2);
}
// delayed damage on the hero bars: a pale strip shows what the last hits took, holds a moment, then drains
const LAG = new WeakMap<object, { v: number; hold: number; at: number }>();
function lagOf(key: object, f: number, t: number) {
  let L = LAG.get(key); if (!L) { L = { v: f, hold: 0, at: t }; LAG.set(key, L); }
  const dt = Math.min(0.1, Math.max(0, t - L.at)); L.at = t;
  if (f >= L.v) { L.v = f; L.hold = 0; } else { if (!L.hold) L.hold = t + 0.45; if (t > L.hold) L.v = Math.max(f, L.v - 0.7 * dt); }
  return L.v;
}
function bar(x: number, y: number, w: number, h: number, f: number, col = '#ffe14a', back = '#c0182a', lag = 0) {
  g.fillStyle = '#1a0d2a'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle = back; g.fillRect(x, y, w, h);
  if (lag > f) { g.fillStyle = '#fff2d0'; g.fillRect(x, y, Math.min(1, lag) * w, h); }
  g.fillStyle = col; g.fillRect(x, y, Math.max(0, w * f), h);
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y, Math.max(0, w * f), 3);
}

let tap: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { const r = canvas.getBoundingClientRect(); tap = { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; sfx.unlock(); });
function anyPressed(devs: Device[], k: 'attackP' | 'startP' | 'jumpP') { return devs.find((d) => d.pad[k]); }

// ---------------- scenes ----------------
function updateTitle(devs: Device[]) {
  sfx.music('title');
  if (tap) { const i = Math.round((tap.y - MY0) / MDY); tap = null; if (i >= 0 && i < MENU.length) { menuSel = i; if (i >= 5) { openMenu(i); return; } if (i === 4) { setDev = touch.active ? 'touch' : 'kbA'; setSel = SETUP_ROWS.length - 2; scene = 'godsetup'; sfx.play('menuOk'); return; } devRun = null; if (i === 2 && touch.active) { menuSel = 1; } rideOnly = menuSel === 3; testStage = menuSel === 4; mode = rideOnly || testStage ? (testStage ? 0 : 1) : menuSel; sel = { p1dev: touch.active ? 'touch' : 'kbA', p1: 0, p2dev: '', p2: 1, p1ok: false, p2ok: false, o1: 0, o2: 0 }; scene = 'select'; sfx.play('menuOk'); return; } }
  for (const d of devs) {
    if (d.pad.upP) { menuSel = (menuSel + MENU.length - 1) % MENU.length; sfx.play('menuMove'); }
    if (d.pad.downP) { menuSel = (menuSel + 1) % MENU.length; sfx.play('menuMove'); }
    if (d.pad.attackP || d.pad.startP || d.pad.jumpP) {
      sfx.play('menuOk');
      if (menuSel >= 5) { openMenu(menuSel); return; }
      if (menuSel === 4) { setDev = d.id; setSel = SETUP_ROWS.length - 2; scene = 'godsetup'; return; }
      devRun = null;
      rideOnly = menuSel === 3; testStage = menuSel === 4; mode = testStage ? 0 : rideOnly ? 1 : menuSel; sel = { p1dev: d.id, p1: 0, p2dev: '', p2: 1, p1ok: false, p2ok: false, o1: 0, o2: 0 }; scene = 'select'; return;
    }
  }
}
function drawTitle() {
  (window as any).FSB?.menu(); // full screen button, top right, while the title menu shows
  g.drawImage(ART.keyart, 0, 0, VW, VH);
  g.fillStyle = 'rgba(10,4,25,0.55)'; g.fillRect(0, VH - 238, VW, 238);
  MENU.forEach((m, i) => {
    const y = MY0 + i * MDY; const on = i === menuSel;
    text((on ? '> ' : '  ') + m + (on ? ' <' : '  '), VW / 2, y, on ? 17 : 14, on ? '#ffe14a' : '#e8e0ff');
  });
  text('LEVEL 1  ·  ' + DIFFS[S.diff] + '  ·  2026', VW / 2, VH - 10, 8, '#a89cc8');
}
function updateHelp(devs: Device[]) { if (tap) { tap = null; scene = 'title'; return; } if (devs.some((d) => d.pad.attackP || d.pad.startP || d.pad.jumpP || d.pad.specialP)) { scene = 'title'; sfx.play('menuMove'); } }
function drawHelp() {
  g.fillStyle = '#140a24'; g.fillRect(0, 0, VW, VH);
  text('CONTROLS', VW / 2, 60, 24, '#ffe14a');
  const rows: [string, string, string, string][] = [
    ['', 'KEYBOARD 1', 'KEYBOARD 2', 'CONTROLLER'],
    ['MOVE', 'W A S D', 'ARROWS', 'STICK / D-PAD'],
    ...(['attack', 'jump', 'special', 'dash', 'taunt', 'start'] as Action[]).map((a): [string, string, string, string] => [a === 'start' ? 'PAUSE' : a.toUpperCase(), keyName(S.kb.kbA[a]), keyName(S.kb.kbB[a]), padName(S.pad[a])]),
  ];
  rows.forEach((r, i) => r.forEach((c, j) => text(c, 150 + j * 220, 104 + i * 28, i === 0 ? 11 : 12, i === 0 ? '#ff7a8a' : j === 0 ? '#ffe14a' : '#fff')));
  const tips = ['Hit ATTACK repeatedly for a combo. DASH to zip in; ATTACK while dashing. DASH twice = slide kick (Kat) / shoulder barge (Brick).', 'UP + ATTACK = launcher, then hit them in the air. DOWN + ATTACK = sweep, or stomp a thug on the floor.', 'HOLD ATTACK till you glow = POWER PUNCH. ATTACK + SPECIAL (pad RB) = GUARD BREAK.', 'GRAB: walk into a thug. ATTACK x3 = 2 jabs + suplex (Brick) / 2 knees + spin kick (Kat), direction + ATTACK = throw, JUMP = suplex / scissors, Brick SPECIAL = giant swing.', 'JUMP + ATTACK = back attack. HEAT: SPECIAL at half = team-up, full = SUPER. TAUNT fills it but riles them up.', 'Look for doors, stairs and ladders: press UP at an arrow to go through. Smash crates for food.'];
  tips.forEach((s, i) => text(s, VW / 2, 352 + i * 25, 9, '#d8d0f0'));
  text('PRESS ANY BUTTON', VW / 2, VH - 16, 11, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
}
function updateSelect(devs: Device[]) {
  sfx.music('title');
  const two = mode === 2;
  if (tap) { const i = tap.x < VW / 2 ? 0 : 1; tap = null; if (!sel.p1ok) { if (sel.p1 === i) { sel.p1ok = true; sfx.play('menuOk'); } else { sel.p1 = i; sfx.play('menuMove'); } } }
  for (const d of devs) {
    const isP1 = d.id === sel.p1dev, isP2 = d.id === sel.p2dev;
    if (!isP1 && !isP2 && two && !sel.p2dev && d.pad.attackP) { sel.p2dev = d.id; sel.p2 = 1 - sel.p1; sfx.play('menuOk'); continue; }
    if (isP1 && !sel.p1ok) {
      if (d.pad.leftP || d.pad.rightP) { sel.p1 = 1 - sel.p1; sfx.play('menuMove'); }
      if (d.pad.upP || d.pad.downP) { sel.o1 = (sel.o1 + (d.pad.downP ? 1 : OUTFITS.length - 1)) % OUTFITS.length; sfx.play('menuMove'); }
      if (d.pad.attackP || d.pad.startP) { sel.p1ok = true; sfx.play('menuOk'); if (sel.p2dev && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1; }
      if (d.pad.jumpP) { scene = 'title'; return; }
    } else if (isP2 && !sel.p2ok) {
      if (d.pad.leftP || d.pad.rightP) { if (!sel.p1ok) sel.p2 = 1 - sel.p2; sfx.play('menuMove'); }
      if (d.pad.upP || d.pad.downP) { sel.o2 = (sel.o2 + (d.pad.downP ? 1 : OUTFITS.length - 1)) % OUTFITS.length; sfx.play('menuMove'); }
      if (d.pad.attackP || d.pad.startP) { if (sel.p1ok && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1; sel.p2ok = true; sfx.play('menuOk'); }
    }
  }
  if (sel.p1ok && sel.p2ok && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1;
  const ready = sel.p1ok && (!two || sel.p2ok);
  // hold on the picked fighters' fist-up pose for a moment before the game starts
  if (ready && readyAt < 0) readyAt = t; else if (!ready) readyAt = -1;
  if (ready && t - readyAt > 0.9) { readyAt = -1; if (testStage) { run = newRun(); startGame(); startTest(); return; } if (ART.comic && !rideOnly) { playComic(ART.comic, PANELS, () => startGame()); sfx.music('title'); } else { run = newRun(); startGame(); } }
}
const IDS: ('brick' | 'kat')[] = ['brick', 'kat'];
const selAt = [-1, -1]; let readyAt = -1;
function drawSelect() {
  g.fillStyle = '#120820'; g.fillRect(0, 0, VW, VH);
  const grd = g.createLinearGradient(0, 0, 0, VH); grd.addColorStop(0, '#3a1250'); grd.addColorStop(1, '#0c0618'); g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
  text('SELECT YOUR FIGHTER', VW / 2, 56, 22, '#ffe14a');
  IDS.forEach((id, i) => {
    const d = HEROES[id]; const cx = VW / 2 + (i === 0 ? -220 : 220);
    const p1 = sel.p1 === i, p2 = mode === 2 && sel.p2dev && sel.p2 === i;
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(cx - 170, 90, 340, 380);
    if (p1 || p2) { g.strokeStyle = p1 ? '#3aa0ff' : '#ff4a5a'; g.lineWidth = 4; g.strokeRect(cx - 170, 90, 340, 380); }
    const o = p1 ? sel.o1 : p2 ? sel.o2 : 0;
    const a = ART.heroAtlas(id, o), picked = !!((p1 && sel.p1ok) || (p2 && sel.p2ok));
    // fighting stance, bouncing on the spot; once picked: a quick turn to face the camera and the fist goes up
    if (picked && selAt[i] < 0) selAt[i] = t; else if (!picked) selAt[i] = -1;
    const u = picked ? t - selAt[i] : 0, bounce = Math.abs(Math.sin(t * 4.2 + i * 1.3));
    let fr = d.fr.idle, sx = 1.25, sy = 1.25 * (1 - 0.018 * bounce), y = 380 - bounce * 6;
    if (picked) {
      if (u < 0.1) sx = 1.25 * (1 - u / 0.1);
      else { const sb = ART.at[id]?.[id + '_sx']; fr = sb !== undefined && a.frames.length > sb + 3 ? sb + (u < 0.24 ? 0 : u < 0.36 ? 1 : u < 0.9 ? 2 : 3) : HX2.victory; const k = Math.min(1, (u - 0.1) / 0.12); sx = 1.25 * k * (1 + 0.1 * Math.sin(k * Math.PI)); const hop = u < 0.45 ? Math.sin(Math.min(1, (u - 0.1) / 0.35) * Math.PI) * 18 : 0; y = 380 - hop - (u > 0.45 ? Math.abs(Math.sin(t * 3)) * 3 : 0); sy = 1.25; }
    }
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(cx, 382, 62 - (380 - y) * 0.6, 10, 0, 0, Math.PI * 2); g.fill();
    drawFrameX(g, a, fr, cx, y, false, Math.max(0.01, sx), sy, 0);
    if (p1 || p2) text('▲ OUTFIT: ' + OUTFITS[o].name + ' ▼', cx, 486, 10, '#ffe14a');
    text(d.name, cx, 420, 22, d.colour);
    text(d.full, cx, 446, 10, '#e8e0ff');
    text(id === 'brick' ? 'POWER ★★★  SPEED ★' : 'POWER ★★  SPEED ★★★', cx, 462, 9, '#c9bde8', 'center', '');
    if (p1) text(sel.p1ok ? 'P1 READY' : 'P1', cx - 120, 120, 14, '#3aa0ff');
    if (p2) text(sel.p2ok ? 'P2 READY' : 'P2', cx + 110, 120, 14, '#ff4a5a');
  });
  const two = mode === 2;
  if (two && !sel.p2dev) text('PLAYER 2: PRESS ATTACK ON ANOTHER CONTROLLER OR KEYBOARD', VW / 2, VH - 34, 10, Math.floor(t * 3) % 2 ? '#ff4a5a' : '#ffb0b8');
  text('LEFT / RIGHT: FIGHTER  ·  UP / DOWN: OUTFIT  ·  ATTACK: CONFIRM  ·  JUMP: BACK', VW / 2, VH - 16, 9, '#a89cc8');
}
// Stage 2 follows the ride: the same fighters, keeping their score and lives
let stagePlayers: { hero: 'brick' | 'kat'; device: string; outfit?: number; score?: number; lives?: number }[] = []; let carried = 0;
export const STAGE_NAMES: Record<number, string> = { 1: 'KESSLER AVENUE', 2: 'RIVERTOWN DOCKS', 3: 'THE ROLLER PALACE', 4: 'ROUTE 9 OVERPASS', 5: 'GREY LINE SUBWAY', 6: 'CRANE TOWER', 7: 'THE PENTHOUSE' };
function startStage2() { startStage(2); }
function startStage(n: number) {
  const ps = stagePlayers.length ? stagePlayers : [{ hero: 'kat' as const, device: 'kbA' }];
  whenStage(n, () => {
    carried = ps.reduce((a, p) => a + (p.device === 'cpu' ? 0 : p.score || 0), 0);
    startGame(ps, n); run.heroes = ps.filter((p) => p.device !== 'cpu').map((p) => p.hero);
    if (game) { game.banner = 'STAGE ' + n + ': ' + STAGE_NAMES[n]; game.bannerT = 3.2; }
  });
}
// a stage's big art lives next to the page and is fetched on first use: show the loading bar until it is in
let loadMsg = '';
function whenStage(n: number, go: () => void) {
  if (stageLoaded(n)) { go(); return; }
  scene = 'loading'; loadF = 0; loadMsg = 'LOADING STAGE ' + n + '...';
  needStage(n, (f) => (loadF = f)).then(() => { loadMsg = ''; go(); }, () => { loadMsg = 'COULD NOT LOAD STAGE ' + n + '. CHECK YOUR CONNECTION.'; setTimeout(() => { loadMsg = ''; scene = 'title'; }, 3500); });
}
function startGame(given?: { hero: 'brick' | 'kat'; device: string; outfit?: number; score?: number; lives?: number }[], stage = 1) {
  const players: { hero: 'brick' | 'kat'; device: string; outfit?: number }[] = given || [{ hero: IDS[sel.p1], device: sel.p1dev, outfit: sel.o1 }];
  if (!given && mode === 1) players.push({ hero: IDS[1 - sel.p1], device: 'cpu' });
  if (!given && mode === 2 && sel.p2dev) players.push({ hero: IDS[sel.p2], device: sel.p2dev, outfit: sel.o2 });
  stagePlayers = players.map((p) => ({ ...p }));
  if (rideOnly && !given) { run = newRun(); startRide(players.map((p) => ({ ...p, score: 0 })), null); return; }
  game = new Game(players, stage); paused = false; scene = 'game'; run = newRun(); hintQ = []; hint = null;
  const ROOM_MUSIC: Record<string, string> = { street: 'street', diner: 'diner', basement: 'inside', alley: 'night', roof: 'roof', cinema: 'roxy', quay: 'night', warehouse: 'inside', coldstore: 'inside', stacks: 'street', crane: 'roof', ship: 'roxy', palace: 'night', lobby: 'roxy', rink: 'roxy', overpass: 'street', clubhouse: 'diner', workshop: 'inside', ticket: 'night', platform: 'street', depot: 'inside', plaza: 'night', atrium: 'roxy', site: 'roof', penthouse: 'roxy', helipad: 'roof' };
  game.onEvent = (e, data) => {
    if (e === 'boss') sfx.music('boss');
    if (e === 'bossdown' && !game!.result) sfx.music(ROOM_MUSIC[game!.room.id] || 'street');
    if (e === 'room' && !game!.result && !game!.enemies.some((x) => x.def.boss)) sfx.music(ROOM_MUSIC[data] || 'street');
    if (e === 'clear') { sfx.music('clear'); sfx.say('a_clear', 3); const h = game!.heroes.find((x) => !x.out) || game!.heroes[0]; setTimeout(() => sfx.say(game ? game.vo(h, 'win') : '', 2), 2200); }
    if (e === 'over') { sfx.music('over'); sfx.say('a_over', 3); }
  };
  sfx.music(STAGE_MUSIC[stage] || 'street'); setTimeout(() => { if (game) sfx.say(game.vo(game.heroes[0], 'start'), 2); }, 1200);
  if (devRun) applyDev(devRun);
  (window as any).__hh.game = game;
}

// the test stage: God mode on, a training dummy waiting
function startTest() {
  const gm = game!; gm.god = true; gm.enterRoom('test', null); gm.banner = 'TEST STAGE'; gm.bannerT = 2; gm.godSpawn('dummy');
  sfx.music('inside');
}
// ---- God mode: a full set-up screen from the title, and a smaller panel from the pause menu
const GOD_ROOMS: [string, string][] = [['street', 'KESSLER AVENUE'], ['diner', "DOT'S DINER"], ['basement', 'PAWN SHOP BASEMENT'], ['alley', 'BACK ALLEY'], ['roof', 'ROOFTOPS'], ['cinema', 'THE ROXY'], ['test', 'TEST STAGE'], ['ride', 'THE RIDE'], ['quay', '2: THE QUAY'], ['warehouse', '2: WAREHOUSE 9'], ['coldstore', '2: COLD STORE'], ['stacks', '2: CONTAINER STACKS'], ['crane', '2: THE CRANE'], ['ship', '2: THE RUSTY MARY'], ['palace', '3: ROLLER PALACE'], ['lobby', '3: THE LOBBY'], ['rink', '3: THE RINK'], ['overpass', '4: ROUTE 9 OVERPASS'], ['clubhouse', '4: JACKALS CLUBHOUSE'], ['workshop', '4: THE WORKSHOP'], ['ticket', '5: TICKET HALL'], ['platform', '5: THE PLATFORM'], ['depot', '5: TRAIN DEPOT'], ['plaza', '6: CRANE PLAZA'], ['atrium', '6: TOWER LOBBY'], ['site', '6: FLOOR 40'], ['penthouse', '7: THE PENTHOUSE'], ['helipad', '7: THE HELIPAD']].filter(([id]) => id === 'test' || id === 'ride' || !!STAGE.rooms[id]) as [string, string][];
const STAGE_MUSIC: Record<number, string> = { 1: 'street', 2: 'night', 3: 'roxy', 4: 'street', 5: 'night', 6: 'roof', 7: 'roxy' };
const GOD_FOES = ['dummy', 'rivet', 'strobe', 'spoke', 'vixie', 'static', 'grease', 'mama', 'bulkhead', 'hook', 'kane', 'halo', 'torque', 'switch', 'ironside', 'victor'];
const WAVE_FOES = GOD_FOES.filter((k) => k !== 'dummy' && !ENEMIES[k].boss);
const SPEEDS = [1, 0.5, 0.25, 2];
type Dev = { room: number; hero: number; cpu: boolean; waves: number; spawn: number; count: number; inv: boolean; oneHit: boolean; heat: boolean; freeze: boolean; speed: number; boxes: boolean; info: boolean };
const DEV_OFF: Dev = { room: 0, hero: 1, cpu: false, waves: 0, spawn: 0, count: 1, inv: false, oneHit: false, heat: false, freeze: false, speed: 0, boxes: false, info: false };
// the set-up screen remembers what you picked last time (this browser only)
let DEV: Dev = { ...DEV_OFF, inv: true };
try { const j = localStorage.getItem('hh_god'); if (j) DEV = { ...DEV, ...JSON.parse(j) }; } catch { /* storage blocked */ }
const saveDev = () => { try { localStorage.setItem('hh_god', JSON.stringify(DEV)); } catch { /* storage blocked */ } };
// the God mode settings for the run in progress; null = a normal game
let devRun: Dev | null = null;
// bosses from later stages live in that stage's pack
const FOE_PACK: Record<string, number> = { halo: 3, torque: 4, switch: 5, ironside: 6, victor: 7 };
const foeReady = (k: string) => !FOE_PACK[k] || stageLoaded(FOE_PACK[k]);
const foeName = (k: string) => (k === 'dummy' ? 'TRAINING DUMMY' : ENEMIES[k].name);
const wavesName = (i: number) => (i === 0 ? 'NORMAL' : i === 1 ? 'OFF' : 'ONLY ' + foeName(WAVE_FOES[i - 2]));
const onOff = (b: boolean) => (b ? 'ON' : 'OFF');
const cyc = (v: number, d: number, n: number) => (v + d + n) % n;
function applyDev(D: Dev) {
  if (game) { game.god = D.inv; game.godFreeze = D.freeze; game.godHeat = D.heat; game.godOneHit = D.oneHit; game.godWaves = D.waves === 0 ? 'normal' : D.waves === 1 ? 'off' : WAVE_FOES[D.waves - 2]; game.godSpeed = SPEEDS[D.speed]; game.godBoxes = D.boxes; game.godInfo = D.info; }
  if (ride) ride.god = D.inv;
}
const runSpeed = () => (devRun ? SPEEDS[devRun.speed] : 1);
type Row = { label: () => string; change?: (d: number) => void; act?: () => void; tog?: boolean };
const tg = (name: string, k: 'inv' | 'oneHit' | 'heat' | 'freeze' | 'boxes' | 'info' | 'cpu', D: () => Dev, after?: () => void): Row => ({ label: () => name + ': ' + onOff(D()[k]), tog: true, change: () => { D()[k] = !D()[k]; after?.(); } });
// rows shared by both screens
function devRows(D: () => Dev, after: () => void): Row[] {
  return [
    tg('INVINCIBLE', 'inv', D, after), tg('ONE-HIT KOS', 'oneHit', D, after), tg('FULL HEAT METER', 'heat', D, after), tg('FREEZE ENEMIES', 'freeze', D, after),
    { label: () => 'ENEMY WAVES: < ' + wavesName(D().waves) + ' >', change: (d) => { D().waves = cyc(D().waves, d, WAVE_FOES.length + 2); after(); } },
    { label: () => 'GAME SPEED: < ' + SPEEDS[D().speed] + 'x >', change: (d) => { D().speed = cyc(D().speed, d, SPEEDS.length); after(); } },
    tg('SHOW HITBOXES', 'boxes', D, after), tg('SHOW INFO', 'info', D, after),
  ];
}
// the set-up screen (title > GOD MODE)
let setSel = 0, setDev = 'kbA';
const SETUP_ROWS: Row[] = [
  { label: () => 'START IN: < ' + GOD_ROOMS[DEV.room][1] + ' >', change: (d) => { DEV.room = cyc(DEV.room, d, GOD_ROOMS.length); } },
  { label: () => 'FIGHTER: < ' + HEROES[IDS[DEV.hero]].name + ' >', change: (d) => { DEV.hero = cyc(DEV.hero, d, 2); } },
  tg('CPU PARTNER', 'cpu', () => DEV),
  { label: () => 'SPAWN AT START: < ' + (DEV.spawn ? foeName(GOD_FOES[DEV.spawn - 1]) : 'NOTHING') + ' >', change: (d) => { DEV.spawn = cyc(DEV.spawn, d, GOD_FOES.length + 1); } },
  { label: () => 'HOW MANY: < ' + DEV.count + ' >', change: (d) => { DEV.count = cyc(DEV.count - 1, d, 6) + 1; } },
  ...devRows(() => DEV, () => {}),
  { label: () => 'START', act: () => startGod() },
  { label: () => 'BACK TO THE TITLE', act: () => { scene = 'title'; saveDev(); } },
];
function startGod() {
  saveDev(); devRun = { ...DEV }; const D = devRun;
  const hero = IDS[D.hero], players: { hero: 'brick' | 'kat'; device: string }[] = [{ hero, device: setDev }];
  if (D.cpu) players.push({ hero: hero === 'kat' ? 'brick' : 'kat', device: 'cpu' });
  const id = GOD_ROOMS[D.room][0]; run = newRun();
  if (id === 'ride') { stagePlayers = players.map((p) => ({ ...p })); startRide(players.map((p) => ({ ...p, score: 0 })), null); applyDev(D); return; }
  const sN = id === 'test' ? 1 : stageOf(id);
  if (!stageLoaded(sN)) { whenStage(sN, startGod); return; }
  if (D.spawn && !foeReady(GOD_FOES[D.spawn - 1])) { whenStage(FOE_PACK[GOD_FOES[D.spawn - 1]], startGod); return; }
  startGame(players, sN);
  const gm = game!; if (gm.room.id !== id) { gm.result = ''; gm.vs = null; gm.nextRoom = null; gm.enterRoom(id, null); }
  if (id === 'test') gm.godSpawn('dummy');
  gm.banner = 'GOD MODE'; gm.bannerT = 2;
  if (D.spawn) {
    const k = GOD_FOES[D.spawn - 1], n = ENEMIES[k]?.boss ? 1 : D.count;
    for (let i = 0; i < n; i++) { const e = gm.godSpawn(k); const nx = e.x + (i % 3) * 70 * Math.sign(e.x - gm.heroes[0].x || 1), ny = e.y + (i % 2 ? 30 : -30) * Math.min(1, i); if (gm.walkable(nx, ny)) { e.x = nx; e.y = ny; } }
  }
}
// the in-game panel (pause > GOD MODE): the same switches plus GO TO / SPAWN / CLEAR
let godOpen = false, godSel = 0, godRoom = 0, godFoe = 0;
const curDev = () => devRun!;
const GAME_ROWS: Row[] = [
  ...devRows(curDev, () => applyDev(curDev())),
  { label: () => 'GO TO: < ' + GOD_ROOMS[godRoom][1] + ' >', change: (d) => { godRoom = cyc(godRoom, d, GOD_ROOMS.length); }, act: () => godGo() },
  { label: () => 'SPAWN: < ' + foeName(GOD_FOES[godFoe]) + ' >', change: (d) => { godFoe = cyc(godFoe, d, GOD_FOES.length); }, act: () => { const k = GOD_FOES[godFoe]; godOpen = false; paused = false; if (!game) return; if (foeReady(k)) game.godSpawn(k); else needStage(FOE_PACK[k]).then(() => game?.godSpawn(k)); } },
  { label: () => 'CLEAR ALL ENEMIES', act: () => { const gm = game; if (gm) { gm.enemies = []; gm.pending = []; gm.vs = null; gm.hazards = []; } } },
  { label: () => 'BACK TO THE GAME', act: () => { godOpen = false; paused = false; } },
];
const RIDE_ROWS: Row[] = [
  tg('INVINCIBLE', 'inv', curDev, () => applyDev(curDev())),
  { label: () => 'GAME SPEED: < ' + SPEEDS[curDev().speed] + 'x >', change: (d) => { curDev().speed = cyc(curDev().speed, d, SPEEDS.length); } },
  tg('SHOW INFO', 'info', curDev),
  { label: () => 'GO TO: < ' + GOD_ROOMS[godRoom][1] + ' >', change: (d) => { godRoom = cyc(godRoom, d, GOD_ROOMS.length); }, act: () => godGo() },
  { label: () => 'BACK TO THE RIDE', act: () => { godOpen = false; paused = false; } },
];
function openGodPanel() {
  if (!devRun) devRun = { ...DEV_OFF, hero: DEV.hero };
  godOpen = true; godSel = 0; sfx.play('menuOk');
}
function godGo() {
  const id = GOD_ROOMS[godRoom][0]; godOpen = false; paused = false; const D = devRun!;
  const heroes = game ? game.heroes.map((h) => ({ hero: h.def.id as 'brick' | 'kat', device: h.cpu ? 'cpu' : h.device, score: h.score }))
    : ride!.heroes.map((h) => ({ hero: (h.atlas === 'bike_kat' ? 'kat' : 'brick') as 'brick' | 'kat', device: h.cpu ? 'cpu' : h.device, score: h.cash }));
  if (id === 'ride') { if (scene === 'ride') return; startRide(heroes, null); applyDev(D); return; }
  const stage = id === 'test' ? 1 : stageOf(id);
  if (!stageLoaded(stage)) { const sc = scene; whenStage(stage, () => { scene = sc; godGo(); }); return; }
  if (!game) { sfx.engine(0); startGame(heroes, stage); }
  const gm = game!; gm.result = ''; gm.vs = null; gm.nextRoom = null; gm.stage = stage; gm.enterRoom(id, null); if (id === 'test') gm.godSpawn('dummy');
}
// rows: up/down pick, left/right change, attack does it (or flips a switch), jump goes back; tap a row, tap its ends to change
function rowsGeom(n: number) { const dy = Math.min(50, Math.floor(400 / n)); return { y0: 86 + Math.max(0, (400 - dy * n) / 2), dy, bh: Math.min(44, dy - 4) }; }
function rowsInput(rows: Row[], sel: number, devs: Device[], back: () => void): number {
  const G = rowsGeom(rows.length);
  const fire = (r: Row, d: number) => { if (r.change && (d !== 0 || !r.act)) { r.change(d || 1); sfx.play(r.tog ? 'menuOk' : 'menuMove'); } else if (r.act) { sfx.play('menuOk'); r.act(); } };
  if (tap) {
    const p = tap; tap = null;
    for (let i = 0; i < rows.length; i++) { const y = G.y0 + i * G.dy; if (Math.abs(p.x - VW / 2) < 300 && p.y > y - G.bh + 10 && p.y < y + 14) { const ends = !rows[i].tog && rows[i].change && Math.abs(p.x - VW / 2) > 170; fire(rows[i], ends ? (p.x < VW / 2 ? -1 : 1) : 0); return i; } }
    return sel;
  }
  for (const d of devs) {
    if (d.pad.upP) { sel = (sel + rows.length - 1) % rows.length; sfx.play('menuMove'); }
    if (d.pad.downP) { sel = (sel + 1) % rows.length; sfx.play('menuMove'); }
    if ((d.pad.leftP || d.pad.rightP) && rows[sel].change) fire(rows[sel], d.pad.leftP ? -1 : 1);
    if (d.pad.attackP) { fire(rows[sel], 0); return sel; }
    if (d.pad.jumpP || d.pad.startP) { sfx.play('menuMove'); back(); return sel; }
  }
  return sel;
}
function drawRows(title: string, sub: string, rows: Row[], sel: number) {
  const G = rowsGeom(rows.length), fs = G.dy >= 40 ? 13 : 11;
  text(title, VW / 2, 52, 24, '#ffe14a'); if (sub) text(sub, VW / 2, 74, 9, '#ff7a8a');
  rows.forEach((r, i) => {
    const y = G.y0 + i * G.dy, on = sel === i;
    g.fillStyle = on ? 'rgba(255,225,74,0.2)' : 'rgba(255,255,255,0.07)'; g.fillRect(VW / 2 - 300, y - G.bh + 10, 600, G.bh);
    g.strokeStyle = on ? '#ffe14a' : 'rgba(255,255,255,0.3)'; g.lineWidth = 2; g.strokeRect(VW / 2 - 300, y - G.bh + 10, 600, G.bh);
    const s = r.label(), col = on ? '#ffe14a' : s.endsWith(': ON') ? '#7cff8a' : '#e8e0ff';
    text(s, VW / 2, y + 10 - G.bh / 2 + fs / 2, fs, col);
  });
  text(touch.active ? 'TAP A ROW · TAP THE ENDS OF A < > ROW TO CHANGE IT' : 'UP/DOWN PICK · LEFT/RIGHT CHANGE · ATTACK DO IT · JUMP BACK', VW / 2, VH - 16, 9, '#a89cc8');
}
function updateGodSetup(devs: Device[]) { sfx.music('title'); setSel = rowsInput(SETUP_ROWS, setSel, devs, () => { scene = 'title'; saveDev(); }); }
function drawGodSetup() {
  g.drawImage(ART.keyart, 0, 0, VW, VH); g.fillStyle = 'rgba(10,4,25,0.88)'; g.fillRect(0, 0, VW, VH);
  drawRows('GOD MODE', 'DEVELOPER OPTIONS · ALSO IN THE PAUSE MENU DURING PLAY', SETUP_ROWS, setSel);
}
function updateGod(devs: Device[]) { const rows = scene === 'ride' ? RIDE_ROWS : GAME_ROWS; godSel = Math.min(godSel, rows.length - 1); godSel = rowsInput(rows, godSel, devs, () => { godOpen = false; }); }
function drawGod() {
  g.fillStyle = 'rgba(10,4,25,0.93)'; g.fillRect(0, 0, VW, VH);
  drawRows('GOD MODE', '', scene === 'ride' ? RIDE_ROWS : GAME_ROWS, godSel);
}
// SHOW INFO: frame rate, where you are, how the waves stand
let fpsS = 60;
function drawInfo() {
  fpsS += (1 / Math.max(1e-3, lastDt) - fpsS) * 0.05;
  const L: string[] = ['FPS ' + Math.round(fpsS) + '  SPEED ' + runSpeed() + 'x'];
  if (scene === 'game' && game) {
    const gm = game, h = gm.heroes[0];
    L.push('ROOM ' + gm.room.id + '  STAGE ' + gm.stage, 'WAVE ' + Math.min(gm.waveI + 1, gm.room.waves.length) + '/' + gm.room.waves.length + (gm.waveLive ? ' LIVE' : '') + '  WAVES ' + gm.godWaves.toUpperCase(),
      'ENEMIES ' + gm.enemies.filter((e) => e.hp > 0 && !e.gone).length + '  COMING ' + gm.pending.length, 'P1 X ' + Math.round(h.x) + ' Y ' + Math.round(h.y) + '  ' + h.state.toUpperCase(), 'CAM ' + Math.round(gm.cam.x) + ',' + Math.round(gm.cam.y));
  } else if (scene === 'ride' && ride) { const h = ride.heroes[0]; L.push('RIDE  Z ' + Math.round(h.z) + '  V ' + Math.round(h.speed)); }
  g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(8, 130, 300, 10 + L.length * 15);
  L.forEach((s, i) => text(s, 16, 146 + i * 15, 8, '#7cff8a', 'left'));
}
// pause menu: big tappable boxes (RESUME / GOD MODE / QUIT TO TITLE) for touch screens
const PAUSE_ITEMS = ['RESUME', 'GOD MODE', 'TOUCH', 'QUIT TO TITLE', ...(ARCADE ? ['BACK TO ARCADE'] : [])];
const PY0 = ARCADE ? 214 : 230, PDY = ARCADE ? 54 : 60;
function toggleDpad() { S.dpad = !S.dpad; saveSettings(); applyDpad(); sfx.play('menuMove'); }
function pauseTap() {
  if (!tap) return -1; const p = tap; tap = null;
  for (let i = 0; i < PAUSE_ITEMS.length; i++) { const y = PY0 + i * PDY; if (Math.abs(p.x - VW / 2) < 190 && p.y > y - 30 && p.y < y + 26) return i; }
  return -1;
}
function drawPause() {
  g.fillStyle = 'rgba(10,4,25,0.75)'; g.fillRect(0, 0, VW, VH);
  text('PAUSED', VW / 2, 170, 30, '#ffe14a');
  PAUSE_ITEMS.forEach((s0, i) => {
    const s = s0 === 'TOUCH' ? 'TOUCH: ' + (S.dpad ? 'D-PAD' : 'JOYSTICK') : s0;
    const y = PY0 + i * PDY, on = pauseSel === i;
    g.fillStyle = on ? 'rgba(255,225,74,0.22)' : 'rgba(255,255,255,0.08)'; g.fillRect(VW / 2 - 190, y - 30, 380, 52);
    g.strokeStyle = on ? '#ffe14a' : 'rgba(255,255,255,0.35)'; g.lineWidth = 3; g.strokeRect(VW / 2 - 190, y - 30, 380, 52);
    text(s, VW / 2, y + 8, 16, on ? '#ffe14a' : '#e8e0ff');
  });
  if (touch.active) text('TAP AN OPTION', VW / 2, 488, 10, '#a89cc8');
}
function updateGame(devs: Device[], dt: number) {
  const gm = game!;
  // bind pads
  for (const h of gm.heroes) { if (!h.cpu) { const d = devs.find((x) => x.id === h.device); h.pad = d ? d.pad : blankPad(); } }
  // pause
  const owner = devs.find((d) => d.pad.startP && gm.heroes.some((h) => h.device === d.id));
  if (godOpen && paused) { updateGod(devs); return; }
  if (owner && !gm.result) { paused = !paused; pauseSel = 0; sfx.play('menuMove'); }
  if (paused) {
    const ti = pauseTap(); if (ti === 0) { paused = false; sfx.play('menuOk'); return; } if (ti === 1) { openGodPanel(); return; } if (ti === 2) { toggleDpad(); return; } if (ti === 3) { scene = 'title'; game = null; sfx.play('menuOk'); return; } if (ti === 4) { sfx.play('menuOk'); goToArcade(); return; }
    for (const d of devs) {
      if (d.pad.upP || d.pad.downP) { pauseSel = (pauseSel + (d.pad.downP ? 1 : PAUSE_ITEMS.length - 1)) % PAUSE_ITEMS.length; sfx.play('menuMove'); }
      if ((d.pad.leftP || d.pad.rightP) && pauseSel === 2) toggleDpad();
      if (d.pad.attackP || d.pad.jumpP) { if (pauseSel === 2 && !d.pad.jumpP) { toggleDpad(); return; } if (pauseSel === 0 || d.pad.jumpP) paused = false; else if (pauseSel === 1) { openGodPanel(); return; } else if (pauseSel === 4) goToArcade(); else { scene = 'title'; game = null; } sfx.play('menuOk'); return; }
    }
    return;
  }
  // continue
  for (const h of gm.heroes) if (h.out && !h.cpu && h.continueT > 0 && (h.pad.startP || h.pad.attackP || tap)) { gm.continueHero(h); sfx.play('menuOk'); tap = null; }
  for (const h of gm.heroes) if (h.out && !h.cpu && h.continueT > 0 && Math.floor(h.continueT) !== Math.floor(h.continueT + dt)) sfx.play('beep');
  updateHints(gm, dt);
  // drop-in player 2
  if (gm.heroes.filter((h) => !h.cpu).length < 2 && !gm.result) {
    const d = devs.find((x) => x.pad.attackP && x.id !== 'touch' && !gm.heroes.some((h) => h.device === x.id));
    if (d) {
      const cpu = gm.heroes.find((h) => h.cpu);
      if (cpu) { cpu.cpu = false; cpu.device = d.id; }
      else {
        const other = gm.heroes[0].def.id === 'brick' ? 'kat' : 'brick';
        const h = new Hero(HEROES[other], 1, d.id); gm.heroes.push(h); gm.respawn(h); h.lives = 3;
      }
      sfx.play('menuOk');
    }
  }
  gm.update(dt * gm.godSpeed);
  if (gm.result === 'clear' && (gm.resultT > 8 || (gm.resultT > 3.5 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP))))) {
    // story page, then on to the ride
    const riders = gm.heroes.filter((h) => h.lives > 0 || !h.out || !h.cpu).map((h) => ({ hero: h.def.id as 'brick' | 'kat', device: h.cpu ? 'cpu' : h.device, score: h.score }));
    const hu = gm.heroes.filter((h) => !h.cpu);
    run = { ...run, stage: hu.reduce((a, h) => a + h.score, 0), kos: gm.stats.kos, items: gm.stats.items, secrets: gm.stats.secrets, combo: Math.max(0, ...gm.heroes.map((h) => h.comboBest)), cont: gm.continues, time: gm.playT, dmg: gm.dmgTaken, heroes: hu.map((h) => h.def.id) };
    S.hintsSeen = true; saveSettings();
    if (gm.stage > 1) {
      run.stage -= carried; stagePlayers = stagePlayers.map((p, i) => ({ ...p, score: gm.heroes[i] ? gm.heroes[i].score : p.score, lives: gm.heroes[i] ? gm.heroes[i].lives : 0 }));
      // the next stage's art starts coming in while the ride plays
      if (gm.stage < LAST_STAGE()) void needStage(gm.stage + 1).catch(() => {});
      if (RIDE_LEGS[gm.stage] && gm.stage < LAST_STAGE()) { const leg = gm.stage; game = null; run.ride = 0; startRide(riders, null, leg); return; }
      run.ride = 0; game = null; startLevelEnd(gm.stage); return;
    }
    stagePlayers = stagePlayers.map((p, i) => ({ ...p, lives: gm.heroes[i] ? gm.heroes[i].lives : 0 }));
    if (ART.pages.comic2) { game = null; playComic(ART.pages.comic2, PANELS2, () => startRide(riders, null)); sfx.music('title'); }
    else startRide(riders, null);
    return;
  }
  if (gm.result === 'over' && gm.resultT > 5) {
    if (tap || devs.some((d) => d.pad.attackP || d.pad.startP)) { scene = 'title'; game = null; }
  }
}
// rides between stages: 1 = Southside to Rivertown; the later legs reuse the same road with their own names
let rideLeg = 1;
function startRide(players: { hero: 'brick' | 'kat'; device: string; score?: number }[], snap: HTMLCanvasElement | null, leg = 1) {
  rideLeg = leg; Ride.leg = leg; ride = new Ride(players); game = null; paused = false; scene = 'ride';
  if (snap) { trans = { img: snap, t: 0 }; ride.fade = 0; } else trans = null;
  ride.onDone = () => { sfx.play('menuOk'); sfx.music('clear'); };
  sfx.play('rev'); sfx.music('ride'); setTimeout(() => sfx.say('a_ride', 2), 600);
  if (devRun) applyDev(devRun);
  (window as any).__hh.ride = ride;
}
function updateRide(devs: Device[], dt: number) {
  const r = ride!;
  const owner = devs.find((d) => d.pad.startP && r.heroes.some((h) => h.device === d.id));
  if (owner && r.state !== 'done') { paused = !paused; pauseSel = 0; sfx.play('menuMove'); }
  if (godOpen && paused) { sfx.engine(0); updateGod(devs); return; }
  if (paused) {
    sfx.engine(0);
    for (const d of devs) {
      if (d.pad.upP || d.pad.downP) { pauseSel = (pauseSel + (d.pad.downP ? 1 : PAUSE_ITEMS.length - 1)) % PAUSE_ITEMS.length; sfx.play('menuMove'); }
      if ((d.pad.leftP || d.pad.rightP) && pauseSel === 2) toggleDpad();
      if (d.pad.attackP || d.pad.jumpP) { if (pauseSel === 2 && !d.pad.jumpP) { toggleDpad(); return; } if (pauseSel === 0 || d.pad.jumpP) paused = false; else if (pauseSel === 1) { openGodPanel(); return; } else if (pauseSel === 4) goToArcade(); else { scene = 'title'; ride = null; sfx.stopMusic(); sfx.engine(0); } sfx.play('menuOk'); return; }
    }
    const ti = pauseTap(); if (ti === 0) { paused = false; sfx.play('menuOk'); } if (ti === 1) { openGodPanel(); return; } if (ti === 2) { toggleDpad(); return; } if (ti === 3) { scene = 'title'; ride = null; sfx.stopMusic(); sfx.engine(0); sfx.play('menuOk'); } if (ti === 4) { sfx.play('menuOk'); goToArcade(); return; }
    return;
  }
  const pads: Record<string, any> = {}; for (const d of devs) pads[d.id] = d.pad;
  r.update(dt * runSpeed(), pads); sfx.engine(r.engineLevel());
  if (trans) { trans.t += dt; if (trans.t > 1.4) trans = null; }
  if (r.state === 'done' && r.resultT > r.dimAt + 3.5 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP))) {
    const hu = r.heroes.filter((h) => !h.cpu); run.ride = hu.reduce((a, h) => a + h.cash, 0) - run.stage; run.place = Math.min(...hu.map((h) => h.place)); run.rideKos = hu.reduce((a, h) => a + h.kos, 0); run.secrets += r.secrets;
    if (!run.heroes.length) run.heroes = hu.map((h) => (h.atlas === 'bike_kat' ? 'kat' : 'brick'));
    for (const p of stagePlayers) { const h = r.heroes.find((x) => (x.atlas === 'bike_kat' ? 'kat' : 'brick') === p.hero); if (h) p.score = h.cash; }
    ride = null; sfx.engine(0); tap = null;
    if (rideLeg > 1) { const leg = rideLeg; run.ride -= carried; startLevelEnd(leg); return; }
    if (ART.pages.comic3) { playComic(ART.pages.comic3, PANELS3, startLevelEnd); sfx.music('night'); } else startLevelEnd();
  }
}
function drawRide() {
  const r = ride!; r.draw(g);
  if (trans) { g.globalAlpha = Math.max(0, 1 - trans.t / 1.2); g.drawImage(trans.img, 0, 0, VW, VH); g.globalAlpha = 1; }
  if (devRun?.info && !paused) drawInfo();
  if (paused) { if (godOpen) drawGod(); else drawPause(); }
}
// boss intro card: heroes on the left, the boss on the right, slammed in with a VS
function drawVS(gm: Game) {
  const v = gm.vs!, b = v.boss, k = Math.min(1, v.t / 0.35), out = Math.max(0, (v.t - 2.2) / 0.4);
  g.save(); g.globalAlpha = 1 - out;
  g.fillStyle = 'rgba(10,4,25,0.82)'; g.fillRect(0, 0, VW, VH);
  const band = (y: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, y + 30); g.lineTo(VW, y - 30); g.lineTo(VW, y + 150); g.lineTo(0, y + 210); g.fill(); };
  band(VH / 2 - 120, '#2a0e3a');
  const hs = gm.heroes.filter((h) => !h.out);
  hs.forEach((h, i) => face(h.def.id, -260 + 300 * k + 30 + i * 175, VH / 2 - 95, 160, false));
  face(b.def.id, VW + 260 - 300 * k - 230, VH / 2 - 110, 190, false);
  const s = 1 + Math.max(0, 0.6 - v.t) * 3; text('VS', VW / 2, VH / 2 + 24, Math.round(64 * s), Math.floor(v.t * 10) % 2 ? '#ffe14a' : '#ff6a3a');
  text(b.def.name, VW - 40, VH / 2 + 128, 26, '#ff8a3a', 'right'); text((b.def.title || b.def.gang), VW - 40, VH / 2 + 156, 11, '#e8e0ff', 'right');
  text(hs.map((h) => h.def.name).join(' & '), 40, VH / 2 + 128, 22, '#5ab4ff', 'left');
  if (v.t > 0.8) text('PRESS ATTACK', VW / 2, VH - 40, 10, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
  g.restore();
}
// lights down with a spotlight on the boss (entrance) or on the heroes (after the boss falls)
function drawDim(gm: Game) {
  const I = gm.intro, sp = gm.spot; if (!I && !sp) return;
  // each spotlit person: feet x, feet y, height, pool radius
  let k = 0; const pts: [number, number, number, number, number][] = [];
  if (I) {
    const L = I.landed ? I.t - I.landT : 0; k = Math.min(1, I.t / 0.5) * (I.landed && L > 3.1 ? Math.max(0, 1 - (L - 3.1) / 0.4) : 1);
    const b = I.boss; pts.push([b.x - gm.cam.x, b.y - gm.cam.y, b.height * 1.12, 175, b.z]);
  } else if (sp) {
    k = Math.min(1, sp.t / 0.3) * Math.max(0, Math.min(1, (2.8 - sp.t) / 0.5));
    for (const h of gm.heroes) if (!h.out) pts.push([h.x - gm.cam.x, h.y - gm.cam.y, h.height * 1.1, 140, h.z]);
  }
  if (k <= 0) return;
  // a cone of light from a lamp high above: narrow at the top, spreading to a pool on the floor round their feet
  const cone = (c: CanvasRenderingContext2D, x: number, fy: number, r: number) => { c.beginPath(); c.moveTo(x - 40, 0); c.lineTo(x + 40, 0); c.lineTo(x + r, fy); c.ellipse(x, fy, r, r * 0.3, 0, 0, Math.PI); c.lineTo(x - r, fy); c.closePath(); };
  // darkness everywhere except inside the cones (cut out with destination-out on an offscreen layer)
  const c = dimCv || (dimCv = document.createElement('canvas')); c.width = VW; c.height = VH; const d = c.getContext('2d')!;
  d.fillStyle = `rgba(6,2,16,${0.66 * k})`; d.fillRect(0, 0, VW, VH); d.globalCompositeOperation = 'destination-out';
  d.filter = 'blur(10px)';
  for (const [x, fy, hgt, r, z] of pts) {
    d.fillStyle = 'rgba(0,0,0,0.55)'; cone(d, x, fy, r); d.fill(); d.fillStyle = 'rgba(0,0,0,1)'; d.beginPath(); d.ellipse(x, fy, r, r * 0.3, 0, 0, Math.PI * 2); d.fill();
    // the whole body fully lit, head to toe, even while still coming down from above
    const bx = Math.max(r * 0.62, hgt * 0.4), top = fy - z - hgt - 12, bot = fy - z + 6; d.beginPath(); d.roundRect(x - bx, top, bx * 2, bot - top, bx * 0.8); d.fill();
  }
  d.filter = 'none';
  for (const [x, fy, hgt, r, z] of pts) { const gr = d.createRadialGradient(x, fy - z - hgt * 0.5, hgt * 0.3, x, fy - z - hgt * 0.5, hgt * 0.85); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gr; cone(d, x, fy, r); d.fill(); }
  g.drawImage(c, 0, 0);
  // the beam itself, faint at the lamp and brightest where it spreads over the floor, plus the pool of light
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const [x, fy, , r] of pts) {
    const gr = g.createLinearGradient(0, 0, 0, fy); gr.addColorStop(0, `rgba(255,246,208,${0.04 * k})`); gr.addColorStop(1, `rgba(255,240,200,${0.14 * k})`);
    g.fillStyle = gr; cone(g, x, fy, r); g.fill();
    const pg = g.createRadialGradient(x, fy, 4, x, fy, r); pg.addColorStop(0, `rgba(255,244,205,${0.22 * k})`); pg.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = pg; g.beginPath(); g.ellipse(x, fy, r, r * 0.3, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}
let dimCv: HTMLCanvasElement | null = null;
// the boss's name slammed on screen, then a comic panel of the hero squaring up
function drawIntroCards(gm: Game) {
  const I = gm.intro; if (!I) return;
  const b = I.boss;
  if (I.slamT) {
    const u = I.t - I.slamT, s = u < 0.14 ? 3 - 2 * (u / 0.14) : 1, out = Math.max(0, Math.min(1, (u - 2.6) / 0.3));
    if (out < 1) {
      g.save(); g.globalAlpha = 1 - out;
      // on the half of the screen away from the boss, so it never covers their face
      const left = b.x - gm.cam.x > VW / 2, x0 = left ? 0 : VW / 2 - 10, x1 = left ? VW / 2 + 10 : VW, cx = left ? VW / 4 + 10 : VW * 3 / 4 - 10;
      g.fillStyle = 'rgba(20,4,30,0.88)'; g.beginPath(); g.moveTo(x0, 112); g.lineTo(x1, 98); g.lineTo(x1 - (left ? 36 : 0), 176); g.lineTo(x0 + (left ? 0 : 36), 190); g.fill();
      g.fillStyle = '#ff2a3a'; g.fillRect(x0 + (left ? 0 : 36), 186, x1 - x0 - 36, 4);
      g.translate(cx, 142); g.scale(s, s); g.rotate(-0.03);
      text(b.def.name, 0, 8, b.def.name.length > 9 ? 30 : 36, '#ffe14a', 'center', '#7a0a1a');
      g.restore();
      if (u > 0.2) { g.save(); g.globalAlpha = (1 - out) * Math.min(1, (u - 0.2) * 5); text((b.def.title || b.def.gang || '').toUpperCase(), cx, 176, 10, '#e8e0ff'); g.restore(); }
    }
  }
  if (I.lineT) {
    const u = I.t - I.lineT, inK = Math.min(1, u / 0.2), x = -340 + 360 * (1 - (1 - inK) * (1 - inK)), y = VH - 190;
    g.save(); g.fillStyle = '#1a0d2a'; g.fillRect(x - 6, y - 6, 332, 132); g.fillStyle = '#fff6e0'; g.fillRect(x, y, 320, 120);
    g.fillStyle = I.hero.def.id === 'kat' ? '#c01a2a' : '#4a5a2a'; g.fillRect(x + 6, y + 6, 108, 108);
    face(I.hero.def.id, x + 6, y + 6, 108);
    g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, 108, 108);
    const words = wrap(I.line, 14); words.forEach((w, i) => text(w, x + 218, y + 52 + i * 22 - (words.length - 1) * 11, 13, '#1a0d2a', 'center', '#fff6e0'));
    g.restore();
  }
  if (I.t > 1) text('ATTACK: SKIP', VW - 16, VH - 14, 8, '#a89cc8', 'right');
}
function drawHUD(gm: Game) {
  drawDim(gm);
  gm.drawHeli(g);
  // top bar
  const grd = g.createLinearGradient(0, 0, 0, 92); grd.addColorStop(0, 'rgba(8,2,20,0.75)'); grd.addColorStop(1, 'rgba(8,2,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, VW, 92);
  for (let slot = 0; slot < 2; slot++) {
    const h = gm.heroes.find((x) => x.slot === slot);
    const left = slot === 0; const bx = left ? 16 : VW - 16 - 330;
    if (!h) { if (!gm.result) text('PRESS ATTACK TO JOIN', left ? 170 : VW - 170, 40, 11, Math.floor(t * 2.5) % 2 ? '#ffe14a' : '#9a8ab8'); continue; }
    // the portrait takes a beating as the energy bar drops (damaged faces from ChatGPT; falls back to the clean one)
    { const f = h.hp / h.maxHp, lv = h.out ? 3 : f > 0.75 ? 0 : f > 0.5 ? 1 : f > 0.25 ? 2 : 3, k = lv && ART.faceRects[h.def.id + '_d' + lv] ? h.def.id + '_d' + lv : h.def.id;
      const hurtK = h.state === 'hurt' || h.state === 'fall' ? 2 : 0;   // a jolt when a blow lands
      face(k, bx + (left ? 0 : 274) + (hurtK ? Math.round(Math.sin(t * 60) * hurtK) : 0), 12, 56, h.out); }
    const tx = left ? bx + 68 : bx;
    text((slot ? 'P2 ' : 'P1 ') + h.def.name + (h.cpu ? ' (CPU)' : ''), tx, 26, 12, slot ? '#ff6a7a' : '#5ab4ff', 'left');
    text(String(h.score).padStart(7, '0'), tx + 262, 26, 11, '#fff', 'right');
    bar(tx, 34, 262, 14, h.out ? 0 : h.hp / h.maxHp, undefined, undefined, h.out ? 0 : lagOf(h, h.hp / h.maxHp, gm.time));
    // heat meter: half = team-up, full = super
    const hf = h.out ? 0 : h.heat / 100, full = hf >= 1;
    g.fillStyle = '#1a0c2a'; g.fillRect(tx, 51, 262, 6);
    g.fillStyle = full ? (Math.floor(t * 8) % 2 ? '#ffffff' : '#ff3ad0') : hf >= 0.5 ? '#ff8a3a' : '#c04a20'; g.fillRect(tx, 51, 262 * Math.min(1, hf), 6);
    g.fillStyle = '#fff'; g.fillRect(tx + 130, 50, 2, 8);
    if (full) text('SUPER!', tx + 262, 48, 8, '#ff9af0', 'right');
    // dash meter: two charges for the dash follow-up (slide / lariat), each refills in 5 s
    if (!h.out) for (let i = 0; i < 2; i++) {
      const px = tx + i * 26, f = i < h.dashCharges ? 1 : i === h.dashCharges ? h.dashRe / 5 : 0;
      g.fillStyle = '#1a0c2a'; g.fillRect(px, 61, 22, 5);
      g.fillStyle = f >= 1 ? '#5ae0ff' : '#2a6a8a'; g.fillRect(px, 61, Math.round(22 * f), 5);
    }
    text('×' + h.lives, tx + 262, 72, 11, '#ffe14a', 'right');
    if (h.weapon && !h.out) text(WEAPONS[h.weapon].label + ' ' + '|'.repeat(Math.max(0, h.wuses)), tx, 96, 9, '#ffd27a', 'left');
    // combo counter: always on screen under the player's bar
    if (!h.out) {
      const cx = left ? 18 : VW - 18, al: CanvasTextAlign = left ? 'left' : 'right', n = h.combo, pop = Math.max(0, h.comboPop) / 0.2;
      const col = n >= 20 ? '#ff4ad0' : n >= 12 ? '#ff6a3a' : n >= 8 ? '#ffb030' : n >= 3 ? '#ffe14a' : n > 0 ? '#ffffff' : '#8a7aa8';
      const big = n > 0 ? 26 + Math.min(14, n) + pop * 10 : 18;
      const word = n === 1 ? 'HIT' : 'HITS';
      if (left) { text(String(n), cx, 150, Math.round(big), col, 'left'); text(word, cx + String(n).length * big + 8, 150, 10, col, 'left'); }
      else { text(word, cx, 150, 10, col, 'right'); text(String(n), cx - word.length * 10 - 8, 150, Math.round(big), col, 'right'); }
      text('COMBO  BEST ' + h.comboBest, cx, 168, 7, '#c9bde8', al);
      if (n > 0) { g.fillStyle = '#1a0c2a'; g.fillRect(left ? cx : cx - 120, 174, 120, 4); g.fillStyle = col; const w = 120 * Math.max(0, h.comboT) / 1.4; g.fillRect(left ? cx : cx - w, 174, w, 4); }
      if (h.comboMsgT > 0 && Math.floor(t * 10) % 3) text(h.comboMsg, cx, 196, 11, '#9dff7a', al);
    }
    if (h.out) { text(h.continueT > 0 ? 'CONTINUE? ' + Math.floor(h.continueT) : 'GAME OVER', tx + 120, 72, 11, '#ff6a7a'); }
    else if (h.foe && h.foeT > 0) {
      // the last enemy you hit: face, name and a bar whose red chunk drains a moment after each blow
      const fo = h.foe, fx0 = tx + 40, fw = 176, fh = 11, fy = 73;
      face(fo.def.id, tx, 58, 34);
      text((fo.elite ? 'ELITE ' : '') + fo.def.name, fx0, 68, 10, fo.elite ? '#ffd23a' : '#ffd0d8', 'left');
      g.fillStyle = '#1a0d2a'; g.fillRect(fx0 - 3, fy - 3, fw + 6, fh + 6); g.fillStyle = '#401020'; g.fillRect(fx0, fy, fw, fh);
      // elites get a gold bar
      g.fillStyle = fo.elite ? '#b07a10' : '#ff2a3a'; g.fillRect(fx0, fy, fw * Math.max(0, Math.max(fo.hp, fo.hpTrail) / fo.maxHp), fh);
      g.fillStyle = fo.elite ? '#ffd23a' : '#ff9a3a'; g.fillRect(fx0, fy, fw * Math.max(0, fo.hp / fo.maxHp), fh);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(fx0, fy, fw * Math.max(0, fo.hp / fo.maxHp), 3);
    }
  }
  text('TIME', VW / 2, 22, 10, '#ffe14a');
  text(String(Math.max(0, gm.timer)).padStart(2, '0'), VW / 2, 52, 24, gm.timer <= 10 && Math.floor(t * 4) % 2 ? '#ff4a5a' : '#fff');
  text(gm.room.name, VW / 2, 72, 8, '#c9bde8');
  // boss bar
  const boss = gm.enemies.find((e) => e.def.boss && e.hp > 0);
  if (boss) { text(boss.def.name, VW / 2, VH - 36, 12, '#ff8a3a'); bar(VW / 2 - 200, VH - 28, 400, 12, Math.max(boss.hp, boss.hpTrail) / boss.maxHp, '#ff2a3a', '#401020'); g.fillStyle = '#ff8a3a'; g.fillRect(VW / 2 - 200, VH - 28, 400 * boss.hp / boss.maxHp, 12); }
  drawObjective(gm);
  if (gm.bannerT > 0) { const a = Math.min(1, gm.bannerT * 2); g.globalAlpha = a; g.fillStyle = 'rgba(10,4,25,0.6)'; g.fillRect(0, VH / 2 - 40, VW, 64); text(gm.banner, VW / 2, VH / 2 + 2, 24, '#ffe14a'); g.globalAlpha = 1; }
  if (gm.flashT > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(1, gm.flashT * 4)})`; g.fillRect(0, 0, VW, VH); }
  if (gm.koT > 0 && !gm.result) { const k = 1 - gm.koT / 2.2; if (Math.floor(t * 8) % 4) text('K.O.!', VW / 2, VH / 2 - 40, Math.round(52 + k * 18), '#ff4a3a'); }
  if (gm.vs) drawVS(gm);
  if (gm.result === 'clear' && gm.resultT > 1.6) {
    g.fillStyle = `rgba(10,4,25,${Math.min(0.8, (gm.resultT - 1.6))})`; g.fillRect(0, 0, VW, VH);
    text('STAGE 1 CLEAR!', VW / 2, 150, 32, '#ffe14a');
    gm.heroes.forEach((h, i) => text(`${h.def.name}  ${String(h.score).padStart(7, '0')}`, VW / 2, 220 + i * 36, 16, i ? '#ff6a7a' : '#5ab4ff'));
    text(`THUGS FLOORED ${gm.stats.kos}   ITEMS ${gm.stats.items}   ROOMS FOUND ${gm.visited.size}/6`, VW / 2, 320, 11, '#e8e0ff');
    text('NEXT: THE RIDE TO RIVERTOWN DOCKS', VW / 2, 390, 14, '#ff9ad0');
    if (gm.resultT > 3.5) text('GET ON YOUR BIKE!  PRESS ATTACK', VW / 2, 450, 12, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
    if (gm.resultT > 6.6) { g.fillStyle = `rgba(0,0,0,${Math.min(1, (gm.resultT - 6.6) / 1.4)})`; g.fillRect(0, 0, VW, VH); }
  }
  if (!drawContinue(gm)) drawHint();
  if (gm.result === 'over') {
    g.fillStyle = `rgba(10,4,25,${Math.min(0.8, gm.resultT)})`; g.fillRect(0, 0, VW, VH);
    text('GAME OVER', VW / 2, VH / 2, 36, '#ff4a5a');
    if (gm.resultT > 5) text('PRESS ATTACK', VW / 2, VH / 2 + 60, 12, '#ffe14a');
  }
  drawIntroCards(gm);
  if (paused) { if (godOpen) drawGod(); else drawPause(); }
  // fade
  if (gm.fade > 0) { g.fillStyle = `rgba(0,0,0,${gm.fade})`; g.fillRect(0, 0, VW, VH); }
}

// ---------------- comic-panel story intro (skippable) ----------------
let comicT = 0;
const PANELS: Panel[] = [
  { cap: 'HARLOW CITY, 1987. AFTER DARK, THE GANGS RUN THE SOUTHSIDE.' },
  { cap: 'VICTOR CRANE WANTS THE WHOLE BLOCK. HE IS PAYING THE GANGS TO CLEAR IT.', bub: ['BURN IT ALL DOWN.', 0.52, 0.16] },
  { cap: "TONIGHT THEY HIT DOT'S DINER.", bub: ['SOMEBODY HELP!', 0.84, 0.34] },
  { cap: 'BUT DOT HAS FRIENDS.', bub: ["NOBODY TOUCHES DOT'S!", 0.64, 0.17] },
];
const PANEL_T = 3.6;
// bub: [line, speaker's face x, face y] as fractions of the panel; the bubble sits in the band above the art and points down at them
type Panel = { cap: string; bub?: [string, number, number] };
const PANELS2: Panel[] = [
  { cap: 'THE ROXY GOES QUIET. BULKHEAD IS DOWN FOR THE COUNT.' },
  { cap: "IN HIS POCKET: A FLYER FOR PIER 9, RIVERTOWN DOCKS. CRANE'S NEXT JOB.", bub: ['THE DOCKS? TONIGHT?', 0.6, 0.22] },
  { cap: 'ACROSS TOWN, VICTOR CRANE GETS THE NEWS.', bub: ['SEND EVERY RIDER WE HAVE!', 0.4, 0.24] },
  { cap: "IT'S A LONG RIDE TO RIVERTOWN. NO TIME TO WASTE.", bub: ["LET'S RIDE!", 0.67, 0.25] },
];
const PANELS3: Panel[] = [
  { cap: 'RIVERTOWN DOCKS. MIDNIGHT.' },
  { cap: "CRANE'S SHIPMENT COMES IN TONIGHT.", bub: ["HE'S DOWN THERE.", 0.2, 0.2] },
  { cap: 'AND CRANE HAS BROUGHT HIS WHOLE ARMY.', bub: ['NOBODY LEAVES THESE DOCKS.', 0.45, 0.13] },
  { cap: 'STAGE 2: RIVERTOWN DOCKS.' },
];
// the ending, after Victor Crane falls (a 2x2 page in stage 7's pack)
const PANELS_END: Panel[] = [
  { cap: 'THE LANDLORD FALLS. CRANE TOWER GOES DARK FOR THE FIRST TIME IN YEARS.' },
  { cap: 'BY MORNING THE GANGS ARE GONE AND THE DEEDS ARE BACK WITH THE PEOPLE OF THE SOUTHSIDE.', bub: ["IT'S OVER.", 0.38, 0.16] },
  { cap: "DOT'S DINER OPENS EARLY. BREAKFAST IS ON THE HOUSE.", bub: ['EAT UP, YOU TWO!', 0.47, 0.12] },
  { cap: 'HARLOW CITY SLEEPS EASY. THE END. THANKS FOR PLAYING HARLOW HEAT!' },
];
let page: { img: HTMLImageElement; panels: Panel[]; then: () => void } = { img: null as unknown as HTMLImageElement, panels: [], then: () => {} };
function playComic(img: HTMLImageElement, panels: Panel[], then: () => void) { page = { img, panels, then }; comicT = 0; scene = 'comic'; }
function updateComic(devs: Device[], dt: number) {
  comicT += dt; const n = page.panels.length;
  const skip = comicT > 0.6 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP || d.pad.jumpP));
  if (skip && comicT < n * PANEL_T - 0.4) { comicT = Math.ceil(comicT / PANEL_T) * PANEL_T; sfx.play('menuMove'); }
  if (comicT >= n * PANEL_T) page.then();
}
function wrap(s: string, max: number) { const out: string[] = []; let line = ''; for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; }
function drawComic() {
  const img = page.img, PANELS = page.panels; g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
  const i = Math.min(PANELS.length - 1, Math.floor(comicT / PANEL_T)), u = (comicT - i * PANEL_T) / PANEL_T;
  const pw = img.width / 2, ph = img.height / 2, sx = (i % 2) * pw, sy = Math.floor(i / 2) * ph;
  // the panel sits framed in the middle: speech goes in the band above it, the caption in the band below,
  // so neither covers a face or the artwork
  const IW = 768, IH = 432, IX = (VW - IW) / 2, IY = 52;
  const z = 1 + u * 0.05, cw = pw / z, ch = ph / z, cx = sx + (pw - cw) * 0.5, cy = sy + (ph - ch) * 0.15;
  g.globalAlpha = Math.min(1, (comicT - i * PANEL_T) * 3);
  g.drawImage(img, cx, cy, cw, ch, IX, IY, IW, IH);
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(IX - 2, IY - 2, IW + 4, IH + 4);
  g.globalAlpha = 1;
  const P = PANELS[i];
  const lines = wrap(P.cap, 62), capH = 14 + lines.length * 18, capY = IY + IH + (VH - IY - IH - capH) / 2 + 2;
  g.fillStyle = '#ffe14a'; g.fillRect(IX, capY, IW, capH); g.strokeStyle = '#1a0d2a'; g.lineWidth = 3; g.strokeRect(IX, capY, IW, capH);
  lines.forEach((l, k) => text(l, VW / 2, capY + 21 + k * 18, 11, '#1a0d2a', 'center', ''));
  if (P.bub && u > 0.25) {
    const [bt, fx, fy] = P.bub; const w = bt.length * 13 + 40;
    // map the face from panel space to the screen, allowing for the slow push-in
    const faceX = IX + ((sx + fx * pw - cx) / cw) * IW, faceY = IY + ((sy + fy * ph - cy) / ch) * IH;
    const bx = Math.max(10 + w / 2, Math.min(VW - 10 - w / 2, faceX)), by = 26;
    const tipX = faceX + (bx - faceX) * 0.25, tipY = Math.min(faceY - 26, IY + 30);
    g.fillStyle = '#fff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(bx - 14, by + 14); g.lineTo(tipX, Math.max(IY + 8, tipY)); g.lineTo(bx + 14, by + 14); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(bx, by, w / 2, 22, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillRect(bx - 12, by + 10, 24, 10);
    text(bt, bx, by + 6, 13, '#1a0d2a', 'center', '');
  }
  if (comicT > 0.6) { text('ATTACK:', VW - 48, VH - 34, 8, '#fff', 'center'); text('NEXT', VW - 48, VH - 20, 8, '#fff', 'center'); }
}


// ---------------- level 1 run totals, rank, high scores ----------------
type Run = { stage: number; ride: number; kos: number; rideKos: number; items: number; secrets: number; combo: number; cont: number; time: number; dmg: number; place: number; heroes: string[] };
const newRun = (): Run => ({ stage: 0, ride: 0, kos: 0, rideKos: 0, items: 0, secrets: 0, combo: 0, cont: 0, time: 0, dmg: 0, place: 0, heroes: [] });
let run: Run = newRun();
let lv = { t: 0, rows: [] as [string, number][], total: 0, rank: 'D', entry: false, name: [0, 0, 0], pos: 0, placed: -1, shown: 0, stage: 1 };
const RANKS: [string, number][] = [['S', 140000], ['A', 100000], ['B', 65000], ['C', 35000], ['D', 0]];
const RANK_COL: Record<string, string> = { S: '#ff4ad0', A: '#ffe14a', B: '#5ab4ff', C: '#9dff7a', D: '#c9bde8' };
function startLevelEnd(stage = 1) {
  const r = run;
  const rows: [string, number][] = [
    ['STAGE SCORE', r.stage], ['RIDE CASH', Math.max(0, r.ride)], [`BEST COMBO ${r.combo} HITS`, r.combo * 300],
    [`SECRETS FOUND ${r.secrets}/3`, r.secrets * 5000], [r.cont ? `CONTINUES USED ${r.cont}` : 'NO CONTINUES', r.cont ? 0 : 10000],
    [`TIME ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`, Math.max(0, Math.round((900 - r.time) * 20 / 100) * 100)],
    [`DIFFICULTY ${DIFFS[S.diff]}`, 0],
  ];
  let total = rows.reduce((a, x) => a + x[1], 0); total = Math.round(total * [0.7, 1, 1.4][S.diff]); rows[6][1] = total - rows.slice(0, 6).reduce((a, x) => a + x[1], 0);
  let rank = (RANKS.find(([, n]) => total >= n) || RANKS[4])[0];
  if (r.cont && 'SA'.includes(rank)) rank = 'B';
  lv = { t: 0, rows, total, rank, entry: false, name: [0, 0, 0], pos: 0, placed: -1, shown: 0, stage };
  scene = 'levelend'; sfx.music('clear');
}
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
function updateLevelEnd(devs: Device[], dt: number) {
  lv.t += dt;
  const n = Math.min(lv.rows.length, Math.floor(lv.t / 0.55)); if (n > lv.shown) { lv.shown = n; sfx.play('cash'); }
  const rankT = lv.rows.length * 0.55 + 0.6;
  if (lv.t - dt < rankT && lv.t >= rankT) { sfx.play('slam'); sfx.say('a_clear', 2); }
  const go = tap || devs.some((d) => d.pad.attackP || d.pad.startP);
  if (lv.t < rankT) { if (go && lv.t > 0.4) { lv.t = rankT; lv.shown = lv.rows.length; } tap = null; return; }
  if (lv.placed < 0 && !lv.entry && lv.t > rankT + 1.2) { if (qualifies(lv.total)) { lv.entry = true; lv.pos = 0; } else lv.placed = 99; }
  if (lv.entry) {
    // initials: up/down change the letter, attack moves on; tap the arrows on a touch screen
    for (const d of devs) {
      if (d.pad.upP) { lv.name[lv.pos] = (lv.name[lv.pos] + 1) % ABC.length; sfx.play('menuMove'); }
      if (d.pad.downP) { lv.name[lv.pos] = (lv.name[lv.pos] + ABC.length - 1) % ABC.length; sfx.play('menuMove'); }
      if (d.pad.attackP || d.pad.startP) { lv.pos++; sfx.play('menuOk'); }
      if (d.pad.jumpP && lv.pos > 0) { lv.pos--; sfx.play('menuMove'); }
    }
    if (tap) { const p = tap; tap = null; for (let i = 0; i < 3; i++) { const x = VW / 2 - 70 + i * 70; if (Math.abs(p.x - x) < 30) { if (Math.abs(p.y - 330) < 26) { lv.pos = i; lv.name[i] = (lv.name[i] + 1) % ABC.length; sfx.play('menuMove'); } if (Math.abs(p.y - 410) < 26) { lv.pos = i; lv.name[i] = (lv.name[i] + ABC.length - 1) % ABC.length; sfx.play('menuMove'); } } } if (Math.abs(p.x - VW / 2) < 80 && Math.abs(p.y - 470) < 24) { lv.pos = 3; sfx.play('menuOk'); } }
    if (lv.pos >= 3) { lv.entry = false; lv.placed = addScore({ name: lv.name.map((i) => ABC[i]).join('').trim() || '???', score: lv.total, rank: lv.rank, hero: run.heroes[0] || 'kat' }); lv.t = Math.max(lv.t, rankT + 1.3); }
    return;
  }
  if (lv.placed >= 0 && go && lv.t > rankT + 2) { sfx.play('menuOk'); if (lv.stage < LAST_STAGE()) startStage(lv.stage + 1); else if (lv.stage >= 7 && ART.bg.ending) { playComic(ART.bg.ending, PANELS_END, () => { scene = 'title'; }); sfx.music('roof'); } else scene = 'title'; }
  tap = null;
}
function drawLevelEnd() {
  const grd = g.createLinearGradient(0, 0, 0, VH); grd.addColorStop(0, '#2a0e3a'); grd.addColorStop(1, '#0c0618'); g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
  const rankT = lv.rows.length * 0.55 + 0.6;
  if (lv.placed >= 0 && lv.t > rankT + 1.4) { drawScores(lv.placed); return; }
  text('LEVEL ' + lv.stage + ' COMPLETE!', VW / 2, 62, 26, '#ffe14a');
  lv.rows.slice(0, lv.shown).forEach(([k, v], i) => { const y = 120 + i * 34; text(k, 120, y, 12, '#e8e0ff', 'left'); text(v ? (v > 0 ? '+' : '') + v.toLocaleString('en-GB') : '-', 560, y, 12, '#9dff7a', 'right'); });
  if (lv.shown >= lv.rows.length) { g.fillStyle = '#ffe14a'; g.fillRect(120, 120 + lv.rows.length * 34 - 18, 440, 3); text('TOTAL', 120, 120 + lv.rows.length * 34 + 14, 16, '#fff', 'left'); text(lv.total.toLocaleString('en-GB'), 560, 120 + lv.rows.length * 34 + 14, 16, '#ffe14a', 'right'); }
  if (lv.t > rankT) {
    const k = Math.min(1, (lv.t - rankT) / 0.25), sz = Math.round(150 * (2 - k));
    text('RANK', 760, 130, 16, '#fff'); text(lv.rank, 760, 300, sz, RANK_COL[lv.rank]);
    text(({ S: 'HARLOW LEGEND!', A: 'STREET HERO', B: 'TOUGH CUSTOMER', C: 'ROOKIE BRAWLER', D: 'BACK TO THE GYM' } as Record<string, string>)[lv.rank], 760, 350, 11, '#e8e0ff');
  }
  if (lv.entry) {
    g.fillStyle = 'rgba(10,4,25,0.85)'; g.fillRect(0, 240, VW, 260);
    text('NEW HIGH SCORE! ENTER YOUR INITIALS', VW / 2, 284, 14, '#ffe14a');
    for (let i = 0; i < 3; i++) { const x = VW / 2 - 70 + i * 70, on = i === lv.pos; text('▲', x, 338, 14, on ? '#ffe14a' : '#8a7aa8'); text(ABC[lv.name[i]] === ' ' ? '_' : ABC[lv.name[i]], x, 384, 34, on && Math.floor(t * 4) % 2 ? '#fff' : on ? '#ffe14a' : '#e8e0ff'); text('▼', x, 418, 14, on ? '#ffe14a' : '#8a7aa8'); }
    text(touch.active ? 'TAP ▲▼ TO CHANGE · TAP OK' : 'UP/DOWN: LETTER · ATTACK: NEXT · JUMP: BACK', VW / 2, 446, 9, '#c9bde8'); text('OK', VW / 2, 478, 14, lv.pos >= 2 ? '#9dff7a' : '#8a7aa8');
  } else if (lv.t > rankT + 2 && lv.placed >= 0) text('PRESS ATTACK', VW / 2, VH - 24, 11, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
}
function drawScores(hl: number) {
  const grd = g.createLinearGradient(0, 0, 0, VH); grd.addColorStop(0, '#2a0e3a'); grd.addColorStop(1, '#0c0618'); g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
  text('HIGH SCORES', VW / 2, 80, 28, '#ffe14a');
  text('RANK   NAME        SCORE   FIGHTER', VW / 2, 140, 10, '#ff7a8a');
  scores().forEach((e, i) => {
    const y = 190 + i * 52, on = i === hl && Math.floor(t * 4) % 2 === 0, col = on ? '#ffffff' : i === hl ? '#ffe14a' : '#e8e0ff';
    text(String(i + 1) + '.', 230, y, 16, col, 'right'); text(e.rank, 280, y, 20, RANK_COL[e.rank] || '#fff'); text(e.name, 340, y, 18, col, 'left');
    text(e.score.toLocaleString('en-GB'), 640, y, 16, col, 'right'); face(e.hero, 690, y - 30, 40);
  });
  text('PRESS ATTACK', VW / 2, VH - 24, 11, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
}

// ---------------- options: difficulty, volumes, screen shake, hints, controls ----------------
function padName(b: number) { return (['A / CROSS', 'B / CIRCLE', 'X / SQUARE', 'Y / TRIANGLE', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'BACK', 'START', 'L-STICK', 'R-STICK'] as string[])[b] || 'BUTTON ' + b; }
function openMenu(i: number) { sfx.play('menuOk'); if (MENU[i] === 'BACK TO ARCADE') goToArcade(); else if (MENU[i] === 'CONTROLS') scene = 'help'; else if (MENU[i] === 'HIGH SCORES') scene = 'scores'; else { scene = 'options'; optSel = 0; remap = null; } }
let optSel = 0; let remap: { dev: 'kbA' | 'kbB' | 'pad'; i: number; wait: number } | null = null;
const OPT = ['DIFFICULTY', 'MUSIC', 'EFFECTS', 'VOICES', 'SHAKE + FLASHES', 'TUTORIAL HINTS', 'TOUCH CONTROLS', 'KEYBOARD 1 KEYS', 'KEYBOARD 2 KEYS', 'CONTROLLER BUTTONS', 'RESET CONTROLS', 'BACK'];
function optValue(i: number) {
  const pct = (v: number) => Math.round(v * 100) + '%';
  return [DIFFS[S.diff], pct(S.music), pct(S.sfx), pct(S.voice), S.shake ? 'ON' : 'OFF', S.hints ? (S.hintsSeen ? 'ON (SEEN)' : 'ON') : 'OFF', S.dpad ? 'D-PAD' : 'JOYSTICK', 'CHANGE', 'CHANGE', 'CHANGE', '', ''][i];
}
function applyVolumes() { sfx.setVolumes(S.sfx, S.music * 0.64, S.voice); }
function optChange(i: number, d: number) {
  const step = (v: number) => Math.round(Math.min(1, Math.max(0, v + d * 0.1)) * 10) / 10;
  if (i === 0) S.diff = (S.diff + d + 3) % 3;
  else if (i === 1) S.music = step(S.music); else if (i === 2) S.sfx = step(S.sfx); else if (i === 3) S.voice = step(S.voice);
  else if (i === 4) S.shake = !S.shake; else if (i === 5) { if (S.hints && S.hintsSeen) S.hintsSeen = false; else S.hints = !S.hints; }
  else if (i === 6) { S.dpad = !S.dpad; applyDpad(); }
  else return false;
  applyVolumes(); saveSettings(); sfx.play(i === 3 ? 'pickup' : 'select'); return true;
}
function optPick(i: number) {
  if (i >= 7 && i <= 9) { remap = { dev: (['kbA', 'kbB', 'pad'] as const)[i - 7], i: 0, wait: 0.25 }; clearLast(); sfx.play('menuOk'); }
  else if (i === 10) { resetControls(); sfx.play('menuOk'); }
  else if (i === 11) { scene = 'title'; sfx.play('menuMove'); }
  else optChange(i, 1);
}
function updateOptions(devs: Device[]) {
  if (remap) {
    // press the new key or button for each action in turn
    remap.wait -= 1 / 60; if (remap.wait > 0) { clearLast(); return; }
    const a = ACTIONS[remap.i];
    if (remap.dev === 'pad' ? lastBtn >= 0 : !!lastKey) {
      if (lastKey === 'Escape') { remap = null; saveSettings(); return; }
      if (remap.dev === 'pad') S.pad[a] = lastBtn; else S.kb[remap.dev][a] = lastKey;
      sfx.play('menuOk'); remap.i++; remap.wait = 0.2; clearLast();
      if (remap.i >= ACTIONS.length) { remap = null; saveSettings(); }
    }
    if (tap) { tap = null; remap = null; saveSettings(); }
    return;
  }
  if (tap) {
    const p = tap; tap = null; const i = Math.round((p.y - 116) / 31);
    if (i >= 0 && i < OPT.length) { optSel = i; if (i <= 6 && p.x > VW / 2) optChange(i, p.x > VW * 0.75 || i >= 4 ? 1 : -1); else optPick(i); }
    return;
  }
  for (const d of devs) {
    if (d.pad.upP) { optSel = (optSel + OPT.length - 1) % OPT.length; sfx.play('menuMove'); }
    if (d.pad.downP) { optSel = (optSel + 1) % OPT.length; sfx.play('menuMove'); }
    if (d.pad.leftP) optChange(optSel, -1); if (d.pad.rightP) optChange(optSel, 1);
    if (d.pad.attackP || d.pad.startP) optPick(optSel);
    if (d.pad.jumpP) { scene = 'title'; sfx.play('menuMove'); saveSettings(); }
  }
}
function drawOptions() {
  const grd = g.createLinearGradient(0, 0, 0, VH); grd.addColorStop(0, '#2a0e3a'); grd.addColorStop(1, '#0c0618'); g.fillStyle = grd; g.fillRect(0, 0, VW, VH);
  text('OPTIONS', VW / 2, 70, 26, '#ffe14a');
  OPT.forEach((o, i) => {
    const y = 116 + i * 31, on = i === optSel;
    if (on) { g.fillStyle = 'rgba(255,225,74,0.14)'; g.fillRect(100, y - 22, VW - 200, 30); }
    text(o, 130, y, 12, on ? '#ffe14a' : '#e8e0ff', 'left');
    if (i >= 1 && i <= 3) {
      // volume bar: ten blocks, lit up to the level
      const lv = Math.round([S.music, S.sfx, S.voice][i - 1] * 10), bx = VW - 160 - 10 * 18;
      for (let j = 0; j < 10; j++) { g.fillStyle = j < lv ? (on ? '#ffe14a' : '#fff') : 'rgba(255,255,255,0.16)'; g.fillRect(bx + j * 18, y - 15, 14, 14); }
      if (on) { text('◀', bx - 18, y, 12, '#fff', 'right'); text('▶', VW - 130, y, 12, '#fff', 'right'); }
      return;
    }
    const v = optValue(i); if (v) text(i <= 6 && on ? '◀ ' + v + ' ▶' : v, VW - 130, y, 12, i === 0 ? ['#9dff7a', '#ffe14a', '#ff6a7a'][S.diff] : '#fff', 'right');
  });
  const k = diffK();
  text(`${DIFFS[S.diff]}: ${k.lives} LIVES · ${k.cont < 0 ? 'UNLIMITED' : k.cont} CONTINUES · ENEMIES ${Math.round(k.hp * 100)}% HEALTH`, VW / 2, VH - 44, 9, '#c9bde8');
  text(touch.active ? 'TAP A ROW · TAP THE RIGHT SIDE TO CHANGE' : 'UP/DOWN: CHOOSE · LEFT/RIGHT: CHANGE · ATTACK: SELECT · JUMP: BACK', VW / 2, VH - 20, 9, '#a89cc8');
  if (remap) {
    g.fillStyle = 'rgba(10,4,25,0.9)'; g.fillRect(0, 0, VW, VH);
    const dev = remap.dev === 'pad' ? 'CONTROLLER' : remap.dev === 'kbA' ? 'KEYBOARD 1' : 'KEYBOARD 2';
    text(dev, VW / 2, 180, 16, '#ff7a8a');
    const a = ACTIONS[Math.min(remap.i, ACTIONS.length - 1)];
    text('PRESS THE ' + (remap.dev === 'pad' ? 'BUTTON' : 'KEY') + ' FOR', VW / 2, 250, 14, '#e8e0ff'); text(a === 'start' ? 'PAUSE' : a.toUpperCase(), VW / 2, 310, 30, Math.floor(t * 4) % 2 ? '#ffe14a' : '#fff');
    ACTIONS.forEach((x, j) => text((x === 'start' ? 'PAUSE' : x.toUpperCase()) + ': ' + (remap!.dev === 'pad' ? padName(S.pad[x]) : keyName(S.kb[remap!.dev as 'kbA'][x])), VW / 2, 370 + j * 22, 10, j < remap!.i ? '#9dff7a' : '#8a7aa8'));
    text('ESC OR TAP: STOP', VW / 2, VH - 20, 9, '#a89cc8');
  }
}

// ---------------- objective line + stage map ----------------
const MAP1: Record<string, [number, number, string]> = { diner: [1, 0, "DINER"], street: [0, 1, 'STREET'], alley: [1, 1, 'ALLEY'], roof: [2, 1, 'ROOF'], cinema: [3, 1, 'ROXY'], basement: [0, 2, 'BASEMENT'] };
const LINKS1 = [['street', 'alley'], ['street', 'diner'], ['street', 'basement'], ['alley', 'roof'], ['roof', 'cinema']];
const MAP2: Record<string, [number, number, string]> = { quay: [0, 1, 'QUAY'], warehouse: [1, 1, 'WHSE 9'], coldstore: [1, 2, 'COLD'], stacks: [2, 1, 'STACKS'], crane: [2, 0, 'CRANE'], ship: [3, 0, 'SHIP'] };
const LINKS2 = [['quay', 'warehouse'], ['warehouse', 'coldstore'], ['warehouse', 'stacks'], ['stacks', 'crane'], ['crane', 'ship']];
const MAP3: Record<string, [number, number, string]> = { palace: [0, 0, 'OUTSIDE'], lobby: [1, 0, 'LOBBY'], rink: [2, 0, 'RINK'] };
const LINKS3 = [['palace', 'lobby'], ['lobby', 'rink']];
const MAP4: Record<string, [number, number, string]> = { overpass: [0, 0, 'ROUTE 9'], clubhouse: [1, 0, 'CLUB'], workshop: [2, 0, 'SHOP'] };
const LINKS4 = [['overpass', 'clubhouse'], ['clubhouse', 'workshop']];
const MAP5: Record<string, [number, number, string]> = { ticket: [0, 0, 'HALL'], platform: [1, 1, 'PLATFORM'], depot: [2, 1, 'DEPOT'] };
const LINKS5 = [['ticket', 'platform'], ['platform', 'depot']];
const MAP6: Record<string, [number, number, string]> = { plaza: [0, 1, 'PLAZA'], atrium: [1, 1, 'LOBBY'], site: [2, 0, 'FLOOR 40'] };
const LINKS6 = [['plaza', 'atrium'], ['atrium', 'site']];
const MAP7: Record<string, [number, number, string]> = { penthouse: [0, 1, 'PENTHOUSE'], helipad: [1, 0, 'HELIPAD'] };
const LINKS7 = [['penthouse', 'helipad']];
const MAPS: Record<number, [Record<string, [number, number, string]>, string[][]]> = { 1: [MAP1, LINKS1], 2: [MAP2, LINKS2], 3: [MAP3, LINKS3], 4: [MAP4, LINKS4], 5: [MAP5, LINKS5], 6: [MAP6, LINKS6], 7: [MAP7, LINKS7] };
function drawObjective(gm: Game) {
  const o = gm.objective();
  if (o && gm.bannerT <= 0) {
    const w = Math.min(VW - 40, o.text.length * 10 + 40), y = touch.active ? 154 : VH - 62;
    if (!(gm.enemies.some((e) => e.def.boss && e.hp > 0))) {
      g.fillStyle = 'rgba(10,4,25,0.7)'; g.fillRect(VW / 2 - w / 2, y - 18, w, 26);
      text(o.text, VW / 2, y, 10, gm.waveLive ? '#ff8a7a' : Math.floor(t * 2) % 2 || !o.target ? '#ffe14a' : '#fff');
    }
  }
  // little stage map under the timer: where you are, what's cleared, where to go next
  if (gm.intro) return;
  const M = MAPS[gm.stage] || MAPS[1], MAP = M[0], LINKS = M[1]; if (!MAP[gm.room.id]) return;
  const bw = 50, bh = 13, gx = 56, gy = 17, x0 = VW / 2 - (3 * gx + bw) / 2, y0 = 82;
  const pos = (k: string) => [x0 + MAP[k][0] * gx, y0 + MAP[k][1] * gy];
  g.save(); g.globalAlpha = 0.9;
  g.strokeStyle = 'rgba(201,189,232,0.5)'; g.lineWidth = 2;
  for (const [a, b] of LINKS) { const [ax, ay] = pos(a), [bx, by] = pos(b); g.beginPath(); g.moveTo(ax + bw / 2, ay + bh / 2); g.lineTo(bx + bw / 2, by + bh / 2); g.stroke(); }
  const next = (gm.waveI >= gm.room.waves.length && !gm.waveLive) ? (Game.ROUTE as Record<string, string>)[gm.room.id] : '';
  for (const k in MAP) {
    const [x, y] = pos(k), here = gm.room.id === k, done = gm.roomsDone.has(k), seen = gm.visited.has(k), nx = k === next;
    g.fillStyle = here ? (Math.floor(t * 4) % 2 ? '#ffe14a' : '#ffb030') : done ? '#2f6a3a' : seen ? '#3a2a5a' : 'rgba(26,13,42,0.85)';
    g.fillRect(x, y, bw, bh);
    g.strokeStyle = nx ? (Math.floor(t * 4) % 2 ? '#ffe14a' : '#fff') : here ? '#fff' : '#6a5a8a'; g.lineWidth = nx ? 2.5 : 1.5; g.strokeRect(x, y, bw, bh);
    g.font = '6px "Press Start 2P", monospace'; g.textAlign = 'center'; g.fillStyle = here ? '#1a0d2a' : done ? '#c8ffc8' : seen ? '#e8e0ff' : '#8a7aa8';
    g.fillText(done && !here ? MAP[k][2] + ' ✓' : MAP[k][2], x + bw / 2, y + 9.5);
  }
  g.restore();
}

// ---------------- continue screen (arcade countdown) ----------------
function drawContinue(gm: Game) {
  const hs = gm.heroes.filter((h) => !h.cpu); if (!hs.length || gm.result) return false;
  const h = hs.find((x) => x.out && x.continueT > 0); if (!h || !hs.every((x) => x.out)) return false;
  g.fillStyle = 'rgba(10,4,25,0.72)'; g.fillRect(0, 0, VW, VH);
  const n = Math.floor(h.continueT), k = 1 + (h.continueT % 1) * 0.5;
  text('CONTINUE?', VW / 2, 170, 32, '#ffe14a'); face(h.def.id, VW / 2 - 60, 196, 120, false);
  text(String(n), VW / 2, 420, Math.round(72 * k), n <= 3 ? '#ff4a5a' : '#fff');
  const c = diffK().cont; text(c < 0 ? 'UNLIMITED CONTINUES' : `CONTINUES LEFT ${Math.max(0, c - gm.continues)}`, VW / 2, 460, 10, '#c9bde8');
  text(touch.active ? 'TAP TO CONTINUE' : 'PRESS ATTACK TO CONTINUE', VW / 2, 496, 12, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
  return true;
}

// ---------------- first-play hints ----------------
let hintQ: string[] = []; let hint: { s: string; t: number } | null = null;
// the guard break: its own button on a controller (RB) and keyboards (I / NUM 5), or ATTACK + SPECIAL together anywhere
function gbBtn(h: Hero) {
  if (h.device === 'touch') return 'HIT + SPECIAL';
  if (h.device === 'kbA') return 'I (OR ' + btn(h, 'attack') + ' + ' + btn(h, 'special') + ')';
  if (h.device === 'kbB') return 'NUM 5 (OR ' + btn(h, 'attack') + ' + ' + btn(h, 'special') + ')';
  return 'RB (OR ' + btn(h, 'attack') + ' + ' + btn(h, 'special') + ')';
}
function btn(h: Hero, a: Action) {
  if (h.device === 'touch') return ({ attack: 'HIT', jump: 'JUMP', special: 'SPECIAL', dash: 'DASH', taunt: 'TAUNT', start: 'II' } as Record<Action, string>)[a];
  if (h.device === 'kbA' || h.device === 'kbB') return keyName(S.kb[h.device][a]);
  return padName(S.pad[a]).split(' / ')[0];
}
function updateHints(gm: Game, dt: number) {
  if (devRun) { hint = null; hintQ = []; return; }
  if (hint) { hint.t -= dt; if (hint.t <= 0) hint = null; }
  if (!S.hints || S.hintsSeen || gm.result) return;
  const h = gm.heroes.find((x) => !x.cpu && !x.out); if (!h) return;
  const once = (k: string, s: string) => { if (gm.hintsShown.has(k)) return; gm.hintsShown.add(k); hintQ.push(s); };
  const mv = h.device === 'touch' ? 'THE STICK' : h.device === 'kbA' ? 'W A S D' : h.device === 'kbB' ? 'THE ARROWS' : 'THE STICK';
  if (gm.playT > 1.5) once('move', `MOVE WITH ${mv}. TAP ${btn(h, 'attack')} AGAIN AND AGAIN FOR A COMBO`);
  if (gm.waveLive && gm.playT > 6) once('dash', `${btn(h, 'dash')} = DASH IN. ${btn(h, 'attack')} WHILE DASHING = FLYING HIT`);
  if (gm.hintsShown.has('dash') && gm.enemies.some((e) => e.hp > 0 && Math.abs(e.x - h.x) < 90 && Math.abs(e.y - h.y) < 20)) once('grab', `WALK INTO A THUG TO GRAB. ${btn(h, 'attack')} x3 = ${h.def.id === 'brick' ? '2 JABS + SUPLEX' : '2 KNEES + SPINNING KICK'}. A DIRECTION + ${btn(h, 'attack')} = THROW HIM AT HIS MATES`);
  if (gm.hintsShown.has('grab') && gm.enemies.filter((e) => e.hp > 0 && Math.abs(e.x - h.x) < 200).length >= 2) once('back', `SURROUNDED? ${btn(h, 'jump')} + ${btn(h, 'attack')} TOGETHER = BACK ATTACK`);
  if (h.state === 'grab' && gm.hintsShown.has('grab')) once('grab2', `WHILE HOLDING: ${btn(h, 'jump')} = ${h.def.id === 'brick' ? 'BACK SUPLEX, ' + btn(h, 'special') + ' = GIANT SWING' : 'SCISSOR TAKEDOWN'}`);
  if (gm.hintsShown.has('back') && gm.waveLive && gm.playT > 50) once('launch', `UP + ${btn(h, 'attack')} = LAUNCHER, KEEP HITTING THEM IN THE AIR. DOWN + ${btn(h, 'attack')} = SWEEP / STOMP`);
  if (gm.hintsShown.has('launch') && gm.waveLive && gm.playT > 95) once('charge', `HOLD ${btn(h, 'attack')} TILL YOU GLOW, LET GO = POWER PUNCH. ${btn(h, 'taunt')} = TAUNT FOR HEAT`);
  if (gm.enemies.some((e) => e.elite && e.hp > 0)) once('elite', `ELITES (GOLD HEALTH BAR) BLOCK NEARLY EVERYTHING. ${gbBtn(h)} = GUARD BREAK`);
  if (h.state === 'dash') once('dash2', `${btn(h, 'dash')} TWICE = ${h.def.id === 'kat' ? 'SLIDE KICK' : 'SHOULDER BARGE'}. ${gbBtn(h)} = GUARD BREAK`);
  if (gm.enemies.some((e) => e.state === 'dizzy')) once('dizzy', 'DIZZY! WALK INTO THEM FOR A FREE GRAB');
  if (gm.enemies.some((e) => e.weapon && e.state === 'walk')) once('armed', 'THUGS PICK UP DROPPED PIPES AND BATS. GET THERE FIRST!');
  if (h.heat >= 50) once('heat', `HEAT BAR HALF FULL: ${btn(h, 'special')} = SPECIAL. FILL IT FOR A SUPER MOVE`);
  if (h.heat >= 100) once('super', `HEAT FULL! PRESS ${btn(h, 'special')} FOR YOUR SUPER MOVE`);
  if (gm.goT > 0) once('go', 'FOLLOW THE ARROWS. PRESS UP AT DOORS, STAIRS AND LADDERS');
  if (gm.items.some((it) => Math.abs(it.x - h.x) < 160 && Math.abs(it.y - h.y) < 40)) once('item', 'WALK OVER FOOD TO HEAL. WEAPONS SMASH HARDER BUT BREAK');
  if (!hint && hintQ.length) { hint = { s: hintQ.shift()!, t: 5 }; sfx.play('menuMove'); }
}
function drawHint() {
  if (!hint) return;
  // touch screens: sit under the health bars so the box never covers the on-screen buttons
  const a = Math.min(1, hint.t * 3, (5 - hint.t) * 4), lines = wrap(hint.s, 44), w = 640, hgt = 22 + lines.length * 20, y = touch.active ? 122 : VH - 150;
  g.globalAlpha = a; g.fillStyle = 'rgba(10,4,25,0.82)'; g.fillRect(VW / 2 - w / 2, y, w, hgt); g.strokeStyle = '#ffe14a'; g.lineWidth = 3; g.strokeRect(VW / 2 - w / 2, y, w, hgt);
  text('TIP', VW / 2 - w / 2 + 14, y + 26, 10, '#ff7a8a', 'left');
  lines.forEach((l, i) => text(l, VW / 2 + 20, y + 26 + i * 20, 10, '#fff'));
  g.globalAlpha = 1;
}
applyVolumes();
// phones held upright: the game is letterboxed tiny, so ask for landscape
{
  const st = document.createElement('style');
  st.textContent = '#hh-rotate{display:none}@media (orientation:portrait) and (pointer:coarse){#hh-rotate{display:flex;position:fixed;left:0;right:0;top:6%;justify-content:center;z-index:50;pointer-events:none}#hh-rotate span{font:14px "Press Start 2P",monospace;color:#ffe14a;background:rgba(10,4,25,.85);border:3px solid #ffe14a;padding:14px 16px;line-height:1.6;text-align:center}}';
  const d = document.createElement('div'); d.id = 'hh-rotate'; d.innerHTML = '<span>&#x21bb; TURN YOUR PHONE<br>SIDEWAYS TO PLAY</span>';
  document.head.appendChild(st); document.body.appendChild(d);
}

// ---------------- loop ----------------
let last = performance.now(), lastDt = 1 / 60;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; lastDt = dt;
  g.setTransform(K, 0, 0, K, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const devs = scene === 'loading' ? [] : pollInput();
  // a controller press counts as the first touch for sound where the browser allows it (Edge on Xbox, played with the pad alone)
  if (devs.some((d) => d.id.startsWith('gp') && (d.pad.attackP || d.pad.jumpP || d.pad.startP || d.pad.specialP))) sfx.unlock();
  document.getElementById('touch')!.classList.toggle('inplay', (scene === 'game' || scene === 'ride') && !paused);
  const jb = document.querySelector('[data-btn=jump]'); if (jb) { const lbl = scene === 'ride' ? 'GAS' : 'JUMP'; if (jb.textContent !== lbl) jb.textContent = lbl; const db = document.querySelector('[data-btn=dash]'); if (db) { const dl = scene === 'ride' ? 'NITRO' : 'DASH'; if (db.textContent !== dl) db.textContent = dl; } const sb = document.querySelector('[data-btn=special]'); if (sb) { const sl = scene === 'ride' ? 'BRAKE' : 'SPECIAL'; if (sb.textContent !== sl) sb.textContent = sl; } }
  if (scene === 'loading') {
    g.fillStyle = '#120820'; g.fillRect(0, 0, VW, VH);
    text('HARLOW HEAT', VW / 2, VH / 2 - 20, 28, '#ff7a20'); bar(VW / 2 - 200, VH / 2 + 10, 400, 10, loadF, '#ffe14a', '#2a1840');
    if (loadMsg) text(loadMsg, VW / 2, VH / 2 + 50, 12, '#c9bde8');
  } else if (scene === 'title') { updateTitle(devs); if (scene === 'title') drawTitle(); }
  else if (scene === 'godsetup') { updateGodSetup(devs); if (scene === 'godsetup') drawGodSetup(); }
  else if (scene === 'help') { updateHelp(devs); drawHelp(); }
  else if (scene === 'comic') { updateComic(devs, dt); if (scene === 'comic') drawComic(); }
  else if (scene === 'options') { updateOptions(devs); if (scene === 'options') drawOptions(); }
  else if (scene === 'levelend') { updateLevelEnd(devs, dt); if (scene === 'levelend') drawLevelEnd(); }
  else if (scene === 'scores') { if (tap || devs.some((d) => d.pad.attackP || d.pad.startP || d.pad.jumpP)) { scene = 'title'; tap = null; sfx.play('menuMove'); } else drawScores(-1); }
  else if (scene === 'select') { updateSelect(devs); if (scene === 'select') drawSelect(); }
  else if (scene === 'game' && game) {
    updateGame(devs, dt);
    if (game) { game.draw(g); if (game.godBoxes) game.drawGodBoxes(g); drawHUD(game); if (game.godInfo && !paused) drawInfo(); }
  }
  else if (scene === 'ride' && ride) { updateRide(devs, dt); if (ride) drawRide(); }
  if ((scene === 'game' && !game) || (scene === 'ride' && !ride)) scene = 'title';
  // each room's sound bed (rain, wind, water, hum), quieter while paused
  sfx.ambience(scene === 'game' && game && !game.result ? game.room.id : '', paused ? 0.35 : 1); sfx.ambTick();
  tap = null;
  requestAnimationFrame(frame);
}
(window as any).__hh = { ART, sfx, testInput, stage2: () => startStage2(), stage: (n: number) => startStage(n), needStage, starts: STAGE.starts, get scene() { return scene; }, set scene(s: any) { scene = s; }, game: null as Game | null, ride: null as Ride | null, startRide: (p: any[]) => startRide(p, null), start: (p: any[]) => { startGame(p); return game; }, comic: (k: number, t: number) => { playComic(k === 1 ? ART.comic! : k === 2 ? ART.pages.comic2 : ART.pages.comic3, [PANELS, PANELS2, PANELS3][k - 1], () => {}); comicT = t; }, ending: (t: number) => { if (ART.bg.ending) { playComic(ART.bg.ending, PANELS_END, () => {}); comicT = t; } } };
loadAll((f) => (loadF = f)).then(() => { scene = TEST ? 'title' : 'title'; void needStage(2).catch(() => {}); });
requestAnimationFrame(frame);
void touch;
