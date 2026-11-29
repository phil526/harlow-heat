export interface Atlas { img: CanvasImageSource; frames: number[][] } // [x, y, w, h, anchorX, anchorY(feet)]

export function drawFrame(ctx: CanvasRenderingContext2D, a: Atlas, i: number, x: number, y: number, flip: boolean, s = 1, alpha = 1) {
  const f = a.frames[i] || a.frames[0];
  const [fx, fy, w, h, ax, ay] = f;
  if (alpha <= 0) return;
  const ga = ctx.globalAlpha;
  ctx.globalAlpha = ga * alpha;
  if (flip) {
    ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.scale(-s, s);
    ctx.drawImage(a.img, fx, fy, w, h, -ax, -ay, w, h);
    ctx.restore();
  } else if (s !== 1) {
    ctx.drawImage(a.img, fx, fy, w, h, Math.round(x - ax * s), Math.round(y - ay * s), w * s, h * s);
  } else {
    ctx.drawImage(a.img, fx, fy, w, h, Math.round(x - ax), Math.round(y - ay), w, h);
  }
  ctx.globalAlpha = ga;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
}

// Colour variant of an atlas: swap hue / brightness on the CPU (works on every browser, ctx.filter does not).
export function tintAtlas(a: Atlas, hueShift: number, sat = 1, bright = 1, keep?: (h: number, s: number, l: number) => boolean): Atlas {
  const img = a.img as HTMLImageElement;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height); const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] === 0) continue;
    let r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); let h = 0, s = 0; const l = (mx + mn) / 2;
    if (mx !== mn) {
      const dd = mx - mn; s = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
      h = mx === r ? (gg - b) / dd + (gg < b ? 6 : 0) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h /= 6;
    }
    if (s < 0.25 || (keep && keep(h * 360, s, l))) continue; // leave skin-ish / greys alone
    h = (h + hueShift / 360 + 1) % 1; s = Math.min(1, s * sat); const L = Math.min(1, l * bright);
    const q = L < 0.5 ? L * (1 + s) : L + s - L * s, pp = 2 * L - q;
    const t2 = (t: number) => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
    p[i] = t2(h + 1 / 3) * 255; p[i + 1] = t2(h) * 255; p[i + 2] = t2(h - 1 / 3) * 255;
  }
  g.putImageData(d, 0, 0);
  return { img: c, frames: a.frames };
}

// Draw with squash / stretch (sx, sy around the feet) and a lean (rot, radians, around the feet).
export function drawFrameX(ctx: CanvasRenderingContext2D, a: Atlas, i: number, x: number, y: number, flip: boolean, sx: number, sy: number, rot: number, alpha = 1, pivotY = 0) {
  const f = a.frames[i] || a.frames[0];
  const [fx, fy, w, h, ax, ay] = f;
  if (alpha <= 0) return;
  const ga = ctx.globalAlpha; ctx.globalAlpha = ga * alpha;
  ctx.save(); ctx.translate(Math.round(x), Math.round(y - pivotY)); if (rot) ctx.rotate(rot); ctx.scale(flip ? -sx : sx, sy);
  ctx.drawImage(a.img, fx, fy, w, h, -ax, -ay + pivotY / sy, w, h);
  ctx.restore(); ctx.globalAlpha = ga;
}

// Solid-colour silhouette of an atlas (hit flashes, afterimages). Cached per atlas + colour.
const sil = new Map<Atlas, Map<string, Atlas>>();
export function silhouette(a: Atlas, colour: string): Atlas {
  let m = sil.get(a); if (!m) { m = new Map(); sil.set(a, m); }
  let s = m.get(colour);
  if (!s) {
    const img = a.img as HTMLImageElement | HTMLCanvasElement;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
    s = { img: c, frames: a.frames }; m.set(colour, s);
  }
  return s;
}

// The sprite itself with a colour wash over it (k = how strong), for mirage afterimages that keep the body's detail
const tin = new WeakMap<Atlas, Map<string, Atlas>>();
export function tinted(a: Atlas, colour: string, k: number): Atlas {
  let m = tin.get(a); if (!m) { m = new Map(); tin.set(a, m); }
  const key = colour + k; let s = m.get(key);
  if (!s) {
    const img = a.img as HTMLImageElement | HTMLCanvasElement;
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d')!; g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = k; g.fillStyle = colour; g.fillRect(0, 0, c.width, c.height);
    s = { img: c, frames: a.frames }; m.set(key, s);
  }
  return s;
}

// Stack extra sheets under a base atlas so one image holds every frame (frames keep their indices, extras follow).
export function mergeAtlas(base: Atlas, extras: Atlas[]): Atlas {
  const imgs = [base, ...extras].map((a) => a.img as HTMLImageElement);
  const w = Math.max(...imgs.map((i) => i.width)), h = imgs.reduce((s, i) => s + i.height, 0);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const frames: number[][] = []; let oy = 0;
  [base, ...extras].forEach((a, k) => { g.drawImage(imgs[k], 0, oy); for (const f of a.frames) frames.push([f[0], f[1] + oy, f[2], f[3], f[4], f[5]]); oy += imgs[k].height; });
  return { img: c, frames };
}

// Battle damage for a boss: bruises, cuts and torn cloth painted onto a copy of the sheet, only over the sprite's own pixels.
const scars = new Map<Atlas, Atlas[]>();
export function battered(a: Atlas, level: number): Atlas {
  let arr = scars.get(a); if (!arr) { arr = []; scars.set(a, arr); }
  if (arr[level]) return arr[level];
  const img = a.img as HTMLImageElement | HTMLCanvasElement;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0); g.globalCompositeOperation = 'source-atop';
  let sd = 7; const rr = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  for (const f of a.frames) {
    const [fx, fy, w, h] = f; sd = 7;   // the same marks in the same places on every frame
    for (let i = 0; i < level * 5; i++) {   // bruises
      const x = fx + w * (0.32 + rr() * 0.36), y = fy + h * (0.1 + rr() * 0.42);
      g.fillStyle = 'rgba(80,18,70,0.5)'; g.beginPath(); g.ellipse(x, y, w * (0.05 + rr() * 0.04), h * (0.02 + rr() * 0.014), rr() * 3, 0, 7); g.fill();
    }
    g.lineCap = 'round';
    for (let i = 0; i < level * 6; i++) {   // cuts
      const x = fx + w * (0.3 + rr() * 0.4), y = fy + h * (i < 2 ? 0.1 + rr() * 0.08 : 0.2 + rr() * 0.4), L = w * (0.05 + rr() * 0.05), an = 0.5 + rr() * 2;
      g.strokeStyle = 'rgba(150,0,16,0.95)'; g.lineWidth = Math.max(3, w * 0.016); g.beginPath(); g.moveTo(x - Math.cos(an) * L, y - Math.sin(an) * L); g.lineTo(x + Math.cos(an) * L, y + Math.sin(an) * L); g.stroke();
      g.strokeStyle = 'rgba(255,120,110,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - Math.cos(an) * L + 1, y - Math.sin(an) * L - 1); g.lineTo(x + Math.cos(an) * L + 1, y + Math.sin(an) * L - 1); g.stroke();
    }
    for (let i = 0; i < (level >= 2 ? 5 : 1); i++) {   // ripped clothes
      const x = fx + w * (0.32 + rr() * 0.36), y = fy + h * (0.3 + rr() * 0.35), r = w * (0.045 + rr() * 0.03);
      g.fillStyle = 'rgba(25,10,24,0.85)'; g.beginPath();
      for (let k = 0; k < 7; k++) { const an = k / 7 * Math.PI * 2, q = r * (k % 2 ? 0.45 : 1); g.lineTo(x + Math.cos(an) * q * 1.4, y + Math.sin(an) * q); }
      g.closePath(); g.fill();
    }
  }
  arr[level] = { img: c, frames: a.frames }; return arr[level];
}
