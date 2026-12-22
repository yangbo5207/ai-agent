import { uuidv7 } from 'uuidv7'
import {
  BizCode,
  WebGithubAuthUrlResponseSchema,
  WebGithubTicketLoginResponseSchema,
  type GrowthAttribution,
} from '@repo/contracts'
import type { Context } from 'hono'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { getApiEnv } from '@/env'
import { adminRoleRequiredError, authMethodDisabledError, authUnauthorizedError } from '@/auth/errors'
import { issueTokenPair } from '@/auth/jwt'
import { getIp, getUserAgent, normalizeEmail } from '@/auth/request-context'
import {
  consumeOauthLoginTicket,
  createGithubWebUser,
  findPrimaryEmailIdByUserId,
  findRoleIdByCode,
  findUserByNormalizedEmail,
  findUserProfileById,
  findWebUserByGithubAccount,
  getWebApplicationId,
  getWebRolesForUser,
  insertOauthLoginTicket,
  isGithubLoginEnabledForWeb,
  linkGithubAccountToUser,
  updateUserAvatarKey,
} from '@/auth/repository'
import { hashTokenJti } from '@/auth/token-hash'
import { AppError } from '@/lib/app-error'
import { assertAvatarFile, buildUserAvatarKey } from '@/lib/avatar-storage'
import { enrollNewUserTrial, recordGrowthAttribution } from '@/growth/service'
import { limitWebAuth } from '@/auth/rate-limit'

const githubAuthorizeUrl = 'https://github.com/login/oauth/authorize'
const githubAccessTokenUrl = 'https://github.com/login/oauth/access_token'
const githubUserUrl = 'https://api.github.com/user'
const githubUserEmailsUrl = 'https://api.github.com/user/emails'
const oauthTicketTtlMs = 2 * 60 * 1000

type GithubEmail = {
  email: string
  primary: boolean
  verified: boolean
  visibility: string | null
}

type GithubUser = {
  id: number
  login: string
  name: string | null
  email: string | null
  avatar_url: string | null
}

function getGithubOAuthConfig(c: Context<{ Bindings: ApiBindings }>) {
  const env = getApiEnv(c.env)

  if (!env.GITHUB_OAUTH_CLIENT_ID || !env.GITHUB_OAUTH_CLIENT_SECRET) {
    throw authMethodDisabledError('GitHub login is not configured')
  }

  return {
    env,
    clientId: env.GITHUB_OAUTH_CLIENT_ID,
    clientSecret: env.GITHUB_OAUTH_CLIENT_SECRET,
    callbackUrl: env.GITHUB_OAUTH_CALLBACK_URL ?? new URL('/auth/web/github/callback', c.req.url).toString(),
  }
}

function base64UrlEncode(input: Uint8Array) {
  let binary = ''

  for (const value of input) {
    binary += String.fromCharCode(value)
  }

  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

async function signStatePayload(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))

  return base64UrlEncode(new Uint8Array(signature))
}

async function createOAuthState(secret: string) {
  const nonce = uuidv7()
  const issuedAtMs = Date.now()
  const payload = `${nonce}.${issuedAtMs}`
  const signature = await signStatePayload(payload, secret)

  return `${payload}.${signature}`
}

async function verifyOAuthState(state: string, secret: string) {
  const parts = state.split('.')

  if (parts.length !== 3) {
    throw authUnauthorizedError('GitHub state is invalid')
  }

  const nonce = parts[0]
  const issuedAtValue = parts[1]
  const signature = parts[2]
  const issuedAtMs = Number(issuedAtValue)

  if (!nonce || !signature || !Number.isFinite(issuedAtMs) || Date.now() - issuedAtMs > 10 * 60 * 1000) {
    throw authUnauthorizedError('GitHub state is expired')
  }

  const expectedSignature = await signStatePayload(`${nonce}.${issuedAtMs}`, secret)

  if (signature !== expectedSignature) {
    throw authUnauthorizedError('GitHub state is invalid')
  }
}

async function fetchGithubAccessToken(params: {
  code: string
  clientId: string
  clientSecret: string
  redirectUri: string
}) {
  const response = await fetch(githubAccessTokenUrl, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
    }),
  })
  const payload = await response.json() as {
    access_token?: string
    error?: string
    error_description?: string
  }

  if (!response.ok || !payload.access_token) {
    throw new AppError(
      BizCode.AUTH_UNAUTHORIZED,
      payload.error_description ?? 'GitHub authorization failed',
      401,
    )
  }

  return payload.access_token
}

async function fetchGithubJson<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${accessToken}`,
      'user-agent': 'ai-agent-web',
      'x-github-api-version': '2022-11-28',
    },
  })

  if (!response.ok) {
    throw new AppError(BizCode.AUTH_UNAUTHORIZED, 'Unable to read GitHub profile', 401)
  }

  return await response.json() as T
}

function pickVerifiedGithubEmail(emails: GithubEmail[]) {
  const primaryEmail = emails.find((item) => item.primary && item.verified)
  const firstVerifiedEmail = emails.find((item) => item.verified)
  const selectedEmail = primaryEmail ?? firstVerifiedEmail

  if (!selectedEmail?.email) {
    throw new AppError(BizCode.AUTH_UNAUTHORIZED, 'GitHub account has no verified email', 401)
  }

  return selectedEmail.email
}

async function syncGithubAvatarIfMissing(params: {
  c: Context<{ Bindings: ApiBindings }>
  userId: string
  avatarUrl: string | null
}) {
  const { c, userId, avatarUrl } = params

  if (!avatarUrl) {
    return
  }

  const db = getDb(c.env.DB)
  const profile = await findUserProfileById(db, userId)

  if (!profile || profile.avatarKey) {
    return
  }

  try {
    const response = await fetch(avatarUrl, {
      headers: {
        accept: 'image/jpeg,image/png,image/webp',
        'user-agent': 'ai-agent-web',
      },
    })

    if (!response.ok) {
      return
    }

    const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()

    if (!contentType) {
      return
    }

    const avatarBytes = await response.arrayBuffer()
    const avatarFile = new File([avatarBytes], 'github-avatar', { type: contentType })
    const extension = assertAvatarFile(avatarFile)
    const nowMs = Date.now()
    const avatarKey = buildUserAvatarKey(userId, avatarFile, nowMs)

    await c.env.AVATAR_BUCKET.put(avatarKey, avatarBytes, {
      httpMetadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
        contentDisposition: `inline; filename="github-avatar.${extension}"`,
      },
    })

    await updateUserAvatarKey({
      db,
      userId,
      avatarKey,
      updatedAtMs: nowMs,
    })
  } catch (error) {
    console.warn('Unable to sync GitHub avatar', error)
  }
}

async function resolveGithubWebUser(params: {
  c: Context<{ Bindings: ApiBindings }>
  githubUser: GithubUser
  email: string
}) {
  const db = getDb(params.c.env.DB)
  const nowMs = Date.now()
  const providerUserId = String(params.githubUser.id)
  const providerLogin = params.githubUser.login || null
  const existingGithubUser = await findWebUserByGithubAccount(db, providerUserId)

  if (existingGithubUser) {
    if (existingGithubUser.userStatus !== 'active') {
      throw authUnauthorizedError('GitHub account is not available')
    }

    return {userId:existingGithubUser.userId,isNewUser:false}
  }

  const normalizedEmail = normalizeEmail(params.email)
  const existingEmailUser = await findUserByNormalizedEmail(db, normalizedEmail)
  const webRoleId = await findRoleIdByCode(db, 'web_user')

  if (!webRoleId) {
    throw adminRoleRequiredError()
  }

  if (existingEmailUser) {
    if (existingEmailUser.userStatus !== 'active') {
      throw authUnauthorizedError('GitHub account is not available')
    }
    // A password registration does not prove ownership of its email. Linking it
    // automatically would let an earlier email squatter keep a victim's account.
    const verified=await params.c.env.DB.prepare('SELECT is_verified FROM user_emails WHERE id=?').bind(existingEmailUser.emailId).first<{is_verified:number}>()
    if(!verified?.is_verified) throw authUnauthorizedError('此邮箱需要先使用原登录方式或完成账户恢复，暂不能自动关联 GitHub。')
    if(!(await getWebRolesForUser(db,existingEmailUser.userId)).includes('web_user')) throw authUnauthorizedError('GitHub account is not available')

    await linkGithubAccountToUser({
      db,
      oauthAccountId: uuidv7(),
      userId: existingEmailUser.userId,
      emailId: existingEmailUser.emailId,
      providerUserId,
      providerLogin,
      nowMs,
    })
    return {userId:existingEmailUser.userId,isNewUser:false}
  }

  const userId = uuidv7()
  const emailId = uuidv7()
  const displayName = (params.githubUser.name?.trim() || params.githubUser.login || params.email).slice(0,120)

  await createGithubWebUser({
    db,
    userId,
    emailId,
    oauthAccountId: uuidv7(),
    roleBindingId: uuidv7(),
    webRoleId,
    email: params.email,
    normalizedEmail,
    displayName,
    providerUserId,
    providerLogin,
    nowMs,
  })

  try { await enrollNewUserTrial(params.c.env,userId) } catch { console.warn('New account trial enrollment deferred') }
  return {userId,isNewUser:true}
}

async function issueWebSessionForUser(params: {
  c: Context<{ Bindings: ApiBindings }>
  userId: string
  ticketId: string
  ticketExpiresAtMs: number
}) {
  const { c, userId } = params
  const db = getDb(c.env.DB)
  const env = getApiEnv(c.env)
  const roles = await getWebRolesForUser(db, userId)

  if (!roles.includes('web_user')) throw authUnauthorizedError('GitHub account is not available')
  const applicationId = await getWebApplicationId(db)
  const nowMs = Date.now()
  const refreshExpiresAtMs = nowMs + env.REFRESH_TOKEN_TTL_SEC * 1000
  const session = {sessionId:uuidv7(),userId,app:'web' as const,roles,expiresAtMs:refreshExpiresAtMs}
  const tokenPair = await issueTokenPair({
    session,
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlSec: env.ACCESS_TOKEN_TTL_SEC,
    refreshTtlSec: env.REFRESH_TOKEN_TTL_SEC,
  })

  try {
    // Recovery expires even consumed tickets. This predicate and refresh-token
    // FK keep a concurrently revoked account/ticket from minting a new session.
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO auth_sessions(id,user_id,application_id,session_type,user_agent,ip,last_seen_at_ms,created_at_ms,expires_at_ms) SELECT ?,u.id,?,'web',?,?,?,?,? FROM users u WHERE u.id=? AND u.status='active' AND EXISTS(SELECT 1 FROM oauth_login_tickets t WHERE t.id=? AND t.user_id=u.id AND t.application_id=? AND t.used_at_ms IS NOT NULL AND t.expires_at_ms=? AND t.expires_at_ms>?) AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id JOIN applications a ON a.id=r.application_id WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND r.code='web_user' AND a.id=? AND a.status='active')").bind(session.sessionId,applicationId,getUserAgent(c),getIp(c),nowMs,nowMs,refreshExpiresAtMs,userId,params.ticketId,applicationId,params.ticketExpiresAtMs,Date.now(),applicationId),
      c.env.DB.prepare('INSERT INTO refresh_tokens(id,session_id,jti_hash,issued_at_ms,expires_at_ms) VALUES(?,?,?,?,?)').bind(tokenPair.refreshJti,session.sessionId,await hashTokenJti(tokenPair.refreshJti),nowMs,refreshExpiresAtMs),
      c.env.DB.prepare('UPDATE users SET last_login_at_ms=?,updated_at_ms=? WHERE id=?').bind(nowMs,nowMs,userId),
    ])
  } catch { throw authUnauthorizedError('GitHub login ticket is no longer available') }

  return WebGithubTicketLoginResponseSchema.parse({
    accessToken: tokenPair.accessToken,
    refreshToken: tokenPair.refreshToken,
    tokenType: 'Bearer',
    expiresInSec: env.ACCESS_TOKEN_TTL_SEC,
    refreshExpiresInSec: env.REFRESH_TOKEN_TTL_SEC,
    session,
  })
}

export async function buildWebGithubAuthUrl(c: Context<{ Bindings: ApiBindings }>) {
  await limitWebAuth(c,'oauth')
  const db = getDb(c.env.DB)

  if (!(await isGithubLoginEnabledForWeb(db))) {
    throw authMethodDisabledError('GitHub login is disabled')
  }

  const { env, clientId, callbackUrl } = getGithubOAuthConfig(c)
  const state = await createOAuthState(env.JWT_REFRESH_SECRET)
  const url = new URL(githubAuthorizeUrl)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', callbackUrl)
  url.searchParams.set('scope', 'read:user user:email')
  url.searchParams.set('state', state)
  url.searchParams.set('allow_signup', 'true')

  return WebGithubAuthUrlResponseSchema.parse({
    url: url.toString(),
    state,
  })
}

export async function handleWebGithubCallback(c: Context<{ Bindings: ApiBindings }>) {
  const code = c.req.query('code')
  const state = c.req.query('state')
  const error = c.req.query('error')
  const errorDescription = c.req.query('error_description')
  const { env, clientId, clientSecret, callbackUrl } = getGithubOAuthConfig(c)
  const callbackResultUrl = new URL('/login/github/callback', env.WEB_ORIGIN)

  if (error) {
    callbackResultUrl.searchParams.set('error', errorDescription ?? error)
    return c.redirect(callbackResultUrl.toString())
  }

  if (!code || !state) {
    callbackResultUrl.searchParams.set('error', 'GitHub callback payload is invalid')
    return c.redirect(callbackResultUrl.toString())
  }

  try {
    await verifyOAuthState(state, env.JWT_REFRESH_SECRET)

    const accessToken = await fetchGithubAccessToken({
      code,
      clientId,
      clientSecret,
      redirectUri: callbackUrl,
    })
    const [githubUser, githubEmails] = await Promise.all([
      fetchGithubJson<GithubUser>(githubUserUrl, accessToken),
      fetchGithubJson<GithubEmail[]>(githubUserEmailsUrl, accessToken),
    ])
    const email = pickVerifiedGithubEmail(githubEmails)
    const {userId,isNewUser} = await resolveGithubWebUser({ c, githubUser, email })
    await syncGithubAvatarIfMissing({ c, userId, avatarUrl: githubUser.avatar_url })
    const db = getDb(c.env.DB)
    const applicationId = await getWebApplicationId(db)
    const ticket = uuidv7()
    const nowMs = Date.now()

    await insertOauthLoginTicket({
      db,
      id: uuidv7(),
      ticketHash: await hashTokenJti(ticket),
      userId,
      applicationId,
      provider: 'github',
      isNewUser,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + oauthTicketTtlMs,
    })

    callbackResultUrl.searchParams.set('ticket', ticket)
    callbackResultUrl.searchParams.set('state', state)
  } catch {
    callbackResultUrl.searchParams.set('error', 'GitHub login could not be completed')
  }

  return c.redirect(callbackResultUrl.toString())
}

export async function handleWebGithubTicketLogin(params: {
  c: Context<{ Bindings: ApiBindings }>
  ticket: string
  attribution?:GrowthAttribution
}) {
  await limitWebAuth(params.c,'ticket')
  const db = getDb(params.c.env.DB)
  const ticket = await consumeOauthLoginTicket({
    db,
    ticketHash: await hashTokenJti(params.ticket),
    provider: 'github',
    nowMs: Date.now(),
  })

  if (!ticket) {
    throw authUnauthorizedError('GitHub login ticket is invalid')
  }

  const primaryEmailId = await findPrimaryEmailIdByUserId(db, ticket.userId)

  if (!primaryEmailId) {
    throw authUnauthorizedError('GitHub account profile is unavailable')
  }
  if(ticket.isNewUser) {
    try { await recordGrowthAttribution(params.c.env,ticket.userId,params.attribution) } catch { console.warn('Registration attribution deferred') }
  }

  return issueWebSessionForUser({
    c: params.c,
    userId: ticket.userId,
    ticketId: ticket.ticketId,
    ticketExpiresAtMs: ticket.expiresAtMs,
  })
}
