import fs from "node:fs"

/*
 * 把博物馆 index.html 里 <body> 的内容抽成 src/museum/hud.js。
 *
 * 为什么要保留原始 HTML 而不是改写成 JSX：
 * 博物馆的 HUD（载入遮罩、顶栏、地图、字幕、弹层）有上百个带 id/class 的元素，
 * main.js 与 ui.js 全靠 getElementById 操作它们。逐块改写成 JSX 只会引入
 * "标签结构没问题但 id 或层级变了" 这类难查的问题，收益仅是"看起来更 React"。
 *
 * 只做两件事：去掉 <script type="module">（由 MuseumStage 动态 import 启动）
 * 与 <noscript>（页面本身已说明）。
 *
 * 用法：node scripts/museum-extract-hud.mjs   （改完 index.source.html 后重跑）
 */

const html = fs.readFileSync("src/museum/index.source.html", "utf8")
const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
if (!bodyMatch) throw new Error("index.source.html 里找不到 <body>")

const hud = bodyMatch[1]
  .replace(/<script[\s\S]*?<\/script>/gi, "")
  .replace(/<noscript>[\s\S]*?<\/noscript>/gi, "")
  .trim()

fs.writeFileSync(
  "src/museum/hud.js",
  `// 本文件由 scripts/museum-extract-hud.mjs 从 index.source.html 生成，不要手改。
// 内容 = 博物馆 index.html 的 <body> 骨架（去掉 script / noscript），保持 1:1 是为了让
// main.js / ui.js 里所有的 getElementById 继续可用。

export const MUSEUM_HUD_HTML = ${JSON.stringify(hud)}

export default MUSEUM_HUD_HTML
`,
  "utf8"
)

console.log(`hud.js 已生成：${(hud.length / 1024).toFixed(1)} KB，包含 ${(hud.match(/\bid="/g) || []).length} 个 id`)
