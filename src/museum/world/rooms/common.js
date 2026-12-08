// 房间原型共用的零件：墙体、门洞、门套、名牌、墙上的自发光面。
import * as THREE from 'three';
import { materials } from '../../core/textures.js';
import { Builder, doorFrame, portalGlow, floorPool, wallPool } from '../arch.js';
import { DOOR } from '../plan.js';
import { titleTexture } from '../../core/text.js';
import { theme } from '../../core/theme.js';

/** rotation.y that turns a +Z-facing plane to face along (nx, nz). */
export const faceY = (nx, nz) => Math.atan2(nx, nz);

/** A wall panel spanning between two points on the plan. */
export function wallBetween(b, x0, z0, x1, z1, h, { thick = 0.8, mat, y0 = 0 } = {}) {
  const m = mat || materials().stone(1, 1);
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const rotY = Math.atan2(-dz, dx);
  b.box((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2, len, h, thick, m, rotY);
}

/** A quad placed flush on a wall, facing (nx, nz). */
export function wallQuad(x, y, z, nx, nz, w, h, mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x + nx * 0.012, y, z + nz * 0.012);
  m.rotation.y = faceY(nx, nz);
  return m;
}

/** Self-lit panel material (murals, titles). How much of the picture comes from
 *  the room's light and how much from the panel itself is a theme decision:
 *  by day the wall carries it, at night the panel has to glow. */
export function glowPlane(tex, { intensity = 0.85, rough = 0.7, doubleSide = false, diffuse = null } = {}) {
  const K = theme().glow;
  const d = diffuse ?? K.diffuse;
  return new THREE.MeshStandardMaterial({
    map: tex, color: new THREE.Color(d, d, d),
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: intensity * K.scale,
    roughness: rough, metalness: 0.02, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    transparent: true, alphaTest: 0.01,
  });
}

export function labelTexture(label, sub = '') {
  return titleTexture(label, {
    w: 1024, h: 360, size: sub ? 210 : 240, font: '"Zhi Mang Xing", serif',
    letter: 0.14, sub, subSize: 30,
  });
}

/**
 * The 2 m of masonry between two rooms: side walls and a soffit, so a doorway
 * reads as a passage through a thick wall rather than a gap in a partition.
 */
export function vestibule(b, door, { mat } = {}) {
  const M = materials();
  const m = mat || M.stone(1, 1);
  const t = 0.8, h = DOOR.h + 0.6;
  if (door.axis === 'x') {
    b.box(door.x - DOOR.w / 2 - t / 2, h / 2, door.z, t, h, 2.0, m);
    b.box(door.x + DOOR.w / 2 + t / 2, h / 2, door.z, t, h, 2.0, m);
    b.slab(door.x, DOOR.h + 0.3, door.z, DOOR.w + t * 2, 2.0, 0.6, m);
  } else {
    b.box(door.x, h / 2, door.z - DOOR.w / 2 - t / 2, 2.0, h, t, m);
    b.box(door.x, h / 2, door.z + DOOR.w / 2 + t / 2, 2.0, h, t, m);
    b.slab(door.x, DOOR.h + 0.3, door.z, 2.0, DOOR.w + t * 2, 0.6, m);
  }
}

/**
 * 一个矩形房间的外壳：四面墙 + 天花板。哪面墙开门、开在哪里，全由
 * room.doors 决定（平面生成器给的），所以房间数量与连接方式变了也不用改这里。
 */
export function shell(b, R, { mat, ceil = true } = {}) {
  const m = mat || materials().stone(1, 1);
  const H = R.h;
  const on = (side) => R.doors.find((d) => d.side === side)?.door || null;
  const dn = on('n'), ds = on('s'), dw = on('w'), de = on('e');
  b.wallX(R.z0, R.x0 - 0.4, R.x1 + 0.4, H, { door: dn ? { x: dn.x, w: DOOR.w, h: DOOR.h } : null, mat: m });
  b.wallX(R.z1, R.x0 - 0.4, R.x1 + 0.4, H, { door: ds ? { x: ds.x, w: DOOR.w, h: DOOR.h } : null, mat: m });
  b.wallZ(R.x0, R.z0, R.z1, H, { door: dw ? { z: dw.z, w: DOOR.w, h: DOOR.h } : null, mat: m });
  b.wallZ(R.x1, R.z0, R.z1, H, { door: de ? { z: de.z, w: DOOR.w, h: DOOR.h } : null, mat: m });
  if (ceil) b.slab((R.x0 + R.x1) / 2, H + 0.3, (R.z0 + R.z1) / 2, R.x1 - R.x0 + 1.6, R.z1 - R.z0 + 1.6, 0.6, m);
  for (const d of R.doors) vestibule(b, d.door, { mat: m });
}

/**
 * 给房间的每个门洞做装修：铜门套、透过来的光、门楣上写着「隔壁房间」的名牌，
 * 以及一个可点击的透明热区。名牌上的字来自隔壁房间的标题（数据）。
 * @returns {Array<{doorId:string, hit:THREE.Mesh, glow:THREE.Group}>}
 */
export function dressDoors(g, R, { glow = 0xffe2b8, glowOpacity = 0.2, labelOf = () => '', subOf = () => '' } = {}) {
  const out = [];
  for (const { side, door, other } of R.doors) {
    const alongX = door.axis === 'x';
    // 从门指向本房间的方向（名牌朝里）
    const dir = side === 's' || side === 'e' ? 1 : -1;

    const fr = doorFrame({ w: DOOR.w, h: DOOR.h, depth: 2.0 });
    fr.position.set(door.x, 0, door.z);
    if (!alongX) fr.rotation.y = Math.PI / 2;
    g.add(fr);

    const pg = portalGlow({ w: DOOR.w, h: DOOR.h, color: glow, opacity: glowOpacity });
    pg.position.set(door.x, 0, door.z);
    if (!alongX) pg.rotation.y = Math.PI / 2;
    g.add(pg);

    const label = labelOf(other);
    if (label) {
      const pl = new THREE.Mesh(
        new THREE.PlaneGeometry(3.1, 1.09),
        new THREE.MeshBasicMaterial({ map: labelTexture(label, subOf(other)), transparent: true, opacity: 0.92, depthWrite: false }),
      );
      if (alongX) { pl.position.set(door.x, DOOR.h + 1.0, door.z + dir * 1.45); pl.rotation.y = dir > 0 ? 0 : Math.PI; }
      else { pl.position.set(door.x + dir * 1.45, DOOR.h + 1.0, door.z); pl.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      pl.renderOrder = 3;
      g.add(pl);
    }

    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? DOOR.w + 0.6 : 1.4, DOOR.h, alongX ? 1.4 : DOOR.w + 0.6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    hit.position.set(door.x, DOOR.h / 2, door.z);
    hit.userData.isHit = true;
    hit.userData.portal = door.id;
    g.add(hit);

    out.push({ doorId: door.id, hit, glow: pg });
  }
  return out;
}

/** Ceiling slab with a hole — used for the atrium oculus. */
export function ringCeiling(cx, y, cz, inner, outer, mat, seg = 48) {
  const g = new THREE.RingGeometry(inner, outer, seg, 1);
  g.rotateX(Math.PI / 2);
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 4, pos.getZ(i) / 4);
  const m = new THREE.Mesh(g, mat);
  m.position.set(cx, y, cz);
  return m;
}

/** 房间入口墙上的题名（书法字 + 一行小字）。 */
export function titleWall(text, sub, { w = 4.6, h = 1.62, size = 230, intensity = 0.7 } = {}) {
  const tex = titleTexture(text, { w: 1024, h: 360, size, font: '"Zhi Mang Xing", serif', sub, subSize: 30 });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), glowPlane(tex, { intensity }));
}

/** 门洞透光的呼吸：返回此刻的不透明度（已按主题缩放）。 */
export function portalBreath(t, phase = 0) {
  return (0.17 + Math.sin(t * 0.6 + phase) * 0.03) * theme().fx.portal;
}

/**
 * 房间里除入口墙以外的三面墙：远墙（正对入口）与两侧墙。
 * 每面墙给出长度、朝内的法线，以及「沿墙 u∈[0,1] 处、离墙 inset 米」的落点。
 * u 的方向按「面对这面墙的人」的左右算，这样不管门开在哪面，摆放代码都一样。
 */
export function hangWalls(R, doorSide) {
  const mk = (side) => {
    if (side === 'n') return { side, len: R.x1 - R.x0, nx: 0, nz: 1, pos: (u, inset) => [R.x0 + u * (R.x1 - R.x0), R.z0 + inset] };
    if (side === 's') return { side, len: R.x1 - R.x0, nx: 0, nz: -1, pos: (u, inset) => [R.x1 - u * (R.x1 - R.x0), R.z1 - inset] };
    if (side === 'w') return { side, len: R.z1 - R.z0, nx: 1, nz: 0, pos: (u, inset) => [R.x0 + inset, R.z1 - u * (R.z1 - R.z0)] };
    return { side, len: R.z1 - R.z0, nx: -1, nz: 0, pos: (u, inset) => [R.x1 - inset, R.z0 + u * (R.z1 - R.z0)] };
  };
  const far = { n: 's', s: 'n', w: 'e', e: 'w' }[doorSide];
  const sides = ['n', 's', 'e', 'w'].filter((s) => s !== doorSide && s !== far);
  return { far: mk(far), a: mk(sides[0]), b: mk(sides[1]) };
}

/** 墙面上离世界点 (x, z) 最近的位置（u∈[0,1]）。 */
export function wallU(R, wall, x, z) {
  const u = wall.side === 'n' ? (x - R.x0) / wall.len
    : wall.side === 's' ? (R.x1 - x) / wall.len
      : wall.side === 'w' ? (R.z1 - z) / wall.len
        : (z - R.z0) / wall.len;
  return Math.min(1, Math.max(0, u));
}

/**
 * 把一组展品按「沙龙式」密排到一面墙上：逐行摆放，居中，尺寸不一。
 * @returns {{placed: Array<{item:any, px:number, py:number, w:number, h:number}>, used:number}}
 *          px 从墙的左端量起，py 从挂画区底边量起；放不下的返回 used < items.length
 */
/**
 * 一面墙上的门洞区间（沿墙距离，单位米；pad 为额外让开的余量）。
 *
 * 房间的门不一定只在「进门那面墙」：侧翼房间是从主轴房间的东西墙接出去的，
 * 所以挂画的那面墙上也可能有一道门。挂画/摆灯箱前必须把这些区间让开，
 * 否则就会出现「相框把门挡住」。
 */
export function wallDoorSpans(R, wall, pad = 0.6) {
  const spans = [];
  for (const d of R.doors || []) {
    if (d.side !== wall.side) continue;
    const dist = wallU(R, wall, d.door.x, d.door.z) * wall.len;
    spans.push([dist - DOOR.w / 2 - pad, dist + DOOR.w / 2 + pad]);
  }
  return spans.sort((a, b) => a[0] - b[0]);
}

/** 一面墙上能挂东西的区段：扣掉首尾 margin 与所有门洞。 */
export function wallFreeSpans(R, wall, margin = 1.5, pad = 0.6, minLen = 1.4) {
  let segs = [[margin, wall.len - margin]];
  for (const [a, b] of wallDoorSpans(R, wall, pad)) {
    const next = [];
    for (const [s, e] of segs) {
      if (b <= s || a >= e) { next.push([s, e]); continue; }
      if (a > s) next.push([s, Math.max(s, a)]);
      if (b < e) next.push([Math.min(e, b), e]);
    }
    segs = next;
  }
  return segs.filter(([s, e]) => e - s >= minLen);
}

/**
 * 沿一面墙排布宽度不一的展品，自动跳过门洞。
 * @param {number[]} widths 每件的宽度（米）
 * @returns {Array<{index:number, dist:number}>} dist 是沿墙距离（米），index 与 widths 对应
 */
export function layoutOnWall(R, wall, widths, { margin = 1.5, gap = 0.8, doorPad = 0.6 } = {}) {
  const segs = wallFreeSpans(R, wall, margin, doorPad);
  const out = [];
  if (!segs.length || !widths.length) return out;

  const totalLen = segs.reduce((a, [s, e]) => a + (e - s), 0);
  // 按各段长度比例分配件数（保持展品顺序），最后一段兜底
  const counts = segs.map(() => 0);
  let remaining = widths.length;
  segs.forEach(([s, e], i) => {
    if (i === segs.length - 1) { counts[i] = remaining; remaining = 0; return; }
    const share = Math.round(remaining * ((e - s) / totalLen));
    counts[i] = Math.max(0, Math.min(remaining, share));
    remaining -= counts[i];
  });

  let idx = 0;
  segs.forEach(([s, e], i) => {
    const n = counts[i];
    if (!n) return;
    const items = widths.slice(idx, idx + n);
    idx += n;
    const sumW = items.reduce((a, w) => a + w, 0);
    // 段内先按理想间距居中；放不下就压缩间距（最小 0.15），实在放不下仍居中并告警
    let g2 = gap;
    const ideal = sumW + gap * Math.max(0, n - 1);
    if (ideal > e - s) g2 = Math.max(0.15, (e - s - sumW) / Math.max(1, n - 1));
    const runW = sumW + g2 * Math.max(0, n - 1);
    const pad = Math.max(0, (e - s - runW) / 2);
    let cursor = s + pad;
    items.forEach((w, k) => {
      out.push({ index: idx - n + k, dist: cursor + w / 2 });
      cursor += w + g2;
    });
  });

  // 舍入导致的剩余件：塞进最长那段的末尾
  if (idx < widths.length) {
    const [s, e] = segs.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
    let cursor = e - 0.05;
    for (let k = idx; k < widths.length; k++) {
      out.push({ index: k, dist: cursor - widths[k] / 2 });
      cursor -= widths[k] + gap;
    }
    if (cursor < s) console.warn(`[layout] 墙面不足，${widths.length - idx} 件可能与门洞重叠`);
  }

  return out.sort((a, b) => a.index - b.index);
}

export function packWall(items, wallLen, wallH, { maxW = 2.1, rowH = 1.35, gap = 0.26, sizeOf = null } = {}) {
  const sized = items.map((item) => {
    const aspect = sizeOf ? sizeOf(item) : 1.5;
    const w = Math.min(maxW, rowH * aspect);
    return { item, w, h: w / aspect, aspect };
  });
  const rows = [];
  let row = [], x = 0;
  for (const it of sized) {
    if (x + it.w > wallLen && row.length) { rows.push(row); row = []; x = 0; }
    row.push({ ...it, x });
    x += it.w + gap;
  }
  if (row.length) rows.push(row);

  const pitch = rowH + gap + 0.14;
  // 挂画区的高度是软约束：允许最后一行略微超出，宁可多挂一行也不丢展品
  const maxRows = Math.max(1, Math.round((wallH + gap + 0.14) / pitch));
  const keep = rows.slice(0, maxRows);
  const total = keep.length * rowH + (keep.length - 1) * (gap + 0.14);
  const placed = [];
  keep.forEach((r, ri) => {
    const rw = r[r.length - 1].x + r[r.length - 1].w;
    const off = (wallLen - rw) / 2;
    const py = wallH / 2 - total / 2 + rowH / 2 + ri * pitch;
    for (const it of r) placed.push({ item: it.item, px: off + it.x + it.w / 2, py, w: it.w, h: it.h, aspect: it.aspect });
  });
  const used = keep.reduce((n, r) => n + r.length, 0);
  return { placed, used };
}

export { Builder, materials, floorPool, wallPool, DOOR };