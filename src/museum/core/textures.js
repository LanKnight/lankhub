// Procedural textures — everything the architecture is made of is generated here,
// so the museum ships no material images of its own.
import * as THREE from 'three';
import { theme } from './theme.js';

/* ── tiny deterministic RNG + value noise ─────────────────────────── */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoiseField(size, seed) {
  const rnd = mulberry32(seed);
  const f = new Float32Array(size * size);
  for (let i = 0; i < f.length; i++) f[i] = rnd();
  return (x, y) => {
    const xi = ((Math.floor(x) % size) + size) % size;
    const yi = ((Math.floor(y) % size) + size) % size;
    const x1 = (xi + 1) % size, y1 = (yi + 1) % size;
    const xf = x - Math.floor(x), yf = y - Math.floor(y);
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = f[yi * size + xi], b = f[yi * size + x1];
    const c = f[y1 * size + xi], d = f[y1 * size + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function fbm(noise, x, y, oct = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += noise(x * f, y * f) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return s / norm;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function finish(c, { repeat, srgb = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/* ── 墙体主材质：带竖向水痕与细颗粒的石材 / 灰泥 ─────────────── */
export function inkStone({ size = 512, seed = 7, base = 0.185, streak = 0.5, lo = 0.05, hi = 0.5, tint = [238, 243, 255] } = {}) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const n = makeNoiseField(64, seed);
  const n2 = makeNoiseField(64, seed + 91);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      // large cloudy ink blotches
      const cloud = fbm(n, u * 5, v * 5, 4);
      // vertical water streaks — stretched along v
      const drip = fbm(n2, u * 18, v * 2.0, 3);
      // fine grain
      const grain = fbm(n, u * 56, v * 56, 2);

      let l = base + (cloud - 0.5) * 0.075 + (drip - 0.5) * 0.05 * streak + (grain - 0.5) * 0.03;
      l = Math.max(lo, Math.min(hi, l));

      const i = (y * size + x) * 4;
      img.data[i] = l * tint[0];
      img.data[i + 1] = l * tint[1];
      img.data[i + 2] = l * tint[2];
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Roughness companion for inkStone: streaks are smoother (wetter). */
export function inkStoneRough({ size = 512, seed = 7 } = {}) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const n = makeNoiseField(64, seed + 31);
  const n2 = makeNoiseField(64, seed + 57);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const cloud = fbm(n, u * 5, v * 5, 4);
      const drip = fbm(n2, u * 18, v * 2.0, 3);
      const r = 0.66 + (cloud - 0.5) * 0.26 - (drip - 0.5) * 0.3;
      const i = (y * size + x) * 4;
      const val = Math.max(0.28, Math.min(0.95, r)) * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = val;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* ── 宣纸：卷轴、画框卡纸、展签 ─────────────────────────────── */
export function ricePaper({ w = 512, h = 1024, seed = 3, tint = [238, 231, 214], fibre = 0.5 } = {}) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const n = makeNoiseField(64, seed);
  const n2 = makeNoiseField(64, seed + 13);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      const cloud = fbm(n, u * 5, v * 9, 4);
      const fib = fbm(n2, u * 70, v * 12, 2);
      const fib2 = fbm(n2, u * 12, v * 70, 2);
      const l = 0.9 + (cloud - 0.5) * 0.14 + ((fib + fib2) * 0.5 - 0.5) * 0.09 * fibre;
      const i = (y * w + x) * 4;
      img.data[i] = Math.min(255, tint[0] * l);
      img.data[i + 1] = Math.min(255, tint[1] * l);
      img.data[i + 2] = Math.min(255, tint[2] * l);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* ── 柔光斑：fake light pool（加色贴花） ───────────────────────── */
export function softPool({ size = 256, inner = 0.0, power = 2.2 } = {}) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x / size - 0.5) * 2, dy = (y / size - 0.5) * 2;
      const d = Math.sqrt(dx * dx + dy * dy);
      let a = Math.max(0, 1 - d);
      a = Math.pow(a, power);
      if (inner > 0) a *= Math.min(1, Math.max(0, (d - inner) / (1 - inner)) * 2.2);
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ── 竖向渐隐条：光柱 / 门洞透光 ─────────────────────────────── */
export function shaftGradient({ h = 256, w = 64, falloff = 1.6, edge = 0.7 } = {}) {
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1), v = y / (h - 1);
      // bright at top (v=0), fading downward
      const along = Math.pow(1 - v, falloff);
      // soft horizontal edges
      const e = Math.pow(Math.sin(u * Math.PI), edge);
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = along * e * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ── 圆点：尘埃 / 墨粒 ─────────────────────────────────────── */
export function dotSprite(size = 64) {
  const c = canvas(size, size);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ── 共享材质 ───────────────────────────────────────────────── */
let _cache = null;

export function materials() {
  if (_cache) return _cache;
  const T = theme();

  const stoneC = inkStone({ seed: 7, ...T.stone });
  const stoneR = inkStoneRough({ seed: 7 });

  const stoneTex = (rx, ry, s = 1) => {
    const t = finish(stoneC, { repeat: [rx, ry], srgb: true });
    const r = finish(stoneR, { repeat: [rx, ry] });
    return { t, r, s };
  };

  const stone = (rx = 2, ry = 1) => {
    const { t, r } = stoneTex(rx, ry);
    return new THREE.MeshStandardMaterial({
      map: t, roughnessMap: r, roughness: 1, metalness: 0.06,
      color: 0xffffff,
    });
  };

  _cache = {
    /** wall stone, tiled per metre */
    stone,
    /** darker, smoother stone for plinths / frames */
    dark: new THREE.MeshStandardMaterial({ color: T.dark, roughness: 0.62, metalness: 0.15 }),
    /** black lacquer */
    lacquer: new THREE.MeshStandardMaterial({ color: T.lacquer, roughness: 0.24, metalness: 0.35 }),
    /** brushed dark bronze */
    bronze: new THREE.MeshStandardMaterial({ color: T.bronze, roughness: 0.42, metalness: 0.85 }),
    /** cinnabar lacquer */
    cinnabar: new THREE.MeshStandardMaterial({
      color: T.cinnabar.color, roughness: 0.38, metalness: 0.1,
      emissive: T.cinnabar.emissive, emissiveIntensity: T.cinnabar.intensity,
    }),
    /** paper */
    paper: new THREE.MeshStandardMaterial({
      map: finish(ricePaper({ w: 256, h: 512, seed: 5 }), { repeat: [1, 1], srgb: true }),
      roughness: 0.94, metalness: 0,
    }),
    /** self-lit paper (scrolls) */
    paperLit: new THREE.MeshStandardMaterial({
      map: finish(ricePaper({ w: 256, h: 512, seed: 5 }), { repeat: [1, 1], srgb: true }),
      roughness: 0.94, metalness: 0,
      emissive: 0xffffff, emissiveIntensity: T.paperGlow,
    }),
    pool: softPool({ power: 2.4 }),
    poolSoft: softPool({ power: 1.4 }),
    shaft: shaftGradient({ falloff: 1.5, edge: 0.9 }),
    dot: dotSprite(64),
  };
  return _cache;
}
