#!/usr/bin/env python3
"""find_windows.py — find the lit windows in each background (warm, bright, small, boxy blobs above the floor line)
and write src/windows.json: {bg: [[x0,y0,x1,y1], ...]} in background pixels. Used by src/alive.ts to switch
windows off and on, draw curtains and TV flicker."""
import json, os, sys, glob
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOP = {'street': 0.62, 'roof': 0.4, 'skyline': 0.9, 'quay': 0.45, 'overpass': 0.5, 'helipad': 0.62, 'crane': 0.5, 'plaza': 0.55, 'penthouse': 0.6, 'atrium': 0.62, 'site': 0.62, 'alley': 0.75, 'lobby': 0.55, 'palace': 0.5, 'depot': 0.5, 'workshop': 0.5, 'clubhouse': 0.5, 'ticket': 0.5}
out = {}
for f in sorted(glob.glob(os.path.join(ROOT, 'assets/bg/*.jpg')) + glob.glob(os.path.join(ROOT, 'assets/ext/bg/*.jpg'))):
    n = os.path.basename(f)[:-4]
    if n not in TOP: continue
    a = np.asarray(Image.open(f).convert('RGB')).astype(np.int32); H, W, _ = a.shape
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    m = (r > 190) & (g > 130) & (b < 170) & (r - b > 70) & (g > b + 20)
    m[int(H * TOP[n]):] = False
    m = ndi.binary_opening(m, iterations=1)
    lab, k = ndi.label(m); boxes = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        ys, xs = sl; h, w = ys.stop - ys.start, xs.stop - xs.start
        area = (lab[sl] == i + 1).sum()
        if area < 10 or w * h > 3600 or w < 3 or h < 3: continue
        if area / (w * h) < 0.8 or not (0.25 < w / h < 3.2): continue
        # a window has a dark frame round it; a lamp or a sunlit wall glows out past its edge
        L = a.sum(2) / 3; y0, y1, x0, x1 = ys.start, ys.stop, xs.start, xs.stop; p = 3
        if y0 < p or x0 < p or y1 + p > H or x1 + p > W: continue
        ring = np.concatenate([L[y0 - p:y0, x0 - p:x1 + p].ravel(), L[y1:y1 + p, x0 - p:x1 + p].ravel(), L[y0:y1, x0 - p:x0].ravel(), L[y0:y1, x1:x1 + p].ravel()])
        if ring.mean() > 0.55 * L[y0:y1, x0:x1].mean(): continue
        boxes.append([xs.start, ys.start, xs.stop, ys.stop])
    # red aviation / warning lights on the skyline: small bright red dots with dark round them (they blink in game)
    red = (r > 200) & (g < 110) & (b < 140) & (r - g > 120); red[int(H * TOP[n]):] = False
    lab, k = ndi.label(red); reds = []; L = a.sum(2) / 3
    for i, sl in enumerate(ndi.find_objects(lab)):
        ys, xs = sl; h, w = ys.stop - ys.start, xs.stop - xs.start
        if w > 16 or h > 16 or (lab[sl] == i + 1).sum() < 4: continue
        cyy, cxx = (ys.start + ys.stop) // 2, (xs.start + xs.stop) // 2; R = 14
        if cyy < R or cxx < R or cyy + R > H or cxx + R > W: continue
        box = L[cyy - R:cyy + R, cxx - R:cxx + R]
        if np.median(box) > 80: continue
        rb = red[cyy - R:cyy + R, cxx - R:cxx + R].sum() - (lab[sl] == i + 1).sum()
        if rb > 3 or (lab[sl] == i + 1).sum() < 5 or a[sl][..., 0].max() < 235: continue
        reds.append([int(cxx), int(cyy), int(max(w, h))])
    out[n] = {'w': boxes, 'r': reds}; print(n, len(boxes), len(reds))
json.dump(out, open(os.path.join(ROOT, 'src/windows.json'), 'w'), separators=(',', ':'))
if len(sys.argv) > 1:
    from PIL import ImageDraw
    for n in sys.argv[1:]:
        f = glob.glob(os.path.join(ROOT, f'assets/**/{n}.jpg'), recursive=True)[0]; im = Image.open(f).convert('RGB'); d = ImageDraw.Draw(im)
        for x0, y0, x1, y1 in out[n]['w']: d.rectangle([x0 - 1, y0 - 1, x1, y1], outline=(0, 255, 0))
        for x, y, z in out[n]['r']: d.rectangle([x - 8, y - 8, x + 8, y + 8], outline=(0, 255, 255))
        im.save(f'/tmp/claude-0/-home-user/70e04c19-b2e5-5ba5-9ce3-db6b0c60f479/scratchpad/win_{n}.png')
