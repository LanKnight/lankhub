import { Briefcase, Mail, MapPin, Phone } from "lucide-react"

import type { ResumeProfileData } from "@/lib/resume-helpers"
import DownloadMenu from "./DownloadMenu"

/**
 * 简历顶部名片条（2026-12-18 重做）。
 * 旧版是 462px 高的深色 hero：112px 大头像 + 居中大名字 + 三行联系方式 + 下载按钮。
 * 现在压成一行：72px 头像 + 姓名/头衔/一句话自评 + 一行联系方式 + 右侧下载按钮，约 170px。
 * 视觉改为宣纸底 + 墨字 + 衬线标题，与站点其余页面一致。
 */
export default function ResumeHeader({
  profile,
  resumePdf,
}: {
  profile: ResumeProfileData | null
  resumePdf?: string | null
}) {
  return (
    <section id="top" className="border-b border-gray-200 bg-paper">
      <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
          {profile?.avatar && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.avatar}
              alt={profile.name || "头像"}
              className="no-print h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-gray-200 sm:h-[72px] sm:w-[72px]"
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
              <h1 className="font-serif text-3xl font-bold tracking-tight text-ink-black sm:text-4xl">
                {profile?.name || "未设置姓名"}
              </h1>
              <span className="text-[15px] text-gray-500">{profile?.title || "未设置职位"}</span>
            </div>

            {profile?.selfEvaluation && (
              <p className="mt-1.5 text-sm leading-relaxed text-gray-600">
                {profile.selfEvaluation}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <Mail size={13} className="text-gray-400" aria-hidden />
                {profile?.email || "未设置邮箱"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Phone size={13} className="text-gray-400" aria-hidden />
                {profile?.phone || "未设置电话"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={13} className="text-gray-400" aria-hidden />
                {profile?.location || "未设置所在地"}
              </span>
              {profile?.jobTarget && (
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase size={13} className="text-gray-400" aria-hidden />
                  求职意向：<span className="font-medium text-ink-black">{profile.jobTarget}</span>
                </span>
              )}
            </div>
          </div>

          {/*
            下载入口。不再用 resumePdf 做门槛：完整版是实时从本页数据整理的，
            没有上传 PDF 时它也照常可用（菜单里只隐去「一页版」那一项）。
          */}
          {profile && (
            <div className="no-print shrink-0">
              <DownloadMenu hasPdf={Boolean(resumePdf)} />
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
