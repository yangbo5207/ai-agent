import { WebPasswordLoginResponseSchema } from '@repo/contracts'
import { uuidv7 } from 'uuidv7'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { getApiEnv } from '@/env'
import {
  adminRoleRequiredError,
  authMethodDisabledError,
  invalidCredentialsError,
} from '@/auth/errors'
import { issueTokenPair } from '@/auth/jwt'
import { hashPassword, verifyPasswordHash } from '@/auth/password'
import { getIp, getUserAgent, normalizeEmail } from '@/auth/request-context'
import {
  findLoginUserByNormalizedEmail,
  getWebApplicationId,
  getWebRolesForUser,
  isPasswordLoginEnabledForWeb,
} from '@/auth/repository'
import { hashTokenJti } from '@/auth/token-hash'
import { limitWebAuth } from '@/auth/rate-limit'
import type { Context } from 'hono'
import type { WebPasswordLoginRequest } from '@repo/contracts'

export async function handleWebPasswordLogin(params: {
  c: Context<{ Bindings: ApiBindings }>
  payload: WebPasswordLoginRequest
}) {
  const { c, payload } = params
  const db = getDb(c.env.DB)
  const env = getApiEnv(c.env)

  if (!(await isPasswordLoginEnabledForWeb(db))) {
    throw authMethodDisabledError()
  }

  const normalizedEmail = normalizeEmail(payload.email)
  await limitWebAuth(c,'login',normalizedEmail)
  const loginUser = await findLoginUserByNormalizedEmail(db, normalizedEmail)

  if (!loginUser) {
    await hashPassword(payload.password)
    throw invalidCredentialsError()
  }

  const isPasswordValid = await verifyPasswordHash({
    password: payload.password,
    passwordHash: loginUser.passwordHash,
    passwordAlgo: loginUser.passwordAlgo,
  })

  if (!isPasswordValid || loginUser.userStatus !== 'active') {
    throw invalidCredentialsError()
  }

  const roles = await getWebRolesForUser(db, loginUser.userId)

  if (!roles.includes('web_user')) {
    throw adminRoleRequiredError()
  }

  const applicationId = await getWebApplicationId(db)
  const nowMs = Date.now()
  const refreshExpiresAtMs = nowMs + env.REFRESH_TOKEN_TTL_SEC * 1000
  const session = {sessionId:uuidv7(),userId:loginUser.userId,app:'web' as const,roles,expiresAtMs:refreshExpiresAtMs}

  const tokenPair = await issueTokenPair({
    session,
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlSec: env.ACCESS_TOKEN_TTL_SEC,
    refreshTtlSec: env.REFRESH_TOKEN_TTL_SEC,
  })

  try {
    // A concurrent password recovery must not be followed by a fresh session
    // authenticated with the old password. The FK rolls back a failed predicate.
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO auth_sessions(id,user_id,application_id,session_type,user_agent,ip,last_seen_at_ms,created_at_ms,expires_at_ms) SELECT ?,u.id,?,'web',?,?,?,?,? FROM users u WHERE u.id=? AND u.status='active' AND EXISTS(SELECT 1 FROM password_credentials p WHERE p.user_id=u.id AND p.password_hash=?) AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND r.code='web_user' AND r.application_id=?)").bind(session.sessionId,applicationId,getUserAgent(c),getIp(c),nowMs,nowMs,refreshExpiresAtMs,loginUser.userId,loginUser.passwordHash,applicationId),
      c.env.DB.prepare('INSERT INTO refresh_tokens(id,session_id,jti_hash,issued_at_ms,expires_at_ms) VALUES(?,?,?,?,?)').bind(tokenPair.refreshJti,session.sessionId,await hashTokenJti(tokenPair.refreshJti),nowMs,refreshExpiresAtMs),
      c.env.DB.prepare('UPDATE users SET last_login_at_ms=?,updated_at_ms=? WHERE id=?').bind(nowMs,nowMs,loginUser.userId),
    ])
  } catch { throw invalidCredentialsError() }

  return WebPasswordLoginResponseSchema.parse({
    accessToken: tokenPair.accessToken,
    refreshToken: tokenPair.refreshToken,
    tokenType: 'Bearer',
    expiresInSec: env.ACCESS_TOKEN_TTL_SEC,
    refreshExpiresInSec: env.REFRESH_TOKEN_TTL_SEC,
    session,
  })
}
