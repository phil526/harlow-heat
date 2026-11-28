import sys
from PIL import Image
src, dst, q = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src)
if im.mode not in ('RGB', 'RGBA'): im = im.convert('RGBA')
im.save(dst, 'WEBP', quality=q, method=6, alpha_quality=100)
