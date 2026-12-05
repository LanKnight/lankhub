// 画廊 —— 进门后两侧长墙挂画，中间一排柱列与一条长凳。
// 展品数量不定：每面墙分到一半，沿墙长均匀排开。
// 房间朝向不定（主轴上沿 −Z 进门，侧翼上沿 ±X 进门），所以内部用「横向 u / 纵向 v」
// 的局部坐标，再按门的朝向换算成世界坐标。
import * as THREE from 'three';
import {
  Builder, materials, faceY, floorPool, wallPool, shell, dressDoors, titleWall, hangWalls, wallU, DOOR,
  portalBreath,
} from './common.js';
import { lightShaft } from '../arch.js';
import { framedPhoto, textCard } from '../exhibits.js';
import { itemImage, itemMeta, itemBody } from '../../data/manifest.js';
import { cnCount } from '../../core/cn.js';

export function build(ctx, R, items) {
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const doorSide = R.doors[0]?.side || 's';
  const { far, a: wallA, b: wallB } = hangWalls(R, doorSide);
  const alongZ = doorSide === 'n' || doorSide === 's';
  const L = alongZ ? R.z1 - R.z0 : R.x1 - R.x0;   // 沿进场方向的长度
  const W = alongZ ? R.x1 - R.x0 : R.z1 - R.z0;   // 横向宽度

  /** 局部 (u 横向, v 纵向) → 世界 [x, z] */
  const at = (u, v) => (alongZ ? [cx + u, cz + v] : [cx + v, cz + u]);
  /** 局部尺寸的盒子：su 横向、sv 纵向 */
  const box = (u, y, v, su, h, sv, mat) => {
    const [x, z] = at(u, v);
    return alongZ ? b.box(x, y, z, su, h, sv, mat) : b.box(x, y, z, sv, h, su, mat);
  };
  /** 沿墙 u∈[0,1]（从墙的一端到另一端）、离墙 inset 米的落点 */
  const onWall = (wall, dist, inset) => wall.pos(dist / wall.len, inset);

  shell(b, R);

  // colonnade: two rows of square piers make side aisles for the pictures
  const piers = [];
  const px = W / 2 - 1.85;
  for (let v = L / 2 - 2.6; v > -L / 2 + 1.5; v -= 4.2) {
    for (const s of [-1, 1]) {
      const [x, z] = at(s * px, v);
      b.column(x, z, 0.52, H, { d: 0.52 });
      piers.push({ x, z, s, v });
    }
  }
  // ceiling coffers between the piers
  for (const p of piers) if (p.s < 0) box(0, H - 0.28, p.v, W, 0.56, 0.34, M.stone(1, 1));
  // one long bench down the middle
  const bench = Math.min(12, Math.max(4, L - 12));
  box(0, 0.24, 0, 0.9, 0.48, bench, M.dark);
  box(0, 0.5, 0, 1.0, 0.05, bench + 0.2, M.bronze);

  b.build(g, { castShadow: true, receiveShadow: true });

  // the piers and the bench are solid
  for (const p of piers) ctx.walk.block(p.x - 0.46, p.x + 0.46, p.z - 0.46, p.z + 0.46);
  if (alongZ) ctx.walk.block(cx - 0.8, cx + 0.8, cz - bench / 2 - 0.3, cz + bench / 2 + 0.3);
  else ctx.walk.block(cx - bench / 2 - 0.3, cx + bench / 2 + 0.3, cz - 0.8, cz + 0.8);

  /* ── hang the pictures, half per side wall ───────────────────── */
  // 往远端偏一点：站在门口时，离门太近的画在视野之外
  const shown = items.filter((it) => itemImage(it));
  const perWall = Math.max(1, Math.ceil(shown.length / 2));
  const margin = 2.6, span = Math.max(1, L - margin * 2);
  const hangOn = (wall, list) => {
    list.forEach((it, k) => {
      const img = itemImage(it);
      const aspect = img.w / img.h;
      const width = aspect > 1.45 ? 2.5 : aspect > 1.05 ? 2.1 : 1.72;
      const h = width / aspect;
      const y = 2.02;
      const dist = margin + span * (0.25 + 0.75 * (k + 0.5) / perWall);
      const [x, z] = onWall(wall, dist, 0.42);
      const ex = framedPhoto({
        image: img.src, aspect, width,
        title: it.title, meta: itemMeta(it), body: itemBody(it) || '（无题记）',
        room: R.id, data: it,
      });
      ex.group.position.set(x, y, z);
      ex.group.rotation.y = faceY(wall.nx, wall.nz);
      g.add(ex.group);
      const [vx, vz] = onWall(wall, dist, 2.7);
      ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
      ex.viewLook = new THREE.Vector3(x, y, z);
      ex.fov = 40;
      ctx.add(ex);
      // the lamp's footprint on the wall and the floor
      const [wx, wz] = onWall(wall, dist, 0.41);
      g.add(wallPool(wx, y, wz, width * 1.9, h * 2.2, wall.side, { color: 0xfff0d6, opacity: 0.2 }));
      const [fx, fz] = onWall(wall, dist, 1.3);
      g.add(floorPool(fx, fz, alongZ ? 3.0 : 4.2, alongZ ? 4.2 : 3.0, { color: 0xffe8c8, opacity: 0.14 }));
    });
  };
  hangOn(wallA, shown.slice(0, perWall));
  hangOn(wallB, shown.slice(perWall));

  // anything without a picture becomes a text card on the far wall
  const textOnly = items.filter((it) => !itemImage(it));
  textOnly.forEach((it, i) => {
    const ex = textCard({ item: it, width: 2.4, aspect: 1.5, room: R.id });
    const dist = far.len / 2 + (i - (textOnly.length - 1) / 2) * 2.6;
    const [x, z] = onWall(far, dist, 0.44);
    ex.group.position.set(x, 2.1, z);
    ex.group.rotation.y = faceY(far.nx, far.nz);
    g.add(ex.group);
    const [vx, vz] = onWall(far, dist, 3.0);
    ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
    ex.viewLook = new THREE.Vector3(x, 2.1, z);
    ex.fov = 40;
    ctx.add(ex);
  });

  /* ── a slot of light along the ceiling ───────────────────────── */
  const slot = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, L - 3),
    new THREE.MeshBasicMaterial({ color: 0xdfe9ff, transparent: true, opacity: 0.5, fog: true }),
  );
  slot.rotation.x = Math.PI / 2;
  if (!alongZ) slot.rotation.z = Math.PI / 2;
  slot.position.set(cx, H - 0.01, cz);
  g.add(slot);
  const sh = lightShaft({ radius: 0.9, height: H, color: 0xcfdcf5, opacity: 0.05, blades: 2 });
  sh.position.set(cx, 0, cz);
  g.add(sh);
  g.add(floorPool(cx, cz, alongZ ? 4 : L - 4, alongZ ? L - 4 : 4, { color: 0xdfe9ff, opacity: 0.08, soft: true }));

  /* ── doorways ────────────────────────────────────────────────── */
  const portals = dressDoors(g, R, {
    glow: 0xfff0dc,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  // title on the entrance wall, beside the door
  const tw = Math.min(4.6, W / 2 - DOOR.w / 2 - 0.7);
  if (tw > 1.6) {
    const intro = titleWall(R.name, `${cnCount(items.length)} 帧 · ${(R.en || '').toUpperCase()}`, { w: tw, h: tw * 0.352, size: 230 });
    const off = doorSide === 'w' ? [R.x0 + 0.42, cz + 3.2] : doorSide === 'e' ? [R.x1 - 0.42, cz - 3.2]
      : doorSide === 's' ? [R.x0 + 0.35 + tw / 2, R.z1 - 0.42] : [R.x0 + 0.35 + tw / 2, R.z0 + 0.42];
    intro.position.set(off[0], 2.5, off[1]);
    intro.rotation.y = faceY(doorSide === 'w' ? 1 : doorSide === 'e' ? -1 : 0, doorSide === 's' ? -1 : doorSide === 'n' ? 1 : 0);
    g.add(intro);
  }

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  // 四盏聚光压在两侧墙脚：沿进场方向均分
  const f = L / 25;
  const lightAt = (v, wall) => {
    const [lx, lz] = at(0, v);
    const [tx, tz] = wall.pos(wallU(R, wall, lx, lz), 0);
    return { type: 'spot', pos: [lx, H - 0.4, lz], target: [tx, 0.2, tz], color: 0xffe9cf, intensity: 34, distance: 18, angle: 0.95, penumbra: 0.95, decay: 1.2 };
  };
  return {
    group: g,
    lights: [
      lightAt(7 * f, wallA), lightAt(1 * f, wallB), lightAt(-6 * f, wallA), lightAt(-11 * f, wallB),
    ],
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i * 2); });
    },
  };
}
