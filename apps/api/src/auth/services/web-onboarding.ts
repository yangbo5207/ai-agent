import { uuidv7 } from 'uuidv7'
import type { Context } from 'hono'
import { BizCode, WebRegisterResponseSchema, type WebRegisterRequest, type WebRecoveryRequest, type WebResetPasswordRequest, type IssueRecoveryTokenRequest } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { getApiEnv } from '@/env'
import { AppError } from '@/lib/app-error'
import { enrollNewUserTrial, recordGrowthAttribution } from '@/growth/service'
import { hashPassword } from '../password'
import { issueTokenPair } from '../jwt'
import { normalizeEmail, getIp, getUserAgent } from '../request-context'
import { isPasswordLoginEnabledForWeb } from '../repository'
import { hashTokenJti } from '../token-hash'
import { limitWebAuth } from '../rate-limit'

type AuthContext=Context<{Bindings:ApiBindings}>
const unavailable=()=>new AppError(BizCode.BIZ_RULE_VIOLATION,'暂时无法完成此操作。已有账户可尝试登录，或提交账户恢复申请。',400)
const recoverableUserSql="SELECT u.id FROM users u JOIN user_emails e ON e.user_id=u.id JOIN password_credentials p ON p.user_id=u.id AND p.email_id=e.id WHERE e.normalized_email=? AND u.status='active' AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id JOIN applications a ON a.id=r.application_id WHERE b.user_id=u.id AND b.status='active' AND r.status='active' AND r.code='web_user' AND a.code='web' AND a.status='active') AND NOT EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id JOIN applications a ON a.id=r.application_id WHERE b.user_id=u.id AND b.status='active' AND a.code='admin') LIMIT 1"

export async function handleWebRegistration(c:AuthContext,payload:WebRegisterRequest) {
  const email=normalizeEmail(payload.email)
  await limitWebAuth(c,'register',email)
  if(!(await isPasswordLoginEnabledForWeb(getDb(c.env.DB)))) throw unavailable()
  const role=await c.env.DB.prepare("SELECT r.id AS role_id,a.id AS application_id FROM roles r JOIN applications a ON a.id=r.application_id WHERE r.code='web_user' AND r.status='active' AND a.code='web' AND a.status='active' LIMIT 1").first<{role_id:string;application_id:string}>()
  if(!role) throw unavailable()
  const env=getApiEnv(c.env),now=Date.now(),userId=uuidv7(),emailId=uuidv7(),sessionId=uuidv7()
  const hashed=await hashPassword(payload.password)
  const session={sessionId,userId,app:'web' as const,roles:['web_user'],expiresAtMs:now+env.REFRESH_TOKEN_TTL_SEC*1000}
  const tokens=await issueTokenPair({session,accessSecret:env.JWT_ACCESS_SECRET,refreshSecret:env.JWT_REFRESH_SECRET,accessTtlSec:env.ACCESS_TOKEN_TTL_SEC,refreshTtlSec:env.REFRESH_TOKEN_TTL_SEC})
  try {
    // Email uniqueness is enforced in the database. The entire account and first
    // session roll back together if another registration claims the same email.
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO users(id,status,display_name,primary_email_id,created_at_ms,updated_at_ms,last_login_at_ms) VALUES(?,'active',?,?,?,?,?)").bind(userId,payload.name,emailId,now,now,now),
      c.env.DB.prepare("INSERT INTO user_emails(id,user_id,email,normalized_email,is_primary,is_verified,source,created_at_ms,updated_at_ms) VALUES(?,?,?,?,1,0,'password',?,?)").bind(emailId,userId,payload.email,email,now,now),
      c.env.DB.prepare("INSERT INTO password_credentials(id,user_id,email_id,password_hash,password_algo,password_updated_at_ms,failed_attempts,must_reset_password,created_at_ms,updated_at_ms) VALUES(?,?,?,?,'bcrypt',?,0,0,?,?)").bind(uuidv7(),userId,emailId,hashed.passwordHash,now,now,now),
      c.env.DB.prepare("INSERT INTO user_role_bindings(id,user_id,role_id,status,granted_at_ms) VALUES(?,?,?,'active',?)").bind(uuidv7(),userId,role.role_id,now),
      c.env.DB.prepare("INSERT INTO auth_sessions(id,user_id,application_id,session_type,user_agent,ip,last_seen_at_ms,created_at_ms,expires_at_ms) VALUES(?,?,?,'web',?,?,?,?,?)").bind(sessionId,userId,role.application_id,getUserAgent(c),getIp(c),now,now,session.expiresAtMs),
      c.env.DB.prepare('INSERT INTO refresh_tokens(id,session_id,jti_hash,issued_at_ms,expires_at_ms) VALUES(?,?,?,?,?)').bind(tokens.refreshJti,sessionId,await hashTokenJti(tokens.refreshJti),now,session.expiresAtMs),
    ])
  } catch { throw unavailable() }
  try { await enrollNewUserTrial(c.env,userId) } catch { console.warn('New account trial enrollment deferred') }
  try { await recordGrowthAttribution(c.env,userId,payload.attribution) } catch { console.warn('Registration attribution deferred') }
  return WebRegisterResponseSchema.parse({accessToken:tokens.accessToken,refreshToken:tokens.refreshToken,tokenType:'Bearer',expiresInSec:env.ACCESS_TOKEN_TTL_SEC,refreshExpiresInSec:env.REFRESH_TOKEN_TTL_SEC,session})
}

export async function requestPasswordRecovery(c:AuthContext,input:WebRecoveryRequest) {
  const email=normalizeEmail(input.email)
  await limitWebAuth(c,'recovery',email)
  const user=await c.env.DB.prepare(recoverableUserSql).bind(email).first<{id:string}>()
  const id=uuidv7()
  await c.env.DB.prepare('INSERT INTO web_password_recovery_requests(id,normalized_email,contact,details,user_id,created_at_ms) VALUES(?,?,?,?,?,?)').bind(id,email,input.contact,input.details,user?.id??null,Date.now()).run()
  return {requestId:id,message:'申请已登记。请保留申请编号，管理员核实身份后会通过你提供的联系方式交付一次性恢复码；此提示不代表账户已被确认。'}
}
export async function listPasswordRecoveryRequests(c:AuthContext,page:number,pageSize:number) {
  const result=await c.env.DB.batch([
    c.env.DB.prepare('SELECT id,normalized_email AS email,contact,details,user_id AS userId,status,created_at_ms AS createdAtMs,reviewed_at_ms AS reviewedAtMs,expires_at_ms AS expiresAtMs,review_reason AS reviewReason FROM web_password_recovery_requests ORDER BY created_at_ms DESC,id DESC LIMIT ? OFFSET ?').bind(pageSize,(page-1)*pageSize),
    c.env.DB.prepare('SELECT COUNT(*) AS total FROM web_password_recovery_requests'),
  ])
  return {items:result[0]!.results,page,pageSize,total:Number((result[1]!.results[0] as {total:number}).total)}
}
export async function issuePasswordRecoveryToken(c:AuthContext,actorUserId:string,id:string,input:IssueRecoveryTokenRequest) {
  const row=await c.env.DB.prepare('SELECT normalized_email,user_id,status FROM web_password_recovery_requests WHERE id=?').bind(id).first<{normalized_email:string;user_id:string|null;status:string}>()
  if(!row||!row.user_id||!['pending','issued'].includes(row.status)) throw new AppError(BizCode.BIZ_CONFLICT,'此申请无法签发恢复码。',409)
  const eligible=await c.env.DB.prepare(recoverableUserSql).bind(row.normalized_email).first<{id:string}>()
  if(eligible?.id!==row.user_id) throw new AppError(BizCode.BIZ_CONFLICT,'账户当前不符合普通用户密码恢复条件。',409)
  const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('')
  const now=Date.now(),expiresAtMs=now+30*60_000
  const result=await c.env.DB.prepare("UPDATE web_password_recovery_requests SET status='issued',token_hash=?,expires_at_ms=?,reviewed_at_ms=?,reviewed_by_user_id=?,review_reason=? WHERE id=? AND status IN ('pending','issued') AND used_at_ms IS NULL").bind(await hashTokenJti(token),expiresAtMs,now,actorUserId,input.reason,id).run()
  if(!result.meta.changes) throw new AppError(BizCode.BIZ_CONFLICT,'申请状态已变化，请刷新。',409)
  c.header('Cache-Control','private, no-store')
  return {requestId:id,token,expiresAtMs}
}
export async function rejectPasswordRecovery(c:AuthContext,actorUserId:string,id:string,reason:string) {
  const result=await c.env.DB.prepare("UPDATE web_password_recovery_requests SET status='rejected',token_hash=NULL,expires_at_ms=NULL,reviewed_at_ms=?,reviewed_by_user_id=?,review_reason=? WHERE id=? AND status IN ('pending','issued')").bind(Date.now(),actorUserId,reason,id).run()
  if(!result.meta.changes) throw new AppError(BizCode.BIZ_CONFLICT,'申请已处理或不存在。',409)
  return {rejected:true as const}
}
export async function resetWebPassword(c:AuthContext,input:WebResetPasswordRequest) {
  await limitWebAuth(c,'reset')
  const tokenHash=await hashTokenJti(input.token)
  const request=await c.env.DB.prepare("SELECT r.id,r.user_id,e.id AS email_id FROM web_password_recovery_requests r JOIN user_emails e ON e.user_id=r.user_id AND e.normalized_email=r.normalized_email WHERE r.token_hash=? AND r.status='issued' AND r.used_at_ms IS NULL AND r.expires_at_ms>?").bind(tokenHash,Date.now()).first<{id:string;user_id:string;email_id:string}>()
  // Hash even an invalid token to keep failure timing independent of existence.
  const hashed=await hashPassword(input.password)
  if(!request) throw new AppError(BizCode.AUTH_UNAUTHORIZED,'恢复码无效、已使用或已过期。',401)
  const now=Date.now()
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO web_password_reset_consumptions(id,request_id,user_id,token_hash,created_at_ms) VALUES(?,?,?,?,?)').bind(uuidv7(),request.id,request.user_id,tokenHash,now),
      c.env.DB.prepare("UPDATE password_credentials SET password_hash=?,password_algo='bcrypt',password_updated_at_ms=?,failed_attempts=0,locked_until_ms=NULL,must_reset_password=0,updated_at_ms=? WHERE user_id=? AND email_id=?").bind(hashed.passwordHash,now,now,request.user_id,request.email_id),
      c.env.DB.prepare('UPDATE users SET updated_at_ms=? WHERE id=?').bind(now,request.user_id),
    ])
  } catch { throw new AppError(BizCode.AUTH_UNAUTHORIZED,'恢复码无效、已使用或已过期。',401) }
  return {reset:true as const}
}
