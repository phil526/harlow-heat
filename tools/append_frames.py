#!/usr/bin/env python3
"""Append the frames of one atlas (from cut.py) to the end of another.
usage: append_frames.py BASE_NAME EXTRA_NAME   (assets/sprites/NAME.png/.json); the extra atlas goes below the base."""
import sys, json
from PIL import Image
base, extra = sys.argv[1], sys.argv[2]
P = lambda n, e: f'assets/sprites/{n}.{e}'
A, B = Image.open(P(base, 'png')).convert('RGBA'), Image.open(P(extra, 'png')).convert('RGBA')
ja, jb = json.load(open(P(base, 'json'))), json.load(open(P(extra, 'json')))
oy = A.height + 2
out = Image.new('RGBA', (max(A.width, B.width), oy + B.height)); out.paste(A, (0, 0)); out.paste(B, (0, oy))
ja['frames'] += [[f[0], f[1] + oy] + f[2:] for f in jb['frames']]
out.save(P(base, 'png'), optimize=True); json.dump(ja, open(P(base, 'json'), 'w'))
print(base, len(ja['frames']), 'frames', out.size)
