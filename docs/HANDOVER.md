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

## 2. 环境与本机的坑（能省几小时）

1. **PowerShell 会吃掉引号、也会把中文搞成乱码**。
   写文件用编辑器工具或 `node -e`；需要跑远端脚本时用 **base64 传脚本**：
   ```bash
   ssh ... "echo '<base64>' | base64 -d | bash"
   ```
2. **长时间的远端命令不要挂在前台**：SSH 断开会把远端进程带走。
   用 `setsid nohup ... > /tmp/x.log 2>&1 < /dev/null &`，再单独轮询日志。
3. **端口 3000 被 next-app 占着**（`next start -H 127.0.0.1` 默认 3000）。
   起其它服务（如曾经试过的酷狗 API）要换端口，否则 curl 到的是站点自己。
4. **部署守卫要求工作区干净**：`next build` 会重排 `tsconfig.json`，
   所以构建脚本里会 `git checkout -- tsconfig.json`，否则下一次部署会被拒绝。
5. **`prisma db push` 不会更新客户端**：改完 schema 必须 `prisma generate`。

---

## 3. 怎么验证（别靠"看起来对"）

- 起本地服务：`npx --no-install next start -p <随机端口>`，
  用无头 Edge + CDP 打开页面，**断言数据库行 / 表格文本**，而不是 `body.textContent`
  （Next 的 RSC payload 在 inline script 里，会误判）。
- 所有 CDP 调用都要有**硬超时**（`Promise.race`），否则脚本会挂死。
- 已经有现成脚本可参考：`scripts/ui-*.mjs`（登录态伪造、上传、删除确认等）。
- 需要登录态的验收：用 `.env.local` 的 `AUTH_SECRET` 现签一个
  `__Secure-authjs.session-token`（生产必须带 `__Secure-` 前缀与同名 salt）。

---

## 4. 部署

`npm run update` = 备份 → git pull → npm ci → db migrate → **原子构建** → 重启。

构建脚本会把产物先放到 `.next-new`，成功后才停服换名 ——
**不要改回"直接 build 正在服务的 .next"**，那会在构建的几十秒里让线上
`ChunkLoadError`（2026-11-22 真实事故）。

细节见 [DEPLOY.md](./DEPLOY.md)。

---

## 5. 待办与已知问题

| 项 | 状态 |
| --- | --- |
| 音乐源 | 只剩 GD（网易云）+ Meting 兜底，都是第三方公共接口；两个同时挂就全站静音 |
| `SongManager.tsx` | 约 780 行，还能再拆（行渲染、录入表单），目前够用 |
| README 截图 | 手动截取，UI 大改后需要重拍（`docs/screenshots/*.webp`） |
| 变更记录 | 已不再维护手写历史，历史看 `git log` |
| QQ 音乐（Tang） | 已彻底移除（长期不可达）；酷狗自建也被风控拦死，见 music-plan 第 10/11 节 |

---

## 6. 关键路径速查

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
