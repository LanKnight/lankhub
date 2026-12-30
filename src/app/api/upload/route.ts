import { NextRequest, NextResponse } from "next/server"
import { getCurrentUser, hasPermission } from "@/lib/auth-helpers"
import { getPublishTokenOwner } from "@/lib/publish-token"
import { writeFile, mkdir } from "fs/promises"
import path from "path"
import crypto from "crypto"
import { rateLimit, getClientIp } from "@/lib/rate-limit"
import { isAllowedImage } from "@/lib/file-type"
import sharp from "sharp"

/**
 * 图片尺寸上限（2026-12-30 安全加固）：
 * 只看 magic bytes 与 10MB 不够 —— 一张几十 KB 的 PNG 可以声明 5 万×5 万像素，
 * 解码时把内存吃光（解压炸弹）。这里用 sharp 读真实宽高并限制总像素。
 * 正常文章配图/封面远小于这个量级（最长边一般 ≤ 2000）。
 */
const MAX_IMAGE_EDGE = 12_000
const MAX_IMAGE_PIXELS = 50_000_000

export async function POST(req: NextRequest) {
  // 站长或拥有任一内容权限（文章 / 动态）的读者可上传图片；
  // 本地批量发布时用发布令牌（等同站长）。
  const tokenUser = await getPublishTokenOwner()
  const user = tokenUser ?? (await getCurrentUser())
  if (!user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 })
  }
  const hasContentPerm =
    Boolean(tokenUser) ||
    hasPermission(user, "article") ||
    hasPermission(user, "moment")
  if (!hasContentPerm) {
    return NextResponse.json({ error: "无权限上传" }, { status: 403 })
  }

  /*
   * 频率限制：默认每 IP 每分钟 10 次；站长放宽到 120 次。
   *
   * 为什么给站长开口子：一篇文章常常二三十张配图，本地批量发布时
   * 10 次/分钟要传四分多钟；而这个限制本来防的是匿名/低权限滥用，
   * 站长自己是可信的。
   */
  const ip = getClientIp(req.headers)
  const perMinute = tokenUser || user.role === "OWNER" ? 120 : 10
  const limitResult = rateLimit(`upload:${ip}`, perMinute, 60 * 1000)
  if (!limitResult.allowed) {
    return NextResponse.json(
      { error: "上传过于频繁，请稍后再试" },
      { status: 429 }
    )
  }

  try {
    const formData = await req.formData()
    const file = formData.get("file") as File | null

    if (!file) {
      return NextResponse.json(
        { error: "请选择要上传的文件" },
        { status: 400 }
      )
    }

    // Validate file type (client claim, as first pass)
    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"]
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "仅支持 JPG、PNG、GIF、WebP 格式的图片" },
        { status: 400 }
      )
    }

    // 文件大小限制 10MB
    const MAX_SIZE = 10 * 1024 * 1024
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "图片大小不能超过 10MB" },
        { status: 400 }
      )
    }

    // 读取文件内容并进行 magic byte 校验
    const buffer = Buffer.from(await file.arrayBuffer())
    const detected = isAllowedImage(buffer)
    if (!detected) {
      return NextResponse.json(
        { error: "文件内容与声称的类型不匹配" },
        { status: 400 }
      )
    }

    // 解出真实宽高：拒绝解压炸弹 / 损坏的图片
    let width = 0
    let height = 0
    let format: string | undefined
    try {
      const meta = await sharp(buffer, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata()
      width = meta.width ?? 0
      height = meta.height ?? 0
      format = meta.format
    } catch {
      return NextResponse.json(
        { error: "图片无法解析或尺寸过大" },
        { status: 400 }
      )
    }
    if (
      !width ||
      !height ||
      width > MAX_IMAGE_EDGE ||
      height > MAX_IMAGE_EDGE ||
      width * height > MAX_IMAGE_PIXELS
    ) {
      return NextResponse.json(
        { error: `图片尺寸过大（单边不超过 ${MAX_IMAGE_EDGE} 像素，总像素不超过 5000 万）` },
        { status: 400 }
      )
    }
    // 宽高读出来了，但格式解码器与 magic 认的不是同一种 → 可疑的拼接文件
    if (format && !["jpeg", "png", "gif", "webp"].includes(format)) {
      return NextResponse.json({ error: "不支持的图片格式" }, { status: 400 })
    }

    // 使用安全的扩展名和文件名
    const filename = `${Date.now()}-${crypto.randomUUID()}.${detected.ext}`

    // Ensure upload directory exists
    const uploadDir = path.join(process.cwd(), "data", "uploads", "images")
    await mkdir(uploadDir, { recursive: true })

    // Write file
    const filePath = path.join(uploadDir, filename)
    await writeFile(filePath, buffer)

    const url = `/api/images/${filename}`

    return NextResponse.json({ url }, { status: 201 })
  } catch (error) {
    console.error("Upload error:", error)
    return NextResponse.json(
      { error: "上传失败，请稍后重试" },
      { status: 500 }
    )
  }
}
