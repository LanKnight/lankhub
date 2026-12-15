#!/usr/bin/env node
/*
 * 一次性清理：扫描 data/uploads/images 与 public/images/uploads 里「没有任何地方引用」
 * 的图片文件（孤儿文件），默认只报告，加 --apply 才真正删除。
 *
 * 引用规则（与 src/lib/upload-gc.ts 保持一致，改一处要同步另一处）：
 *   Article.coverImage + 正文 TipTap JSON 的 image 节点
 *   Collection.coverImage / MomentImage.url / ResumeProfile.avatar / User.avatar
 *   Photo.url / Song.coverUrl（仅站内路径）
 *
 * 用法（在服务器上跑）：
 *   node scripts/gc-orphan-uploads.mjs            # 只报告（dry-run）
 *   node scripts/gc-orphan-uploads.mjs --apply    # 真正删除
 *
 * 环境变量：LANKHUB_ROOT（默认 /root/lankhub）
 */

import fs from "node:fs"
import path from "node:path"

import Database from "better-sqlite3"

const ROOT = process.env.LANKHUB_ROOT || "/root/lankhub"
const APPLY = process.argv.includes("--apply")
const DIRS = ["data/uploads/images", "public/images/uploads"]
const IMAGE_EXT = /\.(webp|jpe?g|png|gif|avif|bmp|svg)$/i

const db = new Database(path.join(ROOT, "dev.db"), { readonly: true })

const refs = new Set()
const addUrl = (url) => {
  if (typeof url !== "string" || !url.trim()) return
  let name = url.trim().split(/[?#]/)[0].split("/").pop() || ""
  try {
    name = decodeURIComponent(name)
  } catch {
    /* 保持原样 */
  }
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) return
  refs.add(name)
}

// 1) 文章：封面 + 正文 image 节点
for (const article of db.prepare("select coverImage, content from Article").all()) {
  addUrl(article.coverImage)
  if (!article.content) continue
  try {
    const doc = JSON.parse(article.content)
    const walk = (node) => {
      if (!node || typeof node !== "object") return
      if (Array.isArray(node)) return node.forEach(walk)
      if (node.type === "image" && node.attrs && typeof node.attrs.src === "string") addUrl(node.attrs.src)
      if (node.content) node.content.forEach(walk)
    }
    walk(doc)
  } catch {
    console.warn(`  ! 文章正文不是合法 JSON，跳过引用解析（其图片可能被误判为孤儿）：${(article.content || "").slice(0, 40)}`)
  }
}
// 2) 合集封面
for (const row of db.prepare("select coverImage from Collection").all()) addUrl(row.coverImage)
// 3) 动态图片
for (const row of db.prepare("select url from MomentImage").all()) addUrl(row.url)
// 4) 简历头像 / 用户头像
for (const row of db.prepare("select avatar from ResumeProfile").all()) addUrl(row.avatar)
for (const row of db.prepare("select avatar from User").all()) addUrl(row.avatar)
// 5) 相册
for (const row of db.prepare("select url from Photo").all()) addUrl(row.url)
// 6) 歌曲封面：仅站内路径
for (const row of db.prepare("select coverUrl from Song where coverUrl is not null").all()) {
  if (row.coverUrl.startsWith("/")) addUrl(row.coverUrl)
}

db.close()
console.log(`被引用的文件名总数：${refs.size}`)

let totalFiles = 0
let totalBytes = 0
const orphans = []

for (const dir of DIRS) {
  const abs = path.join(ROOT, dir)
  if (!fs.existsSync(abs)) continue
  for (const name of fs.readdirSync(abs)) {
    if (name.startsWith(".")) continue
    const full = path.join(abs, name)
    let stat
    try {
      stat = fs.statSync(full)
    } catch {
      continue
    }
    if (!stat.isFile() || !IMAGE_EXT.test(name)) continue
    totalFiles += 1
    if (refs.has(name)) continue
    orphans.push({ dir, name, full, size: stat.size, mtime: stat.mtime })
    totalBytes += stat.size
  }
}

console.log(`磁盘图片文件：${totalFiles} 个；未被引用：${orphans.length} 个，合计 ${(totalBytes / 1024 / 1024).toFixed(1)} MB`)
if (orphans.length === 0) {
  console.log("没有需要清理的文件")
  process.exit(0)
}

const show = orphans.sort((a, b) => b.mtime - a.mtime)
console.log(`\n孤儿清单（按修改时间倒序）：`)
for (const o of show) {
  console.log(`  ${o.mtime.toISOString().slice(0, 10)}  ${String(Math.round(o.size / 1024)).padStart(5)}KB  ${o.dir}/${o.name}`)
}

if (!APPLY) {
  console.log(`\n（dry-run：未删除任何文件；加 --apply 才会删除）`)
  process.exit(0)
}

let deleted = 0
let failed = 0
for (const o of orphans) {
  try {
    fs.unlinkSync(o.full)
    deleted += 1
  } catch (error) {
    failed += 1
    console.error(`  ✗ 删除失败 ${o.full}: ${error.message}`)
  }
}
console.log(`\n已删除 ${deleted} 个文件，释放 ${(totalBytes / 1024 / 1024).toFixed(1)} MB${failed ? `；失败 ${failed} 个` : ""}`)
