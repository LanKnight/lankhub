import type { Metadata } from "next"

import MuseumStage from "@/components/museum/MuseumStage"

/**
 * 首页 = 博物馆（墨境）。
 *
 * 2026-12 改版：站长要求「以后访问网站优先进入博物馆场景」。
 * 原来的山水首屏整体搬到 /home，顶栏的 lankHub 文字负责在两处之间切换。
 *
 * 这里保持 Server Component：3D 场景全部在客户端挂载（MuseumStage），
 * 首屏不需要它参与 SSR —— three.js 在服务端渲染没有意义。
 */
export const metadata: Metadata = {
  title: "墨境 · 阑客数字美术馆",
  description: "lankHub 的三维展厅：文章、诗卷、照片与时光，被摆进一座可以走动的美术馆。",
}

export default function HomePage() {
  return <MuseumStage />
}
