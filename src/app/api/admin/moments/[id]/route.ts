import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/auth-helpers"
import { MomentUpdateSchema } from "@/lib/validations"
import { deleteUploadsIfUnreferenced } from "@/lib/upload-gc"

/** 解析并校验路径里的动态 id（不合法返回 400，而不是让 NaN 流进 Prisma 变 500） */
async function readId(params: Promise<{ id: string }>) {
  const { id } = await params
  const parsed = Number.parseInt(id, 10)
  if (!Number.isInteger(parsed) || parsed < 1) return null
  return parsed
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("moment")
  if (auth instanceof NextResponse) return auth

  const id = await readId(params)
  if (id === null) return NextResponse.json({ error: "动态 ID 不合法" }, { status: 400 })

  try {
    const existing = await prisma.moment.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: "动态不存在" }, { status: 404 })

    /*
     * 归属校验：站长全权；授权读者只能改自己发的那条。
     * 光有「动态管理」权限还不够 —— 否则拿到权限的读者能改站长发的动态。
     * 存量动态的 authorId 为 null（迁移时没有作者信息），理所当然只有站长能动。
     */
    if (auth.role !== "OWNER" && existing.authorId !== Number.parseInt(auth.id, 10)) {
      return NextResponse.json({ error: "只能修改自己发布的动态" }, { status: 403 })
    }

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "请求体不是合法的 JSON" }, { status: 400 })
    }

    const parsed = MomentUpdateSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数不合法" },
        { status: 400 }
      )
    }
    const data = parsed.data

    /*
     * 更新后不能变成「既没文字也没图」的空动态：
     * 局部更新时要用「请求值 ?? 库里现值」算生效值，只看请求体会漏判。
     */
    const effectiveText = data.text !== undefined ? data.text : existing.text
    const effectiveImages =
      data.images !== undefined
        ? data.images.length
        : await prisma.momentImage.count({ where: { momentId: id } })
    if (!(effectiveText && effectiveText.trim().length > 0) && effectiveImages === 0) {
      return NextResponse.json(
        { error: "动态至少要有一段文字或一张图片" },
        { status: 400 }
      )
    }

    /*
     * 图片采用「整批替换」语义：传了 images 就以此为准（先删后建）。
     * 局部增删在界面上很别扭，而动态最多 9 张图，整批替换更简单可靠。
     */
    // 整批替换前先记下旧图：提交后要回收不再被引用的文件
    const previousImages =
      data.images !== undefined
        ? await prisma.momentImage.findMany({ where: { momentId: id }, select: { url: true } })
        : []

    const moment = await prisma.$transaction(async (tx) => {
      if (data.images !== undefined) {
        await tx.momentImage.deleteMany({ where: { momentId: id } })
      }
      return tx.moment.update({
        where: { id },
        data: {
          ...(data.kind !== undefined ? { kind: data.kind } : {}),
          ...(data.topic !== undefined ? { topic: data.topic } : {}),
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.text !== undefined ? { text: data.text } : {}),
          ...(data.poemAuthor !== undefined ? { poemAuthor: data.poemAuthor } : {}),
          ...(data.poemSource !== undefined ? { poemSource: data.poemSource } : {}),
          ...(data.published !== undefined ? { published: data.published } : {}),
          ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
          ...(data.images !== undefined
            ? {
                images: {
                  create: data.images.map((image, index) => ({
                    url: image.url,
                    width: image.width ?? null,
                    height: image.height ?? null,
                    sortOrder: index,
                  })),
                },
              }
            : {}),
        },
        include: { images: true },
      })
    })

    /*
     * 替换掉的旧图：只回收「新列表里没有、且别处也没引用」的文件。
     * 回收失败不影响更新结果。
     */
    if (previousImages.length > 0) {
      const nextUrls = new Set((moment.images ?? []).map((image) => image.url))
      const staleUrls = previousImages.map((image) => image.url).filter((url) => !nextUrls.has(url))
      if (staleUrls.length > 0) {
        void deleteUploadsIfUnreferenced(staleUrls).catch((error) => {
          console.error("Purge old moment uploads error:", error)
        })
      }
    }

    return NextResponse.json(moment)
  } catch (error) {
    console.error("Update moment error:", error)
    return NextResponse.json({ error: "更新动态失败" }, { status: 500 })
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission("moment")
  if (auth instanceof NextResponse) return auth

  const id = await readId(params)
  if (id === null) return NextResponse.json({ error: "动态 ID 不合法" }, { status: 400 })

  try {
    const existing = await prisma.moment.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: "动态不存在" }, { status: 404 })

    // 删除同样要校验归属：有权限 ≠ 能删别人的内容
    if (auth.role !== "OWNER" && existing.authorId !== Number.parseInt(auth.id, 10)) {
      return NextResponse.json({ error: "只能删除自己发布的动态" }, { status: 403 })
    }

    // 图片行与评论由外键级联删除；但磁盘文件不会自己消失，先记下来
    const images = await prisma.momentImage.findMany({ where: { momentId: id }, select: { url: true } })

    await prisma.moment.delete({ where: { id } })

    // 回收这些动态图片（仍被别处引用的会保留；失败不影响删除结果）
    if (images.length > 0) {
      void deleteUploadsIfUnreferenced(images.map((image) => image.url)).catch((error) => {
        console.error("Purge moment uploads error:", error)
      })
    }

    return NextResponse.json({ message: "动态已删除" })
  } catch (error) {
    console.error("Delete moment error:", error)
    return NextResponse.json({ error: "删除动态失败" }, { status: 500 })
  }
}
