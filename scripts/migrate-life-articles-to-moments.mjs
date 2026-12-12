#!/usr/bin/env node
/*
 * 把「日常生活分享」合集里的文章迁移成动态（Moment），然后删掉文章与空合集。
 *
 * 为什么是一次性脚本而不是后台功能：这是数据整理，跑一次就结束；
 * 但脚本本身入库，方便以后查「这 6 条动态是从哪篇文章来的」以及复用逻辑。
 *
 * 迁移规则（2026-12-12 站长确认）：
 *   - 文章 title → Moment.title
 *   - 文章正文（TipTap JSON）→ 纯文本，保留段落换行
 *   - 封面 + 正文图 → MomentImage（封面第一张，其余按出现顺序；宽高用 sharp 读真实尺寸）
 *   - createdAt 保留原文时间；topic 统一 'coffee'（前台显示为「闲酌」）
 *   - legacyKind='article' + legacyId=原文 id：可反查来源、可幂等重跑
 *   - 迁完删除该文章；6 篇都迁完后删除合集
 *
 * 用法（在服务器上跑）：
 *   node scripts/migrate-life-articles-to-moments.mjs --dry   # 只体检，不写库
 *   node scripts/migrate-life-articles-to-moments.mjs         # 真正执行
 *
 * 环境变量：LANKHUB_ROOT（默认 /root/lankhub）
 */

import fs from "node:fs"
import path from "node:path"

import Database from "better-sqlite3"
import sharp from "sharp"

const ROOT = process.env.LANKHUB_ROOT || "/root/lankhub"
const DB_PATH = path.join(ROOT, "dev.db")
const COLLECTION_NAME = "日常生活分享"
const TOPIC = "coffee" // 「闲酌」
const DRY = process.argv.includes("--dry")

const db = new Database(DB_PATH)
/*
 * 刻意不在这里改 journal_mode：一次数据迁移顺手把全库切成 WAL 属于「意外副作用」，
 * 会让运行中的应用、备份链路都跟着变。保持原模式（首次执行时确实踩过：库被切成 WAL，
 * 还留下 -wal/-shm 文件，最后停应用才改回去）。
 */

/** Prisma 在 SQLite 里存的日期格式：2026-12-08T03:23:10.273+00:00 */
const isoLike = (value) => {
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? new Date().toISOString().replace("Z", "+00:00") : d.toISOString().replace("Z", "+00:00")
}

/** TipTap JSON → 纯文本（保留段落换行），同时按出现顺序收集图片 */
function convert(contentJson) {
  const doc = JSON.parse(contentJson)
  const texts = []
  const images = []
  const walk = (node) => {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) return node.forEach(walk)
    switch (node.type) {
      case "text":
        texts.push(node.text || "")
        return
      case "image":
        if (node.attrs?.src) images.push(node.attrs.src)
        return
      case "hardBreak":
        texts.push("\n")
        return
      case "paragraph":
      case "heading":
      case "blockquote":
      case "listItem":
      case "codeBlock":
        if (node.content) node.content.forEach(walk)
        texts.push("\n")
        return
      default:
        if (node.content) node.content.forEach(walk)
    }
  }
  walk(doc)
  const text = texts
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim()
  return { text, images }
}

/** 站点图片 url → 服务器本地文件（新老两种存放位置都试） */
function localFile(url) {
  const name = decodeURIComponent(url.split("/").pop() || "")
  for (const base of ["data/uploads/images", "public/images/uploads"]) {
    const p = path.join(ROOT, base, name)
    if (fs.existsSync(p)) return p
  }
  return null
}

/** 读真实宽高（失败就留空，前端按默认比例） */
async function imageSize(url) {
  const file = localFile(url)
  if (!file) return { width: null, height: null, missing: true }
  try {
    const meta = await sharp(file, { failOn: "none" }).metadata()
    return { width: meta.width ?? null, height: meta.height ?? null, missing: false }
  } catch {
    return { width: null, height: null, missing: false }
  }
}

const findCollection = db.prepare("select id, name from Collection where name = ?")
const listArticles = db.prepare(
  `select a.id, a.title, a.summary, a.content, a.coverImage, a.authorId, a.createdAt
     from Article a where a.collectionId = ? order by a.id`
)
const findMigrated = db.prepare("select id from Moment where legacyKind = 'article' and legacyId = ?")
const insertMoment = db.prepare(
  `insert into Moment (kind, topic, title, text, published, sortOrder, legacyKind, legacyId, authorId, createdAt, updatedAt)
   values ('moment', ?, ?, ?, 1, 0, 'article', ?, ?, ?, ?)`
)
const insertImage = db.prepare(
  `insert into MomentImage (momentId, url, filename, width, height, sortOrder) values (?, ?, ?, ?, ?, ?)`
)
const deleteComments = db.prepare("delete from Comment where articleId = ?")
const deleteArticle = db.prepare("delete from Article where id = ?")
const deleteCollection = db.prepare("delete from Collection where id = ?")

const collection = findCollection.get(COLLECTION_NAME)
if (!collection) {
  console.log(`没有名为「${COLLECTION_NAME}」的合集，可能已经迁移过`)
  process.exit(0)
}
const articles = listArticles.all(collection.id)
console.log(`合集 #${collection.id}「${COLLECTION_NAME}」：${articles.length} 篇文章${DRY ? "（dry-run，不写库）" : ""}`)

const plan = []
for (const article of articles) {
  const already = findMigrated.get(article.id)
  if (already) {
    console.log(`  #${article.id} 已迁移过（Moment #${already.id}），跳过`)
    continue
  }
  const { text, images } = convert(article.content)
  const urls = []
  if (article.coverImage) urls.push(article.coverImage)
  for (const u of images) if (!urls.includes(u)) urls.push(u)

  const withDims = []
  for (const url of urls) {
    const size = await imageSize(url)
    if (size.missing) console.warn(`    ! 找不到图片文件：${url}（宽高留空）`)
    withDims.push({ url, width: size.width, height: size.height })
  }

  const body = text || article.summary || ""
  plan.push({ article, body, images: withDims })
  console.log(
    `  #${article.id} 「${article.title.slice(0, 20)}」 文本 ${body.length} 字 / 图 ${withDims.length} 张` +
      (withDims.filter((i) => i.width).length ? `（${withDims.filter((i) => i.width).length} 张已量尺寸）` : "")
  )
}

if (DRY) {
  console.log(`\n体检完成：将创建 ${plan.length} 条动态，图片共 ${plan.reduce((n, p) => n + p.images.length, 0)} 张；随后删除 ${plan.length} 篇文章与合集「${COLLECTION_NAME}」`)
  process.exit(0)
}

if (!plan.length) {
  console.log("没有需要迁移的文章；合集可能已空，是否删除请手工确认")
  process.exit(0)
}

const now = isoLike(new Date())
const newIds = []
const migrate = db.transaction(() => {
  for (const { article, body, images } of plan) {
    const info = insertMoment.run(TOPIC, article.title, body, article.id, article.authorId, isoLike(article.createdAt), now)
    const momentId = Number(info.lastInsertRowid)
    newIds.push({ momentId, articleId: article.id, title: article.title })
    images.forEach((im, index) => {
      insertImage.run(momentId, im.url, im.url.split("/").pop() || null, im.width, im.height, index)
    })
    deleteComments.run(article.id)
    deleteArticle.run(article.id)
  }
  deleteCollection.run(collection.id)
})

try {
  migrate()
} catch (error) {
  console.error("\n✗ 迁移失败，事务已回滚：", error)
  process.exit(1)
}

console.log("\n✓ 迁移完成")
for (const row of newIds) console.log(`  Moment #${row.momentId} ← Article #${row.articleId}「${row.title.slice(0, 20)}」`)
console.log(`  合集「${COLLECTION_NAME}」已删除`)
const counts = db
  .prepare(
    `select (select count(*) from Moment) as moments,
            (select count(*) from Moment where topic = 'coffee') as coffee,
            (select count(*) from MomentImage) as images,
            (select count(*) from Article) as articles,
            (select count(*) from Collection) as collections`
  )
  .get()
console.log(`  当前：动态 ${counts.moments} / coffee ${counts.coffee} / 动态图片 ${counts.images} / 文章 ${counts.articles} / 合集 ${counts.collections}`)
db.close()
