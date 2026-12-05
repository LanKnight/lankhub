// 终端厅 —— 房间中央一条矮控制台，屏幕上是被拆开的工程；两侧墙上是文章灯箱。
// 数量不定：控制台长度随动态数量伸缩，放不下的动态改挂到侧墙；没有封面的文章
// 在远墙做成终端屏。
import * as THREE from 'three';
import {
  Builder, materials, faceY, floorPool, wallPool, shell, dressDoors, titleWall, hangWalls,
  portalBreath,
} from './common.js';
import { lightboxSlab, terminalScreen } from '../exhibits.js';
import { terminalTexture, cardTexture } from '../../core/text.js';
import { itemImage, itemMeta, itemBody } from '../../data/manifest.js';
import { cnCount } from '../../core/cn.js';

export function build(ctx, R, items) {
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const doorSide = R.doors[0]?.side || 'w';
  const { far, a: wallA, b: wallB } = hangWalls(R, doorSide);
  const alongZ = doorSide === 'n' || doorSide === 's';   // 进门方向是否沿 Z
  const roomLen = alongZ ? R.z1 - R.z0 : R.x1 - R.x0;

  shell(b, R);

  // ceiling grid of beams: the room reads as a server hall
  if (alongZ) {
    for (let x = R.x0 + 2; x < R.x1 - 1; x += 2.6) b.box(x, H - 0.22, cz, 0.24, 0.44, R.z1 - R.z0, M.dark);
    for (let z = R.z0 + 2; z < R.z1 - 1; z += 2.6) b.box(cx, H - 0.5, z, R.x1 - R.x0, 0.3, 0.24, M.dark);
  } else {
    for (let z = R.z0 + 2; z < R.z1 - 1; z += 2.6) b.box(cx, H - 0.22, z, R.x1 - R.x0, 0.44, 0.24, M.dark);
    for (let x = R.x0 + 2; x < R.x1 - 1; x += 2.6) b.box(x, H - 0.5, cz, 0.24, 0.3, R.z1 - R.z0, M.dark);
  }

  /* ── the island: a low console the screens stand on ──────────── */
  const moments = items.filter((i) => i.type === 'moment');
  const articles = items.filter((i) => i.type === 'article');
  const maxIsland = Math.max(4, roomLen - 6);
  const rowsWanted = Math.ceil(moments.length / 2);
  const rows = Math.max(1, Math.min(rowsWanted, Math.floor((maxIsland - 0.6) / 2.0)));
  const islandLen = rows * 2.0 + 0.6;
  const iw = 2.2;
  if (alongZ) {
    b.box(cx, 0.36, cz, iw, 0.72, islandLen, M.dark);
    b.box(cx, 0.74, cz, iw + 0.1, 0.04, islandLen + 0.1, M.bronze);
  } else {
    b.box(cx, 0.36, cz, islandLen, 0.72, iw, M.dark);
    b.box(cx, 0.74, cz, islandLen + 0.1, 0.04, iw + 0.1, M.bronze);
  }
  b.build(g, { castShadow: true, receiveShadow: true });
  if (alongZ) ctx.walk.block(cx - iw / 2 - 0.3, cx + iw / 2 + 0.3, cz - islandLen / 2 - 0.3, cz + islandLen / 2 + 0.3);
  else ctx.walk.block(cx - islandLen / 2 - 0.3, cx + islandLen / 2 + 0.3, cz - iw / 2 - 0.3, cz + iw / 2 + 0.3);

  // a light spine down the middle of the room, and the island's light-table top
  const spine = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, H - 0.6, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x7fd6c2, transparent: true, opacity: 0.75, fog: true }),
  );
  spine.position.set(cx, (H - 0.6) / 2, cz);
  g.add(spine);
  g.add(floorPool(cx, cz, 5, 5, { color: 0x7fd6c2, opacity: 0.3 }));
  const tableTop = new THREE.Mesh(
    new THREE.PlaneGeometry(alongZ ? iw - 0.15 : islandLen - 0.15, alongZ ? islandLen - 0.15 : iw - 0.15),
    new THREE.MeshBasicMaterial({
      color: 0x7fd6c2, transparent: true, opacity: 0.24,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }),
  );
  tableTop.rotation.x = -Math.PI / 2;
  tableTop.position.set(cx, 0.766, cz);
  g.add(tableTop);

  /* ── moments on the island, two columns ──────────────────────── */
  const onIsland = moments.slice(0, rows * 2);
  const overflow = moments.slice(rows * 2);
  onIsland.forEach((it, i) => {
    const img = itemImage(it);
    const aspect = img ? Math.min(1.9, Math.max(1.35, img.w / img.h)) : 1.6;
    const w = 1.5, h = w / aspect;
    const ex = terminalScreen({
      texture: terminalTexture({
        lines: [
          'p$ shot ' + it.date,
          'h' + it.title,
          'd' + itemMeta(it),
          '',
          't' + (itemBody(it) || '（无题记）'),
        ],
        title: 'moment', w: 800, h: Math.round(800 / aspect),
      }),
      image: img ? img.src : null,
      title: it.title, meta: itemMeta(it), body: itemBody(it) || '（无题记）',
      room: R.id, w, aspect, data: it, url: it.url,
    });
    const side = i % 2 === 0 ? 1 : -1;
    const along = -islandLen / 2 + 1.3 + Math.floor(i / 2) * 2.0;
    const y = 0.8 + h / 2;
    if (alongZ) {
      ex.group.position.set(cx + side * 0.7, y, cz + along);
      ex.group.rotation.y = faceY(side, 0) + side * 0.5;
      ex.viewPos = new THREE.Vector3(cx + side * 2.6, 1.62, cz + along);
      ex.viewLook = new THREE.Vector3(cx + side * 0.7, y, cz + along);
    } else {
      ex.group.position.set(cx + along, y, cz + side * 0.7);
      ex.group.rotation.y = faceY(0, side) + side * 0.5;
      ex.viewPos = new THREE.Vector3(cx + along, 1.62, cz + side * 2.6);
      ex.viewLook = new THREE.Vector3(cx + along, y, cz + side * 0.7);
    }
    g.add(ex.group);
    ex.fov = 40;
    ctx.add(ex);
  });

  /* ── side walls: article lightboxes (+ any moments that overflowed) ── */
  const withCover = articles.filter((a) => itemImage(a));
  const noCover = articles.filter((a) => !itemImage(a));
  const wallItems = [...withCover, ...overflow];
  const perWall = Math.max(1, Math.ceil(wallItems.length / 2));
  [wallA, wallB].forEach((wall, wi) => {
    const mine = wallItems.slice(wi * perWall, (wi + 1) * perWall);
    mine.forEach((it, k) => {
      const img = itemImage(it);
      const aspect = img ? Math.min(2.6, Math.max(1.6, img.w / img.h)) : 2.35;
      const w = 3.5, h = w / aspect;
      const u = (k + 0.5) / mine.length;
      const [x, z] = wall.pos(u, 0.5);
      const ex = lightboxSlab({
        image: img ? img.src : null,
        texture: img ? null : cardTexture({ kicker: itemMeta(it), title: it.title, body: itemBody(it) }, { w: 1024, h: Math.round(1024 / aspect) }),
        width: w, aspect,
        title: it.title, meta: itemMeta(it), body: itemBody(it),
        room: R.id, url: it.url, data: it, stand: 0.9,
      });
      ex.group.position.set(x, 0, z);
      ex.group.rotation.y = faceY(wall.nx, wall.nz);
      ex.group.children.forEach((c) => { if (c.position.y < 0.3) c.visible = false; });
      ex.group.position.y = 0.35;
      g.add(ex.group);
      const [vx, vz] = wall.pos(u, 3.4);
      ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
      ex.viewLook = new THREE.Vector3(x, 1.15 + h / 2 + 0.35, z);
      ex.fov = 44;
      ctx.add(ex);
      g.add(wallPool(wall.pos(u, 0.42)[0], 1.9, wall.pos(u, 0.42)[1], w * 1.7, h * 2.4, wall.side, { color: 0x9fe8d6, opacity: 0.14 }));
      g.add(floorPool(wall.pos(u, 1.6)[0], wall.pos(u, 1.6)[1], 4.4, 3.6, { color: 0x7fd6c2, opacity: 0.12 }));
    });
  });

  /* ── far wall: cover-less articles as terminals ───────────────── */
  noCover.forEach((it, i) => {
    const w = 2.0, aspect = 1.6, h = w / aspect;
    const u = (i + 0.5) / noCover.length;
    const [x, z] = far.pos(u, 0.5);
    const ex = terminalScreen({
      texture: terminalTexture({
        lines: ['p$ open ' + it.id, 'h' + it.title, 'd' + itemMeta(it), '', 't' + (it.summary || ''), '', 'g→ ' + it.url.replace(/^https?:\/\//, '')],
        title: 'post', w: 1024, h: 640,
      }),
      title: it.title, meta: itemMeta(it), body: itemBody(it),
      room: R.id, w, aspect, data: it, url: it.url,
    });
    ex.group.position.set(x, 2.05, z);
    ex.group.rotation.y = faceY(far.nx, far.nz);
    g.add(ex.group);
    const [vx, vz] = far.pos(u, 3.0);
    ex.viewPos = new THREE.Vector3(vx, 1.62, vz);
    ex.viewLook = new THREE.Vector3(x, 2.05, z);
    ex.fov = 40;
    ctx.add(ex);
    g.add(wallPool(far.pos(u, 0.42)[0], 2.05, far.pos(u, 0.42)[1], 2.9, 2.4, far.side, { color: 0x7fd6c2, opacity: 0.13 }));
    g.add(floorPool(far.pos(u, 1.5)[0], far.pos(u, 1.5)[1], 2.6, 3.2, { color: 0x7fd6c2, opacity: 0.14 }));
  });

  const portals = dressDoors(g, R, {
    glow: 0x9fe8d6,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  const door = R.doors[0]?.door;
  if (door) {
    const intro = titleWall(R.name, `${cnCount(items.length)} 件 · ${(R.en || '').toUpperCase()}`, { size: 230 });
    const off = doorSide === 'w' ? [R.x0 + 0.42, cz + 5.2] : doorSide === 'e' ? [R.x1 - 0.42, cz - 5.2]
      : doorSide === 's' ? [cx + 5.2, R.z1 - 0.42] : [cx - 5.2, R.z0 + 0.42];
    intro.position.set(off[0], 2.6, off[1]);
    intro.rotation.y = faceY(doorSide === 'w' ? 1 : doorSide === 'e' ? -1 : 0, doorSide === 's' ? -1 : doorSide === 'n' ? 1 : 0);
    g.add(intro);
  }

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  // 灯池只有 4 盏聚光 + 2 盏点光：三面墙各一盏、一盏给控制台，点光沿长轴补光
  const aim = (w, intensity) => {
    const [tx, tz] = w.pos(0.5, 0);
    return { type: 'spot', pos: [cx, H - 0.3, cz], target: [tx, 2.0, tz], color: 0x9fe8d6, intensity, distance: 24, angle: 1.05, penumbra: 0.9, decay: 1.2 };
  };
  const lights = [
    aim(wallA, 34), aim(wallB, 34), aim(far, 30),
    { type: 'spot', pos: [cx, H - 0.3, cz], target: [cx, 0, cz], color: 0xbff3e6, intensity: 60, distance: 20, angle: 0.9, penumbra: 0.9, decay: 1.2, shadow: true, shadowSize: 1024 },
  ];
  const quarter = (alongZ ? R.z1 - R.z0 : R.x1 - R.x0) * 0.3;
  for (const k of [-1, 1]) {
    lights.push({
      type: 'point',
      pos: [cx + (alongZ ? 0 : k * quarter), 3.0, cz + (alongZ ? k * quarter : 0)],
      color: 0x7fd6c2, intensity: 30, distance: 20, decay: 1.5,
    });
  }

  return {
    group: g,
    lights,
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i); });
    },
  };
}
