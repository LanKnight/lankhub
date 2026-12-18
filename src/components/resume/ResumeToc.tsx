"use client"

import { useEffect, useState } from "react"

/**
 * 简历目录：桌面端是左侧粘性导航（随滚动高亮当前章节），移动端是顶部一排锚点。
 * id 与 page.tsx 里的 section id 对应（overview / projects / practice）。
 */
const SECTIONS = [
  { id: "overview", num: "01", label: "概览" },
  { id: "projects", num: "02", label: "项目经历" },
  { id: "practice", num: "03", label: "实习与实践" },
] as const

/** 顶部导航栏约 64px，留一点余量：章节标题进入这个范围就算「当前章节」 */
const REVEAL_OFFSET = 180

export default function ResumeToc() {
  const [active, setActive] = useState<string>("overview")

  useEffect(() => {
    let ticking = false
    const update = () => {
      ticking = false
      let current: string = SECTIONS[0].id
      for (const section of SECTIONS) {
        const el = document.getElementById(section.id)
        if (el && el.getBoundingClientRect().top <= REVEAL_OFFSET) current = section.id
      }
      setActive(current)
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", onScroll, { passive: true })
    window.addEventListener("resize", onScroll)
    return () => {
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("resize", onScroll)
    }
  }, [])

  return (
    <>
      {/* 桌面端：粘性目录 */}
      <nav aria-label="简历目录" className="hidden lg:block lg:sticky lg:top-24 lg:self-start">
        <p className="mb-4 text-[11px] font-medium tracking-[0.3em] text-gray-400">目录</p>
        <ul className="border-l border-gray-200">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={active === section.id ? "true" : undefined}
                className={`-ml-px flex items-center gap-2 border-l-2 py-2 pl-4 text-sm transition-colors ${
                  active === section.id
                    ? "border-ink-black font-medium text-ink-black"
                    : "border-transparent text-gray-400 hover:text-gray-700"
                }`}
              >
                <span className="font-mono text-[11px] tracking-wider opacity-70">{section.num}</span>
                {section.label}
              </a>
            </li>
          ))}
        </ul>
        <a
          href="#top"
          className="mt-7 inline-flex items-center gap-1 text-xs text-gray-400 transition-colors hover:text-ink-black"
        >
          <span aria-hidden>↑</span> 回到顶部
        </a>
      </nav>

      {/* 移动端：顶部锚点（不粘性，避免占屏） */}
      <nav aria-label="简历目录" className="mb-8 flex flex-wrap gap-2 lg:hidden">
        {SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-600 transition-colors hover:border-gray-400"
          >
            <span className="mr-1 font-mono text-[10px] text-gray-400">{section.num}</span>
            {section.label}
          </a>
        ))}
      </nav>
    </>
  )
}
