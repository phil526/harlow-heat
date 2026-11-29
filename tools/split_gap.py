"""Paint a green gap where two figures in a sprite-sheet row touch, so cut.py sees them apart.
usage: split_gap.py SHEET y0 y1 xa xb   (finds the emptiest column between xa and xb in rows y0..y1; edits SHEET in place)"""
import sys
import numpy as np
from PIL import Image
p, y0, y1, xa, xb = sys.argv[1], *map(int, sys.argv[2:6])
a = np.asarray(Image.open(p).convert('RGB')).copy(); im = a.astype(int)
fg = (im[..., 1] - np.maximum(im[..., 0], im[..., 2])) < 60
x = min(range(xa, xb), key=lambda x: fg[y0:y1, x].sum())
a[y0:y1, x - 6:x + 7] = [0, 255, 0]
Image.fromarray(a).save(p); print('gap at', x, 'cut', int(fg[y0:y1, x].sum()), 'px')
