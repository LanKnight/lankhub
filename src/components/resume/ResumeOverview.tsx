import type {
  ResumeExperienceData,
  ResumeProfileData,
  ResumeSkillData,
} from "@/lib/resume-helpers"
import AutoLink from "@/components/ui/AutoLink"
import SectionHeading from "./SectionHeading"

function formatDateRange(start?: string | null, end?: string | null): string {
  if (!start && !end) return ""
  if (start && end) return `${start} — ${end}`
  return start || end || ""
}

/** 把 0–100 的等级压成 5 个墨点（不展示百分比：假精确，没人信） */
function skillDots(level: number): number {
  if (level >= 95) return 5
  if (level >= 85) return 4
  if (level >= 75) return 3
  if (level >= 60) return 2
  return 1
}

function MicroHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-3 text-[11px] font-medium tracking-[0.22em] text-gray-400">{children}</h3>
  )
}

/**
 * 01 概览：技能、教育、证书、基本信息、校园经历、自我评价、兴趣、求职寄语。
 * 单列正文里的「信息区」——用两小列排布，但不再有左右栏失衡的问题。
 */
export default function ResumeOverview({
  profile,
  skills,
  experiences,
}: {
  profile: ResumeProfileData | null
  skills: ResumeSkillData[]
  experiences: ResumeExperienceData[]
}) {
  const education = experiences.filter((e) => e.type === "education")
  const campus = experiences.filter((e) => e.type === "campus")
  const certificates = experiences.filter((e) => e.type === "certificate")

  const basics = [
    profile?.birthDate ? { term: "出生年月", value: profile.birthDate } : null,
    profile?.birthplace ? { term: "籍贯", value: profile.birthplace } : null,
    profile?.degree ? { term: "学历", value: profile.degree } : null,
    profile?.political ? { term: "政治面貌", value: profile.political } : null,
  ].filter((item): item is { term: string; value: string } => item !== null)

  return (
    <section id="overview" className="scroll-mt-24">
      <SectionHeading num="01" title="概览" />

      <div className="grid gap-8 md:grid-cols-[1.1fr_1fr] md:gap-10">
        {/* 左：专业技能（墨点） */}
        <div>
          <MicroHeading>专业技能</MicroHeading>
          {skills.length > 0 ? (
            <ul className="space-y-2.5">
              {skills.map((skill) => {
                const filled = skillDots(skill.level)
                return (
                  <li
                    key={skill.id ?? skill.name}
                    className="flex items-center justify-between gap-4 text-[15px]"
                  >
                    <span className="text-gray-800">{skill.name}</span>
                    <span
                      className="inline-flex shrink-0 items-center gap-1"
                      role="img"
                      aria-label={`熟练度 ${filled}/5`}
                      title={`熟练度 ${filled}/5`}
                    >
                      {Array.from({ length: 5 }).map((_, i) => (
                        <span
                          key={i}
                          className={`h-1.5 w-1.5 rounded-full ${i < filled ? "bg-ink-black" : "bg-gray-200"}`}
                        />
                      ))}
                    </span>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-gray-400">暂无技能信息</p>
          )}
        </div>

        {/* 右：教育、证书、基本信息 */}
        <div className="space-y-6">
          {education.length > 0 && (
            <div>
              <MicroHeading>教育经历</MicroHeading>
              <div className="space-y-3">
                {education.map((edu) => {
                  const date = formatDateRange(edu.startDate, edu.endDate)
                  return (
                    <div key={edu.id ?? edu.title}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                        <p className="font-serif text-lg font-semibold text-ink-black">{edu.title}</p>
                        {date && (
                          <span className="whitespace-nowrap text-xs tabular-nums text-gray-400">
                            {date}
                          </span>
                        )}
                      </div>
                      {edu.subtitle && <p className="mt-0.5 text-sm text-gray-500">{edu.subtitle}</p>}
                      {edu.description && (
                        <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-600">
                          <AutoLink text={edu.description} />
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {certificates.length > 0 && (
            <div>
              <MicroHeading>证书</MicroHeading>
              <div className="flex flex-wrap gap-2">
                {certificates.map((cert) => (
                  <span
                    key={cert.id ?? cert.title}
                    className="rounded-full border border-gray-200 px-3 py-1 text-xs text-gray-600"
                  >
                    {cert.title}
                  </span>
                ))}
              </div>
            </div>
          )}

          {basics.length > 0 && (
            <div>
              <MicroHeading>基本信息</MicroHeading>
              <dl className="grid grid-cols-[5.2em_1fr] gap-x-3 gap-y-1.5 text-sm">
                {basics.map((item) => (
                  <div key={item.term} className="contents">
                    <dt className="text-gray-400">{item.term}</dt>
                    <dd className="text-gray-700">{item.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>

      {/* 校园经历 */}
      {campus.length > 0 && (
        <div className="mt-8">
          <MicroHeading>校园经历</MicroHeading>
          <div className="space-y-4">
            {campus.map((item) => {
              const date = formatDateRange(item.startDate, item.endDate)
              return (
                <div key={item.id ?? item.title} className="border-l-2 border-gray-200 pl-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <p className="font-medium text-gray-900">{item.title}</p>
                    {date && (
                      <span className="whitespace-nowrap text-xs tabular-nums text-gray-400">
                        {date}
                      </span>
                    )}
                  </div>
                  {item.subtitle && <p className="mt-0.5 text-sm text-gray-500">{item.subtitle}</p>}
                  {item.description && (
                    <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-600">
                      <AutoLink text={item.description} />
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 自我评价 / 兴趣爱好 / 求职寄语 */}
      <div className="mt-8 grid gap-x-10 gap-y-6 border-t border-gray-100 pt-7 sm:grid-cols-2">
        {profile?.selfEvaluation && (
          <div>
            <MicroHeading>自我评价</MicroHeading>
            <p className="whitespace-pre-line text-[15px] leading-7 text-gray-700">
              <AutoLink text={profile.selfEvaluation} />
            </p>
          </div>
        )}
        {profile?.hobbies && (
          <div>
            <MicroHeading>兴趣爱好</MicroHeading>
            <p className="whitespace-pre-line text-[15px] leading-7 text-gray-700">
              <AutoLink text={profile.hobbies} />
            </p>
          </div>
        )}
        {profile?.jobSummary && (
          <div className="sm:col-span-2">
            <MicroHeading>求职寄语</MicroHeading>
            <p className="whitespace-pre-line text-[15px] leading-7 text-gray-700">
              <AutoLink text={profile.jobSummary} />
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
