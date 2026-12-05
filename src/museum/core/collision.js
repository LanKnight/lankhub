// Walkable space. The museum is a union of axis-aligned rectangles and circles
// (rooms plus doorways); anything outside is wall. Simple, exact, and it lets
// click-to-walk clamp a target to the nearest place you may stand.

export class Walkable {
  constructor(margin = 0.42) {
    this.margin = margin;
    /** @type {Array<{t:'r',x0:number,x1:number,z0:number,z1:number}>} */
    this.rects = [];
    /** @type {Array<{t:'c',x:number,z:number,r:number}>} */
    this.circles = [];
    /** @type {Array<{x0:number,x1:number,z0:number,z1:number}>} solid obstacles */
    this.blocks = [];
  }

  rect(x0, x1, z0, z1) {
    this.rects.push({
      t: 'r',
      x0: Math.min(x0, x1) + this.margin, x1: Math.max(x0, x1) - this.margin,
      z0: Math.min(z0, z1) + this.margin, z1: Math.max(z0, z1) - this.margin,
    });
    return this;
  }

  circle(x, z, r) {
    this.circles.push({ t: 'c', x, z, r: Math.max(0.1, r - this.margin) });
    return this;
  }

  /** A solid plinth / stele the visitor walks around. */
  block(x0, x1, z0, z1) {
    this.blocks.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
    return this;
  }

  blockCircle(x, z, r) {
    this.blocks.push({ cx: x, cz: z, r });
    return this;
  }

  ok(x, z) {
    for (const b of this.blocks) {
      if (b.r !== undefined) {
        if ((x - b.cx) ** 2 + (z - b.cz) ** 2 < b.r * b.r) return false;
      } else if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return false;
    }
    for (const r of this.rects) {
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true;
    }
    for (const c of this.circles) {
      if ((x - c.x) ** 2 + (z - c.z) ** 2 <= c.r * c.r) return true;
    }
    return false;
  }

  /**
   * Nearest standable point to (x, z) — used for click-to-walk.
   * Pass the visitor's position as `from` so that, when the click lands on a
   * solid obstacle, the nearest edge on *their* side wins rather than the
   * far side of the plinth.
   */
  clamp(x, z, from = null) {
    if (this.ok(x, z)) return { x, z };
    let best = null, bestD = Infinity;
    const consider = (px, pz) => {
      if (!this.ok(px, pz)) return;
      let d = Math.hypot(px - x, pz - z);
      if (from) d += 0.35 * Math.hypot(px - from.x, pz - from.z);
      if (d < bestD) { bestD = d; best = { x: px, z: pz }; }
    };
    for (const r of this.rects) {
      consider(Math.max(r.x0, Math.min(r.x1, x)), Math.max(r.z0, Math.min(r.z1, z)));
    }
    for (const c of this.circles) {
      const dx = x - c.x, dz = z - c.z;
      const d = Math.hypot(dx, dz) || 1;
      const k = Math.min(d, c.r) / d;
      consider(c.x + dx * k, c.z + dz * k);
    }
    // the edges of solid obstacles, so clicking a plinth walks you up to it
    const e = 0.02;
    for (const b of this.blocks) {
      if (b.r !== undefined) {
        const dx = x - b.cx, dz = z - b.cz;
        const d = Math.hypot(dx, dz) || 1;
        consider(b.cx + (dx / d) * (b.r + e), b.cz + (dz / d) * (b.r + e));
      } else {
        const u = Math.max(b.x0, Math.min(b.x1, x)), v = Math.max(b.z0, Math.min(b.z1, z));
        consider(u, b.z0 - e); consider(u, b.z1 + e);
        consider(b.x0 - e, v); consider(b.x1 + e, v);
      }
    }
    return best || { x, z };
  }
}
