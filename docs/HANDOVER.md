# 交接文档 · lankHub

> 这是给**接手这个仓库的人（或下一个 AI 会话）**看的。目标是十分钟内知道：
> 这位站长怎么协作、环境有哪些坑、怎么验证、还剩什么没做。
> 部署细节在 [DEPLOY.md](./DEPLOY.md)，音乐模块在 [music/music-plan.md](./music/music-plan.md)。

---

## 0. 怎么和这位站长协作（先读这段）

**流程**

- **先探讨方案，等确认，再改代码。** 不要上来就动手；方案里要写清楚"改什么、为什么、代价"。
- **每次改动都要 commit + push**（一条提交一个主题），不要攒着。
- 交付时给一段**可复制的汇总**：两层缩进，`- 主题` / `    - 细节`，
  每个主题以 `- 已推送 GitHub（commit xxxxxxx）` 或 `- 本次无代码改动` 结尾，**块内不要用表格**。
- 需要他做选择时，必须用**选项形式**提问，且每个选项要解释"长什么样、代价是什么"，
  不要用术语糊弄。

**判断口径**

- **不要夸大**。做不到就说做不到；出错要承认，并给出根因，不要只说"已修复"。
- **不要擅自扩大范围**。发现顺手能改的地方，记下来问，别直接改。
- **删除类操作的确认强度按内容成本分**：
  - 文章：写起来费劲 → 删除要**手写标题**
  - 音乐 / 动态：内容少、易重建 → **点一下确认**即可

**和站点相关的硬规矩**

- 只要有**部署到服务器**的改动，就顺手更新公告（`src/lib/announcement.ts`）：
  「最近更新」最多两条、直接写内容、不加「本次/上次」前缀；同时更新 `version` 与 `updatedAt`。
- 任何新接口 / 新页面都必须**重新构建**才生效（`pm2 restart` 不会构建）。

---

## 1. 项目与技术栈（一句话版）

Next.js 16 App Router + React 19 + TS + Tailwind 4；SQLite + Prisma 7（better-sqlite3）；
Auth.js v5（密码 + 邮箱验证码，JWT）；TipTap 3 编辑器；PM2 + Nginx + Let's Encrypt 自托管。

---

## 2. 环境事实（照抄就能干活）

| 项 | 值 |
| --- | --- |
| 线上服务器 | `8.134.186.118`，应用目录 `/root/lankhub`，PM2 进程名 `next-app` |
| 数据库 | SQLite `dev.db`（服务器与本机各一份），查询用 `sqlite3 -separator ' \| '` |
| 服务器规格 | 2 核 / 3.5G 内存 / 40G 磁盘，跑 next-app + nginx |
| SSH 私钥 | `~/.ssh/lankhub-personal`（运维 MCP 用的是**另一把受限密钥**，只能跑固定动作，读不到 AUTH_SECRET） |
| 本机代理 | `http://127.0.0.1:7897`。访问 GitHub / npm **必须走代理**，直连会 `Connection was reset` |
| 生产登录态 | 用 `.env.local` 的 `AUTH_SECRET` 现签 `__Secure-authjs.session-token`（名字与 salt 都要带 `__Secure-` 前缀） |
| 本机端口 | 3000 已被 next 占用（`next start -H 127.0.0.1`），起别的服务要换端口 |
| 字体/图片 | 图片上传前必须压缩；反向代理请求体上限约 1MB |

## 3. 踩过的坑（一条一句，别再踩）

1. **构建直接覆盖正在服务的 `.next`** → 构建的几十秒里线上 `ChunkLoadError`。
   已改成原子构建（`.next-new` → 停服 → 换名 → 重启），见 `scripts/deploy-build.sh`。
2. **`next build` 会改写 `tsconfig.json`** → 工作区变脏，部署守卫拒绝下一次部署。
   构建脚本里会 `git checkout -- tsconfig.json` 还原。
3. **`git checkout -- a b` 有未跟踪路径时整体失败**（再配 `|| true` 就静默失效）。
   要还原的文件必须分开写。
4. **PowerShell 会吃掉引号、把中文搞成乱码**。改文件用编辑器工具；
   要跑远端脚本就 base64 传：`ssh ... "echo '<b64>' | base64 -d | bash"`。
5. **SSH 前台跑长命令会被 SIGHUP 杀掉**（`npm install` 就这么断过）。
   用 `setsid nohup ... > /tmp/x.log 2>&1 < /dev/null &`，再单独轮询日志。
6. **端口冲突很隐蔽**：3000 上起别的服务，`curl` 到的是站点自己（返回 HTML 而不是 JSON）。
7. **`prisma db push` 不更新客户端** → 必须再 `prisma generate`，否则报字段不存在的校验错。
8. **断言别用 `body.textContent`**：Next 的 RSC payload 在 inline script 里，会误判。
   断表格行、断具体元素。
9. **图片超过约 1MB 传不上去**（nginx 限制）→ 上传前压缩，`src/lib/image-compress.ts`。
10. **`Article.updatedAt` 会被浏览量自增刷新**（Prisma `@updatedAt` 的行为），
    所以"最近改稿时间"用单独的 `editedAt`，只在内容/发布状态变化时写。
11. **新增路由/接口必须重新构建**：`pm2 restart` 只重启进程，`.next` 里没有新路由。
    症状是请求落到 Auth.js 的 catch-all 上返回 `400 Bad request`，很像鉴权失败。
12. **第三方音乐接口的教训**：QQ（Tang）长期不可达已删除；自建酷狗在机房 IP 上
    被 SSA 二次验证拦死。现在只剩 GD + Meting 两条线路，详见 `music/music-plan.md`。
13. **对外服务都有自限流**（GD 45 次 / 5 分钟等）。压测或批量操作要按这个节奏来，
    否则会把配额打光、整站一段时间放不出声音。

---

## 4. 怎么验证（别靠"看起来对"）

- 起本地服务：`npx --no-install next start -p <随机端口>`，
  用无头 Edge + CDP 打开页面，**断言数据库行 / 表格文本**，而不是 `body.textContent`
  （Next 的 RSC payload 在 inline script 里，会误判）。
- 所有 CDP 调用都要有**硬超时**（`Promise.race`），否则脚本会挂死。
- 已经有现成脚本可参考：`scripts/ui-*.mjs`（登录态伪造、上传、删除确认等）。
- 需要登录态的验收：用 `.env.local` 的 `AUTH_SECRET` 现签一个
  `__Secure-authjs.session-token`（生产必须带 `__Secure-` 前缀与同名 salt）。

---

## 5. 部署

**日常一律用 `npm run deploy`（本机构建 + 上传产物，服务器零构建）。**
它会在本机 build、打包 `.next`（约 70MB）、上传、校验 sha256、原子换名、
重启、健康检查，失败自动回滚。详见 [DEPLOY.md](./DEPLOY.md)。

为什么会变成这样：2026-12-08 在 2 核 3.5G 的服务器上直接 `next build`
（three.js + 四个中文字体包）→ 内存/CPU 打满、交换抖动 → 站点与 SSH 一起
假死约 30 分钟，只能重启。机器已加 2G swap，但那只缓冲，不改方案。

应急手段（尽量别用）：`npm run update` = 备份 → git pull → npm ci → db migrate →
构建 → 重启；MCP 的 `ops_deploy` 走的也是这条。它仍会把产物先建到 `.next-new`，
成功才停服换名 —— 但构建本身就可能把整机拖垮。

**重启后的三件事**：`pm2 list` 是否为空（空则 `pm2 resurrect`）、
`.next-new` 是否是半截（无 `BUILD_ID` 就删）、`swapon --show` 是否有 swap。
开机自启已配好（`pm2-root: enabled`），但历史证明它曾经缺失，值得复查。

---

## 6. 待办与已知问题

| 项 | 状态 |
| --- | --- |
| 音乐源 | 只剩 GD（网易云）+ Meting 兜底，都是第三方公共接口；两个同时挂就全站静音 |
| `SongManager.tsx` | 约 780 行，还能再拆（行渲染、录入表单），目前够用 |
| README 截图 | 手动截取，UI 大改后需要重拍（`docs/screenshots/*.webp`） |
| 变更记录 | 已不再维护手写历史，历史看 `git log` |
| QQ 音乐（Tang） | 已彻底移除（长期不可达）；酷狗自建也被风控拦死，见 music-plan 第 10/11 节 |

---

## 7. 关键路径速查

```
src/app/blog/                      文章列表与详情（列表显示 updatedAt→editedAt）
src/app/music/                     清弦页面与免责声明
src/app/admin/music/               歌单管理（SongManager / MatchPanel / BatchActionBar）
src/lib/music/                     音源编排（sources/registry/resolve/lyrics/probe/health）
src/lib/announcement.ts            公告（版本号 + 最近更新两条）
prisma/schema.prisma               数据模型
scripts/deploy-build.sh            原子构建（部署用）
scripts/publish-article.mjs        本地 Markdown 一键发布
```

---

## 8. 墨境（三维展馆）

首页 `/` 是从独立项目移植进来的 Three.js 展馆，原项目（`testDemo/miniUITest/museum`）已删除，
现在只有这一份代码。

**结构**

```
src/museum/                场景与交互，纯 JS（不含 React）
  main.js                  启动、主循环、导览（import 即 boot）
  core/                    renderer / player / input / lights / audio / text / theme / water
  world/                   平面规划、展厅、展品摆位、8 个 room 模块
  ui/ui.js                 HUD 交互（面板、地图、字幕）
  hud.js                   原 index.html 的 <body> 骨架（由脚本从 index.source.html 提取）
  museum.css               作用域版样式（由 scripts/museum-scope-css.mjs 生成）
  museum-shell.css         与站点外壳衔接的少量覆盖（顶栏高度、隐藏页脚等）
  museum.config.json       展厅几何参数（plan.*），运行时只读
src/components/museum/MuseumStage.tsx   挂载 HUD + 动态 import main.js + 卸载时 dispose
src/app/page.tsx          博物馆（/）
src/app/home/page.tsx     站点首页（原山水首屏）
src/lib/museum/content.ts 展品清单生产器（Prisma 只读）
src/app/api/museum/content/route.ts   GET 清单，进程内缓存 60s
```

**数据同步（重要）**

- 清单是**运行时**从同一份 `dev.db` 生成的，不再有 `public/data/content.json`
  这种构建产物 —— 发文/发动态后自动进馆，不需要手工同步
- 展品图直接复用 `/api/images/*`，不生成缩图（服务器零额外压缩开销）
- 改了 `style.source.css` 要重新跑 `node scripts/museum-scope-css.mjs` 生成 `museum.css`

**集成时的三个坑（已处理）**

1. 原样式有 `:root / * / html, body / body.is-day`，直接引入会让站点滚动失效
   → 全部选择器加 `.museum-root` 前缀，主题类挂在 wrapper 上
2. 站点顶栏 z-50 高于博物馆 HUD 的 z-20，且高度 64px
   → `museum-shell.css` 把 HUD 顶行下移 4rem，并隐藏博物馆自带品牌块（顶栏 logo 承担品牌与切换）
3. 博物馆原本是整页 App，不需要卸载；移植后切页会卸载组件
   → `main.js` 导出 `disposeMuseum()`，`MuseumStage` 卸载时取消 RAF、移除监听

**验收方式**：无头 Edge 必须带 `--enable-unsafe-swiftshader`
（否则 WebGL 不可用，会只看到"加载失败"）。检查点：canvas 有尺寸、`veilHint` 变成"墨已研好"、
点「入馆」后 `#hud` 可见、`roomName` 是"序厅"、控制台无错误。


---

## 9. 上传文件回收与文章更新

**上传文件回收（2026-12-15 修）**：以前删除文章/动态/合集、替换封面、替换头像都只删数据库行，
磁盘上的图片留在 `data/uploads/images` 里没人管（线上抽查 65 个孤儿 / 19.4MB，其中 12 个就是
删除一篇文章留下的 11 张正文图 + 1 张封面）。

- 规则唯一：**当前数据库里还有没有人引用这个文件名**（`src/lib/upload-gc.ts`）
  - 引用来源：文章封面 + 正文 image 节点、合集封面、动态图片、简历头像、用户头像、相册、歌曲站内封面
  - 已接入：文章删除/更新、动态删除/更新、合集删除/更新、简历头像替换、用户删除
  - 只删 `data/uploads/images` 与 `public/images/uploads` 里的图片；只认纯文件名，拒绝路径穿越
  - 回收是「删完库之后」异步执行；失败只记日志，不影响业务结果
- 一次性清理历史孤儿：`node scripts/gc-orphan-uploads.mjs`（只报告）/ `--apply`（真正删）
- 新加删除/替换入口时，记得同样调用 `deleteUploadsIfUnreferenced`

**更新文章**：`node scripts/publish-article.mjs --dir <目录> --update <slug|id>`
- 覆盖 title / summary / content / cover；默认**保留原 slug、原合集、原发布状态、原置顶**
- `--new-slug` 才按新标题换地址；`--collection <名称>` 才改合集；`--draft` 才转草稿
- 更新成功后旧图会按上面的规则自动回收；目录里没有 cover.* 时保留原封面

---

## 10. 安全加固（2026-12-30）

依据站长的安全评估，做了一轮认证、限流、上传与依赖加固（原评估文档已按站长要求删除）：

- **Next.js 16.4.3 → 16.5.3**（含 16.4.5 / 16.5.2 的安全补丁；React 保持 19.2.4，sharp 0.35.5 已达标）。
  以后升依赖：先看 Next 安全版本，再本机构建 + `npm run deploy`。
- **verify-email 不再跳过验证码**：无论账号是否存在/已验证，统一先走 `verifyCode("register")`；
  失败一律 `400 验证码错误或已失效`；只有码真的对才写 `emailVerifiedAt`。
  （旧实现：已认证邮箱传错码直接 `ok:true`；不存在邮箱返回 404 —— 可枚举。）
  注册时「该邮箱已注册」的明确提示**保留**（体验优先，这是站长的决定；verify-email 已统一）。
- **send-code 限流**：IP 10 次/10 分钟（内存）+ 每邮箱 5 次/小时（落库，`quota-email-hourly`）
  + 原 60s 冷却 / 每邮箱 10 次/天 / 每 IP 30 次/天 / 全站配额；429 带 `Retry-After` 头。
- **登录时序**：`auth.ts` 里账号不存在时也会对固定 `DUMMY_PASSWORD_HASH`（bcrypt cost 10）
  做一次 compare，避免用响应耗时枚举账号。
- **口令策略**：`src/lib/password-policy.ts`（前后端共用）—— 至少 10 位，且同时含字母与数字；
  只影响注册/改密/重置，旧密码登录不受影响。
- **上传**：`/api/upload` 在 magic bytes 之后再用 sharp 读真实宽高，拒绝单边 >12000px 或
  总像素 >5000 万的解压炸弹 / 解不开的图片。
- **robots**：不再 `Disallow /admin/ /api/`（等于点名），改由 `next.config.ts` 给
  `/admin/*`、`/api/*` 下发 `X-Robots-Tag: noindex, nofollow`。
- **图片优化**：`images.localPatterns` 只允许 `/api/images/**` 与历史 `/images/uploads/**`；
  禁 SVG、`contentDispositionType: "attachment"`、`maximumRedirects: 0`。
- 已核查无需改：Mermaid 已是 `securityLevel:'strict'` + 自写 SVG 消毒；音乐接口没有用户可控 URL
  入站（无 SSRF 面）；`/api/admin/*` 鉴权与验证码原子消费原本就正确；歌单公开是设计。
- 未做（待以后）：全站 CSP nonce 化、审计日志/告警、CI 依赖扫描、自助注销、主机层加固。

---

## 11. 数学公式与 SVG 笔记插图（2027-01-02）

给「期末复习」的机器人架构两篇笔记（含大量 LaTeX）加的支持：

- **KaTeX 数学公式**：依赖 `@tiptap/extension-mathematics@3.32.2` + `katex@0.18.11`
  - 发布脚本：MarkdownManager 加 `Mathematics` 扩展 → `$...$` 解析成 `inlineMath`、`$$...$$` 解析成 `blockMath` 节点（存进 TipTap JSON）
  - 前台：`src/lib/tiptap-render.tsx` 增加这两个节点 → `katex.renderToString`（`throwOnError:false` + 兜底原文）；
    `ArticleContent.tsx` import `katex/dist/katex.min.css`；`globals.css` 里 `.math-block` 允许横向滚动（宽公式）
  - 后台编辑器：`RichTextEditor.tsx` 也注册 `Mathematics`（否则打开/保存文章会把公式节点丢掉），同样 import katex css；
    `markdown-paste.ts` 的 `docToMarkdownSource` 支持 math 节点（选中含公式的段落点「整理」不丢公式）
  - 排查：`$...$` 被解析的前提是 CommonMark 的加粗规则之外单独有 math tokenizer —— 笔记里 $ 都是成对的，解析后 0 残留、KaTeX 0 错误
- **SVG 笔记插图**：`/api/upload` 只收 JPG/PNG/GIF/WebP，`scripts/publish-article.mjs` 的 `compressImage` 对 `.svg` 走
  `sharp(svg, { density: 288 })`（4×）→ 缩到 maxEdge(1600) → WebP；中文标注/箭头正常
- 构建注意：`next/font/google` 需要直连 fonts.googleapis.com；本机代理可能不通 → 构建/部署时清掉 `HTTP_PROXY/HTTPS_PROXY`（npm 安装仍可走 .npmrc 的 proxy）
