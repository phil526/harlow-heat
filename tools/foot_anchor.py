# Put each frame's anchor at the middle of its boots (bottom rows), so throws and bridges don't slide about.
# usage: python3 tools/foot_anchor.py NAME [IDX:minfrac ...]   (minfrac = ignore pixels left of that fraction of the width, e.g. a bridge's head)
import json, sys
import numpy as np
from PIL import Image
name = sys.argv[1]; skip = {int(a.split(':')[0]): float(a.split(':')[1]) for a in sys.argv[2:]}
d = json.load(open(f'assets/sprites/{name}.json')); im = np.array(Image.open(f'assets/sprites/{name}.png').convert('RGBA'))
for i, f in enumerate(d['frames']):
    x, y, w, h = f[:4]; a = im[y:y + h, x:x + w, 3] > 40
    lo = int(w * skip.get(i, 0)); band = a[h - 8:h, lo:]
    xs = np.nonzero(band)[1] + lo
    f[4] = int(round((xs.min() + xs.max()) / 2))
json.dump(d, open(f'assets/sprites/{name}.json', 'w')); print([f[4] for f in d['frames']])
