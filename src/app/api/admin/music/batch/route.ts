import { NextRequest, NextResponse } from "next/server"

import { requireOwnerUser } from "@/lib/auth-helpers"
import { fetchLyrics } from "@/lib/music/lyrics"
import { prisma } from "@/lib/prisma"

/**
 * 后台歌单的批量操作。
 *
 * 为什么单独一个路由而不是循环调用单首接口：批量删除 200 首要发 200 个请求，
 * 每个都带鉴权与日志；这里一次拿到 ids 在服务端做完，既快也好记日志。
 *
 * 动作只有四类（与界面上的操作条一一对应）：
 *  - delete        删除歌曲（不可恢复，界面上点一下确认即可 —— 歌单内容少、易重建）
 *  - unbind        清掉播放相关字段，回到「待绑定」（字段口径与单首解绑完全一致）
 *  - favorite      批量设为推荐 / 取消推荐
 *  - refreshLyric  重新抓歌词与译文（有配额，所以单独限 20 首）
 */

const MAX_IDS = 200
/** 刷新歌词要逐首打第三方接口，配额有限，单独限得更小 */
const MAX_LYRIC_IDS = 20

type BatchAction = "delete" | "unbind" | "favorite" | "unfavorite" | "refreshLyric"

const ACTIONS: BatchAction[] = ["delete", "unbind", "favorite", "unfavorite", "refreshLyric"]

export async function POST(req: NextRequest) {
  const user = await requireOwnerUser()
  if (user instanceof NextResponse) return user

  const body = await req.json().catch(() => null)
  const action = body?.action as BatchAction | undefined
  const ids = Array.isArray(body?.ids)
    ? body.ids.filter((id: unknown): id is number => Number.isInteger(id) && (id as number) > 0)
    : []

  if (!action || !ACTIONS.includes(action)) {
    return NextResponse.json({ error: "未知的批量操作" }, { status: 400 })
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "没有选择任何歌曲" }, { status: 400 })
  }
  if (ids.length > MAX_IDS) {
    return NextResponse.json({ error: `一次最多处理 ${MAX_IDS} 首` }, { status: 400 })
  }
  if (action === "refreshLyric" && ids.length > MAX_LYRIC_IDS) {
    return NextResponse.json(
      { error: `刷新歌词一次最多 ${MAX_LYRIC_IDS} 首（第三方有配额），请分批处理` },
      { status: 400 }
    )
  }

  try {
    if (action === "delete") {
      const result = await prisma.song.deleteMany({ where: { id: { in: ids } } })
      console.info(`[music] 批量删除 ${result.count} 首`)
      return NextResponse.json({ action, affected: result.count })
    }

    if (action === "unbind") {
      // 字段口径与单首解绑一致；matchStatus 刻意保留（"没有原版"是搜过的结论）
      const result = await prisma.song.updateMany({
        where: { id: { in: ids } },
        data: {
          apiId: null,
          picId: null,
          lyricId: null,
          coverUrl: null,
          lyric: null,
          lyricTrans: null,
          lyricSource: null,
          album: null,
        },
      })
      return NextResponse.json({ action, affected: result.count })
    }

    if (action === "favorite" || action === "unfavorite") {
      const result = await prisma.song.updateMany({
        where: { id: { in: ids } },
        data: { favorite: action === "favorite" },
      })
      return NextResponse.json({ action, affected: result.count })
    }

    // refreshLyric：逐首取词，单首失败不影响其它
    const songs = await prisma.song.findMany({
      where: { id: { in: ids } },
      select: { id: true, title: true, artist: true, apiId: true, source: true, lyricId: true },
    })

    let affected = 0
    const failed: { songId: number; reason: string }[] = []

    for (const song of songs) {
      if (!song.apiId) {
        failed.push({ songId: song.id, reason: "还没绑定音源" })
        continue
      }
      const result = await fetchLyrics(
        { title: song.title, artist: song.artist, apiId: song.apiId, source: song.source },
        { lyricId: song.lyricId }
      )
      if (!result.ok) {
        failed.push({ songId: song.id, reason: result.error })
        continue
      }
      await prisma.song.update({
        where: { id: song.id },
        data: {
          lyric: result.data.lyric,
          lyricTrans: result.data.translation,
          lyricSource: result.data.provider,
        },
      })
      affected += 1
    }

    return NextResponse.json({ action, affected, failed })
  } catch (error) {
    console.error("Batch music action error:", error)
    return NextResponse.json({ error: "批量操作失败" }, { status: 500 })
  }
}
