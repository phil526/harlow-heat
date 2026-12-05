import { CHIMES, SR as CHIME_SR } from './chimes';
const chimeBufs: Record<string, AudioBuffer> = {};
import REC from './recorded.json';
// All sound is synthesised with Web Audio: punchy hits, whooshes and an 80s street-funk loop.
let ac: AudioContext | null = null; let master: GainNode; let sfxBus: GainNode; let musBus: GainNode;
let noiseBuf: AudioBuffer;
export const vol = { sfx: 0.8, music: 0.45, vo: 1, voices: true, recorded: true };

export function unlock() {
  if (!ac) {
    const C = (window.AudioContext || (window as any).webkitAudioContext); if (!C) return;
    ac = new C(); master = ac.createGain(); master.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
    musBus = ac.createGain(); musBus.gain.value = vol.music; musBus.connect(master);
    voBus = ac.createGain(); voBus.gain.value = Math.min(1, vol.sfx * 1.2) * vol.vo; voBus.connect(master);
    loadRecorded();
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  if (musEl && musEl.paused && playing) musEl.play().catch(() => { /* still locked */ });
}
['pointerdown', 'keydown', 'touchend'].forEach((ev) => addEventListener(ev, unlock, { passive: true }));
export function setVolumes(s: number, m: number, v = 1) { vol.sfx = s; vol.music = m; vol.vo = v; if (ac) { sfxBus.gain.value = s; musBus.gain.value = m; voBus.gain.value = Math.min(1, s * 1.2) * v; } if (musEl) musEl.volume = Math.min(1, m * 1.6); }

function env(g: GainNode, t: number, a: number, peak: number, dcy: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy); }
function noise(t: number, dur: number, f: number, q: number, peak: number, type: BiquadFilterType = 'bandpass', bus = sfxBus, fEnd?: number) {
  const s = ac!.createBufferSource(); s.buffer = noiseBuf; const fl = ac!.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur); fl.Q.value = q;
  const g = ac!.createGain(); env(g, t, 0.003, peak, dur); s.connect(fl); fl.connect(g); g.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tone(t: number, dur: number, f0: number, f1: number, peak: number, type: OscillatorType = 'sine', bus = sfxBus) {
  const o = ac!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ac!.createGain(); env(g, t, 0.004, peak, dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}

// ---- recorded sounds (Higgsfield): audio/sfx/*.mp3 and audio/vo/*.mp3 next to the page; synth is the fallback ----
const bufs: Record<string, AudioBuffer[]> = {}; let recLoading = false;
const recBase = (() => { const b = (window as any).__AUDIO_BASE || 'audio/'; try { return new URL(b, document.baseURI).href; } catch { return b; } })();
function loadRecorded() {
  if (recLoading || !ac) return; recLoading = true;
  for (const [name, files] of Object.entries((REC as any).sfx as Record<string, string[]>)) {
    files.forEach((f, i) => fetch(recBase + f).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((b) => ac!.decodeAudioData(b)).then((buf) => { (bufs[name] ||= [])[i] = buf; }).catch(() => { /* keep the synth */ }));
  }
}
let lastVoice: AudioBufferSourceNode | null = null; let lastVoiceT = 0;
function playBuf(name: string, gain = 1, voice = false) {
  const list = (bufs[name] || []).filter(Boolean); if (!list.length) return false;
  const buf = list[Math.floor(Math.random() * list.length)];
  const s = ac!.createBufferSource(); s.buffer = buf; s.playbackRate.value = voice ? 1 : 0.94 + Math.random() * 0.12;
  const g = ac!.createGain(); g.gain.value = gain; s.connect(g); g.connect(voice ? voBus : sfxBus); s.start();
  if (voice) { if (lastVoice) { try { lastVoice.stop(); } catch { /* */ } } lastVoice = s; lastVoiceT = ac!.currentTime; }
  return true;
}
let voBus: GainNode;
/** a voice line (shout, taunt, announcer). Lower-priority lines are skipped while another line is still playing. */
export function say(name: string, priority = 1) {
  if (!ac || ac.state !== 'running' || !vol.voices) return;
  if (lastVoice && ac.currentTime - lastVoiceT < 0.5 && priority < 2) return;
  playBuf(name, 1, true);
}
/** an over-the-top arcade KO scream: always plays, on top of other voices, never cut off by them */
export function scream(name: string) {
  if (!ac || ac.state !== 'running' || !vol.voices) return;
  if (!playBuf(name + '_scream', 1.15) && !playBuf(name, 1.1)) play('ko');
}
const SFX_GAIN: Record<string, number> = { hit: 0.9, hitHeavy: 1, swing: 0.55, thud: 0.8, slam: 1, wood: 0.8, crash: 0.85, door: 0.9, grab: 0.7, dash: 0.6, special: 0.8, rev: 0.7, pickup: 0.7, eat: 0.8, glass: 0.9, bikecrash: 0.9, pipe: 0.9, knife: 0.8, bin: 0.8 };
/** a blow landing: each kind has its own weight, layered with a slap, and a slightly different pitch every time */
export function hit(style: string, heavy: boolean) {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime, r = () => 0.94 + Math.random() * 0.12;
  const rec = (n: string, rate: number, gain: number) => { if (!vol.recorded) return false; const list = (bufs[n] || []).filter(Boolean); if (!list.length) return false; const s = ac!.createBufferSource(); s.buffer = list[Math.floor(Math.random() * list.length)]; s.playbackRate.value = rate; const g = ac!.createGain(); g.gain.value = gain; s.connect(g); g.connect(sfxBus); s.start(); return true; };
  if (style === 'jab') { if (!rec('hit', 1.12 * r(), 0.85)) tone(t, 0.08, 190, 70, 0.6); noise(t, 0.035, 3200, 1.4, 0.35); }
  else if (style === 'kick') { if (!rec('hit', 0.86 * r(), 0.95)) tone(t, 0.1, 150, 55, 0.7); tone(t, 0.12, 110, 45, 0.45); noise(t, 0.05, 1400, 1.2, 0.3); }
  else if (style === 'enemy') { if (!rec(heavy ? 'hitHeavy' : 'hit', 0.95 * r(), heavy ? 1 : 0.9)) tone(t, 0.1, 150, 50, 0.7); }
  else { if (!rec('hitHeavy', 0.92 * r(), 1)) tone(t, 0.16, 130, 40, 0.9); tone(t, 0.2, 95, 32, 0.75); noise(t, 0.06, 2600, 1.2, 0.4); }
  if (heavy && style !== 'enemy') noise(t + 0.01, 0.14, 500, 0.7, 0.35, 'lowpass');
}
export function play(name: string) {
  if (!ac || ac.state !== 'running') return;
  // menu tick and confirm chime: the same sounds as PALAX's menus, made in code
  if (CHIMES[name]) {
    let b = chimeBufs[name];
    if (!b) { const d = CHIMES[name](); b = chimeBufs[name] = ac.createBuffer(1, d.length, CHIME_SR); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); }
    const s = ac.createBufferSource(); s.buffer = b; const g = ac.createGain(); g.gain.value = name === 'menuOk' ? 0.64 : 0.7; // chime a little quieter (5 Dec) s.connect(g); g.connect(sfxBus); s.start(); return;
  }
  if (vol.recorded && playBuf(name, SFX_GAIN[name] ?? 0.8)) return;
  const t = ac.currentTime;
  switch (name) {
    case 'hit': tone(t, 0.09, 160, 60, 0.7); noise(t, 0.07, 1800, 0.9, 0.5); break;
    case 'hitHeavy': tone(t, 0.16, 130, 40, 0.9); noise(t, 0.12, 900, 0.7, 0.7); noise(t, 0.05, 4000, 1, 0.3); break;
    case 'swing': noise(t, 0.12, 900, 1.5, 0.18, 'bandpass', sfxBus, 2600); break;
    case 'dash': noise(t, 0.25, 500, 1.2, 0.2, 'bandpass', sfxBus, 2000); break;
    case 'jump': tone(t, 0.12, 220, 420, 0.15, 'triangle'); break;
    case 'thud': tone(t, 0.18, 90, 35, 0.8); noise(t, 0.12, 300, 0.8, 0.4, 'lowpass'); break;
    case 'slam': tone(t, 0.3, 80, 28, 1); noise(t, 0.25, 400, 0.6, 0.7, 'lowpass'); break;
    case 'grab': noise(t, 0.06, 1200, 2, 0.25); break;
    case 'throw': noise(t, 0.3, 400, 1, 0.3, 'bandpass', sfxBus, 1800); tone(t, 0.2, 200, 90, 0.2, 'square'); break;
    case 'wood': noise(t, 0.08, 700, 3, 0.5); tone(t, 0.06, 300, 180, 0.2, 'square'); break;
    case 'crash': noise(t, 0.35, 1500, 0.5, 0.6); noise(t + 0.05, 0.25, 3500, 1, 0.3); break;
    case 'pickup': [660, 880, 1320].forEach((f, i) => tone(t + i * 0.06, 0.12, f, f, 0.25, 'square')); break;
    case 'special': tone(t, 0.5, 120, 600, 0.3, 'sawtooth'); noise(t, 0.5, 600, 1, 0.3, 'bandpass', sfxBus, 3000); break;
    case 'door': tone(t, 0.12, 300, 200, 0.2, 'square'); noise(t, 0.15, 500, 2, 0.2); break;
    case 'climb': noise(t, 0.05, 2500, 4, 0.2); break;
    case 'go': [523, 659, 784].forEach((f, i) => tone(t + i * 0.09, 0.14, f, f, 0.22, 'square')); break;
    case 'beep': tone(t, 0.1, 880, 880, 0.2, 'square'); break;
    case 'boss': [110, 104, 98].forEach((f, i) => tone(t + i * 0.25, 0.4, f, f * 0.98, 0.35, 'sawtooth')); break;
    case 'growl': tone(t, 0.35, 90, 70, 0.3, 'sawtooth'); break;
    case 'rev': tone(t, 0.9, 60, 180, 0.35, 'sawtooth'); tone(t + 0.5, 0.7, 120, 90, 0.25, 'sawtooth'); noise(t, 0.9, 300, 1, 0.3, 'lowpass'); break;
    case 'ko': tone(t, 0.8, 300, 60, 0.4, 'sawtooth'); noise(t, 0.6, 800, 0.6, 0.4); break;
    case 'block': tone(t, 0.07, 520, 380, 0.35, 'square'); noise(t, 0.06, 3200, 3, 0.35); break;
    // a pane of glass bursting: a bright crack, a hiss of breaking glass, then shards tinkling down
    case 'shatter': noise(t, 0.08, 5200, 0.8, 1, 'highpass'); noise(t, 0.55, 3600, 1.2, 0.6, 'bandpass', sfxBus, 7000); noise(t + 0.03, 0.3, 1800, 0.9, 0.35);
      for (let i = 0; i < 18; i++) { const f = 2600 + Math.random() * 5200, d = 0.04 + Math.random() * 0.9; tone(t + d, 0.05 + Math.random() * 0.09, f, f * 0.97, 0.1 - d * 0.06, 'sine'); } break;
    case 'glass': noise(t, 0.3, 4200, 1, 0.5, 'bandpass', sfxBus, 7000); for (let i = 0; i < 8; i++) { const f = 2800 + Math.random() * 4500; tone(t + Math.random() * 0.4, 0.06, f, f * 0.97, 0.08, 'sine'); } break;
    case 'skid': noise(t, 0.45, 2400, 4, 0.35, 'bandpass', sfxBus, 900); break;
    case 'bell': [0, 0.18].forEach((d) => tone(t + d, 0.14, 960, 940, 0.2, 'square')); break;
    case 'thunder': noise(t, 1.6, 220, 0.7, 0.9, 'lowpass', sfxBus, 60); noise(t, 0.2, 1800, 0.6, 0.4, 'lowpass'); break;
    case 'whoosh': noise(t, 0.35, 600, 1.2, 0.35, 'bandpass', sfxBus, 2400); break;
    case 'cheer': for (let i = 0; i < 6; i++) noise(t + i * 0.05, 0.9, 900 + i * 220, 2, 0.12); break;
    case 'select': tone(t, 0.07, 990, 990, 0.18, 'square'); break;
    case 'chirp': tone(t, 0.07, 3200, 4200, 0.07, 'sine'); tone(t + 0.09, 0.07, 3400, 4600, 0.07, 'sine'); tone(t + 0.2, 0.1, 4000, 3000, 0.06, 'sine'); break;
    case 'rip': noise(t, 0.5, 1200, 0.8, 0.5, 'bandpass', sfxBus, 4200); noise(t + 0.1, 0.35, 2600, 1.2, 0.3, 'highpass'); break;
    case 'chain': for (let i = 0; i < 3; i++) { tone(t + i * 0.07, 0.05, 2400 + i * 300, 2100, 0.08, 'square'); noise(t + i * 0.07, 0.04, 5000, 2, 0.12, 'highpass'); } break;
    case 'drum': tone(t, 0.7, 70, 34, 1); noise(t, 0.4, 260, 0.5, 0.8, 'lowpass'); tone(t + 0.02, 0.3, 160, 60, 0.5, 'triangle'); break;
    case 'whistle': tone(t, 0.16, 2300, 2700, 0.16, 'sine'); tone(t + 0.2, 0.38, 2700, 2100, 0.16, 'sine'); break;
    case 'clang': [180, 291, 452, 733].forEach((f, i) => tone(t, 0.5 - i * 0.08, f, f * 0.98, 0.22 - i * 0.04, i % 2 ? 'square' : 'triangle')); noise(t, 0.06, 3000, 1.2, 0.5); break;
    case 'confirm': [523, 784, 1046].forEach((f, i) => tone(t + i * 0.05, 0.12, f, f, 0.22, 'square')); break;
  }
}

// ---- music: simple step sequencer ----
let musTimer = 0; let step = 0; let nextT = 0; let playing = '';
const BPM = 112;
const SONGS: Record<string, { bass: (number | 0)[]; chords: number[][]; lead?: (number | 0)[]; bpm?: number }> = {
  ride: {
    bpm: 138,
    bass: [33, 33, 45, 33, 33, 45, 33, 45, 36, 36, 48, 36, 36, 48, 38, 40, 41, 41, 53, 41, 41, 53, 41, 53, 40, 40, 52, 40, 43, 42, 41, 40],
    chords: [[57, 60, 64], [60, 64, 67], [53, 57, 60], [52, 56, 59]],
    lead: [69, 0, 72, 0, 76, 0, 74, 72, 0, 72, 74, 0, 76, 0, 79, 0, 77, 0, 76, 0, 74, 0, 72, 0, 71, 0, 72, 74, 76, 0, 0, 0],
  },
  street: {
    bass: [40, 0, 40, 52, 0, 40, 50, 0, 43, 0, 43, 55, 0, 43, 45, 47, 38, 0, 38, 50, 0, 38, 48, 0, 40, 0, 40, 52, 47, 45, 43, 40],
    chords: [[64, 67, 71], [62, 67, 71], [62, 65, 69], [64, 67, 71]],
    lead: [76, 0, 0, 74, 0, 71, 0, 0, 74, 0, 76, 0, 79, 0, 0, 0, 74, 0, 0, 72, 0, 69, 0, 0, 71, 0, 72, 71, 69, 0, 67, 0],
  },
  boss: {
    bass: [33, 33, 45, 33, 33, 44, 33, 43, 33, 33, 45, 33, 36, 35, 34, 33, 33, 33, 45, 33, 33, 44, 33, 43, 38, 38, 50, 38, 40, 39, 38, 37],
    chords: [[57, 60, 64], [57, 60, 63], [62, 65, 69], [64, 68, 71]],
  },
  title: {
    bass: [40, 0, 0, 40, 0, 0, 47, 0, 45, 0, 0, 45, 0, 0, 43, 0, 38, 0, 0, 38, 0, 0, 45, 0, 47, 0, 0, 47, 0, 0, 43, 42],
    chords: [[64, 67, 71], [64, 69, 72], [62, 66, 69], [62, 67, 71]],
    lead: [0, 0, 79, 0, 78, 0, 76, 0, 0, 0, 74, 0, 76, 0, 0, 0, 0, 0, 79, 0, 81, 0, 83, 0, 81, 0, 79, 0, 78, 0, 76, 0],
  },
};
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let musEl: HTMLAudioElement | null = null; let synthSong = '';
const fadeOut = (el: HTMLAudioElement) => { const v0 = el.volume; let k = 1; const id = setInterval(() => { k -= 0.1; el.volume = Math.max(0, v0 * k); if (k <= 0) { clearInterval(id); el.pause(); } }, 40); };
export function music(name: string) {
  if (playing === name) return; playing = name; intenseOn = false;
  if (musEl) { fadeOut(musEl); musEl = null; }
  const file = vol.recorded ? ((REC as any).music as Record<string, string>)[name] : undefined;
  if (file) {
    synthSong = '';
    const el = new Audio(recBase + file); el.loop = !['clear', 'over'].includes(name); el.volume = Math.min(1, vol.music * 1.6); musEl = el;
    el.addEventListener('error', () => { if (musEl === el) { musEl = null; startSynth(name); } });
    el.play().catch(() => { /* plays on the first tap / key (unlock) */ });
    return;
  }
  startSynth(name);
}
function startSynth(name: string) {
  if (!SONGS[name] && SONGS.inside && (name === 'diner' || name === 'roxy')) name = 'inside'; if (!SONGS[name] && SONGS.night && name === 'roof') name = 'night';
  if (!SONGS[name]) { synthSong = ''; return; }
  synthSong = name; step = 0; if (ac) nextT = ac.currentTime + 0.05;
  if (!musTimer) musTimer = window.setInterval(tick, 25);
}
// a boss's last stand: the tune drops out (recorded music ducks right down) and only pounding drums are left
let intenseOn = false;
// helicopter rotor: one low whump of the blades, v = how loud (distance)
export function rotor(v: number) {
  if (!ac || ac.state !== 'running' || v <= 0.01) return; const t = ac.currentTime;
  noise(t, 0.09, 140, 0.7, 0.55 * v, 'lowpass'); noise(t, 0.05, 900, 1.2, 0.12 * v, 'bandpass'); tone(t, 0.08, 62, 48, 0.35 * v, 'sine');
}
// police siren: one rise-and-fall wail (~1.1 s), v = how loud (distance)
export function siren(v: number) {
  if (!ac || ac.state !== 'running' || v <= 0.02) return; const t = ac.currentTime;
  tone(t, 0.55, 640, 1320, 0.075 * v, 'triangle'); tone(t + 0.55, 0.55, 1320, 640, 0.075 * v, 'triangle');
  tone(t, 0.55, 641, 1322, 0.03 * v, 'sawtooth'); tone(t + 0.55, 0.55, 1322, 641, 0.03 * v, 'sawtooth');
}
export function intense(on: boolean) {
  if (intenseOn === on) return; intenseOn = on;
  if (musEl) musEl.volume = Math.min(1, vol.music * 1.6) * (on ? 0.12 : 1);
  if (on) { if (ac) nextT = ac.currentTime + 0.05; if (!musTimer) musTimer = window.setInterval(tick, 25); }
}
function tick() {
  if (!ac || ac.state !== 'running' || (!synthSong && !intenseOn)) return;
  const song = SONGS[synthSong || 'boss']; const sp = 60 / (intenseOn ? 138 : song.bpm || BPM) / 4;
  if (nextT < ac.currentTime - 0.3) nextT = ac.currentTime + 0.02;
  while (nextT < ac.currentTime + 0.12) {
    const t = nextT, i = step % 32;
    if (intenseOn) {
      if (i % 4 === 0 || i % 16 === 10) tone(t, 0.16, 130, 40, 0.75, 'sine', musBus);
      if (i % 8 === 4) { noise(t, 0.16, 1600, 0.6, 0.5, 'bandpass', musBus); tone(t, 0.08, 220, 160, 0.2, 'triangle', musBus); }
      if (i >= 26 && i % 2 === 0) tone(t, 0.14, 160 - (i - 26) * 12, 70, 0.45, 'sine', musBus);   // tom fill
      if (i % 2 === 1) noise(t, 0.03, 8000, 1, 0.1, 'highpass', musBus);
      nextT += sp; step++; continue;
    }
    const b = song.bass[i]; if (b) tone(t, sp * 1.6, mtof(b), mtof(b), 0.32, 'sawtooth', musBus);
    if (i % 4 === 0) { tone(t, 0.12, 120, 45, 0.55, 'sine', musBus); }
    if (i % 8 === 4) { noise(t, 0.12, 1800, 0.6, 0.35, 'bandpass', musBus); }
    if (i % 2 === 1) noise(t, 0.03, 8000, 1, 0.08, 'highpass', musBus);
    if (i % 8 === 0) { const ch = song.chords[(i / 8) | 0]; ch.forEach((n) => tone(t, sp * 6, mtof(n), mtof(n), 0.05, 'square', musBus)); }
    const l = song.lead?.[i]; if (l) tone(t, sp * 1.8, mtof(l), mtof(l), 0.07, 'square', musBus);
    nextT += sp; step++;
  }
}
export function stopMusic() { playing = ''; synthSong = ''; if (musEl) { fadeOut(musEl); musEl = null; } }

// continuous motorbike engine for the ride: level 0 = silent, 1 = flat out
let eng: { o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
export function engine(level: number) {
  if (!ac || ac.state !== 'running') return;
  if (!eng) {
    if (level <= 0) return;
    const o = ac.createOscillator(); o.type = 'sawtooth'; const o2 = ac.createOscillator(); o2.type = 'square';
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; const g = ac.createGain(); g.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); o.start(); o2.start(); eng = { o, o2, f, g };
  }
  const t = ac.currentTime, hz = 38 + level * 95;
  eng.o.frequency.setTargetAtTime(hz, t, 0.08); eng.o2.frequency.setTargetAtTime(hz * 0.502, t, 0.08);
  eng.f.frequency.setTargetAtTime(400 + level * 1200, t, 0.1);
  eng.g.gain.setTargetAtTime(level > 0 ? 0.05 + level * 0.07 : 0, t, 0.1);
  if (level <= 0) { const e = eng; eng = null; setTimeout(() => { try { e.o.stop(); e.o2.stop(); } catch { /* */ } }, 400); }
}

// ---- room ambience: a quiet bed of looping sound for each room (rain, wind, water, hum) plus odd one-off noises ----
// All made in code from the shared noise buffer, so it costs nothing to download.
type Bed = { kind: 'noise'; type: BiquadFilterType; f: number; q: number; lvl: number; lfo?: [number, number]; gate?: number } | { kind: 'hum'; f: number; wave: OscillatorType; lvl: number; cut?: number };
type Amb = { beds: Bed[]; ev: [string, number, number][] };
const RAIN: Bed = { kind: 'noise', type: 'highpass', f: 2600, q: 0.5, lvl: 0.05 };
const WIND = (lvl: number): Bed => ({ kind: 'noise', type: 'bandpass', f: 420, q: 0.7, lvl, lfo: [0.13, 0.75] });
const WATER: Bed = { kind: 'noise', type: 'lowpass', f: 520, q: 0.8, lvl: 0.08, lfo: [0.35, 0.6] };
const ROOM = (lvl: number): Bed => ({ kind: 'noise', type: 'lowpass', f: 220, q: 0.6, lvl });
// v54: no constant beds any more (Philip heard them as a white hiss under the music), only the odd distant noise
const AMB: Record<string, Amb> = {
  street: { beds: [], ev: [['car', 6, 13], ['farsiren', 24, 42]] },   // its thunder follows the flash in streetfx.ts
  diner: { beds: [], ev: [['clink', 4, 9], ['ding', 18, 32]] },
  basement: { beds: [], ev: [['drip', 2, 5], ['knock', 10, 18]] },
  alley: { beds: [], ev: [['drip', 2.5, 6], ['farsiren', 22, 40], ['clank', 14, 24]] },
  roof: { beds: [], ev: [['coo', 7, 13], ['farsiren', 26, 44], ['farthunder', 28, 55]] },
  cinema: { beds: [], ev: [['creak', 8, 15]] },
  quay: { beds: [], ev: [['gull', 5, 11], ['horn', 26, 44], ['clank', 12, 22]] },
  warehouse: { beds: [], ev: [['beeps', 14, 26], ['clank', 8, 16], ['drip', 6, 12]] },
  stacks: { beds: [], ev: [['creak', 6, 12], ['gull', 9, 17], ['horn', 32, 52]] },
  crane: { beds: [], ev: [['chain', 5, 9], ['gull', 11, 21]] },
  ship: { beds: [], ev: [['creak', 5, 10], ['gull', 9, 16], ['horn', 30, 48]] },
  coldstore: { beds: [], ev: [['click', 15, 28], ['drip', 7, 13], ['creak', 11, 19]] },
};
void RAIN; void WIND; void WATER; void ROOM;
let ambName = ''; let ambBus: GainNode | null = null; let ambNodes: AudioScheduledSourceNode[] = []; let ambNext: number[] = []; let ambDuck = 1;
/** start the sound bed for a room ('' = silence); cross-fades from the last one. duck < 1 turns it down (pause menu). */
export function ambience(name: string, duck = 1) {
  if (!ac || ac.state !== 'running') return;
  if (ambBus && duck !== ambDuck) { ambDuck = duck; ambBus.gain.setTargetAtTime(duck, ac.currentTime, 0.3); }
  if (name === ambName) return;
  const t = ac.currentTime;
  if (ambBus) { const old = ambBus, nodes = ambNodes; old.gain.setTargetAtTime(0.0001, t, 0.35); setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch { /* */ } }); old.disconnect(); }, 2500); }
  ambName = name; ambBus = null; ambNodes = [];
  const def = AMB[name]; if (!def) return;
  const bus = ac.createGain(); bus.gain.value = 0.0001; bus.connect(sfxBus); bus.gain.setTargetAtTime(duck, t, 0.7); ambBus = bus; ambDuck = duck;
  for (const b of def.beds) {
    const g = ac.createGain(); g.gain.value = b.lvl * 1.6; g.connect(bus);
    if (b.kind === 'noise') {
      const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.97 + Math.random() * 0.06;
      const f = ac.createBiquadFilter(); f.type = b.type; f.frequency.value = b.f; f.Q.value = b.q; s.connect(f); f.connect(g); s.start(t, Math.random()); ambNodes.push(s);
      if (b.lfo || b.gate) { // slow swells (gusts, waves) or a fast flutter (projector)
        const o = ac.createOscillator(); o.type = b.gate ? 'square' : 'sine'; o.frequency.value = b.gate || b.lfo![0];
        const d = ac.createGain(); d.gain.value = b.lvl * 1.6 * (b.gate ? 0.9 : b.lfo![1]); o.connect(d); d.connect(g.gain); o.start(t); ambNodes.push(o);
      }
    } else {
      const o = ac.createOscillator(); o.type = b.wave; o.frequency.value = b.f;
      if (b.cut) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = b.cut; o.connect(f); f.connect(g); } else o.connect(g);
      o.start(t); ambNodes.push(o);
    }
  }
  ambNext = def.ev.map(([, a, b]) => t + a * 0.5 + Math.random() * (b - a));
}
/** fire the room's one-off noises when they're due; call every frame */
export function ambTick() {
  if (!ac || !ambBus || ac.state !== 'running') return;
  const def = AMB[ambName]; if (!def) return; const t = ac.currentTime;
  def.ev.forEach(([n, a, b], i) => { if (t >= ambNext[i]) { ambNext[i] = t + a + Math.random() * (b - a); ambEvent(n, t, ambBus!); } });
}
/** the low rumble after a far-off flash of lightning */
export function farThunder() { if (ac && ac.state === 'running') ambEvent('farthunder', ac.currentTime, ambBus || sfxBus); }
function ambEvent(n: string, t: number, bus: GainNode) {
  const r = (a: number, b: number) => a + Math.random() * (b - a);
  switch (n) {
    case 'car': noise(t, 2.2, 300, 0.7, 0.09, 'lowpass', bus, 900); noise(t + 0.6, 1.4, 900, 0.6, 0.05, 'lowpass', bus, 250); break;
    case 'farsiren': { const v = 0.025; for (let k = 0; k < 3; k++) { tone(t + k * 1.1, 0.55, 640, 1180, v, 'triangle', bus); tone(t + k * 1.1 + 0.55, 0.55, 1180, 640, v, 'triangle', bus); } break; }
    case 'farthunder': noise(t, 3, 160, 0.7, 0.18, 'lowpass', bus, 50); break;
    case 'clink': { const f = r(2800, 4200); tone(t, 0.12, f, f * 0.98, 0.025, 'sine', bus); tone(t + r(0.05, 0.15), 0.1, f * 1.31, f * 1.3, 0.018, 'sine', bus); break; }
    case 'ding': tone(t, 1.2, 1760, 1755, 0.04, 'sine', bus); tone(t, 0.9, 3520, 3515, 0.012, 'sine', bus); break;
    case 'drip': { const f = r(900, 1500); tone(t, 0.07, f, f * 0.45, 0.05, 'sine', bus); break; }
    case 'knock': for (let k = 0; k < 3; k++) { tone(t + k * 0.18, 0.12, 140, 90, 0.08, 'triangle', bus); noise(t + k * 0.18, 0.05, 900, 2, 0.04, 'bandpass', bus); } break;
    case 'clank': [310, 487, 822].forEach((f) => tone(t, r(0.3, 0.6), f, f * 0.99, 0.022, 'square', bus)); noise(t, 0.08, 2600, 1.5, 0.05, 'bandpass', bus); break;
    case 'chain': for (let k = 0; k < 4; k++) { tone(t + k * 0.09, 0.06, r(2000, 2800), 1900, 0.02, 'square', bus); noise(t + k * 0.09, 0.04, 5200, 2, 0.04, 'highpass', bus); } break;
    case 'coo': for (let k = 0; k < 2; k++) tone(t + k * 0.42, 0.34, r(380, 420), 330, 0.035, 'sine', bus); break;
    case 'gull': { const b = r(1700, 2100); for (let k = 0; k < 3; k++) { tone(t + k * 0.24, 0.2, b * 1.15, b * 0.75, 0.025, 'sawtooth', bus); } break; }
    case 'horn': { const s = ac!.createOscillator(); s.type = 'sawtooth'; s.frequency.value = 92; const f = ac!.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 340; const g = ac!.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.4); g.gain.setValueAtTime(0.07, t + 2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + 3.1); break; }
    case 'creak': { const s = ac!.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(r(70, 90), t); s.frequency.linearRampToValueAtTime(r(110, 150), t + 0.8); const f = ac!.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 4; const g = ac!.createGain(); env(g, t, 0.2, 0.05, 0.7); s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + 1.1); break; }
    case 'crackle': noise(t, 0.03, r(2000, 5000), 2, r(0.02, 0.05), 'bandpass', bus); break;
    case 'beeps': for (let k = 0; k < 4; k++) tone(t + k * 0.5, 0.25, 1040, 1040, 0.02, 'square', bus); break;
    case 'click': tone(t, 0.05, 220, 120, 0.06, 'square', bus); noise(t, 0.4, 200, 0.6, 0.05, 'lowpass', bus); break;
  }
}
