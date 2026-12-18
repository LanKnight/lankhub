import type { Metadata } from "next"
import { ViewTransition } from "react"
import { getResumeData } from "@/lib/resume-helpers"
import ResumeHeader from "@/components/resume/ResumeHeader"
import ResumeToc from "@/components/resume/ResumeToc"
import ResumeOverview from "@/components/resume/ResumeOverview"
import ResumeExperienceSection from "@/components/resume/ResumeExperienceSection"

// ISR：简历低频率修改，60s 缓存 + 后台保存时 revalidatePath 即时刷新
export const revalidate = 60

export const metadata: Metadata = {
  title: "简历",
}

/**
 * 简历页（2026-12-18 改为「纸本简历」：紧凑名片条 + 单列正文 + 左侧粘性目录 + 长文折叠）。
 * 打印版 /resume/print 走独立的 ResumePrintDocument，不受这里的版式影响。
 */
export default async function ResumePage() {
  const data = await getResumeData()
  const projects = data.experiences.filter((e) => e.type === "project")
  const practices = data.experiences.filter((e) => e.type === "practice")

  return (
    <ViewTransition enter="auto" exit="auto" default="none">
      <div className="min-h-[70vh] bg-paper">
        <ResumeHeader profile={data.profile} resumePdf={data.profile?.resumePdf} />
        <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-12">
          <div className="lg:grid lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-12">
            <ResumeToc />
            <div className="min-w-0 space-y-12">
              <ResumeOverview
                profile={data.profile}
                skills={data.skills}
                experiences={data.experiences}
              />
              <ResumeExperienceSection
                id="projects"
                num="02"
                title="项目经历"
                items={projects}
              />
              <ResumeExperienceSection
                id="practice"
                num="03"
                title="实习与实践"
                items={practices}
              />
            </div>
          </div>
        </main>
      </div>
    </ViewTransition>
  )
}
