// 运行时数据层：加载、校验并索引同步器产出的内容清单。
//
// 前端只认这份清单（public/data/content.json）。清单里的字段变了、数据多了、
// 主题或合集新增了，都不需要改这里的代码；只有清单的 schema 版本变了才要动。

// 站内改为运行时接口（读同一份 dev.db，永远与站点同步）；?data= 仍可指定别的清单
const DEFAULT_URL = '/api/museum/content';
const SUPPORTED_VERSION = 1;

/** 清单地址：?data=… > 默认（站内 API）。 */
export function manifestUrl() {
  const q = new URLSearchParams(location.search).get('data');
  return q || DEFAULT_URL;
}

export async function loadManifest(url = manifestUrl()) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`读不到数据清单：${url}（HTTP ${res.status}）`);
  return normalize(await res.json());
}

/** 校验 + 补默认值 + 建索引。缺字段降级，多余字段忽略。 */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('数据清单不是对象');
  if (raw.version !== SUPPORTED_VERSION) {
    throw new Error(`数据清单版本不匹配：${raw.version}（前端只认 ${SUPPORTED_VERSION}），请重新运行 npm run sync`);
  }

  const items = (Array.isArray(raw.items) ? raw.items : []).map(normalizeItem).filter(Boolean);
  const byId = new Map(items.map((i) => [i.id, i]));
  const rooms = (Array.isArray(raw.rooms) ? raw.rooms : []).map((r) => ({
    id: String(r.id),
    archetype: String(r.archetype || 'gallery'),
    place: r.place || 'axis',
    side: r.side || null,
    title: r.title || r.id,
    subtitle: r.subtitle || '',
    blurb: r.blurb || '',
    en: r.en || '',
    auto: !!r.auto,
    counts: r.counts || {},
    items: (Array.isArray(r.items) ? r.items : []).filter((id) => byId.has(id)),
  }));

  const site = {
    name: '墨境', subtitle: '', siteName: '', url: '', footer: '', motto: '', tagline: '', tags: [],
    hero: [],
    ...(raw.site || {}),
  };
  site.hero = (site.hero || []).map((h) => ({
    id: h.id, src: h.src, w: h.w || 16, h: h.h || 9, title: h.title || '', meta: h.meta || '', body: h.body || '',
  }));

  const topics = Array.isArray(raw.topics) ? raw.topics : [];
  const collections = Array.isArray(raw.collections) ? raw.collections : [];
  const resume = { name: '', alias: '', role: '', tagline: '', tags: [], motto: '', email: '', phone: '', city: '', github: '',
    avatar: null, basics: [], education: null, skills: [], campus: [], self: [], interests: [], projects: [], practice: [],
    intent: '', closing: [], pdf: null, ...(raw.resume || {}) };

  return {
    version: raw.version,
    generatedAt: raw.generatedAt || '',
    source: raw.source || {},
    site, topics, collections, items, byId, rooms, resume,
    itemsOf: (roomId) => {
      const r = rooms.find((x) => x.id === roomId);
      return r ? r.items.map((id) => byId.get(id)) : [];
    },
  };
}

function normalizeItem(i) {
  if (!i || !i.id) return null;
  const images = (Array.isArray(i.images) ? i.images : [])
    .filter((im) => im && im.src)
    .map((im) => ({ src: im.src, thumb: im.thumb || im.src, w: im.w || 3, h: im.h || 2, alt: im.alt || '' }));
  return {
    id: String(i.id),
    type: i.type || 'moment',
    topic: i.topic || null,
    topicLabel: i.topicLabel || '',
    collection: i.collection || null,
    collectionName: i.collectionName || '',
    title: i.title || '',
    text: i.text || '',
    author: i.author || '',
    source: i.source || '',
    date: i.date || '',
    views: i.views || 0,
    pinned: !!i.pinned,
    url: i.url || '',
    images,
    cover: i.cover && i.cover.src ? { src: i.cover.src, thumb: i.cover.thumb || i.cover.src, w: i.cover.w || 3, h: i.cover.h || 2 } : null,
  };
}

/* ── 展品字段的读取助手（面板、展签、导览共用） ─────────────── */

/** 展签上的一行小字：日期 · 归属。 */
export function itemMeta(item) {
  const parts = [];
  if (item.date) parts.push(item.date);
  if (item.type === 'article') {
    if (item.collectionName) parts.push(item.collectionName);
    if (item.views) parts.push(`${item.views} 阅读`);
  } else if (item.type === 'poem') {
    if (item.author) parts.push(item.author);
  } else if (item.topicLabel) {
    parts.push(item.topicLabel);
  }
  return parts.join(' · ');
}

/** 面板左上角的分类标签。 */
export function itemKicker(item) {
  if (item.type === 'article') return item.collectionName || '文章';
  if (item.type === 'poem') return '诗句';
  return item.topicLabel || '动态';
}

/** 展品的第一张图（没有则为 null）。 */
export function itemImage(item, thumb = false) {
  const im = item.images?.[0] || item.cover;
  if (!im) return null;
  return { src: thumb ? im.thumb : im.src, w: im.w, h: im.h, aspect: im.w / im.h };
}

/** 展品的全部图片（没有则为空数组）。多图动态在展厅里做主框 + 副框，面板里全列。 */
export function itemImages(item, thumb = false) {
  const list = [];
  for (const im of item.images || []) {
    if (!im || !im.src) continue;
    list.push({ src: thumb ? im.thumb : im.src, w: im.w, h: im.h, aspect: im.w / im.h });
  }
  if (!list.length && item.cover) {
    list.push({ src: thumb ? item.cover.thumb : item.cover.src, w: item.cover.w, h: item.cover.h, aspect: item.cover.w / item.cover.h });
  }
  return list;
}

/** 展品正文的纯文本（没有则用摘要）。 */
export function itemBody(item) {
  return item.text || item.summary || '';
}
