import { unlink } from "node:fs/promises"
import path from "node:path"

import { prisma } from "@/lib/prisma"

/**
 * 上传图片的统一回收（服务端专用）。
 *
 * 为什么需要它：所有「删除 / 替换」操作以前都只删数据库行，磁盘上的图片文件
 * 留在 data/uploads/images 里没人管。2026-12-15 抽查线上：586 个文件里有 65 个
 * 无人引用（19.4MB），其中 12 个是前一天删除的一篇文章的 11 张正文图 + 1 张封面。
 *
 * 规则（只有一个真相：当前数据库里还有没有人引用这个文件名）：
 *   - 只认两个图片目录：data/uploads/images（新）与 public/images/uploads（历史遗留）
 *   - 只删「没有任何地方引用」的文件；被任何文章 / 合集 / 动态 / 简历 / 用户 / 相册引用
 *     的文件都不会动（包括被别的文章复用的文件）
 *   - 只接受纯文件名，拒绝路径分隔符与 `..`；只删图片扩展名
 *   - 删文件失败只记录，不影响调用方的业务结果
 *
 * 调用方：文章删除/更新、动态删除/更新、合集删除/更新、简历头像替换、用户删除。
 * 独立的一次性清理见 scripts/gc-orphan-uploads.mjs（同一套规则）。
 */

/** 图片所在的目录（相对项目根）。顺序：新路径 → 历史遗留路径 */
const IMAGE_DIRS = ["data/uploads/images", "public/images/uploads"]

/** 允许回收的扩展名：这些目录里只放图片，不碰 PDF 等其它文件 */
const IMAGE_EXT = /\.(webp|jpe?g|png|gif|avif|bmp|svg)$/i

/** 从 URL 里取纯文件名；非法（含路径、..）返回 null */
export function filenameFromUploadUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null
  let name = url.trim().split(/[?#]/)[0].split("/").pop() ?? ""
  try {
    name = decodeURIComponent(name)
  } catch {
    /* 保留原样 */
  }
  if (!name || name === "." || name === "..") return null
  if (name.includes("/") || name.includes("\\") || name.includes("..")) return null
  return name
}

/** 文章正文（TipTap JSON）里的图片地址，按出现顺序 */
export function extractImageUrlsFromContent(content: unknown): string[] {
  if (typeof content !== "string" || !content.trim()) return []
  let doc: unknown
  try {
    doc = JSON.parse(content)
  } catch {
    return []
  }
  const out: string[] = []
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return
    if (Array.isArray(node)) {
      node.forEach(walk)
      return
    }
    const n = node as { type?: string; attrs?: { src?: unknown }; content?: unknown }
    if (n.type === "image" && typeof n.attrs?.src === "string") out.push(n.attrs.src)
    if (n.content) walk(n.content)
  }
  walk(doc)
  return out
}

/** 一篇文章自身引用的全部上传文件（封面 + 正文图） */
export function articleUploadRefs(article: { coverImage?: string | null; content?: string | null }): string[] {
  return [article.coverImage ?? "", ...extractImageUrlsFromContent(article.content)].filter(Boolean)
}

/**
 * 全库引用扫描：返回当前被引用的文件名集合。
 * 没有这个集合，就不能判断某个文件能不能删。
 */
export async function collectReferencedUploadNames(): Promise<Set<string>> {
  const names = new Set<string>()
  const add = (url: unknown) => {
    const name = filenameFromUploadUrl(url)
    if (name) names.add(name)
  }

  // 文章：封面 + 正文 image 节点
  const articles = await prisma.article.findMany({ select: { coverImage: true, content: true } })
  for (const article of articles) {
    add(article.coverImage)
    for (const url of extractImageUrlsFromContent(article.content)) add(url)
  }

  // 合集封面
  const collections = await prisma.collection.findMany({ select: { coverImage: true } })
  for (const collection of collections) add(collection.coverImage)

  // 动态图片
  const momentImages = await prisma.momentImage.findMany({ select: { url: true } })
  for (const image of momentImages) add(image.url)

  // 简历头像、用户头像
  const profiles = await prisma.resumeProfile.findMany({ select: { avatar: true } })
  for (const profile of profiles) add(profile.avatar)
  const users = await prisma.user.findMany({ select: { avatar: true } })
  for (const user of users) add(user.avatar)

  // 相册（历史功能，但引用要保护）
  const photos = await prisma.photo.findMany({ select: { url: true } })
  for (const photo of photos) add(photo.url)

  // 歌曲封面：绝大多数是外链 CDN；只有站内路径才需要保护
  const songs = await prisma.song.findMany({ select: { coverUrl: true } })
  for (const song of songs) {
    if (typeof song.coverUrl === "string" && song.coverUrl.startsWith("/")) add(song.coverUrl)
  }

  return names
}

async function unlinkImageFile(name: string): Promise<boolean> {
  if (!IMAGE_EXT.test(name)) return false
  let removed = false
  for (const dir of IMAGE_DIRS) {
    const file = path.join(process.cwd(), dir, name)
    try {
      await unlink(file)
      removed = true
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      // ENOENT：这个目录里本来就没有；其它错误记下来但不抛出
      if (code !== "ENOENT") console.error(`[upload-gc] 删除失败 ${dir}/${name}:`, error)
    }
  }
  return removed
}

export interface UploadPurgeResult {
  /** 真正删掉的文件名 */
  deleted: string[]
  /** 仍被别处引用、保留的文件名 */
  kept: string[]
  /** 删除时报错的文件名 */
  failed: string[]
}

/**
 * 给一批「刚刚不再被业务引用的候选文件」，只删其中当前确实没人引用的那些。
 *
 * 必须在数据库变更**提交之后**调用（否则引用扫描还会看到旧引用）。
 */
export async function deleteUploadsIfUnreferenced(
  candidateUrls: Array<string | null | undefined>
): Promise<UploadPurgeResult> {
  const result: UploadPurgeResult = { deleted: [], kept: [], failed: [] }
  const candidates = new Set<string>()
  for (const url of candidateUrls) {
    const name = filenameFromUploadUrl(url)
    if (name) candidates.add(name)
  }
  if (candidates.size === 0) return result

  const referenced = await collectReferencedUploadNames()
  for (const name of candidates) {
    if (referenced.has(name)) {
      result.kept.push(name)
      continue
    }
    try {
      const removed = await unlinkImageFile(name)
      // 磁盘上本来就没有这个文件也算处理完（不需要报错）
      if (removed) result.deleted.push(name)
      else result.kept.push(name)
    } catch {
      result.failed.push(name)
    }
  }
  if (result.deleted.length > 0) {
    console.info(`[upload-gc] 回收 ${result.deleted.length} 个无人引用的上传文件`)
  }
  return result
}
