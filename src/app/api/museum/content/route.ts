/**
 * GET /api/museum/content
 *
 * 博物馆数据清单。运行时从本站数据库现算（见 `@/lib/museum/content`），
 * 不再依赖独立的 sync 脚本与 `public/data/content.json`。
 *
 * 缓存两层：
 *  1. 进程内：模块级 { at, data } 缓存 60 秒，避免每次请求都打库；
 *  2. HTTP：Cache-Control 让浏览器/CDN 也缓存 60 秒，并在后台异步续期 5 分钟。
 */

import { NextResponse } from "next/server"

import { buildMuseumContent, type MuseumContent } from "@/lib/museum/content"

/** 每次都现算（进程内自己控缓存），不让 Next 在构建期预渲染成静态 JSON。 */
export const dynamic = "force-dynamic"

/** 进程内缓存有效期：60 秒。 */
const CACHE_TTL_MS = 60_000

let cache: { at: number; data: MuseumContent } | null = null

export async function GET() {
  const now = Date.now()
  if (!cache || now - cache.at >= CACHE_TTL_MS) {
    // 先算完再落缓存：构建失败不会留下半截数据，下次请求会自动重试。
    cache = { at: now, data: await buildMuseumContent() }
  }

  return NextResponse.json(cache.data, {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  })
}
