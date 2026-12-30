import type { NextConfig } from "next";

// 相对路径：next.config 由 Next 自己加载，tsconfig 的 @/ 别名在这里不生效
import { MEDIA_HOSTS } from "./src/lib/music/sources";

const nextConfig: NextConfig = {
  /*
   * 图片优化配置收紧（2026-12-30 安全加固 R-06）：
   *  - 只允许优化站内上传图（/api/images/**）与历史遗留路径，其它本地路径一律拒绝；
   *    外链本来就不在 remotePatterns 里，会被拒。
   *  - 不允许 SVG（防脚本注入）；下载用 attachment（防嗅探）；不跟随跳转。
   * 注：恶意 TIFF / 极端宽高比 PNG 的 DoS 已在 Next 16.5.2+ 修复，本项已升到 16.5.3。
   */
  images: {
    localPatterns: [
      { pathname: "/api/images/**" },
      { pathname: "/images/uploads/**" },
    ],
    dangerouslyAllowSVG: false,
    contentDispositionType: "attachment",
    maximumRedirects: 0,
  },

  // better-sqlite3 是 C++ 原生模块，必须标记为外部包
  serverExternalPackages: ["better-sqlite3", "@prisma/adapter-better-sqlite3"],
  // 隐藏 X-Powered-By 头
  poweredByHeader: false,

  /*
   * 构建目录可切换（部署脚本 scripts/deploy-build.sh 用）。
   *
   * 部署时先构建到 .next-new，成功后才停服换名 —— 否则新产物会写进正在被旧进程
   * 使用的 .next，构建期间旧进程引用到的 chunk 被覆盖，线上就 ChunkLoadError。
   * 平时（本地开发、`next start`）不设这个变量，仍用默认的 .next。
   */
  distDir: process.env.NEXT_DIST_DIR || ".next",

  // 旧地址重定向
  async redirects() {
    return [
      {
        // 相册总览页已删除（没有进入渠道，且首页「兴趣爱好」已承担入口职责）。
        // 它曾被分类页的「返回相册总览」硬编码链接指向过，可能被搜索引擎收录，
        // 因此保留 308 永久重定向，避免旧链接和收藏变成 404。
        source: "/photos",
        destination: "/blog/moments",
        permanent: true,
      },
      {
        // 「清弦」原本是相册里的音乐分类，因为音乐照片太少，已改造成歌单页 /music。
        // 同样保留 308，避免旧链接、书签和搜索引擎里的记录变成 404。
        // 注意 `/photos` 那条是精确匹配、不会吃掉 `/photos/music`，所以这条是必要的。
        source: "/photos/music",
        destination: "/music",
        permanent: true,
      },
      {
        // 2026-11 改版：相册并入「动态」。分类页带着主题参数跳过去，
        // 老链接与搜索引擎里的收录都不会变成 404。
        source: "/photos/:category",
        destination: "/blog/moments?topic=:category",
        permanent: true,
      },
      {
        // 「拾章」并入动态：诗句现在是动态的一种类型（kind=poem）
        source: "/poems",
        destination: "/blog/moments?kind=poem",
        permanent: true,
      },
    ];
  },

  // 安全响应头
  async headers() {
    return [
      {
        // 所有 HTML 页面和 API 路由
        // 注意排除 admin：后台的 CSP 由 src/proxy.ts 下发（带 per-request nonce）。
        // 两处都下发会变成两个 CSP 头，浏览器按**交集**执行，容易产生难查的行为差异。
        source: "/((?!_next/static|_next/image|favicon.ico|admin).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          // 本站不需要任何浏览器硬件能力，全部关掉（减少被恶意页面借用/指纹识别的面）
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=()",
          },
          // CSP 基础策略（TipTap 依赖内联样式，需放开 style-src）
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              // 歌单的封面直连 CDN（/music 页面）：网易云、QQ 音乐
              `img-src 'self' data: blob: ${MEDIA_HOSTS.image.join(" ")}`,
              /*
               * 音频直连 CDN：<audio src> 不受同源策略约束，所以不需要服务器代理音频，
               * 也就不必让 ECS 承担全部音频流量。
               *
               * 现在音频来自多个源（见 src/lib/music-resolve.ts）：
               *  - 网易云 *.music.126.net（GD 取到的直链）
               *  - Meting 公共实例 api.injahow.cn（它直接回音频流）
               *  - QQ 音乐 *.stream.qqmusic.qq.com
               * 少放行哪一个，对应那条线路在浏览器里就会被 CSP 静默拦掉。
               *
               * JSON 接口仍然走自己的 /api/music/* 代理，所以 connect-src 保持 'self'。
               */
              `media-src 'self' ${MEDIA_HOSTS.media.join(" ")}`,
              "connect-src 'self'",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
      {
        // 图片 API 额外明确 nosniff（防止上传伪装文件被浏览器嗅探）
        source: "/api/images/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      /*
       * 2026-12-30（R-05）：后台与接口不收录。
       * 用响应头而不是 robots.txt 的 Disallow —— 后者等于主动点名路径，
       * 而且被 Disallow 的页面反而没法被爬虫看到 noindex。
       */
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
