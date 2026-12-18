"use client"

import { useEffect, useRef, useState } from "react"

import AutoLink from "@/components/ui/AutoLink"

/**
 * 长文折叠：默认只显示 lines 行（约 120 字），点「展开全文」看全部。
 *
 * 为什么要测量而不是按字数判断：中英文混排、URL 断行后每行字数差很多；
 * 用 scrollHeight > clientHeight 判断「确实被截断了」才显示按钮，短文本不会出现无意义的展开。
 * 展开后不再重新测量（否则 scrollHeight == clientHeight 会把按钮藏掉）。
 */
export default function CollapsibleText({
  text,
  lines = 3,
}: {
  text: string
  lines?: number
}) {
  const [expanded, setExpanded] = useState(false)
  // 初值按字数粗估，避免首屏闪一下按钮；挂载后以真实测量为准
  const [needsToggle, setNeedsToggle] = useState(text.length > 110)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (expanded) return
    const el = ref.current
    if (!el) return
    const check = () => setNeedsToggle(el.scrollHeight > el.clientHeight + 2)
    check()
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null
    ro?.observe(el)
    window.addEventListener("resize", check)
    return () => {
      ro?.disconnect()
      window.removeEventListener("resize", check)
    }
  }, [text, lines, expanded])

  return (
    <div>
      <div
        ref={ref}
        className="whitespace-pre-line break-words text-[15px] leading-7 text-gray-700"
        style={
          expanded
            ? undefined
            : {
                display: "-webkit-box",
                WebkitLineClamp: lines,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }
        }
      >
        <AutoLink text={text} />
      </div>
      {(needsToggle || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-2 inline-flex items-center gap-1.5 text-xs text-gray-500 transition-colors hover:text-ink-black"
        >
          {expanded ? "收起" : "展开全文"}
          <span
            aria-hidden
            className={`inline-block text-[10px] transition-transform ${expanded ? "rotate-180" : ""}`}
          >
            ▼
          </span>
        </button>
      )}
    </div>
  )
}
