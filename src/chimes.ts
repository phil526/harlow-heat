// PALAX's menu sounds (src/audio/sounds.ts in phil526/palax), made the same way here so the two games sound alike:
// 'menu' = the soft tick when you move between choices, 'select' = the three-bell confirm chime.
import { Buf, SR, amp, decay, fade, filt, fm, mix, noise, norm, osc, pluck, rng } from './palaxdsp';

const done = (x: Buf, peak = 0.9, tail = 0.03): Buf => fade(norm(filt(x, 'hp', 24), peak), 0.001, tail);
const bellNote = (d: number, f: number, tau: number): Buf => amp(mix([fm(d, f, 3.5, decay(tau * 0.5)), 0.7], [osc(d, f), 0.5], [osc(d, f * 2.01), 0.15]), pluck(0.002, tau));
const menu = (seed: number) => { const r = rng(seed); return done(mix([amp(osc(0.05, 900), decay(0.012)), 1], [amp(filt(noise(0.02, r), 'hp', 3000), decay(0.002)), 0.3]), 0.45, 0.004); };
const select = () => done(mix([bellNote(1.0, 1319, 0.3), 1], [bellNote(0.95, 1976, 0.34), 0.8, 0.085], [bellNote(0.8, 2637, 0.22), 0.3, 0.17]), 0.55, 0.15);

export const CHIMES: Record<string, () => Buf> = { menuMove: () => menu(7), menuOk: select };
export { SR };
