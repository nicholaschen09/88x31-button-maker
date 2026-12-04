/* badge engine (JS port) — 88x31 animated buttons.
   Same architecture and JSON schema as badge_engine.py: Scene.render(t)
   is a pure function of time; layers declare PARAMS for auto-built UI.
   Seeded effects use mulberry32 (self-consistent, not byte-identical to
   the Python RNG). Runs in browsers and Node. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.BadgeEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
"use strict";
const W = 88, H = 31;

// ---------------------------------------------------------------- helpers
function clamp01(u) { return u < 0 ? 0 : u > 1 ? 1 : u; }
function RNG(seed) {
  let a = (seed >>> 0) + 0x9E3779B9;
  this.next = function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  this.uniform = (lo, hi) => lo + this.next() * (hi - lo);
  this.randint = (lo, hi) => lo + Math.floor(this.next() * (hi - lo + 1));
  this.choice = (arr) => arr[Math.floor(this.next() * arr.length)];
}
function hue(h) {
  h = ((h % 1) + 1) % 1;
  const i = Math.floor(h * 6), f = h * 6 - i;
  const q = 1 - f;
  const v = [[1, f, 0], [q, 1, 0], [0, 1, f], [0, q, 1], [f, 0, 1], [1, 0, q]][i % 6];
  return [Math.round(v[0] * 255), Math.round(v[1] * 255), Math.round(v[2] * 255)];
}
function lerpRGB(a, b, f) {
  return [Math.round(a[0] + (b[0] - a[0]) * f),
          Math.round(a[1] + (b[1] - a[1]) * f),
          Math.round(a[2] + (b[2] - a[2]) * f)];
}
const BAYER4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
function ditherPick(colors, v, x, y) { // cyclic
  const n = colors.length;
  let f = (((v % 1) + 1) % 1) * n;
  const i = Math.floor(f) % n, frac = f - Math.floor(f);
  return frac > (BAYER4[y & 3][x & 3] + 0.5) / 16 ? colors[(i + 1) % n] : colors[i];
}
function ditherRamp(colors, v, x, y) { // non-cyclic
  const n = colors.length;
  const f = clamp01(v) * (n - 1);
  const i = Math.min(Math.floor(f), n - 2), frac = f - i;
  return frac > (BAYER4[y & 3][x & 3] + 0.5) / 16 ? colors[i + 1] : colors[i];
}
function spinProfile(u, accelEnd = 0.18, decelStart = 0.55, settle = 0.05) {
  u = clamp01(u);
  const vmax = 1 / (0.5 * accelEnd + (decelStart - accelEnd) + 0.5 * (1 - decelStart));
  let p;
  if (u < accelEnd) p = 0.5 * vmax * u * u / accelEnd;
  else if (u < decelStart) p = 0.5 * vmax * accelEnd + vmax * (u - accelEnd);
  else {
    const s = (u - decelStart) / (1 - decelStart);
    p = 0.5 * vmax * accelEnd + vmax * (decelStart - accelEnd)
      + vmax * (1 - decelStart) * (s - 0.5 * s * s);
  }
  if (u > 0.85) {
    const w = (u - 0.85) / 0.15;
    p += settle * Math.sin(w * Math.PI) * (1 - 0.5 * w);
  }
  return p;
}
const b64decode = (s) => typeof atob !== "undefined"
  ? Uint8Array.from(atob(s), c => c.charCodeAt(0))
  : Uint8Array.from(Buffer.from(s, "base64"));
const b64encode = (u8) => {
  if (typeof btoa === "undefined") return Buffer.from(u8).toString("base64");
  let s = "";
  for (let i = 0; i < u8.length; i += 8192)
    s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(s);
};

// ---------------------------------------------------------------- frame
class Frame {
  constructor(fill) {
    this.d = new Uint8ClampedArray(W * H * 4);
    if (fill) this.fill(fill[0], fill[1], fill[2]);
  }
  fill(r, g, b) {
    const d = this.d;
    for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; }
  }
  set(x, y, c) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 4;
    this.d[o] = c[0]; this.d[o + 1] = c[1]; this.d[o + 2] = c[2]; this.d[o + 3] = 255;
  }
  get(x, y) {
    const o = (y * W + x) * 4;
    return [this.d[o], this.d[o + 1], this.d[o + 2], this.d[o + 3]];
  }
  blend(x, y, c, amt) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 4, d = this.d;
    d[o] = d[o] + (c[0] - d[o]) * amt;
    d[o + 1] = d[o + 1] + (c[1] - d[o + 1]) * amt;
    d[o + 2] = d[o + 2] + (c[2] - d[o + 2]) * amt;
  }
  scale(x, y, f, boost) { // multiply rgb (scanlines)
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 4, d = this.d;
    d[o] = d[o] * f; d[o + 1] = d[o + 1] * f; d[o + 2] = d[o + 2] * f;
  }
  clone() { const f = new Frame(); f.d.set(this.d); return f; }
  compositeRGBA(src, ox, oy, sw, sh) { // src-over of raw RGBA buffer
    for (let y = 0; y < sh; y++) {
      const ty = y + oy;
      if (ty < 0 || ty >= H) continue;
      for (let x = 0; x < sw; x++) {
        const tx = x + ox;
        if (tx < 0 || tx >= W) continue;
        const so = (y * sw + x) * 4, a = src[so + 3] / 255;
        if (a === 0) continue;
        const o = (ty * W + tx) * 4, d = this.d;
        const da = d[o + 3] / 255, outA = a + da * (1 - a);
        d[o] = (src[so] * a + d[o] * da * (1 - a)) / outA;
        d[o + 1] = (src[so + 1] * a + d[o + 1] * da * (1 - a)) / outA;
        d[o + 2] = (src[so + 2] * a + d[o + 2] * da * (1 - a)) / outA;
        d[o + 3] = outA * 255;
      }
    }
  }
}

// ---------------------------------------------------------------- font
const F = {}; // char -> 5 rows of 3-bit
(function () {
  const raw = {
    A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6],
    E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5],
    I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7],
    M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [7, 5, 5, 5, 7], P: [6, 5, 6, 4, 4],
    Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
    U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5],
    Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
    "0": [7, 5, 5, 5, 7], "1": [2, 6, 2, 2, 7], "2": [7, 1, 7, 4, 7], "3": [7, 1, 7, 1, 7],
    "4": [5, 5, 7, 1, 1], "5": [7, 4, 7, 1, 7], "6": [7, 4, 7, 5, 7], "7": [7, 1, 2, 2, 2],
    "8": [7, 5, 7, 5, 7], "9": [7, 5, 7, 1, 7],
    " ": [0, 0, 0, 0, 0], "!": [2, 2, 2, 0, 2], ".": [0, 0, 0, 0, 2], ",": [0, 0, 0, 2, 4],
    "-": [0, 0, 7, 0, 0], "+": [0, 2, 7, 2, 0], ":": [0, 2, 0, 2, 0], "'": [2, 2, 0, 0, 0],
    "?": [6, 1, 2, 0, 2], "/": [1, 1, 2, 4, 4], "_": [0, 0, 0, 0, 7],
    "(": [1, 2, 2, 2, 1], ")": [4, 2, 2, 2, 4],
    "♥": [0, 5, 7, 2, 0], "★": [2, 7, 7, 2, 5],
  };
  for (const k in raw) F[k] = raw[k];
})();
function textWidth(s, scale) { return s.length === 0 ? 0 : (s.length * 4 - 1) * (scale || 1); }
function drawTextBuf(buf, bw, bh, x, y, s, color, scale) {
  scale = scale || 1;
  let cx = x;
  const up = String(s).toUpperCase();
  for (const ch of up) {
    const rows = F[ch] || F["?"];
    for (let ry = 0; ry < 5; ry++) for (let rx = 0; rx < 3; rx++) {
      if (rows[ry] & (4 >> rx)) {
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
          const X = cx + rx * scale + sx, Y = y + ry * scale + sy;
          if (X >= 0 && X < bw && Y >= 0 && Y < bh) {
            const o = (Y * bw + X) * 4;
            buf[o] = color[0]; buf[o + 1] = color[1]; buf[o + 2] = color[2]; buf[o + 3] = 255;
          }
        }
      }
    }
    cx += 4 * scale;
  }
  return cx;
}
function drawText(img, x, y, s, color, scale) {
  return drawTextBuf(img.d, W, H, x, y, s, color, scale);
}

// ---------------------------------------------------------------- layers
function P(name, kind, def, extra, label) {
  return { name, kind, def, extra: extra || null, label: label || name.replace(/_/g, " ") };
}
class Layer {
  constructor(kw) {
    kw = kw || {};
    this.name = kw.name || this.constructor.LABEL;
    this.visible = kw.visible !== false;
    for (const p of this.constructor.PARAMS) {
      let v = kw[p.name] !== undefined ? kw[p.name] : p.def;
      this[p.name] = p.kind === "color" ? v.slice() : v;
    }
  }
  toDict() {
    const params = {};
    for (const p of this.constructor.PARAMS)
      params[p.name] = p.kind === "color" ? this[p.name].slice() : this[p.name];
    return { type: this.constructor.TYPE, name: this.name, visible: this.visible, params };
  }
  static fromDict(d) {
    const cls = REGISTRY[d.type];
    if (!cls) throw new Error("unknown layer type " + d.type);
    const kw = Object.assign({}, d.params || {});
    kw.name = d.name; kw.visible = d.visible !== false;
    if (d.frames) kw.frames = d.frames;
    return new cls(kw);
  }
}
class Scene {
  constructor(name, duration, layers) {
    this.name = name || "untitled";
    this.duration = duration || 4.0;
    this.layers = layers || [];
  }
  render(t) {
    t = this.duration > 0 ? ((t % this.duration) + this.duration) % this.duration : 0;
    const img = new Frame([0, 0, 0]);
    for (const l of this.layers) {
      if (!l.visible) continue;
      const dx = Math.round(l.offset_x || 0), dy = Math.round(l.offset_y || 0);
      if (!dx && !dy) { l.draw(img, t, this); continue; }
      const before = img.clone(), after = img.clone(), mask = new Frame();
      l.draw(after, t, this);
      l.draw(mask, t, this);
      const shifted = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const from = (y * W + x) * 4, tx = x + dx, ty = y + dy;
        if (tx < 0 || tx >= W || ty < 0 || ty >= H) continue;
        const to = (ty * W + tx) * 4;
        if (mask.d[from + 3]) {
          shifted[to] = mask.d[from]; shifted[to + 1] = mask.d[from + 1];
          shifted[to + 2] = mask.d[from + 2]; shifted[to + 3] = mask.d[from + 3];
        } else if (after.d[from] !== before.d[from] || after.d[from + 1] !== before.d[from + 1]
                   || after.d[from + 2] !== before.d[from + 2]) {
          shifted[to] = after.d[from]; shifted[to + 1] = after.d[from + 1];
          shifted[to + 2] = after.d[from + 2]; shifted[to + 3] = 255;
        }
      }
      img.compositeRGBA(shifted, 0, 0, W, H);
    }
    return img;
  }
  toDict() {
    return { name: this.name, duration: this.duration, layers: this.layers.map(l => l.toDict()) };
  }
  static fromDict(d) {
    return new Scene(d.name, d.duration, (d.layers || []).map(Layer.fromDict));
  }
}

const REGISTRY = {};
function register(cls, type, label, category, params) {
  cls.TYPE = type; cls.LABEL = label; cls.CATEGORY = category;
  cls.PARAMS = params.concat([
    P("offset_x", "int", 0, [-W, W, 1], "move X"),
    P("offset_y", "int", 0, [-H, H, 1], "move Y")]);
  REGISTRY[type] = cls;
}

// ------------------------------------------------------------ backgrounds
class Fill extends Layer {
  draw(img) { img.fill(this.color[0], this.color[1], this.color[2]); }
}
register(Fill, "Fill", "Solid fill", "background", [P("color", "color", [16, 12, 40])]);

class DitherGradient extends Layer {
  draw(img, t) {
    const colors = [this.color1, this.color2, this.color3, this.color2];
    const phase = t * this.cycle_speed;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = this.vertical ? y / (H - 1) : x / (W - 1);
      img.set(x, y, ditherPick(colors, v + phase, x, y));
    }
  }
}
register(DitherGradient, "DitherGradient", "Dither gradient", "background", [
  P("color1", "color", [40, 0, 60]), P("color2", "color", [200, 30, 120]),
  P("color3", "color", [255, 140, 0]), P("vertical", "bool", true),
  P("cycle_speed", "float", 0.25, [-2, 2, 0.05], "cycle speed")]);

class Checkerboard extends Layer {
  draw(img, t) {
    const ox = Math.floor(t * this.speed_x), oy = Math.floor(t * this.speed_y);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const on = (Math.floor((x + ox) / this.size) + Math.floor((y + oy) / this.size)) & 1;
      img.set(x, y, on ? this.color1 : this.color2);
    }
  }
}
register(Checkerboard, "Checkerboard", "Checkerboard", "background", [
  P("color1", "color", [30, 30, 60]), P("color2", "color", [12, 12, 28]),
  P("size", "int", 4, [1, 31, 1]), P("speed_x", "float", 8, [-60, 60, 1], "speed x"),
  P("speed_y", "float", 0, [-60, 60, 1], "speed y")]);

class DiagonalStripes extends Layer {
  draw(img, t) {
    const off = Math.floor(t * this.speed);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const on = Math.floor((x + y + off) / this.width) & 1;
      img.set(x, y, on ? this.color1 : this.color2);
    }
  }
}
register(DiagonalStripes, "DiagonalStripes", "Diagonal stripes", "background", [
  P("color1", "color", [255, 200, 0]), P("color2", "color", [20, 20, 20]),
  P("width", "int", 5, [1, 31, 1]), P("speed", "float", 8, [-60, 60, 1])]);

class Starfield extends Layer {
  draw(img, t) {
    img.fill(this.fill[0], this.fill[1], this.fill[2]);
    const rng = new RNG(this.seed);
    for (let i = 0; i < this.count; i++) {
      const sx = rng.uniform(1, W - 1), sy = rng.randint(1, H - 2);
      const speed = rng.choice([6, 12, 24]), ph = rng.next();
      const x = 1 + ((Math.floor(sx - t * speed) % (W - 2)) + (W - 2)) % (W - 2);
      const tw = 0.55 + 0.45 * Math.sin((t + ph * 7) * 5);
      const b = Math.floor(90 + 165 * tw * (speed / 24));
      img.set(x, sy, [b, b, Math.min(255, b + 30)]);
    }
  }
}
register(Starfield, "Starfield", "Starfield", "background", [
  P("count", "int", 22, [1, 80, 1]), P("seed", "int", 3, [0, 999, 1]),
  P("fill", "color", [8, 6, 24], null, "sky color")]);

class Plasma extends Layer {
  draw(img, t) {
    const colors = [this.color1, this.color2, this.color3, this.color2];
    const sp = t * this.speed, z = this.zoom;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = Math.sin(x / (7 / z) + sp * 2) + Math.sin(y / (5 / z) - sp * 1.5)
        + Math.sin((x + y) / (9 / z) + sp)
        + Math.sin(Math.hypot(x - 44, y - 15) / (6 / z) - sp);
      img.set(x, y, ditherPick(colors, (v + 4) / 8, x, y));
    }
  }
}
register(Plasma, "Plasma", "Plasma", "background", [
  P("color1", "color", [10, 0, 40]), P("color2", "color", [0, 140, 255]),
  P("color3", "color", [255, 60, 200]), P("speed", "float", 1.2, [0, 5, 0.1]),
  P("zoom", "float", 1.0, [0.3, 3, 0.1])]);

class Panel extends Layer {
  draw(img) {
    const x1 = Math.min(this.x + this.w, W), y1 = Math.min(this.y + this.h, H);
    for (let y = this.y; y < y1; y++) for (let x = this.x; x < x1; x++) {
      const edge = x === this.x || x === x1 - 1 || y === this.y || y === y1 - 1;
      img.set(x, y, edge && this.show_border ? this.border : this.fill);
    }
  }
}
register(Panel, "Panel", "Panel (box)", "background", [
  P("x", "int", 6, [0, W - 1, 1]), P("y", "int", 8, [0, H - 1, 1]),
  P("w", "int", 76, [1, W, 1]), P("h", "int", 15, [1, H, 1]),
  P("fill", "color", [10, 10, 10]), P("border", "color", [255, 200, 0]),
  P("show_border", "bool", true, null, "show border")]);

class MatrixRain extends Layer {
  draw(img, t) {
    if (this.opaque) img.fill(this.fill[0], this.fill[1], this.fill[2]);
    const cols = Math.floor(W / 4), rows = Math.floor(H / 6) + 1;
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    const back = this.opaque ? this.fill : [0, 0, 0];
    for (let s = 0; s < this.streams; s++) {
      const rng = new RNG(this.seed * 911 + s);
      const col = rng.randint(0, cols - 1), length = rng.randint(3, 6);
      const spd = this.speed * rng.uniform(0.6, 1.4), ph = rng.next();
      const span = rows + length + 2;
      const head = ((t * spd + ph * span) % span + span) % span;
      for (let k = 0; k <= length; k++) {
        const r = Math.floor(head) - k;
        if (r < 0 || r >= rows) continue;
        const ch = chars[(col * 7 + r * 13 + Math.floor(t * 3) * (k + 3)) % chars.length];
        const c = k === 0 ? this.head : lerpRGB(this.tail, back, (k - 1) / Math.max(length - 1, 1));
        drawText(img, col * 4, r * 6, ch, c, 1);
      }
    }
  }
}
register(MatrixRain, "MatrixRain", "Matrix rain", "background", [
  P("head", "color", [225, 255, 225]), P("tail", "color", [0, 190, 70]),
  P("fill", "color", [0, 10, 2], null, "backdrop"),
  P("opaque", "bool", true, null, "draw backdrop"),
  P("streams", "int", 12, [1, 30, 1]), P("speed", "float", 9, [1, 40, 0.5], "cells per s"),
  P("seed", "int", 21, [0, 999, 1])]);

// ------------------------------------------------------------ borders
function perimeterPoints(inset) {
  inset = inset || 0;
  const x0 = inset, y0 = inset, x1 = W - 1 - inset, y1 = H - 1 - inset;
  const pts = [];
  for (let x = x0; x < x1; x++) pts.push([x, y0]);
  for (let y = y0; y < y1; y++) pts.push([x1, y]);
  for (let x = x1; x > x0; x--) pts.push([x, y1]);
  for (let y = y1; y > y0; y--) pts.push([x0, y]);
  return pts;
}
class SolidBorder extends Layer {
  draw(img) {
    for (let i = 0; i < this.thickness; i++)
      for (const [x, y] of perimeterPoints(i)) img.set(x, y, this.color);
  }
}
register(SolidBorder, "SolidBorder", "Solid border", "border", [
  P("color", "color", [200, 200, 220]), P("thickness", "int", 1, [1, 6, 1])]);

class BevelBorder extends Layer {
  draw(img, t) {
    let light = this.light, dark = this.dark;
    if (this.pulse > 0 && Math.floor(t * this.pulse * 2) % 2) { const tmp = light; light = dark; dark = tmp; }
    for (let i = 0; i < this.thickness; i++) {
      for (let x = i; x < W - i; x++) { img.set(x, i, light); img.set(x, H - 1 - i, dark); }
      for (let y = i; y < H - i; y++) { img.set(i, y, light); img.set(W - 1 - i, y, dark); }
    }
  }
}
register(BevelBorder, "BevelBorder", "Bevel border (3D)", "border", [
  P("light", "color", [230, 230, 240]), P("dark", "color", [60, 60, 80]),
  P("thickness", "int", 2, [1, 5, 1]), P("pulse", "float", 0, [0, 4, 0.5], "pulse (Hz)")]);

class MarchingAnts extends Layer {
  draw(img, t) {
    const off = Math.floor(t * this.speed);
    perimeterPoints(this.inset).forEach(([x, y], i) => {
      const on = Math.floor((i + off) / this.dash) & 1;
      img.set(x, y, on ? this.color1 : this.color2);
    });
  }
}
register(MarchingAnts, "MarchingAnts", "Marching ants", "border", [
  P("color1", "color", [255, 255, 255]), P("color2", "color", [60, 60, 60]),
  P("dash", "int", 3, [1, 12, 1]), P("speed", "float", 12, [-60, 60, 1]),
  P("inset", "int", 0, [0, 10, 1])]);

class BorderChase extends Layer {
  draw(img, t) {
    const pts = perimeterPoints(this.inset), n = pts.length;
    if (this.show_base) for (const [x, y] of pts) img.set(x, y, this.base);
    const back = this.show_base ? this.base : [0, 0, 0];
    for (let r = 0; r < this.runners; r++) {
      const head = (t * this.speed + r * n / this.runners) % n;
      for (let k = 0; k < this.tail; k++) {
        const i = ((Math.floor(head - k) % n) + n) % n;
        const f = Math.pow(1 - k / this.tail, 2);
        img.set(pts[i][0], pts[i][1], lerpRGB(back, this.color, f));
      }
    }
  }
}
register(BorderChase, "BorderChase", "Border chase (comet)", "border", [
  P("color", "color", [0, 255, 230]), P("base", "color", [28, 22, 66]),
  P("show_base", "bool", true, null, "draw base ring"),
  P("speed", "float", 150, [10, 500, 10]), P("tail", "int", 30, [2, 120, 1]),
  P("runners", "int", 2, [1, 6, 1]), P("inset", "int", 0, [0, 10, 1])]);

class RainbowBorder extends Layer {
  draw(img, t) {
    for (let th = 0; th < this.thickness; th++) {
      const pts = perimeterPoints(this.inset + th), n = pts.length;
      pts.forEach(([x, y], i) => {
        const c = hue(i / n * this.repeats + t * this.speed);
        img.set(x, y, [c[0] * this.brightness, c[1] * this.brightness, c[2] * this.brightness]);
      });
    }
  }
}
register(RainbowBorder, "RainbowBorder", "Rainbow border", "border", [
  P("speed", "float", 0.5, [-3, 3, 0.05], "cycles per s"),
  P("repeats", "int", 1, [1, 6, 1], "rainbows around ring"),
  P("brightness", "float", 1, [0.2, 1, 0.05]),
  P("thickness", "int", 1, [1, 4, 1]), P("inset", "int", 0, [0, 10, 1])]);

class CandyStripeBorder extends Layer {
  draw(img, t) {
    const colors = [this.color1, this.color2, this.color3];
    const off = Math.floor(t * this.speed);
    perimeterPoints(this.inset).forEach(([x, y], i) => {
      img.set(x, y, colors[((Math.floor((i + off) / this.width) % 3) + 3) % 3]);
    });
  }
}
register(CandyStripeBorder, "CandyStripeBorder", "Candy stripe border", "border", [
  P("color1", "color", [255, 60, 60]), P("color2", "color", [255, 255, 255]),
  P("color3", "color", [60, 180, 90]), P("width", "int", 4, [1, 16, 1], "stripe width"),
  P("speed", "float", 10, [-60, 60, 1]), P("inset", "int", 0, [0, 10, 1])]);

class ElectricBorder extends Layer {
  draw(img, t) {
    const pts = perimeterPoints(this.inset), sp = t * this.speed;
    const inset = this.inset;
    const thresh = 3 * (1 - this.density) - 0.6;
    pts.forEach(([x, y], i) => {
      const v = Math.sin(i * 2.1 + sp * 13) + Math.sin(i * 0.7 - sp * 7.3)
        + Math.sin(i * 4.3 + sp * 3.1);
      if (v > thresh) {
        img.set(x, y, this.color);
        if (this.sparks && v > thresh + 1.4) {
          let dx = 0, dy = 0;
          if (y === inset) dy = 1; else if (y === H - 1 - inset) dy = -1;
          else if (x === inset) dx = 1; else dx = -1;
          const d = Math.floor(sp * 20 + i) % 2 ? 1 : -1;
          img.set(x + dx * d, y + dy * d, this.color);
        }
      } else img.set(x, y, this.glow);
    });
  }
}
register(ElectricBorder, "ElectricBorder", "Electric border", "border", [
  P("color", "color", [170, 220, 255], null, "arc"), P("glow", "color", [40, 60, 140]),
  P("density", "float", 0.55, [0.1, 1, 0.05]), P("speed", "float", 1, [0.1, 4, 0.1]),
  P("sparks", "bool", true), P("inset", "int", 0, [0, 10, 1])]);

class MarqueeLights extends Layer {
  draw(img, t) {
    const step = Math.floor(t * this.rate);
    perimeterPoints(this.inset).forEach(([x, y], i) => {
      if (i % this.spacing === 0) {
        const lit = ((Math.floor(i / this.spacing) - step) % this.group + this.group) % this.group === 0;
        img.set(x, y, lit ? this.on_color : this.off_color);
      } else if (this.show_base) img.set(x, y, this.base);
    });
  }
}
register(MarqueeLights, "MarqueeLights", "Marquee lights border", "border", [
  P("on_color", "color", [255, 230, 120], null, "lit bulb"),
  P("off_color", "color", [90, 60, 20], null, "unlit bulb"),
  P("base", "color", [40, 25, 10], null, "ring"),
  P("show_base", "bool", true, null, "draw ring"),
  P("spacing", "int", 4, [2, 12, 1], "bulb pitch"),
  P("group", "int", 3, [2, 6, 1], "light every Nth"),
  P("rate", "float", 8, [0.5, 30, 0.5], "steps per s"), P("inset", "int", 0, [0, 10, 1])]);

class PulseBorder extends Layer {
  draw(img, t) {
    for (let th = 0; th < this.thickness; th++) {
      const f = 0.5 + 0.5 * Math.sin(t * this.speed * 2 * Math.PI - th * 0.9);
      const c = lerpRGB(this.color2, this.color1, f);
      for (const [x, y] of perimeterPoints(this.inset + th)) img.set(x, y, c);
    }
  }
}
register(PulseBorder, "PulseBorder", "Pulse border", "border", [
  P("color1", "color", [255, 60, 130]), P("color2", "color", [40, 10, 30]),
  P("speed", "float", 1, [0.1, 5, 0.1], "pulses per s"),
  P("thickness", "int", 3, [1, 5, 1]), P("inset", "int", 0, [0, 10, 1])]);

class TwinkleBorder extends Layer {
  draw(img, t) {
    perimeterPoints(this.inset).forEach(([x, y], i) => {
      const rng = new RNG(this.seed * 31 + i);
      const ph = rng.next(), rate = rng.uniform(0.5, 1.5);
      const bright = this.rainbow ? hue(rng.next()) : this.color1;
      const tw = 0.5 + 0.5 * Math.sin((t * rate * this.speed + ph) * 2 * Math.PI);
      if (tw > 0.72) img.set(x, y, bright);
      else if (tw > 0.4) img.set(x, y, this.color2);
      else img.set(x, y, [this.color2[0] * 0.3, this.color2[1] * 0.3, this.color2[2] * 0.3]);
    });
  }
}
register(TwinkleBorder, "TwinkleBorder", "Twinkle border (fairy lights)", "border", [
  P("color1", "color", [255, 240, 170], null, "bright"),
  P("color2", "color", [140, 100, 60], null, "dim"),
  P("rainbow", "bool", false), P("speed", "float", 1, [0.2, 4, 0.1]),
  P("seed", "int", 4, [0, 999, 1]), P("inset", "int", 0, [0, 10, 1])]);

class LoadingRing extends Layer {
  draw(img, t) {
    const pts = perimeterPoints(this.inset), n = pts.length;
    const u = ((t / this.period) % 1 + 1) % 1;
    const lo = u < 0.5 ? 0 : (u - 0.5) * 2 * n;
    const hi = u < 0.5 ? u * 2 * n : n;
    pts.forEach(([x, y], i) => {
      const j = this.clockwise ? i : n - 1 - i;
      if (j >= lo && j < hi) img.set(x, y, this.color);
      else if (this.show_base) img.set(x, y, this.base);
    });
  }
}
register(LoadingRing, "LoadingRing", "Loading ring border", "border", [
  P("color", "color", [120, 255, 160]), P("base", "color", [20, 40, 26]),
  P("show_base", "bool", true, null, "draw base ring"),
  P("period", "float", 2, [0.5, 10, 0.1], "sweep period (s)"),
  P("clockwise", "bool", true), P("inset", "int", 0, [0, 10, 1])]);

class CornerBrackets extends Layer {
  draw(img, t) {
    const f = 0.5 + 0.5 * Math.sin(t * this.speed * 2 * Math.PI);
    const L = Math.max(2, Math.round(2 + (this.length - 2) * f));
    const i = this.inset;
    const corners = [[i, i, 1, 1], [W - 1 - i, i, -1, 1], [i, H - 1 - i, 1, -1],
                     [W - 1 - i, H - 1 - i, -1, -1]];
    for (const [cx, cy, dx, dy] of corners)
      for (let k = 0; k < L; k++) {
        img.set(cx + dx * k, cy, this.color);
        img.set(cx, cy + dy * k, this.color);
      }
  }
}
register(CornerBrackets, "CornerBrackets", "Corner brackets", "border", [
  P("color", "color", [0, 255, 200]), P("length", "int", 9, [3, 20, 1], "max arm length"),
  P("speed", "float", 0.8, [0.1, 4, 0.1], "pulses per s"), P("inset", "int", 0, [0, 8, 1])]);

// ------------------------------------------------------------ text
class TextLayer extends Layer {
  charColor(t, i) {
    return this.rainbow ? hue(t * 0.4 + i * 0.07) : this.color;
  }
  drawLineChars(img, x, y, s, t, i0) {
    i0 = i0 || 0;
    let cx = x;
    for (let i = 0; i < s.length; i++) {
      let dy = 0;
      if (this.animation === "wave")
        dy = Math.round(this.amount * Math.sin(t * this.speed + (i0 + i) * 0.9));
      drawText(img, cx, y + dy, s[i], this.charColor(t, i0 + i), this.scale);
      cx += 4 * this.scale;
    }
    return cx;
  }
  draw(img, t) {
    const text = String(this.text).replace(/\\n/g, "\n");
    const lineH = 5 * this.scale + this.line_gap;
    if (this.animation === "blink") {
      if (Math.floor(t * this.speed * 2) % 2) return;
      text.split("\n").forEach((line, li) =>
        this.drawLineChars(img, this.x, this.y + li * lineH, line, t));
      return;
    }
    if (this.animation === "bounce") {
      const s = text.replace(/\n/g, " ");
      const tw = textWidth(s, this.scale), th = 5 * this.scale;
      const mx = Math.max(W - tw, 1), my = Math.max(H - th, 1);
      const tri = (p, m) => { p = ((p % (2 * m)) + 2 * m) % (2 * m); return m - Math.abs(p - m); };
      this.drawLineChars(img, Math.floor(tri(t * this.speed, mx)),
        Math.floor(tri(t * this.speed * 0.62 + my * 0.7, my)), s, t);
      return;
    }
    if (this.animation === "flicker") {
      const v = Math.sin(t * 13.7) + Math.sin(t * 7.31 + 1.3) + 0.6 * Math.sin(t * 31.7);
      const on = v < 1.55;
      text.split("\n").forEach((line, li) => {
        if (on) this.drawLineChars(img, this.x, this.y + li * lineH, line, t);
        else drawText(img, this.x, this.y + li * lineH, line,
          [this.color[0] * 0.22, this.color[1] * 0.22, this.color[2] * 0.22], this.scale);
      });
      return;
    }
    if (this.animation === "scroll") {
      const s = text.replace(/\n/g, " ");
      const span = textWidth(s, this.scale) + 16;
      const x = W - ((Math.floor(t * this.speed) % span + span) % span);
      for (const base of [x - span, x, x + span]) this.drawLineChars(img, base, this.y, s, t);
      return;
    }
    if (this.animation === "typewriter") {
      const shown = Math.max(0, Math.floor(t * this.speed));
      let count = 0, cy = this.y, cursorAt = null;
      const lines = text.split("\n");
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const take = Math.max(0, Math.min(line.length, shown - count));
        const endX = this.drawLineChars(img, this.x, cy, line.slice(0, take), t, count);
        count += line.length;
        const still = count > shown;
        if (still || li === lines.length - 1) { cursorAt = [endX, cy]; if (still) break; }
        cy += lineH;
      }
      if (this.cursor && cursorAt && Math.floor(t * 2.5) % 2 === 0) {
        for (let yy = 0; yy < 5 * this.scale; yy++)
          for (let xx = 0; xx < 3 * this.scale; xx++)
            img.set(cursorAt[0] + xx, cursorAt[1] + yy, this.color);
      }
      return;
    }
    text.split("\n").forEach((line, li) =>
      this.drawLineChars(img, this.x, this.y + li * lineH, line, t));
  }
}
register(TextLayer, "TextLayer", "Text", "text", [
  P("text", "text", "HELLO WORLD"),
  P("x", "int", 6, [-88, 88, 1]), P("y", "int", 13, [-31, 31, 1]),
  P("scale", "int", 1, [1, 4, 1]), P("color", "color", [255, 255, 255]),
  P("animation", "choice", "none",
    ["none", "typewriter", "scroll", "wave", "blink", "bounce", "flicker"]),
  P("speed", "float", 11, [0.1, 120, 0.5], "speed (cps / px-s / Hz)"),
  P("amount", "float", 2, [0, 10, 0.5], "wave amount"),
  P("rainbow", "bool", false), P("cursor", "bool", true, null, "cursor (typewriter)"),
  P("line_gap", "int", 2, [0, 8, 1], "line gap")]);

class FireText extends Layer {
  draw(img, t) {
    const mask = [];
    let cx = this.x;
    for (const ch of String(this.text).toUpperCase()) {
      const rows = F[ch] || F["?"];
      for (let ry = 0; ry < 5; ry++) for (let rx = 0; rx < 3; rx++)
        if (rows[ry] & (4 >> rx))
          for (let sy = 0; sy < this.scale; sy++) for (let sx = 0; sx < this.scale; sx++)
            mask.push([cx + rx * this.scale + sx, this.y + ry * this.scale + sy]);
      cx += 4 * this.scale;
    }
    if (!mask.length) return;
    const top = new Map();
    for (const [mx, my] of mask)
      for (const nx of [mx - 1, mx, mx + 1])
        if (!top.has(nx) || my < top.get(nx)) top.set(nx, my);
    const sp = t * this.speed;
    const ramp = [this.color1, this.color1, this.color2, this.color3];
    for (const [fx, ty] of top) {
      if (fx < 0 || fx >= W) continue;
      const hcol = this.height * (0.55 + 0.45 * Math.sin(
        fx * 1.31 + sp * 5.1 + 1.7 * Math.sin(fx * 0.37 + sp * 2.2)));
      for (let dy = 1; dy < Math.floor(hcol) + 2; dy++) {
        const fy = ty - dy;
        if (fy < 0 || fy >= H) continue;
        const heat = (1 - dy / Math.max(hcol, 1)) + 0.28 * Math.sin(
          fx * 0.9 + fy * 0.7 + sp * 6 + Math.sin(fy * 0.9 + sp * 3.7 + fx * 0.23));
        if (heat <= 0.2) continue;
        img.set(fx, fy, ditherRamp(ramp, heat * 0.85, fx, fy));
      }
    }
    const flick = 0.85 + 0.15 * Math.sin(sp * 9);
    const hot = this.color3.map(c => Math.min(255, c * flick + 40));
    for (const [mx, my] of mask) img.set(mx, my, hot);
  }
}
register(FireText, "FireText", "Fire text", "text", [
  P("text", "text", "ON FIRE!"),
  P("x", "int", 13, [-88, 88, 1]), P("y", "int", 18, [-31, 31, 1]),
  P("scale", "int", 2, [1, 4, 1]), P("height", "int", 12, [2, 31, 1], "flame height"),
  P("speed", "float", 1.6, [0.2, 6, 0.1]),
  P("color1", "color", [190, 20, 0], null, "base"),
  P("color2", "color", [255, 140, 0], null, "mid"),
  P("color3", "color", [255, 240, 120], null, "tip / text")]);

// ------------------------------------------------------------ extras
class SlotReel extends Layer {
  draw(img, t) {
    const items = String(this.items).split(",").map(s => s.trim()).filter(Boolean);
    if (!items.length) items.push("?");
    const u = clamp01(t / this.spin_time);
    const total = this.spins * items.length + (this.target % items.length);
    const p = spinProfile(u) * total;
    const buf = new Uint8ClampedArray(this.w * this.h * 4);
    if (this.show_bg)
      for (let i = 0; i < buf.length; i += 4) {
        buf[i] = this.bg[0]; buf[i + 1] = this.bg[1]; buf[i + 2] = this.bg[2]; buf[i + 3] = 255;
      }
    const mid = Math.floor(this.h / 2) - Math.floor(5 * this.scale / 2);
    for (let i = Math.floor(p) - 2; i <= Math.floor(p) + 2; i++) {
      const iy = mid + Math.round((i - p) * this.item_h);
      if (iy > -6 * this.scale && iy < this.h) {
        const s = items[((i % items.length) + items.length) % items.length];
        const tx = Math.floor((this.w - textWidth(s, this.scale)) / 2);
        drawTextBuf(buf, this.w, this.h, tx, iy, s, this.color, this.scale);
      }
    }
    img.compositeRGBA(buf, this.x, this.y, this.w, this.h);
    if (this.show_frame) {
      for (let xx = this.x - 1; xx <= this.x + this.w; xx++) {
        img.set(xx, this.y - 1, this.frame); img.set(xx, this.y + this.h, this.frame);
      }
      for (let yy = this.y - 1; yy <= this.y + this.h; yy++) {
        img.set(this.x - 1, yy, this.frame); img.set(this.x + this.w, yy, this.frame);
      }
    }
  }
}
register(SlotReel, "SlotReel", "Slot reel", "extra", [
  P("items", "text", "LINUX,88X31,RETRO,GIFS!", null, "items (comma sep)"),
  P("x", "int", 26, [0, W - 1, 1]), P("y", "int", 6, [0, H - 1, 1]),
  P("w", "int", 56, [4, W, 1]), P("h", "int", 19, [4, H, 1]),
  P("item_h", "int", 14, [6, 31, 1], "item height"),
  P("target", "int", 0, [0, 30, 1], "land on item #"),
  P("spins", "int", 3, [0, 12, 1]), P("spin_time", "float", 3, [0.5, 12, 0.1], "spin time (s)"),
  P("scale", "int", 2, [1, 3, 1]), P("color", "color", [255, 220, 60]),
  P("bg", "color", [16, 12, 40], null, "window color"),
  P("show_bg", "bool", true, null, "opaque window"),
  P("frame", "color", [90, 80, 160], null, "frame color"),
  P("show_frame", "bool", true, null, "show frame")]);

class Sparkles extends Layer {
  draw(img, t) {
    const FR = [[[0, 0]],
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]],
      [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 0], [-1, 0], [0, 1], [0, -1]],
      [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]];
    for (let i = 0; i < this.count; i++) {
      const rng = new RNG(this.seed * 100 + i);
      const sx = rng.randint(6, W - 7), sy = rng.randint(4, H - 5), ph = rng.next();
      const cycle = ((t / this.period + ph) % 1 + 1) % 1;
      if (cycle < 0.55)
        for (const [dx, dy] of FR[Math.floor(cycle / 0.55 * 4) % 4])
          img.set(sx + dx, sy + dy, this.color);
    }
  }
}
register(Sparkles, "Sparkles", "Sparkles", "extra", [
  P("count", "int", 5, [1, 20, 1]), P("seed", "int", 7, [0, 999, 1]),
  P("color", "color", [255, 255, 255]), P("period", "float", 1.6, [0.4, 5, 0.1])]);

class Lightning extends Layer {
  draw(img, t) {
    const idx = Math.floor(t / this.period);
    const local = t - idx * this.period;
    if (local >= this.duration) return;
    const f = 1 - local / this.duration;
    const rng = new RNG(this.seed * 7919 + idx);
    const pts = [];
    let x = rng.randint(10, W - 10), y = 0;
    while (y < H - 1) {
      pts.push([x, y]);
      x = Math.max(1, Math.min(W - 2, x + rng.randint(-2, 2)));
      y += 1;
    }
    const branches = [];
    const nb = rng.randint(1, 3);
    for (let b = 0; b < nb; b++) {
      let [bx, by] = pts[rng.randint(3, Math.max(3, Math.floor(pts.length / 2)))];
      const dx = rng.choice([-1, 1]);
      const steps = rng.randint(3, 8);
      for (let k = 0; k < steps; k++) {
        bx = Math.max(1, Math.min(W - 2, bx + dx + rng.randint(-1, 1)));
        by += rng.randint(0, 2);
        if (by >= H) break;
        branches.push([bx, by]);
      }
    }
    if (this.flash && f > 0.55) {
      const ff = (f - 0.55) / 0.45 * 0.45;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++)
        img.blend(xx, yy, [255, 255, 255], ff);
    }
    const all = pts.concat(branches);
    for (const [bx, by] of all)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        img.blend(bx + dx, by + dy, this.glow, 0.65 * f);
    const core = lerpRGB(this.glow, this.color, Math.min(1, f * 1.6));
    for (const [bx, by] of all) img.blend(bx, by, core, Math.min(1, 0.35 + f));
  }
}
register(Lightning, "Lightning", "Lightning", "extra", [
  P("color", "color", [255, 255, 255], null, "bolt"), P("glow", "color", [130, 150, 255]),
  P("period", "float", 2, [0.3, 10, 0.1], "strike every (s)"),
  P("duration", "float", 0.35, [0.05, 1, 0.05], "flash length (s)"),
  P("flash", "bool", true, null, "screen flash"), P("seed", "int", 5, [0, 999, 1])]);

class FallingBits extends Layer {
  draw(img, t) {
    const PETAL = [[[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0]]];
    const HEART = [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]];
    const span = H + 8;
    for (let i = 0; i < this.count; i++) {
      const rng = new RNG(this.seed * 337 + i);
      const x0 = rng.uniform(0, W), ph = rng.next(), sf = rng.uniform(0.9, 2.4);
      let spd = this.speed * rng.uniform(0.6, 1.3);
      if (this.style === "rain") spd *= 4;
      const y = Math.floor(((ph * span + t * spd) % span + span) % span - 4);
      const x = Math.floor((((x0 + t * this.wind
        + this.sway * Math.sin(t * sf + ph * 6.28)) % W) + W) % W);
      const col = this.rainbow ? hue(rng.next() + t * 0.05)
        : (rng.next() < 0.7 ? this.color : this.color2);
      const st = this.style;
      if (st === "petals") {
        const v = PETAL[Math.floor(t * 3 + ph * 5) % 3];
        for (const [dx, dy] of v) img.set(x + dx, y + dy, col);
        if (v.length > 2) img.set(x + 1, y + 1, this.color2);
      } else if (st === "snow") {
        img.set(x, y, col);
        if (rng.next() > 0.7)
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
            img.set(x + dx, y + dy, this.color2);
      } else if (st === "rain") {
        const slant = this.wind > 8 ? -1 : this.wind < -8 ? 1 : 0;
        for (let k = 0; k < 3; k++) img.set(x + slant * k, y - k, col);
      } else if (st === "leaves") {
        const v = PETAL[Math.floor(t * 2 + ph * 5) % 3];
        v.forEach(([dx, dy], j) => img.set(x + dx, y + dy, j % 2 ? col : this.color2));
      } else if (st === "hearts") {
        for (const [dx, dy] of HEART) img.set(x + dx - 1, y + dy, col);
      } else if (st === "stars") {
        if (Math.floor(t * 4 + ph * 4) % 3)
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]])
            img.set(x + dx, y + dy, col);
        else img.set(x, y, col);
      } else { // confetti
        const c = !this.rainbow ? hue(rng.next()) : col;
        img.set(x, y, c); img.set(x + 1, y, c);
      }
    }
  }
}
register(FallingBits, "FallingBits", "Falling bits (petals, snow…)", "extra", [
  P("style", "choice", "petals",
    ["petals", "snow", "rain", "leaves", "hearts", "stars", "confetti"]),
  P("count", "int", 14, [1, 60, 1]), P("speed", "float", 9, [1, 120, 1], "fall speed"),
  P("sway", "float", 3, [0, 12, 0.5]), P("wind", "float", 2, [-40, 40, 1]),
  P("color", "color", [255, 170, 200]), P("color2", "color", [255, 225, 240], null, "highlight"),
  P("rainbow", "bool", false), P("seed", "int", 12, [0, 999, 1])]);

class Fireworks extends Layer {
  draw(img, t) {
    const idx = Math.floor(t / this.period), local = t - idx * this.period;
    const rng = new RNG(this.seed * 127 + idx);
    const lx = rng.randint(14, W - 14), by = rng.randint(4, 12);
    const rise = this.period * 0.3;
    const put = (x, y, c) => img.set(Math.floor(x), Math.floor(y), c);
    if (local < rise) {
      const u = local / rise;
      const ry = (H - 1) - (H - 1 - by) * (1 - Math.pow(1 - u, 2));
      put(lx, ry, [255, 255, 255]);
      put(lx, ry + 2, this.color.map(c => c * 0.6));
      put(lx, ry + 4, this.color.map(c => c * 0.3));
    } else {
      const u = (local - rise) / Math.max(this.period - rise, 0.01);
      const fade = 1 - u;
      if (fade <= 0.03) return;
      const n = this.particles;
      for (let k = 0; k < n; k++) {
        const prng = new RNG(this.seed * 127 + idx * 97 + k);
        const ang = 2 * Math.PI * k / n + prng.uniform(-0.15, 0.15);
        const v = prng.uniform(13, 21);
        const r = v * u * (1 - 0.3 * u);
        const bx = lx + Math.cos(ang) * r;
        const byy = by + Math.sin(ang) * r * 0.62 + this.gravity * u * u;
        if (u > 0.55 && (Math.floor(t * 12) + k) % 3 === 0) continue;
        const col = this.rainbow ? hue(k / n + idx * 0.13) : this.color;
        put(bx, byy, col.map(c => c * fade));
      }
    }
  }
}
register(Fireworks, "Fireworks", "Fireworks", "extra", [
  P("period", "float", 2, [0.8, 8, 0.1], "launch every (s)"),
  P("particles", "int", 14, [6, 30, 1]), P("color", "color", [255, 220, 90]),
  P("rainbow", "bool", true), P("gravity", "float", 9, [0, 30, 0.5]),
  P("seed", "int", 3, [0, 999, 1])]);

class Scanlines extends Layer {
  draw(img, t) {
    const band = (t * this.roll_speed) % (H + 12) - 6;
    for (let y = 0; y < H; y++) {
      const f = (1 - (y & 1 ? this.darkness : 0))
        * (1 + this.glow * Math.max(0, 1 - Math.abs(y - band) / 3));
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4, d = img.d;
        d[o] = Math.min(255, d[o] * f);
        d[o + 1] = Math.min(255, d[o + 1] * f);
        d[o + 2] = Math.min(255, d[o + 2] * f);
      }
    }
  }
}
register(Scanlines, "Scanlines", "CRT scanlines (post)", "extra", [
  P("darkness", "float", 0.35, [0, 1, 0.05]),
  P("roll_speed", "float", 6, [0, 40, 0.5], "roll speed"),
  P("glow", "float", 0.18, [0, 0.6, 0.02], "roll glow")]);

class Glitch extends Layer {
  draw(img, t) {
    const idx = Math.floor(t / this.period), local = t - idx * this.period;
    if (local >= this.duration) return;
    const step = Math.floor(local * 30);
    const rng = new RNG(this.seed * 571 + idx * 31 + step);
    const src = img.clone().d;
    for (let s = 0; s < this.slices; s++) {
      const y0 = rng.randint(0, H - 1), h = rng.randint(1, 4);
      const off = rng.randint(-this.strength, this.strength);
      for (let y = y0; y < Math.min(y0 + h, H); y++)
        for (let x = 0; x < W; x++) {
          const so = (y * W + (((x - off) % W) + W) % W) * 4;
          const o = (y * W + x) * 4;
          img.d[o] = src[so]; img.d[o + 1] = src[so + 1]; img.d[o + 2] = src[so + 2];
        }
    }
    if (this.rgb_split) {
      const off = rng.choice([1, 2]);
      const snap = img.clone().d;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        img.d[o] = snap[(y * W + (((x - off) % W) + W) % W) * 4];
      }
    }
  }
}
register(Glitch, "Glitch", "Glitch (post)", "extra", [
  P("period", "float", 1.4, [0.3, 8, 0.1], "burst every (s)"),
  P("duration", "float", 0.22, [0.03, 1, 0.01]), P("strength", "int", 8, [1, 30, 1]),
  P("slices", "int", 4, [1, 10, 1]), P("rgb_split", "bool", true, null, "RGB split"),
  P("seed", "int", 9, [0, 999, 1])]);

function animationPosition(layer, t) {
  return ((t * layer.animation_speed + layer.animation_phase) % 1 + 1) % 1;
}
function animationColor(layer, t, first, second) {
  const p = animationPosition(layer, t);
  const mix = layer.animation === "Color swap" ? (p < 0.5 ? 0 : 1)
    : (1 - Math.cos(2 * Math.PI * p)) / 2;
  return lerpRGB(first, second, mix);
}

class PixelArt extends Layer {
  constructor(kw) {
    super(kw);
    kw = kw || {};
    this.frames = kw.frames
      ? kw.frames.map(f => { const u = b64decode(f); const a = new Uint8ClampedArray(W * H * 4); a.set(u.subarray(0, W * H * 4)); return a; })
      : [new Uint8ClampedArray(W * H * 4)];
  }
  nFrames() { return this.frames.length; }
  setPixel(i, x, y, rgba) {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const o = (y * W + x) * 4;
    this.frames[i][o] = rgba[0]; this.frames[i][o + 1] = rgba[1];
    this.frames[i][o + 2] = rgba[2]; this.frames[i][o + 3] = rgba[3];
  }
  getPixel(i, x, y) {
    const o = (y * W + x) * 4, f = this.frames[i];
    return [f[o], f[o + 1], f[o + 2], f[o + 3]];
  }
  addFrame(dupFrom) {
    this.frames.push(dupFrom !== undefined && dupFrom !== null
      ? new Uint8ClampedArray(this.frames[dupFrom])
      : new Uint8ClampedArray(W * H * 4));
  }
  deleteFrame(i) { if (this.frames.length > 1) this.frames.splice(i, 1); }
  clearFrame(i) { this.frames[i] = new Uint8ClampedArray(W * H * 4); }
  draw(img, t) {
    const idx = Math.floor(t * this.fps) % this.frames.length;
    const src = this.frames[(idx + this.frames.length) % this.frames.length];
    if (this.animation === "Blink" && animationPosition(this, t) >= 0.5) return;
    if (this.animation === "Color fade" || this.animation === "Color swap") {
      const color = animationColor(this, t, this.color_a, this.color_b);
      const tinted = new Uint8ClampedArray(src.length);
      for (let o = 0; o < src.length; o += 4) {
        if (!src[o + 3]) continue;
        tinted[o] = color[0]; tinted[o + 1] = color[1];
        tinted[o + 2] = color[2]; tinted[o + 3] = src[o + 3];
      }
      img.compositeRGBA(tinted, 0, 0, W, H);
      return;
    }
    if (this.animation === "Pulse") {
      const scale = Math.max(0.1, 1 + this.pulse_amount * Math.sin(2 * Math.PI * animationPosition(this, t)));
      let left = W, top = H, right = -1, bottom = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!src[(y * W + x) * 4 + 3]) continue;
        left = Math.min(left, x); top = Math.min(top, y);
        right = Math.max(right, x); bottom = Math.max(bottom, y);
      }
      if (right < left) return;
      const cx = (left + right + 1) / 2, cy = (top + bottom + 1) / 2;
      const scaled = new Uint8ClampedArray(src.length);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const sx = Math.floor((x + 0.5 - cx) / scale + cx);
        const sy = Math.floor((y + 0.5 - cy) / scale + cy);
        if (sx < left || sx > right || sy < top || sy > bottom) continue;
        const from = (sy * W + sx) * 4, to = (y * W + x) * 4;
        scaled[to] = src[from]; scaled[to + 1] = src[from + 1];
        scaled[to + 2] = src[from + 2]; scaled[to + 3] = src[from + 3];
      }
      img.compositeRGBA(scaled, 0, 0, W, H);
      return;
    }
    img.compositeRGBA(src, 0, 0, W, H);
  }
  toDict() {
    const d = super.toDict();
    d.frames = this.frames.map(f => b64encode(new Uint8Array(f.buffer, 0, f.length)));
    return d;
  }
}
register(PixelArt, "PixelArt", "Pixel art (hand drawn)", "extra",
  [P("fps", "float", 8, [0.5, 60, 0.5], "frame rate"),
  P("animation", "choice", "None", ["None", "Pulse", "Color fade", "Color swap", "Blink"], "effect"),
  P("animation_speed", "float", 1, [0.1, 10, 0.1], "cycles per second"),
  P("animation_phase", "float", 0, [0, 1, 0.05], "phase offset"),
  P("pulse_amount", "float", 0.25, [0.05, 0.8, 0.05], "pulse amount"),
  P("color_a", "color", [255, 95, 168], null, "color A"),
  P("color_b", "color", [75, 225, 255], null, "color B")]);

class ShapeLayer extends Layer {
  draw(img, t) {
    if (this.animation === "Blink" && animationPosition(this, t) >= 0.5) return;
    const baseW = Math.max(1, Math.round(this.w)), baseH = Math.max(1, Math.round(this.h));
    const scale = this.animation === "Pulse"
      ? Math.max(0.1, 1 + this.pulse_amount * Math.sin(2 * Math.PI * animationPosition(this, t))) : 1;
    const w = Math.max(1, Math.round(baseW * scale)), h = Math.max(1, Math.round(baseH * scale));
    const x = Math.round(this.x + (baseW - w) / 2), y = Math.round(this.y + (baseH - h) / 2);
    const fill = this.animation === "Color fade" || this.animation === "Color swap"
      ? animationColor(this, t, this.fill, this.alternate_fill) : this.fill;
    const inside = (px, py) => {
      if (px < x || px >= x + w || py < y || py >= y + h) return false;
      const u = (px - x + 0.5) / w, v = (py - y + 0.5) / h;
      const nx = 2 * u - 1, ny = 2 * v - 1;
      switch (this.shape) {
        case "Circle": return nx * nx + ny * ny <= 1;
        case "Rhombus": return Math.abs(nx) + Math.abs(ny) <= 1;
        case "Heart": {
          const left = Math.pow((u - 0.28) / 0.26, 2) + Math.pow((v - 0.28) / 0.28, 2) <= 1;
          const right = Math.pow((u - 0.72) / 0.26, 2) + Math.pow((v - 0.28) / 0.28, 2) <= 1;
          const point = v >= 0.25 && Math.abs(u - 0.5) <= 0.5 * (1 - v) / 0.75;
          return left || right || point;
        }
        default: return true;
      }
    };
    const border = Math.max(1, Math.round(this.border_width));
    for (let py = Math.max(0, y); py < Math.min(H, y + h); py++) {
      for (let px = Math.max(0, x); px < Math.min(W, x + w); px++) {
        if (!inside(px, py)) continue;
        let edge = false;
        if (this.show_border) {
          for (let dy = -border; dy <= border && !edge; dy++)
            for (let dx = -border; dx <= border; dx++)
              if (!inside(px + dx, py + dy)) { edge = true; break; }
        }
        img.set(px, py, edge ? this.border : fill);
      }
    }
  }
}
register(ShapeLayer, "ShapeLayer", "Shape", "shape", [
  P("shape", "choice", "Rectangle", ["Rectangle", "Circle", "Rhombus", "Heart"]),
  P("x", "int", 30, [0, W - 1, 1]), P("y", "int", 4, [0, H - 1, 1]),
  P("w", "int", 28, [1, W, 1], "width"), P("h", "int", 23, [1, H, 1], "height"),
  P("fill", "color", [255, 95, 168], null, "fill color"),
  P("border", "color", [18, 18, 18], null, "border color"),
  P("show_border", "bool", false, null, "show border"),
  P("border_width", "int", 1, [1, 4, 1], "border width"),
  P("animation", "choice", "None", ["None", "Pulse", "Color fade", "Color swap", "Blink"], "effect"),
  P("animation_speed", "float", 1, [0.1, 10, 0.1], "cycles per second"),
  P("animation_phase", "float", 0, [0, 1, 0.05], "phase offset"),
  P("pulse_amount", "float", 0.25, [0.05, 0.8, 0.05], "pulse amount"),
  P("alternate_fill", "color", [75, 225, 255], null, "alternate fill")]);

const CATEGORIES = [["background", "Backgrounds"], ["shape", "Shapes"], ["border", "Borders"],
                    ["text", "Text"], ["extra", "Extras"]];

// ---------------------------------------------------------------- templates
const TEMPLATES = [
  ["Blank", () => new Scene("blank", 4, [new Fill()])],
  ["I ♥ slot machine", () => new Scene("i-heart-slot", 4.6, [
    new Starfield({ count: 20, seed: 3 }),
    new TextLayer({ name: "I", text: "I", x: 6, y: 8, scale: 2, color: [255, 255, 255] }),
    new TextLayer({ name: "heart", text: "♥", x: 12, y: 8, scale: 2, color: [255, 60, 90] }),
    new SlotReel({}), new BorderChase({})])],
  ["Terminal typewriter", () => new Scene("terminal", 4, [
    new Fill({ color: [6, 14, 8] }),
    new Checkerboard({ color1: [10, 40, 16], color2: [6, 14, 8], size: 3, speed_x: 10, speed_y: 0 }),
    new Panel({ x: 1, y: 1, w: 86, h: 23, fill: [6, 14, 8], show_border: false }),
    new TextLayer({ text: "BEST VIEWED\\nWITH EYES", x: 6, y: 5, color: [140, 255, 140], animation: "typewriter", speed: 11 }),
    new MarchingAnts({ color1: [160, 255, 160], color2: [20, 60, 25], dash: 3, speed: 14 })])],
  ["Lava marquee", () => new Scene("lava-marquee", 6, [
    new DitherGradient({}),
    new TextLayer({ text: "WELCOME TO MY HOMEPAGE!", x: 0, y: 11, scale: 2, color: [255, 255, 255], animation: "scroll", speed: 40 }),
    new Sparkles({ count: 4, seed: 11, period: 1.8 })])],
  ["Under construction", () => new Scene("under-construction", 3, [
    new DiagonalStripes({}),
    new Panel({ x: 4, y: 9, w: 80, h: 13, fill: [10, 10, 10], border: [255, 200, 0] }),
    new TextLayer({ text: "UNDER CONSTRUCTION", x: 9, y: 13, color: [255, 200, 0], animation: "blink", speed: 1.2 })])],
  ["NEW! starburst", () => new Scene("new-starburst", 4, [
    new Starfield({ count: 26, seed: 9, fill: [10, 4, 20] }),
    new TextLayer({ text: "NEW!", x: 29, y: 10, scale: 3, color: [255, 255, 0], animation: "wave", speed: 6, amount: 2, rainbow: true }),
    new Sparkles({ count: 6, seed: 4, period: 1.4 }),
    new BevelBorder({ light: [200, 160, 255], dark: [60, 20, 100], thickness: 1 })])],
  ["Thunderstorm", () => new Scene("thunderstorm", 6, [
    new DitherGradient({ color1: [18, 20, 38], color2: [38, 42, 66], color3: [24, 26, 46], cycle_speed: 0 }),
    new FallingBits({ style: "rain", count: 22, speed: 16, sway: 0, wind: 14, color: [150, 180, 230], color2: [100, 130, 190], seed: 8 }),
    new Lightning({ period: 2, duration: 0.35, seed: 5 }),
    new TextLayer({ text: "STORMY", x: 5, y: 22, color: [210, 225, 255], animation: "flicker", speed: 1 })])],
  ["Sakura petals", () => new Scene("sakura", 8, [
    new DitherGradient({ color1: [255, 226, 238], color2: [244, 214, 250], color3: [214, 226, 252], cycle_speed: 0.04 }),
    new TextLayer({ text: "SAKURA", x: 32, y: 20, color: [178, 60, 110], animation: "wave", speed: 2.2, amount: 1 }),
    new FallingBits({ style: "petals", count: 16, speed: 6, sway: 4, wind: 3, color: [255, 150, 190], color2: [255, 224, 238] })])],
  ["Fire text", () => new Scene("fire-text", 4, [
    new Fill({ color: [8, 2, 0] }), new FireText({}),
    new SolidBorder({ color: [60, 12, 0], thickness: 1 })])],
  ["Matrix rain", () => new Scene("matrix", 6, [
    new MatrixRain({}),
    new TextLayer({ text: "WAKE UP...", x: 6, y: 13, color: [190, 255, 190], animation: "typewriter", speed: 6 })])],
  ["Fireworks", () => new Scene("fireworks", 4, [
    new Starfield({ count: 14, seed: 6, fill: [6, 4, 18] }),
    new Fireworks({}),
    new TextLayer({ text: "PARTY!", x: 32, y: 23, color: [255, 230, 120], animation: "wave", speed: 5, amount: 1, rainbow: true })])],
  ["Cyber CRT glitch", () => new Scene("cyber-crt", 5, [
    new Plasma({ color1: [20, 0, 40], color2: [0, 80, 160], color3: [200, 0, 180] }),
    new TextLayer({ text: "CYBER", x: 25, y: 11, scale: 2, color: [0, 255, 255] }),
    new Glitch({}), new Scanlines({})])],
  ["Fairy lights", () => new Scene("fairy-lights", 6, [
    new Fill({ color: [10, 8, 26] }),
    new FallingBits({ style: "snow", count: 12, speed: 4, sway: 2, wind: 1, color: [220, 230, 255], color2: [150, 165, 210], seed: 2 }),
    new TextLayer({ text: "COZY", x: 29, y: 11, scale: 2, color: [255, 214, 150], animation: "wave", speed: 2, amount: 1 }),
    new TwinkleBorder({ rainbow: true })])],
  ["Arcade marquee", () => new Scene("arcade", 5, [
    new Fill({ color: [14, 4, 18] }),
    new TextLayer({ text: "INSERT", x: 32, y: 6, color: [255, 80, 80], animation: "blink", speed: 1 }),
    new TextLayer({ text: "COIN", x: 36, y: 17, color: [255, 220, 80], animation: "blink", speed: 1 }),
    new Sparkles({ count: 3, seed: 5, period: 2, color: [255, 200, 255] }),
    new MarqueeLights({})])],
  ["Guestbook", () => new Scene("guestbook", 4, [
    new Checkerboard({ color1: [248, 236, 195], color2: [232, 214, 166], size: 4 }),
    new Panel({ x: 2, y: 3, w: 84, h: 25, fill: [255, 250, 224], border: [35, 44, 60] }),
    new TextLayer({ text: "SIGN MY", x: 17, y: 6, scale: 2, color: [35, 44, 60] }),
    new TextLayer({ text: "GUESTBOOK", x: 12, y: 19, color: [190, 45, 80] }),
    new BevelBorder({ light: [255, 255, 245], dark: [100, 75, 50], thickness: 1 })])],
  ["Now playing", () => new Scene("now-playing", 4, [
    new Fill({ color: [10, 15, 23] }),
    new Panel({ x: 2, y: 3, w: 84, h: 25, fill: [20, 32, 43], border: [68, 208, 178] }),
    new TextLayer({ text: "NOW PLAYING", x: 6, y: 6, color: [115, 245, 204], animation: "pulse", speed: 1.5 }),
    new TextLayer({ text: "SIDE A / TRACK 01", x: 6, y: 19, color: [238, 242, 226] }),
    new MarqueeLights({ color: [245, 196, 74] })])],
  ["Email me", () => new Scene("email-me", 4, [
    new Fill({ color: [247, 241, 222] }),
    new DiagonalStripes({ color1: [255, 255, 255], color2: [220, 230, 224], size: 5, speed: 0 }),
    new Panel({ x: 3, y: 4, w: 82, h: 23, fill: [255, 255, 255], border: [24, 50, 55] }),
    new TextLayer({ text: "EMAIL ME", x: 20, y: 7, scale: 2, color: [24, 50, 55] }),
    new TextLayer({ text: "hello@my.site", x: 13, y: 21, color: [190, 54, 100] }),
    new SolidBorder({ color: [24, 50, 55], thickness: 1 })])],
  ["Webring member", () => new Scene("webring-member", 5, [
    new Starfield({ count: 16, seed: 21, fill: [10, 18, 38] }),
    new Panel({ x: 2, y: 4, w: 84, h: 23, fill: [16, 29, 55], border: [113, 207, 240] }),
    new TextLayer({ text: "WEBRING", x: 18, y: 7, scale: 2, color: [255, 237, 130] }),
    new TextLayer({ text: "MEMBER  //  1999", x: 12, y: 21, color: [170, 224, 245] }),
    new BevelBorder({ light: [185, 231, 250], dark: [40, 78, 118], thickness: 1 })])],
  ["Pixel garden", () => new Scene("pixel-garden", 6, [
    new DitherGradient({ color1: [22, 68, 50], color2: [12, 35, 42], color3: [74, 115, 55], cycle_speed: 0.03 }),
    new Starfield({ count: 9, seed: 33, color: [255, 226, 135] }),
    new TextLayer({ text: "GROW SLOW", x: 7, y: 12, scale: 2, color: [255, 247, 208], animation: "wave", speed: 2, amount: 1 }),
    new TwinkleBorder({ rainbow: false })])],
];

// ---------------------------------------------------------------- GIF export
function lzwEncode(indices, minCodeSize) {
  const CLEAR = 1 << minCodeSize, END = CLEAR + 1;
  let codeSize = minCodeSize + 1, next = END + 1;
  let dict = new Map();
  const out = [];
  let cur = 0, curBits = 0;
  const emit = (code) => {
    cur |= code << curBits; curBits += codeSize;
    while (curBits >= 8) { out.push(cur & 255); cur >>>= 8; curBits -= 8; }
  };
  emit(CLEAR);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = prefix * 256 + k;
    if (dict.has(key)) prefix = dict.get(key);
    else {
      emit(prefix);
      if (next === 4096) {
        emit(CLEAR);
        dict = new Map(); next = END + 1; codeSize = minCodeSize + 1;
      } else {
        if (next === (1 << codeSize)) codeSize++;
        dict.set(key, next++);
      }
      prefix = k;
    }
  }
  emit(prefix); emit(END);
  if (curBits > 0) out.push(cur & 255);
  return out;
}

function exportGIF(scene, fps) {
  fps = Math.min(fps || 25, 50);
  const n = Math.max(1, Math.round(scene.duration * fps));
  const frames = [];
  for (let i = 0; i < n; i++) frames.push(scene.render(i / fps).d);
  // exact global palette if it fits, else RGB332 fallback
  const seen = new Map();
  let exact = true;
  for (const d of frames) {
    for (let o = 0; o < d.length; o += 4) {
      const key = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
      if (!seen.has(key)) {
        if (seen.size >= 256) { exact = false; break; }
        seen.set(key, seen.size);
      }
    }
    if (!exact) break;
  }
  const pal = new Uint8Array(256 * 3);
  let lookup;
  if (exact) {
    for (const [key, idx] of seen) {
      pal[idx * 3] = key >> 16; pal[idx * 3 + 1] = (key >> 8) & 255; pal[idx * 3 + 2] = key & 255;
    }
    lookup = (r, g, b) => seen.get((r << 16) | (g << 8) | b);
  } else {
    for (let i = 0; i < 256; i++) { // RGB 3-3-2
      pal[i * 3] = ((i >> 5) & 7) * 255 / 7;
      pal[i * 3 + 1] = ((i >> 2) & 7) * 255 / 7;
      pal[i * 3 + 2] = (i & 3) * 255 / 3;
    }
    lookup = (r, g, b) => ((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6);
  }
  const bytes = [];
  const push = (...vals) => { for (const v of vals) bytes.push(v & 255); };
  const push16 = (v) => { push(v & 255, (v >> 8) & 255); };
  // header + logical screen descriptor + GCT (256, 8 bits/color-index)
  for (const c of "GIF89a") push(c.charCodeAt(0));
  push16(W); push16(H); push(0xF7, 0, 0);
  for (const b of pal) push(b);
  // NETSCAPE loop forever
  push(0x21, 0xFF, 11);
  for (const c of "NETSCAPE2.0") push(c.charCodeAt(0));
  push(3, 1); push16(0); push(0);
  const delay = Math.round(100 / fps);
  for (const d of frames) {
    push(0x21, 0xF9, 4, 0x04); push16(delay); push(0, 0); // GCE, disposal 1
    push(0x2C); push16(0); push16(0); push16(W); push16(H); push(0); // image descriptor
    const idx = new Uint8Array(W * H);
    for (let p = 0, o = 0; p < idx.length; p++, o += 4)
      idx[p] = lookup(d[o], d[o + 1], d[o + 2]);
    push(8); // LZW min code size
    const lzw = lzwEncode(idx, 8);
    for (let i = 0; i < lzw.length; i += 255) {
      const chunk = lzw.slice(i, i + 255);
      push(chunk.length); for (const b of chunk) push(b);
    }
    push(0);
  }
  push(0x3B);
  return new Uint8Array(bytes);
}

return { W, H, Frame, Layer, Scene, REGISTRY, CATEGORIES, TEMPLATES,
         exportGIF, textWidth, drawText, RNG, hue, b64encode, b64decode };
});
