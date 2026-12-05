// 平面生成器：把清单里的房间列表变成一张可走的平面图。
//
// 房间数量、顺序、尺寸都不写死：
//   · 中庭（hub）固定在原点，是八角形；
//   · 序厅（north）挂在中庭的 +Z 面；
//   · 主轴房间（axis）沿 −Z 一间接一间排下去；
//   · 侧翼（wing）先挂中庭的东西两面，再挂主轴房间的东西两侧。
// 房间的长度由「原型 + 展品数量」按 museum.config.json 的 plan.sizes 算出，
// 门、可行走区域、寻路路点全部由这里生成。
//
// 坐标约定：X 向东，Z 向南。访客从 +Z 进入，向 −Z 走。

import cfg from '../museum.config.json';
import { CN_IDX } from '../core/cn.js';

export const EYE = 1.62;
export const DOOR = cfg.plan.door;

/** 每种原型的声音气质（Hz）。未知原型走 gallery。 */
const AUDIO = {
  threshold: { root: 49, bright: 300, air: 260 },
  atrium: { root: 55, bright: 520, air: 420 },
  gallery: { root: 61.7, bright: 480, air: 380 },
  scrolls: { root: 73.4, bright: 640, air: 620 },
  lightboxes: { root: 51.9, bright: 420, air: 300 },
  terminals: { root: 58.3, bright: 700, air: 900 },
  salon: { root: 82.4, bright: 560, air: 460 },
  finale: { root: 65.4, bright: 760, air: 520 },
};

/**
 * @param {Array} specs 清单里的 rooms（已由同步器解析好）
 * @returns 平面对象：rooms / order / doors / hub / bounds + 查询方法
 */
export function buildPlan(specs) {
  const P = cfg.plan;
  const gap = P.gap;
  const a = P.atrium.apothem;

  const rooms = {};
  const order = [];
  const doors = [];

  const dim = (spec, n) => (Array.isArray(spec)
    ? Math.min(spec[2], Math.max(spec[0], spec[0] + spec[1] * n))
    : spec);

  const sizeOf = (s) => {
    if (s.archetype === 'threshold') return { w: P.threshold.width, l: P.threshold.length, h: P.threshold.height };
    const t = P.sizes[s.archetype] || P.sizes.gallery;
    const n = s.items.length;
    return { w: dim(t.width, n), l: dim(t.length, n), h: t.height };
  };

  const add = (s) => {
    const r = {
      id: s.id,
      idx: CN_IDX[order.length] || String(order.length + 1),
      name: s.title,
      en: s.en || s.archetype.toUpperCase(),
      subtitle: s.subtitle || '',
      blurb: s.blurb || '',
      archetype: s.archetype,
      place: s.place,
      side: s.side,
      items: s.items,
      counts: s.counts || {},
      audio: AUDIO[s.archetype] || AUDIO.gallery,
      doors: [],
      h: 0,
    };
    rooms[s.id] = r;
    order.push(s.id);
    return r;
  };

  const hubSpec = specs.find((s) => s.place === 'hub') || specs.find((s) => s.archetype === 'atrium');
  if (!hubSpec) throw new Error('清单里没有中庭（place: "hub"）');
  const hub = add(hubSpec);
  hub.cx = 0; hub.cz = 0; hub.a = a; hub.r = a * 1.08; hub.h = P.atrium.height;
  hub.spawn = { x: 0, z: a - 2, yaw: 0 };

  /* ── 序厅：中庭的 +Z 面（排在最前，编号从它开始） ───────────── */
  const northSpec = specs.find((s) => s.place === 'north');
  if (northSpec) {
    const r = add(northSpec);
    const { w, l, h } = sizeOf(northSpec);
    r.x0 = -w / 2; r.x1 = w / 2; r.z0 = a + gap; r.z1 = a + gap + l; r.h = h;
    r.spawn = { x: 0, z: r.z1 - 3.5, yaw: 0 };
    link(r, hub, 'x', 0, a + gap / 2);
  }
  // the hub is second in the visiting order, right after the threshold
  order.splice(order.indexOf(hub.id), 1);
  order.splice(northSpec ? 1 : 0, 0, hub.id);

  /* ── 主轴：沿 −Z 一间接一间（终章永远排在主轴的最后） ──────── */
  const finaleLast = (s) => (s.archetype === 'finale' ? 1 : 0);
  const axis = specs.filter((s) => s.place === 'axis').sort((a, b) => finaleLast(a) - finaleLast(b));
  let cursor = -a - gap;                 // 上一间在 −Z 方向的边
  let prev = hub;
  for (const s of axis) {
    const r = add(s);
    const { w, l, h } = sizeOf(s);
    r.x0 = -w / 2; r.x1 = w / 2; r.z1 = cursor; r.z0 = cursor - l; r.h = h;
    r.spawn = { x: 0, z: r.z1 - 2.2, yaw: 0 };
    link(prev, r, 'x', 0, cursor + gap / 2);
    cursor = r.z0 - gap;
    prev = r;
  }

  /* ── 侧翼：先中庭的东西两面，再主轴房间的两侧 ────────────── */
  const wings = specs.filter((s) => s.place === 'wing');
  const used = new Set();   // 'hostId:east|west'
  const hosts = [hub, ...axis.map((s) => rooms[s.id])];
  const place = (s, host, east) => {
    const r = add(s);
    const { w, l, h } = sizeOf(s);
    // 侧翼沿 ±X 进门：配置里的 length 是「沿进门方向」，width 是「横向」
    const cz = host.cz !== undefined ? host.cz : (host.z0 + host.z1) / 2;
    const edge = host.cx !== undefined ? (east ? host.a : -host.a) : (east ? host.x1 : host.x0);
    r.z0 = cz - w / 2; r.z1 = cz + w / 2; r.h = h;
    if (east) { r.x0 = edge + gap; r.x1 = edge + gap + l; r.spawn = { x: r.x0 + 2.2, z: cz, yaw: -Math.PI / 2 }; }
    else { r.x1 = edge - gap; r.x0 = edge - gap - l; r.spawn = { x: r.x1 - 2.2, z: cz, yaw: Math.PI / 2 }; }
    link(host, r, 'z', east ? edge + gap / 2 : edge - gap / 2, cz);
    used.add(`${host.id}:${east ? 'east' : 'west'}`);
    return r;
  };
  for (const s of wings) {
    let done = false;
    const want = s.side === 'west' ? [false, true] : [true, false];
    for (const host of hosts) {
      for (const east of want) {
        if (used.has(`${host.id}:${east ? 'east' : 'west'}`)) continue;
        place(s, host, east);
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) throw new Error(`侧翼房间「${s.id}」找不到空位：主轴两侧都挂满了`);
  }

  /* ── 门 ──────────────────────────────────────────────────── */
  function link(from, to, axis, x, z) {
    const door = { id: `d-${from.id}-${to.id}`, axis, x, z, rooms: [from.id, to.id] };
    doors.push(door);
    from.doors.push({ side: sideOf(from, door), door, other: to.id });
    to.doors.push({ side: sideOf(to, door), door, other: from.id });
  }
  function sideOf(room, door) {
    if (door.axis === 'x') {
      const cz = room.cz !== undefined ? room.cz : (room.z0 + room.z1) / 2;
      return door.z > cz ? 's' : 'n';
    }
    const cx = room.cx !== undefined ? room.cx : (room.x0 + room.x1) / 2;
    return door.x > cx ? 'e' : 'w';
  }

  /* ── 范围 ────────────────────────────────────────────────── */
  order.forEach((id, i) => { rooms[id].idx = CN_IDX[i] || String(i + 1); });
  const bounds = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const id of order) {
    const r = rooms[id];
    const x0 = r.cx !== undefined ? r.cx - r.r : r.x0;
    const x1 = r.cx !== undefined ? r.cx + r.r : r.x1;
    const z0 = r.cz !== undefined ? r.cz - r.r : r.z0;
    const z1 = r.cz !== undefined ? r.cz + r.r : r.z1;
    bounds.x0 = Math.min(bounds.x0, x0); bounds.x1 = Math.max(bounds.x1, x1);
    bounds.z0 = Math.min(bounds.z0, z0); bounds.z1 = Math.max(bounds.z1, z1);
  }

  const centre = (id) => {
    const r = rooms[id];
    return r.cx !== undefined ? { x: r.cx, z: r.cz } : { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
  };

  return {
    rooms, order, doors, hub: hub.id, bounds,
    roomCentre: centre,
    doorBetween: (aId, bId) => doors.find((d) => (d.rooms[0] === aId && d.rooms[1] === bId) || (d.rooms[0] === bId && d.rooms[1] === aId)),
    otherSide: (doorId, fromRoom) => {
      const d = doors.find((x) => x.id === doorId);
      return d ? (d.rooms[0] === fromRoom ? d.rooms[1] : d.rooms[0]) : null;
    },

    /** 可站立的区域：房间矩形 + 中庭圆 + 门洞通道。 */
    walkableRegions() {
      const R = [];
      for (const id of order) {
        const r = rooms[id];
        if (r.cx !== undefined) R.push({ t: 'c', x: r.cx, z: r.cz, r: r.a - 0.4 });
        else R.push({ t: 'r', x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 });
      }
      for (const d of doors) {
        if (d.axis === 'x') R.push({ t: 'r', x0: d.x - DOOR.w / 2, x1: d.x + DOOR.w / 2, z0: d.z - gap - 0.6, z1: d.z + gap + 0.6 });
        else R.push({ t: 'r', x0: d.x - gap - 0.6, x1: d.x + gap + 0.6, z0: d.z - DOOR.w / 2, z1: d.z + DOOR.w / 2 });
      }
      return R;
    },

    /** 这个点属于哪个房间（门洞里算离得近的那间；都不近则为 null）。 */
    roomAt(x, z) {
      if ((x - hub.cx) ** 2 + (z - hub.cz) ** 2 <= hub.r * hub.r) return hub.id;
      let best = null, bestD = gap + 0.6;
      for (const id of order) {
        const r = rooms[id];
        let d;
        if (r.cx !== undefined) d = Math.max(0, Math.hypot(x - r.cx, z - r.cz) - r.a);
        else d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
        if (d < bestD) { bestD = d; best = id; }
      }
      return best;
    },
  };
}

/** 八角形的顶点（apothem a，圆心 cx/cz）。 */
export function octagon(cx, cz, a) {
  const R = a / Math.cos(Math.PI / 8);
  const pts = [];
  for (let k = 0; k < 8; k++) {
    const th = Math.PI / 8 + (k * Math.PI) / 4;
    pts.push({ x: cx + R * Math.cos(th), z: cz + R * Math.sin(th) });
  }
  return pts;
}
