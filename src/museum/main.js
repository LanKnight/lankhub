// 墨境 — bootstrap, main loop, interaction wiring and the guided tour.
//
// 启动顺序：先加载数据清单（public/data/content.json，由 scripts/sync.mjs 生成），
// 再按清单生成平面、建造房间。清单里有多少房间、多少展品，这里都照单全收。
import '@fontsource/zhi-mang-xing/chinese-simplified-400.css';
import '@fontsource/ma-shan-zheng/chinese-simplified-400.css';
import '@fontsource/noto-serif-sc/chinese-simplified-400.css';
import '@fontsource/noto-serif-sc/chinese-simplified-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './museum.css';

import * as THREE from 'three';
import { Stage } from './core/renderer.js';
import { Player } from './core/player.js';
import { Input } from './core/input.js';
import { LightPool } from './core/lights.js';
import { Audio } from './core/audio.js';
import { loadFonts } from './core/text.js';
import { loadTexture } from './core/assets.js';
import { setTheme, DEFAULT_THEME } from './core/theme.js';
import { EYE } from './world/plan.js';
import { Museum } from './world/museum.js';

/* ── 卸载支持 ─────────────────────────────────────────────────
 * 博物馆原本是"整页 App"，从来不需要卸载。移植进 Next 后，从博物馆切到
 * 站点页面时组件会卸载 —— 不清理的话 RAF 循环会继续对着已经移除的 canvas
 * 渲染（浏览器里表现为报错 + 白烧 CPU）。这里提供一个最小可用的 dispose。
 */
let disposed = false;
let rafId = 0;
const windowListeners = [];
function onWindow(type, fn) {
  window.addEventListener(type, fn);
  windowListeners.push([type, fn]);
}

export function disposeMuseum() {
  if (disposed) return;
  disposed = true;
  cancelAnimationFrame(rafId);
  for (const [type, fn] of windowListeners) window.removeEventListener(type, fn);
  windowListeners.length = 0;
  try { audio?.stop?.(); } catch {}
  try { stage?.dispose?.(); } catch {}
  try { delete window.__museum; } catch {}
}

import { UI } from './ui/ui.js';
import { loadManifest, itemImage } from './data/manifest.js';

const params = new URLSearchParams(location.search);

// 观感主题：默认白天；?theme=night 切回夜晚版本
const THEME = setTheme(params.get('theme') || DEFAULT_THEME);
/* 主题类挂在 .museum-root 上而不是 body：样式已全部限定在 .museum-root 内，
      挂 body 会让「白天」主题影响站点其它页面 */
  document.querySelector('.museum-root')?.classList.add('is-' + THEME.id);

const canvas = document.getElementById('stage');
const stage = new Stage(canvas);
const { scene, camera, renderer } = stage;

// ?q=low|mid|high pins the render quality (otherwise it adapts to frame rate)
const qParam = params.get('q');
const PINNED_Q = qParam === 'low' ? 0.5 : qParam === 'mid' ? 0.75 : qParam === 'high' ? 1 : null;
if (PINNED_Q) stage.setQuality(PINNED_Q);

const input = new Input(canvas);
const lights = new LightPool(scene);
const audio = new Audio();

const state = {
  started: false,
  focusing: null,
  tour: null,
  time: 0,
  hoverClock: 0,
  fpsAcc: 0, fpsN: 0, quality: 1,
};

/** 启动时才有的东西：清单、平面、博物馆、访客、界面。 */
let manifest = null;
let plan = null;
let museum = null;
let player = null;
let ui = null;

/* ── room changes ─────────────────────────────────────────────── */
function onRoom(id, prev) {
  const r = museum.rooms[id];
  ui.setRoom(id);
  lights.apply(id, r.lights || []);
  audio.setRoom(r.audio);
  if (state.started) audio.chime(plan.order.indexOf(id), prev ? 0.11 : 0.15);
  if (ui.mapOpen) ui.drawMap({ player: { x: player.pos.x, z: player.pos.z, yaw: player.yaw }, current: museum.current, visited: museum.visited });
}

/* ── 鼠标锁定 ─────────────────────────────────────────────────── */
// 移动鼠标即转头、图标消失；面板、地图、说明需要鼠标时把指针放出来。
function updateLockHint() {
  const hint = document.getElementById('lockHint');
  if (!hint) return;
  const needMouse = ui.mapOpen || ui.helpOpen || !!state.focusing;
  const idle = state.started && !input.locked && !needMouse && !state.tour && input.canLock;
  hint.classList.toggle('is-on', idle);
}

function syncLock() {
  if (!state.started) return;
  const needMouse = ui.mapOpen || ui.helpOpen || !!state.focusing;
  if (needMouse) input.unlock();
  else input.lock();
  updateLockHint();
}

/* ── focus / unfocus ──────────────────────────────────────────── */
function focusExhibit(ex, { silent = false } = {}) {
  if (!ex) return;
  if (state.focusing && state.focusing !== ex) ui.closePanel();
  state.focusing = ex;
  lights.dim(0.42);
  player.focus(ex.viewPos, ex.viewLook, { fov: ex.fov });
  museum.markSeen(ex);
  if (!silent) audio.chime(2 + (museum.exhibits.indexOf(ex) % 5), 0.13);
  ui.openPanel(ex, {
    onNav: (dir) => {
      const list = museum.inRoom(ex.room);
      const i = list.indexOf(ex);
      const next = list[(i + (dir === 'next' ? 1 : -1) + list.length) % list.length];
      if (next) focusExhibit(next);
    },
  });
  syncLock();   // 详情面板要滚动、要点链接：把鼠标放出来
}

function unfocus() {
  if (!state.focusing) return;
  state.focusing = null;
  lights.dim(1);
  ui.closePanel();
  player.release();
  syncLock();   // 面板关了，指针锁回去继续环顾
}

/* ── travel ───────────────────────────────────────────────────── */
function travelTo(roomId, { onDone, keepTour = false } = {}) {
  if (!plan.rooms[roomId]) return;
  if (!keepTour) stopTour();
  unfocus();
  // the cached room can be stale (mid-doorway, or right after a jump), so
  // route from where the visitor actually stands
  const from = plan.roomAt(player.pos.x, player.pos.z) || museum.current || plan.order[0];
  const { pts } = museum.pathTo(player.pos, from, roomId);
  audio.swell(1.4);
  player.travel(pts, {
    fov: 60,
    endYaw: plan.rooms[roomId].spawn.yaw,
    endPitch: 0,
    onDone: () => { onDone?.(); },
  });
  // if we are already in the destination, the room tag will not change; set it now
  if (from === roomId) ui.setRoom(roomId);
}

/* ── guided tour: one stop per room, in plan order ─────────────── */
function sleep(ms, token) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (token) token.cancel = () => { clearTimeout(t); resolve(); };
  });
}

async function runTour() {
  if (state.tour) { stopTour(); return; }
  const token = { cancelled: false, cancel: null };
  state.tour = token;
  ui.setTour(true);
  unfocus();

  const wait = async (ms) => {
    await sleep(ms, token);
    if (token.cancelled) throw new Error('cancelled');
  };

  try {
    for (const id of plan.order) {
      if (token.cancelled) break;
      const room = plan.rooms[id];
      ui.caption(room.blurb || room.name);
      const done = new Promise((res) => travelTo(id, { onDone: res, keepTour: true }));
      await Promise.race([done, wait(11000)]);
      if (token.cancelled) break;
      await wait(2600);

      // two exhibits per room: the first and one from the middle
      const list = museum.inRoom(id);
      const take = list.length <= 2 ? list : [list[0], list[Math.floor(list.length / 2)]];
      for (const ex of take) {
        if (token.cancelled) break;
        focusExhibit(ex, { silent: true });
        ui.caption(`<em>${ex.title}</em>`);
        await wait(4300);
        if (token.cancelled) break;
        unfocus();
        await wait(700);
      }
    }
    if (!token.cancelled) {
      ui.caption('导览结束。<em>接下来，请随意走走。</em>');
      await wait(3200);
    }
  } catch (e) {
    if (e.message !== 'cancelled') console.warn('[tour]', e);
  }
  ui.caption('');
  ui.setTour(false);
  state.tour = null;
}

function stopTour() {
  if (!state.tour) return;
  state.tour.cancelled = true;
  state.tour.cancel?.();
  state.tour = null;
  ui.setTour(false);
  ui.caption('');
}

/* ── input wiring ─────────────────────────────────────────────── */
input.onKey = (code) => {
  if (!state.started) return;
  if (code === 'Escape') {
    // 锁定时浏览器自己会解除锁定（按键不会到页面），这里只管没锁定的情况
    if (input.locked) return;
    if (ui.mapOpen) { ui.toggleMap(false); syncLock(); return; }
    if (ui.helpOpen) { ui.toggleHelp(false); syncLock(); return; }
    if (state.tour) { stopTour(); player.release(); syncLock(); return; }
    if (state.focusing) { unfocus(); return; }
    return;
  }
  if (code === 'KeyM') { ui.toggleMap(); syncLock(); return; }
  if (code === 'KeyH') { ui.toggleHelp(); syncLock(); return; }
  if (code === 'KeyN') { ui.setSound(audio.toggle()); return; }
  if (code === 'KeyT') { runTour(); return; }
  if (code === 'KeyF') {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
    return;
  }
  const n = /^Digit([1-9])$/.exec(code);
  if (n) { const id = plan.order[+n[1] - 1]; if (id) travelTo(id); }
};

// Esc 解除锁定时不要马上锁回去：只更新提示
input.onLockChange = () => { updateLockHint(); };

input.onClick = (x, y) => {
  if (!state.started) return;
  const hit = museum.pick(x, y, camera);
  if (!hit) { if (state.focusing) unfocus(); else syncLock(); return; }
  if (hit.exhibit) { stopTour(); focusExhibit(hit.exhibit); return; }
  if (hit.portal) {
    const to = museum.otherSide(hit.portal, museum.current);
    if (to) travelTo(to);
    return;
  }
  if (hit.floor) {
    stopTour();
    if (state.focusing) unfocus();
    player.walkTo(hit.floor.x, hit.floor.z);
    museum.water.ripple(hit.floor.x, hit.floor.z, 1.0);
    audio.step(0.5);
    syncLock();
  }
};

/* ── UI buttons ───────────────────────────────────────────────── */
function wireUi() {
  ui.el.panelClose.addEventListener('click', () => { stopTour(); unfocus(); });
  ui.el.helpBtn.addEventListener('click', () => { ui.toggleHelp(); syncLock(); });
  ui.el.helpClose.addEventListener('click', () => { ui.toggleHelp(false); syncLock(); });
  ui.el.mapBtn.addEventListener('click', () => { ui.toggleMap(); syncLock(); });
  ui.el.mapClose.addEventListener('click', () => { ui.toggleMap(false); syncLock(); });
  ui.el.soundBtn.addEventListener('click', () => ui.setSound(audio.toggle()));
  ui.el.tourBtn.addEventListener('click', () => runTour());
  ui.el.brandBtn.addEventListener('click', () => travelTo(plan.order[0]));
  ui.el.map.addEventListener('click', (e) => {
    if (e.target === ui.el.map) { ui.toggleMap(false); syncLock(); return; }
    const id = ui.mapPick(e.clientX, e.clientY);
    if (id) { ui.toggleMap(false); travelTo(id); }
  });
  ui.el.help.addEventListener('click', (e) => { if (e.target === ui.el.help) { ui.toggleHelp(false); syncLock(); } });
  ui.onMapOpen = () => ui.drawMap({
    player: { x: player.pos.x, z: player.pos.z, yaw: player.yaw },
    current: museum.current, visited: museum.visited,
  });
}

/* ── main loop ────────────────────────────────────────────────── */
let last = performance.now();
let mapClock = 0;

function frame(now) {
  if (disposed) return;
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (document.hidden) return;

  state.time += dt;
  const t = state.time;

  input.poll();

  // leaving a focused view: any steering hands control back
  if (state.focusing && (input.move.x || input.move.y) && !player.busy) unfocus();

  player.update(dt, input);
  museum.update(dt, t, player);
  lights.update(dt);

  // water glow follows the atrium stele
  const hub = plan.rooms[plan.hub];
  museum.water.setGlow(hub.cx, hub.cz, 0.3);

  // hover
  state.hoverClock += dt;
  if (state.hoverClock > 0.045) {
    state.hoverClock = 0;
    // 锁定时瞄准的是屏幕中心（准星），自由时是鼠标
    const aim = input.aim;
    if (state.started && aim.inside && !input.dragging && !player.busy) {
      const hit = museum.pick(aim.x, aim.y, camera);
      const ex = hit?.exhibit || null;
      const po = hit?.portal || null;
      museum.setHover(ex, po);
      ui.setTip(ex, po, aim.x, aim.y, museum.current);
      canvas.classList.toggle('is-hot', !!(ex || po));
      if (ex && ex !== state._lastHover) audio.hover();
      state._lastHover = ex;
    } else {
      museum.setHover(null, null);
      ui.setTip(null, null, 0, 0);
      canvas.classList.remove('is-hot');
      state._lastHover = null;
    }
  }

  // grade
  const u = stage.grade.uniforms;
  u.uFocus.value += ((state.focusing ? 1 : 0) - u.uFocus.value) * Math.min(1, dt * 4);
  if (state.inkT > 0) {
    state.inkT = Math.max(0, state.inkT - dt / 3.4);
    u.uInk.value = state.inkT;
  }

  stage.render(dt, t);

  // keep the map's visitor marker fresh
  if (ui.mapOpen) {
    mapClock += dt;
    if (mapClock > 0.2) {
      mapClock = 0;
      ui.drawMap({ player: { x: player.pos.x, z: player.pos.z, yaw: player.yaw }, current: museum.current, visited: museum.visited });
    }
  }

  // adaptive resolution
  state.fpsAcc += dt; state.fpsN++;
  if (state.fpsAcc > 2.5) {
    const fps = state.fpsN / state.fpsAcc;
    state.fpsAcc = 0; state.fpsN = 0;
    if (fps < 28 && state.quality > 0.55 && !PINNED_Q) {
      state.quality = Math.max(0.55, state.quality - 0.15);
      stage.setQuality(state.quality);
      museum.water.res = Math.max(0.35, museum.water.res - 0.1);
      museum.water.resize();
    }
  }
}

/* ── boot ─────────────────────────────────────────────────────── */
async function boot() {
  ui = new UI();
  ui.progress(0.04, '正在研墨…');
  /*
   * 字体是首访最慢的一段：三个中文字族加起来约 8MB，
   * 这台服务器的出口带宽有限，固定文案会让人以为页面卡死。
   * 这里改成每秒报时 + 说明，让访客知道「在动、还要多久、之后会快」。
   */
  const fontStartedAt = Date.now();
  const fontTicker = setInterval(() => {
    const sec = Math.round((Date.now() - fontStartedAt) / 1000);
    if (sec >= 5) ui.progress(0.04, `正在研墨… ${sec}s（首次需下载字体，约半分钟）`);
  }, 1000);
  try {
    await loadFonts();
  } finally {
    clearInterval(fontTicker);
  }
  ui.progress(0.12, '正在铺纸…');

  // 1. 数据：清单是唯一的数据来源
  manifest = await loadManifest();
  ui.progress(0.2, '正在布展…');

  // 2. 空间：按清单生成平面，再按原型建造房间
  museum = new Museum(scene, manifest);
  plan = museum.plan;
  player = new Player(camera, museum.walk);
  ui.setData(manifest, plan);

  museum.onRoom = onRoom;
  museum.onSeen = () => ui.setProgress(museum.seenCount, museum.total);
  player.onFootstep = (x, z, s) => {
    museum.water.ripple(x, z, 0.55 * s);
    audio.step(s);
  };
  wireUi();

  // 3. 预载：主视觉 + 第一条主轴房间里最先看到的几张图，避免开场时图片突然冒出来
  const first = plan.rooms[plan.order.find((id) => plan.rooms[id].items.length)] || null;
  const preload = [
    ...manifest.site.hero.map((h) => h.src),
    ...(first ? first.items.slice(0, 12).map((id) => itemImage(manifest.byId.get(id))).filter(Boolean).map((im) => im.src) : []),
  ];
  let n = 0;
  await Promise.all(preload.map((u) => loadTexture(u).then(() => {
    n++;
    ui.progress(0.2 + 0.6 * (n / preload.length), '正在布光…');
  })));

  ui.progress(0.82, '正在布光…');
  const entry = plan.rooms[plan.order[0]];
  player.place(entry.spawn.x, entry.spawn.z + 2.5, entry.spawn.yaw, 0.06);
  museum.update(0.016, 0, player);
  lights.apply(entry.id, museum.rooms[entry.id].lights);
  lights.update(0.016);

  // compile every shader up front so the first walk is smooth
  try { renderer.compile(scene, camera); } catch (e) { /* non-fatal */ }
  ui.progress(0.9, '正在开馆…');
  await new Promise((r) => setTimeout(r, 60));
  stage.render(0.016, 0);
  await new Promise((r) => setTimeout(r, 120));
  ui.progress(1, '墨已研好');

  // expose a little for debugging / automated checks
  window.__museum = { museum, player, stage, state, manifest, plan, input, travelTo, focusExhibit, unfocus, runTour, stopTour, syncLock };

  rafId = requestAnimationFrame(frame);
  ui.ready(begin);
}

function begin() {
  if (state.started) return;
  state.started = true;
  const entry = plan.rooms[plan.order[0]];
  audio.start();
  audio.setRoom(museum.rooms[entry.id].audio, true);
  ui.hideVeil();
  ui.setProgress(0, museum.total);
  ui.setSound(true);
  syncLock();   // 「入馆」这一下点击就是用户手势：指针锁定，鼠标直接转头

  // ink-bleed reveal, then a slow push toward the door
  state.inkT = 1;
  stage.grade.uniforms.uInk.value = 1;
  audio.swell(3.0);
  const sp = entry.spawn;
  player.place(sp.x, sp.z + 2.7, sp.yaw, 0.1);
  player.pos.y = 2.5;
  setTimeout(() => {
    player.travel(
      [new THREE.Vector3(sp.x, 2.5, sp.z + 2.7), new THREE.Vector3(sp.x, 2.0, sp.z + 1.4), new THREE.Vector3(sp.x, EYE, sp.z)],
      { duration: 5.2, fov: 58, endYaw: sp.yaw, endPitch: 0.02 },
    );
  }, 700);
}

/* ── resize ───────────────────────────────────────────────────── */
function onResize() {
  stage.resize();
  if (museum) museum.water.resize();
}
onWindow('resize', onResize);
onWindow('orientationchange', onResize);

boot().catch((e) => {
  if (disposed) return;
  console.error(e);
  const hint = document.getElementById('veilHint');
  if (hint) hint.textContent = '加载失败：' + (e?.message || e);
});
