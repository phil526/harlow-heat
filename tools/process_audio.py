#!/usr/bin/env python3
"""process_audio.py: audio/raw/*.mp3 -> audio/out/{music,sfx,vo}, and write src/recorded.json.
Music: loudness -16 LUFS, stereo 96k. Effects and voices: trim silence, peak -1 dB, mono 64k/48k."""
import json, os, re, subprocess, glob
R = os.path.join(os.path.dirname(__file__), '..')
RAW, OUT = f'{R}/audio/raw', f'{R}/audio/out'
MUSIC = ['title', 'diner', 'roxy', 'roof', 'street', 'inside', 'night', 'boss', 'ride', 'clear', 'over']
for d in ('music', 'sfx', 'vo'): os.makedirs(f'{OUT}/{d}', exist_ok=True)

def run(*a): subprocess.run(a, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def peak(f, flt):
    p = subprocess.run(['ffmpeg', '-i', f, '-af', flt + ',volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.search(r'max_volume: (-?[\d.]+) dB', p); return float(m.group(1)) if m else 0.0

trim = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse'
rec = {'music': {}, 'sfx': {}}
for f in sorted(glob.glob(f'{RAW}/*.mp3')):
    n = os.path.basename(f)[:-4]
    if n in MUSIC:
        o = f'music/{n}.mp3'
        fade = ',afade=t=out:st=0:d=0' if n not in ('clear', 'over') else ''
        if not os.path.exists(f'{OUT}/{o}'): run('ffmpeg', '-y', '-i', f, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ac', '2', '-ar', '44100', '-b:a', '96k', f'{OUT}/{o}')
        rec['music'][n] = o
        continue
    key = n[2:] if n.startswith('s_') else n           # s_hit -> hit ; k_atk1 -> k_atk1
    key = re.sub(r'_v\d+$', '', key)                    # hit_v2 -> hit (variants)
    sub = 'sfx' if n.startswith('s_') else 'vo'
    o = f'{sub}/{n}.mp3'
    if not os.path.exists(f'{OUT}/{o}'):
        g = -1.0 - peak(f, trim)
        run('ffmpeg', '-y', '-i', f, '-af', f'{trim},volume={g:.2f}dB,afade=t=out:st=0:d=0', '-ac', '1', '-ar', '44100', '-b:a', '64k' if sub == 'sfx' else '48k', f'{OUT}/{o}')
    rec['sfx'].setdefault(key, []).append(o)
# exaggerated arcade death screams: stretched, pitched up a touch, with a long echo tail
SCREAM = {'t_ko': 1.12, 't_ko2': 1.08, 'v_ko': 1.06, 'g_ko': 1.0, 'bh_ko': 0.96}
for n, pitch in SCREAM.items():
    src, o = f'{OUT}/vo/{n}.mp3', f'vo/{n}_scream.mp3'
    if not os.path.exists(src): continue
    if not os.path.exists(f'{OUT}/{o}'):
        flt = f'rubberband=tempo=0.85:pitch={pitch},aecho=0.85:0.6:120|250|420|640:0.55|0.36|0.22|0.12,apad=pad_dur=0.6'
        g = -0.5 - peak(src, flt)
        run('ffmpeg', '-y', '-i', src, '-af', f'{flt},volume={g:.2f}dB,areverse,afade=t=in:d=0.35,areverse', '-ac', '1', '-ar', '44100', '-b:a', '56k', f'{OUT}/{o}')
    rec['sfx'][n + '_scream'] = [o]
json.dump(rec, open(f'{R}/src/recorded.json', 'w'), indent=1)
tot = sum(os.path.getsize(p) for p in glob.glob(f'{OUT}/*/*.mp3'))
print(len(rec['music']), 'music,', sum(len(v) for v in rec['sfx'].values()), 'clips,', round(tot / 1e6, 2), 'MB')
