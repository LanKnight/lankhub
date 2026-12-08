/*
 * 校验文章里的所有 Mermaid 图能否真正渲染（用项目自带的 mermaid 12）。
 *
 * 做法：抽出 ```mermaid 块 → 生成一个只做渲染的临时页面 → 本地静态服务 →
 * 无头浏览器逐张渲染 → 打印成功/失败与错误信息。
 *
 * 用法：node scripts/check-mermaid.mjs <markdown 文件路径>
 */

import { spawn } from "node:child_process"
import { createServer } from "node:http"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

const mdPath = process.argv[2]
if (!mdPath) {
  console.error("用法：node scripts/check-mermaid.mjs <markdown>")
  process.exit(1)
}

const md = readFileSync(mdPath, "utf8")
const blocks = [...md.matchAll(/```mermaid\r?\n([\s\S]*?)```/g)].map((m) => m[1].trim())
if (!blocks.length) {
  console.log("没有 mermaid 代码块")
  process.exit(0)
}
console.log(`抽出 ${blocks.length} 张图，准备渲染校验`)

const dir = mkdtempSync(path.join(tmpdir(), "mermaid-check-"))
mkdirSync(path.join(dir, "vendor"), { recursive: true })
// mermaid 的 ESM 入口会相对 import ./chunks/*，必须整目录拷过去
cpSync("node_modules/mermaid/dist", path.join(dir, "vendor"), { recursive: true })

const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{background:#fff;margin:0}</style></head>
<body><div id="out"></div>
<script type="module">
import mermaid from "/vendor/mermaid.esm.min.mjs";
mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
const blocks = ${JSON.stringify(blocks)};
const results = [];
for (let i = 0; i < blocks.length; i++) {
  try {
    await mermaid.parse(blocks[i]);
    const { svg } = await mermaid.render("m" + i, blocks[i]);
    results.push({ i, ok: true, len: svg.length });
  } catch (e) {
    results.push({ i, ok: false, error: String((e && e.message) || e).slice(0, 400) });
  }
}
window.__results = results;
document.title = "done";
</script></body></html>`
writeFileSync(path.join(dir, "index.html"), html)

const server = createServer((req, res) => {
  const p = decodeURIComponent((req.url || "/").split("?")[0])
  const target = p === "/" ? path.join(dir, "index.html") : path.join(dir, p)
  try {
    const body = readFileSync(target)
    const type = target.endsWith(".mjs") ? "text/javascript" : target.endsWith(".html") ? "text/html" : "application/octet-stream"
    res.writeHead(200, { "Content-Type": type + "; charset=utf-8" })
    res.end(body)
  } catch {
    res.writeHead(404).end("not found")
  }
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const port = server.address().port

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
const DP = 9800 + Math.floor(Math.random() * 90)
const edge = spawn(
  EDGE,
  [
    "--headless=new",
    "--disable-gpu",
    `--remote-debugging-port=${DP}`,
    "--no-first-run",
    "--user-data-dir=" + mkdtempSync(path.join(tmpdir(), "edge-mmd-")),
    "--window-size=1200,900",
    "about:blank",
  ],
  { stdio: "ignore" }
)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  let wsUrl = null
  for (let i = 0; i < 80 && !wsUrl; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${DP}/json/list`)).json()
      wsUrl = list.find((t) => t.type === "page")?.webSocketDebuggerUrl ?? null
    } catch {
      /* 浏览器还没起来 */
    }
    if (!wsUrl) await sleep(200)
  }
  if (!wsUrl) throw new Error("连不上无头浏览器")

  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true })
    ws.addEventListener("error", reject, { once: true })
  })

  let seq = 0
  const pending = new Map()
  ws.addEventListener("message", (event) => {
    const data = JSON.parse(event.data)
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data)
      pending.delete(data.id)
    }
  })
  const send = (method, params = {}) =>
    new Promise((ok, bad) => {
      const id = ++seq
      const timer = setTimeout(() => {
        pending.delete(id)
        bad(new Error(`CDP 超时：${method}`))
      }, 30000)
      pending.set(id, (d) => {
        clearTimeout(timer)
        ok(d)
      })
      ws.send(JSON.stringify({ id, method, params }))
    })

  await send("Page.enable")
  await send("Runtime.enable")
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` })

  let results = null
  for (let i = 0; i < 60; i++) {
    await sleep(500)
    const r = await send("Runtime.evaluate", { expression: "window.__results || null", returnByValue: true })
    if (r.result?.result?.value) {
      results = r.result.result.value
      break
    }
  }
  ws.close()
  if (!results) throw new Error("渲染超时，未拿到结果")

  let bad = 0
  for (const r of results) {
    if (r.ok) console.log(`  图 ${r.i + 1}: ✓ 渲染成功（${r.len} 字节 SVG）`)
    else {
      bad++
      console.log(`  图 ${r.i + 1}: ✗ ${r.error}`)
    }
  }
  console.log(bad === 0 ? "\n全部通过" : `\n${bad} 张图有语法问题`)
  process.exitCode = bad === 0 ? 0 : 1
} finally {
  spawn("taskkill", ["/PID", String(edge.pid), "/T", "/F"], { stdio: "ignore" })
  server.close()
  rmSync(dir, { recursive: true, force: true })
}
