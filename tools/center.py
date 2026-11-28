#!/usr/bin/env python3
"""center.py NAME i,j,... : set those frames' anchor x to the middle of the frame (airborne / lying poses)."""
import sys, json
p = f'assets/sprites/{sys.argv[1]}.json'; d = json.load(open(p))
for i in sys.argv[2].split(','): f = d['frames'][int(i)]; f[4] = round(f[2] / 2)
json.dump(d, open(p, 'w'))
