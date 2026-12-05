// 垂轴林 —— 诗卷挂在细柱上，像一片纸的树林。
// 挂位由房间尺寸算出：六列、每三米一行，外侧两列隔行留空以打开视线。
// 内部用「横向 u / 纵向 v」的局部坐标，按门的朝向换算成世界坐标，
// 所以主轴房间与侧翼房间都能用。
import * as THREE from 'three';
import {
  Builder, materials, faceY, floorPool, shell, dressDoors, titleWall,
  portalBreath,
} from './common.js';
import { poemScroll } from '../exhibits.js';
import { cnCount } from '../../core/cn.js';

export function build(ctx, R, items) {
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const doorSide = R.doors[0]?.side || 's';
  const alongZ = doorSide === 'n' || doorSide === 's';
  const L = alongZ ? R.z1 - R.z0 : R.x1 - R.x0;   // 沿进场方向的长度
  const W = alongZ ? R.x1 - R.x0 : R.z1 - R.z0;   // 横向宽度
  const at = (u, v) => (alongZ ? [cx + u, cz + v] : [cx + v, cz + u]);
  const box = (u, y, v, su, h, sv, mat) => {
    const [x, z] = at(u, v);
    return alongZ ? b.box(x, y, z, su, h, sv, mat) : b.box(x, y, z, sv, h, su, mat);
  };
  const dirOf = (dir) => (alongZ ? [dir, 0] : [0, dir]);

  shell(b, R);

  // six columns across, a clear aisle down the middle
  const aisle = 1.9;
  const step = (W / 2 - 1.5 - aisle) / 2;
  const rowsU = [-aisle - 2 * step, -aisle - step, -aisle, aisle, aisle + step, aisle + 2 * step];

  // slender posts that the scrolls hang from, like a grove of bamboo
  for (const u of rowsU) {
    for (let v = L / 2 - 3; v > -L / 2 + 2; v -= 3.0) box(u, H / 2, v, 0.07, H, 0.07, M.lacquer);
    box(u, H - 0.5, 0, 0.09, 0.09, L - 2, M.lacquer);
  }
  // a low dais of stone at the centre
  box(0, 0.05, 0, 2.6, 0.1, 2.6, M.dark);

  b.build(g, { castShadow: false, receiveShadow: false });

  /* ── hang the scrolls ────────────────────────────────────────── */
  const rowsV = [];
  for (let v = L / 2 - 3.4; v > -L / 2 + 2.2; v -= 3.0) rowsV.push(v);
  const slots = [];
  rowsV.forEach((v, ri) => {
    rowsU.forEach((u, ui) => {
      // the outer columns only appear on alternate rows, which opens the
      // sightlines down the sides of the room
      if ((ui === 0 || ui === rowsU.length - 1) && ri % 2 === 1) return;
      slots.push({ u, v, ui, ri });
    });
  });
  // deterministic shuffle so the order is not simply chronological
  let s = 20261205;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  if (items.length > slots.length) {
    console.warn(`[${R.id}] 诗卷 ${items.length} 幅多于挂位 ${slots.length} 个，多出的不会展出`);
  }
  // one scroll per slot: never stack two on the same hook
  const pick = slots.slice(0, items.length);

  items.forEach((item, i) => {
    const sl = pick[i];
    if (!sl) return;
    const width = 0.92;
    const height = 2.76;
    const bottom = 0.92 + ((i * 37) % 5) * 0.07;
    const ex = poemScroll({ item, width, room: R.id, height, bottom, cord: 1.3, railY: H - 0.5 });
    const [x, z] = at(sl.u, sl.v);
    ex.group.position.set(x, 0, z);
    // every scroll faces the central aisle
    const dir = sl.u < 0 ? 1 : -1;
    const [nx, nz] = dirOf(dir);
    ex.group.rotation.y = faceY(nx, nz) + (((i * 13) % 7) - 3) * 0.03;
    g.add(ex.group);
    const [vx, vz] = at(sl.u + dir * 2.1, sl.v + 0.05);
    ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
    ex.viewLook = new THREE.Vector3(x, bottom + height * 0.5, z);
    ex.fov = 36;
    ctx.add(ex);
    // hanging paper is solid: you walk between the scrolls, not through them
    if (alongZ) ctx.walk.block(x - 0.25, x + 0.25, z - 0.62, z + 0.62);
    else ctx.walk.block(x - 0.62, x + 0.62, z - 0.25, z + 0.25);
  });

  /* ── warm, low light; paper glows by itself ──────────────────── */
  for (const u of rowsU) {
    const [x, z] = at(u, 0);
    g.add(floorPool(x, z, alongZ ? 2.6 : L - 3, alongZ ? L - 3 : 2.6, { color: 0xffd9a8, opacity: 0.11, soft: true }));
  }
  g.add(floorPool(cx, cz, 6, 6, { color: 0xffe2b8, opacity: 0.2 }));

  const portals = dressDoors(g, R, {
    glow: 0xffd9a8,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  const intro = titleWall(R.name, `${cnCount(items.length)} 幅 · ${(R.en || '').toUpperCase()}`, { size: 230 });
  const off = doorSide === 'w' ? [R.x0 + 0.42, cz + 3.6] : doorSide === 'e' ? [R.x1 - 0.42, cz - 3.6]
    : doorSide === 's' ? [R.x0 + 3.6, R.z1 - 0.42] : [R.x0 + 3.6, R.z0 + 0.42];
  intro.position.set(off[0], 2.6, off[1]);
  intro.rotation.y = faceY(doorSide === 'w' ? 1 : doorSide === 'e' ? -1 : 0, doorSide === 's' ? -1 : doorSide === 'n' ? 1 : 0);
  g.add(intro);

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  const f = L / 26;
  const point = (v, y, intensity, color = 0xffd9a8, distance = 20, decay = 1.5) => {
    const [x, z] = at(0, v);
    return { type: 'point', pos: [x, y, z], color, intensity, distance, decay };
  };
  return {
    group: g,
    lights: [
      point(6 * f, 3.6, 34), point(0, 3.6, 34), point(-6 * f, 3.6, 34),
      point(0, 1.5, 16, 0xffc890, 14, 1.7),
    ],
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i * 2); });
    },
  };
}
