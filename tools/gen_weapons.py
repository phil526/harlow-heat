# Draws the weapon sprites (lead pipe, spiked bat, switchblade, fire bottle) as shaded pixel art.
# Side view, handle on the left, lying flat. Rendered at 4x and reduced so the edges stay clean,
# then given the same dark outline as the character sprites.
# Writes assets/sprites/weapons.png + weapons.json: frames [x, y, w, h, buttX, centreY] (butt = the handle end).
import json, math, random
from PIL import Image, ImageDraw, ImageFilter

SS = 4
OUT = (26, 13, 42, 255)          # outline colour used by the character art
random.seed(7)

def blank(w, h):
    return Image.new('RGBA', (w * SS, h * SS), (0, 0, 0, 0))

def shade_band(d, x0, x1, yc, r, cols, xs=None):
    """fill a horizontal cylinder from x0 to x1 (1x units), radius r (or r(x)), with colour bands top->bottom"""
    for X in range(int(x0 * SS), int(x1 * SS)):
        rr = r(X / SS) if callable(r) else r
        top = (yc - rr) * SS; bot = (yc + rr) * SS
        for Y in range(int(top), int(math.ceil(bot))):
            k = (Y + 0.5 - top) / max(1e-6, bot - top)
            c = cols[min(len(cols) - 1, int(k * len(cols)))]
            d.point((X, Y), fill=c)

def finish(img):
    small = img.resize((img.width // SS, img.height // SS), Image.LANCZOS)
    px = small.load(); w, h = small.size
    # harden the alpha so it reads as pixel art
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            px[x, y] = (r, g, b, 255) if a >= 110 else (0, 0, 0, 0)
    out = small.copy(); po = out.load()
    for y in range(h):
        for x in range(w):
            if px[x, y][3]: continue
            if any(0 <= x + dx < w and 0 <= y + dy < h and px[x + dx, y + dy][3] for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                po[x, y] = OUT
    return out

STEEL = [(232, 238, 246, 255), (184, 194, 208, 255), (150, 160, 176, 255), (122, 132, 148, 255), (94, 102, 118, 255), (66, 72, 88, 255)]

def pipe():
    W, H, L, yc = 102, 20, 96, 10
    im = blank(W, H); d = ImageDraw.Draw(im)
    x0 = 3
    shade_band(d, x0, x0 + L - 10, yc, 4.4, STEEL)
    # threaded coupling at the far end
    shade_band(d, x0 + L - 11, x0 + L, yc, 6.2, [(214, 220, 230, 255), (168, 176, 190, 255), (128, 136, 150, 255), (98, 104, 118, 255), (70, 74, 88, 255)])
    for X in range(int((x0 + L - 10) * SS), int((x0 + L) * SS), 3 * SS):
        d.rectangle((X, (yc - 6.2) * SS, X + SS - 1, (yc + 6.2) * SS), fill=(80, 84, 98, 255))
    # rust blotches
    for _ in range(26):
        rx = random.uniform(x0 + 28, x0 + L - 14); ry = yc + random.uniform(-3.5, 3.5); rr = random.uniform(0.7, 2.0)
        c = random.choice([(150, 78, 34, 255), (178, 102, 44, 255), (118, 60, 30, 255)])
        d.ellipse(((rx - rr) * SS, (ry - rr * 0.7) * SS, (rx + rr) * SS, (ry + rr * 0.7) * SS), fill=c)
    # bright specular line
    d.rectangle(((x0 + 28) * SS, (yc - 3.2) * SS, (x0 + L - 14) * SS, (yc - 2.6) * SS), fill=(250, 252, 255, 255))
    # black tape grip with wraps
    shade_band(d, x0, x0 + 26, yc, 4.9, [(92, 92, 104, 255), (58, 58, 68, 255), (40, 40, 48, 255), (26, 26, 32, 255)])
    for i in range(7):
        X = (x0 + 2 + i * 3.6) * SS
        d.line((X, (yc - 4.9) * SS, X + 2.2 * SS, (yc + 4.9) * SS), fill=(110, 110, 124, 255), width=SS)
    # open end of the pipe at the butt
    d.ellipse(((x0 - 1.2) * SS, (yc - 4.9) * SS, (x0 + 1.4) * SS, (yc + 4.9) * SS), fill=(40, 40, 48, 255))
    return finish(im), x0, yc

WOOD = [(246, 206, 140, 255), (226, 170, 98, 255), (204, 142, 72, 255), (176, 114, 54, 255), (138, 86, 40, 255), (102, 62, 30, 255)]

def bat():
    W, H, L, yc = 112, 30, 104, 15
    im = blank(W, H); d = ImageDraw.Draw(im)
    x0 = 3
    def r(x):
        u = x - x0
        if u < 3.5: return 5.6
        if u < 34: return 3.1
        k = min(1, (u - 34) / 52); return 3.1 + 4.6 * (k * k * (3 - 2 * k))
    shade_band(d, x0, x0 + L - 3, yc, r, WOOD)
    # rounded end cap
    re = r(x0 + L - 3)
    for X in range(int((x0 + L - 3) * SS), int((x0 + L + 4) * SS)):
        u = (X / SS - (x0 + L - 3)) / 4.2
        if u >= 1: break
        rr = re * math.sqrt(max(0, 1 - u * u))
        for Y in range(int((yc - rr) * SS), int((yc + rr) * SS)):
            k = (Y - (yc - rr) * SS) / max(1, 2 * rr * SS)
            d.point((X, Y), fill=WOOD[min(5, int(k * 6))])
    # knob
    shade_band(d, x0, x0 + 3.5, yc, 5.6, [(196, 132, 66, 255), (160, 100, 48, 255), (120, 74, 34, 255)])
    # grain
    for i in range(5):
        y = yc + random.uniform(-2.5, 3.5)
        d.line(((x0 + 40 + i * 6) * SS, y * SS, (x0 + 92) * SS, (y + random.uniform(-0.8, 0.8)) * SS), fill=(150, 96, 46, 255), width=max(1, SS // 2))
    # athletic tape on the handle
    shade_band(d, x0 + 4, x0 + 32, yc, 3.6, [(246, 244, 236, 255), (222, 218, 206, 255), (196, 190, 176, 255), (150, 144, 132, 255)])
    for i in range(8):
        X = (x0 + 5 + i * 3.4) * SS
        d.line((X, (yc - 3.6) * SS, X + 1.8 * SS, (yc + 3.6) * SS), fill=(170, 164, 150, 255), width=max(1, SS // 2))
    # nails hammered through the barrel
    for i, (nx, up) in enumerate([(60, -1), (68, 1), (75, -1), (82, 1), (89, -1), (95, 1), (98, -1)]):
        X = x0 + nx; rr = r(X); a = -0.25 if up < 0 else 0.25
        sx, sy = X, yc + up * (rr - 1.5); ex, ey = X + math.sin(a) * 2, yc + up * (rr + 5.5)
        d.line((sx * SS, sy * SS, ex * SS, ey * SS), fill=(70, 76, 90, 255), width=int(1.9 * SS))
        d.line((sx * SS, sy * SS, ex * SS, ey * SS), fill=(200, 208, 220, 255), width=int(0.9 * SS))
        d.ellipse(((sx - 1.3) * SS, (sy - 1.0) * SS, (sx + 1.3) * SS, (sy + 1.0) * SS), fill=(120, 126, 140, 255))
    return finish(im), x0, yc

def knife():
    W, H, L, yc = 56, 16, 50, 8
    im = blank(W, H); d = ImageDraw.Draw(im)
    x0 = 3
    # handle: black scales, silver bolsters, rivets
    shade_band(d, x0, x0 + 21, yc, 3.4, [(96, 96, 112, 255), (54, 54, 66, 255), (34, 34, 44, 255), (22, 22, 30, 255)])
    d.ellipse(((x0 - 1) * SS, (yc - 3.4) * SS, (x0 + 1.6) * SS, (yc + 3.4) * SS), fill=(150, 156, 170, 255))
    shade_band(d, x0 + 19, x0 + 23, yc, 4.4, [(236, 240, 246, 255), (176, 184, 198, 255), (120, 128, 144, 255)])
    for rx in (x0 + 7, x0 + 14):
        d.ellipse(((rx - 0.9) * SS, (yc - 0.9) * SS, (rx + 0.9) * SS, (yc + 0.9) * SS), fill=(196, 202, 214, 255))
    # release button
    d.rectangle(((x0 + 9) * SS, (yc - 4.2) * SS, (x0 + 12) * SS, (yc - 3.2) * SS), fill=(190, 196, 208, 255))
    # blade: straight spine, clip point, bevel
    bx0, bx1 = x0 + 23, x0 + L
    spine = [(bx0, yc - 2.6), (bx1 - 9, yc - 2.6), (bx1, yc - 1.4)]
    edge = [(bx1, yc - 1.4), (bx1 - 7, yc + 1.4), (bx0 + 3, yc + 2.8), (bx0, yc + 2.8)]
    poly = [(x * SS, y * SS) for x, y in spine + edge]
    d.polygon(poly, fill=(170, 180, 196, 255))
    d.polygon([(x * SS, y * SS) for x, y in [(bx0, yc - 2.6), (bx1 - 9, yc - 2.6), (bx1, yc - 1.4), (bx1 - 9, yc - 0.6), (bx0, yc - 0.6)]], fill=(214, 222, 234, 255))
    d.polygon([(x * SS, y * SS) for x, y in [(bx0, yc + 1.2), (bx1 - 7, yc + 0.6), (bx1 - 7, yc + 1.4), (bx0 + 3, yc + 2.8), (bx0, yc + 2.8)]], fill=(246, 250, 255, 255))
    d.line(((bx0 + 1) * SS, (yc - 2.1) * SS, (bx1 - 10) * SS, (yc - 2.1) * SS), fill=(255, 255, 255, 255), width=max(1, SS // 2))
    return finish(im), x0, yc

def bottle():
    W, H, L, yc = 40, 18, 30, 9
    im = blank(W, H); d = ImageDraw.Draw(im)
    x0 = 3
    GL = [(176, 236, 170, 255), (120, 196, 116, 255), (78, 154, 80, 255), (50, 112, 58, 255), (34, 78, 42, 255)]
    shade_band(d, x0, x0 + 17, yc, 6.0, GL)
    for X in range(int((x0 + 17) * SS), int((x0 + 22) * SS)):
        u = (X / SS - (x0 + 17)) / 5; rr = 6.0 - 3.6 * u
        for Y in range(int((yc - rr) * SS), int((yc + rr) * SS)):
            k = (Y - (yc - rr) * SS) / max(1, 2 * rr * SS); d.point((X, Y), fill=GL[min(4, int(k * 5))])
    shade_band(d, x0 + 22, x0 + 27, yc, 2.4, GL)
    # liquid line + label
    d.rectangle(((x0 + 2) * SS, (yc + 1.2) * SS, (x0 + 16) * SS, (yc + 5.4) * SS), fill=(190, 150, 50, 200))
    d.rectangle(((x0 + 4) * SS, (yc - 3.6) * SS, (x0 + 12) * SS, (yc + 3.6) * SS), fill=(226, 214, 180, 255))
    d.rectangle(((x0 + 1) * SS, (yc - 4.6) * SS, (x0 + 15) * SS, (yc - 3.8) * SS), fill=(236, 255, 236, 255))
    # rag stuffed in the neck
    d.polygon([(x * SS, y * SS) for x, y in [(x0 + 26, yc - 2.8), (x0 + 33, yc - 4.6), (x0 + 35, yc - 1.2), (x0 + 32, yc + 1.0), (x0 + 34, yc + 3.6), (x0 + 26, yc + 2.8)]], fill=(232, 222, 196, 255))
    d.line(((x0 + 27) * SS, (yc - 1) * SS, (x0 + 33) * SS, (yc + 0.4) * SS), fill=(170, 150, 120, 255), width=SS)
    return finish(im), x0, yc

parts = [pipe(), bat(), knife(), bottle()]
gap = 4; W = max(p[0].width for p in parts); H = sum(p[0].height + gap for p in parts)
sheet = Image.new('RGBA', (W, H), (0, 0, 0, 0)); frames = []; y = 0
for img, bx, cy in parts:
    sheet.paste(img, (0, y)); frames.append([0, y, img.width, img.height, bx, cy]); y += img.height + gap
sheet.save('assets/sprites/weapons.png')
json.dump({'frames': frames, 'names': ['pipe', 'bat', 'knife', 'molotov']}, open('assets/sprites/weapons.json', 'w'))
big = sheet.resize((sheet.width * 6, sheet.height * 6), Image.NEAREST)
bg = Image.new('RGBA', big.size, (60, 60, 72, 255)); bg.alpha_composite(big); bg.save('art/cut/weapons-contact.png')
print(frames)
