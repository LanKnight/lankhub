#!/usr/bin/env node
/*
 * 从本机构建并部署到生产服务器（服务器**不做构建**）。
 *
 * 为什么不再在服务器上 build：
 * 2026-12-08 在 2 核 3.5G 的机器上跑 `next build`（three.js + 四个字体包），
 * 内存/CPU 打满 → 整机进入交换抖动 → nginx 与 sshd 都抢不到 CPU，
 * 站点和 SSH 一起假死约 30 分钟，最后靠重启才恢复。
 * 从那以后：构建固定在本机做，服务器只接收产物、换名、重启。
 *
 * 流程：
 *   1. 检查工作区干净 → 构建（本机）→ 校验 BUILD_ID
 *   2. 打包 .next（排除 cache/dev）→ 计算 sha256
 *   3. scp 上传 → 服务器校验 sha256 → 解到 .next-incoming
 *   4. 原子换名（.next → .next-old，新目录 → .next）→ pm2 restart
 *   5. 健康检查（本机 3000 连续 200）；失败自动回滚到 .next-old
 *   6. 成功则保留 .next-old（供下一次部署前清理），并删掉上传包
 *
 * 用法：
 *   npm run deploy              # 构建 + 上传 + 切换
 *   npm run deploy -- --skip-build   # 用现有 .next 直接上传（急用）
 *   npm run deploy -- --dry          # 只做本地打包与校验，不上传
 *
 * 环境变量（一般不用改）：
 *   LANKHUB_SSH       default root@8.134.186.118
 *   LANKHUB_SSH_KEY   default ~/.ssh/lankhub-personal
 *   LANKHUB_APP_DIR   default /root/lankhub
 */

import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const SSH_TARGET = process.env.LANKHUB_SSH || "root@8.134.186.118"
const SSH_KEY = process.env.LANKHUB_SSH_KEY || path.join(homedir(), ".ssh", "lankhub-personal")
const APP_DIR = process.env.LANKHUB_APP_DIR || "/root/lankhub"
const DEPLOY_DIR = path.join(ROOT, ".deploy")
const ARCHIVE = path.join(DEPLOY_DIR, "next.tar.gz")

const argv = process.argv.slice(2)
const SKIP_BUILD = argv.includes("--skip-build")
const DRY = argv.includes("--dry")

const t0 = Date.now()
const step = (n, msg) => console.log(`\n[${n}] ${msg}`)
const ok = (msg) => console.log(`    ✓ ${msg}`)
const bail = (msg) => {
  console.error(`\n✗ ${msg}`)
  process.exit(1)
}
const run = (cmd, args, opts = {}) => {
  // Windows 上 npm 是 .cmd 包装脚本：直接 spawnSync("npm") 拿不到进程（退出码 null），
  // 必须走 npm.cmd + shell（2026-12-15 第一次真实跑 --build 时踩到）
  const viaShell = process.platform === "win32" && cmd === "npm"
  const r = spawnSync(viaShell ? "npm.cmd" : cmd, args, {
    stdio: opts.quiet ? "pipe" : "inherit",
    cwd: ROOT,
    encoding: "utf8",
    shell: viaShell,
    ...opts,
  })
  if (r.status !== 0) {
    const detail = opts.quiet ? (r.stderr || r.stdout || "").trim().slice(-400) : ""
    bail(`${cmd} ${args.join(" ")} 失败（退出码 ${r.status}）${detail ? `\n${detail}` : ""}`)
  }
  return r
}
const ssh = (script, quiet = false) => {
  const b64 = Buffer.from(script, "utf8").toString("base64")
  return run("ssh", ["-i", SSH_KEY, "-o", "StrictHostKeyChecking=no", "-o", "ConnectTimeout=25", SSH_TARGET, `echo '${b64}' | base64 -d | bash`], { quiet })
}

/* ── 0. 前置检查 ─────────────────────────────────────────────── */
step(0, "前置检查")
if (!existsSync(SSH_KEY)) bail(`找不到 SSH 私钥：${SSH_KEY}`)
const dirty = run("git", ["status", "--porcelain"], { quiet: true }).stdout.trim()
if (dirty && !SKIP_BUILD) {
  bail(`工作区不干净，先提交再部署：\n${dirty.split("\n").slice(0, 8).join("\n")}`)
}
ok(`SSH 目标 ${SSH_TARGET}，应用目录 ${APP_DIR}`)

/* ── 1. 构建 ─────────────────────────────────────────────────── */
if (SKIP_BUILD) {
  step(1, "跳过构建（--skip-build）")
  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) bail("没有可用的 .next，先跑一次 npm run build")
} else {
  step(1, "本机构建（npm run build）")
  const t = Date.now()
  run("npm", ["run", "build"])
  ok(`构建完成，用时 ${Math.round((Date.now() - t) / 1000)}s`)
  // Next 的 build 会重排 tsconfig / next-env（部署脚本的老教训）
  spawnSync("git", ["checkout", "--", "tsconfig.json"], { cwd: ROOT })
  spawnSync("git", ["checkout", "--", "next-env.d.ts"], { cwd: ROOT })
}
const buildId = readFileSync(path.join(ROOT, ".next", "BUILD_ID"), "utf8").trim()
const head = run("git", ["log", "-1", "--format=%h %s"], { quiet: true }).stdout.trim()
ok(`BUILD_ID ${buildId}`)
ok(`HEAD ${head}`)

/* ── 2. 打包 ─────────────────────────────────────────────────── */
step(2, "打包 .next（排除 cache / dev）")
rmSync(DEPLOY_DIR, { recursive: true, force: true })
mkdirSync(DEPLOY_DIR, { recursive: true })
run("tar", ["-czf", ARCHIVE, "--exclude", "./cache", "--exclude", "./dev", "-C", path.join(ROOT, ".next"), "."])
const bytes = statSync(ARCHIVE).size
const sha = createHash("sha256").update(readFileSync(ARCHIVE)).digest("hex")
ok(`包 ${(bytes / 1024 / 1024).toFixed(0)}MB，sha256 ${sha.slice(0, 16)}…`)

if (DRY) {
  console.log(`\n--dry：未上传。包在 ${ARCHIVE}`)
  process.exit(0)
}

/* ── 3. 上传 ─────────────────────────────────────────────────── */
step(3, "上传到服务器")
const tUp = Date.now()
run("scp", ["-i", SSH_KEY, "-o", "StrictHostKeyChecking=no", "-o", "ConnectTimeout=25", ARCHIVE, `${SSH_TARGET}:${APP_DIR}/.deploy-next.tar.gz`])
ok(`上传完成，用时 ${Math.round((Date.now() - tUp) / 1000)}s`)

/* ── 4-5. 校验 + 原子换名 + 重启 + 健康检查（远端一次完成）──── */
step(4, "服务器校验、换名、重启")
const remote = `
set -u
cd ${APP_DIR}
EXPECT="${sha}"
ACTUAL=$(sha256sum .deploy-next.tar.gz | cut -d' ' -f1)
if [ "$EXPECT" != "$ACTUAL" ]; then echo "  ✗ 校验失败的包，中止"; exit 2; fi
echo "  ✓ 上传包 sha256 一致"

rm -rf .next-incoming && mkdir -p .next-incoming
tar -xzf .deploy-next.tar.gz -C .next-incoming || exit 3
if [ ! -f .next-incoming/BUILD_ID ]; then echo "  ✗ 包内没有 BUILD_ID，中止"; rm -rf .next-incoming; exit 3; fi
echo "  ✓ 解包完成，BUILD_ID=$(cat .next-incoming/BUILD_ID)"

# 上一轮的 .next-old 已无用（本次的失败回滚只需上一版）
rm -rf .next-old
mv .next .next-old
mv .next-incoming .next
echo "  ✓ 已换名"

pm2 restart next-app --update-env >/dev/null 2>&1
CODE=000
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 2
  CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 8 http://127.0.0.1:3000/ || echo 000)
  [ "$CODE" = "200" ] && break
done
if [ "$CODE" != "200" ]; then
  echo "  ✗ 新版本启动失败（HTTP $CODE），回滚"
  pm2 stop next-app >/dev/null 2>&1 || true
  rm -rf .next-failed && mv .next .next-failed
  mv .next-old .next
  pm2 restart next-app >/dev/null 2>&1 || pm2 start next-app >/dev/null 2>&1
  sleep 4
  echo "  已回滚，BUILD_ID=$(cat .next/BUILD_ID)"
  exit 4
fi
echo "  ✓ 本机 3000 返回 200"
rm -f .deploy-next.tar.gz
echo "  当前 BUILD_ID=$(cat .next/BUILD_ID)"
pm2 list 2>/dev/null | sed -n '4p'
`
const r = ssh(remote, true)
process.stdout.write(r.stdout)
if (r.status !== 0) {
  process.stderr.write(r.stderr || "")
  bail("远端部署失败（已自动回滚）")
}

/* ── 6. 汇总 ─────────────────────────────────────────────────── */
console.log(`\n[5] 完成，总用时 ${Math.round((Date.now() - t0) / 1000)}s`)
console.log(`    BUILD_ID ${buildId} · ${head}`)
console.log(`    服务器上保留 .next-old（上一次的产物），下次部署时自动清理`)
rmSync(ARCHIVE, { force: true })
