// Player settings and the high-score table, kept in this browser's localStorage (falls back to memory when blocked).
export const DIFFS = ['EASY', 'NORMAL', 'HARD'] as const;
// per difficulty: enemy health, enemy damage, enemy aggression, starting lives, continues (-1 = unlimited)
export const DIFF_K = [
  { hp: 0.75, dmg: 0.6, aggr: 0.8, lives: 5, cont: -1 },
  { hp: 1, dmg: 1, aggr: 1, lives: 3, cont: 5 },
  { hp: 1.3, dmg: 1.35, aggr: 1.2, lives: 2, cont: 2 },
];
export const ACTIONS = ['attack', 'jump', 'special', 'dash', 'taunt', 'start'] as const;
export type Action = typeof ACTIONS[number];
export const KB_DEFAULT: Record<'kbA' | 'kbB', Record<Action, string>> = {
  kbA: { attack: 'KeyJ', jump: 'KeyK', special: 'KeyL', dash: 'ShiftLeft', taunt: 'KeyO', start: 'Space' },
  kbB: { attack: 'Comma', jump: 'Period', special: 'Slash', dash: 'ShiftRight', taunt: 'Semicolon', start: 'Enter' },
};
export const PAD_DEFAULT: Record<Action, number> = { attack: 2, jump: 0, special: 1, dash: 4, taunt: 8, start: 9 };

export interface Score { name: string; score: number; rank: string; hero: string }
const DEF = {
  diff: 1, music: 0.7, sfx: 0.8, voice: 1, shake: true, hints: true, hintsSeen: false, dpad: false,
  kb: JSON.parse(JSON.stringify(KB_DEFAULT)) as typeof KB_DEFAULT, pad: { ...PAD_DEFAULT } as Record<Action, number>,
};
export type Settings = typeof DEF;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: keep in memory */ } };

export const S: Settings = (() => {
  const s = JSON.parse(JSON.stringify(DEF)) as Settings;
  try { const j = JSON.parse(read('hh_settings') || '{}'); Object.assign(s, j); s.kb = { kbA: { ...DEF.kb.kbA, ...(j.kb?.kbA || {}) }, kbB: { ...DEF.kb.kbB, ...(j.kb?.kbB || {}) } }; s.pad = { ...DEF.pad, ...(j.pad || {}) }; } catch { /* corrupt: defaults */ }
  return s;
})();
export function saveSettings() { write('hh_settings', JSON.stringify(S)); }
export function resetControls() { S.kb = JSON.parse(JSON.stringify(KB_DEFAULT)); S.pad = { ...PAD_DEFAULT }; saveSettings(); }
export const diffK = () => DIFF_K[S.diff] || DIFF_K[1];

const SEED: Score[] = [
  { name: 'DOT', score: 90000, rank: 'S', hero: 'kat' }, { name: 'KAT', score: 70000, rank: 'A', hero: 'kat' },
  { name: 'BRK', score: 55000, rank: 'B', hero: 'brick' }, { name: 'RIV', score: 40000, rank: 'C', hero: 'brick' }, { name: 'ZZZ', score: 20000, rank: 'D', hero: 'kat' },
];
export function scores(): Score[] { try { const j = JSON.parse(read('hh_scores') || 'null'); if (Array.isArray(j) && j.length) return j; } catch { /* fall through */ } return SEED.slice(); }
export function qualifies(n: number) { const s = scores(); return s.length < 5 || n > s[s.length - 1].score; }
export function addScore(e: Score) { const s = scores(); s.push(e); s.sort((a, b) => b.score - a.score); const top = s.slice(0, 5); write('hh_scores', JSON.stringify(top)); return top.indexOf(e); }
