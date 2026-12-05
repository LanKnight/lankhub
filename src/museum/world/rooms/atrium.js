// 中庭 —— 八角穹顶、天光、水面中央的题记碑。
// 四面正墙开门（开哪几面由平面生成器决定），四道斜墙上挂主视觉、馆主与馆藏。
import * as THREE from 'three';
import {
  Builder, materials, wallBetween, faceY, glowPlane, ringCeiling, floorPool, dressDoors, DOOR,
  portalBreath,
} from './common.js';
import { lightShaft } from '../arch.js';
import { titleTexture, plaqueTexture, FONT } from '../../core/text.js';
import { loadTexture } from '../../core/assets.js';
import { stele, Exhibit } from '../exhibits.js';
import { octagon } from '../plan.js';
import { theme } from '../../core/theme.js';

export function build(ctx, R) {
  const { site, resume, items } = ctx.manifest;
  const M = materials();
  const T = theme();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const pts = octagon(R.cx, R.cz, R.a);
  const half = R.a * Math.tan(Math.PI / 8);    // half-length of each wall

  // cardinal walls carry the doorways (only the ones the plan actually has)
  const on = (side) => R.doors.find((d) => d.side === side)?.door || null;
  const dn = on('n'), ds = on('s'), dw = on('w'), de = on('e');
  b.wallX(R.cz + R.a, R.cx - half, R.cx + half, H, { thick: 0.9, door: ds ? { x: ds.x, w: DOOR.w, h: DOOR.h } : null });
  b.wallX(R.cz - R.a, R.cx - half, R.cx + half, H, { thick: 0.9, door: dn ? { x: dn.x, w: DOOR.w, h: DOOR.h } : null });
  b.wallZ(R.cx - R.a, R.cz - half, R.cz + half, H, { thick: 0.9, door: dw ? { z: dw.z, w: DOOR.w, h: DOOR.h } : null });
  b.wallZ(R.cx + R.a, R.cz - half, R.cz + half, H, { thick: 0.9, door: de ? { z: de.z, w: DOOR.w, h: DOOR.h } : null });
  for (const i of [0, 2, 4, 6]) {
    const p = pts[i], q = pts[(i + 1) % 8];
    wallBetween(b, p.x, p.z, q.x, q.z, H, { thick: 0.9 });
  }

  // plinth for the stele
  b.slab(R.cx, 0.06, R.cz, 4.6, 4.6, 0.12, M.dark);
  b.slab(R.cx, 0.17, R.cz, 3.5, 3.5, 0.1, M.bronze);

  // four stone benches on the diagonals
  for (const [dx, dz] of [[7.6, 7.6], [-7.6, 7.6], [7.6, -7.6], [-7.6, -7.6]]) {
    b.box(R.cx + dx, 0.24, R.cz + dz, 2.6, 0.48, 0.72, M.dark, Math.atan2(-dz, dx) + Math.PI / 2);
  }

  b.build(g, { castShadow: true, receiveShadow: true });

  // ceiling ring with an oculus, and the sky above it
  g.add(ringCeiling(R.cx, H, R.cz, 4.3, 15.5, M.stone(1, 1), 56));
  const sky = new THREE.Mesh(
    new THREE.CircleGeometry(4.7, 48),
    new THREE.MeshBasicMaterial({ color: T.sky, fog: false }),
  );
  sky.rotation.x = Math.PI / 2;
  sky.position.set(R.cx, H + 2.5, R.cz);
  g.add(sky);
  const drum = new THREE.Mesh(
    new THREE.CylinderGeometry(4.3, 4.3, 2.5, 56, 1, true),
    new THREE.MeshStandardMaterial({ color: T.drum, roughness: 0.9, side: THREE.BackSide }),
  );
  drum.position.set(R.cx, H + 1.25, R.cz);
  g.add(drum);

  /* ── the stele ───────────────────────────────────────────────── */
  const hanzi = (s) => String(s || '').replace(/[^\u4e00-\u9fa5]/g, '');
  const mottoTex = titleTexture(hanzi(site.motto), {
    w: 512, h: 2048, size: 234, font: FONT.brush, vertical: true,
    color: T.text.stone, glow: T.text.stoneGlow, letter: 0.08, blur: T.text.stoneBlur,
  });
  const st = stele({ texture: mottoTex, w: 1.55, h: 5.6, d: 0.46, emissive: 0.95, doubleSided: true });
  st.group.position.set(R.cx, 0.22, R.cz);
  st.group.add(st.hit);
  g.add(st.group);
  ctx.add(new Exhibit({
    kind: 'stele', title: site.motto, meta: '《周易 · 乾卦 · 象传》',
    body: `「${site.motto}。」\n\n这是 ${site.siteName} 首页的第一句话，也是整座馆的题记。\n\n地势坤，君子以厚德载物。`,
    room: R.id, group: st.group, hit: st.hit, glowMats: st.glowMats, fov: 44,
    viewPos: new THREE.Vector3(R.cx, 1.62, R.cz + 6.4),
    viewLook: new THREE.Vector3(R.cx, 3.0, R.cz),
  }));

  /* ── light shaft from the oculus ─────────────────────────────── */
  const shaft = lightShaft({ radius: 4.3, height: H, color: 0xcfdcf5, opacity: 0.12, blades: 4 });
  shaft.position.set(R.cx, 0, R.cz);
  const shaft2 = lightShaft({ radius: 2.2, height: H, color: 0xe6eefc, opacity: 0.14, blades: 3 });
  shaft2.position.set(R.cx, 0, R.cz);
  g.add(shaft, shaft2);
  g.add(floorPool(R.cx, R.cz, 15, 15, { color: 0xdfe9ff, opacity: 0.26 }));
  g.add(floorPool(R.cx, R.cz, 5.4, 5.4, { color: 0xffffff, opacity: 0.3 }));

  /* ── the four diagonal walls ─────────────────────────────────── */
  const diag = (i) => {
    const p = pts[i], q = pts[(i + 1) % 8];
    const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
    let nx = R.cx - mx, nz = R.cz - mz;
    const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    return { mx, mz, nx, nz, len, tx: (q.x - p.x) / len, tz: (q.z - p.z) / len };
  };

  /** A self-lit panel hung on diagonal wall `i`, with a bronze backing. */
  const panel = (i, w, h, y, { intensity = 0.75, tex = null, url = null, rough = 0.6 } = {}) => {
    const d = diag(i);
    const mat = glowPlane(tex, { intensity, rough });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(d.mx + d.nx * 0.48, y, d.mz + d.nz * 0.48);
    m.rotation.y = faceY(d.nx, d.nz);
    g.add(m);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.26, h + 0.26, 0.05), M.bronze);
    fr.position.set(d.mx + d.nx * 0.45, y, d.mz + d.nz * 0.45);
    fr.rotation.y = faceY(d.nx, d.nz);
    g.add(fr);
    if (url) loadTexture(url).then((t) => { mat.map = t; mat.emissiveMap = t; mat.needsUpdate = true; });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.copy(m.position); hit.rotation.y = m.rotation.y; hit.userData.isHit = true;
    g.add(hit);
    // a soft wash on the wall around the panel, so it sits in the room
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.7, h * 2.1),
      new THREE.MeshBasicMaterial({
        map: M.poolSoft, color: 0xffe6c8, transparent: true, opacity: 0.22 * T.fx.wash,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
      }),
    );
    wash.position.set(d.mx + d.nx * 0.46, y, d.mz + d.nz * 0.46);
    wash.rotation.y = faceY(d.nx, d.nz);
    wash.renderOrder = 1;
    g.add(wash);
    return { mat, hit, d, view: new THREE.Vector3(d.mx + d.nx * (w * 0.55 + 1.6), 1.62, d.mz + d.nz * (w * 0.55 + 1.6)), look: new THREE.Vector3(d.mx, y - 0.2, d.mz) };
  };

  // the site's own hero images, on the two northern diagonals
  const heroSlots = [4, 6];
  (site.hero || []).slice(0, 2).forEach((hero, k) => {
    const i = heroSlots[k];
    const w = 9.0, h = w / (hero.w / hero.h), y = 4.7;
    const p = panel(i, w, h, y, { intensity: 0.82, url: hero.src, rough: 0.5 });
    const pl = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.45),
      new THREE.MeshBasicMaterial({ map: plaqueTexture({ title: hero.title, meta: hero.meta }, { w: 512, h: 256 }), transparent: true, opacity: 0.9 }),
    );
    pl.position.set(p.d.mx + p.d.nx * 0.5 + p.d.tx * (w / 2 - 0.5), y - h / 2 - 0.45, p.d.mz + p.d.nz * 0.5 + p.d.tz * (w / 2 - 0.5));
    pl.rotation.y = faceY(p.d.nx, p.d.nz);
    g.add(pl);
    ctx.add(new Exhibit({
      kind: 'mural', title: hero.title, meta: hero.meta, body: hero.body,
      room: R.id, group: g, hit: p.hit, glowMats: [p.mat], fov: 46,
      viewPos: p.view, viewLook: p.look,
    }));
  });

  // SW — the keeper of the museum
  {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.textAlign = 'center';
    x.fillStyle = T.text.plate;
    x.font = `400 190px ${FONT.brush}`;
    x.fillText(resume.name, 512, 250);
    x.font = `400 62px ${FONT.kai}`;
    x.fillStyle = '#c8402f';
    x.fillText(resume.alias, 512, 340);
    x.fillStyle = T.text.plateSub;
    x.font = `400 42px ${FONT.serif}`;
    x.fillText(site.tagline, 512, 470);
    x.fillStyle = T.text.plateGold;
    x.font = `400 36px ${FONT.serif}`;
    x.fillText((site.tags || []).join('　·　'), 512, 548);
    x.fillStyle = T.text.plateDim;
    x.font = `400 28px ${FONT.mono}`;
    x.fillText(resume.city, 512, 640);
    x.font = `400 25px ${FONT.mono}`;
    x.fillText(resume.email, 512, 686);
    x.fillStyle = T.text.plateDim;
    x.font = `400 26px ${FONT.serif}`;
    x.fillText(site.footer, 512, 800);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const p = panel(2, 7.4, 7.4, 4.7, { tex, intensity: 0.78 });
    ctx.add(new Exhibit({
      kind: 'identity', title: `${resume.name} · ${resume.alias}`, meta: resume.role,
      body: `${site.tagline}\n${(site.tags || []).join(' · ')}\n\n${resume.self.join('\n')}`,
      html: identityHtml(ctx.manifest), room: R.id, group: g, hit: p.hit, glowMats: [p.mat], fov: 46,
      viewPos: p.view, viewLook: p.look,
    }));
  }

  // SE — the collection index, one row per room that actually holds something
  const rows = ctx.plan.order
    .map((id) => ctx.plan.rooms[id])
    .filter((r) => r.items.length)
    .map((r) => [r.name, r.subtitle || '', r.items.length]);
  {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.textAlign = 'left';
    x.fillStyle = T.text.plateDim;
    x.font = `400 28px ${FONT.mono}`;
    x.fillText('COLLECTION', 96, 120);
    x.fillStyle = '#c8402f';
    x.fillRect(96, 142, 70, 3);
    const step = Math.min(116, Math.floor(680 / Math.max(1, rows.length)));
    rows.forEach(([name, desc, n], i) => {
      const y = 250 + i * step;
      x.textAlign = 'left';
      x.fillStyle = T.text.plate;
      x.font = `400 ${step > 100 ? 78 : 60}px ${FONT.brush}`;
      x.fillText(name, 96, y);
      x.fillStyle = T.text.plateSub;
      x.font = `400 26px ${FONT.serif}`;
      x.fillText(desc, 330, y - 8);
      x.textAlign = 'right';
      x.fillStyle = T.text.plateGold;
      x.font = `400 40px ${FONT.mono}`;
      x.fillText(String(n).padStart(2, '0'), 928, y);
      x.fillStyle = T.text.plateRule;
      x.fillRect(96, y + 22, 832, 1);
    });
    const nMoments = items.filter((i) => i.type === 'moment').length;
    const nPoems = items.filter((i) => i.type === 'poem').length;
    const nArticles = items.filter((i) => i.type === 'article').length;
    x.textAlign = 'left';
    x.fillStyle = T.text.plateDim;
    x.font = `400 24px ${FONT.mono}`;
    x.fillText(`${nArticles} 篇文章　·　${nMoments} 条动态　·　${nPoems} 句诗`, 96, 968);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const p = panel(0, 7.4, 7.4, 4.7, { tex, intensity: 0.78 });
    ctx.add(new Exhibit({
      kind: 'index', title: '馆藏', meta: `${nMoments} 条动态 · ${nPoems} 句诗 · ${nArticles} 篇文章`,
      body: `这座馆里的一切，都取自 ${site.url.replace(/^https?:\/\//, '')}。`,
      html: indexHtml(ctx.manifest, rows), room: R.id, group: g, hit: p.hit, glowMats: [p.mat], fov: 46,
      viewPos: p.view, viewLook: p.look,
    }));
  }

  /* ── doorways ────────────────────────────────────────────────── */
  const portals = dressDoors(g, R, {
    glow: 0xffe6c4, glowOpacity: 0.19,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });
  for (const { side, door } of R.doors) {
    // a pool of light spilling in from the next room
    const alongX = door.axis === 'x';
    const dir = side === 's' || side === 'e' ? 1 : -1;
    const px = alongX ? door.x : door.x + dir * 3.4;
    const pz = alongX ? door.z + dir * 3.4 : door.z;
    g.add(floorPool(px, pz, alongX ? 4.8 : 6.6, alongX ? 6.6 : 4.8, { color: 0xffe6c4, opacity: 0.2 }));
  }

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  return {
    group: g,
    lights: [
      { type: 'spot', pos: [R.cx, H + 1.6, R.cz], target: [R.cx, 0, R.cz], color: 0xdbe6ff, intensity: 300, distance: 32, angle: 0.36, penumbra: 0.6, decay: 1.05, shadow: true, shadowSize: 1024 },
      { type: 'point', pos: [R.cx, 1.0, R.cz + 2.6], color: 0xff6a4a, intensity: 4.5, distance: 11, decay: 1.8 },
      { type: 'point', pos: [R.cx, 1.0, R.cz - 2.6], color: 0xff6a4a, intensity: 4.5, distance: 11, decay: 1.8 },
      { type: 'spot', pos: [R.cx, H - 1, R.cz - 7], target: [R.cx, 4.2, R.cz - 13], color: 0xffe9cc, intensity: 90, distance: 26, angle: 0.75, penumbra: 0.9, decay: 1.2 },
      { type: 'spot', pos: [R.cx, H - 1, R.cz + 7], target: [R.cx, 4.2, R.cz + 13], color: 0xffe9cc, intensity: 60, distance: 26, angle: 0.75, penumbra: 0.9, decay: 1.2 },
      { type: 'point', pos: [R.cx - 9, 6.5, R.cz], color: 0xdfe9ff, intensity: 26, distance: 20, decay: 1.5 },
    ],
    update(dt, t) {
      shaft.rotation.y = t * 0.02;
      shaft2.rotation.y = -t * 0.035;
      for (const p of portals) p.glow.children[0].material.opacity = portalBreath(t, p.hit.position.x * 0.3);
    },
  };
}

/* ── panel HTML ────────────────────────────────────────────────── */
function identityHtml(m) {
  const { resume, site } = m;
  return `
    <div class="p-kicker">馆主</div>
    <h2 class="p-title">${resume.name}</h2>
    <div class="p-meta">${resume.alias} · ${resume.role}</div>
    <div class="p-rule"></div>
    <div class="p-body">${site.tagline}\n${(site.tags || []).join(' · ')}</div>
    <div class="p-h">自述</div>
    <ul class="p-list">${resume.self.map((s) => `<li>${s}</li>`).join('')}</ul>
    <div class="p-h">兴趣</div>
    <ul class="p-list">${resume.interests.map((s) => `<li>${s}</li>`).join('')}</ul>
    <div class="p-h">联系</div>
    <dl class="p-kv">
      <dt>邮箱</dt><dd>${resume.email}</dd>
      <dt>城市</dt><dd>${resume.city}</dd>
      ${resume.github ? `<dt>GitHub</dt><dd><a href="${resume.github}" target="_blank" rel="noopener">${resume.github.replace(/^https?:\/\//, '')}</a></dd>` : ''}
    </dl>
    <a class="p-link" href="${site.url}/resume" target="_blank" rel="noopener">查看完整简历 →</a>
  `;
}

function indexHtml(m, rows) {
  const { site, items } = m;
  const n = (t) => items.filter((i) => i.type === t).length;
  return `
    <div class="p-kicker">馆藏</div>
    <h2 class="p-title is-serif">${n('moment')} 条动态 · ${n('poem')} 句诗 · ${n('article')} 篇文章</h2>
    <div class="p-meta">全部取自 ${site.url.replace(/^https?:\/\//, '')}</div>
    <div class="p-rule"></div>
    <ul class="p-list">
      ${rows.map(([name, desc, c]) => `<li><b>${name}</b>　${desc}　<i style="font-style:normal;color:var(--gold);font-family:var(--mono)">${c}</i></li>`).join('')}
    </ul>
    <a class="p-link" href="${site.url}/blog/moments" target="_blank" rel="noopener">翻看全部动态 →</a>
  `;
}
