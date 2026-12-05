import fs from "node:fs"

/*
 * 把博物馆原来的 style.css 加作用域，产出 museum.css。
 *
 * 为什么必须做：原样式是给「一个独立 HTML 页面」写的 —— 有 :root、*、
 * html, body、body.is-day 这类全局选择器，直接引进 Next 会污染整站
 * （最典型的是 body{overflow:hidden} 会让博客页滚不动）。
 *
 * 实现：两状态扫描。
 *   selectors 态：累积前导文本，遇到 { 时判断这是容器（@media）、
 *                 原样块（@keyframes/@font-face）还是普通规则；
 *                 普通规则只替换选择器，声明部分交给 verbatim 态逐字复制。
 *   verbatim 态：逐字复制，花括号计数，直到本块闭合。
 * 这样声明（含字符串里的逗号、括号）一律不会被误处理。
 *
 * 用法：node scripts/museum-scope-css.mjs
 */

const SRC = "src/museum/style.source.css"
const OUT = "src/museum/museum.css"
const SCOPE = ".museum-root"

const css = fs.readFileSync(SRC, "utf8")

/** 按顶层逗号切选择器，忽略括号内的逗号（:not(a, b)、:is(...)） */
function splitSelectors(prelude) {
  const out = []
  let depth = 0
  let buf = ""
  for (const ch of prelude) {
    if (ch === "(") depth++
    if (ch === ")") depth--
    if (ch === "," && depth === 0) {
      out.push(buf)
      buf = ""
    } else {
      buf += ch
    }
  }
  if (buf.trim()) out.push(buf)
  return out.map((s) => s.trim()).filter(Boolean)
}

function scopeSelector(sel) {
  if (sel.startsWith(SCOPE)) return sel
  if (sel === ":root") return SCOPE
  if (sel === "html" || sel === "body" || sel === "html, body") return SCOPE
  if (/^body(\.|$)/.test(sel)) return SCOPE + sel.slice(4)
  if (/^html:root/.test(sel)) return SCOPE
  if (/^\*$/.test(sel)) return `${SCOPE} *`
  return `${SCOPE} ${sel}`
}

const isRaw = (p) => /^@(keyframes|-webkit-keyframes|font-face|counter-style|property)\b/.test(p.trim())
const isContainer = (p) => /^@(media|supports|layer|container|document)\b/.test(p.trim())

let out = ""
let i = 0
let prelude = ""
/** 'verbatim' = 正在逐字复制一个块；'container' = @media 之类，内部仍是规则 */
const stack = []

while (i < css.length) {
  const ch = css[i]
  const mode = stack[stack.length - 1]

  if (mode === "verbatim") {
    if (ch === "{") {
      stack.push("verbatim")
    } else if (ch === "}") {
      stack.pop()
    }
    out += ch
    i++
    continue
  }

  // selectors / container 态
  if (ch === "/" && css[i + 1] === "*") {
    const end = css.indexOf("*/", i + 2)
    const chunk = end === -1 ? css.slice(i) : css.slice(i, end + 2)
    out += chunk
    i += chunk.length
    continue
  }

  if (ch === "{") {
    if (isRaw(prelude)) {
      out += prelude + "{"
      stack.push("verbatim")
    } else if (isContainer(prelude)) {
      out += prelude + "{"
      stack.push("container")
    } else {
      const lead = prelude.match(/^\s*/)[0]
      const body = prelude.slice(lead.length)
      out += lead + splitSelectors(body).map(scopeSelector).join(", ") + " {"
      stack.push("verbatim")
    }
    prelude = ""
    i++
    continue
  }

  if (ch === "}") {
    stack.pop()
    out += ch
    prelude = ""
    i++
    continue
  }

  prelude += ch
  i++
}

if (prelude.trim()) out += prelude

const header = `/*
 * 博物馆样式（由 scripts/museum-scope-css.mjs 从 style.source.css 生成，不要手改）。
 *
 * 所有选择器都限制在 .museum-root 之内，避免污染站点其它页面；
 * 唯一新增的规则是最上面这条 .museum-root 自身（原 html, body 的属性搬过来）。
 * 3D canvas 与 HUD 本身用 position: fixed 铺满视口，所以 wrapper 只需要承载变量。
 */

${SCOPE} {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--ink-950);
  color: var(--paper-200);
  font-family: var(--serif);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  overscroll-behavior: none;
}

`

fs.writeFileSync(OUT, header + out, "utf8")

const decls = (out.match(/^[ \t]+[a-z-]+:/gm) || []).length
const blocks = (out.match(/\{/g) || []).length
const leftovers = (out.match(/^(html|body|:root|\*)[^{]*\{/gm) || []).length
console.log(`museum.css 已生成：${(out.length / 1024).toFixed(1)} KB / ${blocks} 个块 / ${decls} 条声明`)
console.log(`残留全局选择器：${leftovers} 处`)
