#!/usr/bin/env python3
"""cut_moto.py — cut the enemy motorbike entrance sheets (ChatGPT, 2 rows x 3 frames on flat green, facing right):
ride A, ride B, brake | dismount, stand by bike, parked bike.
usage: cut_moto.py NAME:SHEET:STAND_H ...  (STAND_H = the enemy's in-game standing height, matched to frame 5's rider)
Every frame hangs off the same point: the bike's centre at the bottom of its front wheel.
Writes assets/sprites/moto.png/.json (names NAME0..5) and art/cut/moto-contact.png."""
import sys, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tiles, names = [], []
for arg in sys.argv[1:]:
    name, src, sh = arg.split(':'); sh = float(sh)
    im = Image.open(src).convert('RGBA'); a = np.asarray(im).astype(np.float32)
    m = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    alpha = np.clip((95 - m) / 50, 0, 1)
    W, H = im.width // 3, im.height // 2
    cells = []
    for r in range(2):
        for c in range(3):
            al = alpha[r * H:(r + 1) * H, c * W:(c + 1) * W]
            lab, n = ndi.label(al > 0.5); sizes = ndi.sum(al > 0.5, lab, range(1, n + 1))
            keep = np.isin(lab, [j + 1 for j, s in enumerate(sizes) if s > 300])
            al = al * ndi.binary_dilation(keep, iterations=2)
            ys, xs = np.nonzero(al > 0.5); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            rgb = a[r * H + y0:r * H + y1, c * W + x0:c * W + x1, :3].copy(); A = al[y0:y1, x0:x1]
            gg = rgb[..., 1]; lim = np.maximum(rgb[..., 0], rgb[..., 2]); rgb[..., 1] = np.where(A < 0.99, np.minimum(gg, lim), gg)
            cell = np.dstack([rgb, A * 255]).astype(np.uint8)
            # front wheel: the rightmost 18% of the cell's columns; its lowest opaque row is the ground under it
            cw = cell.shape[1]; fr = cell[:, int(cw * 0.82):, 3] > 128
            fy = np.nonzero(fr.any(1))[0].max() + 1
            cells.append((cell, cw, fy))
    # bike length from the parked frame (5): the anchor sits half a bike-length back from the front tip
    blen = cells[5][1]
    # scale: the standing rider in frame 4 — its height above the front-wheel ground line
    c4 = cells[4][0]; k = sh / c4.shape[0] if sh > 5 else sh   # a value under 5 is a straight scale
    for i, (cell, cw, fy) in enumerate(cells):
        t = Image.fromarray(cell, 'RGBA'); t = t.resize((max(1, round(t.width * k)), max(1, round(t.height * k))), Image.LANCZOS)
        tiles.append((t, round((cw - blen / 2) * k), round(fy * k))); names.append(f'{name}{i}')
x = 0; HH = max(t.height for t, _, _ in tiles); sheet = Image.new('RGBA', (sum(t.width + 2 for t, _, _ in tiles), HH)); frames = []
for t, ax, ay in tiles:
    sheet.paste(t, (x, 0)); frames.append([x, 0, t.width, t.height, ax, ay]); x += t.width + 2
sheet.save(os.path.join(ROOT, 'assets/sprites/moto.png'))
json.dump({'frames': frames, 'scale': 1, 'names': names}, open(os.path.join(ROOT, 'assets/sprites/moto.json'), 'w'))
bg = Image.new('RGBA', sheet.size, (40, 30, 60, 255)); bg.alpha_composite(sheet); bg.save(os.path.join(ROOT, 'art/cut/moto-contact.png'))
print(names, [f[2:6] for f in frames])
