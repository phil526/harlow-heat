#!/usr/bin/env python3
"""fix_boss.py NAME: after cut.py on a 24-frame boss sheet, drop leftover green fringe/motion lines and
re-anchor the upright frames under the chest (so a dragged weapon on the floor doesn't pull the feet anchor)."""
import json, sys
import numpy as np
from PIL import Image
name = sys.argv[1]
jp = f'assets/sprites/{name}.json'; d = json.load(open(jp)); fr = d['frames']
im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA')).astype(np.int16)
r, g, b, a = im[..., 0], im[..., 1], im[..., 2], im[..., 3]
green = (g > np.maximum(r, b) + 22)
im[..., 3] = np.where(green, 0, a)
# pale whitish-green motion arcs: low saturation and green-leaning
pale = (g > r + 6) & (g > b + 6) & (np.minimum(r, b) > 150)
im[..., 3] = np.where(pale, 0, im[..., 3])
Image.fromarray(im.clip(0, 255).astype(np.uint8), 'RGBA').save(f'assets/sprites/{name}.png', optimize=True)
upright = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 14, 15, 16, 17, 18, 19]
al = im[..., 3] > 40
for i in upright:
    x, y, w, h, ax, ay = fr[i][:6]; m = al[y:y + h, x:x + w]
    ys, xs = np.nonzero(m); top = ys.min()
    head = xs[ys < top + h * 0.12].mean()
    row = np.nonzero(m[int(top + h * 0.4)])[0]
    chest = np.median(row) if len(row) else head
    fr[i][4] = int(round(head * 0.5 + chest * 0.5))
json.dump(d, open(jp, 'w'))
print('fixed', name)
# drop specks: tiny islands left over from swirl lines; and near-white splash pixels low down in the slam frame
from scipy import ndimage as ndi
im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA'))
for i, f in enumerate(fr):
    x, y, w, h = f[:4]; sub = im[y:y + h, x:x + w]
    if i == 5:
        lo = sub[int(h * 0.82):]; wh = (lo[..., :3].min(axis=2) > 185) & (lo[..., :3].max(axis=2) - lo[..., :3].min(axis=2) < 40); lo[..., 3][wh] = 0
    lab, n = ndi.label(sub[..., 3] > 30)
    if n > 1:
        sizes = ndi.sum(np.ones_like(lab), lab, range(1, n + 1))
        for k, sz in enumerate(sizes):
            if sz < 60: sub[..., 3][lab == k + 1] = 0
Image.fromarray(im, 'RGBA').save(f'assets/sprites/{name}.png', optimize=True)
print('cleaned', name)
