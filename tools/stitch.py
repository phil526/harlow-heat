#!/usr/bin/env python3
"""stitch.py OUT W H file:ox:oy ... — paste viewport screenshots (taken at native size with offsets) into one image. Last paste wins."""
import sys
from PIL import Image
out, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
im = Image.new('RGB', (W, H), (0, 255, 0))
for a in sys.argv[4:]:
    f, ox, oy = a.rsplit(':', 2)
    t = Image.open(f).convert('RGB')
    im.paste(t.crop((0, 0, min(t.width, W - int(ox)), min(t.height, H - int(oy)))), (int(ox), int(oy)))
im.save(out)
