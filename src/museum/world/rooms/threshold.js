// 序厅 —— 一条长廊，尽头只有一道门。
// 房间尺寸、门的位置都由平面生成器给出；墙上的字来自清单（站点文案）。
import * as THREE from 'three';
import {
  Builder, materials, faceY, glowPlane, floorPool, shell, DOOR,
  portalBreath,
} from './common.js';
import { portalGlow, doorFrame } from '../arch.js';
import { titleTexture, sealTexture, FONT } from '../../core/text.js';

export function build(ctx, R) {
  const { site } = ctx.manifest;
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2;
  const half = (R.x1 - R.x0) / 2;

  shell(b, R);

  // pilasters: a rhythm of shallow ribs down both walls
  for (let z = R.z1 - 2.5; z > R.z0 + 1.5; z -= 4.0) {
    for (const s of [-1, 1]) {
      b.column(cx + s * (half - 0.2), z, 0.44, H, { d: 0.7 });
      b.box(cx + s * (half - 0.43), 1.62, z, 0.02, 0.02, 0.72, M.bronze);   // hairline at eye height
    }
  }
  // ceiling beams
  for (let z = R.z1 - 4.5; z > R.z0 + 2.5; z -= 4.0) b.box(cx, H - 0.35, z, R.x1 - R.x0, 0.7, 0.5, M.stone(1, 1));

  b.build(g);

  /* ── the inscription ─────────────────────────────────────────── */
  const innerZ = R.z0 + 0.41;
  ['墨', '境'].forEach((ch, i) => {
    const tex = titleTexture(ch, { w: 512, h: 512, size: 400, font: FONT.brush });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), glowPlane(tex, { intensity: 1.25 }));
    m.position.set(cx + (i === 0 ? -2.58 : 2.58), 3.9, innerZ);
    g.add(m);
  });

  const vertical = (text, size) => titleTexture(text, {
    w: 256, h: 2048, size, font: FONT.brush, vertical: true, letter: 0.1,
  });
  // 竖排题记与副标题：只留汉字，标点与间隔号在竖排里没有位置
  const hanzi = (s) => String(s || '').replace(/[^\u4e00-\u9fa5]/g, '');
  const motto = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 4.0), glowPlane(vertical(hanzi(site.motto), 168), { intensity: 0.7 }));
  motto.position.set(R.x0 + 0.42, 3.0, R.z1 - 6.8);
  motto.rotation.y = faceY(1, 0);
  g.add(motto);

  const tagsText = hanzi(site.tagline);
  if (tagsText) {
    const tags = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 3.68), glowPlane(vertical(tagsText, 160), { intensity: 0.5 }));
    tags.position.set(R.x1 - 0.42, 3.0, R.z1 - 6.8);
    tags.rotation.y = faceY(-1, 0);
    g.add(tags);
  }

  const seal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.44, 0.44),
    new THREE.MeshBasicMaterial({ map: sealTexture(), transparent: true, opacity: 0.95 }),
  );
  seal.position.set(cx + 2.58, 2.2, innerZ);
  g.add(seal);

  /* ── light: only the door ahead ──────────────────────────────── */
  const door = R.doors[0]?.door;
  const pg = portalGlow({ w: DOOR.w, h: DOOR.h, color: 0xffe6c4, opacity: 0.24 });
  pg.position.set(door.x, 0, door.z);
  g.add(pg);
  const frame = doorFrame({ w: DOOR.w, h: DOOR.h, depth: 2.0 });
  frame.position.set(door.x, 0, door.z);
  g.add(frame);

  g.add(floorPool(door.x, R.z0 + 2.4, 7, 10, { color: 0xffe0b8, opacity: 0.15, soft: true }));
  g.add(floorPool(door.x, door.z, 4, 5, { color: 0xffe6c8, opacity: 0.28 }));

  ctx.scene.add(g);

  return {
    group: g,
    lights: [
      { type: 'point', pos: [door.x, 3.4, R.z0 + 1.8], color: 0xffdcae, intensity: 14, distance: 20, decay: 1.7 },
      { type: 'point', pos: [door.x, 2.4, door.z + 1.2], color: 0xffe6c8, intensity: 20, distance: 16, decay: 1.6 },
    ],
    update(dt, t) {
      pg.children[0].material.opacity = portalBreath(t, 0);
    },
  };
}
