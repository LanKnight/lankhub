// Exhibit kit: framed photographs, hanging poem scrolls, lightbox slabs,
// terminal screens and steles. Each builder returns an Exhibit the museum
// registry can raycast, highlight, focus and describe.
import * as THREE from 'three';
import { materials } from '../core/textures.js';
import { loadTexture } from '../core/assets.js';
import { plaqueTexture, scrollTexture, sealTexture, cardTexture } from '../core/text.js';
import { theme } from '../core/theme.js';

let _id = 0;

/** Things that animate every frame register here. */
export const animators = [];

export class Exhibit {
  constructor(o) {
    this.id = 'x' + (_id++);
    this.kind = o.kind || 'photo';
    this.title = o.title || '';
    this.meta = o.meta || '';
    this.body = o.body || '';
    this.html = o.html || null;          // pre-built panel HTML (overrides body)
    this.room = o.room || '';
    this.group = o.group || new THREE.Group();
    this.hit = o.hit || null;            // invisible mesh used for picking
    this.viewPos = o.viewPos || new THREE.Vector3();
    this.viewLook = o.viewLook || new THREE.Vector3();
    this.fov = o.fov ?? 40;
    this.url = o.url || '';
    this.glowMats = o.glowMats || [];    // materials whose emissiveIntensity we boost
    this.glowBase = this.glowMats.map((m) => m.emissiveIntensity);
    this.marker = o.marker || null;      // cinnabar bar that appears on hover
    this.hover = 0;
    this.hoverT = 0;
    this.seen = false;
    this.data = o.data || null;
  }

  setHover(on) { this.hoverT = on ? 1 : 0; }

  update(dt, time) {
    if (this.hover === this.hoverT && !this.marker) return;
    this.hover += (this.hoverT - this.hover) * Math.min(1, dt * 9);
    const k = this.hover;
    this.glowMats.forEach((m, i) => { m.emissiveIntensity = this.glowBase[i] * (1 + k * 0.55); });
    if (this.marker) {
      this.marker.material.opacity = 0.18 + k * 0.82;
      this.marker.scale.x = 0.35 + k * 0.65;
    }
  }
}

/* ── shared pieces ─────────────────────────────────────────────── */

function hitBox(w, h, d) {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  m.userData.isHit = true;
  return m;
}

function markerBar(len = 0.5) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(len, 0.022),
    new THREE.MeshBasicMaterial({
      color: 0xe0573f, transparent: true, opacity: 0.18,
      depthWrite: false, fog: false, side: THREE.DoubleSide,
    }),
  );
  m.renderOrder = 4;
  return m;
}

/**
 * Picture plane. The balance between "lit by the room" and "glowing by itself"
 * comes from the theme: at night the image has to carry its own light, by day
 * it is simply a picture hanging in a bright room.
 * `glow` / `diffuse` are multipliers on the theme's values.
 */
function pictureMaterial(tex, { glow = 1, diffuse = 1 } = {}) {
  const K = theme().picture;
  const d = Math.min(1, K.diffuse * diffuse);
  return new THREE.MeshStandardMaterial({
    map: tex,
    color: new THREE.Color(d, d, d),
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: K.glow * glow,
    roughness: 0.6,
    metalness: 0.0,
  });
}

/* ── 画框：摄影作品 ───────────────────────────────────────────── */

/**
 * A framed picture hung on a wall.
 * @param {object} o
 * @param {number} o.width   frame width in metres (height derives from aspect)
 */
/* 加载 <img>（用于 canvas 拼图） */
function loadImageEl(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * 把多张照片拼成一张纹理（美术馆的「接触印相 / contact sheet」）。
 *
 * 为什么沙龙厅不用「主框+副框」：沙龙是 55 件的密排墙，一件展品占两个框会挤掉邻居。
 * 拼成一张网格图后，一个框里就能看到这件展品的全部照片，详情面板再逐张列。
 */
export async function contactSheet(urls, { cols = 2, cell = 512 } = {}) {
  const rows = Math.ceil(urls.length / cols);
  const c = document.createElement('canvas');
  c.width = cols * cell; c.height = rows * cell;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, c.width, c.height);
  const imgs = await Promise.all(urls.map(loadImageEl));
  imgs.forEach((img, i) => {
    if (!img) return;
    const cx = (i % cols) * cell, cy = Math.floor(i / cols) * cell;
    // cover 裁切：保持每格不变形
    const scale = Math.max(cell / img.width, cell / img.height);
    const sw = cell / scale, sh = cell / scale;
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, cx, cy, cell, cell);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function framedPhoto({
  image, aspect, width = 2.2, title, meta = '', body = '', room = '',
  frameColor = 0x0a0b0d, mat = true, glow = 1, data = null, url = '',
  sheet = null,
}) {
  const M = materials();
  const T = theme();
  const g = new THREE.Group();
  const h = width / aspect;
  const fw = 0.07;              // frame width
  const fd = 0.07;              // frame depth
  const inset = mat ? 0.11 : 0.0;

  // frame: four bars so the picture sits recessed
  const fm = new THREE.MeshStandardMaterial({ color: frameColor, roughness: 0.42, metalness: 0.3 });
  const bar = (w, hh, x, y) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, fd), fm);
    b.position.set(x, y, 0);
    return b;
  };
  g.add(bar(width + fw * 2, fw, 0, h / 2 + fw / 2));
  g.add(bar(width + fw * 2, fw, 0, -h / 2 - fw / 2));
  g.add(bar(fw, h, -width / 2 - fw / 2, 0));
  g.add(bar(fw, h, width / 2 + fw / 2, 0));
  const back = new THREE.Mesh(new THREE.BoxGeometry(width + fw, h + fw, 0.02), fm);
  back.position.z = -fd / 2 + 0.011;
  g.add(back);

  // passe-partout
  if (mat) {
    const pm = new THREE.Mesh(
      new THREE.PlaneGeometry(width, h),
      new THREE.MeshStandardMaterial({ color: T.mount, roughness: 0.95, metalness: 0 }),
    );
    pm.position.z = -fd / 2 + 0.03;
    g.add(pm);
  }

  // the picture itself
  const picMat = pictureMaterial(null, { glow });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(width - inset * 2, h - inset * 2), picMat);
  pic.position.z = -fd / 2 + 0.04;
  g.add(pic);

  if (sheet && sheet.urls && sheet.urls.length > 1) {
    /*
     * 多图展品：拼一张接触印相放进同一个画框。
     * 列数按画框比例估（正方形画框 3 列，宽画框 2~3 列），最多 9 张。
     */
    const n = Math.min(9, sheet.urls.length);
    const wide = (sheet.aspect || 1.4) > 1.6;
    const cols = wide ? (n <= 2 ? 2 : 3) : (n <= 4 ? 2 : 3);
    contactSheet(sheet.urls.slice(0, n), { cols }).then((tex) => {
      picMat.map = tex; picMat.emissiveMap = tex; picMat.needsUpdate = true;
    });
  } else {
    loadTexture(image).then((t) => {
      picMat.map = t; picMat.emissiveMap = t; picMat.needsUpdate = true;
    });
  }

  // plaque under the frame
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.23),
    new THREE.MeshBasicMaterial({
      map: plaqueTexture({ title, meta, w: 512, h: 256 }),
      transparent: true, opacity: 0.9, toneMapped: true,
    }),
  );
  plaque.position.set(-width / 2 + 0.23, -h / 2 - fw - 0.2, -fd / 2 + 0.02);
  g.add(plaque);

  const mk = markerBar(Math.min(0.9, width * 0.4));
  mk.position.set(0, -h / 2 - fw - 0.05, 0.02);
  g.add(mk);

  const hit = hitBox(width + 0.3, h + 0.5, 0.3);
  hit.position.y = -0.1;
  g.add(hit);

  return new Exhibit({
    kind: 'photo', title, meta, body, room, group: g, hit, url, data,
    glowMats: [picMat], marker: mk,
  });
}

/* ── 诗卷：悬挂的竖幅 ─────────────────────────────────────────── */

/**
 * A poem scroll hanging from a hook.
 * The group's origin sits on the floor under the scroll; the paper hangs
 * between `bottom` and `bottom + height`, and the whole thing sways from a
 * pivot at `bottom + height + cord`.
 * @param {object} o.item  清单里的诗（type: 'poem'）
 */
export function poemScroll({ item, width = 0.92, room = '', height = 2.76, bottom = 1.0, cord = 1.25, railY = null }) {
  const M = materials();
  const g = new THREE.Group();
  const hookY = bottom + height + cord;

  const poem = { title: item.title, body: item.text, author: item.author, work: item.source };
  const tex = scrollTexture(poem, { w: 512, h: Math.round(512 * (height / width)) });
  const S = theme().scroll;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, color: new THREE.Color(S.diffuse, S.diffuse, S.diffuse),
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: S.glow,
    roughness: 0.92, metalness: 0, side: THREE.DoubleSide,
  });

  // everything below hangs in a group pivoted at the hook
  const sway = new THREE.Group();
  sway.position.y = hookY;
  g.add(sway);

  const paper = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  paper.position.y = bottom + height / 2 - hookY;
  sway.add(paper);

  const rodGeo = new THREE.CylinderGeometry(0.026, 0.026, width * 1.14, 14);
  rodGeo.rotateZ(Math.PI / 2);
  const top = new THREE.Mesh(rodGeo, M.lacquer);
  top.position.y = bottom + height + 0.01 - hookY;
  const bot = new THREE.Mesh(rodGeo, M.lacquer);
  bot.position.y = bottom - 0.01 - hookY;
  bot.scale.set(1, 1.3, 1.3);
  sway.add(top, bot);

  // cords from the top rod up to the hook, then on up to the rail
  const cordMat = new THREE.LineBasicMaterial({ color: 0x7b7267, transparent: true, opacity: 0.75 });
  const topY = bottom + height + 0.02 - hookY;
  [-1, 1].forEach((s) => {
    const pts = [new THREE.Vector3(s * width * 0.42, topY, 0), new THREE.Vector3(0, 0, 0)];
    sway.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cordMat));
  });
  if (railY !== null) {
    g.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, hookY, 0), new THREE.Vector3(0, railY, 0)]),
      cordMat,
    ));
  }

  const hit = hitBox(width + 0.3, height + 0.35, 0.4);
  hit.position.y = bottom + height / 2;
  g.add(hit);

  // gentle sway, each scroll with its own phase
  const ph = Math.random() * Math.PI * 2, sp = 0.26 + Math.random() * 0.2;
  const amp = 0.010 + Math.random() * 0.010;
  animators.push((dt, t) => {
    sway.rotation.z = Math.sin(t * sp + ph) * amp;
    sway.rotation.x = Math.cos(t * sp * 0.73 + ph * 1.7) * amp * 0.8;
  });

  return new Exhibit({
    kind: 'poem', title: item.title, meta: `${item.author || ''}${item.source ? '《' + item.source + '》' : ''}`.trim(),
    body: item.text, room, group: g, hit, data: item, fov: 34,
    glowMats: [mat],
    viewLook: new THREE.Vector3(0, bottom + height * 0.5, 0),
  });
}

/* ── 文字卡：没有图片的展品 ─────────────────────────────────────── */

/**
 * A framed card carrying only type — for moments without a picture and
 * articles without a cover, so that no item is silently dropped from a room.
 * @param {object} o.item  清单里的展品
 */
export function textCard({ item, width = 2.4, aspect = 1.5, room = '', kicker = '' }) {
  const M = materials();
  const g = new THREE.Group();
  const h = width / aspect;
  const fw = 0.07, fd = 0.07;

  const fm = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.42, metalness: 0.3 });
  const bar = (w, hh, x, y) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, fd), fm);
    b.position.set(x, y, 0);
    return b;
  };
  g.add(bar(width + fw * 2, fw, 0, h / 2 + fw / 2));
  g.add(bar(width + fw * 2, fw, 0, -h / 2 - fw / 2));
  g.add(bar(fw, h, -width / 2 - fw / 2, 0));
  g.add(bar(fw, h, width / 2 + fw / 2, 0));

  const tex = cardTexture({
    kicker: kicker || item.collectionName || item.topicLabel || (item.type === 'poem' ? '诗句' : '动态'),
    title: item.title,
    meta: [item.date, item.author].filter(Boolean).join(' · '),
    body: item.text || item.summary || '',
  }, { w: 1024, h: Math.round(1024 / aspect) });
  const mat = pictureMaterial(tex, { glow: 0.9 });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(width, h), mat);
  pic.position.z = -fd / 2 + 0.04;
  g.add(pic);

  const mk = markerBar(Math.min(0.9, width * 0.4));
  mk.position.set(0, -h / 2 - fw - 0.05, 0.02);
  g.add(mk);

  const hit = hitBox(width + 0.3, h + 0.5, 0.3);
  hit.position.y = -0.1;
  g.add(hit);

  return new Exhibit({
    kind: item.type === 'article' ? 'article' : 'note',
    title: item.title, meta: [item.date, item.collectionName || item.topicLabel].filter(Boolean).join(' · '),
    body: item.text || item.summary || '', room, group: g, hit, url: item.url, data: item,
    glowMats: [mat], marker: mk,
  });
}

/* ── 灯箱碑：立式发光板（文章封面） ─────────────────────────────── */

export function lightboxSlab({ image = null, texture = null, width = 3.3, aspect = 2.35, title, meta = '', body = '', room = '', url = '', data = null, stand = 0.9 }) {
  const M = materials();
  const g = new THREE.Group();
  const h = width / aspect;
  const d = 0.22;

  const body2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, h + 0.16, d), M.dark);
  body2.position.set(0, stand + h / 2, 0);
  g.add(body2);

  const picMat = pictureMaterial(texture, { glow: 1.05 });
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(width, h), picMat);
  pic.position.set(0, stand + h / 2, d / 2 + 0.006);
  g.add(pic);
  if (image) loadTexture(image).then((t) => { picMat.map = t; picMat.emissiveMap = t; picMat.needsUpdate = true; });

  // thin bronze plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.34, 0.12, d + 0.3), M.bronze);
  plinth.position.set(0, 0.06, 0);
  g.add(plinth);

  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.35),
    new THREE.MeshBasicMaterial({ map: plaqueTexture({ title, meta, w: 512, h: 256 }), transparent: true, opacity: 0.92 }),
  );
  plaque.position.set(-width / 2 + 0.35, stand - 0.3, d / 2 + 0.01);
  plaque.rotation.x = -0.5;
  g.add(plaque);

  const mk = markerBar(1.2);
  mk.position.set(0, stand - 0.06, d / 2 + 0.02);
  g.add(mk);

  const hit = hitBox(width + 0.2, h + stand + 0.2, d + 0.4);
  hit.position.y = (h + stand) / 2;
  g.add(hit);

  return new Exhibit({
    kind: 'article', title, meta, body, room, group: g, hit, url, data,
    glowMats: [picMat], marker: mk, fov: 44,
  });
}

/* ── 终端屏：代码与项目 ───────────────────────────────────────── */

export function terminalScreen({ texture, image = null, glow = 1, title, meta = '', body = '', room = '', w = 2.2, aspect = 1.6, tilt = -0.16, data = null, url = '' }) {
  const M = materials();
  const g = new THREE.Group();
  const h = w / aspect;
  // a screen keeps glowing by day; a screenshot shown on it is mostly lit by the room
  const K = image ? theme().screenImage : theme().screen;

  const glass = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.08, 0.05), M.lacquer);
  g.add(glass);
  const mat = new THREE.MeshStandardMaterial({
    map: texture, color: new THREE.Color(K.diffuse, K.diffuse, K.diffuse),
    emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: K.glow * glow,
    roughness: 0.25, metalness: 0.1,
  });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  scr.position.z = 0.027;
  g.add(scr);

  // a screenshot can be shown on the glass instead of the terminal text
  if (image) {
    loadTexture(image).then((t) => {
      mat.map = t; mat.emissiveMap = t; mat.needsUpdate = true;
    });
  }

  // a hairline of light along the top edge
  const edge = new THREE.Mesh(
    new THREE.PlaneGeometry(w, 0.012),
    new THREE.MeshBasicMaterial({ color: 0x7fd6c2, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  edge.position.set(0, h / 2 + 0.02, 0.03);
  g.add(edge);

  const hit = hitBox(w + 0.15, h + 0.15, 0.25);
  g.add(hit);

  return new Exhibit({
    kind: 'terminal', title, meta, body, room, group: g, hit, data, url,
    glowMats: [mat], fov: 38,
  });
}

/* ── 石碑：整块立石 + 书法贴图 ─────────────────────────────────── */

export function stele({ texture, w = 1.7, h = 5.4, d = 0.42, emissive = 0.85, doubleSided = false }) {
  const M = materials();
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.dark);
  stone.position.y = h / 2;
  g.add(stone);

  const mk = () => new THREE.MeshStandardMaterial({
    map: texture, emissive: 0xffffff, emissiveMap: texture,
    emissiveIntensity: emissive * theme().stele.glow,
    roughness: 0.7, metalness: 0.05, transparent: true,
  });
  const m1 = mk();
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, h * 0.94), m1);
  f.position.set(0, h / 2, d / 2 + 0.004);
  g.add(f);
  const mats = [m1];
  if (doubleSided) {
    const m2 = mk();
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, h * 0.94), m2);
    b.position.set(0, h / 2, -d / 2 - 0.004);
    b.rotation.y = Math.PI;
    g.add(b);
    mats.push(m2);
  }

  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.16, d + 0.5), M.bronze);
  base.position.y = 0.08;
  g.add(base);

  const hit = hitBox(w + 0.2, h, d + 0.3);
  hit.position.y = h / 2;
  g.add(hit);

  return { group: g, hit, glowMats: mats };
}

/* ── 展签牌（独立小牌） ───────────────────────────────────────── */
export function standingPlaque({ title, meta = '', note = '', w = 0.62, h = 0.31 }) {
  const g = new THREE.Group();
  const M = materials();
  const t = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: plaqueTexture({ title, meta, note, w: 512, h: 256 }), transparent: true, opacity: 0.95 }),
  );
  t.position.y = 1.02;
  t.rotation.x = -0.55;
  g.add(t);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.0, 0.03), M.bronze);
  post.position.y = 0.5;
  g.add(post);
  return g;
}

export { sealTexture };
