#!/usr/bin/env python3
"""arcade_audio.py: give the fight voices and hit sounds a late-80s arcade board sound.
Reads audio/out/{vo,sfx}/*.mp3 (made by process_audio.py), writes audio/out/arc/*.mp3 and points src/recorded.json at them.
Grunts are cut down to the shout itself, sped up a touch, squashed hard and run through a low sample rate with a little
bit-crush, like an old sampler chip. Hits get a heavy low thump and the same grit. Run after process_audio.py."""
import json, os, subprocess, re
import numpy as np
R = os.path.join(os.path.dirname(__file__), '..')
OUT = f'{R}/audio/out'
os.makedirs(f'{OUT}/arc', exist_ok=True)
rec = json.load(open(f'{R}/src/recorded.json'))

def pcm(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', '22050', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
def shout_len(path, cap):
    """seconds from the start to where the shout dies away (window RMS 26 dB under its peak), capped"""
    x = pcm(path); w = 441
    if len(x) < w * 2: return min(cap, len(x) / 22050)
    rms = np.sqrt(np.convolve(x * x, np.ones(w) / w, 'valid')) + 1e-9
    db = 20 * np.log10(rms); pk = int(np.argmax(db)); thr = db[pk] - 26
    end = pk
    while end < len(db) - 1 and db[end] > thr: end += 1
    return min(cap, (end + w) / 22050 + 0.04)
def peak(path, flt):
    p = subprocess.run(['ffmpeg', '-i', path, '-af', flt + ',volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.search(r'max_volume: (-?[\d.]+) dB', p); return float(m.group(1)) if m else 0.0

CHIP = 'aresample=12000,acrusher=bits=9:mix=0.35:mode=lin:aa=0,aresample=22050,lowpass=f=5200,alimiter=limit=0.97:level=false'
SQUASH = 'acompressor=threshold=-24dB:ratio=8:attack=1:release=50:makeup=8'
# name -> (max length s, tempo, pitch)
GRUNT = {}
for c in ('k', 'b'):
    for n in ('atk1', 'atk2', 'atk3', 'throw', 'team'): GRUNT[f'{c}_{n}'] = (0.42, 1.18, 1.0)
    for n in ('hurt',): GRUNT[f'{c}_{n}'] = (0.5, 1.12, 1.0)
    for n in ('special', 'super'): GRUNT[f'{c}_{n}'] = (0.75, 1.1, 1.0)
for n in ('throw', 'special', 'super', 'team'): GRUNT[f'b_{n}'] = None   # Brick's named moves and calls are whole spoken lines now
GRUNT['b_atk3'] = (0.8, 1.12, 1.0)
for n in ('t_hurt1', 't_hurt2', 't_hurt3', 'v_hurt', 'bh_hurt'): GRUNT[n] = (0.45, 1.2, 1.0)
# enemies sound deeper and gruffer, like old arcade-board thug voices: pitch down (formants move with it)
EPITCH = {'t_': 0.8, 'g_': 0.82, 'st_': 0.82, 'bh_': 0.76, 'v_': 0.9, 'b_': 0.86}   # b_ = Brick: deep, booming
def f0(path):
    """median voiced pitch in Hz (autocorrelation over loud 40 ms windows)"""
    x = pcm(path); w = 880; out = []
    for i in range(0, len(x) - w, 441):
        s = x[i:i + w]
        if np.sqrt((s * s).mean()) < 0.03: continue
        s = s - s.mean(); c = np.correlate(s, s, 'full')[w - 1:]; lo, hi = 22050 // 320, 22050 // 55
        k = lo + int(np.argmax(c[lo:hi]))
        if c[k] > 0.5 * c[0]: out.append(22050 / k)
    return float(np.median(out)) if out else 0.0
BRICK_HZ = 112   # Brick shouts land around this pitch: deep and chesty even when he yells
def epitch(name, src=None):
    if name.startswith('b_') and src:
        hz = f0(src)
        if hz: return max(0.66, min(0.9, BRICK_HZ / hz))
    for k, v in EPITCH.items():
        if name.startswith(k): return v
    return 1.0
KEEP = ('ko', 'taunt', 'intro', 'win', 'start', 'scream')   # spoken lines and screams: full length, same chip sound
HITS = {'hit': 'bass=g=9:f=100,', 'hitHeavy': 'bass=g=11:f=80,', 'slam': 'bass=g=8:f=70,', 'thud': 'bass=g=6:f=80,', 'swing': 'highpass=f=300,', 'pipe': '', 'wood': ''}

done = 0
for key, files in rec['sfx'].items():
    new = []
    for f in files:
        if f.startswith('arc/'):   # already pointed at an arcade clip (re-run): work from the original again
            b = os.path.basename(f); f = 'vo/' + b if os.path.exists(f'{OUT}/vo/{b}') else 'sfx/' + b
        src = f'{OUT}/{f}'; base = os.path.basename(f); dst = f'arc/{base}'
        isvo = f.startswith('vo/') and not f.startswith('vo/a_')     # announcer stays clean
        name = base[:-4]; hitk = key if f.startswith('sfx/') else None
        if not isvo and hitk not in HITS: new.append(f); continue
        if not os.path.exists(f'{OUT}/{dst}'):
            gk = re.sub(r'_v\d+$', '', name)
            if isvo and GRUNT.get(gk):
                cap, tempo, pitch = GRUNT[gk]; pitch *= epitch(name, src); L = shout_len(src, cap * tempo)
                boom = 'bass=g=5:f=130,' if name.startswith('b_') else ''
                flt = f'atrim=0:{L:.3f},afade=t=out:st={max(0, L - 0.07):.3f}:d=0.07,rubberband=tempo={tempo}:pitch={pitch},highpass=f={90 if boom else 140},{boom}{SQUASH},{CHIP}'
            elif isvo:
                ep = epitch(name, src); boom = 'bass=g=5:f=130,' if name.startswith('b_') else ''
                tp = 'tempo=1.12:' if name.startswith('b_') and 'win' not in name else ''   # Brick barks his lines, quick and punchy
                flt = (f'rubberband={tp}pitch={ep},' if ep != 1 else '') + f'highpass=f={90 if ep != 1 else 120},{boom}{SQUASH},{CHIP}'
            else:
                flt = f'{HITS[hitk]}acompressor=threshold=-20dB:ratio=6:attack=0.5:release=80:makeup=6,{CHIP}'
            g = -0.3 - peak(src, flt)
            subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', src, '-af', f'{flt},volume={g:.2f}dB', '-ac', '1', '-ar', '22050', '-b:a', '48k', f'{OUT}/{dst}'], check=True)
            done += 1
        new.append(dst)
    rec['sfx'][key] = new
json.dump(rec, open(f'{R}/src/recorded.json', 'w'), indent=1)
print('made', done, 'arcade clips')
