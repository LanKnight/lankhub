// Assembles the museum: generates the plan from the manifest, builds every room
// with its archetype, owns the exhibit registry, resolves which room the
// visitor is in, routes travel through doorways, and handles picking / hover.
//
// Nothing here knows about topics, collections or how many exhibits exist —
// that all arrives in the manifest.
import * as THREE from 'three';
import { Walkable } from '../core/collision.js';
import { buildPlan, EYE } from './plan.js';
import { animators } from './exhibits.js';
import { Water } from '../core/water.js';

import { build as threshold } from './rooms/threshold.js';
import { build as atrium } from './rooms/atrium.js';
import { build as gallery } from './rooms/gallery.js';
import { build as scrolls } from './rooms/scrolls.js';
import { build as lightboxes } from './rooms/lightboxes.js';
import { build as terminals } from './rooms/terminals.js';
import { build as salon } from './rooms/salon.js';
import { build as finale } from './rooms/finale.js';

const ARCHETYPES = { threshold, atrium, gallery, scrolls, lightboxes, terminals, salon, finale };

export class Museum {
  /**
   * @param {THREE.Scene} scene
   * @param {object} manifest  loadManifest() 的结果
   */
  constructor(scene, manifest) {
    this.scene = scene;
    this.manifest = manifest;
    this.exhibits = [];
    this.portals = [];
    this.rooms = {};
    this.hits = [];
    this.current = null;
    this.visited = new Set();
    this.seen = new Set();
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 26;
    this.hovered = null;
    this.hoverPortal = null;

    const plan = this.plan = buildPlan(manifest.rooms);

    this.walk = new Walkable(0.42);
    for (const r of plan.walkableRegions()) {
      if (r.t === 'r') this.walk.rect(r.x0, r.x1, r.z0, r.z1);
      else this.walk.circle(r.x, r.z, r.r);
    }
    // the stele in the atrium is solid
    const hub = plan.rooms[plan.hub];
    this.walk.block(hub.cx - 1.3, hub.cx + 1.3, hub.cz - 0.8, hub.cz + 0.8);
    this.walk.blockCircle(hub.cx, hub.cz, 1.6);

    this.onRoom = null;        // (roomId, prev) => void
    this.onHover = null;       // (exhibit|null, portal|null, clientX, clientY) => void
    this.onSeen = null;        // (exhibit) => void

    const ctx = {
      scene,
      walk: this.walk,
      exhibits: this.exhibits,
      portals: this.portals,
      manifest,
      plan,
      add: (ex) => { this.exhibits.push(ex); return ex; },
    };

    for (const id of plan.order) {
      const R = plan.rooms[id];
      const build = ARCHETYPES[R.archetype];
      if (!build) console.warn(`[museum] 未知房间原型「${R.archetype}」，改用 gallery`);
      const items = R.items.map((iid) => manifest.byId.get(iid)).filter(Boolean);
      const built = (build || gallery)(ctx, R, items);
      this.rooms[id] = { ...R, ...built };
    }

    // picking targets
    for (const ex of this.exhibits) if (ex.hit) { ex.hit.userData.exhibit = ex; this.hits.push(ex.hit); }
    for (const p of this.portals) {
      p.hit.userData.portal = p.doorId;
      this.hits.push(p.hit);
    }

    // the water: one sheet under the whole plan
    const b = plan.bounds, pad = 14;
    this.water = new Water({
      width: b.x1 - b.x0 + pad * 2, depth: b.z1 - b.z0 + pad * 2, res: 0.6,
      fogColor: scene.fog?.color, fogDensity: scene.fog?.density,
    });
    this.water.reflector.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    scene.add(this.water.reflector);

    // graph of doors
    this.adj = {};
    for (const d of plan.doors) {
      const [a2, b2] = d.rooms;
      (this.adj[a2] ||= []).push({ to: b2, door: d });
      (this.adj[b2] ||= []).push({ to: a2, door: d });
    }
  }

  get total() { return this.exhibits.length; }
  get seenCount() { return this.seen.size; }

  /* ── room tracking ───────────────────────────────────────────── */
  update(dt, time, player) {
    const id = this.plan.roomAt(player.pos.x, player.pos.z);
    if (id && id !== this.current) {
      const prev = this.current;
      this.current = id;
      this.visited.add(id);
      this.onRoom?.(id, prev);
    }
    for (const r of this.plan.order) this.rooms[r].update?.(dt, time);
    for (const f of animators) f(dt, time);
    for (const ex of this.exhibits) ex.update(dt, time);
    this.water.update(dt, player.camera);
  }

  /* ── picking ─────────────────────────────────────────────────── */
  /**
   * @returns {{exhibit:any}|{portal:string}|{floor:THREE.Vector3}|null}
   */
  pick(clientX, clientY, camera) {
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, camera);
    const hits = this.raycaster.intersectObjects(this.hits, false);
    for (const h of hits) {
      if (h.object.userData.exhibit) return { exhibit: h.object.userData.exhibit };
      if (h.object.userData.portal) return { portal: h.object.userData.portal };
    }
    // the water plane
    const o = this.raycaster.ray.origin, d = this.raycaster.ray.direction;
    if (d.y < -0.02) {
      const t = -o.y / d.y;
      if (t > 0 && t < 30) {
        const p = new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t);
        const hub = this.plan.rooms[this.plan.hub];
        if (this.walk.ok(p.x, p.z) || Math.hypot(p.x - hub.cx, p.z - hub.cz) < hub.r + 2) {
          const c = this.walk.clamp(p.x, p.z);
          return { floor: new THREE.Vector3(c.x, 0, c.z) };
        }
      }
    }
    return null;
  }

  setHover(exhibit, portal) {
    if (this.hovered === exhibit && this.hoverPortal === portal) return;
    this.hovered?.setHover(false);
    this.hovered = exhibit;
    this.hoverPortal = portal;
    exhibit?.setHover(true);
  }

  markSeen(ex) {
    if (this.seen.has(ex.id)) return false;
    this.seen.add(ex.id);
    this.onSeen?.(ex);
    return true;
  }

  /* ── routing ─────────────────────────────────────────────────── */
  doorBetween(a, b) {
    return (this.adj[a] || []).find((e) => e.to === b)?.door;
  }

  /** Breadth-first room path. */
  route(from, to) {
    if (from === to) return [from];
    const prev = { [from]: null };
    const q = [from];
    while (q.length) {
      const cur = q.shift();
      for (const e of this.adj[cur] || []) {
        if (e.to in prev) continue;
        prev[e.to] = cur;
        if (e.to === to) {
          const path = [to];
          let c = to;
          while (prev[c]) { c = prev[c]; path.unshift(c); }
          return path;
        }
        q.push(e.to);
      }
    }
    return [from];
  }

  /** Waypoints from the visitor's position to a room, passing straight through doors. */
  pathTo(fromPos, fromRoom, toRoom) {
    const plan = this.plan;
    const rooms = this.route(fromRoom, toRoom);
    const pts = [new THREE.Vector3(fromPos.x, EYE, fromPos.z)];
    const hub = plan.rooms[plan.hub];

    for (let i = 0; i < rooms.length - 1; i++) {
      const door = this.doorBetween(rooms[i], rooms[i + 1]);
      const c = plan.roomCentre(rooms[i]), n = plan.roomCentre(rooms[i + 1]);
      const dir = Math.sign(door.axis === 'x' ? n.z - c.z : n.x - c.x) || 1;
      const off = 1.75;
      if (door.axis === 'x') {
        pts.push(new THREE.Vector3(door.x, EYE, door.z - dir * off));
        pts.push(new THREE.Vector3(door.x, EYE, door.z + dir * off));
      } else {
        pts.push(new THREE.Vector3(door.x - dir * off, EYE, door.z));
        pts.push(new THREE.Vector3(door.x + dir * off, EYE, door.z));
      }
      // passing through the atrium: swing round the stele rather than through it
      if (rooms[i + 1] === plan.hub && i + 2 < rooms.length) {
        pts.push(door.axis === 'x'
          ? new THREE.Vector3(hub.cx + 4.3, EYE, hub.cz)
          : new THREE.Vector3(hub.cx, EYE, hub.cz + 4.3));
      }
    }

    const sp = plan.rooms[toRoom].spawn;
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - sp.x, last.z - sp.z) > 0.6) pts.push(new THREE.Vector3(sp.x, EYE, sp.z));
    return { pts, rooms };
  }

  /** The room on the far side of a doorway. */
  otherSide(doorId, fromRoom) {
    return this.plan.otherSide(doorId, fromRoom);
  }

  /** Exhibits in a room, in a stable order. */
  inRoom(id) { return this.exhibits.filter((e) => e.room === id); }
}
