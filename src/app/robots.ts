import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"

/**
 * robots.txt
 *
 * 2026-12-30 安全加固（R-05）：不再用 `Disallow: /admin/`、`/api/`
 * 主动点名敏感路径（那相当于给探测者指路；robots.txt 也从来不是访问控制）。
 * 改为在 next.config.ts 里给 `/admin/*` 与 `/api/*` 下发
 * `X-Robots-Tag: noindex, nofollow` 响应头，让搜索引擎不收录 —— 这才是正确机制。
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
