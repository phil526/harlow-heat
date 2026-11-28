# Re-anchor walk frames so the body glides: each frame's feet anchor is moved so the head and chest
# sit at the same spot in every frame (the legs swing underneath instead of the whole body lurching).
# usage: python3 tools/steady_walk.py  (idempotent; prints the shift applied to each frame)
import json, sys
import numpy as np
from PIL import Image

def steady(name, idx):
    jp = f'assets/sprites/{name}.json'; d = json.load(open(jp)); fr = d['frames']
    im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA'))
    refs = []
    for i in idx:
        x, y, w, h, ax, ay = fr[i][:6]; a = im[y:y + h, x:x + w, 3] > 40
        ys, xs = np.nonzero(a); top = ys.min()
        head = xs[ys < top + h * 0.14].mean()
        chest = np.nonzero(a[int(top + h * 0.38)])[0].mean()
        refs.append((head + chest) / 2 - ax)
    m = float(np.mean(refs)); shifts = {}
    for i, r in zip(idx, refs):
        dx = int(round(r - m)); fr[i][4] += dx; shifts[i] = dx
    json.dump(d, open(jp, 'w'))
    return shifts

out = {}
for n in ['kat_walk', 'brick_walk']: out[n] = steady(n, list(range(8)))
for n in ['rivet_x', 'strobe_x', 'spoke_x', 'bulkhead_x', 'vixie_x', 'static_x', 'grease_x', 'mama_x']: out[n] = steady(n, [0, 1, 2, 3])
json.dump(out, sys.stdout); print()
