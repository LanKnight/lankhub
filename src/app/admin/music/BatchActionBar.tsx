"use client"

import { useState } from "react"
import { Loader2, RefreshCw, Star, Trash2, Unlink, X } from "lucide-react"

import { useToast } from "@/components/ui/Toast"

import type { AdminSong } from "./song-types"

type BatchAction = "delete" | "unbind" | "favorite" | "unfavorite" | "refreshLyric"

/**
 * 批量操作条（选中歌曲后出现在列表上方）。
 *
 * 删除只做**一次点击确认**：站长明确说过「音乐和动态内容少、容易重建，
 * 点一下确认就行；文章不一样，写起来费劲，删错要原地飞天」。所以这里不搞手写校验。
 *
 * 真正的写库在 /api/admin/music/batch，这里只负责收集选择、发请求、回报结果。
 */
export default function BatchActionBar({
  selected,
  songs,
  onClear,
  onApplied,
}: {
  selected: number[]
  songs: AdminSong[]
  onClear: () => void
  /** 批量操作成功后回调：父组件据此就地更新列表（不重新拉整份数据） */
  onApplied: (action: BatchAction) => void
}) {
  const { toast } = useToast()
  const [busy, setBusy] = useState<BatchAction | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const count = selected.length
  const selectedSongs = songs.filter((song) => selected.includes(song.id))

  async function run(action: BatchAction) {
    setBusy(action)
    try {
      const res = await fetch("/api/admin/music/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ids: selected }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast(data?.error || "批量操作失败", "error")
        return
      }

      const affected = data?.affected ?? 0
      if (action === "refreshLyric") {
        const failed = Array.isArray(data?.failed) ? data.failed.length : 0
        toast(
          failed > 0 ? `已刷新 ${affected} 首，${failed} 首没拿到歌词` : `已刷新 ${affected} 首`,
          failed > 0 ? "error" : "success"
        )
      } else {
        toast(`已处理 ${affected} 首`, "success")
      }

      setConfirmingDelete(false)
      onApplied(action)
    } catch {
      toast("网络错误，请稍后重试", "error")
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white/95 px-4 py-2.5 shadow-sm backdrop-blur">
        <span className="text-sm text-gray-700">
          已选 <span className="font-semibold text-gray-900">{count}</span> 首
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void run("favorite")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50"
          >
            {busy === "favorite" ? <Loader2 size={13} className="animate-spin" /> : <Star size={13} />}
            设推荐
          </button>
          <button
            type="button"
            onClick={() => void run("unfavorite")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50"
          >
            {busy === "unfavorite" ? <Loader2 size={13} className="animate-spin" /> : <Star size={13} />}
            取消推荐
          </button>
          <button
            type="button"
            onClick={() => void run("refreshLyric")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50"
            title="一次最多 20 首（第三方有配额）"
          >
            {busy === "refreshLyric" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            刷新歌词
          </button>
          <button
            type="button"
            onClick={() => void run("unbind")}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 disabled:opacity-50"
          >
            {busy === "unbind" ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
            解绑
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            disabled={busy !== null}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 size={13} />
            删除
          </button>
          <button
            type="button"
            onClick={onClear}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:text-gray-900"
            aria-label="清空选择"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* 删除确认：点一下即可（站长口径：歌单内容少、易重建） */}
      {confirmingDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-base font-semibold text-gray-900">删除 {count} 首歌？</h3>
            <p className="mt-1 text-sm text-gray-500">删除后不可恢复。前几首：</p>
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm text-gray-700">
              {selectedSongs.slice(0, 5).map((song) => (
                <li key={song.id} className="truncate">
                  {song.title} — <span className="text-gray-400">{song.artist}</span>
                </li>
              ))}
              {count > 5 && <li className="text-gray-400">…等共 {count} 首</li>}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={busy !== null}
                className="rounded-lg px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void run("delete")}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-500 disabled:opacity-50"
              >
                {busy === "delete" ? <Loader2 size={15} className="animate-spin" /> : null}
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
