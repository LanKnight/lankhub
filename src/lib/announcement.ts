/**
 * 站点公告（硬编码，不做编辑器）
 * ------------------------------------------------------------------
 * 为什么要一个版本号：
 * 「以后不再提示」是**按版本记的** —— 浏览器里存的是「我看过哪个版本」，
 * 而不是一个布尔值。所以只要把下面的 `version` 改一下，
 * 所有勾过「不再提示」的人都会**再看到一次**新公告。
 *
 * 以后随版本更新：改 `version` + `updatedAt` + 文案，就这三件事。
 * 不需要数据库、不需要后台界面。
 *
 * ⚠️ 两条硬规则（站长定的）：
 * 1. **每次会部署到服务器的改动，都要顺手更新这里** —— 改 `version`（用日期）、
 *    `updatedAt`、以及「最近更新」的内容。只改别处不改公告 = 漏了一步。
 * 2. 「最近更新」最多写**两条**（最新 + 上一条），而且**直接写内容**，
 *    不要加「本次：」「上次：」这类前缀。完整历史在 docs/CHANGELOG.md 里。
 */

import { SOURCE_DISCLAIMER } from "@/lib/music/sources"

/** 公告版本：改动它会让大家重新看到一次公告（建议用日期） */
export const ANNOUNCEMENT_VERSION = "2027-01-02"

/** localStorage 的键：只存"看过的版本号"一个字符串 */
export const ANNOUNCEMENT_STORAGE_KEY = "lankhub.announcement.seen"

export interface AnnouncementSection {
  title: string
  /** 一段正文 */
  body?: string
  /** 列表（用于"最近更新"这种） */
  list?: string[]
  /** 段末的跳转链接 */
  link?: { href: string; label: string }
}

export interface Announcement {
  version: string
  updatedAt: string
  title: string
  lead: string
  sections: AnnouncementSection[]
  contact: { email: string }
}

export const ANNOUNCEMENT: Announcement = {
  version: ANNOUNCEMENT_VERSION,
  updatedAt: "2027-01-02",
  title: "欢迎来到 lankHub",
  lead: "这是一个人的长期笔记：记录成长，也分享技术与生活。站点有较大改动时，这里会更新一次。",
  sections: [
    {
      title: "关于这里",
      body: "个人博客，写技术实践也写生活观察。文章按主题收进「合集」，音乐是私人歌单，简历与动态是顺带做的小页面。站内没有广告与付费内容，也不收集你的个人信息。",
    },
    {
      title: "免责说明",
      body: `文章均为个人观点与原创记录，引用会注明来源；音乐试听数据来自第三方免费线路（${SOURCE_DISCLAIMER}），一个取不到会换下一个。本站不存储、不制作、不传播音频文件，版权归原始版权方所有。若认为某处内容侵权，请用下方邮箱联系，核实后立即处理。`,
      link: { href: "/disclaimer", label: "阅读完整免责声明" },
    },
    {
      title: "最近更新",
      // 最多两条，直接写内容，不加「本次/上次」前缀（规则见文件顶部注释）
      list: [
        "「期末复习」新增机器人架构两篇笔记（工程力学基础、机械基础），文章也加上了数学公式渲染（KaTeX），推导和公式都能正常排版了",
        "安全加固一轮：邮箱验证不再能跳过验证码，验证码发送与登录加入更严格的限流与防账号枚举，并升级到 Next.js 16.5.3",
      ],
    },
  ],
  contact: { email: "lanknight@qq.com" },
}
