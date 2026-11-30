"use client"

import type { Editor } from "@tiptap/react"
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  List,
  ListOrdered,
  Quote,
  Undo,
  Redo,
  Image as ImageIcon,
  Link,
  Heading1,
  Heading2,
  Heading3,
  Pilcrow,
  SquareCode,
  Wand2,
  Workflow,
} from "lucide-react"

/** 「插入图表」用的起步模板：最能说明写法的那一种 */
const MERMAID_TEMPLATE = `flowchart TD
  A[开始] --> B{判断条件}
  B -->|是| C[执行分支]
  B -->|否| D[结束]`

interface EditorToolbarProps {
  editor: Editor
  onAddImage: () => void
  onAddLink: () => void
  onConvertMarkdown: () => void
}

/**
 * 工具栏按钮。
 *
 * 必须定义在组件外部：写在 EditorToolbar 内部的话，每次渲染都会产生一个新的
 * 组件类型，React 会当成不同组件而卸载重建整排按钮 —— 而工具栏每次击键都会
 * 重渲染（isActive 变了），等于打一个字就重建十几个 DOM 节点。
 */
function ToolButton({
  onClick,
  active = false,
  disabled = false,
  children,
  title,
}: {
  onClick: () => void
  active?: boolean
  disabled?: boolean
  children: React.ReactNode
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      className={`p-1.5 rounded transition-colors ${
        disabled
          ? "text-gray-300 cursor-not-allowed"
          : active
            ? "text-accent bg-accent/10"
            : "text-gray-600 hover:bg-gray-100"
      }`}
    >
      {children}
    </button>
  )
}

export default function EditorToolbar({
  editor,
  onAddImage,
  onAddLink,
  onConvertMarkdown,
}: EditorToolbarProps) {
  return (
    /*
     * 工具栏吸顶：长文滚动时停在导航栏下方，随时可点。
     *
     * top-16：导航栏高度是 h-16（4rem），正好贴在它下面。
     * z-20：低于导航栏的 z-50，不会盖住导航栏。
     * 底色必须不透明：原先的 bg-gray-50/50 在吸顶时会让正文从按钮缝隙透出来。
     * rounded-t-xl：父层刻意去掉了 overflow-hidden（原因见 RichTextEditor），
     * 卡片顶部的圆角裁切改由工具栏自己承担。
     */
    <div className="sticky top-16 z-20 flex flex-wrap items-center gap-1 px-4 py-2 border-b border-gray-200 bg-gray-50 rounded-t-xl">
      {/* Headings */}
      <div className="flex items-center gap-0.5 mr-2">
        <ToolButton
          title="正文"
          active={editor.isActive("paragraph")}
          onClick={() =>
            editor.chain().focus().setParagraph().run()
          }
        >
          <Pilcrow size={16} />
        </ToolButton>
        <ToolButton
          title="一级标题"
          active={editor.isActive("heading", { level: 1 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 1 }).run()
          }
        >
          <Heading1 size={16} />
        </ToolButton>
        <ToolButton
          title="二级标题"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          <Heading2 size={16} />
        </ToolButton>
        <ToolButton
          title="三级标题"
          active={editor.isActive("heading", { level: 3 })}
          onClick={() =>
            editor.chain().focus().toggleHeading({ level: 3 }).run()
          }
        >
          <Heading3 size={16} />
        </ToolButton>
      </div>

      <div className="w-px h-5 bg-gray-300 mx-1" />

      {/* Formatting */}
      <div className="flex items-center gap-0.5">
        <ToolButton
          title="粗体"
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={16} />
        </ToolButton>
        <ToolButton
          title="斜体"
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={16} />
        </ToolButton>
        <ToolButton
          title="删除线"
          active={editor.isActive("strike")}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={16} />
        </ToolButton>
        <ToolButton
          title="行内代码"
          active={editor.isActive("code")}
          onClick={() => editor.chain().focus().toggleCode().run()}
        >
          <Code size={16} />
        </ToolButton>
        <ToolButton
          title="代码块"
          active={editor.isActive("codeBlock")}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <SquareCode size={16} />
        </ToolButton>
        {/*
          插入图表：直接建一个 language=mermaid 的代码块并填入模板。
          之后在代码块的语言下拉里选「Mermaid 图表」也一样，这里只是少两步。
        */}
        <ToolButton
          title="插入图表（Mermaid）"
          active={editor.isActive("codeBlock", { language: "mermaid" })}
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: "codeBlock",
                attrs: { language: "mermaid" },
                content: [{ type: "text", text: MERMAID_TEMPLATE }],
              })
              .run()
          }
        >
          <Workflow size={16} />
        </ToolButton>
      </div>

      <div className="w-px h-5 bg-gray-300 mx-1" />

      {/* Lists & Block */}
      <div className="flex items-center gap-0.5">
        <ToolButton
          title="无序列表"
          active={editor.isActive("bulletList")}
          onClick={() =>
            editor.chain().focus().toggleBulletList().run()
          }
        >
          <List size={16} />
        </ToolButton>
        <ToolButton
          title="有序列表"
          active={editor.isActive("orderedList")}
          onClick={() =>
            editor.chain().focus().toggleOrderedList().run()
          }
        >
          <ListOrdered size={16} />
        </ToolButton>
        <ToolButton
          title="引用"
          active={editor.isActive("blockquote")}
          onClick={() =>
            editor.chain().focus().toggleBlockquote().run()
          }
        >
          <Quote size={16} />
        </ToolButton>
      </div>

      <div className="w-px h-5 bg-gray-300 mx-1" />

      {/* Media */}
      <div className="flex items-center gap-0.5">
        <ToolButton title="插入图片" onClick={onAddImage}>
          {/* 用 ImageIcon 别名：直接叫 Image 会被 jsx-a11y/alt-text 当成 <img> 要求 alt（误报） */}
          <ImageIcon size={16} />
        </ToolButton>
        <ToolButton title="插入链接" onClick={onAddLink}>
          <Link size={16} />
        </ToolButton>
        {/*
          整理 Markdown：把编辑器里**已经是 markdown 的纯文本**就地转成富文本。
          日常直接 Ctrl+V 就会自动转换，这个按钮用于「已经把原文粘进来了」的情况。
          有选区就只转选区；否则仅当整篇都是纯文本时才整篇转；
          正文已有格式则完全不动（避免冲掉手工排版）。
        */}
        <ToolButton title="整理 Markdown（就地转换已有内容）" onClick={onConvertMarkdown}>
          <Wand2 size={16} />
        </ToolButton>
      </div>

      <div className="w-px h-5 bg-gray-300 mx-1" />

      {/* Undo/Redo */}
      <div className="flex items-center gap-0.5">
        <ToolButton
          title="撤销"
          disabled={!editor.can().undo()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo size={16} />
        </ToolButton>
        <ToolButton
          title="重做"
          disabled={!editor.can().redo()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo size={16} />
        </ToolButton>
      </div>
    </div>
  )
}

/**
 * 「代码块」按钮：选区跨多个段落时合并成**一个**代码块。
 *
 * 直接用 toggleCodeBlock 会对选区里每个段落分别执行 setBlockType，
 * 段落之间不会合并 —— 选中十几行点一下就变成十几个独立代码块。
 * 所以这里自己接管：取选区纯文本（保留换行）整体替换成一个代码块；
 * 光标在单个段落里、或已经在代码块内时，仍走原来的 toggle（保持原手感）。
 */
function toggleCodeBlockMerged(editor: Editor) {
  const { state } = editor
  const { from, to, empty } = state.selection
  const inCodeBlock = state.selection.$from.parent.type.spec.code === true

  if (!empty && !inCodeBlock) {
    const text = state.doc.textBetween(from, to, "\n", "\n")
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from, to },
        {
          type: "codeBlock",
          attrs: { language: "plaintext" },
          content: text ? [{ type: "text", text }] : [],
        }
      )
      .run()
    return
  }

  editor.chain().focus().toggleCodeBlock().run()
}
