import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getClientIp, rateLimit } from "@/lib/rate-limit"
import { z } from "zod"
import { EmailSchema, VerifyCodeSchema } from "@/lib/validations"
import { describeFail, statusForFail, verifyCode } from "@/lib/email/verify-code"

/**
 * 邮箱验证接口 —— **只服务于注册的第二步**。
 *
 * 为什么只做这一件事：
 *
 * - **验证码登录**不在这里。建立会话需要 Auth.js 的 signIn()，而它只能在
 *   Server Action 里走认证流程（阶段 6）。把它做成「校验通过就登录」的公开接口，
 *   等于开放了一个免密登录入口。
 * - **改密码**也不在这里。改密的验证与消费**必须在同一个请求里完成** ——
 *   如果先用本接口把码消费掉，紧接着的改密请求就没有码可用了（除非引入
 *   一个「已验证凭证」的中间态，那是纯增加的攻击面）。
 *   所以改密在自己的接口里一次性做完校验 + 改密。
 * - **忘记密码**同理，在自己的接口里一次性做完。
 *
 * 于是本接口的语义非常干净：**校验通过 ⇒ 这个邮箱是本人 ⇒ 标记账号已验证**。
 *
 * ⚠️ 2026-12-30 安全修复（R-01）：
 * 旧实现「先看账号存不存在 / 是否已验证，再看验证码」——
 *   - 已认证账号随便传个错码都直接返回 ok:true（验证码根本没比）；
 *   - 不存在的邮箱返回 404「账号不存在」，而存在的邮箱返回 400/200，可用来枚举账号。
 * 现在**无论账号是否存在、是否已验证，都先走同一套验证码校验**；
 * 校验失败一律返回同样的 400 文案；只有验证码真的对，才可能成功。
 */

/** 校验接口比发码更容易被暴力尝试，单独再限一道 */
const VERIFY_IP_MAX = 30
const VERIFY_IP_WINDOW_MS = 10 * 60 * 1000

/** 所有验证码类失败统一成这一句（不区分不存在 / 错码 / 过期 / 已用） */
const GENERIC_VERIFY_ERROR = "验证码错误或已失效，请重新获取"

const BodySchema = z.object({
  email: EmailSchema,
  code: VerifyCodeSchema,
})

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers)
  const burst = rateLimit(`verify-email:${ip}`, VERIFY_IP_MAX, VERIFY_IP_WINDOW_MS)
  if (!burst.allowed) {
    return NextResponse.json(
      { error: `尝试过于频繁，请 ${burst.retryAfter} 秒后再试` },
      { status: 429, headers: { "Retry-After": String(burst.retryAfter) } }
    )
  }

  const body = await req.json().catch(() => null)
  const parsed = BodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "请检查填写内容" },
      { status: 400 }
    )
  }
  const { email, code } = parsed.data

  try {
    /*
     * 第一步：**先验码**，不先看账号在不在。
     *
     * verifyCode 对「没有记录」和「码不对」都返回 mismatch；对过期/已用/超次数
     * 也都映射到同一句文案（describeFail）。因此这一步的响应不泄露账号是否存在。
     * 验证成功时验证码会被原子消费（一次性）。
     */
    const result = await verifyCode({ email, scene: "register", code })
    if (!result.ok) {
      return NextResponse.json(
        { error: describeFail(result.reason) },
        { status: statusForFail(result.reason) }
      )
    }

    /*
     * 第二步：验证码通过后才看账号是否还在。
     * 如果账号在验证过程中被清理了，也按「验证码无效」的同一句话返回 ——
     * 不透露「码对了但账号不存在」。
     */
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true },
    })
    if (!user) {
      return NextResponse.json({ error: GENERIC_VERIFY_ERROR }, { status: 400 })
    }

    /*
     * 标记为已验证。
     *
     * 用 updateMany + `emailVerifiedAt: null` 条件而不是 update：
     * 并发重复提交时只有一次能写进去，避免两个请求各写一个时间戳。
     * 已认证的账号（emailVerifiedAt 非 null）不再重复写，直接返回成功。
     */
    if (user.emailVerifiedAt === null) {
      await prisma.user.updateMany({
        where: { id: user.id, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      })
    }

    return NextResponse.json({ ok: true, message: "邮箱验证成功，请登录" })
  } catch (error) {
    console.error("[verify-email] 异常：", error)
    return NextResponse.json({ error: "验证失败，请稍后重试" }, { status: 500 })
  }
}
