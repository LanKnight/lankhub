import { Fragment, type ReactNode } from "react"

import CodeBlock from "@/components/blog/CodeBlock"
import MermaidDiagram from "@/components/blog/MermaidDiagram"

import { hastToReact } from "./hast-to-react"
import { lowlight } from "./highlight"
import { isMermaidLanguage } from "./mermaid"
import { isSafeUrl } from "./utils"
import katex from "katex"

/** TipTap 文档里实际会出现的节点 / 标记结构 */
interface TipTapMark {
  type?: string
  attrs?: Record<string, unknown>
}

interface TipTapNode {
  type?: string
  attrs?: Record<string, unknown>
  content?: TipTapNode[]
  marks?: TipTapMark[]
  text?: string
}

/**
 * 标记由内到外的包裹顺序。
 *
 * TipTap 按 marks 数组顺序渲染，而数组顺序取决于作者的操作先后；
 * 这里固定成一种顺序，保证同一段文本的 SSR 输出稳定可比。
 */
const MARK_ORDER = ["code", "bold", "italic", "strike", "underline", "link"]

const HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const

/**
 * 解析文章正文。
 *
 * ⚠️ 非 JSON 内容**不回退**为 HTML 渲染 —— 这是既有的存储型 XSS 防护，
 * 不能为了「兼容」而放宽。
 */
export function parseTiptapContent(content: string): TipTapNode {
  try {
    const parsed: unknown = JSON.parse(content)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as TipTapNode
    }
  } catch {
    // 落到下面的空文档
  }
  return { type: "doc", content: [] }
}

export interface TocItem {
  id: string
  level: number
  text: string
}

/**
 * 为正文里每个标题分配 id，并返回目录。
 *
 * 渲染与目录共用这一次遍历，所以「目录第 N 条」与「正文第 N 个标题」必然对得上，
 * 不会出现点了跳不到的情况。
 *
 * 编号直接写回解析出来的节点（attrs.id），而不是把编号表一层层传进渲染函数 ——
 * 后者要改动 renderNode / renderChildren 的一整串签名。文档树是本次调用新解析出的
 * 局部对象，改它不会影响其他请求（绝不能用模块级变量存，那会在并发请求间串号）。
 */
export function assignHeadingIds(doc: TipTapNode): TocItem[] {
  const items: TocItem[] = []
  const walk = (node: TipTapNode) => {
    if (node.type === "heading") {
      const id = `heading-${items.length + 1}`
      node.attrs = { ...(node.attrs ?? {}), id }
      items.push({ id, level: readHeadingLevel(node), text: collectText(node) })
    }
    for (const child of node.content ?? []) walk(child)
  }
  walk(doc)
  return items
}

/** 页面入口：直接从存储的 JSON 拿目录（会独立解析一次，几 KB 的 JSON 开销可忽略） */
export function extractOutline(content: string): TocItem[] {
  return assignHeadingIds(parseTiptapContent(content))
}

/**
 * 把存储的 TipTap JSON 渲染成 React 元素。
 *
 * 在服务端完成渲染，正文直接进入首屏 HTML —— 这是本次改造的核心收益：
 * TipTap / ProseMirror / highlight.js 全部不再进入前台客户端包。
 */
export function renderTiptapDocument(content: string): ReactNode {
  const doc = parseTiptapContent(content)
  // 先分配 id，renderHeading 会读 attrs.id
  assignHeadingIds(doc)
  return renderNode(doc, 0)
}

function renderChildren(node: TipTapNode): ReactNode[] {
  return (node.content ?? []).map((child, index) => renderNode(child, index))
}

function renderNode(node: TipTapNode, key: number): ReactNode {
  switch (node.type) {
    case "doc":
      return <Fragment key={key}>{renderChildren(node)}</Fragment>
    case "paragraph":
      return <p key={key}>{renderChildren(node)}</p>
    case "heading":
      return renderHeading(node, key)
    case "blockquote":
      return <blockquote key={key}>{renderChildren(node)}</blockquote>
    case "bulletList":
      return <ul key={key}>{renderChildren(node)}</ul>
    case "orderedList":
      return (
        <ol key={key} start={readOrderedListStart(node) ?? undefined}>
          {renderChildren(node)}
        </ol>
      )
    case "listItem":
      return <li key={key}>{renderChildren(node)}</li>
    case "codeBlock":
      return renderCodeBlock(node, key)
    /*
     * 表格：四层结构 table > tableRow > tableHeader/tableCell。
     *
     * 用 `<table>` + `<thead>/<tbody>` 而不是直接把行堆在 table 里：
     * Tailwind Typography 的 prose 规则是按标准结构写样式的
     * （表头底色、单元格边框），少了 thead 就套不到那些样式。
     *
     * 判断「这一行是不是表头行」靠单元格类型而不是行序号：
     * markdown 表格解析出来第一行就是 tableHeader，其余是 tableCell，
     * 按序号猜会在「没有表头的表格」上出错。
     */
    case "table":
      return renderTable(node, key)
    case "tableRow":
      // 行本身由 renderTable 负责分组，走到这里说明是异常结构，退化成普通行
      return <tr key={key}>{renderChildren(node)}</tr>
    case "tableHeader":
      return renderTableCell(node, key, true)
    case "tableCell":
      return renderTableCell(node, key, false)
    case "image":
      return renderImage(node, key)
    /*
     * 数学公式（@tiptap/extension-mathematics 解析出的节点）：
     *   inlineMath → 段落里的 $...$；blockMath → 独立成块的 $$...$$
     * 用 KaTeX 在服务端渲染成 HTML；公式是作者内容（与 Mermaid 同级信任），
     * katex 默认 trust:false，不会输出任意 HTML/链接。
     */
    case "inlineMath":
      return renderInlineMath(node, key)
    case "blockMath":
      return renderBlockMath(node, key)
    case "horizontalRule":
      return <hr key={key} />
    case "hardBreak":
      return <br key={key} />
    case "text":
      return renderText(node, key)
    default:
      return renderUnknown(node, key)
  }
}

function renderHeading(node: TipTapNode, key: number): ReactNode {
  const Tag = HEADING_TAGS[readHeadingLevel(node) - 1]
  // id 由 assignHeadingIds 统一分配。万一没走到那一步（例如将来有人单独调用
  // renderNode），就不输出 id —— 退化成「没有锚点」，而不是给出一个错的锚点
  const id = typeof node.attrs?.id === "string" ? node.attrs.id : undefined
  return (
    <Tag key={key} id={id}>
      {renderChildren(node)}
    </Tag>
  )
}

/** 编辑器只开放 1-3 级，但历史数据可能有更高层级，夹取到 1-6 防止越界 */
function readHeadingLevel(node: TipTapNode): number {
  const raw = node.attrs?.level
  const level = typeof raw === "number" ? Math.trunc(raw) : 1
  return level >= 1 && level <= 6 ? level : 1
}

/** orderedList 的 start 属性；等于 1 时省略，避免输出多余的 HTML 属性 */
function readOrderedListStart(node: TipTapNode): number | null {
  const start = toFiniteNumber(node.attrs?.start)
  if (start === null || start === 1) return null
  return Math.trunc(start)
}

function renderText(node: TipTapNode, key: number): ReactNode {
  let element: ReactNode = node.text ?? ""

  const marks = [...(node.marks ?? [])].sort(
    (a, b) => markRank(a.type) - markRank(b.type)
  )
  for (const mark of marks) {
    element = wrapMark(mark, element, key)
  }
  return element
}

function markRank(type: string | undefined): number {
  const index = MARK_ORDER.indexOf(type ?? "")
  return index === -1 ? MARK_ORDER.length : index
}

function wrapMark(mark: TipTapMark, children: ReactNode, key: number): ReactNode {
  switch (mark.type) {
    case "bold":
      return <strong key={key}>{children}</strong>
    case "italic":
      return <em key={key}>{children}</em>
    case "strike":
      return <s key={key}>{children}</s>
    case "underline":
      return <u key={key}>{children}</u>
    case "code":
      return <code key={key}>{children}</code>
    case "link": {
      const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : ""
      if (!isSafeUrl(href)) {
        // javascript: / data: 之类的协议只保留文本，不输出 <a>
        return children
      }
      return (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      )
    }
    default:
      return children
  }
}

function renderImage(node: TipTapNode, key: number): ReactNode {
  const src = typeof node.attrs?.src === "string" ? node.attrs.src : ""
  if (!isSafeUrl(src)) return null

  const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : ""
  const title =
    typeof node.attrs?.title === "string" ? node.attrs.title : undefined

  return (
    // 正文图片是本站上传资源，由 /api/images/[filename] 流式返回。
    // 不用 next/image 是为了不改动现有图片接口与布局行为（与改造前 TipTap 的 <img> 一致）。
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={key}
      src={src}
      alt={alt}
      title={title}
      width={readImageDimension(node.attrs?.width)}
      height={readImageDimension(node.attrs?.height)}
    />
  )
}

function readImageDimension(value: unknown): number | undefined {
  const size = toFiniteNumber(value)
  return size !== null && size > 0 ? Math.trunc(size) : undefined
}

/**
 * 表格渲染。
 *
 * 把行按单元格类型分成表头组与表体组，再包成 `<thead>` / `<tbody>`：
 * Tailwind Typography 的 prose 规则按标准结构写样式，缺了分组就套不上。
 *
 * 没有表头的表格（全是 tableCell）只输出 `<tbody>`，不要造一个空的 `<thead>` ——
 * 空 thead 会让表格顶部凭空多出一条边框。
 */
function renderTable(node: TipTapNode, key: number): ReactNode {
  const rows = node.content ?? []
  const headerRows = rows.filter((row) => rowHasHeaderCell(row))
  const bodyRows = rows.filter((row) => !rowHasHeaderCell(row))

  return (
    <div key={key} className="table-wrapper">
      <table>
        {headerRows.length > 0 && (
          <thead>{headerRows.map((row, i) => renderNode(row, i))}</thead>
        )}
        {bodyRows.length > 0 && (
          <tbody>{bodyRows.map((row, i) => renderNode(row, i))}</tbody>
        )}
      </table>
    </div>
  )
}

function rowHasHeaderCell(row: TipTapNode): boolean {
  return (row.content ?? []).some((cell) => cell.type === "tableHeader")
}

function renderTableCell(
  node: TipTapNode,
  key: number,
  isHeader: boolean
): ReactNode {
  const Tag = isHeader ? "th" : "td"
  const colSpan = readSpan(node.attrs?.colspan)
  const rowSpan = readSpan(node.attrs?.rowspan)
  const align = readCellAlign(node.attrs?.align)

  return (
    <Tag
      key={key}
      colSpan={colSpan}
      rowSpan={rowSpan}
      // 用 style 而不是 align 属性：align 在 HTML5 已废弃，浏览器仍支持但不可靠
      style={align ? { textAlign: align } : undefined}
    >
      {renderChildren(node)}
    </Tag>
  )
}

/** markdown 表格的 `:---:` 对齐方式，解析后落在单元格的 align 属性上 */
function readCellAlign(value: unknown): "left" | "center" | "right" | undefined {
  return value === "left" || value === "center" || value === "right"
    ? value
    : undefined
}

/** 合并单元格的跨度；1 是默认值，省略以免输出多余属性 */
function readSpan(value: unknown): number | undefined {
  const span = toFiniteNumber(value)
  return span !== null && span > 1 ? Math.trunc(span) : undefined
}

function renderCodeBlock(node: TipTapNode, key: number): ReactNode {
  const code = collectText(node)
  const language =
    typeof node.attrs?.language === "string" ? node.attrs.language : ""

  /*
   * mermaid 不当代码块渲染：交给客户端组件画成图。
   * 「整理 Markdown」解析围栏时就已经把语言存进 attrs.language，所以这里只需分流。
   * 渲染失败会降级成「错误提示 + 源码」，见 MermaidDiagram。
   */
  if (isMermaidLanguage(language)) {
    return <MermaidDiagram key={key} source={code} />
  }

  return (
    <CodeBlock key={key} code={code} language={language}>
      {highlightCode(code, language)}
    </CodeBlock>
  )
}

/** 提取节点纯文本（代码块内容都是文本子节点） */
function collectText(node: TipTapNode): string {
  if (typeof node.text === "string") return node.text
  return (node.content ?? []).map(collectText).join("")
}

/**
 * 服务端语法高亮。
 *
 * `lowlight.highlight()` 遇到未注册语言会直接抛异常，所以必须先 `registered()` 守卫，
 * 否则作者写一个未知语言标签就能让整篇文章 500。
 * `registered()` 会解析别名，js→javascript、sh→bash、yml→yaml 都能正确命中。
 */
function highlightCode(code: string, language: string): ReactNode {
  if (!language || !lowlight.registered(language)) {
    return code
  }
  try {
    return hastToReact(lowlight.highlight(language, code), 0)
  } catch {
    // 语法定义存在但解析失败：降级成纯文本，不影响正文其余部分
    return code
  }
}

function readLatex(node: TipTapNode): string {
  return typeof node.attrs?.latex === "string" ? node.attrs.latex : ""
}

function renderInlineMath(node: TipTapNode, key: number): ReactNode {
  const latex = readLatex(node)
  if (!latex) return null
  let html: string
  try {
    html = katex.renderToString(latex, {
      displayMode: false,
      throwOnError: false,
      strict: "ignore",
    })
  } catch {
    // 兜底：KaTeX 意外抛错时显示原始 LaTeX，而不是让整篇文章崩掉
    return <code key={key}>{latex}</code>
  }
  return <span key={key} className="math-inline" dangerouslySetInnerHTML={{ __html: html }} />
}

function renderBlockMath(node: TipTapNode, key: number): ReactNode {
  const latex = readLatex(node)
  if (!latex) return null
  let html: string
  try {
    html = katex.renderToString(latex, {
      displayMode: true,
      throwOnError: false,
      strict: "ignore",
    })
  } catch {
    return (
      <pre key={key} className="math-block-fallback">
        <code>{latex}</code>
      </pre>
    )
  }
  return <div key={key} className="math-block" dangerouslySetInnerHTML={{ __html: html }} />
}

/** 未知节点：只渲染子节点，保证不崩溃、也不丢内容 */
function renderUnknown(node: TipTapNode, key: number): ReactNode {
  if (process.env.NODE_ENV !== "production") {
    console.warn(`[tiptap-render] 未处理的节点类型: ${String(node.type)}`)
  }
  return <Fragment key={key}>{renderChildren(node)}</Fragment>
}

function toFiniteNumber(value: unknown): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : Number.NaN
  return Number.isFinite(parsed) ? parsed : null
}
