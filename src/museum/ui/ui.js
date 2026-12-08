// HUD, detail panel, map and captions. Everything shown here comes from the
// manifest and the generated plan — no topic names, no counts, no room lists.
import { itemKicker, itemMeta, itemBody, itemImage, itemImages } from '../data/manifest.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const KIND_LABEL = {
  photo: '摄影', note: '文字', poem: '诗', article: '文章', terminal: '屏幕',
  mural: '图景', stele: '碑', identity: '馆主', index: '馆藏', resume: '简历',
};
const FIXED_KICKER = { mural: '首页图景', stele: '题记', identity: '馆主', index: '馆藏', resume: '简历' };

export class UI {
  constructor() {
    this.manifest = null;
    this.plan = null;
    this.el = {
      hud: $('hud'), veil: $('veil'), veilBar: $('veilBar'), veilHint: $('veilHint'), enter: $('enter'),
      roomTag: $('roomTag'), roomIdx: $('roomIdx'), roomName: $('roomName'), roomEn: $('roomEn'),
      reticle: $('reticle'), tip: $('tip'),
      progressBar: $('progressBar'), progressText: $('progressText'),
      panel: $('panel'), panelBody: $('panelBody'), panelClose: $('panelClose'),
      map: $('map'), mapCanvas: $('mapCanvas'), mapClose: $('mapClose'), mapLegend: $('mapLegend'),
      help: $('help'), helpClose: $('helpClose'),
      caption: $('caption'),
      tourBtn: $('tourBtn'), mapBtn: $('mapBtn'), soundBtn: $('soundBtn'), helpBtn: $('helpBtn'), brandBtn: $('brandBtn'),
    };
    this.mapOpen = false;
    this.helpOpen = false;
    this.onNavigate = null;    // (roomId) => void
    this.onClosePanel = null;
    this._tipFor = null;
  }

  /** 清单与平面生成之后才注入；在此之前界面只负责加载进度。 */
  setData(manifest, plan) {
    this.manifest = manifest;
    this.plan = plan;
  }

  /* ── loading ─────────────────────────────────────────────────── */
  progress(p, label) {
    this.el.veilBar.style.width = Math.round(p * 100) + '%';
    if (label) this.el.veilHint.textContent = label;
  }

  ready(onEnter) {
    this.el.veilHint.textContent = '墨已研好';
    this.el.enter.disabled = false;
    this.el.enter.classList.add('is-ready');
    this.el.enter.addEventListener('click', () => onEnter(), { once: true });
  }

  hideVeil() {
    this.el.veil.classList.add('is-gone');
    this.el.hud.hidden = false;
  }

  /* ── room tag ────────────────────────────────────────────────── */
  setRoom(id) {
    const r = this.plan.rooms[id];
    if (!r) return;
    const tag = this.el.roomTag;
    tag.classList.add('is-swapping');
    clearTimeout(this._rt);
    this._rt = setTimeout(() => {
      this.el.roomIdx.textContent = r.idx;
      this.el.roomName.textContent = r.name;
      this.el.roomEn.textContent = r.en;
      tag.classList.remove('is-swapping');
    }, 260);
  }

  /* ── hover tip ───────────────────────────────────────────────── */
  setTip(exhibit, portal, x, y, currentRoom = null) {
    const tip = this.el.tip;
    const key = exhibit ? exhibit.id : portal ? 'p' + portal : null;
    if (key !== this._tipFor) {
      this._tipFor = key;
      if (exhibit) {
        tip.innerHTML = `<b>${esc(exhibit.title)}</b><i>${KIND_LABEL[exhibit.kind] || ''}</i>`;
      } else if (portal) {
        const to = this.plan.otherSide(portal, currentRoom);
        tip.innerHTML = `<b>前往 ${esc(to ? this.plan.rooms[to]?.name || '' : '')}</b><i>点击</i>`;
      }
    }
    const on = !!(exhibit || portal);
    tip.classList.toggle('is-on', on);
    this.el.reticle.classList.toggle('is-hot', on);
    if (on) { tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
  }

  setProgress(seen, total) {
    this.el.progressBar.style.width = (total ? (seen / total) * 100 : 0) + '%';
    this.el.progressText.textContent = `已发现 ${seen} / ${total}`;
  }

  /* ── detail panel ────────────────────────────────────────────── */
  openPanel(ex, { onNav } = {}) {
    const body = this.el.panelBody;
    body.innerHTML = this.panelHtml(ex);
    body.scrollTop = 0;
    this.el.panel.classList.add('is-open');
    this.el.panel.setAttribute('aria-hidden', 'false');
    body.querySelectorAll('[data-nav]').forEach((b) => {
      b.addEventListener('click', () => onNav?.(b.dataset.nav));
    });
  }

  closePanel() {
    this.el.panel.classList.remove('is-open');
    this.el.panel.setAttribute('aria-hidden', 'true');
  }

  get panelOpen() { return this.el.panel.classList.contains('is-open'); }

  panelHtml(ex) {
    const d = ex.data && ex.data.type ? ex.data : null;   // 清单里的展品
    const site = this.manifest.site;
    let h = '';
    const kicker = d ? itemKicker(d) : (FIXED_KICKER[ex.kind] || '');

    if (ex.kind === 'poem') {
      h += `<div class="p-kicker">${esc(kicker)}${d?.author ? ' · ' + esc(d.author) : ''}</div>`;
      h += `<div class="p-poem">${esc(d ? d.text : ex.body)}</div>`;
      h += `<div class="p-poem-from">${esc(d?.author || '')}${d?.source ? '《' + esc(d.source) + '》' : ''}</div>`;
      h += `<div class="p-rule"></div>`;
      h += `<div class="p-meta">${esc(d?.date || '')} · 摘自 ${esc(site.siteName)} 动态</div>`;
    } else if (ex.kind === 'photo' || ex.kind === 'note') {
      h += `<div class="p-kicker">${esc(kicker)}</div>`;
      h += `<h2 class="p-title">${esc(ex.title)}</h2>`;
      h += `<div class="p-meta">${esc(d ? itemMeta(d) : ex.meta)}</div>`;
      h += this.imageBlock(d, ex.title);
      h += `<div class="p-body">${esc(d ? itemBody(d) || '（无题记）' : ex.body)}</div>`;
      if (d?.url) h += `<a class="p-link" href="${d.url}" target="_blank" rel="noopener">在 ${esc(site.siteName)} 查看 →</a>`;
    } else if (ex.kind === 'article') {
      h += `<div class="p-kicker">${esc(kicker)}</div>`;
      h += `<h2 class="p-title is-serif">${esc(ex.title)}</h2>`;
      h += `<div class="p-meta">${esc(d ? itemMeta(d) : ex.meta)}</div>`;
      h += this.imageBlock(d, ex.title);
      h += `<div class="p-body">${esc(d ? itemBody(d) : ex.body)}</div>`;
      if (ex.url) h += `<a class="p-link" href="${ex.url}" target="_blank" rel="noopener">阅读原文 →</a>`;
    } else if (ex.kind === 'terminal') {
      h += `<div class="p-kicker">${esc(kicker)}</div>`;
      h += `<h2 class="p-title is-serif">${esc(ex.title)}</h2>`;
      h += `<div class="p-meta">${esc(ex.meta)}</div>`;
      h += `<div class="p-body">${esc(ex.body)}</div>`;
      const stack = d?.stack;
      if (stack) h += `<div class="p-tags">${stack.map((s) => `<span>${esc(s)}</span>`).join('')}</div>`;
      if (d?.points) h += `<div class="p-h">要点</div><ul class="p-list">${d.points.map(([k, v]) => `<li>${k ? `<b>${esc(k)}</b>　` : ''}${esc(v)}</li>`).join('')}</ul>`;
      if (d?.repo) h += `<a class="p-link" href="${d.repo}" target="_blank" rel="noopener">查看仓库 →</a>`;
      else if (ex.url) h += `<a class="p-link" href="${ex.url}" target="_blank" rel="noopener">在 ${esc(site.siteName)} 查看 →</a>`;
    } else if (ex.html) {
      h += ex.html;
    } else {
      h += `<div class="p-kicker">${esc(kicker)}</div>`;
      h += `<h2 class="p-title${ex.title.length > 8 ? ' is-serif' : ''}">${esc(ex.title)}</h2>`;
      h += `<div class="p-meta">${esc(ex.meta)}</div>`;
      h += `<div class="p-rule"></div>`;
      h += `<div class="p-body">${esc(ex.body)}</div>`;
    }

    h += `<div class="p-nav">
        <button data-nav="prev">← 上一件</button>
        <button data-nav="next">下一件 →</button>
      </div>`;
    return h;
  }

  /* ── 图片块：单图走原来的 figure，多图排成两列网格 ─────────────── */
  imageBlock(d, title) {
    const imgs = d ? itemImages(d) : [];
    const alt = esc(title || '');
    if (imgs.length === 0) return '';
    if (imgs.length === 1) {
      return `<figure class="p-img"><img src="${imgs[0].src}" alt="${alt}" loading="lazy"></figure>`;
    }
    return `<div class="p-imgs">${imgs.map((im) => `<img src="${im.src}" alt="${alt}" loading="lazy">`).join('')}</div>`;
  }

  /* ── captions (guided tour) ──────────────────────────────────── */
  caption(text) {
    const c = this.el.caption;
    if (!text) { c.classList.remove('is-on'); clearTimeout(this._ct); this._ct = setTimeout(() => { c.hidden = true; }, 700); return; }
    c.innerHTML = text;
    c.hidden = false;
    requestAnimationFrame(() => c.classList.add('is-on'));
  }

  /* ── map ─────────────────────────────────────────────────────── */
  toggleMap(force) {
    this.mapOpen = force ?? !this.mapOpen;
    this.el.map.hidden = !this.mapOpen;
    if (this.mapOpen) this.onMapOpen?.();
    return this.mapOpen;
  }

  /** Draw the plan. `player` = {x,z,yaw}, `current` = room id, `visited` = Set */
  drawMap({ player, current, visited }) {
    const { plan, manifest } = this;
    const cv = this.el.mapCanvas;
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);

    // world bounds, straight from the generated plan
    const b = plan.bounds, pad = 26, m = 4;
    const x0 = b.x0 - m, x1 = b.x1 + m, z0 = b.z0 - m, z1 = b.z1 + m;
    const s = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (z1 - z0));
    const ox = (W - (x1 - x0) * s) / 2, oz = (H - (z1 - z0) * s) / 2;
    const X = (x) => ox + (x - x0) * s;
    const Z = (z) => oz + (z - z0) * s;
    this._mapXf = { X, Z, s };

    g.font = '400 13px "JetBrains Mono", monospace';
    g.textBaseline = 'middle';

    // doors
    g.strokeStyle = 'rgba(233,227,213,0.16)';
    g.lineWidth = 2;
    for (const d of plan.doors) {
      g.beginPath();
      if (d.axis === 'x') { g.moveTo(X(d.x), Z(d.z - 1.6)); g.lineTo(X(d.x), Z(d.z + 1.6)); }
      else { g.moveTo(X(d.x - 1.6), Z(d.z)); g.lineTo(X(d.x + 1.6), Z(d.z)); }
      g.stroke();
    }

    this._mapRooms = [];
    for (const id of plan.order) {
      const r = plan.rooms[id];
      const isCur = id === current;
      const seen = visited.has(id);
      g.beginPath();
      if (r.cx !== undefined) {
        const R = r.a / Math.cos(Math.PI / 8);
        for (let k = 0; k < 8; k++) {
          const th = Math.PI / 8 + (k * Math.PI) / 4;
          const px = X(r.cx + R * Math.cos(th)), pz = Z(r.cz + R * Math.sin(th));
          k ? g.lineTo(px, pz) : g.moveTo(px, pz);
        }
        g.closePath();
      } else {
        g.rect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
      }
      g.fillStyle = isCur ? 'rgba(200,64,47,0.20)' : seen ? 'rgba(233,227,213,0.07)' : 'rgba(233,227,213,0.025)';
      g.fill();
      g.strokeStyle = isCur ? '#e0573f' : seen ? 'rgba(233,227,213,0.42)' : 'rgba(233,227,213,0.16)';
      g.lineWidth = isCur ? 2 : 1;
      g.stroke();

      const c = plan.roomCentre(id);
      g.textAlign = 'center';
      g.fillStyle = isCur ? '#f4efe4' : seen ? 'rgba(233,227,213,0.82)' : 'rgba(233,227,213,0.4)';
      g.font = '400 22px "Zhi Mang Xing", serif';
      g.fillText(r.name, X(c.x), Z(c.z) - 7);
      g.font = '400 10px "JetBrains Mono", monospace';
      g.fillStyle = isCur ? '#e0573f' : 'rgba(184,151,104,0.9)';
      g.fillText(r.idx + ' · ' + r.en.toUpperCase(), X(c.x), Z(c.z) + 14);

      this._mapRooms.push({
        id,
        x0: r.cx !== undefined ? r.cx - r.a : r.x0, x1: r.cx !== undefined ? r.cx + r.a : r.x1,
        z0: r.cz !== undefined ? r.cz - r.a : r.z0, z1: r.cz !== undefined ? r.cz + r.a : r.z1,
      });
    }

    // the visitor
    if (player) {
      const px = X(player.x), pz = Z(player.z);
      g.save();
      g.translate(px, pz);
      g.rotate(-player.yaw);
      g.fillStyle = '#f4efe4';
      g.beginPath();
      g.moveTo(0, -9); g.lineTo(5.5, 6); g.lineTo(0, 2.5); g.lineTo(-5.5, 6);
      g.closePath(); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(224,87,63,0.9)'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(px, pz, 13, 0, 7); g.stroke();
    }

    this.el.mapLegend.innerHTML = `
      <span><i style="background:rgba(200,64,47,0.5);border:1px solid #e0573f"></i>当前所在</span>
      <span><i style="background:rgba(233,227,213,0.12);border:1px solid rgba(233,227,213,0.42)"></i>已到访</span>
      <span><i style="background:rgba(233,227,213,0.03);border:1px solid rgba(233,227,213,0.16)"></i>未到访</span>
      <span style="margin-left:auto;color:var(--paper-400)">${esc(manifest.site.url.replace(/^https?:\/\//, ''))} · ${esc(manifest.resume.name)}</span>`;
  }

  /** Map click → room id (or null). */
  mapPick(clientX, clientY) {
    const cv = this.el.mapCanvas;
    const r = cv.getBoundingClientRect();
    const mx = ((clientX - r.left) / r.width) * cv.width;
    const my = ((clientY - r.top) / r.height) * cv.height;
    const { X, Z } = this._mapXf || {};
    if (!X) return null;
    const wx = (mx - X(0)) / (X(1) - X(0));
    const wz = (my - Z(0)) / (Z(1) - Z(0));
    for (const rm of this._mapRooms || []) {
      if (wx >= rm.x0 && wx <= rm.x1 && wz >= rm.z0 && wz <= rm.z1) return rm.id;
    }
    return null;
  }

  /* ── help ────────────────────────────────────────────────────── */
  toggleHelp(force) {
    this.helpOpen = force ?? !this.helpOpen;
    this.el.help.hidden = !this.helpOpen;
    return this.helpOpen;
  }

  setSound(on) {
    this.el.soundBtn.classList.toggle('is-off', !on);
    this.el.soundBtn.classList.toggle('is-on', false);
  }

  setTour(on) {
    this.el.tourBtn.classList.toggle('is-on', on);
  }
}
