// Texture loading with a small cache and deferred "near the visitor" loading,
// so a hundred photographs never all sit on the GPU at once.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();

/** Load (or fetch from cache) a texture. Returns a promise. */
export function loadTexture(url, { srgb = true, aniso = 8 } = {}) {
  if (cache.has(url)) return cache.get(url);
  const p = new Promise((resolve) => {
    loader.load(
      url,
      (t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = aniso;
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      () => {
        console.warn('[art] failed to load', url);
        const blank = new THREE.DataTexture(new Uint8Array([10, 12, 14, 255]), 1, 1);
        blank.needsUpdate = true;
        resolve(blank);
      },
    );
  });
  cache.set(url, p);
  return p;
}

/** Load an <img> for canvas compositing (screen textures, contact sheets). */
export function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Bump progress and yield to the browser so the loading bar can paint.
 * @param {(n:number, label?:string)=>void} report
 */
export function tick(report, n, label) {
  report?.(n, label);
  return new Promise((r) => requestAnimationFrame(() => r()));
}

export function textureStats() {
  return { cached: cache.size };
}
