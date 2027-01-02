#!/usr/bin/env node
/**
 * 把本地一篇 Markdown 文章发布到站点。
 *
 * 用法：
 *   node scripts/publish-article.mjs --dir "D:\...\炒外汇" --collection "梗典卷宗"
 *   node scripts/publish-article.mjs --dir ... --collection ... --dry-run
 *
 * 它会做四件事：
 *   1. 读目录里的 Markdown，取 H1 当标题、`> 摘要：…` 当摘要
 *   2. 把正文里的本地图片用 sharp 压缩（与站点同一套档位）后上传，替换成 /api/images/xxx.webp
 *   3. 把 cover.* 压成封面并上传
 *   4. 调用站点自己的「新建文章」接口（复用服务端的校验：slug 唯一、发布必须有合集）
 *
 * 刻意不做「已存在就覆盖」：同标题文章已存在时直接报错退出，
 * 改稿请在站内改（本地重发会把线上改动冲掉）。
 */

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { parseArgs } from "node:util"

import ImageExtension from "@tiptap/extension-image"
import { TableKit } from "@tiptap/extension-table"
import { MarkdownManager } from "@tiptap/markdown"
import { Mathematics } from "@tiptap/extension-mathematics"
import StarterKit from "@tiptap/starter-kit"
import { encode } from "next-auth/jwt"
import sharp from "sharp"

/** 与 src/lib/image-compress.ts 对齐：正文图 1600 / 封面 1880，WebP q0.82，目标 900KB */
const PRESETS = {
  inline: { maxEdge: 1600, quality: 0.82, targetBytes: 900 * 1024 },
  cover: { maxEdge: 1880, quality: 0.82, targetBytes: 900 * 1024 },
}

/** 反向代理请求体上限约 1MB，留余量 */
const UPLOAD_SAFE_LIMIT = 1020 * 1024

function log(...args) {
  console.error(...args)
}

function fail(code, message, extra = {}) {
  console.log(JSON.stringify({ ok: false, code, error: message, ...extra }))
  process.exit(code === "exists" ? 2 : code === "collection" ? 3 : 1)
}

/* ------------------------------ 参数 ------------------------------ */

const { values: argv } = parseArgs({
  options: {
    dir: { type: "string" },
    collection: { type: "string" },
    file: { type: "string" },
    title: { type: "string" },
    cover: { type: "string" },
    base: { type: "string", default: "https://www.lankhub.xyz" },
    draft: { type: "boolean", default: false },
    output: { type: "boolean", default: false },
    /* 更新已有文章：传文章 slug 或 id；不带 --collection 时保持原合集不变 */
    update: { type: "string" },
    /* 更新时默认保留原 slug（URL 不变）；确实想换地址再加这个 */
    "new-slug": { type: "boolean", default: false },
    json: { type: "boolean", default: false },
    "ssh-host": { type: "string", default: "8.134.186.118" },
    "ssh-user": { type: "string", default: "root" },
    "ssh-key": { type: "string" },
    "remote-repo": { type: "string", default: "/root/lankhub" },
  },
})

if (!argv.dir) fail("args", "缺少 --dir（文章所在目录）")
if (!argv.collection && !argv.update) {
  fail("args", "缺少 --collection（合集名称）；更新模式 --update 可省略（保持原合集）")
}

const dir = path.resolve(argv.dir)
if (!existsSync(dir) || !statSync(dir).isDirectory()) fail("args", `目录不存在：${dir}`)

const base = argv.base.replace(/\/+$/, "")

/* --------------------------- 认证（站长会话） --------------------------- */

function readSecret() {
  if (process.env.LANKHUB_AUTH_SECRET) return process.env.LANKHUB_AUTH_SECRET.trim()
  if (!argv["ssh-key"]) {
    fail("auth", "没有 LANKHUB_AUTH_SECRET，也没给 --ssh-key，无法获取站点密钥")
  }
  const remote = `cd ${argv["remote-repo"]} && grep -h AUTH_SECRET .env.local | head -1 | cut -d= -f2-`
  const out = execFileSync(
    "ssh",
    [
      "-i",
      argv["ssh-key"],
      "-o",
      "StrictHostKeyChecking=no",
      "-o",
      "ConnectTimeout=15",
      `${argv["ssh-user"]}@${argv["ssh-host"]}`,
      remote,
    ],
    { encoding: "utf8" }
  )
  const secret = out.trim().replace(/^["']|["']$/g, "")
  if (secret.length < 8) fail("auth", "从服务器读到的 AUTH_SECRET 异常")
  return secret
}

/** 发布令牌：站点配置了 PUBLISH_TOKEN 时用它，不需要任何会话密钥 */
const publishToken = (process.env.LANKHUB_PUBLISH_TOKEN || "").trim()

const isHttps = base.startsWith("https://")
const cookieName = isHttps ? "__Secure-authjs.session-token" : "authjs.session-token"

let cachedSecret = null

async function ownerCookie() {
  // 延迟读取：--output（只转换不发布）时不需要密钥
  if (publishToken) throw new Error("已有发布令牌，不应再走会话密钥")
  if (!cachedSecret) cachedSecret = readSecret()
  const token = await encode({
    token: { sub: "1", id: "1", role: "OWNER", permissions: null },
    secret: cachedSecret,
    salt: cookieName,
  })
  return `${cookieName}=${token}`
}

/* ------------------------------ Markdown ------------------------------ */

function pickMarkdownFile() {
  if (argv.file) {
    const explicit = path.resolve(dir, argv.file)
    if (!existsSync(explicit)) fail("args", `指定的文件不存在：${argv.file}`)
    return explicit
  }

  const mdFiles = readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".md"))
    .map((name) => path.join(dir, name))
  if (mdFiles.length === 0) fail("args", "目录里没有 .md 文件")

  /*
   * 挑正文的顺序（越具体越优先）：
   *  1. 文件名带《》的 —— 作者的习惯是正文用书名号
   *  2. 排除"提示词/模板/说明/README"这类辅助文件
   *  3. 剩下的取最大的
   *
   * 为什么第 2 步必须有：以前只按"最大"挑，结果提示词文件比正文大 0.4KB，
   * 就把提示词当文章发了（2026-12-04 真实踩到：22.7KB 的写作提示词 vs 22.3KB 正文）。
   */
  const bookTitled = mdFiles.filter((file) => /《.+》/.test(path.basename(file)))
  if (bookTitled.length >= 1) {
    return bookTitled.sort((a, b) => statSync(b).size - statSync(a).size)[0]
  }

  const AUXILIARY = /提示词|模板|说明|大纲|提纲|readme|prompt/i
  const candidates = mdFiles.filter((file) => !AUXILIARY.test(path.basename(file)))
  if (candidates.length === 0) {
    fail(
      "args",
      `这个目录里只有辅助文件（${mdFiles.map((f) => path.basename(f)).join("、")}），找不到正文；请用 --file 指定`
    )
  }
  return candidates.sort((a, b) => statSync(b).size - statSync(a).size)[0]
}


function parseArticle(file) {
  const raw = readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/^\uFEFF/, "")
  const lines = raw.split("\n")

  let title = null
  let summary = null
  const bodyLines = []

  for (const line of lines) {
    if (!title) {
      const heading = line.match(/^#\s+(.+?)\s*$/)
      if (heading) {
        title = heading[1].trim()
        continue
      }
    }
    if (!summary) {
      const lead = line.match(/^>\s*摘要\s*[:：]\s*(.+?)\s*$/)
      if (lead) {
        summary = lead[1].trim()
        continue
      }
    }
    bodyLines.push(line)
  }

  // 去掉正文开头的分隔线（标题与摘要被抽走后会留下一条 ---）
  let body = bodyLines.join("\n").replace(/^\s*\n+/, "")
  body = body.replace(/^(---|\*\*\*|___)\s*\n/, "").replace(/^\s*\n+/, "")

  return { title, summary, body, file }
}

const manager = new MarkdownManager({
  // Mathematics（2027-01-02 新增）：把 $...$ / $$...$$ 解析成 inlineMath / blockMath 节点，前台用 KaTeX 渲染
  extensions: [StarterKit, ImageExtension, TableKit, Mathematics],
})

/** 发布请求的认证头：优先发布令牌，其次本地伪造的站长会话 */
async function authHeaders() {
  if (publishToken) return { "x-publish-token": publishToken }
  return { cookie: await ownerCookie() }
}

/* ------------------------------ 图片 ------------------------------ */

async function compressImage(file, preset) {
  const { maxEdge, quality, targetBytes } = preset
  /*
   * SVG 笔记插图（2027-01-02 新增）：
   * - 站点上传只收 JPG/PNG/GIF/WebP（magic bytes 校验），SVG 必须栅格化；
   * - 直接 sharp(file) 对 SVG 只会按默认 72dpi 出原尺寸（几百 px），糊；
   * - 用 density:288（4×）先放大再缩到 maxEdge，线条/中文标注都清晰。
   */
  const isSvg = /\.svg$/i.test(file)

  const encode = async (tolerant) => {
    let edge = maxEdge
    let q = quality
    let last = null
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const { data, info } = await sharp(
        file,
        isSvg ? { density: 288 } : tolerant ? { failOn: "none" } : undefined
      )
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: !isSvg })
        // sharp 的 quality 是 1–100 的整数（站点那边 canvas 用的是 0–1）
        .webp({ quality: Math.round(q * 100) })
        .toBuffer({ resolveWithObject: true })

      last = { data, width: info.width, height: info.height, quality: q, edge }
      if (data.length <= targetBytes) break

      q = Math.max(0.4, Number((q - 0.08).toFixed(2)))
      edge = Math.max(480, Math.round(edge * 0.9))
    }
    return last
  }

  try {
    return { ...(await encode(false)), warning: null }
  } catch (strictError) {
    /*
     * 有些本地图片是**截断的**（例如导出中断的 JPEG）：严格解码会报
     * "premature end of JPEG image"。这种文件通常还能解出绝大部分画面，
     * 用 failOn:"none" 容错重试，并把"可能不完整"作为警告回报，
     * 让作者自己决定要不要换图 —— 比直接失败发不出去更实用。
     */
    const fallback = await encode(true)
    return {
      ...fallback,
      warning: `文件可能不完整（${strictError.message}），已按容错方式解码`,
    }
  }
}

/*
 * 注意：上传接口会给文件**重新命名**（时间戳 + uuid），所以"按内容 hash 去重"做不到。
 * 这里只负责传一个安全的原名，站点返回什么 url 就用什么。
 */
function uploadName(file) {
  const base = path.parse(file).name.replace(/[^\w.-]+/g, "_").slice(0, 60) || "image"
  return `${base}.webp`
}

async function uploadImage(buffer, name) {
  const form = new FormData()
  form.append("file", new File([buffer], name, { type: "image/webp" }))
  const res = await fetch(`${base}/api/upload`, {
    method: "POST",
    headers: await authHeaders(),
    body: form,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || `上传失败（HTTP ${res.status}）`)
  }
  return data.url
}

/* ------------------------------ API ------------------------------ */

async function apiGet(pathname) {
  const res = await fetch(`${base}${pathname}`, { headers: await authHeaders() })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(`${pathname} 失败（HTTP ${res.status}）${data?.error ? "：" + data.error : ""}`)
  return data
}

/* ------------------------------ 主流程 ------------------------------ */

async function main() {
  const mdPath = pickMarkdownFile()
  const parsed = parseArticle(mdPath)
  const title = (argv.title || parsed.title || "").trim()
  if (!title) fail("parse", "没有找到标题（文件第一行应为 `# 标题`，或用 --title 指定）")
  if (!parsed.body.trim()) fail("parse", "正文为空")

  if (parsed.summary && parsed.summary.length > 500) {
    parsed.summary = parsed.summary.slice(0, 497) + "…"
    log("  摘要超过 500 字，已截断")
  }

  log(`  标题：${title}`)
  log(`  摘要：${parsed.summary ? parsed.summary.slice(0, 40) + "…" : "（无，将取正文开头）"}`)
  log(`  源文件：${path.basename(mdPath)}`)

  const doc = manager.parse(parsed.body)

  // 收集正文里的本地图片
  const localImages = []
  const walk = (node) => {
    if (node?.type === "image") {
      const src = node.attrs?.src ?? ""
      if (!/^https?:|^\/api\//.test(src)) localImages.push({ node, src })
    }
    for (const child of node?.content ?? []) walk(child)
  }
  walk(doc)

  const coverFile = argv.cover
    ? path.resolve(dir, argv.cover)
    : readdirSync(dir)
        .filter((name) => /^cover\.(png|jpe?g|webp)$/i.test(name))
        .map((name) => path.join(dir, name))[0]

  if (argv.output) {
    // 只做转换，不碰网络：输出 JSON 供人工检查
    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: true,
          title,
          summary: parsed.summary,
          file: path.basename(mdPath),
          images: localImages.map((item) => item.src),
          cover: coverFile ? path.basename(coverFile) : null,
          contentBytes: Buffer.byteLength(JSON.stringify(doc)),
        },
        null,
        2
      )
    )
    return
  }

  // 合集：新建必需；更新时给了才校验，不给就保持原合集
  let collection = null
  if (argv.collection) {
    const collections = await apiGet("/api/admin/collections")
    collection = (Array.isArray(collections) ? collections : []).find(
      (item) => item.name.trim() === argv.collection.trim()
    )
    if (!collection) {
      fail("collection", `找不到合集「${argv.collection}」`, {
        available: (Array.isArray(collections) ? collections : []).map((item) => item.name),
      })
    }
  }

  /*
   * 按 slug 或 id 找文章（翻页扫全量；单页上限 50，所以不能只查第一页）。
   * 找不到返回 null，由调用方决定是报「找不到」还是「同名已存在」。
   */
  const findArticle = async (predicate) => {
    let page = 1
    let scanned = 0
    let total = Infinity
    while (scanned < total && page <= 50) {
      const list = await apiGet(`/api/admin/articles?limit=50&page=${page}`)
      const articles = list?.articles ?? []
      total = Number(list?.total ?? 0)
      scanned += articles.length
      const hit = articles.find(predicate)
      if (hit) return hit
      if (articles.length === 0) break
      page += 1
    }
    return null
  }

  /*
   * 更新模式（--update <slug|id>）：用本地稿件覆盖线上文章的
   * title / summary / content / cover；默认保留原 slug、原合集、原发布状态、原置顶。
   */
  let target = null
  if (argv.update) {
    const ref = String(argv.update).trim()
    target = await findArticle((item) => String(item.id) === ref || item.slug === ref)
    if (!target) fail("notfound", `找不到要更新的文章：${ref}（按 slug 或 id 都没找到）`)
  } else {
    // 同标题已存在？直接报错，不覆盖（列表接口 limit 上限 50，所以要翻页扫完）
    const duplicate = await findArticle((item) => item.title.trim() === title)
    if (duplicate) {
      fail("exists", `线上已有同名文章「${title}」，未做任何修改`, {
        url: `${base}/blog/${duplicate.slug}`,
        hint: "改稿请用 --update <slug>；确实要重发请先删掉线上那篇",
      })
    }
  }

  // 压缩并上传正文图片
  const uploadStats = []
  const warnings = []
  for (const [index, item] of localImages.entries()) {
    const localPath = path.resolve(dir, item.src)
    if (!localPath.startsWith(dir)) fail("image", `图片路径越界：${item.src}`)
    if (!existsSync(localPath)) fail("image", `正文引用的图片不存在：${item.src}`)

    const originalBytes = statSync(localPath).size
    const compressed = await compressImage(localPath, PRESETS.inline)
    if (compressed.warning) {
      warnings.push(`${item.src}：${compressed.warning}`)
      log(`  ⚠ ${item.src}：${compressed.warning}`)
    }
    if (compressed.data.length > UPLOAD_SAFE_LIMIT) {
      fail("image", `「${item.src}」压缩后仍有 ${(compressed.data.length / 1024 / 1024).toFixed(2)}MB，超过上传上限`)
    }
    const url = await uploadImage(compressed.data, uploadName(localPath))
    if (!url.startsWith("/api/images/")) throw new Error(`上传返回异常：${url}`)

    item.node.attrs.src = url
    uploadStats.push({
      source: item.src,
      url,
      originalBytes,
      bytes: compressed.data.length,
      width: compressed.width,
      height: compressed.height,
    })
    log(`  [${index + 1}/${localImages.length}] ${item.src} → ${(compressed.data.length / 1024).toFixed(0)}KB`)
  }

  // 封面
  let coverUrl = null
  if (coverFile && existsSync(coverFile)) {
    const compressed = await compressImage(coverFile, PRESETS.cover)
    if (compressed.data.length > UPLOAD_SAFE_LIMIT) {
      fail("image", `封面压缩后仍有 ${(compressed.data.length / 1024 / 1024).toFixed(2)}MB，超过上传上限`)
    }
    coverUrl = await uploadImage(compressed.data, uploadName(coverFile))
    log(`  封面 ${path.basename(coverFile)} → ${(compressed.data.length / 1024).toFixed(0)}KB`)
  } else {
    log("  没有找到封面（cover.png/jpg/webp），将不带封面")
  }

  // 摘要兜底：取正文首个非空段落前 120 字
  let summary = parsed.summary
  if (!summary) {
    const firstText = []
    const collectText = (node) => {
      if (node?.type === "text" && node.text) firstText.push(node.text)
      for (const child of node?.content ?? []) collectText(child)
    }
    collectText(doc)
    summary = firstText.join("").slice(0, 120) || null
  }
  if (summary && summary.length > 500) summary = summary.slice(0, 497) + "…"

  const originalTotal = uploadStats.reduce((sum, item) => sum + item.originalBytes, 0)
  const finalTotal = uploadStats.reduce((sum, item) => sum + item.bytes, 0)

  if (argv.update) {
    /*
     * 更新：只发「要改的字段」。
     *  - keepSlug 默认 true → 改稿不改地址（旧链接不断）；--new-slug 才换
     *  - 没传 --collection 就不发 collectionId（保持原合集）
     *  - 没写 --draft 就不发 published（保持原发布状态）
     *  - 目录里没有 cover.* 就不发 coverImage（保留原封面）
     */
    const updatePayload = {
      title,
      summary,
      content: JSON.stringify(doc),
      keepSlug: !argv["new-slug"],
      ...(coverUrl ? { coverImage: coverUrl } : {}),
      ...(argv.collection && collection ? { collectionId: collection.id } : {}),
      ...(argv.draft ? { published: false } : {}),
    }
    const res = await fetch(`${base}/api/admin/articles/${target.id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify(updatePayload),
    })
    const updated = await res.json().catch(() => null)
    if (!res.ok) {
      fail("update", updated?.error || `更新文章失败（HTTP ${res.status}）`)
    }
    console.log(
      JSON.stringify(
        {
          ok: true,
          updated: true,
          id: updated.id,
          title: updated.title,
          slug: updated.slug,
          previousSlug: target.slug,
          slugChanged: updated.slug !== target.slug,
          url: `${base}/blog/${updated.slug}`,
          collection: collection?.name ?? target.collection?.name ?? null,
          images: uploadStats.length,
          warnings,
          cover: coverUrl,
          bytes: { original: originalTotal, final: finalTotal },
          contentBytes: Buffer.byteLength(updatePayload.content),
        },
        null,
        argv.json ? 0 : 2
      )
    )
    return
  }

  const payload = {
    title,
    summary,
    content: JSON.stringify(doc),
    coverImage: coverUrl,
    published: !argv.draft,
    pinned: false,
    collectionId: collection.id,
  }

  const res = await fetch(`${base}/api/admin/articles`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(await authHeaders()),
    },
    body: JSON.stringify(payload),
  })
  const created = await res.json().catch(() => null)
  if (!res.ok) {
    fail("create", created?.error || `创建文章失败（HTTP ${res.status}）`)
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        id: created.id,
        title: created.title,
        slug: created.slug,
        url: `${base}/blog/${created.slug}`,
        collection: collection.name,
        published: created.published,
        images: uploadStats.length,
        warnings,
        cover: coverUrl,
        bytes: { original: originalTotal, final: finalTotal },
        contentBytes: Buffer.byteLength(payload.content),
      },
      null,
      argv.json ? 0 : 2
    )
  )
}

main().catch((error) => {
  fail("crash", error?.message || String(error))
})
