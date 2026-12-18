import type { ResumeExperienceData } from "@/lib/resume-helpers"
import CollapsibleText from "./CollapsibleText"
import SectionHeading from "./SectionHeading"

function formatDateRange(start?: string | null, end?: string | null): string {
  if (!start && !end) return ""
  if (start && end) return `${start} — ${end}`
  return start || end || ""
}

/**
 * 项目经历 / 实习与实践 共用的章节：衬线标题 + 细线，每条长文默认折叠 3 行。
 */
export default function ResumeExperienceSection({
  id,
  num,
  title,
  items,
}: {
  id: string
  num: string
  title: string
  items: ResumeExperienceData[]
}) {
  if (items.length === 0) return null

  return (
    <section id={id} className="scroll-mt-24">
      <SectionHeading num={num} title={title} />
      <div className="space-y-7">
        {items.map((item, index) => {
          const date = formatDateRange(item.startDate, item.endDate)
          return (
            <article key={item.id ?? item.title}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <h3 className="font-serif text-xl font-bold tracking-tight text-ink-black">
                  <span
                    aria-hidden
                    className="mr-2 font-mono text-[11px] font-normal tracking-widest text-gray-300"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {item.title}
                </h3>
                {date && (
                  <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-gray-400">
                    {date}
                  </span>
                )}
              </div>
              {item.subtitle && <p className="mt-1 text-sm text-gray-500">{item.subtitle}</p>}
              {item.description && (
                <div className="mt-2.5">
                  <CollapsibleText text={item.description} lines={3} />
                </div>
              )}
              {item.techStack && (
                <p className="mt-2.5 font-mono text-[11px] tracking-wide text-gray-400">
                  {item.techStack}
                </p>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}
