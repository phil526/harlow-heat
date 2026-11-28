#!/usr/bin/env python3
"""Cut a ChatGPT sprite sheet (flat key-colour background) into frames.

usage: cut.py SHEET.jpg NAME ROWS COLS KEY(magenta|green) TARGET_H [--ref IDX] [--counts 5,5,5]
Writes assets/sprites/NAME.png (atlas) + NAME.json and art/cut/NAME-contact.png for checking.
TARGET_H = height in game pixels of the reference frame (default frame 0, idle stance).
"""
import sys, json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

args = sys.argv[1:]
src, name, rows, cols, key, target_h = args[0], args[1], int(args[2]), int(args[3]), args[4], float(args[5])
ref = 0
counts = None
if '--ref' in args: ref = int(args[args.index('--ref') + 1])
if '--counts' in args: counts = [int(c) for c in args[args.index('--counts') + 1].split(',')]
if counts is None: counts = [cols] * rows
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
if key == 'magenta':
    m = np.minimum(r, b) - g
elif key == 'green':
    m = g - np.maximum(r, b)
else:
    raise SystemExit('key?')
LO, HI = 45.0, 95.0
isbg = m > HI
# crop to the picture (letterbox bars are black, not key colour)
ys, xs = np.where(isbg)
y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
im, m, isbg = im[y0:y1, x0:x1], m[y0:y1, x0:x1], isbg[y0:y1, x0:x1]
alpha = np.clip(1 - (m - LO) / (HI - LO), 0, 1)
# despill
rgb = im.copy()
if key == 'magenta':
    mn = np.minimum(rgb[..., 0], rgb[..., 2])
    spill = np.clip(mn - rgb[..., 1] - 10, 0, None)
    rgb[..., 0] -= spill * 0.8; rgb[..., 2] -= spill * 0.8
else:
    mx = np.maximum(rgb[..., 0], rgb[..., 2])
    spill = np.clip(rgb[..., 1] - mx - 10, 0, None)
    rgb[..., 1] -= spill * 0.8
rgb = np.clip(rgb, 0, 255)
fg = alpha > 0.5
fg = ndi.binary_opening(fg, iterations=1)
alpha[~ndi.binary_dilation(fg, iterations=1)] = 0
lab, n = ndi.label(ndi.binary_dilation(fg, iterations=4))
objs = ndi.find_objects(lab)
comps = []
for i, sl in enumerate(objs):
    mask = (lab[sl] == i + 1) & fg[sl]
    area = int(mask.sum())
    if area < 250: continue
    yy, xx = np.nonzero(mask)
    comps.append({'ids': [i + 1], 'area': area, 'cy': float(yy.mean() + sl[0].start), 'cx': float(xx.mean() + sl[1].start),
                  'y0': sl[0].start, 'y1': sl[0].stop, 'x0': sl[1].start, 'x1': sl[1].stop})
# rows: split sorted centre-y by the largest gaps
comps.sort(key=lambda c: c['cy'])
if rows > 1:
    gaps = sorted(range(len(comps) - 1), key=lambda i: comps[i + 1]['cy'] - comps[i]['cy'], reverse=True)[:rows - 1]
    cuts = sorted(gaps)
else:
    cuts = []
rowlist, start = [], 0
for c in cuts + [len(comps) - 1]:
    rowlist.append(comps[start:c + 1]); start = c + 1
frames = []
for ri, row in enumerate(rowlist):
    want = counts[ri]
    row = sorted(row, key=lambda c: c['cx'])
    while len(row) > want:
        k = min(range(len(row)), key=lambda i: row[i]['area'])
        c = row.pop(k)
        j = min(range(len(row)), key=lambda i: abs(row[i]['cx'] - c['cx']))
        d = row[j]
        tot = d['area'] + c['area']
        d['cx'] = (d['cx'] * d['area'] + c['cx'] * c['area']) / tot
        d['area'] = tot; d['ids'] += c['ids']
        for k2, f in (('y0', min), ('x0', min), ('y1', max), ('x1', max)): d[k2] = f(d[k2], c[k2])
    if len(row) < want:
        print(f'WARNING row {ri}: found {len(row)} figures, wanted {want}')
    frames += row
out = []
for f in frames:
    sl = (slice(f['y0'], f['y1']), slice(f['x0'], f['x1']))
    mask = np.isin(lab[sl], f['ids'])
    a = alpha[sl] * ndi.binary_dilation(mask, iterations=2)
    fm = (a > 0.5)
    yy, xx = np.nonzero(fm)
    by0, by1, bx0, bx1 = yy.min(), yy.max() + 1, xx.min(), xx.max() + 1
    h = by1 - by0
    top = fm[by1 - max(1, int(h * 0.18)):by1, bx0:bx1] if '--anchor-bottom' in args else fm[by0:by0 + max(1, int(h * 0.45)), bx0:bx1]
    tx = np.nonzero(top)[1]
    ax = float(tx.mean()) if len(tx) else (bx1 - bx0) / 2
    rgba = np.dstack([rgb[sl][by0:by1, bx0:bx1], a[by0:by1, bx0:bx1] * 255]).astype(np.uint8)
    out.append({'img': Image.fromarray(rgba, 'RGBA'), 'ax': ax, 'h': h, 'w': bx1 - bx0})
scale = target_h / out[ref]['h']
if '--fixscale' in args: scale = float(args[args.index('--fixscale') + 1])
sizes = None
if '--sizes' in args: sizes = [float(v) for v in args[args.index('--sizes') + 1].split(',')]
# pack into an atlas (simple shelf packing)
pad = 2
tiles = []
for i, o in enumerate(out):
    sc = (sizes[i] / o['h']) if sizes else scale
    w = max(1, round(o['w'] * sc)); h = max(1, round(o['h'] * sc))
    tiles.append((o['img'].resize((w, h), Image.LANCZOS), round(o['ax'] * sc), h))
W = 1024
x = y = rowh = 0
pos = []
for t, ax, h in tiles:
    if x + t.width + pad > W: x = 0; y += rowh + pad; rowh = 0
    pos.append((x, y)); x += t.width + pad; rowh = max(rowh, t.height)
H = y + rowh
atlas = Image.new('RGBA', (W, H))
meta = []
for (t, ax, h), (px, py) in zip(tiles, pos):
    atlas.paste(t, (px, py))
    meta.append([px, py, t.width, t.height, ax, h])  # x,y,w,h, anchor x, anchor y (feet)
os.makedirs(os.path.join(ROOT, 'assets/sprites'), exist_ok=True)
atlas.save(os.path.join(ROOT, f'assets/sprites/{name}.png'), optimize=True)
json.dump({'frames': meta, 'scale': scale}, open(os.path.join(ROOT, f'assets/sprites/{name}.json'), 'w'))
# contact sheet for checking
cw = max(t.width for t, _, _ in tiles) + 10; chh = max(t.height for t, _, _ in tiles) + 24
cs = Image.new('RGB', (cw * cols, chh * rows + chh), (60, 60, 70))
d = ImageDraw.Draw(cs)
for i, (t, ax, h) in enumerate(tiles):
    cx, cy = (i % cols) * cw, (i // cols) * chh
    bx, by = cx + 5, cy + 18
    cs.paste(t, (bx, by), t)
    d.line([(bx + ax, by), (bx + ax, by + h)], fill=(0, 255, 255))
    d.line([(cx, by + h), (cx + cw, by + h)], fill=(255, 255, 0))
    d.text((cx + 4, cy + 3), str(i), fill=(255, 255, 255))
os.makedirs(os.path.join(ROOT, 'art/cut'), exist_ok=True)
cs.save(os.path.join(ROOT, f'art/cut/{name}-contact.png'))
print(name, len(out), 'frames, scale', round(scale, 3), 'atlas', W, 'x', H)
