"use client"

import { useEffect, useRef } from "react"

import "@/museum/museum-shell.css"
import { MUSEUM_HUD_HTML } from "@/museum/hud"

/**
 * 博物馆（墨境）在 Next 里的挂载层。
 *
 * 分工：
 *  - 这里只负责「把 DOM 挂上去 + 启动 3D 主循环 + 卸载时收尾」；
 *  - 真正的场景、房间、交互全部在 src/museum/** 里，是原博物馆项目的 1:1 移植；
 *  - HUD 的 HTML 骨架来自原 index.html（见 src/museum/hud.js 的说明），
 *    保留原始结构与 id，这样原 JS 的 getElementById 不需要改动。
 *
 * 为什么整块用 dangerouslySetInnerHTML：
 * HUD 有 34 个带 id 的节点、上百个 class，main.js / ui.js 全靠 id 查询。
 * 逐块改写成 JSX 只会引入"结构看起来一样但 id 或层级变了"的隐蔽错误，
 * 收益只是形式上的 React 化。
 */
export default function MuseumStage() {
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const root = document.documentElement
    // 站点外壳（页脚、滚动）靠这个属性让路
    root.dataset.museum = "1"

    let dispose: (() => void) | null = null
    let cancelled = false

    // three.js 与博物馆模块体积较大，只在进入博物馆时才加载
    void import("@/museum/main.js")
      .then((mod) => {
        if (cancelled) {
          mod.disposeMuseum?.()
          return
        }
        dispose = mod.disposeMuseum ?? null
      })
      .catch((error: unknown) => {
        console.error("博物馆加载失败", error)
        const hint = document.getElementById("veilHint")
        if (hint) hint.textContent = "加载失败：" + (error instanceof Error ? error.message : String(error))
      })

    return () => {
      cancelled = true
      dispose?.()
      delete root.dataset.museum
    }
  }, [])

  return (
    <div
      ref={rootRef}
      className="museum-root"
      // 原页面 body 的骨架：canvas + 载入遮罩 + HUD + 详情面板 + 地图 + 说明 + 字幕
      dangerouslySetInnerHTML={{ __html: MUSEUM_HUD_HTML }}
    />
  )
}
