/**
 * 简历章节标题：朱砂小方印（章节号）+ 衬线标题 + 一条细线。
 * 全站只有简历页用这一套，和站点的宣纸墨字气质对齐（不再用蓝灰卡片）。
 */
export default function SectionHeading({ num, title }: { num: string; title: string }) {
  return (
    <div className="mb-6 flex items-center gap-3">
      <span
        aria-hidden
        className="inline-flex h-5 shrink-0 items-center justify-center rounded-[3px] bg-[#9c3a2b] px-1.5 font-mono text-[10px] tracking-[0.12em] text-white"
      >
        {num}
      </span>
      <h2 className="font-serif text-2xl font-bold tracking-tight text-ink-black">{title}</h2>
      <span aria-hidden className="h-px min-w-4 flex-1 bg-gray-200/80" />
    </div>
  )
}
