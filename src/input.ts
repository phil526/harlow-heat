// Input: two keyboard layouts, any number of gamepads, and on-screen touch controls.
// Each "device" produces a Pad state; players are bound to devices.

export interface Pad {
  x: number; y: number;          // -1..1
  attack: boolean; jump: boolean; special: boolean; start: boolean; dash: boolean; taunt: boolean; guard: boolean;
  // edges (pressed this frame)
  attackP: boolean; jumpP: boolean; specialP: boolean; startP: boolean; dashP: boolean; tauntP: boolean; guardP: boolean;
  upP: boolean; downP: boolean; leftP: boolean; rightP: boolean;
}
export const blankPad = (): Pad => ({ x: 0, y: 0, attack: false, jump: false, special: false, start: false, dash: false, taunt: false, guard: false, guardP: false, attackP: false, jumpP: false, specialP: false, startP: false, dashP: false, tauntP: false, upP: false, downP: false, leftP: false, rightP: false });

import { S, KB_DEFAULT, PAD_DEFAULT, Action } from './settings';
const keys = new Set<string>();
// Edge on Xbox: ask for the controller as a real gamepad instead of a mouse cursor (other browsers ignore this)
export const XBOX = /Xbox/i.test(navigator.userAgent);
try { (navigator as any).gamepadInputEmulation = 'gamepad'; } catch { /* not supported */ }
// if Edge still sends the pad as key presses (GamepadA, GamepadDPadUp...), turn them back into a controller
const XKEY: Record<string, number> = { GamepadA: 0, GamepadB: 1, GamepadX: 2, GamepadY: 3, GamepadLeftShoulder: 4, GamepadRightShoulder: 5, GamepadLeftTrigger: 6, GamepadRightTrigger: 7, GamepadView: 8, GamepadMenu: 9, GamepadLeftThumbstickButton: 10, GamepadRightThumbstickButton: 11, GamepadDPadUp: 12, GamepadDPadDown: 13, GamepadDPadLeft: 14, GamepadDPadRight: 15, GamepadLeftThumbstickUp: 12, GamepadLeftThumbstickDown: 13, GamepadLeftThumbstickLeft: 14, GamepadLeftThumbstickRight: 15 };
const xkeys = new Set<string>(); let xkeySeen = false;
const OPP: Record<string, string> = { KeyA: 'KeyD', KeyD: 'KeyA', KeyW: 'KeyS', KeyS: 'KeyW', ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft', ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp' };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.key in XKEY) { e.preventDefault(); xkeys.add(e.key); xkeySeen = true; return; }   // also stops B from going back a page
  if (e.key === 'BrowserBack' || e.code === 'BrowserBack') e.preventDefault();
  // a lost key-up (Alt/Cmd/Ctrl held, a window switch) must not leave a direction held down: pressing a direction drops
  // its opposite, and any Alt/Cmd/Ctrl change clears the held set (Shift stays out of this, it's a game key)
  if (OPP[e.code]) keys.delete(OPP[e.code]);
  if (e.key === 'Alt' || e.key === 'Meta' || e.key === 'Control') { keys.clear(); return; }
  keys.add(e.code);
});
addEventListener('keyup', (e) => { if (e.key in XKEY) { xkeys.delete(e.key); return; } if (e.key === 'Alt' || e.key === 'Meta' || e.key === 'Control') keys.clear(); keys.delete(e.code); });
addEventListener('focus', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) { keys.clear(); xkeys.clear(); } });
addEventListener('blur', () => xkeys.clear());
const xkeyPad = (): Gamepad => {
  const on = new Set([...xkeys].map((k) => XKEY[k]));
  return { index: 7, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: on.has(i), value: on.has(i) ? 1 : 0, touched: false })) } as unknown as Gamepad;
};
// on the console the B button (the browser's back) shouldn't throw you out of the game: keep a spare history entry and
// step back onto it. Only on Xbox, so a PC's back button still leaves the page.
if (XBOX) try {
  history.pushState({ hh: 1 }, '', location.href);
  addEventListener('popstate', () => { try { history.pushState({ hh: 1 }, '', location.href); } catch { /* sandboxed */ } });
} catch { /* sandboxed frame */ }
addEventListener('blur', () => keys.clear());

type Raw = { x: number; y: number; attack: boolean; jump: boolean; special: boolean; start: boolean; dash?: boolean; taunt?: boolean; guard?: boolean };
const K = (c: string) => keys.has(c);
// keyboard: the remappable key for each action (Settings), plus the old spare keys while that action is still on its default
const KB_ALT: Record<'kbA' | 'kbB', Record<Action, string[]>> = {
  kbA: { attack: ['KeyF'], jump: ['KeyG'], special: ['KeyH'], dash: ['KeyU', 'KeyE'], taunt: ['KeyT'], start: ['Escape', 'KeyP'] },
  kbB: { attack: ['Numpad1', 'KeyZ'], jump: ['Numpad2', 'KeyX'], special: ['Numpad3', 'KeyC'], dash: ['KeyV', 'Numpad0'], taunt: ['Numpad4'], start: ['NumpadEnter'] },
};
const KA = (kb: 'kbA' | 'kbB', a: Action) => K(S.kb[kb][a]) || (S.kb[kb][a] === KB_DEFAULT[kb][a] && KB_ALT[kb][a].some(K));
const KB_A: () => Raw = () => ({
  x: (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), y: (K('KeyS') ? 1 : 0) - (K('KeyW') ? 1 : 0),
  attack: KA('kbA', 'attack'), jump: KA('kbA', 'jump'), special: KA('kbA', 'special'), dash: KA('kbA', 'dash'), taunt: KA('kbA', 'taunt'), start: KA('kbA', 'start'), guard: K('KeyI'),
});
const KB_B: () => Raw = () => ({
  x: (K('ArrowRight') ? 1 : 0) - (K('ArrowLeft') ? 1 : 0), y: (K('ArrowDown') ? 1 : 0) - (K('ArrowUp') ? 1 : 0),
  attack: KA('kbB', 'attack'), jump: KA('kbB', 'jump'), special: KA('kbB', 'special'), dash: KA('kbB', 'dash'), taunt: KA('kbB', 'taunt'), start: KA('kbB', 'start'), guard: K('Numpad5'),
});
// for the remap screen: the last key / pad button pressed
export let lastKey = ''; export let lastBtn = -1; const prevBtn: Record<number, boolean[]> = {};
addEventListener('keydown', (e) => { lastKey = e.code; });
export function clearLast() { lastKey = ''; lastBtn = -1; }
export function keyName(c: string) { return c.replace(/^Key/, '').replace(/^Digit/, '').replace('Left', ' L').replace('Right', ' R').replace('Numpad', 'NUM ').replace('Comma', ',').replace('Period', '.').replace('Slash', '/').replace('Space', 'SPACE').toUpperCase(); }

// ---- touch ----
export const touch = { active: false, x: 0, y: 0, attack: false, jump: false, special: false, start: false, dash: false, taunt: false };
let touchRoot: HTMLElement | null = null;
// show the joystick or the D-pad, as chosen in the settings
export function applyDpad() { touchRoot?.classList.toggle('dp', !!S.dpad); }
export function initTouch(root: HTMLElement) {
  touchRoot = root; applyDpad();
  const zone = root.querySelector('.zone') as HTMLElement;
  const stick = root.querySelector('.stick') as HTMLElement;
  const knob = root.querySelector('.knob') as HTMLElement;
  let stickId = -1, ox = 0, oy = 0;
  const R = 62;                       // stick radius in CSS px
  const show = () => { if (!touch.active) { touch.active = true; root.hidden = false; } };
  addEventListener('touchstart', show, { passive: true });
  // floating stick: it appears under the thumb wherever it lands on the left of the screen,
  // reads as true analogue with a small radial dead zone, reaches full speed well before the rim,
  // and drags its centre along when the thumb goes past the rim so turning round is instant
  // D-pad mode (settings): a fixed, see-through cross at bottom left; the thumb's angle from its centre gives 8 digital directions
  const dpad = root.querySelector('.dpad') as HTMLElement, arms = dpad ? Array.from(dpad.querySelectorAll('i')) as HTMLElement[] : [];
  const setDpad = (t: Touch) => {
    const r = dpad.getBoundingClientRect(), dx = t.clientX - (r.left + r.width / 2), dy = t.clientY - (r.top + r.height / 2);
    let x = 0, y = 0;
    if (Math.hypot(dx, dy) > r.width * 0.12) { const s = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)); x = Math.round(Math.cos(s * Math.PI / 4)); y = Math.round(Math.sin(s * Math.PI / 4)); }
    touch.x = x; touch.y = y; showArms(x, y);
  };
  const showArms = (x: number, y: number) => { for (const a of arms) a.classList.toggle('on', (a.className.startsWith('u') && y < 0) || (a.className.startsWith('d') && y > 0) || (a.className.startsWith('l') && x < 0) || (a.className.startsWith('r') && x > 0)); };
  const setStick = (t: Touch) => {
    if (S.dpad && dpad) { setDpad(t); return; }
    let dx = t.clientX - ox, dy = t.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { ox = t.clientX - dx / d * R; oy = t.clientY - dy / d * R; dx = dx / d * R; dy = dy / d * R; placeStick(); }
    const m = Math.hypot(dx, dy) / R, dead = 0.14;
    if (m < dead) { touch.x = touch.y = 0; }
    else { const k = Math.min(1, (m - dead) / 0.5) / m; touch.x = (dx / R) * k; touch.y = (dy / R) * k; }
    knob.style.transform = `translate(${dx * 0.62}px, ${dy * 0.62}px)`;
  };
  const placeStick = () => { const r = stick.getBoundingClientRect(); stick.style.left = (ox - r.width / 2) + 'px'; stick.style.top = (oy - r.height / 2) + 'px'; stick.style.bottom = 'auto'; };
  zone.addEventListener('touchstart', (e) => {
    e.preventDefault(); if (stickId >= 0) return;
    const t = e.changedTouches[0]; stickId = t.identifier; ox = t.clientX; oy = t.clientY;
    if (!S.dpad) { placeStick(); stick.style.opacity = '1'; } setStick(t);
  }, { passive: false });
  addEventListener('touchmove', (e) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) setStick(t); }, { passive: true });
  const endStick = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) { stickId = -1; touch.x = touch.y = 0; showArms(0, 0); knob.style.transform = ''; stick.style.left = ''; stick.style.top = ''; stick.style.bottom = ''; stick.style.opacity = ''; } };
  addEventListener('touchend', endStick); addEventListener('touchcancel', endStick);
  root.querySelectorAll<HTMLElement>('[data-btn]').forEach((b) => {
    const k = b.dataset.btn as 'attack' | 'jump' | 'special' | 'start' | 'dash' | 'taunt';
    const on = (e: Event) => { e.preventDefault(); touch[k] = true; b.classList.add('on'); };
    const off = (e: Event) => { e.preventDefault(); touch[k] = false; b.classList.remove('on'); };
    b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off, { passive: false }); b.addEventListener('touchcancel', off, { passive: false });
    b.addEventListener('mousedown', on); b.addEventListener('mouseup', off); b.addEventListener('mouseleave', off);
  });
}

// ---- gamepads ----
function padRaw(gp: Gamepad): Raw {
  const b = (i: number) => !!gp.buttons[i]?.pressed;
  let x = gp.axes[0] || 0, y = gp.axes[1] || 0;
  const m = Math.hypot(x, y), dead = 0.18;
  if (m < dead) { x = y = 0; } else { const k = Math.min(1, (m - dead) / 0.55) / m; x *= k; y *= k; }
  if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
  const pv = prevBtn[gp.index] ||= []; for (let i = 0; i < Math.min(16, gp.buttons.length); i++) { const on = !!gp.buttons[i]?.pressed; if (on && !pv[i] && i < 12) lastBtn = i; pv[i] = on; }
  // remappable buttons; the spare buttons still work while an action is on its default
  const P = (a: Action, alt: number[]) => b(S.pad[a]) || (S.pad[a] === PAD_DEFAULT[a] && alt.some(b));
  return { x, y, attack: P('attack', [3]), jump: P('jump', []), special: P('special', [7]), dash: P('dash', [6, 10]), taunt: P('taunt', []), start: P('start', []), guard: b(5) && S.pad.special !== 5 && S.pad.attack !== 5 && S.pad.jump !== 5 && S.pad.dash !== 5 && S.pad.taunt !== 5 };
}

// ---- devices ----
export interface Device { id: string; name: string; raw: Raw; prev: Raw; pad: Pad }
const devices = new Map<string, Device>();
const emptyRaw = (): Raw => ({ x: 0, y: 0, attack: false, jump: false, special: false, start: false });
function dev(id: string, name: string): Device {
  let d = devices.get(id);
  if (!d) { d = { id, name, raw: emptyRaw(), prev: emptyRaw(), pad: blankPad() }; devices.set(id, d); }
  return d;
}
export const testInput: Record<string, Partial<Raw>> = {};

export function pollInput(): Device[] {
  const list: [string, string, Raw][] = [['kbA', 'Keyboard (WASD)', KB_A()], ['kbB', 'Keyboard (arrows)', KB_B()]];
  if (touch.active) list.push(['touch', 'Touch', { x: touch.x, y: touch.y, attack: touch.attack, jump: touch.jump, special: touch.special, dash: touch.dash, taunt: touch.taunt, start: touch.start }]);
  const gps = navigator.getGamepads ? ((globalThis as typeof globalThis & { TrocaderoPad?: { read(): ReturnType<Navigator['getGamepads']> } }).TrocaderoPad?.read() ?? navigator.getGamepads()) : [];
  for (const gp of gps) if (gp && gp.connected) list.push(['gp' + gp.index, 'Controller ' + (gp.index + 1), padRaw(gp)]);
  if (xkeySeen) list.push(['gp7', 'Controller', padRaw(xkeyPad())]);
  for (const id in testInput) list.push([id, id, { ...emptyRaw(), ...testInput[id] }]);
  const out: Device[] = [];
  for (const [id, name, raw] of list) {
    const d = dev(id, name);
    d.prev = d.raw; d.raw = raw;
    const p = d.pad, pr = d.prev;
    p.x = raw.x; p.y = raw.y; p.attack = raw.attack; p.jump = raw.jump; p.special = raw.special; p.start = raw.start; p.dash = !!raw.dash; p.taunt = !!raw.taunt; p.guard = !!raw.guard;
    p.attackP = raw.attack && !pr.attack; p.jumpP = raw.jump && !pr.jump; p.specialP = raw.special && !pr.special; p.startP = raw.start && !pr.start; p.dashP = !!raw.dash && !pr.dash; p.tauntP = !!raw.taunt && !pr.taunt; p.guardP = !!raw.guard && !pr.guard;
    p.upP = raw.y < -0.5 && !(pr.y < -0.5); p.downP = raw.y > 0.5 && !(pr.y > 0.5);
    p.leftP = raw.x < -0.5 && !(pr.x < -0.5); p.rightP = raw.x > 0.5 && !(pr.x > 0.5);
    out.push(d);
  }
  return out;
}
export const getDevice = (id: string) => devices.get(id);
export function rumble(id: string, strong = 0.6, ms = 120) {
  if (!id.startsWith('gp')) return;
  const gp = ((globalThis as typeof globalThis & { TrocaderoPad?: { read(): ReturnType<Navigator['getGamepads']> } }).TrocaderoPad?.read() ?? navigator.getGamepads())[+id.slice(2)] as any;
  try { gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }); } catch { /* not supported */ }
}
