// Input: two keyboard layouts, any number of gamepads, and on-screen touch controls.
// Each "device" produces a Pad state; players are bound to devices.

export interface Pad {
  x: number; y: number;          // -1..1
  attack: boolean; jump: boolean; special: boolean; start: boolean; dash: boolean;
  // edges (pressed this frame)
  attackP: boolean; jumpP: boolean; specialP: boolean; startP: boolean; dashP: boolean;
  upP: boolean; downP: boolean; leftP: boolean; rightP: boolean;
}
export const blankPad = (): Pad => ({ x: 0, y: 0, attack: false, jump: false, special: false, start: false, dash: false, attackP: false, jumpP: false, specialP: false, startP: false, dashP: false, upP: false, downP: false, leftP: false, rightP: false });

const keys = new Set<string>();
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

type Raw = { x: number; y: number; attack: boolean; jump: boolean; special: boolean; start: boolean; dash?: boolean };
const K = (c: string) => keys.has(c);
const KB_A: () => Raw = () => ({
  x: (K('KeyD') ? 1 : 0) - (K('KeyA') ? 1 : 0), y: (K('KeyS') ? 1 : 0) - (K('KeyW') ? 1 : 0),
  attack: K('KeyJ') || K('KeyF'), jump: K('KeyK') || K('KeyG'), special: K('KeyL') || K('KeyH'), dash: K('ShiftLeft') || K('KeyU') || K('KeyE'), start: K('Space') || K('Escape') || K('KeyP'),
});
const KB_B: () => Raw = () => ({
  x: (K('ArrowRight') ? 1 : 0) - (K('ArrowLeft') ? 1 : 0), y: (K('ArrowDown') ? 1 : 0) - (K('ArrowUp') ? 1 : 0),
  attack: K('Comma') || K('Numpad1') || K('KeyZ'), jump: K('Period') || K('Numpad2') || K('KeyX'), special: K('Slash') || K('Numpad3') || K('KeyC'), dash: K('ShiftRight') || K('KeyV') || K('Numpad0'),
  start: K('Enter') || K('NumpadEnter'),
});

// ---- touch ----
export const touch = { active: false, x: 0, y: 0, attack: false, jump: false, special: false, start: false, dash: false };
export function initTouch(root: HTMLElement) {
  const stick = root.querySelector('.stick') as HTMLElement;
  const knob = root.querySelector('.knob') as HTMLElement;
  let stickId = -1;
  const show = () => { if (!touch.active) { touch.active = true; root.hidden = false; } };
  addEventListener('touchstart', show, { passive: true });
  const setStick = (t: Touch) => {
    const r = stick.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    touch.x = Math.abs(dx) > 0.3 ? dx : 0; touch.y = Math.abs(dy) > 0.3 ? dy : 0;
    knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
  };
  stick.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; stickId = t.identifier; setStick(t); }, { passive: false });
  addEventListener('touchmove', (e) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) setStick(t); }, { passive: true });
  const endStick = (e: TouchEvent) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === stickId) { stickId = -1; touch.x = touch.y = 0; knob.style.transform = ''; } };
  addEventListener('touchend', endStick); addEventListener('touchcancel', endStick);
  root.querySelectorAll<HTMLElement>('[data-btn]').forEach((b) => {
    const k = b.dataset.btn as 'attack' | 'jump' | 'special' | 'start' | 'dash';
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
  if (Math.abs(x) < 0.35) x = 0; if (Math.abs(y) < 0.35) y = 0;
  if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
  return { x: Math.sign(x) * Math.min(1, Math.abs(x) * 1.3), y: Math.sign(y) * Math.min(1, Math.abs(y) * 1.3),
    attack: b(2) || b(3), jump: b(0), special: b(1) || b(5) || b(7), dash: b(4) || b(6) || b(10), start: b(9) };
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
  if (touch.active) list.push(['touch', 'Touch', { x: touch.x, y: touch.y, attack: touch.attack, jump: touch.jump, special: touch.special, dash: touch.dash, start: touch.start }]);
  const gps = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of gps) if (gp && gp.connected) list.push(['gp' + gp.index, 'Controller ' + (gp.index + 1), padRaw(gp)]);
  for (const id in testInput) list.push([id, id, { ...emptyRaw(), ...testInput[id] }]);
  const out: Device[] = [];
  for (const [id, name, raw] of list) {
    const d = dev(id, name);
    d.prev = d.raw; d.raw = raw;
    const p = d.pad, pr = d.prev;
    p.x = raw.x; p.y = raw.y; p.attack = raw.attack; p.jump = raw.jump; p.special = raw.special; p.start = raw.start; p.dash = !!raw.dash;
    p.attackP = raw.attack && !pr.attack; p.jumpP = raw.jump && !pr.jump; p.specialP = raw.special && !pr.special; p.startP = raw.start && !pr.start; p.dashP = !!raw.dash && !pr.dash;
    p.upP = raw.y < -0.5 && !(pr.y < -0.5); p.downP = raw.y > 0.5 && !(pr.y > 0.5);
    p.leftP = raw.x < -0.5 && !(pr.x < -0.5); p.rightP = raw.x > 0.5 && !(pr.x > 0.5);
    out.push(d);
  }
  return out;
}
export const getDevice = (id: string) => devices.get(id);
export function rumble(id: string, strong = 0.6, ms = 120) {
  if (!id.startsWith('gp')) return;
  const gp = navigator.getGamepads()[+id.slice(2)] as any;
  try { gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }); } catch { /* not supported */ }
}
