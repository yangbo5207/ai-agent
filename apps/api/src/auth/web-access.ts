import type { Context } from 'hono'
import type { ApiBindings } from '@/bindings'
import { getApiEnv } from '@/env'
import { authUnauthorizedError } from './errors'
import { verifyAccessToken } from './jwt'
import type { AccessTokenClaims } from './types'

export async function requireActiveWebSession(c: Context<{ Bindings: ApiBindings }>, claims: AccessTokenClaims) {
  const active = await c.env.DB.prepare(`SELECT s.id FROM auth_sessions s
    JOIN users u ON u.id=s.user_id JOIN applications a ON a.id=s.application_id
    WHERE s.id=? AND s.user_id=? AND s.revoked_at_ms IS NULL AND s.expires_at_ms>?
      AND u.status='active' AND a.code='web' AND a.status='active'
      AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id
        WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND r.code='web_user' AND r.application_id=a.id)`)
    .bind(claims.sid, claims.sub, Date.now()).first()
  if (!active) throw authUnauthorizedError('登录会话已失效，请重新登录。')
}

export async function requireWebAccessToken(c: Context<{ Bindings: ApiBindings }>) {
  const authorization = c.req.header('authorization')
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length).trim()
    : ''

  if (!token) {
    throw authUnauthorizedError('Access token is required')
  }

  let claims: AccessTokenClaims
  try {
    claims = await verifyAccessToken({
      token,
      secret: getApiEnv(c.env).JWT_ACCESS_SECRET,
      expectedApp: 'web',
    })
  } catch {
    throw authUnauthorizedError('Access token is invalid')
  }
  await requireActiveWebSession(c, claims)
  return claims
}
