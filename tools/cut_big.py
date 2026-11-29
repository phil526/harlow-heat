#!/usr/bin/env python3
"""cut_big.py — cut the big breakables (one ChatGPT sheet per object: 3 damage states side by side on flat green).
usage: cut_big.py car:SHEET:WIDTH phone:SHEET:HEIGHT ...   (car sized by its intact width, phone box by its intact height)
Writes assets/sprites/breakables.png/.json (names car0..2, phone0..2) and art/cut/breakables-contact.png."""
import sys, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
frames, names, tiles = [], [], []
for arg in sys.argv[1:]:
    name, src, size = arg.split(':'); size = float(size)
    im = Image.open(src).convert('RGBA'); a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = g - np.maximum(r, b)                      # green key
    alpha = np.clip((95 - m) / 50, 0, 1)
    W = im.width // 3
    cells = []
    for i in range(3):
        al = alpha[:, i * W:(i + 1) * W]
        lab, n = ndi.label(al > 0.5); sizes = ndi.sum(al > 0.5, lab, range(1, n + 1))
        keep = np.isin(lab, [j + 1 for j, s in enumerate(sizes) if s > 400])   # drop specks
        al = al * ndi.binary_dilation(keep, iterations=2)
        ys, xs = np.nonzero(al > 0.5); x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        rgb = a[y0:y1, i * W + x0:i * W + x1, :3].copy(); A = al[y0:y1, x0:x1]
        # de-spill the green fringe
        gg = rgb[..., 1]; lim = np.maximum(rgb[..., 0], rgb[..., 2]); rgb[..., 1] = np.where(A < 0.99, np.minimum(gg, lim), gg)
        cells.append((np.dstack([rgb, A * 255]).astype(np.uint8), x0, y0))
    c0, cx0, cy0 = cells[0]
    k = size / (c0.shape[1] if name == 'car' else c0.shape[0])
    AX, AY = cx0 + c0.shape[1] / 2, cy0 + c0.shape[0]          # every state hangs off the intact one's foot point (same place in its cell)
    for i, (c, x0, y0) in enumerate(cells):
        t = Image.fromarray(c, 'RGBA'); t = t.resize((max(1, round(t.width * k)), max(1, round(t.height * k))), Image.LANCZOS)
        tiles.append((t, round((AX - x0) * k), round((AY - y0) * k))); names.append(f'{name}{i}')
x = 0; H = max(t.height for t, _, _ in tiles); sheet = Image.new('RGBA', (sum(t.width + 2 for t, _, _ in tiles), H))
for t, ax, ay in tiles:
    sheet.paste(t, (x, 0)); frames.append([x, 0, t.width, t.height, ax, ay]); x += t.width + 2
sheet.save(os.path.join(ROOT, 'assets/sprites/breakables.png'))
json.dump({'frames': frames, 'scale': 1, 'names': names}, open(os.path.join(ROOT, 'assets/sprites/breakables.json'), 'w'))
os.makedirs(os.path.join(ROOT, 'art/cut'), exist_ok=True)
bg = Image.new('RGBA', sheet.size, (40, 30, 60, 255)); bg.alpha_composite(sheet); bg.save(os.path.join(ROOT, 'art/cut/breakables-contact.png'))
print(names, [f[2:4] for f in frames])
