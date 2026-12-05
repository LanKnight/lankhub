// Architecture kit. Every room is assembled from a handful of primitives that
// are merged into a few meshes per room, so the whole museum stays cheap to
// draw twice (once for the water's reflection).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { materials } from '../core/textures.js';
import { theme } from '../core/theme.js';

const TILE = 4.0;   // metres per stone-texture repeat

/** Rewrite UVs so textures tile in world units regardless of box size. */
export function worldUV(geo, tile = TILE) {
  const pos = geo.attributes.position;
  const nor = geo.attributes.normal;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    if (nx > 0.5) uv.setXY(i, z / tile, y / tile);
    else if (ny > 0.5) uv.setXY(i, x / tile, z / tile);
    else uv.setXY(i, x / tile, y / tile);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Accumulates geometry by material, then merges. Use one Builder per room.
 */
export class Builder {
  constructor(name = 'room') {
    this.name = name;
    this.buckets = new Map();   // material -> geometry[]
    this.meshes = [];
  }

  add(geo, mat) {
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
    return this;
  }

  /** Axis-aligned box centred at (x, y, z). */
  box(x, y, z, w, h, d, mat, rotY = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    worldUV(g);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    return this.add(g, mat);
  }

  /** Wall running along X at depth z, from x0 to x1, standing on the floor. */
  wallX(z, x0, x1, h, { thick = 0.8, door = null, mat } = {}) {
    const m = mat || materials().stone(1, 1);
    const span = Math.abs(x1 - x0);
    const cx = (x0 + x1) / 2;
    if (!door) {
      this.box(cx, h / 2, z, span, h, thick, m);
      return this;
    }
    const dl = door.x - door.w / 2, dr = door.x + door.w / 2;
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    if (dl > a0) this.box((a0 + dl) / 2, h / 2, z, dl - a0, h, thick, m);
    if (dr < a1) this.box((dr + a1) / 2, h / 2, z, a1 - dr, h, thick, m);
    if (door.h < h) this.box(door.x, (door.h + h) / 2, z, door.w, h - door.h, thick, m);
    return this;
  }

  /** Wall running along Z at x, from z0 to z1. */
  wallZ(x, z0, z1, h, { thick = 0.8, door = null, mat } = {}) {
    const m = mat || materials().stone(1, 1);
    const span = Math.abs(z1 - z0);
    const cz = (z0 + z1) / 2;
    if (!door) {
      this.box(x, h / 2, cz, thick, h, span, m);
      return this;
    }
    const dl = door.z - door.w / 2, dr = door.z + door.w / 2;
    const a0 = Math.min(z0, z1), a1 = Math.max(z0, z1);
    if (dl > a0) this.box(x, h / 2, (a0 + dl) / 2, thick, h, dl - a0, m);
    if (dr < a1) this.box(x, h / 2, (dr + a1) / 2, thick, h, a1 - dr, m);
    if (door.h < h) this.box(x, (door.h + h) / 2, door.z, thick, h - door.h, door.w, m);
    return this;
  }

  /** A free-standing wall panel of arbitrary orientation. */
  panel(x, y, z, w, h, { thick = 0.8, rotY = 0, mat } = {}) {
    const m = mat || materials().stone(1, 1);
    return this.box(x, y, z, w, h, thick, m, rotY);
  }

  column(x, z, w, h, { mat, d = w } = {}) {
    const m = mat || materials().stone(1, 1);
    return this.box(x, h / 2, z, w, h, d, m);
  }

  cylinder(x, y, z, r, h, mat, seg = 28) {
    const g = new THREE.CylinderGeometry(r, r, h, seg, 1);
    worldUV(g);
    g.translate(x, y, z);
    return this.add(g, mat);
  }

  /** Flat slab (floor plate, ceiling, plinth top). */
  slab(x, y, z, w, d, thick, mat) {
    return this.box(x, y, z, w, thick, d, mat);
  }

  /** Finish: merge each bucket into a single mesh and add it to `parent`. */
  build(parent, { castShadow = false, receiveShadow = true } = {}) {
    const group = new THREE.Group();
    group.name = this.name;
    for (const [mat, list] of this.buckets) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
      this.meshes.push(mesh);
      list.forEach((g) => g.dispose());
    }
    this.buckets.clear();
    parent.add(group);
    return group;
  }
}

/* ── light-emitting dressing ─────────────────────────────────────── */

/**
 * A soft additive pool of light on a surface — the visible "footprint" of a
 * lamp, without paying for a real light. Scaled by the theme: in daylight the
 * same patch would clip to white.
 */
export function lightPool(w, d, { color = 0xfff0d8, opacity = 0.5, soft = false } = {}) {
  const M = materials();
  const mat = new THREE.MeshBasicMaterial({
    map: soft ? M.poolSoft : M.pool,
    color, transparent: true, opacity: opacity * theme().fx.pool,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.renderOrder = 2;
  return m;
}

/** Lay a pool flat on the water (just above it). */
export function floorPool(x, z, w, d, o) {
  const m = lightPool(w, d, o);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.012, z);
  return m;
}

/** Stand a pool against a wall. `face` is the outward normal direction. */
export function wallPool(x, y, z, w, h, face, o) {
  const m = lightPool(w, h, o);
  m.position.set(x, y, z);
  m.rotation.y = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[face] ?? 0;
  return m;
}

/**
 * A volumetric shaft: a few crossed additive quads that fade along their
 * length. Cheap, and it reads as light in fog.
 */
export function lightShaft({ radius = 3, height = 14, color = 0xdfe8ff, opacity = 0.14, blades = 3 } = {}) {
  const M = materials();
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: M.shaft,
    color, transparent: true, opacity: opacity * theme().fx.shaft,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  for (let i = 0; i < blades; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, height), mat);
    m.position.y = height / 2;
    m.rotation.y = (i / blades) * Math.PI;
    m.renderOrder = 3;
    g.add(m);
  }
  return g;
}

/** A glowing frame around a doorway — the visual promise of the next room. */
export function portalGlow({ w, h, color = 0xffe2b8, opacity = 0.22 } = {}) {
  const M = materials();
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    map: M.shaft,
    color, transparent: true, opacity: opacity * theme().fx.portal,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, h * 1.15), mat);
  m.position.y = h * 0.55;
  m.renderOrder = 3;
  g.add(m);
  return g;
}

/** Bronze reveal lining a doorway, so the opening reads as built, not cut. */
export function doorFrame({ w, h, depth = 1.0, mat } = {}) {
  const m = mat || materials().bronze;
  const g = new THREE.Group();
  const t = 0.09;
  const left = new THREE.Mesh(new THREE.BoxGeometry(t, h, depth), m);
  left.position.set(-w / 2 + t / 2, h / 2, 0);
  const right = left.clone(); right.position.x = w / 2 - t / 2;
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, t, depth), m);
  top.position.set(0, h - t / 2, 0);
  g.add(left, right, top);
  return g;
}
