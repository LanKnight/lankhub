// 沙龙墙 —— 三面墙密密挂画，中间一张矮桌。
// 展品按类型分墙：文章挂一侧，动态挂远墙与另一侧；放不下的会顺延到下一面墙。
import * as THREE from 'three';
import {
  Builder, materials, faceY, floorPool, wallPool, shell, dressDoors, titleWall, hangWalls, packWall,
  wallFreeSpans, portalBreath,
} from './common.js';
import { framedPhoto, textCard } from '../exhibits.js';
import { itemImage, itemImages, itemMeta, itemBody } from '../../data/manifest.js';
import { cnCount } from '../../core/cn.js';

export function build(ctx, R, items) {
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const doorSide = R.doors[0]?.side || 'w';
  const { far, a: wallA, b: wallB } = hangWalls(R, doorSide);

  shell(b, R);

  // a warm wainscot band and a picture rail on the three hanging walls
  for (const w of [far, wallA, wallB]) {
    const [x0, z0] = w.pos(0, 0.42), [x1, z1] = w.pos(1, 0.42);
    const alongX = w.side === 'n' || w.side === 's';
    b.box((x0 + x1) / 2, 0.5, (z0 + z1) / 2, alongX ? w.len : 0.06, 1.0, alongX ? 0.06 : w.len, M.dark);
    b.box((x0 + x1) / 2, 3.7, (z0 + z1) / 2, alongX ? w.len : 0.08, 0.05, alongX ? 0.05 : w.len, M.bronze);
  }

  // a long low table in the middle, pushed toward the far wall
  const alongZ = doorSide === 'n' || doorSide === 's';
  const tableX = alongZ ? cx : cx + (doorSide === 'w' ? 3 : -3);
  const tableZ = alongZ ? cz + (doorSide === 's' ? -3 : 3) : cz;
  b.box(tableX, 0.42, tableZ, alongZ ? 1.1 : 5.2, 0.08, alongZ ? 5.2 : 1.1, M.dark);
  for (const d of [-2.2, 2.2]) {
    b.box(tableX + (alongZ ? 0 : d), 0.2, tableZ + (alongZ ? d : 0), alongZ ? 0.9 : 0.16, 0.4, alongZ ? 0.16 : 0.9, M.dark);
  }

  b.build(g, { castShadow: true, receiveShadow: true });
  ctx.walk.block(tableX - (alongZ ? 0.85 : 2.9), tableX + (alongZ ? 0.85 : 2.9), tableZ - (alongZ ? 2.9 : 0.85), tableZ + (alongZ ? 2.9 : 0.85));

  /* ── distribute the items over the three walls ───────────────── */
  // 动态先均分到两侧墙，放不下的连同文章一起挂远墙；每面墙的容量按实际画幅估算。
  const articles = items.filter((i) => i.type === 'article');
  const others = items.filter((i) => i.type !== 'article');
  const wallH = 3.0, y0 = 2.45, inset = 0.43;
  const ROWS = 2;

  const hung = [];
  /*
   * 沿「可用墙段」分段打包：侧翼房间的门可能开在挂画的那面墙上
   * （例如拾遗的门就在捕光廊的东墙），整段墙直接打包会让画框压住门口。
   */
  const hang = (wall, list) => {
    const segs = wallFreeSpans(R, wall, 1.5, 0.75);
    const rest = list.slice();
    let used = 0;
    for (const [s, e] of segs) {
      if (!rest.length) break;
      const segLen = e - s;
      if (segLen < 1.6) continue;
      const { placed, used: u } = packWall(rest, segLen, wallH, {
        maxW: 2.1, rowH: 1.35,
        sizeOf: (it) => { const im = itemImage(it); return im ? im.w / im.h : 1.5; },
      });
      for (const p of placed) hung.push({ wall, ...p, dist: s + p.px });
      rest.splice(0, u);
      used += u;
    }
    return used;
  };
  // 容量按最大画幅估（保守），这样打包时不会多出第三行而被丢掉
  const capacity = (wall) => Math.max(1, Math.floor((wall.len - 3 + 0.26) / (2.1 + 0.26))) * ROWS;

  let rest = others.slice();
  const onA = rest.slice(0, Math.min(Math.ceil(rest.length / 2), capacity(wallA)));
  rest = rest.slice(onA.length);
  const onB = rest.slice(0, Math.min(rest.length, capacity(wallB)));
  rest = rest.slice(onB.length);
  const onFar = [...articles, ...rest];

  if (items.length <= 4) {
    // 展品很少时全挂远墙：一进门就能看见，不会落在两侧墙的视野之外
    const used = hang(far, items);
    if (used < items.length) console.warn(`[${R.id}] 墙面放不下，${items.length - used} 件没有展出`);
  } else {
    hang(wallA, onA);
    hang(wallB, onB);
    const usedFar = hang(far, onFar);
    if (usedFar < onFar.length) console.warn(`[${R.id}] 墙面放不下，${onFar.length - usedFar} 件没有展出`);
  }

  for (const p of hung) {
    const { wall, item, px, py, w, aspect } = p;
    const dist = typeof p.dist === 'number' ? p.dist : px / (wall.len - 3) * wall.len;
    const [x, z] = wall.pos(wall.len ? dist / wall.len : 0, inset);
    const y = y0 + (py - wallH / 2);
    const im = itemImage(item);
    // 多图动态：一个画框里拼成「接触印相」（沙龙墙密，一件展品不能占两个框）
    const all = itemImages(item);
    const sheet = all.length > 1 ? { urls: all.map((x) => x.src), aspect } : null;
    const ex = im
      ? framedPhoto({
        image: im.src, aspect, width: w,
        title: item.title, meta: itemMeta(item), body: itemBody(item) || '（无题记）',
        room: R.id, data: item, url: item.url, mat: false, glow: 0.68, sheet,
      })
      : textCard({ item, width: w, aspect: 1.5, room: R.id });
    ex.group.position.set(x, y, z);
    ex.group.rotation.y = faceY(wall.nx, wall.nz);
    g.add(ex.group);
    const [vx, vz] = wall.pos(wall.len ? dist / wall.len : 0, inset + Math.max(1.8, w * 0.95));
    ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
    ex.viewLook = new THREE.Vector3(x, y, z);
    ex.fov = 38;
    ctx.add(ex);
  }

  /* ── warm lamps ──────────────────────────────────────────────── */
  for (const dx of [-7, 0, 7]) g.add(floorPool(cx + dx, cz, 6, 8, { color: 0xffcf9a, opacity: 0.09, soft: true }));
  g.add(floorPool(tableX, tableZ, alongZ ? 3 : 5.5, alongZ ? 5.5 : 3, { color: 0xffd9a8, opacity: 0.2 }));
  // a wash behind each hang so the walls are not black holes
  for (const w of [far, wallA, wallB]) {
    const [x, z] = w.pos(0.5, 0.42);
    g.add(wallPool(x, 2.5, z, w.len - 2, 3.6, w.side, { color: 0xffc890, opacity: w.len > 24 ? 0.16 : 0.12 }));
  }

  const portals = dressDoors(g, R, {
    glow: 0xffe6c4,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  // title on the entrance wall, beside the door
  const door = R.doors[0]?.door;
  if (door) {
    const intro = titleWall(R.name, `${cnCount(items.length)} 件 · ${(R.en || '').toUpperCase()}`, { size: 190 });
    const off = doorSide === 'w' ? [R.x0 + 0.42, cz + 5.2] : doorSide === 'e' ? [R.x1 - 0.42, cz - 5.2]
      : doorSide === 's' ? [cx + 5.2, R.z1 - 0.42] : [cx - 5.2, R.z0 + 0.42];
    intro.position.set(off[0], 2.6, off[1]);
    intro.rotation.y = faceY(doorSide === 'w' ? 1 : doorSide === 'e' ? -1 : doorSide === 's' ? 0 : 0, doorSide === 's' ? -1 : doorSide === 'n' ? 1 : 0);
    g.add(intro);
  }

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  // 灯池只有 4 盏聚光 + 2 盏点光：先每面墙一盏，长墙再补一盏，剩下的给矮桌
  const spotFor = (w, u, intensity) => {
    const [tx, tz] = w.pos(u, 0);
    return { type: 'spot', pos: [cx, H - 0.3, cz], target: [tx, 2.4, tz], color: 0xffd9a8, intensity, distance: 26, angle: 1.05, penumbra: 0.9, decay: 1.2 };
  };
  const spots = [spotFor(wallA, 0.5, 46), spotFor(wallB, 0.5, 46), spotFor(far, 0.5, 44)];
  for (const w of [wallA, wallB]) {
    if (w.len > 24 && spots.length < 4) spots.push(spotFor(w, w === wallA ? 0.24 : 0.76, 40));
  }
  if (spots.length < 4) spots.push({ type: 'spot', pos: [cx, H - 0.3, cz], target: [tableX, 0, tableZ], color: 0xffe2b8, intensity: 55, distance: 18, angle: 0.85, penumbra: 0.9, decay: 1.2, shadow: true, shadowSize: 1024 });
  const long = Math.max(R.x1 - R.x0, R.z1 - R.z0);
  const along = (R.x1 - R.x0) > (R.z1 - R.z0) ? [1, 0] : [0, 1];
  const points = [-0.28, 0.28].map((k, i) => ({
    type: 'point', pos: [cx + along[0] * long * k, 3.0, cz + along[1] * long * k],
    color: 0xffc890, intensity: i ? 22 : 26, distance: 20, decay: 1.5,
  }));

  return {
    group: g,
    lights: [...spots, ...points],
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i + 1); });
    },
  };
}
