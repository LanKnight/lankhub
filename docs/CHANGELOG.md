# 变更记录 · lankHub

> **本项目不再维护手写历史。**
> 早期有两份共两千多行的逐版本记录与逐轮开发叙事（含大量"当时怎么想"的过程），
> 已在 2026-12 整理时移除 —— 它们的信息密度远低于 `git log`，且很快过时。
>
> 查历史：`git log --oneline`、`git log --author=... --since=...`，或直接看 GitHub 的 Commits。

---

## 什么时候写「变更」

不需要写。**commit message 就是变更记录**，写清楚"做了什么 + 为什么"即可。

下面两种情况例外，需要额外落文件：

1. **破坏性变更**（要手动执行命令、数据要迁移、旧接口不兼容）
   → 写进 commit message 的正文，并在 `docs/DEPLOY.md` 补一节操作步骤。
2. **对外规则变了**（例如删除要确认、权限位调整、公告口径）
   → 更新 `docs/HANDOVER.md` 的对应段落，或 `src/lib/announcement.ts`。

## 怎么写

- 一条提交只做一件事，标题用 `feat(范围):` / `fix(范围):` / `docs:` / `refactor(范围):`。
- 正文写**根因**，不要只写"修复 bug"：三个月后只有"为什么"还有价值。
- 同一主题的多步改动可以分多次提交，但每次都要能独立构建通过。

## 每次上线必须同时做的事

1. `src/lib/announcement.ts`：`ANNOUNCEMENT_VERSION`、`updatedAt`、
   「最近更新」最多两条且直接写内容（不要加"本次/上次"）。
2. 部署（`npm run update`），确认 `ls -l .next/BUILD_ID` 是新的。
3. 线上抽查至少一个真实页面 + 一个真实接口。
