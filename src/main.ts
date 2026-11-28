import { loadAll, ART } from './assets';
import { Game, Hero, VW, VH } from './game';
import { HEROES, OUTFITS, WEAPONS } from './defs';
import { pollInput, initTouch, Device, testInput, blankPad, touch } from './input';
import * as sfx from './audio';
import { drawFrame } from './sprites';
import { Ride } from './ride';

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
initTouch(document.getElementById('touch')!);

const FONT = '"Press Start 2P", monospace';
type Scene = 'loading' | 'title' | 'select' | 'game' | 'help' | 'ride' | 'comic';
let scene: Scene = 'loading'; let loadF = 0; let t = 0;
let game: Game | null = null; let paused = false; let pauseSel = 0;
let menuSel = 0; const MENU = ['1 PLAYER', '1 PLAYER + CPU PARTNER', '2 PLAYERS', 'SKIP TO THE RIDE', 'CONTROLS'];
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
function bar(x: number, y: number, w: number, h: number, f: number, col = '#ffe14a', back = '#c0182a') {
  g.fillStyle = '#1a0d2a'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle = back; g.fillRect(x, y, w, h);
  g.fillStyle = col; g.fillRect(x, y, Math.max(0, w * f), h);
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y, Math.max(0, w * f), 3);
}

let tap: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { const r = canvas.getBoundingClientRect(); tap = { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; sfx.unlock(); });
function anyPressed(devs: Device[], k: 'attackP' | 'startP' | 'jumpP') { return devs.find((d) => d.pad[k]); }

// ---------------- scenes ----------------
function updateTitle(devs: Device[]) {
  sfx.music('title');
  if (tap) { const i = Math.round((tap.y - (VH - 182)) / 31); tap = null; if (i >= 0 && i < MENU.length) { menuSel = i; if (i === 4) { scene = 'help'; return; } if (i === 2 && touch.active) { menuSel = 1; } rideOnly = menuSel === 3; mode = rideOnly ? 1 : menuSel; sel = { p1dev: touch.active ? 'touch' : 'kbA', p1: 0, p2dev: '', p2: 1, p1ok: false, p2ok: false, o1: 0, o2: 0 }; scene = 'select'; sfx.play('confirm'); return; } }
  for (const d of devs) {
    if (d.pad.upP) { menuSel = (menuSel + MENU.length - 1) % MENU.length; sfx.play('select'); }
    if (d.pad.downP) { menuSel = (menuSel + 1) % MENU.length; sfx.play('select'); }
    if (d.pad.attackP || d.pad.startP || d.pad.jumpP) {
      sfx.play('confirm');
      if (menuSel === 4) { scene = 'help'; return; }
      rideOnly = menuSel === 3; mode = rideOnly ? 1 : menuSel; sel = { p1dev: d.id, p1: 0, p2dev: '', p2: 1, p1ok: false, p2ok: false, o1: 0, o2: 0 }; scene = 'select'; return;
    }
  }
}
function drawTitle() {
  g.drawImage(ART.keyart, 0, 0, VW, VH);
  g.fillStyle = 'rgba(10,4,25,0.55)'; g.fillRect(0, VH - 205, VW, 205);
  MENU.forEach((m, i) => {
    const y = VH - 182 + i * 31; const on = i === menuSel;
    text((on ? '> ' : '  ') + m + (on ? ' <' : '  '), VW / 2, y, on ? 17 : 14, on ? '#ffe14a' : '#e8e0ff');
  });
  text('STAGE 1 DEMO  ·  2026', VW / 2, VH - 14, 9, '#a89cc8');
}
function updateHelp(devs: Device[]) { if (tap) { tap = null; scene = 'title'; return; } if (devs.some((d) => d.pad.attackP || d.pad.startP || d.pad.jumpP || d.pad.specialP)) { scene = 'title'; sfx.play('select'); } }
function drawHelp() {
  g.fillStyle = '#140a24'; g.fillRect(0, 0, VW, VH);
  text('CONTROLS', VW / 2, 60, 24, '#ffe14a');
  const rows: [string, string, string, string][] = [
    ['', 'KEYBOARD 1', 'KEYBOARD 2', 'CONTROLLER'],
    ['MOVE', 'W A S D', 'ARROWS', 'STICK / D-PAD'],
    ['ATTACK', 'J', 'Z  or  ,', 'X / SQUARE'],
    ['JUMP', 'K', 'X  or  .', 'A / CROSS'],
    ['SPECIAL', 'L', 'C  or  /', 'B / CIRCLE'],
    ['DASH', 'LEFT SHIFT / U', 'RIGHT SHIFT / V', 'LB / L1'],
    ['PAUSE', 'SPACE', 'ENTER', 'START'],
  ];
  rows.forEach((r, i) => r.forEach((c, j) => text(c, 150 + j * 220, 120 + i * 34, i === 0 ? 11 : 12, i === 0 ? '#ff7a8a' : j === 0 ? '#ffe14a' : '#fff')));
  const tips = ['Hit ATTACK repeatedly for a combo. DASH (or tap a direction twice) to zip in; ATTACK while dashing.', 'Walk into a thug to GRAB. ATTACK = knee, ATTACK + direction = THROW.', 'JUMP + ATTACK together = back attack. Hits fill HEAT: SPECIAL at half = team-up, full = SUPER.', 'Look for doors, stairs and ladders: press UP at an arrow to go through.', 'Smash crates and bins for food. A second player can join any time: press ATTACK.'];
  tips.forEach((s, i) => text(s, VW / 2, 378 + i * 26, 10, '#d8d0f0'));
  text('PRESS ANY BUTTON', VW / 2, VH - 16, 11, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
}
function updateSelect(devs: Device[]) {
  sfx.music('title');
  const two = mode === 2;
  if (tap) { const i = tap.x < VW / 2 ? 0 : 1; tap = null; if (!sel.p1ok) { if (sel.p1 === i) { sel.p1ok = true; sfx.play('confirm'); } else { sel.p1 = i; sfx.play('select'); } } }
  for (const d of devs) {
    const isP1 = d.id === sel.p1dev, isP2 = d.id === sel.p2dev;
    if (!isP1 && !isP2 && two && !sel.p2dev && d.pad.attackP) { sel.p2dev = d.id; sel.p2 = 1 - sel.p1; sfx.play('confirm'); continue; }
    if (isP1 && !sel.p1ok) {
      if (d.pad.leftP || d.pad.rightP) { sel.p1 = 1 - sel.p1; sfx.play('select'); }
      if (d.pad.upP || d.pad.downP) { sel.o1 = (sel.o1 + (d.pad.downP ? 1 : OUTFITS.length - 1)) % OUTFITS.length; sfx.play('select'); }
      if (d.pad.attackP || d.pad.startP) { sel.p1ok = true; sfx.play('confirm'); if (sel.p2dev && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1; }
      if (d.pad.jumpP) { scene = 'title'; return; }
    } else if (isP2 && !sel.p2ok) {
      if (d.pad.leftP || d.pad.rightP) { if (!sel.p1ok) sel.p2 = 1 - sel.p2; sfx.play('select'); }
      if (d.pad.upP || d.pad.downP) { sel.o2 = (sel.o2 + (d.pad.downP ? 1 : OUTFITS.length - 1)) % OUTFITS.length; sfx.play('select'); }
      if (d.pad.attackP || d.pad.startP) { if (sel.p1ok && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1; sel.p2ok = true; sfx.play('confirm'); }
    }
  }
  if (sel.p1ok && sel.p2ok && sel.p2 === sel.p1) sel.p2 = 1 - sel.p1;
  const ready = sel.p1ok && (!two || sel.p2ok);
  if (ready) { if (ART.comic && !rideOnly) { scene = 'comic'; comicT = 0; sfx.music('title'); } else startGame(); }
}
const IDS: ('brick' | 'kat')[] = ['brick', 'kat'];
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
    const a = ART.heroAtlas(id, o); const fr = (p1 && sel.p1ok) || (p2 && sel.p2ok) ? d.fr.special : d.fr.idle;
    drawFrame(g, a, fr, cx, 380, false, 1.25);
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
function startGame(given?: { hero: 'brick' | 'kat'; device: string; outfit?: number }[]) {
  const players: { hero: 'brick' | 'kat'; device: string; outfit?: number }[] = given || [{ hero: IDS[sel.p1], device: sel.p1dev, outfit: sel.o1 }];
  if (!given && mode === 1) players.push({ hero: IDS[1 - sel.p1], device: 'cpu' });
  if (!given && mode === 2 && sel.p2dev) players.push({ hero: IDS[sel.p2], device: sel.p2dev, outfit: sel.o2 });
  if (rideOnly && !given) { startRide(players.map((p) => ({ ...p, score: 0 })), null); return; }
  game = new Game(players); paused = false; scene = 'game';
  const ROOM_MUSIC: Record<string, string> = { street: 'street', diner: 'inside', basement: 'inside', alley: 'night', roof: 'night', cinema: 'inside' };
  game.onEvent = (e, data) => {
    if (e === 'boss') sfx.music('boss');
    if (e === 'room' && !game!.result && !game!.enemies.some((x) => x.def.boss)) sfx.music(ROOM_MUSIC[data] || 'street');
    if (e === 'clear') { sfx.music('clear'); sfx.say('a_clear', 3); const h = game!.heroes.find((x) => !x.out) || game!.heroes[0]; setTimeout(() => sfx.say(game ? game.vo(h, 'win') : '', 2), 2200); }
    if (e === 'over') { sfx.music('over'); sfx.say('a_over', 3); }
  };
  sfx.music('street'); setTimeout(() => { if (game) sfx.say(game.vo(game.heroes[0], 'start'), 2); }, 1200);
  (window as any).__hh.game = game;
}

// pause menu: big tappable boxes (RESUME / QUIT TO TITLE) for touch screens
const PAUSE_ITEMS = ['RESUME', 'QUIT TO TITLE'];
function pauseTap() {
  if (!tap) return -1; const p = tap; tap = null;
  for (let i = 0; i < PAUSE_ITEMS.length; i++) { const y = 262 + i * 64; if (Math.abs(p.x - VW / 2) < 190 && p.y > y - 30 && p.y < y + 26) return i; }
  return -1;
}
function drawPause() {
  g.fillStyle = 'rgba(10,4,25,0.75)'; g.fillRect(0, 0, VW, VH);
  text('PAUSED', VW / 2, 190, 30, '#ffe14a');
  PAUSE_ITEMS.forEach((s, i) => {
    const y = 262 + i * 64, on = pauseSel === i;
    g.fillStyle = on ? 'rgba(255,225,74,0.22)' : 'rgba(255,255,255,0.08)'; g.fillRect(VW / 2 - 190, y - 30, 380, 52);
    g.strokeStyle = on ? '#ffe14a' : 'rgba(255,255,255,0.35)'; g.lineWidth = 3; g.strokeRect(VW / 2 - 190, y - 30, 380, 52);
    text(s, VW / 2, y + 8, 16, on ? '#ffe14a' : '#e8e0ff');
  });
  if (touch.active) text('TAP AN OPTION', VW / 2, 420, 10, '#a89cc8');
}
function updateGame(devs: Device[], dt: number) {
  const gm = game!;
  // bind pads
  for (const h of gm.heroes) { if (!h.cpu) { const d = devs.find((x) => x.id === h.device); h.pad = d ? d.pad : blankPad(); } }
  // pause
  const owner = devs.find((d) => d.pad.startP && gm.heroes.some((h) => h.device === d.id));
  if (owner && !gm.result) { paused = !paused; pauseSel = 0; sfx.play('select'); }
  if (paused) {
    const ti = pauseTap(); if (ti === 0) { paused = false; sfx.play('confirm'); return; } if (ti === 1) { scene = 'title'; game = null; sfx.play('confirm'); return; }
    for (const d of devs) {
      if (d.pad.upP || d.pad.downP) { pauseSel = 1 - pauseSel; sfx.play('select'); }
      if (d.pad.attackP || d.pad.jumpP) { if (pauseSel === 0) paused = false; else { scene = 'title'; game = null; } sfx.play('confirm'); return; }
    }
    return;
  }
  // continue
  for (const h of gm.heroes) if (h.out && !h.cpu && h.continueT > 0 && (h.pad.startP || h.pad.attackP)) { gm.continueHero(h); sfx.play('confirm'); }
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
      sfx.play('confirm');
    }
  }
  gm.update(dt);
  if (gm.result === 'clear' && (gm.resultT > 8 || (gm.resultT > 3.5 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP))))) {
    // straight on to the ride: snapshot this frame and cross-fade into the ride
    const snap = document.createElement('canvas'); snap.width = canvas.width; snap.height = canvas.height; snap.getContext('2d')!.drawImage(canvas, 0, 0);
    startRide(gm.heroes.filter((h) => h.lives > 0 || !h.out || !h.cpu).map((h) => ({ hero: h.def.id as 'brick' | 'kat', device: h.cpu ? 'cpu' : h.device, score: h.score })), snap);
    return;
  }
  if (gm.result === 'over' && gm.resultT > 5) {
    if (tap || devs.some((d) => d.pad.attackP || d.pad.startP)) { scene = 'title'; game = null; }
  }
}
function startRide(players: { hero: 'brick' | 'kat'; device: string; score?: number }[], snap: HTMLCanvasElement | null) {
  ride = new Ride(players); game = null; paused = false; scene = 'ride';
  if (snap) { trans = { img: snap, t: 0 }; ride.fade = 0; } else trans = null;
  ride.onDone = () => { sfx.play('confirm'); sfx.music('clear'); };
  sfx.play('rev'); sfx.music('ride'); setTimeout(() => sfx.say('a_ride', 2), 600);
  (window as any).__hh.ride = ride;
}
function updateRide(devs: Device[], dt: number) {
  const r = ride!;
  const owner = devs.find((d) => d.pad.startP && r.heroes.some((h) => h.device === d.id));
  if (owner && r.state !== 'done') { paused = !paused; pauseSel = 0; sfx.play('select'); }
  if (paused) {
    sfx.engine(0);
    for (const d of devs) {
      if (d.pad.upP || d.pad.downP) { pauseSel = 1 - pauseSel; sfx.play('select'); }
      if (d.pad.attackP || d.pad.jumpP) { if (pauseSel === 0) paused = false; else { scene = 'title'; ride = null; sfx.stopMusic(); sfx.engine(0); } sfx.play('confirm'); return; }
    }
    const ti = pauseTap(); if (ti === 0) { paused = false; sfx.play('confirm'); } if (ti === 1) { scene = 'title'; ride = null; sfx.stopMusic(); sfx.engine(0); sfx.play('confirm'); }
    return;
  }
  const pads: Record<string, any> = {}; for (const d of devs) pads[d.id] = d.pad;
  r.update(dt, pads); sfx.engine(r.engineLevel());
  if (trans) { trans.t += dt; if (trans.t > 1.4) trans = null; }
  if (r.state === 'done' && r.resultT > 5 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP))) { scene = 'title'; ride = null; sfx.stopMusic(); sfx.engine(0); }
}
function drawRide() {
  const r = ride!; r.draw(g);
  if (trans) { g.globalAlpha = Math.max(0, 1 - trans.t / 1.2); g.drawImage(trans.img, 0, 0, VW, VH); g.globalAlpha = 1; }
  if (paused) drawPause();
}
function drawHUD(gm: Game) {
  // top bar
  const grd = g.createLinearGradient(0, 0, 0, 92); grd.addColorStop(0, 'rgba(8,2,20,0.75)'); grd.addColorStop(1, 'rgba(8,2,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, VW, 92);
  for (let slot = 0; slot < 2; slot++) {
    const h = gm.heroes.find((x) => x.slot === slot);
    const left = slot === 0; const bx = left ? 16 : VW - 16 - 330;
    if (!h) { if (!gm.result) text('PRESS ATTACK TO JOIN', left ? 170 : VW - 170, 40, 11, Math.floor(t * 2.5) % 2 ? '#ffe14a' : '#9a8ab8'); continue; }
    face(h.def.id, bx + (left ? 0 : 274), 12, 56, h.out);
    const tx = left ? bx + 68 : bx;
    text((slot ? 'P2 ' : 'P1 ') + h.def.name + (h.cpu ? ' (CPU)' : ''), tx, 26, 12, slot ? '#ff6a7a' : '#5ab4ff', 'left');
    text(String(h.score).padStart(7, '0'), tx + 262, 26, 11, '#fff', 'right');
    bar(tx, 34, 262, 14, h.out ? 0 : h.hp / h.maxHp);
    // heat meter: half = team-up, full = super
    const hf = h.out ? 0 : h.heat / 100, full = hf >= 1;
    g.fillStyle = '#1a0c2a'; g.fillRect(tx, 51, 262, 6);
    g.fillStyle = full ? (Math.floor(t * 8) % 2 ? '#ffffff' : '#ff3ad0') : hf >= 0.5 ? '#ff8a3a' : '#c04a20'; g.fillRect(tx, 51, 262 * Math.min(1, hf), 6);
    g.fillStyle = '#fff'; g.fillRect(tx + 130, 50, 2, 8);
    if (full) text('SUPER!', tx + 262, 48, 8, '#ff9af0', 'right');
    text('×' + h.lives, tx + 262, 72, 11, '#ffe14a', 'right');
    if (h.weapon && !h.out) text(WEAPONS[h.weapon].label + ' ' + '|'.repeat(Math.max(0, h.wuses)), tx, 96, 9, '#ffd27a', 'left');
    // combo counter: always on screen under the player's bar
    if (!h.out) {
      const cx = left ? 18 : VW - 18, al: CanvasTextAlign = left ? 'left' : 'right', n = h.combo, pop = Math.max(0, h.comboPop) / 0.2;
      const col = n >= 20 ? '#ff4ad0' : n >= 12 ? '#ff6a3a' : n >= 8 ? '#ffb030' : n >= 3 ? '#ffe14a' : n > 0 ? '#ffffff' : '#8a7aa8';
      const big = n > 0 ? 26 + Math.min(14, n) + pop * 10 : 18;
      g.save(); g.translate(cx, 150); text(String(n), 0, 0, Math.round(big), col, al); g.restore();
      text(n === 1 ? 'HIT' : 'HITS', cx + (left ? 1 : -1) * (String(n).length * big + 8), 150, 10, col, al);
      text('COMBO  BEST ' + h.comboBest, cx, 168, 7, '#c9bde8', al);
      if (n > 0) { g.fillStyle = '#1a0c2a'; g.fillRect(left ? cx : cx - 120, 174, 120, 4); g.fillStyle = col; const w = 120 * Math.max(0, h.comboT) / 1.4; g.fillRect(left ? cx : cx - w, 174, w, 4); }
      if (h.comboMsgT > 0 && Math.floor(t * 10) % 3) text(h.comboMsg, cx, 196, 11, '#9dff7a', al);
    }
    if (h.out) { text(h.continueT > 0 ? 'CONTINUE? ' + Math.ceil(h.continueT) : 'GAME OVER', tx + 120, 72, 11, '#ff6a7a'); }
    else if (h.foe && h.foeT > 0) {
      face(h.foe.def.id, tx, 62, 24);
      text(h.foe.def.name, tx + 32, 78, 9, '#ffd0d8', 'left');
      bar(tx + 110, 68, 100, 8, h.foe.hp / h.foe.maxHp, '#ff8a3a', '#401020');
    }
  }
  text('TIME', VW / 2, 22, 10, '#ffe14a');
  text(String(Math.max(0, gm.timer)).padStart(2, '0'), VW / 2, 52, 24, gm.timer <= 10 && Math.floor(t * 4) % 2 ? '#ff4a5a' : '#fff');
  text(gm.room.name, VW / 2, 72, 8, '#c9bde8');
  // boss bar
  const boss = gm.enemies.find((e) => e.def.boss && e.hp > 0);
  if (boss) { text(boss.def.name, VW / 2, VH - 36, 12, '#ff8a3a'); bar(VW / 2 - 200, VH - 28, 400, 12, boss.hp / boss.maxHp, '#ff8a3a', '#401020'); }
  if (gm.goT > 0 && Math.floor(t * 3) % 2) text('GO ▶', VW - 90, VH / 2, 30, '#ffe14a');
  if (gm.bannerT > 0) { const a = Math.min(1, gm.bannerT * 2); g.globalAlpha = a; g.fillStyle = 'rgba(10,4,25,0.6)'; g.fillRect(0, VH / 2 - 40, VW, 64); text(gm.banner, VW / 2, VH / 2 + 2, 24, '#ffe14a'); g.globalAlpha = 1; }
  if (gm.result === 'clear' && gm.resultT > 1.6) {
    g.fillStyle = `rgba(10,4,25,${Math.min(0.8, (gm.resultT - 1.6))})`; g.fillRect(0, 0, VW, VH);
    text('STAGE 1 CLEAR!', VW / 2, 150, 32, '#ffe14a');
    gm.heroes.forEach((h, i) => text(`${h.def.name}  ${String(h.score).padStart(7, '0')}`, VW / 2, 220 + i * 36, 16, i ? '#ff6a7a' : '#5ab4ff'));
    text(`THUGS FLOORED ${gm.stats.kos}   ITEMS ${gm.stats.items}   ROOMS FOUND ${gm.visited.size}/6`, VW / 2, 320, 11, '#e8e0ff');
    text('NEXT: THE RIDE TO RIVERTOWN DOCKS', VW / 2, 390, 14, '#ff9ad0');
    if (gm.resultT > 3.5) text('GET ON YOUR BIKE!  PRESS ATTACK', VW / 2, 450, 12, Math.floor(t * 3) % 2 ? '#ffe14a' : '#8a7aa8');
    if (gm.resultT > 6.6) { g.fillStyle = `rgba(0,0,0,${Math.min(1, (gm.resultT - 6.6) / 1.4)})`; g.fillRect(0, 0, VW, VH); }
  }
  if (gm.result === 'over') {
    g.fillStyle = `rgba(10,4,25,${Math.min(0.8, gm.resultT)})`; g.fillRect(0, 0, VW, VH);
    text('GAME OVER', VW / 2, VH / 2, 36, '#ff4a5a');
    if (gm.resultT > 5) text('PRESS ATTACK', VW / 2, VH / 2 + 60, 12, '#ffe14a');
  }
  if (paused) drawPause();
  // fade
  if (gm.fade > 0) { g.fillStyle = `rgba(0,0,0,${gm.fade})`; g.fillRect(0, 0, VW, VH); }
}

// ---------------- comic-panel story intro (skippable) ----------------
let comicT = 0;
const PANELS: { cap: string; bub?: [string, number, number] }[] = [
  { cap: 'HARLOW CITY, 1987. AFTER DARK, THE GANGS RUN THE SOUTHSIDE.' },
  { cap: 'VICTOR CRANE WANTS THE WHOLE BLOCK. HE IS PAYING THE GANGS TO CLEAR IT.', bub: ['BURN IT ALL DOWN.', 0.34, 0.5] },
  { cap: "TONIGHT THEY HIT DOT'S DINER.", bub: ['SOMEBODY HELP!', 0.66, 0.34] },
  { cap: 'BUT DOT HAS FRIENDS.', bub: ["NOBODY TOUCHES DOT'S!", 0.3, 0.22] },
];
const PANEL_T = 3.6;
function updateComic(devs: Device[], dt: number) {
  comicT += dt;
  const skip = comicT > 0.6 && (tap || devs.some((d) => d.pad.attackP || d.pad.startP || d.pad.jumpP));
  if (skip && comicT < PANELS.length * PANEL_T - 0.4) { comicT = Math.ceil(comicT / PANEL_T) * PANEL_T; sfx.play('select'); }
  if (comicT >= PANELS.length * PANEL_T) startGame();
}
function wrap(s: string, max: number) { const out: string[] = []; let line = ''; for (const w of s.split(' ')) { if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } if (line) out.push(line); return out; }
function drawComic() {
  const img = ART.comic!; g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
  const i = Math.min(PANELS.length - 1, Math.floor(comicT / PANEL_T)), u = (comicT - i * PANEL_T) / PANEL_T;
  const pw = img.width / 2, ph = img.height / 2, sx = (i % 2) * pw, sy = Math.floor(i / 2) * ph;
  // slow push-in on the current panel
  const z = 1 + u * 0.05, cw = pw / z, ch = ph / z, cx = sx + (pw - cw) * 0.5, cy = sy + (ph - ch) * 0.15;
  const sc = Math.max(VW / cw, VH / ch);
  g.globalAlpha = Math.min(1, (comicT - i * PANEL_T) * 3);
  g.drawImage(img, cx, cy, cw, ch, (VW - cw * sc) / 2, (VH - ch * sc) / 2, cw * sc, ch * sc);
  g.globalAlpha = 1;
  const P = PANELS[i];
  const lines = wrap(P.cap, 34); g.fillStyle = '#ffe14a'; g.fillRect(18, 18, 560, 22 + lines.length * 22); g.strokeStyle = '#1a0d2a'; g.lineWidth = 4; g.strokeRect(18, 18, 560, 22 + lines.length * 22);
  lines.forEach((l, k) => text(l, 34, 44 + k * 22, 12, '#1a0d2a', 'left', ''));
  if (P.bub && u > 0.3) {
    const [bt, bx, by] = P.bub; const w = bt.length * 13 + 36, x = VW * bx - w / 2, y = VH * by;
    g.fillStyle = '#fff'; g.strokeStyle = '#1a0d2a'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(x + w / 2, y, w / 2, 30, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(x + w * 0.45, y + 24); g.lineTo(x + w * 0.5, y + 58); g.lineTo(x + w * 0.6, y + 24); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillRect(x + w * 0.45 + 3, y + 18, w * 0.15 - 4, 10);
    text(bt, x + w / 2, y + 6, 13, '#1a0d2a', 'center', '');
  }
  if (comicT > 0.6) text('ATTACK: NEXT', VW - 16, VH - 14, 9, '#fff', 'right');
}

// ---------------- loop ----------------
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
  g.setTransform(K, 0, 0, K, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const devs = scene === 'loading' ? [] : pollInput();
  document.getElementById('touch')!.classList.toggle('inplay', (scene === 'game' || scene === 'ride') && !paused);
  const jb = document.querySelector('[data-btn=jump]'); if (jb) { const lbl = scene === 'ride' ? 'GAS' : 'JUMP'; if (jb.textContent !== lbl) jb.textContent = lbl; }
  if (scene === 'loading') {
    g.fillStyle = '#120820'; g.fillRect(0, 0, VW, VH);
    text('HARLOW HEAT', VW / 2, VH / 2 - 20, 28, '#ff7a20'); bar(VW / 2 - 200, VH / 2 + 10, 400, 10, loadF, '#ffe14a', '#2a1840');
  } else if (scene === 'title') { updateTitle(devs); if (scene === 'title') drawTitle(); }
  else if (scene === 'help') { updateHelp(devs); drawHelp(); }
  else if (scene === 'comic') { updateComic(devs, dt); if (scene === 'comic') drawComic(); }
  else if (scene === 'select') { updateSelect(devs); if (scene === 'select') drawSelect(); }
  else if (scene === 'game' && game) {
    updateGame(devs, dt);
    if (game) { game.draw(g); drawHUD(game); }
  }
  else if (scene === 'ride' && ride) { updateRide(devs, dt); if (ride) drawRide(); }
  if ((scene === 'game' && !game) || (scene === 'ride' && !ride)) scene = 'title';
  tap = null;
  requestAnimationFrame(frame);
}
(window as any).__hh = { ART, testInput, get scene() { return scene; }, set scene(s: any) { scene = s; }, game: null as Game | null, ride: null as Ride | null, startRide: (p: any[]) => startRide(p, null), start: (p: any[]) => { startGame(p); return game; } };
loadAll((f) => (loadF = f)).then(() => { scene = TEST ? 'title' : 'title'; });
requestAnimationFrame(frame);
void touch;
