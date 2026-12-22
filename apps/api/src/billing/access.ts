import type { Context } from 'hono'
import { BizCode } from '@repo/contracts'
import { verifyAccessToken } from '@/auth/jwt'
import { getAdminRolesForUser } from '@/auth/repository'
import { requireActiveWebSession } from '@/auth/web-access'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { getApiEnv } from '@/env'
import { AppError } from '@/lib/app-error'

/** A revoked session must not authorize money changes or retrieval of paid assets. */
export async function requireBillingIdentity(c: Context<{ Bindings: ApiBindings }>, app: 'web' | 'admin') {
  c.header('Cache-Control', 'private, no-store')
  const header = c.req.header('authorization')
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) throw new AppError(BizCode.AUTH_UNAUTHORIZED, '请先登录。', 401)
  let claims
  try { claims = await verifyAccessToken({ token, secret: getApiEnv(c.env).JWT_ACCESS_SECRET, expectedApp: app }) }
  catch { throw new AppError(BizCode.AUTH_UNAUTHORIZED, '登录凭据无效。', 401) }
  if (app === 'web') {
    await requireActiveWebSession(c, claims)
    return claims
  }
  const active = await c.env.DB.prepare("SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN applications a ON a.id=s.application_id WHERE s.id=? AND s.user_id=? AND s.revoked_at_ms IS NULL AND s.expires_at_ms>? AND u.status='active' AND a.code=? AND a.status='active'")
    .bind(claims.sid, claims.sub, Date.now(), app).first()
  if (!active) throw new AppError(BizCode.AUTH_UNAUTHORIZED, '登录会话已失效。', 401)
  if (app === 'admin' && !(await getAdminRolesForUser(getDb(c.env.DB), claims.sub)).includes('admin_owner')) {
    throw new AppError(BizCode.AUTH_FORBIDDEN, '只有当前有效的后台所有者可以执行此管理操作。', 403)
  }
  return claims
}
