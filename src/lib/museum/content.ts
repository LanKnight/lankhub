/**
 * 博物馆数据生产器（运行时版）。
 *
 * 移植自独立博物馆项目 `scripts/sync.mjs` 的第 5～13 节：以前它作为独立脚本
 * **只读**扫 dev.db 与 data/uploads/images，产出一份 `public/data/content.json`；
 * 现在博物馆原生进了本站，清单改为运行时从同一个 Prisma 客户端现算。
 *
 * 与脚本版的唯一实质差异：**不生成衍生图片**。
 *   - 脚本：把站点图片压成 `art/m/*.webp` + `art/s/*.webp`，清单里写这两档相对路径。
 *   - 这里：清单里直接写站点图片地址（库里存的 `/api/images/…`、`/uploads/…`），
 *     `src` 与 `thumb` 相同，`w`/`h` 取库里的宽高（没有就是 0，前端自行测量）。
 *
 * 输出结构必须与原 `content.json` 100% 对齐：前端 `museum/src/data/manifest.js`
 * 的 `normalize()` 只认 `version === 1`，并按固定字段名读取（缺字段会降级成空值）。
 *
 * 只读：这里的所有查询都不会写 dev.db，也不会碰 data/uploads。
 */

import { basename } from "node:path"

import { PHOTO_CATEGORIES } from "@/lib/photo-categories"
import { prisma } from "@/lib/prisma"
import { SITE_URL } from "@/lib/site"

/* ── 对外数据结构（与 content.json 一一对应） ───────────────────── */

/** 展品图片。src/thumb 都是站点图片地址；w/h 为库中记录值，0 表示未知。 */
export interface MuseumImage {
  src: string
  thumb: string
  w: number
  h: number
  alt: string
}

/** 文章封面（没有 alt）。 */
export interface MuseumCover {
  src: string
  thumb: string
  w: number
  h: number
}

interface MuseumItemBase {
  id: string
  title: string
  date: string
  url: string
}

/** 动态 / 诗句。 */
export interface MuseumMomentItem extends MuseumItemBase {
  type: "moment" | "poem"
  topic: string | null
  topicLabel: string
  text: string | null
  author: string | null
  source: string | null
  images: MuseumImage[]
}

/** 文章。 */
export interface MuseumArticleItem extends MuseumItemBase {
  type: "article"
  collection: string | null
  collectionName: string
  summary: string | null
  text: string | null
  views: number
  pinned: boolean
  cover: MuseumCover | null
}

export type MuseumItem = MuseumMomentItem | MuseumArticleItem
export type MuseumItemType = MuseumItem["type"]

export interface MuseumTopic {
  slug: string
  label: string
  description: string
  count: number
}

export interface MuseumCollection {
  slug: string
  name: string
  description: string
  count: number
}

export interface MuseumRoom {
  id: string
  archetype: string
  place: string
  side: string | null
  title: string
  subtitle: string
  blurb: string
  en: string
  auto: boolean
  counts: Partial<Record<MuseumItemType, number>>
  items: string[]
}

export interface MuseumHero {
  id: string
  src: string
  w: number
  h: number
  title: string
  meta: string
  body: string
}

export interface MuseumResumeProject {
  name: string
  period: string
  repo: string
  summary: string
  stack: string[]
  points: [string, string][]
}

export interface MuseumResumeCampus {
  title: string
  period: string
  detail: string
  cert: string
}

export interface MuseumResumePractice {
  org: string
  role: string
  period: string
  points: string[]
}

export interface MuseumResume {
  name: string
  alias: string
  role: string
  tagline: string
  tags: string[]
  motto: string
  email: string
  phone: string
  city: string
  github: string
  avatar: string | null
  basics: [string, string][]
  education: { school: string; period: string; major: string } | null
  skills: [string, number][]
  campus: MuseumResumeCampus[]
  self: string[]
  interests: string[]
  projects: MuseumResumeProject[]
  practice: MuseumResumePractice[]
  intent: string
  closing: string[]
  pdf: string | null
}

export interface MuseumSourceCounts {
  moments: number
  poems: number
  articles: number
  images: number
  topics: number
  collections: number
}

export interface MuseumContent {
  version: 1
  generatedAt: string
  source: {
    site: string
    db: string
    counts: MuseumSourceCounts
  }
  site: {
    name: string
    subtitle: string
    siteName: string
    url: string
    footer: string
    motto: string
    tagline: string
    tags: string[]
    hero: MuseumHero[]
  }
  topics: MuseumTopic[]
  collections: MuseumCollection[]
  items: MuseumItem[]
  rooms: MuseumRoom[]
  resume: MuseumResume
}

/* ── 站点文案 ───────────────────────────────────────────────────
 * 原脚本用正则从站点源码里抓这几段文案（layout.tsx / HeroSection.tsx /
 * CyclingSubtitle.tsx），兜底值写在 museum.config.json。原生进站后这些文案
 * 就在本仓库里，直接以常量固化，避免运行时读源码文件（部署后不一定存在）。
 * 改文案时记得同步这里。
 */
const COPY = {
  /** 馆名与副标题：博物馆自己的命名，不属于站点文案 */
  name: "墨境",
  subtitle: "阑客数字美术馆",
  /** layout.tsx → metadata.openGraph.siteName */
  siteName: "lankHub",
  /** layout.tsx → metadata.description 中「 — 」之前的部分 */
  footer: "记录成长，分享技术与生活",
  /** components/home/HeroSection.tsx → <HeroType text="…" /> */
  motto: "天行健，君子以自强不息",
  /** components/home/CyclingSubtitle.tsx → SUBTITLES[0] */
  tagline: "码农 · 游戏玩家 · 生活记录者",
  /** components/home/CyclingSubtitle.tsx → SUBTITLES.slice(1) */
  tags: ["全栈开发", "云原生", "AI 探索者"],
  /** 简历署名与 GitHub 兜底（取自 museum.config.json 的 copy） */
  alias: "阑客",
  github: "https://github.com/LanKnight",
} as const

/** 主视觉：站点的两张首页图景（public/images/home/*.webp）。 */
const HERO: MuseumHero[] = [
  {
    id: "jianghu",
    src: "/images/home/hero-jianghu.webp",
    w: 1672,
    h: 941,
    title: "江湖",
    meta: "首页图景 · 水墨",
    body: "lankHub 首页的两幅图景之一。\n\n孤舟、远山、执壶的刀客与一面朱旗。留白处是水，也是雾。",
  },
  {
    id: "snow",
    src: "/images/home/hero-snow.webp",
    w: 1672,
    h: 941,
    title: "雪岭",
    meta: "首页图景 · 水墨",
    body: "lankHub 首页的两幅图景之二。\n\n雪压群山，一枝红梅探入画面。整座馆只用这一种红。",
  },
]

/* ── 空间规则（取自 museum.config.json 的 rooms / fallback） ───── */

interface MomentSourceRule {
  type: "moment"
  topic?: string | null
  topics?: string[]
}
interface PoemSourceRule {
  type: "poem"
}
interface ArticleSourceRule {
  type: "article"
  collection?: string
}
type RoomSourceRule = MomentSourceRule | PoemSourceRule | ArticleSourceRule

interface RoomRule {
  id: string
  archetype: string
  place?: string
  side?: string
  title?: string
  subtitle?: string
  subtitleFrom?: "topic" | "collection"
  titleFrom?: "topic" | "topics" | "collection"
  suffix?: string
  blurb?: string
  en?: string
  sources?: RoomSourceRule[]
}

const ROOM_RULES: RoomRule[] = [
  {
    id: "threshold",
    archetype: "threshold",
    place: "north",
    title: "序厅",
    en: "Threshold",
    blurb: "尽头只有一道门。走过去。",
  },
  {
    id: "atrium",
    archetype: "atrium",
    place: "hub",
    title: "中庭",
    en: "Atrium",
    blurb: "天光自穹顶落下，墨池静默。",
  },
  {
    id: "photo",
    archetype: "gallery",
    place: "axis",
    sources: [{ type: "moment", topic: "photography" }],
    titleFrom: "topic",
    suffix: "廊",
    en: "Light",
    blurb: "{count} 帧光。雪、云海、菜地与落日。",
  },
  {
    id: "poetry",
    archetype: "scrolls",
    place: "axis",
    sources: [{ type: "poem" }],
    title: "诗句",
    en: "Verse",
    blurb: "{count} 幅卷轴，垂成一片纸的树林。",
  },
  {
    id: "archive",
    archetype: "lightboxes",
    place: "axis",
    sources: [{ type: "article", collection: "梗典卷宗" }],
    titleFrom: "collection",
    en: "Archive",
    blurb: "{count} 份卷宗。梗从哪里来，又往哪里去。",
  },
  {
    id: "finale",
    archetype: "finale",
    place: "axis",
    title: "终章",
    en: "Coda",
    blurb: "一个人，和他走过的路。",
  },
  {
    id: "code",
    archetype: "terminals",
    place: "wing",
    side: "west",
    sources: [
      { type: "moment", topic: "programming" },
      { type: "article", collection: "技术开发" },
    ],
    title: "码砚阁",
    en: "Code",
    blurb: "屏幕亮着。工程在这里被拆开、重组。",
  },
  {
    id: "life",
    archetype: "salon",
    place: "wing",
    side: "east",
    sources: [
      { type: "moment", topics: ["coffee", "gaming", "sports"] },
      { type: "article", collection: "日常生活分享" },
    ],
    title: "闲酌 · 弈趣",
    en: "Leisure",
    blurb: "胜负、闲事，和一些没用的快乐。",
  },
]

/** 规则里没写到的主题 / 合集 / 无归属展品，自动生成兜底房间。 */
const FALLBACK = {
  topic: { archetype: "gallery", place: "wing", suffix: "廊", en: "Light" },
  collection: { archetype: "lightboxes", place: "wing", en: "Archive" },
  moment: {
    id: "misc",
    archetype: "salon",
    place: "wing",
    title: "拾遗",
    subtitle: "没有归类的片刻",
    en: "Odds",
  },
} satisfies Record<string, Omit<RoomRule, "id" | "sources"> & { id?: string }>

/* ── 小工具（逐条对齐 sync.mjs 的行为） ─────────────────────────── */

const str = (value: unknown): string =>
  typeof value === "string"
    ? value.trim()
    : value == null
      ? ""
      : String(value).trim()

/** 只取日期部分：库里是 DateTime，脚本读出来是 "2026-12-03T…" 的字符串。 */
const isoDate = (value: Date | string | null | undefined): string => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10)
  }
  const text = str(value)
  return text ? text.slice(0, 10) : ""
}

const lines = (value: unknown): string[] =>
  str(value)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)

/** 图片直接指向站点地址；库里没有宽高时给 0（前端自行测量）。 */
const siteImage = (
  url: string,
  width: number | null | undefined,
  height: number | null | undefined
): MuseumImage => ({
  src: url,
  thumb: url,
  w: width ?? 0,
  h: height ?? 0,
  alt: "",
})

/* ── TipTap 正文 → 纯文本（与脚本版一致） ───────────────────────── */

interface TiptapNode {
  type?: string
  text?: string
  content?: TiptapNode[]
}

function tiptapText(node: TiptapNode | null | undefined, out: string[] = []): string[] {
  if (!node || typeof node !== "object") return out
  if (node.type === "text") {
    if (node.text) out.push(node.text)
    return out
  }
  if (node.type === "hardBreak") {
    out.push("\n")
    return out
  }
  const isBlock = ["paragraph", "heading", "codeBlock", "listItem", "blockquote"].includes(
    node.type ?? ""
  )
  for (const child of node.content ?? []) tiptapText(child, out)
  if (isBlock) out.push("\n")
  return out
}

function articleText(content: string | null): string {
  if (!content) return ""
  let doc: unknown = content
  try {
    doc = JSON.parse(content)
  } catch {
    return str(content)
  }
  return tiptapText(doc as TiptapNode)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/* ── 数据库行结构（只描述用到的字段） ──────────────────────────── */

interface MomentImageRow {
  url: string
  width: number | null
  height: number | null
}

interface MomentRow {
  id: number
  kind: string
  topic: string | null
  title: string | null
  text: string | null
  poemAuthor: string | null
  poemSource: string | null
  createdAt: Date
  images: MomentImageRow[]
}

interface CollectionRow {
  id: number
  name: string
  slug: string
  description: string | null
  sortOrder: number
}

interface ArticleRow {
  id: number
  title: string
  slug: string
  summary: string | null
  content: string
  coverImage: string | null
  pinned: boolean
  viewCount: number
  collectionId: number | null
  createdAt: Date
}

interface SkillRow {
  name: string
  level: number
}

interface ExperienceRow {
  type: string
  title: string
  subtitle: string | null
  startDate: string | null
  endDate: string | null
  description: string | null
  techStack: string | null
}

interface ProfileRow {
  name: string
  email: string
  phone: string
  location: string
  avatar: string | null
  birthDate: string
  birthplace: string
  degree: string
  political: string
  selfEvaluation: string
  jobTarget: string
  jobSummary: string
  hobbies: string
  resumePdf: string | null
}

/* ── 简历适配（与脚本版一致） ──────────────────────────────────── */

const period = (experience: ExperienceRow): string =>
  [str(experience.startDate), str(experience.endDate)].filter(Boolean).join(" - ")

function adaptProject(experience: ExperienceRow): MuseumResumeProject {
  const rows = lines(experience.description)
  let repo = ""
  const rest: string[] = []
  for (const line of rows) {
    const match = /^(?:GitHub\s*开源|仓库|开源|项目地址)\s*[：:]\s*(\S+)/i.exec(line)
    if (match) {
      repo = match[1]
      continue
    }
    rest.push(line)
  }
  const summary = rest.shift() || ""
  const points = rest.map((line): [string, string] => {
    const index = line.search(/[：:]/)
    return index > 0
      ? [line.slice(0, index).trim(), line.slice(index + 1).trim()]
      : ["", line]
  })
  return {
    name: str(experience.title),
    period: period(experience),
    repo,
    summary,
    stack: str(experience.techStack)
      .split(/\s*·\s*/)
      .filter(Boolean),
    points,
  }
}

function adaptCampus(experience: ExperienceRow): MuseumResumeCampus {
  const rows = lines(experience.description)
  let cert = ""
  const rest: string[] = []
  for (const line of rows) {
    const match = /^(?:证书编号|编号)\s*[：:]\s*(\S+)/.exec(line)
    if (match) {
      cert = match[1]
      continue
    }
    rest.push(line)
  }
  return {
    title: str(experience.title),
    period: period(experience),
    detail: rest.join(" ") || str(experience.subtitle),
    cert,
  }
}

function adaptResume(
  profile: ProfileRow | null,
  skills: SkillRow[],
  experiences: ExperienceRow[]
): MuseumResume {
  const row = profile ?? ({} as ProfileRow)
  const pick = (type: string) => experiences.filter((experience) => experience.type === type)
  const education = pick("education")[0]
  const githubFromProjects = pick("project")
    .map((experience) => /https?:\/\/github\.com\/[^/\s]+\/[^/\s]+/.exec(str(experience.description))?.[0])
    .find(Boolean)

  return {
    name: str(row.name),
    alias: COPY.alias,
    role: str(row.jobTarget),
    tagline: COPY.tagline,
    tags: [...COPY.tags],
    motto: COPY.motto,
    email: str(row.email),
    phone: str(row.phone),
    city: str(row.location),
    github: githubFromProjects
      ? githubFromProjects.replace(/\/[^/]+\/?$/, "")
      : COPY.github,
    avatar: str(row.avatar) || null,
    basics: (
      [
        ["出生年月", str(row.birthDate)],
        ["籍贯", str(row.birthplace)],
        ["学历", str(row.degree)],
        ["政治面貌", str(row.political)],
      ] as [string, string][]
    ).filter(([, value]) => value),
    education: education
      ? { school: str(education.title), period: period(education), major: str(education.subtitle) }
      : null,
    skills: skills.map((skill): [string, number] => [str(skill.name), skill.level ?? 0]),
    campus: [...pick("campus"), ...pick("certificate")].map(adaptCampus),
    self: lines(row.selfEvaluation),
    interests: lines(row.hobbies),
    projects: pick("project").map(adaptProject),
    practice: pick("practice").map((experience) => ({
      org: str(experience.title),
      role: str(experience.subtitle),
      period: period(experience),
      points: lines(experience.description),
    })),
    intent: str(row.jobTarget) ? `求职意向：${str(row.jobTarget)}` : "",
    closing: lines(row.jobSummary),
    pdf: str(row.resumePdf) ? `${SITE_URL}${str(row.resumePdf)}` : null,
  }
}

/* ── 展品 ─────────────────────────────────────────────────────── */

function buildMomentItems(moments: MomentRow[], topicLabel: (slug: string | null) => string) {
  const needed = new Set<string>()
  const items = moments.map((moment): MuseumMomentItem => {
    const images = moment.images
      .filter((image) => image.url)
      .map((image) => {
        needed.add(image.url)
        return { ...siteImage(image.url, image.width, image.height), alt: str(moment.title) }
      })
    const text = str(moment.text)
    const title =
      str(moment.title) || lines(text)[0]?.slice(0, 16) || isoDate(moment.createdAt) || "无题"
    return {
      id: `moment:${moment.id}`,
      type: moment.kind === "poem" ? "poem" : "moment",
      topic: moment.topic || null,
      topicLabel: topicLabel(moment.topic),
      title,
      text: text || null,
      author: str(moment.poemAuthor) || null,
      source: str(moment.poemSource) || null,
      date: isoDate(moment.createdAt),
      url:
        moment.kind === "poem"
          ? `${SITE_URL}/blog/moments`
          : `${SITE_URL}/blog/moments${
              moment.topic ? `?topic=${encodeURIComponent(moment.topic)}` : ""
            }`,
      images,
    }
  })
  return { items, needed }
}

function buildArticleItems(
  articles: ArticleRow[],
  collectionsById: Map<number, CollectionRow>,
  needed: Set<string>
): MuseumArticleItem[] {
  return articles.map((article) => {
    const collection = article.collectionId != null ? collectionsById.get(article.collectionId) : undefined
    const cover = str(article.coverImage)
    if (cover) needed.add(cover)
    return {
      id: `article:${article.id}`,
      type: "article",
      collection: collection ? collection.slug : null,
      collectionName: collection ? collection.name : "",
      title: str(article.title),
      summary: str(article.summary) || null,
      text: articleText(article.content).slice(0, 1800) || null,
      date: isoDate(article.createdAt),
      views: article.viewCount ?? 0,
      pinned: !!article.pinned,
      cover: cover ? { src: cover, thumb: cover, w: 0, h: 0 } : null,
      url: `${SITE_URL}/blog/${article.slug}`,
    }
  })
}

/* ── 主题 / 合集 ──────────────────────────────────────────────── */

/** 站点配置里的顺序用于稳定输出，count 由库里的动态数回填。 */
type TopicEntry = MuseumTopic

function buildTopics(moments: MomentRow[]): {
  topics: MuseumTopic[]
  topicMap: Map<string, TopicEntry>
} {
  const topicMap = new Map<string, TopicEntry>()
  for (const category of PHOTO_CATEGORIES) {
    topicMap.set(category.slug, {
      slug: category.slug,
      label: category.label,
      description: category.description,
      count: 0,
    })
  }
  const counts = new Map<string, number>()
  for (const moment of moments) {
    if (moment.kind !== "moment" || !moment.topic) continue
    counts.set(moment.topic, (counts.get(moment.topic) ?? 0) + 1)
  }
  for (const [slug, count] of counts) {
    const entry = topicMap.get(slug) ?? { slug, label: slug, description: "", count: 0 }
    entry.count = count
    topicMap.set(slug, entry)
  }
  return {
    topics: [...topicMap.values()].filter((topic) => topic.count > 0),
    topicMap,
  }
}

/* ── 房间 ─────────────────────────────────────────────────────── */

interface PickedRoom {
  rule: RoomRule
  picked: MuseumItem[]
  auto?: boolean
}

function buildRooms(
  items: MuseumItem[],
  topics: MuseumTopic[],
  collections: CollectionRow[],
  topicMap: Map<string, TopicEntry>
): MuseumRoom[] {
  const momentItems = items.filter(
    (item): item is MuseumMomentItem => item.type === "moment" || item.type === "poem"
  )
  const articleItems = items.filter(
    (item): item is MuseumArticleItem => item.type === "article"
  )
  const findCollection = (key: string | undefined): CollectionRow | undefined =>
    collections.find(
      (collection) =>
        collection.name === key ||
        collection.slug === key ||
        String(collection.id) === String(key)
    )
  const topicLabel = (slug: string | null): string =>
    slug ? topicMap.get(slug)?.label || slug : ""

  const matchTopic = (item: MuseumMomentItem, source: MomentSourceRule): boolean => {
    if ("topic" in source) return (item.topic || null) === (source.topic || null)
    if (source.topics) return item.topic != null && source.topics.includes(item.topic)
    return true
  }

  const matchCollection = (item: MuseumArticleItem, source: ArticleSourceRule): boolean => {
    if (!("collection" in source)) return true
    const collection = findCollection(source.collection)
    return !!collection && item.collection === collection.slug
  }

  const select = (source: RoomSourceRule): MuseumItem[] => {
    if (source.type === "moment") {
      return momentItems.filter((item) => item.type === "moment" && matchTopic(item, source))
    }
    if (source.type === "poem") {
      return momentItems.filter((item) => item.type === "poem")
    }
    if (source.type === "article") {
      return articleItems.filter((item) => matchCollection(item, source))
    }
    return []
  }

  const fill = (template: string, vars: Record<string, string | number>): string =>
    String(template || "").replace(/\{(\w+)\}/g, (_, key: string) =>
      key in vars ? String(vars[key]) : ""
    )

  const describe = (
    rule: RoomRule,
    picked: MuseumItem[]
  ): { title: string; subtitle: string; blurb: string } => {
    const topicSlugs = [
      ...new Set(
        picked.map((item) => (item.type === "article" ? null : item.topic)).filter(Boolean)
      ),
    ] as string[]
    const collectionSlugs = [
      ...new Set(
        picked.map((item) => (item.type === "article" ? item.collection : null)).filter(Boolean)
      ),
    ] as string[]
    const topicLabels = topicSlugs.map(topicLabel)
    const collectionNames = collectionSlugs.map(
      (slug) => collections.find((collection) => collection.slug === slug)?.name || slug
    )
    const subtitle =
      rule.subtitle ||
      (rule.subtitleFrom === "topic" ? topicMap.get(topicSlugs[0])?.description || "" : "") ||
      (rule.subtitleFrom === "collection"
        ? collections.find((collection) => collection.slug === collectionSlugs[0])?.description || ""
        : "")
    const title =
      rule.title ||
      (rule.titleFrom === "topic" ? topicLabels[0] || "未命名" : "") ||
      (rule.titleFrom === "topics" ? topicLabels.join(" · ") : "") ||
      (rule.titleFrom === "collection" ? collectionNames[0] || "未命名" : "") ||
      rule.id
    const vars = { count: picked.length, title, subtitle }
    return {
      title: title + (rule.suffix || ""),
      subtitle,
      blurb: fill(rule.blurb || subtitle || "{count} 件展品。", vars),
    }
  }

  const claimed = new Set<string>()
  const claimedTopics = new Set<string>()
  const claimedCollections = new Set<string>()
  const rooms: PickedRoom[] = []

  for (const rule of ROOM_RULES) {
    const picked: MuseumItem[] = []
    for (const source of rule.sources ?? []) {
      picked.push(...select(source))
      if (source.type === "moment" && "topic" in source && source.topic) {
        claimedTopics.add(source.topic)
      }
      if (source.type === "moment" && source.topics) {
        for (const topic of source.topics) claimedTopics.add(topic)
      }
      if (source.type === "article" && "collection" in source) {
        const collection = findCollection(source.collection)
        if (collection) claimedCollections.add(collection.slug)
      }
    }
    for (const item of picked) claimed.add(item.id)
    // 配了取数规则却一件都没取到：跳过这个房间（序厅 / 中庭 / 终章没有 sources，照常保留）
    if (rule.sources && picked.length === 0) continue
    rooms.push({ rule, picked })
  }

  // 兜底：规则里没写的主题
  for (const topic of topics) {
    if (claimedTopics.has(topic.slug)) continue
    const picked = momentItems.filter(
      (item) => item.type === "moment" && item.topic === topic.slug
    )
    if (!picked.length) continue
    for (const item of picked) claimed.add(item.id)
    claimedTopics.add(topic.slug)
    rooms.push({
      rule: {
        id: `topic-${topic.slug}`,
        ...FALLBACK.topic,
        sources: [{ type: "moment", topic: topic.slug }],
        titleFrom: "topic",
      },
      picked,
      auto: true,
    })
  }

  // 兜底：规则里没写的合集
  for (const collection of collections) {
    if (claimedCollections.has(collection.slug)) continue
    const picked = articleItems.filter((item) => item.collection === collection.slug)
    if (!picked.length) continue
    for (const item of picked) claimed.add(item.id)
    claimedCollections.add(collection.slug)
    rooms.push({
      rule: {
        id: `collection-${collection.slug}`,
        ...FALLBACK.collection,
        sources: [{ type: "article", collection: collection.slug }],
        titleFrom: "collection",
      },
      picked,
      auto: true,
    })
  }

  // 兜底：还没人认领的展品
  const orphans = items.filter((item) => !claimed.has(item.id))
  if (orphans.length) {
    rooms.push({ rule: { ...FALLBACK.moment, sources: [] }, picked: orphans, auto: true })
  }

  return rooms.map(({ rule, picked, auto }) => {
    const described = describe(rule, picked)
    const counts: Partial<Record<MuseumItemType, number>> = {}
    for (const item of picked) counts[item.type] = (counts[item.type] ?? 0) + 1
    return {
      id: rule.id,
      archetype: rule.archetype,
      place: rule.place || "axis",
      side: rule.side || null,
      title: described.title,
      subtitle: described.subtitle,
      blurb: described.blurb,
      en: rule.en || "",
      auto: !!auto,
      counts,
      items: picked.map((item) => item.id),
    }
  })
}

/* ── 清单 ─────────────────────────────────────────────────────── */

/** 数据库文件名：清单里只暴露 basename（如 "dev.db"），不泄露绝对路径。 */
function databaseName(): string {
  const raw = process.env.DATABASE_URL ?? ""
  const file = raw.replace(/^file:/, "")
  return file ? basename(file) : "dev.db"
}

/**
 * 现算一份博物馆内容清单。返回结构与原 `content.json` 完全一致。
 *
 * 纯只读：只查 dev.db，不写库、不写 data/uploads、不生成衍生图。
 * 任何一块数据为空时按脚本版的行为降级（空数组 / 跳过该房间），不抛错。
 */
export async function buildMuseumContent(): Promise<MuseumContent> {
  const [moments, collections, articles, profile] = await Promise.all([
    prisma.moment.findMany({
      where: { published: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
    }),
    prisma.collection.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.article.findMany({
      where: { published: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    prisma.resumeProfile.findFirst({
      orderBy: { id: "asc" },
      include: {
        skills: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
        experiences: { orderBy: [{ type: "asc" }, { sortOrder: "asc" }, { id: "asc" }] },
      },
    }),
  ])

  const { topics, topicMap } = buildTopics(moments)
  const topicLabel = (slug: string | null): string =>
    slug ? topicMap.get(slug)?.label || slug : ""

  const needed = new Set<string>()
  const momentItems = buildMomentItems(moments, topicLabel)
  for (const url of momentItems.needed) needed.add(url)

  const collectionsById = new Map(collections.map((collection) => [collection.id, collection]))
  const articleItems = buildArticleItems(articles, collectionsById, needed)

  const items: MuseumItem[] = [...momentItems.items, ...articleItems]
  const rooms = buildRooms(items, topics, collections, topicMap)

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: {
      site: SITE_URL,
      db: databaseName(),
      counts: {
        moments: momentItems.items.filter((item) => item.type === "moment").length,
        poems: momentItems.items.filter((item) => item.type === "poem").length,
        articles: articleItems.length,
        images: needed.size,
        topics: topics.length,
        collections: collections.length,
      },
    },
    site: {
      name: COPY.name,
      subtitle: COPY.subtitle,
      siteName: COPY.siteName,
      url: SITE_URL,
      footer: COPY.footer,
      motto: COPY.motto,
      tagline: COPY.tagline,
      tags: [...COPY.tags],
      hero: HERO,
    },
    topics,
    collections: collections.map((collection) => ({
      slug: collection.slug,
      name: collection.name,
      description: str(collection.description),
      count: articleItems.filter((item) => item.collection === collection.slug).length,
    })),
    items,
    rooms,
    resume: adaptResume(profile, profile?.skills ?? [], profile?.experiences ?? []),
  }
}
