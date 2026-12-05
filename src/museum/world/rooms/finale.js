// 终章 —— 一扇窗（站点的主视觉）、一块简历碑、两侧墙上是项目与实践。
import * as THREE from 'three';
import {
  Builder, materials, faceY, glowPlane, floorPool, wallPool, shell, dressDoors,
  portalBreath,
} from './common.js';
import { titleTexture, terminalTexture, resumeTexture, FONT } from '../../core/text.js';
import { loadTexture } from '../../core/assets.js';
import { stele, terminalScreen, Exhibit } from '../exhibits.js';
import { theme } from '../../core/theme.js';

export function build(ctx, R) {
  const { site, resume } = ctx.manifest;
  const M = materials();
  const g = new THREE.Group(); g.name = R.id;
  const b = new Builder(`${R.id}-arch`);
  const H = R.h;
  const cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2;
  const len = R.z1 - R.z0;

  shell(b, R);

  // The resume stele stands off-centre, turned toward the door, so the window
  // and the closing lines on the far wall stay in view. Its step goes with it.
  const sx = R.x0 + 4.7, sz = cz - 0.4, srot = 0.42;
  b.box(sx, 0.06, sz, 3.8, 0.12, 2.6, M.dark, srot);
  b.box(sx, 0.17, sz, 3.0, 0.1, 1.7, M.bronze, srot);

  // deep fins framing the window wall
  for (const s of [-1, 1]) b.box(cx + s * 5.6, H / 2, R.z0 + 0.5, 0.5, H, 1.0, M.stone(1, 1));

  b.build(g, { castShadow: true, receiveShadow: true });

  /* ── the window: the last hero painting, as the view out ─────── */
  const hero = site.hero.find((h) => h.id === 'snow') || site.hero[site.hero.length - 1];
  const winW = 8.4, winH = winW / (hero ? hero.w / hero.h : 1.78);
  const winMat = glowPlane(null, { intensity: 0.5, rough: 0.5 });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), winMat);
  win.position.set(cx, 5.7, R.z0 + 0.44);
  g.add(win);
  if (hero) loadTexture(hero.src).then((t) => { winMat.map = t; winMat.emissiveMap = t; winMat.needsUpdate = true; });
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.3, winH + 0.3, 0.08), M.bronze);
  winFrame.position.set(cx, 5.7, R.z0 + 0.4);
  g.add(winFrame);
  g.add(floorPool(cx, R.z0 + 3.2, 10, 7, { color: 0xdfe9ff, opacity: 0.16 }));
  g.add(wallPool(cx, 5.7, R.z0 + 0.42, winW * 1.5, winH * 1.7, 's', { color: 0xdfe9ff, opacity: 0.08 }));

  const winHit = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  winHit.position.copy(win.position);
  winHit.userData.isHit = true;
  g.add(winHit);
  ctx.add(new Exhibit({
    kind: 'mural', title: hero ? hero.title : '窗', meta: hero ? hero.meta : '', room: R.id, group: g, hit: winHit,
    glowMats: [winMat], fov: 48,
    body: `${hero ? hero.body : ''}\n\n走完整座馆，这是最后一道窗。`,
    viewPos: new THREE.Vector3(cx, 1.62, R.z0 + 7.5),
    viewLook: new THREE.Vector3(cx, 5.3, R.z0),
  }));

  /* ── the resume stele, off-centre so the window stays in view ── */
  const st = stele({ texture: resumeTexture(resume), w: 2.2, h: 3.3, d: 0.36, emissive: 0.95 });
  st.group.position.set(sx, 0.22, sz);
  st.group.rotation.y = srot;
  st.group.add(st.hit);
  g.add(st.group);
  // the stele and its step are solid
  ctx.walk.block(sx - 2.2, sx + 2.2, sz - 1.9, sz + 1.9);
  ctx.add(new Exhibit({
    kind: 'resume', title: resume.name, meta: `${resume.alias} · ${resume.role}`,
    body: resume.self.join('\n'), html: resumeHtml(ctx.manifest), room: R.id, group: st.group, hit: st.hit,
    glowMats: st.glowMats, fov: 42,
    viewPos: new THREE.Vector3(sx + Math.sin(srot) * 3.6, 1.62, sz + Math.cos(srot) * 3.6),
    viewLook: new THREE.Vector3(sx, 1.95, sz),
  }));

  /* ── closing lines ───────────────────────────────────────────── */
  const closingLine = resume.closing[resume.closing.length - 1] || resume.closing[0];
  if (closingLine) {
    const closing = new THREE.Mesh(
      new THREE.PlaneGeometry(7.6, 1.06),
      glowPlane(titleTexture(closingLine, {
        w: 2048, h: 288, size: 150, font: FONT.kai, letter: 0.16,
      }), { intensity: 0.9 }),
    );
    closing.position.set(cx, 2.2, R.z0 + 0.44);
    g.add(closing);
  }

  /* ── projects on the west wall, practice on the east ─────────── */
  const west = resume.projects.map((pr) => ({
    title: pr.name, meta: pr.period, body: pr.summary, data: pr, url: pr.repo,
    lines: ['p$ cat project.md', 'h' + pr.name, 'd' + pr.period, '', 't' + pr.summary, '',
      ...pr.points.slice(0, 3).map(([k, v]) => 'g· ' + (k ? k + ' — ' : '') + v), '', 'r' + pr.stack.join(' · ')],
  }));
  const east = resume.practice.map((p) => ({
    title: p.org, meta: `${p.role} · ${p.period}`, body: p.points.join('\n'), data: p,
    lines: ['p$ cat practice.md', 'h' + p.org, 'd' + p.role + ' · ' + p.period, '',
      ...p.points.slice(0, 4).map((s) => 'g· ' + s)],
  }));
  const hangTerms = (list, side) => {
    const span = Math.max(4, len - 8);
    list.forEach((t, i) => {
      const w = 2.5, aspect = 1.6, h = w / aspect;
      const z = list.length > 1 ? cz + span / 2 - (i * span) / (list.length - 1) : cz;
      const x = side < 0 ? R.x0 + 0.5 : R.x1 - 0.5;
      const ex = terminalScreen({
        texture: terminalTexture({ lines: t.lines, title: side < 0 ? 'project' : 'practice', w: 1024, h: 640 }),
        title: t.title, meta: t.meta, body: t.body, room: R.id, w, aspect, data: t.data, url: t.url,
      });
      ex.group.position.set(x, 2.0, z);
      ex.group.rotation.y = faceY(-side, 0);
      g.add(ex.group);
      ex.viewPos = new THREE.Vector3(side < 0 ? R.x0 + 3.0 : R.x1 - 3.0, 1.62, z);
      ex.viewLook = new THREE.Vector3(side < 0 ? R.x0 : R.x1, 2.0, z);
      ex.fov = 40;
      ctx.add(ex);
      g.add(floorPool(side < 0 ? R.x0 + 1.5 : R.x1 - 1.5, z, 3.4, 3.8, { color: 0xffd9a8, opacity: 0.12 }));
      void h;
    });
  };
  hangTerms(west, -1);
  hangTerms(east, 1);

  const portals = dressDoors(g, R, {
    glow: 0xffd9a8,
    labelOf: (id) => ctx.plan.rooms[id]?.name || '',
    subOf: (id) => (ctx.plan.rooms[id]?.en || '').toUpperCase(),
  });

  // the way out
  const link = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 0.48),
    glowPlane(titleTexture(site.url.replace(/^https?:\/\//, ''), {
      w: 2048, h: 288, size: 118, font: FONT.mono, color: theme().text.gold, letter: 0.1,
    }), { intensity: 0.9 }),
  );
  link.position.set(cx, 1.25, R.z0 + 0.44);
  g.add(link);

  ctx.scene.add(g);
  ctx.portals.push(...portals);

  return {
    group: g,
    lights: [
      { type: 'spot', pos: [sx + 2.2, H - 0.5, sz + 3.8], target: [sx, 1.8, sz], color: 0xffe9cc, intensity: 120, distance: 22, angle: 0.55, penumbra: 0.8, decay: 1.2, shadow: true, shadowSize: 1024 },
      { type: 'point', pos: [cx, 3.0, R.z0 + 2.5], color: 0xdfe9ff, intensity: 22, distance: 16, decay: 1.6 },
      { type: 'point', pos: [R.x0 + 2.5, 2.6, cz], color: 0xffc890, intensity: 14, distance: 14, decay: 1.7 },
      { type: 'point', pos: [R.x1 - 2.5, 2.6, cz], color: 0xffc890, intensity: 14, distance: 14, decay: 1.7 },
    ],
    update(dt, t) {
      portals.forEach((p, i) => { p.glow.children[0].material.opacity = portalBreath(t, i + 2); });
    },
  };
}

/* ── resume panel HTML ─────────────────────────────────────────── */
export function resumeHtml(m) {
  const R = m.resume;
  const site = m.site;
  return `
    <div class="p-kicker">简历</div>
    <h2 class="p-title">${R.name}</h2>
    <div class="p-meta">${R.alias} · ${R.role}</div>
    <div class="p-rule"></div>
    <div class="p-poem" style="font-size:21px;padding:14px 0 8px">${R.motto}</div>
    <div class="p-h">基本信息</div>
    <dl class="p-kv">${R.basics.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    ${R.education ? `<div class="p-h">教育经历</div>
    <dl class="p-kv">
      <dt>${R.education.school}</dt><dd>${R.education.period}</dd>
      <dt>专业</dt><dd>${R.education.major}</dd>
    </dl>` : ''}
    <div class="p-h">专业技能</div>
    ${R.skills.map(([n, p]) => `<div class="p-bar"><span>${n}</span><div><i style="width:${p}%"></i></div><em>${p}%</em></div>`).join('')}
    <div class="p-h">项目经历</div>
    ${R.projects.map((p) => `
      <div style="margin-bottom:16px">
        <div style="font-size:16px;color:var(--paper-100);font-weight:700">${p.name}</div>
        <div class="p-meta" style="margin:2px 0 6px">${p.period}${p.repo ? ` · <a href="${p.repo}" target="_blank" rel="noopener">repo</a>` : ''}</div>
        <div class="p-body" style="font-size:13.5px">${p.summary}</div>
        <div class="p-tags">${p.stack.map((s) => `<span>${s}</span>`).join('')}</div>
      </div>`).join('')}
    <div class="p-h">实践经历</div>
    ${R.practice.map((p) => `
      <div style="margin-bottom:14px">
        <div style="font-size:15px;color:var(--paper-100);font-weight:700">${p.org}</div>
        <div class="p-meta" style="margin:2px 0 6px">${p.role} · ${p.period}</div>
        <ul class="p-list">${p.points.map((s) => `<li>${s}</li>`).join('')}</ul>
      </div>`).join('')}
    <div class="p-h">校园经历</div>
    <ul class="p-list">${R.campus.map((c) => `<li><b>${c.title}</b>${c.period ? '　' + c.period : ''}<br><span style="color:var(--paper-400)">${c.detail}${c.cert ? '　证书 ' + c.cert : ''}</span></li>`).join('')}</ul>
    <div class="p-h">兴趣爱好</div>
    <ul class="p-list">${R.interests.map((s) => `<li>${s}</li>`).join('')}</ul>
    <div class="p-rule"></div>
    <div class="p-poem" style="font-size:19px;padding:8px 0">${R.closing.join('<br>')}</div>
    <a class="p-link" href="${site.url}/resume" target="_blank" rel="noopener">在 ${site.url.replace(/^https?:\/\//, '')} 查看 →</a>
  `;
}
