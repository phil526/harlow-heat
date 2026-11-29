"""Remove glowing motion arcs (cyan / near-white) from one region of a green-screen sprite sheet.
usage: inpaint_fx.py IN OUT y0 y1 x0 x1
Arc pixels over the background become green; arc pixels crossing the body are filled from the body's own colours."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

src, out, y0, y1, x0, x1 = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7])
a = np.asarray(Image.open(src).convert('RGB')).copy()
sub = a[y0:y1, x0:x1]
reg = sub.astype(int); r, g, b = reg[..., 0], reg[..., 1], reg[..., 2]
green = (g - np.maximum(r, b)) > 60
cy = ((b > 110) & (b > r + 40) & (g > 90)) | ((r > 160) & (g > 190) & (b > 190))
bgish = (g > 150) & (r < 120) & ~green & (b > 60)
m = cy | bgish
body = ~green & ~m
lab, n = ndi.label(body); sizes = ndi.sum(body, lab, range(1, n + 1)); keepm = np.isin(lab, [i + 1 for i, sz in enumerate(sizes) if sz > 300])
bodyF = ndi.binary_fill_holes(ndi.binary_closing(keepm, iterations=6))
inside = (m | green) & bodyF
outer = ~bodyF & (m | ((g - np.maximum(r, b)) > 20))
sub[outer] = [0, 255, 0]
known = ~inside; img = sub.astype(float)
k = np.ones((3, 3))
for _ in range(60):
    if known.all(): break
    w = ndi.convolve(known.astype(float), k, mode='constant')
    for c in range(3):
        s = ndi.convolve(img[..., c] * known, k, mode='constant')
        fill = (~known) & (w > 0)
        img[..., c][fill] = s[fill] / w[fill]
    known = known | (w > 0)
sub[:] = np.clip(img, 0, 255).astype(np.uint8)
fg = (sub[..., 1].astype(int) - np.maximum(sub[..., 0], sub[..., 2]).astype(int)) <= 60
lab, n = ndi.label(fg); sizes = ndi.sum(fg, lab, range(1, n + 1))
for i, sz in enumerate(sizes):
    if sz < 400: sub[lab == i + 1] = [0, 255, 0]
Image.fromarray(a).save(out)
