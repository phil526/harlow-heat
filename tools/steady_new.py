# Re-anchor the x4 (walk + ladder climb) and run sheets so the body glides instead of lurching:
# every frame's anchor is moved so the chest (and head, for walks) sit in the same spot, and run frames
# keep their head height (feet lift off in the flight frames instead of the whole body dropping to the floor).
# usage: python3 tools/steady_new.py  (run once straight after tools/cut.py)
import json, sys
import numpy as np
from PIL import Image

def refs(name, idx, head=True):
    d = json.load(open(f'assets/sprites/{name}.json')); fr = d['frames']
    im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA'))
    out = []
    for i in idx:
        x, y, w, h, ax, ay = fr[i][:6]; a = im[y:y + h, x:x + w, 3] > 40
        ys, xs = np.nonzero(a); top = ys.min()
        chest = np.nonzero(a[int(top + (ay - top) * 0.36)])[0]
        c = (chest.min() + chest.max()) / 2
        if head: c = (c + xs[ys < top + (ay - top) * 0.12].mean()) / 2
        out.append((c - ax, top))
    return d, fr, out

def profile(name, idx, frac=0.5):
    # column sums of the upper body (head to waist), anchor-relative, for lining frames up by best overlap
    d = json.load(open(f'assets/sprites/{name}.json')); fr = d['frames']
    im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA')); P = []
    for i in idx:
        x, y, w, h, ax, ay = fr[i][:6]; a = im[y:y + h, x:x + w, 3] > 40
        ys, _ = np.nonzero(a)
        # leave out dark hair (Kat's ponytail swings about and would pull the line-up)
        a = a & (im[y:y + h, x:x + w, :3].astype(int).sum(2) > 200); top = ys.min(); p = np.zeros(1200); col = a[top:int(top + (ay - top) * frac)].sum(0)
        p[600 - ax:600 - ax + w] = col; P.append(p)
    return P

def best(P):
    # shift each profile to best match the running mean of the others
    sh = [0] * len(P)
    for it in range(4):
        ref = np.mean([np.roll(p, s) for p, s in zip(P, sh)], 0)
        for k, p in enumerate(P):
            sc = [(np.dot(np.roll(p, s), ref), s) for s in range(-120, 121)]; sh[k] = max(sc)[1]
    m = int(round(np.mean(sh))); return [s - m for s in sh]

def steady(name, idx, head=True, keep_height=False):
    d, fr, rs = refs(name, idx, head)
    shifts = best(profile(name, idx, 0.42 if keep_height else 0.5))
    hts = [fr[i][5] - r[1] for i, r in zip(idx, rs)]; mh = float(np.median(hts)); sh = {}
    for i, (r, top), ht, s in zip(idx, rs, hts, shifts):
        dx = -s; fr[i][4] += dx
        dy = int(round((mh - ht) * 0.6)) if keep_height else 0; fr[i][5] += dy; sh[i] = (dx, dy)
    json.dump(d, open(f'assets/sprites/{name}.json', 'w')); return sh

out = {}
for c in ['kat', 'brick']:
    out[c + '_x4 walk'] = steady(c + '_x4', list(range(8)))
    out[c + '_x4 climb'] = steady(c + '_x4', [8, 9, 10, 11], head=False)
    out[c + '_run'] = steady(c + '_run', list(range(8)), head=False, keep_height=True)
print(json.dumps(out))
