<div align="center">

# lankHub

**一个人的长期笔记：写作、阅读、试听。**

黑白水墨风格的个人博客，Next.js 16 全栈实现，单仓部署。

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![License](https://img.shields.io/badge/License-MIT-green)](./LICENSE)

**简体中文** · [English](./README.en.md)

</div>

![墨境：三维展厅](docs/screenshots/museum.webp)

## 这是什么

一个可以真正用起来的个人站点：写文章、收进合集、给读者评论、维护一份在线简历，
再挂一个能在线试听的歌单（叫「清弦」）。样式是黑白水墨，没有广告、没有付费内容。

**首页是一座可以走动的三维美术馆（墨境）**：文章、诗卷、相册与动态被摆进展厅里，
用 WASD 行走、鼠标环顾、点击展品阅读；点左上角的 lankHub 可以在展馆与站点首页之间切换。

线上地址：<https://www.lankhub.xyz>

## 功能

**写作**

- TipTap 富文本编辑器：草稿 / 发布、封面、摘要、合集归类
- 代码块：37 种语言语法高亮、一键复制；**正文与高亮全部服务端渲染**，不向前台下发编辑器
- 粘贴 Markdown 自动整理；多行选中一键包成单个代码块
- 本地写 md 一键发布：压缩图片、上传、按合集入库（`npm run publish:article`，同时提供 MCP 工具）

**阅读**

- 首页水墨山川场景（雪 / 月 / 落印 / 鸟 / 灯火分层渲染，尊重 `prefers-reduced-motion`）
- 文章列表显示**最近一次改稿时间**（不是发布时间）
- 嵌套评论；动态（瀑布流图片墙）；在线简历与打印视图
- 全站 SEO：sitemap、robots、OpenGraph 动态卡片

**试听（清弦）**

- 按歌手分组的卡片墙，底部播放条、沉浸式全屏、歌词滚动与中文译文
- 播放地址由服务端解析并**逐个候选探活**，一个源失败自动换下一个
- 后台支持搜索添加、批量自动匹配、批量删除 / 解绑 / 设推荐 / 刷新歌词

**后台**

- 仪表盘、文章、合集、评论、用户与权限（文章 / 动态两个内容权限位）
- 简历、动态、歌单管理
- 破坏性操作有确认：文章删除需手写标题，音乐与动态点一下确认

**展厅（墨境）**

- 三维展馆：Three.js 场景，8 个展厅（序厅 / 画廊 / 沙龙 / 诗卷 / 档案 / 时光廊 / 结局…）
- 展品数据**运行时**从同一份数据库生成（/api/museum/content），发新内容后自动出现在馆里
- 展品图直接复用站内上传图，不额外生成衍生图（服务器零额外开销）
- 布局、地图导览、自动导览、环境音，全部在 src/museum/ 里，与站点风格共用一套水墨语汇

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 16（App Router，Turbopack）+ React 19 + TypeScript 5 |
| 样式 | Tailwind CSS 4，思源宋体 + Geist |
| 数据 | SQLite + Prisma 7 + better-sqlite3 |
| 认证 | Auth.js v5（密码 + 邮箱验证码，JWT session） |
| 编辑 | TipTap 3（含代码高亮、Mermaid 图表、图片上传压缩） |
| 三维 | Three.js 0.187（首页「墨境」展馆，客户端动态加载） |
| 邮件 | Resend HTTP API（直调，不引 SDK） |
| 部署 | PM2 + Nginx + Let's Encrypt |

## 快速开始

```bash
git clone https://github.com/LanKnight/lankhub.git
cd lankhub
npm install            # 会顺带生成 Prisma 客户端
cp .env.example .env   # 填 AUTH_SECRET / 站点地址等
npm run setup          # 建表 + 种子数据（站长账号）
npm run dev            # http://localhost:3000
```

只填 `DATABASE_URL` 与 `AUTH_SECRET` 就能跑起来；邮件与音乐是可选能力，
没配也能正常使用（邮件功能会自动关闭）。

## 截图

**文章页**：服务端渲染的正文、代码块高亮、自动生成的侧边目录

![文章页](docs/screenshots/article.webp)

**清弦**：按歌手分组的卡片墙，封面与首数一目了然

![清弦歌单](docs/screenshots/music.webp)

**站点首页（/home）**：点顶栏 lankHub 从展厅回到这里

![站点首页](docs/screenshots/site-home.webp)

## 目录结构

```
src/
├── app/            # 页面与 API（app/blog、app/music、app/admin、app/api）
├── museum/         # 墨境展馆：场景 / 展厅 / 交互 / 样式（Three.js，独立于 React 渲染）
├── components/     # 组件（editor / blog / music / layout …）
├── lib/            # 工具与领域逻辑（music/ 为播放解析与音源编排）
└── generated/      # Prisma 客户端（不入库）
prisma/             # schema + seed + 数据维护脚本
scripts/            # 部署、备份、发布文章、UI 验收脚本
docs/               # 部署指南、交接文档、音乐模块说明、文章素材
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发服务器 |
| `npm run build` | 生产构建 |
| `npm run setup` | 初始化数据库（建表 + 种子） |
| `npm run update` | 服务器一键部署（备份 → 拉取 → 构建 → 切换） |
| `npm run backup` / `restore` | 备份 / 恢复数据库与上传目录 |
| `npm run publish:article` | 把本地一篇 Markdown 文章发布到站点（`--update <slug>` 原地更新，保留原地址） |
| `npm run db:push` / `db:generate` | 同步 Schema / 重新生成客户端 |

完整命令见上表；环境变量见下一节；服务器部署见 [docs/DEPLOY.md](docs/DEPLOY.md)。

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | ✅ | SQLite 路径，如 `file:./dev.db` |
| `AUTH_SECRET` | ✅ | 会话密钥，`openssl rand -base64 32` |
| `NEXTAUTH_URL` | ✅ | 站点地址，Auth.js 用 |
| `NEXT_PUBLIC_SITE_URL` | ✅ | 公开地址，sitemap / robots 用 |
| `EMAIL_ENABLED` | — | 邮件总开关，`false` 时关闭验证码功能（密码登录不受影响） |
| `RESEND_API_KEY` / `EMAIL_FROM` | — | 不填则邮件不可用，其余功能正常 |

> 变量写在项目根的 `.env`：Next.js 原生加载它。放在 `/etc/profile.d/` 对 PM2 无效。

## 部署

自托管 Linux 的完整步骤（环境要求、PM2、Nginx 反代与限流、HTTPS、验收方法）见
**[docs/DEPLOY.md](docs/DEPLOY.md)**。

要点：`npm run update` 会先构建到 `.next-new`，成功后才停服换名再重启 ——
避免"构建中覆盖正在服务的产物"导致 `ChunkLoadError`。

## 免责声明

- 本项目是**个人非盈利技术演示**，不提供付费服务、不投放广告。
- 文章与评论仅代表作者个人观点；引用均已注明来源。
- 音乐试听的数据来自第三方公开接口，**本站不存储、不制作、不传播音频文件**，
  版权归原始版权方所有；播放地址由浏览器直连第三方 CDN。
- 邮件验证码由第三方 Resend 发送。
- 站点上线时会在 `/disclaimer` 与页脚展示完整声明；部署者需自行承担合规责任。

## License

[MIT](./LICENSE) © 2026 LanKnight
