// Text → texture. Everything typographic in the museum (titles, scrolls, plaques,
// terminal screens) is drawn to a canvas once and used as a texture.
import * as THREE from 'three';
import { ricePaper } from './textures.js';
import { theme } from './theme.js';

export const FONT = {
  brush: '"Zhi Mang Xing", "Ma Shan Zheng", "Noto Serif SC", serif',
  kai: '"Ma Shan Zheng", "Noto Serif SC", serif',
  serif: '"Noto Serif SC", "Source Han Serif SC", serif',
  mono: '"JetBrains Mono", ui-monospace, Consolas, monospace',
};

let fontsReady = null;

/** Make sure the faces we draw with are actually loaded before we rasterise. */
export function loadFonts() {
  if (fontsReady) return fontsReady;
  const probes = [
    ['400 40px "Zhi Mang Xing"', '墨境阑客'],
    ['400 40px "Ma Shan Zheng"', '墨境阑客'],
    ['400 16px "Noto Serif SC"', '墨境阑客 lankHub'],
    ['700 16px "Noto Serif SC"', '墨境阑客 lankHub'],
    ['400 14px "JetBrains Mono"', 'lankHub 0x1F'],
  ];
  fontsReady = Promise.all(
    probes.map(([f, t]) => document.fonts.load(f, t).catch(() => null)),
  ).then(() => document.fonts.ready).catch(() => null);
  return fontsReady;
}

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function tex(c, { srgb = true, aniso = 8, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** CJK punctuation sits in the upper-right of the cell when set vertically. */
const VERT_PUNCT = new Set(['，', '。', '、', '；', '：', '！', '？', '·', '…']);

function drawVertical(g, text, x, y, size, { gap = 1.08, font = FONT.brush, color = '#141210' } = {}) {
  g.font = `400 ${size}px ${font}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let cy = y;
  for (const ch of text) {
    if (ch === '\n') continue;
    if (VERT_PUNCT.has(ch)) {
      g.fillText(ch, x + size * 0.30, cy - size * 0.30);
      cy += size * 0.62;
    } else {
      g.fillText(ch, x, cy);
      cy += size * gap;
    }
  }
  return cy;
}

/** Wrap a string into columns of at most `n` characters (punctuation hangs). */
function columns(text, n) {
  const out = [];
  let cur = '';
  let count = 0;
  for (const ch of text) {
    if (ch === '\n') { if (cur) out.push(cur); cur = ''; count = 0; continue; }
    if (VERT_PUNCT.has(ch)) { cur += ch; continue; }
    if (count === n) { out.push(cur); cur = ''; count = 0; }
    cur += ch; count++;
  }
  if (cur) out.push(cur);
  return out;
}

/* ── 文字卡：没有图片的展品（纯文字动态、无封面文章） ─────────── */

/** Wrap horizontal text to a pixel width, at most `maxLines` lines. */
function wrap(g, text, maxW, maxLines) {
  const out = [];
  let cur = '';
  for (const ch of String(text || '')) {
    if (ch === '\n') { out.push(cur); cur = ''; if (out.length >= maxLines) return out; continue; }
    if (g.measureText(cur + ch).width > maxW) {
      out.push(cur); cur = ch;
      if (out.length >= maxLines) { out[out.length - 1] = out[out.length - 1].replace(/.$/, '…'); return out; }
    } else cur += ch;
  }
  if (cur && out.length < maxLines) out.push(cur);
  return out;
}

/**
 * A dark card carrying only type: kicker, title, meta and a few lines of body.
 * Used for exhibits that have no picture, so nothing is silently dropped.
 */
export function cardTexture({ kicker = '', title = '', meta = '', body = '' }, { w = 1024, h = 640 } = {}) {
  const [c, g] = mk(w, h);
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, '#1b1916'); grd.addColorStop(1, '#0f0e0c');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  // hairline frame
  g.strokeStyle = 'rgba(184,151,104,0.5)'; g.lineWidth = 2;
  g.strokeRect(w * 0.035, w * 0.035, w - w * 0.07, h - w * 0.07);

  const pad = w * 0.09;
  let y = h * 0.17;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  if (kicker) {
    g.font = `400 ${Math.round(h * 0.05)}px ${FONT.mono}`;
    g.fillStyle = '#b89768';
    g.fillText(kicker, pad, y);
    y += h * 0.035;
  }
  g.font = `700 ${Math.round(h * 0.105)}px ${FONT.serif}`;
  g.fillStyle = '#f4efe4';
  for (const line of wrap(g, title, w - pad * 2, 2)) { y += h * 0.125; g.fillText(line, pad, y); }
  y += h * 0.05;
  if (meta) {
    g.font = `400 ${Math.round(h * 0.045)}px ${FONT.mono}`;
    g.fillStyle = 'rgba(207,200,184,0.7)';
    g.fillText(meta, pad, y);
    y += h * 0.04;
  }
  g.fillStyle = 'rgba(200,64,47,0.85)';
  g.fillRect(pad, y, w * 0.07, 3);
  y += h * 0.07;
  g.font = `400 ${Math.round(h * 0.058)}px ${FONT.serif}`;
  g.fillStyle = 'rgba(233,227,213,0.82)';
  for (const line of wrap(g, body, w - pad * 2, 5)) { y += h * 0.085; g.fillText(line, pad, y); }
  return tex(c);
}

/* ── 朱印 ─────────────────────────────────────────────────────── */
export function sealCanvas(chars = '阑客', size = 128) {
  const [c, g] = mk(size, size);
  const p = size * 0.08;
  g.fillStyle = '#b8321f';
  g.beginPath();
  g.roundRect(p, p, size - p * 2, size - p * 2, size * 0.06);
  g.fill();
  // worn edge
  g.globalCompositeOperation = 'destination-out';
  const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 90; i++) {
    g.globalAlpha = 0.5 * rnd();
    g.beginPath();
    g.arc(p + rnd() * (size - p * 2), p + rnd() * (size - p * 2), rnd() * size * 0.035, 0, 7);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = '#f3e6da';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = chars.length;
  const fs = n <= 1 ? size * 0.62 : n === 2 ? size * 0.42 : size * 0.3;
  g.font = `400 ${fs}px ${FONT.kai}`;
  if (n <= 2) {
    for (let i = 0; i < n; i++) {
      g.fillText(chars[i], size / 2, size * (n === 1 ? 0.5 : 0.32 + i * 0.38));
    }
  } else {
    // 2×2, read right-to-left then top-to-bottom
    const pos = [[0.68, 0.32], [0.68, 0.68], [0.32, 0.32], [0.32, 0.68]];
    for (let i = 0; i < 4 && i < n; i++) g.fillText(chars[i], size * pos[i][0], size * pos[i][1]);
  }
  return c;
}

let _sealTex = null;
export function sealTexture() {
  if (!_sealTex) _sealTex = tex(sealCanvas('阑客', 128));
  return _sealTex;
}

/* ── 诗卷：竖排题诗，带落款与朱印 ─────────────────────────────── */
export function scrollTexture(poem, { w = 512, h = 1536 } = {}) {
  const [c, g] = mk(w, h);
  // paper ground
  g.drawImage(ricePaper({ w: 256, h: 768, seed: 11 + (poem.title.charCodeAt(0) % 17) }), 0, 0, w, h);
  // darker silk mount at top and bottom
  const mount = h * 0.085;
  const grd = g.createLinearGradient(0, 0, 0, mount);
  grd.addColorStop(0, '#2a2622'); grd.addColorStop(1, '#191714');
  g.fillStyle = grd; g.fillRect(0, 0, w, mount);
  const grd2 = g.createLinearGradient(0, h - mount, 0, h);
  grd2.addColorStop(0, '#191714'); grd2.addColorStop(1, '#2a2622');
  g.fillStyle = grd2; g.fillRect(0, h - mount, w, mount);
  // thin gold rule
  g.fillStyle = 'rgba(184,151,104,0.55)';
  g.fillRect(0, mount, w, 2); g.fillRect(0, h - mount - 2, w, 2);

  /*
   * 竖排文字的排版：字号要同时满足三个约束 —— 单列高度、**总列宽**、以及视觉上限。
   *
   * 原来的算法只算了前两个（最长一行 + 高度），没算列数：
   * 四句五言（4 列 × 5 字）会算出 123px 的字号、175px 的列距，
   * 四列总宽 525px 直接超出 512px 的画布，首列被画到纸外 —— 也就是
   * 「诗句内容超出界面」的根因。这里补上列宽约束，并在放不下时把长行拆成多列。
   */
  const rawLines = poem.body.split('\n').map((s) => s.trim()).filter(Boolean);
  const innerH = h - mount * 2 - h * 0.1;
  const innerW = w * 0.84;
  const signCols = poem.author || poem.work ? 1 : 0;

  /** 按每列最多 maxChars 字切列，并算出能同时满足高/宽的字体大小 */
  function fit(maxChars) {
    const lines = [];
    for (const line of rawLines) {
      const chars = [...line];
      if (chars.length <= maxChars) lines.push(line);
      else for (let i = 0; i < chars.length; i += maxChars) lines.push(chars.slice(i, i + maxChars).join(''));
    }
    const longest = Math.max(1, ...lines.map((l) => [...l].filter((ch) => !VERT_PUNCT.has(ch)).length));
    const nCols = lines.length + signCols;
    const byH = innerH / (longest + 0.6) / 1.1;
    const byW = innerW / Math.max(1, (nCols - 0.15) * 1.42);
    const size = Math.min(w * 0.24, byH, byW, 132);
    return { lines, size };
  }

  // 先按 24 字一列排；字号掉到 24px 以下就继续拆列（最多拆到 6 字），换取可读性
  let maxChars = 24;
  let fitted = fit(maxChars);
  while (fitted.size < 24 && maxChars > 6) {
    maxChars -= 2;
    fitted = fit(maxChars);
  }
  const { lines, size } = fitted;

  const colGap = size * 1.42;
  const nCols = lines.length;
  // 块宽含落款那一列，保证整块（含落款与朱印）都在纸内
  const blockW = Math.max(0, nCols - 1 + signCols) * colGap;
  const startX = w / 2 + blockW / 2;         // first column on the right
  const topY = mount + h * 0.06 + size * 0.5;

  lines.forEach((line, i) => {
    drawVertical(g, line, startX - i * colGap, topY, size, { gap: 1.1, font: FONT.brush });
  });

  // 落款：作者 + 篇名，小字，置于末列左侧
  const signX = startX - nCols * colGap - size * 0.15;
  const signSize = Math.max(15, size * 0.30);
  let sy = topY + size * 0.2;
  if (poem.author) {
    sy = drawVertical(g, poem.author, signX, sy, signSize, { gap: 1.18, font: FONT.kai, color: '#3a332c' });
    sy += signSize * 0.35;
  }
  if (poem.work) {
    drawVertical(g, `《${poem.work}》`, signX, sy, signSize * 0.88, { gap: 1.1, font: FONT.kai, color: '#574d43' });
  }
  // 朱印
  const s = Math.max(34, signSize * 1.9);
  g.drawImage(sealCanvas('阑客', 128), signX - s / 2, Math.min(h - mount - s - 12, sy + signSize * 0.6), s, s);

  return tex(c);
}

/* ── 大字标题（墙面书法） ─────────────────────────────────────── */
// 颜色默认取主题：白天是墨字，夜晚是纸色字。
export function titleTexture(text, {
  w = 1024, h = 512, size = 260, font = FONT.brush, color = null, glow = null,
  vertical = false, letter = 0.06, sub = '', subSize = 30, blur = 0.22,
} = {}) {
  const T = theme().text;
  const [c, g] = mk(w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = glow || T.wallGlow; g.shadowBlur = size * blur;
  g.fillStyle = color || T.wall;
  if (vertical) {
    // shrink until the column fits the canvas with a margin
    const n = [...text].length;
    const maxH = h * 0.9, maxW = w * 0.86;
    let s = size;
    while (s > 8 && (n * s * (1 + letter) > maxH || s > maxW)) s -= 2;
    const gap = s * (1 + letter);
    const y0 = h / 2 - ((n - 1) * gap) / 2;
    [...text].forEach((ch, i) => {
      g.font = `400 ${s}px ${font}`;
      g.fillText(ch, w / 2, y0 + i * gap);
    });
  } else {
    const chars = [...text];
    // shrink until the row fits
    let s = size;
    while (s > 8 && chars.length * s * (1 + letter) > w * 0.92) s -= 2;
    const gap = s * (1 + letter);
    const x0 = w / 2 - ((chars.length - 1) * gap) / 2;
    chars.forEach((ch, i) => {
      g.font = `400 ${s}px ${font}`;
      g.fillText(ch, x0 + i * gap, sub ? h * 0.44 : h / 2);
    });
    if (sub) {
      g.shadowBlur = 0;
      g.font = `400 ${subSize}px ${FONT.serif}`;
      g.fillStyle = T.wallSub;
      g.fillText(sub, w / 2, h * 0.82);
    }
  }
  return tex(c);
}

/* ── 展签：作品名 / 媒介 / 年份 ───────────────────────────────── */
export function plaqueTexture({ title, meta = '', note = '', w = 512, h = 256, accent = '#c8402f' } = {}) {
  const [c, g] = mk(w, h);
  g.fillStyle = '#0c0e11';
  g.fillRect(0, 0, w, h);
  g.fillStyle = accent;
  g.fillRect(0, 0, 5, h);

  const pad = 34;
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#efe9dc';
  g.textAlign = 'left';

  // shrink the title until it fits on two lines
  let fs = 46;
  const maxW = w - pad * 2;
  const wrap = (size) => {
    g.font = `700 ${size}px ${FONT.serif}`;
    const out = []; let line = '';
    for (const ch of title) {
      if (g.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; }
      else line += ch;
    }
    if (line) out.push(line);
    return out;
  };
  let lines = wrap(fs);
  while (lines.length > 2 && fs > 24) { fs -= 3; lines = wrap(fs); }

  let y = pad + fs * 0.86;
  lines.slice(0, 2).forEach((l) => {
    g.font = `700 ${fs}px ${FONT.serif}`;
    g.fillStyle = '#efe9dc';
    g.fillText(l, pad, y);
    y += fs * 1.24;
  });
  if (meta) {
    g.font = `400 19px ${FONT.mono}`;
    g.fillStyle = 'rgba(207,200,184,0.72)';
    g.fillText(meta, pad, y + 12);
    y += 34;
  }
  if (note) {
    g.font = `400 17px ${FONT.serif}`;
    g.fillStyle = 'rgba(165,159,146,0.85)';
    const words = note;
    let line = '';
    for (const ch of words) {
      if (g.measureText(line + ch).width > maxW && line) { g.fillText(line, pad, y + 10); y += 24; line = ch; }
      else line += ch;
    }
    if (line) g.fillText(line, pad, y + 10);
  }
  return tex(c);
}

/* ── 终端屏：等宽字 + 语法着色 ───────────────────────────────── */
export function terminalTexture({ lines = [], w = 1024, h = 640, title = 'lank@hub', accent = '#7fd6c2' } = {}) {
  const [c, g] = mk(w, h);
  // a faint scanline-tinted ground so the panel reads as a lit screen, not a hole
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0a1216'); bg.addColorStop(1, '#060b0e');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(127,214,194,0.035)';
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  // title bar
  g.fillStyle = '#111a1f';
  g.fillRect(0, 0, w, 44);
  ['#c8402f', '#b89768', '#3d444e'].forEach((col, i) => {
    g.fillStyle = col;
    g.beginPath(); g.arc(26 + i * 22, 22, 6, 0, 7); g.fill();
  });
  g.font = `400 17px ${FONT.mono}`;
  g.fillStyle = 'rgba(207,200,184,0.7)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(title, w / 2, 23);

  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const fs = Math.round(h * 0.036), lh = fs * 1.62;
  let y = 44 + fs * 1.9;
  const maxW = w - 72;
  for (const raw of lines) {
    const kind = raw[0];
    const text = raw.slice(1);
    g.font = `${kind === 'h' ? 700 : 400} ${kind === 'h' ? fs * 1.15 : fs}px ${kind === 'h' ? FONT.serif : FONT.mono}`;
    g.fillStyle = kind === 'h' ? '#f7f2e8'
      : kind === 'p' ? accent
      : kind === 'd' ? 'rgba(150,145,135,0.95)'
      : kind === 'r' ? '#e0573f'
      : kind === 'g' ? '#c9a877'
      : 'rgba(233,227,213,0.92)';
    let line = '';
    const flush = () => { if (line) { g.fillText(line, 36, y); y += lh; line = ''; } };
    for (const ch of text) {
      if (g.measureText(line + ch).width > maxW) flush();
      line += ch;
    }
    flush();
    if (kind === 'h' || kind === 'p') y += lh * 0.2;
    if (y > h - 16) break;
  }
  return tex(c);
}

/* ── 简历碑文 ─────────────────────────────────────────────────── */
export function resumeTexture(resume, { w = 1024, h = 1536 } = {}) {
  const [c, g] = mk(w, h);
  g.fillStyle = '#080a0c';
  g.fillRect(0, 0, w, h);

  const pad = 66;
  let y = 96;

  // name
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = '#f4efe4';
  g.font = `400 112px ${FONT.brush}`;
  g.fillText(resume.name, pad, y + 62);
  g.font = `400 30px ${FONT.serif}`;
  g.fillStyle = 'rgba(207,200,184,0.8)';
  g.fillText(resume.alias + ' · ' + resume.role, pad, y + 122);
  y += 168;

  g.fillStyle = '#c8402f';
  g.fillRect(pad, y, 78, 3);
  y += 52;

  // motto
  g.font = `400 46px ${FONT.kai}`;
  g.fillStyle = '#efe9dc';
  g.fillText(resume.motto, pad, y + 20);
  y += 74;

  g.font = `400 23px ${FONT.serif}`;
  g.fillStyle = 'rgba(165,159,146,0.95)';
  g.fillText(resume.tagline + ' · ' + resume.tags.join(' / '), pad, y);
  y += 54;

  // sections
  const section = (label) => {
    y += 26;
    g.font = `400 20px ${FONT.mono}`;
    g.fillStyle = '#c8402f';
    g.fillText(label, pad, y);
    g.fillStyle = 'rgba(200,64,47,0.35)';
    g.fillRect(pad + g.measureText(label).width + 16, y - 7, w - pad * 2 - g.measureText(label).width - 16, 1);
    y += 38;
  };
  const body = (text, { size = 22, color = 'rgba(233,227,213,0.88)', font = FONT.serif, indent = 0, lh = 1.72 } = {}) => {
    g.font = `400 ${size}px ${font}`;
    g.fillStyle = color;
    const maxW = w - pad * 2 - indent;
    let line = '';
    const flush = () => { if (line) { g.fillText(line, pad + indent, y); y += size * lh; line = ''; } };
    for (const ch of text) {
      if (ch === '\n') { flush(); continue; }
      if (g.measureText(line + ch).width > maxW) flush();
      line += ch;
    }
    flush();
  };

  section('EDUCATION');
  body(`${resume.education.school}　${resume.education.period}`, { size: 25, color: '#efe9dc' });
  body(resume.education.major, { size: 21, color: 'rgba(207,200,184,0.8)' });
  y += 8;

  section('SKILLS');
  resume.skills.forEach(([name, pct]) => {
    g.font = `400 21px ${FONT.mono}`;
    g.fillStyle = 'rgba(233,227,213,0.9)';
    g.fillText(name, pad, y);
    const bx = pad + 300, bw = w - pad * 2 - 300 - 62;
    g.fillStyle = 'rgba(233,227,213,0.13)';
    g.fillRect(bx, y - 12, bw, 3);
    const grd = g.createLinearGradient(bx, 0, bx + bw, 0);
    grd.addColorStop(0, '#7e2318'); grd.addColorStop(1, '#e0573f');
    g.fillStyle = grd;
    g.fillRect(bx, y - 12, bw * pct / 100, 3);
    g.font = `400 18px ${FONT.mono}`;
    g.fillStyle = 'rgba(165,159,146,0.9)';
    g.textAlign = 'right';
    g.fillText(pct + '%', w - pad, y);
    g.textAlign = 'left';
    y += 34;
  });
  y += 6;

  section('PROJECTS');
  resume.projects.forEach((p) => {
    body(p.name, { size: 26, color: '#efe9dc' });
    body(p.period + '　' + p.stack.join(' · '), { size: 17, color: 'rgba(184,151,104,0.95)', font: FONT.mono });
    y += 4;
    body(p.summary, { size: 20, color: 'rgba(207,200,184,0.86)' });
    y += 14;
  });

  section('PRACTICE');
  resume.practice.forEach((p) => {
    body(`${p.org}　${p.role}`, { size: 23, color: '#efe9dc' });
    body(p.period, { size: 17, color: 'rgba(184,151,104,0.95)', font: FONT.mono });
    y += 6;
  });

  section('CAMPUS');
  resume.campus.forEach((p) => {
    body(p.title, { size: 22, color: '#efe9dc' });
    if (p.detail) body(p.detail, { size: 19, color: 'rgba(207,200,184,0.82)' });
    y += 8;
  });

  section('CONTACT');
  body(resume.email + '　·　' + resume.city, { size: 21, font: FONT.mono, color: 'rgba(233,227,213,0.9)' });
  body(resume.github, { size: 19, font: FONT.mono, color: 'rgba(184,151,104,0.95)' });

  y += 30;
  g.font = `400 34px ${FONT.kai}`;
  g.fillStyle = '#efe9dc';
  resume.closing.forEach((l) => { g.fillText(l, pad, y); y += 52; });

  // seal
  g.drawImage(sealCanvas('阑客', 128), w - pad - 120, 82, 120, 120);

  return tex(c);
}

/* ── 屏幕墙小图（带标题条） ─────────────────────────────────── */
export function screenTexture(img, { w = 512, h = 512, label = '', sub = '' } = {}) {
  const [c, g] = mk(w, h);
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, w, h);
  // cover-fit the image into the top area
  const top = h * 0.80;
  const s = Math.max(w / img.width, top / img.height);
  const dw = img.width * s, dh = img.height * s;
  g.drawImage(img, (w - dw) / 2, (top - dh) / 2, dw, dh);
  // label strip
  g.fillStyle = '#0a0d10';
  g.fillRect(0, top, w, h - top);
  g.fillStyle = '#c8402f';
  g.fillRect(0, top, 4, h - top);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = `700 26px ${FONT.serif}`;
  g.fillStyle = '#efe9dc';
  let label2 = label;
  while (g.measureText(label2).width > w - 40 && label2.length > 2) label2 = label2.slice(0, -2);
  g.fillText(label2, 20, top + (h - top) * (sub ? 0.38 : 0.5));
  if (sub) {
    g.font = `400 16px ${FONT.mono}`;
    g.fillStyle = 'rgba(165,159,146,0.95)';
    g.fillText(sub, 20, top + (h - top) * 0.72);
  }
  return tex(c);
}

export { tex as canvasTexture, mk as makeCanvas };
