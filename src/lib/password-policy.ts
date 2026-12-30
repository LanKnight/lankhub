/**
 * 口令策略（2026-12-30 安全加固：原为「至少 6 位」，偏弱）。
 *
 * 服务端（src/lib/validations.ts 的 PasswordSchema）与三个前端表单共用这一份，
 * 避免两边数字/规则各写一份后漂移。
 *
 * 只影响新注册、改密、重置密码；已有账号的旧密码仍然可以正常登录
 * （登录不会按新策略拦截旧密码，否则老用户会被锁在门外）。
 */
export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 128
export const PASSWORD_HINT = "至少 10 位，需同时包含字母和数字"

/** 是否满足口令策略：长度 10–128，且同时有字母与数字 */
export function isPasswordStrong(value: string): boolean {
  return (
    value.length >= PASSWORD_MIN &&
    value.length <= PASSWORD_MAX &&
    /[A-Za-z]/.test(value) &&
    /\d/.test(value)
  )
}
