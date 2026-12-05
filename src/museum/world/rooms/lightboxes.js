// 灯箱阵 —— 文章封面立成两排灯箱，朝中间的走道斜过来。
// 数量不定：左右各分一半，沿进场方向均匀排开；没有封面的文章用文字卡顶上。
// 内部用「横向 u / 纵向 v」的局部坐标，按门的朝向换算，主轴与侧翼都能用。
import * as THREE from 'three';
import {
  Builder, materials, faceY, floorPool, shell, dressDoors, titleWall,
  portalBreath,
} from './common.js';
import { lightboxSlab } from '../exhibits.js';
import { cardTexture } from '../../core/text.js';
import { itemMeta, itemBody } from '../../data/manifest.js';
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

  // deep wall fins give the room a ribbed, archival-drawer rhythm
  for (let v = L / 2 - 3; v > -L / 2 + 2; v -= 3.0) {
    for (const s of [-1, 1]) box(s * (W / 2 - 0.2), H / 2, v, 0.4, H, 0.5, M.stone(1, 1));
  }
  b.build(g);

  /* ── two rows of slabs facing the aisle ──────────────────────── */
  // 往远端偏一点：站在门口时，离门太近的灯箱在视野之外
  const per = Math.max(1, Math.ceil(items.length / 2));
  const rowU = W / 2 - 3.9;
  items.forEach((it, i) => {
    const left = i < per;
    const k = left ? i : i - per;
    const v = L / 2 - 3.4 - (L - 9) * (0.2 + 0.8 * (k + 0.5) / per);
    const w = 3.3;
    const cover = it.cover;
    const aspect = cover ? Math.min(2.6, Math.max(1.6, cover.w / cover.h)) : 2.35;
    const h = w / aspect;
    const ex = lightboxSlab({
      image: cover ? cover.src : null,
      texture: cover ? null : cardTexture({
        kicker: it.collectionName || '文章', title: it.title, meta: itemMeta(it), body: itemBody(it),
      }, { w: 1024, h: Math.round(1024 / aspect) }),
      width: w, aspect,
      title: it.title, meta: itemMeta(it), body: itemBody(it),
      room: R.id, url: it.url, data: it, stand: 1.0,
    });
    const [x, z] = at(left ? -rowU : rowU, v);
    ex.group.position.set(x, 0, z);
    // angle each slab toward the visitor walking down the middle
    const [nx, nz] = dirOf(left ? 1 : -1);
    ex.group.rotation.y = faceY(nx, nz) + (left ? -0.34 : 0.34);
    g.add(ex.group);
    const nxv = Math.sin(ex.group.rotation.y), nzv = Math.cos(ex.group.rotation.y);
    ex.viewPos = new THREE.Vector3(x + nxv * (w * 0.56 + 0.7), 1.62, z + nzv * (w * 0.56 + 0.7));
    ex.viewLook = new THREE.Vector3(x, 1.0 + h / 2, z);
    ex.fov = 44;
    ctx.add(ex);
    ctx.walk.block(x - 0.8, x + 0.8, z - 1.8, z + 1.8);
    g.add(floorPool(x + nxv * 1.6, z + nzv * 1.6, 4.2, 4.2, { color: 0xffd9b0, opacity: 0.12 }));
  });

  /* ── a long table of light down the middle ───────────────────── */
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(0.08, L - 6),
    new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.5, fog: true }),
  );
  line.rotation.x = Math.PI / 2;
  if (!alongZ) line.rotation.z = Math.PI / 2;
  line.position.set(cx, 0.014, cz);
  g.add(line);

  const portals = dressDoors(g, R, {
    glow: 0xffe2b8,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  const intro = titleWall(R.name, `${cnCount(items.length)} 份 · ${(R.en || '').toUpperCase()}`, { size: 200 });
  const off = doorSide === 'w' ? [R.x0 + 0.42, cz + 3.4] : doorSide === 'e' ? [R.x1 - 0.42, cz - 3.4]
    : doorSide === 's' ? [R.x0 + 3.4, R.z1 - 0.42] : [R.x0 + 3.4, R.z0 + 0.42];
  intro.position.set(off[0], 2.6, off[1]);
  intro.rotation.y = faceY(doorSide === 'w' ? 1 : doorSide === 'e' ? -1 : 0, doorSide === 's' ? -1 : doorSide === 'n' ? 1 : 0);
  g.add(intro);

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  const f = L / 24;
  const point = (v, intensity) => {
    const [x, z] = at(0, v);
    return { type: 'point', pos: [x, 3.0, z], color: 0xffc890, intensity, distance: 16, decay: 1.6 };
  };
  const [sx, sz] = at(0, L / 2 - 2), [tx, tz] = at(0, L / 2 - 6);
  return {
    group: g,
    lights: [
      point(6 * f, 20), point(0, 20), point(-6 * f, 20),
      { type: 'spot', pos: [sx, H - 0.4, sz], target: [tx, 0, tz], color: 0xffe6c8, intensity: 50, distance: 18, angle: 0.8, penumbra: 0.9, decay: 1.2 },
    ],
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i * 2); });
    },
  };
}
