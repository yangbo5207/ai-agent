import { uuidv7 } from 'uuidv7'
import {
  BizCode, GrowthConfigSchema, GrowthCatalogResponseSchema, GrowthPlanRequestSchema, GrowthAnalyticsResponseSchema,
  GrowthAttributionSchema, type GrowthAttribution, type UpdateGrowthConfigRequest, type CreateGrowthPlanRequest,
  type ReviewGrowthPlanRequest, type GrowthEventRequest,
} from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { getUserSubscriptionState, mutateUserSubscription } from '@/subscription/service'

export const growthConflict = () => new AppError(BizCode.BIZ_CONFLICT, '内容、套餐或申请状态已变化，请刷新后重新确认。', 409)
export const growthNotFound = () => new AppError(BizCode.COMMON_NOT_FOUND, '内容不存在或已停止公开。', 404)
export const publicCompanionCondition = "a.visibility='public' AND a.status='published' AND u.status='active'"

export async function getGrowthConfig(env: ApiBindings) {
  const row = await env.DB.prepare("SELECT payload_json,updated_at_ms FROM growth_config WHERE id='global'")
    .first<{ payload_json: string; updated_at_ms: number }>()
  if (!row) throw growthNotFound()
  return { config: GrowthConfigSchema.parse(JSON.parse(row.payload_json)), updatedAtMs: row.updated_at_ms }
}

export async function updateGrowthConfig(env: ApiBindings, actorUserId: string, input: UpdateGrowthConfigRequest) {
  const ids = [...new Set([...input.config.curatedCompanionIds, ...input.config.scenarios.flatMap(s => s.agentId ? [s.agentId] : [])])]
  if (input.config.scenarios.some(s => s.agentId && !input.config.curatedCompanionIds.includes(s.agentId))) {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '场景伙伴必须包含在已审核的精选伙伴中。', 422)
  }
  if (ids.length) {
    const found = await env.DB.prepare(`SELECT a.id FROM user_agent_companions a JOIN users u ON u.id=a.user_id WHERE ${publicCompanionCondition} AND a.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()
    if (found.results.length !== ids.length) throw new AppError(BizCode.COMMON_INVALID_REQUEST, '精选伙伴必须已公开发布且作者账号有效。', 422)
  }
  if (input.config.trialEnabled) {
    const plan = await env.DB.prepare("SELECT id FROM subscription_plans WHERE id=? AND status='active' AND CAST(price AS REAL)=0 AND duration_days IS NOT NULL").bind(input.config.trialPlanId).first()
    if (!plan) throw new AppError(BizCode.COMMON_INVALID_REQUEST, '请选择已启用、价格为零且设置有效天数的试用套餐。', 422)
  }
  const now = Math.max(Date.now(), input.expectedUpdatedAtMs + 1), payload = JSON.stringify(input.config)
  const result = await env.DB.batch([
    env.DB.prepare(`UPDATE growth_config SET payload_json=?,updated_at_ms=?,updated_by_user_id=?,
      trial_enabled_at_ms=CASE WHEN ?=0 THEN NULL WHEN trial_enabled_at_ms IS NULL THEN ? ELSE trial_enabled_at_ms END
      WHERE id='global' AND updated_at_ms=?`).bind(payload, now, actorUserId, Number(input.config.trialEnabled), now, input.expectedUpdatedAtMs),
    env.DB.prepare('INSERT INTO growth_config_audit(id,actor_user_id,payload_json,created_at_ms) SELECT ?,?,?,? WHERE changes()=1').bind(uuidv7(), actorUserId, payload, now),
  ])
  if (!result[0]!.meta.changes) throw growthConflict()
  return { config: input.config, updatedAtMs: now }
}

export async function getGrowthCatalog(env: ApiBindings) {
  const { config } = await getGrowthConfig(env)
  const now = Date.now()
  const { results } = await env.DB.prepare(`SELECT a.id,a.name,COALESCE(a.description,a.headline,'') AS description,
    COALESCE(a.opening_message,'') AS openingMessage,a.image_key AS imageKey
    FROM user_agent_companions a JOIN users u ON u.id=a.user_id JOIN json_each(?) curated ON curated.value=a.id
    WHERE ${publicCompanionCondition} ORDER BY CAST(curated.key AS INTEGER)`).bind(JSON.stringify(config.curatedCompanionIds))
    .all<{ id: string; name: string; description: string; openingMessage: string; imageKey: string | null }>()
  const companions = results.map(row => ({ id: row.id, name: row.name.slice(0,120), description: row.description.slice(0,1000), openingMessage: row.openingMessage.slice(0,1000),
    imageUrl: row.imageKey ? `/public/growth/companions/${encodeURIComponent(row.id)}/image` : null }))
  const scenarios = config.scenarios.filter(s => !s.agentId || companions.some(a => a.id === s.agentId))
  const trial = config.trialEnabled ? await env.DB.prepare(`SELECT id AS planId,name,included_credit_units AS includedCreditUnits,duration_days AS durationDays,max_agents AS maxAgents
    FROM subscription_plans WHERE id=? AND status='active' AND CAST(price AS REAL)=0 AND duration_days IS NOT NULL`).bind(config.trialPlanId).first() : null
  return GrowthCatalogResponseSchema.parse({ landingTitle: config.landingTitle, landingDescription: config.landingDescription,
    companions, scenarios, imageTemplates: config.imageTemplates, trial: trial ? { ...trial, messageLimit: config.trialMessageLimit, imageLimit: config.trialImageLimit } : null,
    campaigns: config.campaigns.filter(c => c.enabled && c.startsAtMs <= now && now < c.endsAtMs && (!c.scenarioId || scenarios.some(s => s.id === c.scenarioId))),
  })
}

export async function publicGrowthPortrait(env: ApiBindings, id: string) {
  const row = await env.DB.prepare(`SELECT a.image_key AS imageKey FROM user_agent_companions a JOIN users u ON u.id=a.user_id
    WHERE a.id=? AND ${publicCompanionCondition} AND EXISTS(SELECT 1 FROM growth_config c,json_each(c.payload_json,'$.curatedCompanionIds') x WHERE x.value=a.id)`)
    .bind(id).first<{ imageKey: string | null }>()
  if (!row?.imageKey) throw growthNotFound()
  return safeGrowthImage(env, row.imageKey)
}

export async function safeGrowthImage(env: ApiBindings, key: string) {
  const object = await env.AVATAR_BUCKET.get(key)
  if (!object || !['image/png','image/jpeg','image/webp'].includes(object.httpMetadata?.contentType ?? '')) throw growthNotFound()
  return new Response(object.body, { headers: {
    'Content-Type': object.httpMetadata!.contentType!, 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline; filename="companion-image"',
    'Referrer-Policy': 'no-referrer',
  } })
}

export async function enrollNewUserTrial(env: ApiBindings, userId: string) {
  const now = Date.now()
  await env.DB.prepare(`INSERT INTO growth_trial_enrollments(user_id,binding_id,plan_id,config_updated_at_ms,created_at_ms,message_limit,image_limit)
    SELECT u.id,?,p.id,c.updated_at_ms,?,COALESCE(json_extract(c.payload_json,'$.trialMessageLimit'),20),COALESCE(json_extract(c.payload_json,'$.trialImageLimit'),1) FROM users u JOIN growth_config c ON c.id='global'
    JOIN subscription_plans p ON p.id=json_extract(c.payload_json,'$.trialPlanId')
    WHERE u.id=? AND u.status='active' AND json_extract(c.payload_json,'$.trialEnabled')=1 AND u.created_at_ms>=c.trial_enabled_at_ms
      AND p.status='active' AND CAST(p.price AS REAL)=0 AND p.duration_days IS NOT NULL
      AND EXISTS(SELECT 1 FROM user_role_bindings rb JOIN roles r ON r.id=rb.role_id JOIN applications a ON a.id=r.application_id
        WHERE rb.user_id=u.id AND rb.status='active' AND r.status='active' AND a.code='web' AND a.status='active')
      AND NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE user_id=u.id)
      AND NOT EXISTS(SELECT 1 FROM growth_trial_enrollments WHERE user_id=u.id)
    ON CONFLICT(user_id) DO NOTHING`).bind(uuidv7(), now, userId).run()
  const enrolled = await env.DB.prepare('SELECT user_id FROM growth_trial_enrollments WHERE user_id=?').bind(userId).first()
  return { enrolled: !!enrolled }
}

export async function recordGrowthAttribution(env: ApiBindings, userId: string, input?: GrowthAttribution) {
  const attribution = GrowthAttributionSchema.parse(input ?? { anonymousId: `user_${userId}`, source: 'direct' })
  await env.DB.prepare(`INSERT INTO growth_attributions(user_id,anonymous_id,source,medium,campaign,referral,created_at_ms)
    SELECT id,?,?,?,?,?,? FROM users WHERE id=? ON CONFLICT(user_id) DO NOTHING`)
    .bind(attribution.anonymousId, attribution.source, attribution.medium, attribution.campaign, attribution.referral, Date.now(), userId).run()
}

export async function getTrialAllowanceBlock(env: ApiBindings, userId: string, scene: string): Promise<string | null> {
  const image = ['image','image_generation'].includes(scene)
  if (!image && !['single_chat','group_chat'].includes(scene)) return null
  const scenes = image ? "'image','image_generation'" : "'single_chat','group_chat'"
  const row = await env.DB.prepare(`SELECT t.message_limit AS messageLimit,t.image_limit AS imageLimit,
    (SELECT COUNT(*) FROM billing_operations o WHERE o.subscription_binding_id=t.binding_id AND o.credential_source='platform' AND o.scene IN (${scenes})
     AND (o.status IN ('reserved','running','reconciling') OR o.delivered=1)) AS used
    FROM growth_trial_enrollments t JOIN user_subscription_bindings b ON b.id=t.binding_id
    WHERE t.user_id=? AND b.status='active' AND (b.expires_at_ms IS NULL OR b.expires_at_ms>?)`).bind(userId,Date.now())
    .first<{ messageLimit: number; imageLimit: number; used: number }>()
  return row && row.used >= (image ? row.imageLimit : row.messageLimit) ? `本次试用的${image ? '生图' : '聊天'}次数已用完或正在处理中，请查看套餐申请。` : null
}

const requestSelect = `SELECT r.id,r.user_id AS userId,COALESCE(u.display_name,u.id) AS userName,e.email AS userEmail,
  r.plan_id AS planId,r.plan_name AS planName,r.plan_price AS planPrice,r.note,r.status,r.review_note AS reviewNote,
  r.created_at_ms AS createdAtMs,r.updated_at_ms AS updatedAtMs,r.reviewed_at_ms AS reviewedAtMs,
  r.expected_binding_id AS expectedBindingId,r.expected_binding_status AS expectedBindingStatus,r.expected_plan_updated_at_ms AS expectedPlanUpdatedAtMs
  FROM growth_plan_requests r JOIN users u ON u.id=r.user_id LEFT JOIN user_emails e ON e.id=u.primary_email_id`
export async function listGrowthPlanRequests(env: ApiBindings, userId?: string) {
  const result = await env.DB.prepare(`${requestSelect} WHERE (? IS NULL OR r.user_id=?)
    ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'needs_info' THEN 1 ELSE 2 END,r.updated_at_ms DESC LIMIT 100`).bind(userId ?? null, userId ?? null).all()
  return { items: result.results.map(row => GrowthPlanRequestSchema.parse(row)) }
}
async function getPlanRequest(env: ApiBindings, id: string) {
  const row = await env.DB.prepare(`${requestSelect} WHERE r.id=?`).bind(id).first()
  if (!row) throw growthNotFound()
  return GrowthPlanRequestSchema.parse(row)
}
export async function createGrowthPlanRequest(env: ApiBindings, userId: string, input: CreateGrowthPlanRequest) {
  const { config } = await getGrowthConfig(env)
  if (input.planId === config.trialPlanId) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'试用仅为符合条件的新账号自动开通一次，请选择正式套餐。',422)
  const existing = await env.DB.prepare("SELECT id,status,updated_at_ms FROM growth_plan_requests WHERE user_id=? AND plan_id=? AND status IN ('pending','needs_info')")
    .bind(userId, input.planId).first<{ id: string; status: string; updated_at_ms: number }>()
  if (existing?.status === 'pending') return getPlanRequest(env, existing.id)
  const { current } = await getUserSubscriptionState(env, userId)
  if (current?.plan.id === input.planId) throw new AppError(BizCode.BIZ_RULE_VIOLATION, '当前或最近一次已经是该套餐；如需重新开始周期，请联系管理员办理续期。', 422)
  const plan = await env.DB.prepare("SELECT id,name,price,updated_at_ms FROM subscription_plans WHERE id=? AND status='active'").bind(input.planId)
    .first<{ id: string; name: string; price: string; updated_at_ms: number }>()
  if (!plan) throw growthNotFound()
  const id = existing?.id ?? uuidv7(), now = Math.max(Date.now(), (existing?.updated_at_ms ?? 0) + 1)
  const state = [current?.bindingId ?? null, current?.status ?? null, plan.updated_at_ms]
  if (existing) {
    const updated = await env.DB.prepare(`UPDATE growth_plan_requests SET note=?,plan_name=?,plan_price=?,expected_binding_id=?,expected_binding_status=?,expected_plan_updated_at_ms=?,
      status='pending',review_note=NULL,reviewed_at_ms=NULL,reviewed_by_user_id=NULL,updated_at_ms=? WHERE id=? AND user_id=? AND status='needs_info' AND updated_at_ms=?
      AND EXISTS(SELECT 1 FROM subscription_plans WHERE id=? AND status='active' AND updated_at_ms=?)`)
      .bind(input.note, plan.name, plan.price, ...state, now, id, userId, existing.updated_at_ms, plan.id, plan.updated_at_ms).run()
    if (!updated.meta.changes) throw growthConflict()
  } else {
    try {
      const inserted = await env.DB.prepare(`INSERT INTO growth_plan_requests(id,user_id,plan_id,plan_name,plan_price,note,status,expected_binding_id,expected_binding_status,expected_plan_updated_at_ms,created_at_ms,updated_at_ms)
        SELECT ?,?,?,?,?,?,'pending',?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND status='active')
        AND EXISTS(SELECT 1 FROM subscription_plans WHERE id=? AND status='active' AND updated_at_ms=?)
        AND (SELECT COUNT(*) FROM growth_plan_requests WHERE user_id=? AND status IN ('pending','needs_info'))<20`)
        .bind(id,userId,plan.id,plan.name,plan.price,input.note,...state,now,now,userId,plan.id,plan.updated_at_ms,userId).run()
      if (!inserted.meta.changes) throw growthConflict()
    } catch {
      const raced = await env.DB.prepare("SELECT id FROM growth_plan_requests WHERE user_id=? AND plan_id=? AND status IN ('pending','needs_info')").bind(userId,plan.id).first<{ id: string }>()
      if (raced) return getPlanRequest(env,raced.id)
      throw growthConflict()
    }
  }
  return getPlanRequest(env,id)
}

export async function reviewGrowthPlanRequest(env: ApiBindings, actor: { sub: string; sid: string }, id: string, input: ReviewGrowthPlanRequest) {
  const request = await getPlanRequest(env,id)
  const replay = await env.DB.prepare('SELECT id FROM growth_plan_request_reviews WHERE request_id=? AND expected_updated_at_ms=? AND status=? AND note=? AND actor_user_id=?')
    .bind(id,input.expectedUpdatedAtMs,input.status,input.note,actor.sub).first()
  if (replay) return request
  if (request.updatedAtMs !== input.expectedUpdatedAtMs || !['pending','needs_info'].includes(request.status)) throw growthConflict()
  if (input.status === 'approved') {
    await mutateUserSubscription(env, { action: 'assign', userId: request.userId, planId: request.planId,
      expectedBindingId: request.expectedBindingId, expectedBindingStatus: request.expectedBindingStatus,
      expectedPlanUpdatedAtMs: request.expectedPlanUpdatedAtMs, actorUserId: actor.sub, actorSessionId: actor.sid,
      reason: input.note, idempotencyKey: `growth-request:${id}:${input.expectedUpdatedAtMs}`,
      planRequestReview: { requestId: id, expectedUpdatedAtMs: input.expectedUpdatedAtMs },
    })
  } else {
    try {
      await env.DB.prepare(`INSERT INTO growth_plan_request_reviews(id,request_id,expected_updated_at_ms,status,note,actor_user_id,actor_session_id,created_at_ms)
        VALUES(?,?,?,?,?,?,?,?)`).bind(uuidv7(),id,input.expectedUpdatedAtMs,input.status,input.note,actor.sub,actor.sid,Math.max(Date.now(),input.expectedUpdatedAtMs+1)).run()
    } catch { throw growthConflict() }
  }
  return getPlanRequest(env,id)
}

export async function recordGrowthEvent(env: ApiBindings, input: GrowthEventRequest, ip: string, userId?: string) {
  const now = Date.now(), day = Math.floor(now / 86_400_000)
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${env.JWT_ACCESS_SECRET}:${day}:${ip || input.attribution.anonymousId}`))
  const rateKey = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('')
  const a = input.attribution
  const inserted = await env.DB.prepare(`INSERT INTO growth_events(id,name,anonymous_id,user_id,source,medium,campaign,referral,target_id,rate_key,created_at_ms)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM growth_events WHERE rate_key=? AND created_at_ms>?)<60
    ON CONFLICT(id) DO NOTHING`).bind(input.eventId,input.name,a.anonymousId,userId??null,a.source,a.medium,a.campaign,a.referral,input.targetId??null,rateKey,now,rateKey,now-60_000).run()
  // Duplicate or throttled telemetry is deliberately a successful no-op, never a billing signal.
  return { accepted: !!inserted.meta.changes }
}

export async function getGrowthAnalytics(env: ApiBindings) {
  const now = Date.now(), since = now-30*86_400_000
  const cohort = `SELECT u.id,u.created_at_ms FROM users u WHERE u.created_at_ms>=? AND EXISTS(SELECT 1 FROM user_role_bindings b JOIN roles r ON r.id=b.role_id JOIN applications a ON a.id=r.application_id WHERE b.user_id=u.id AND a.code='web')`
  const delivered = "o.delivered=1 AND o.scene IN ('single_chat','group_chat','image','image_generation')"
  const [funnel,retention,channels,duration] = await Promise.all([
    env.DB.prepare(`WITH cohort AS (${cohort}) SELECT
      (SELECT COUNT(DISTINCT anonymous_id) FROM growth_events WHERE name='landing_view' AND created_at_ms>=?) AS visitors,
      (SELECT COUNT(*) FROM cohort) AS registrations,
      (SELECT COUNT(*) FROM cohort c WHERE EXISTS(SELECT 1 FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.scene IN ('single_chat','group_chat'))) AS firstChats,
      (SELECT COUNT(*) FROM cohort c WHERE (SELECT COUNT(*) FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.scene IN ('single_chat','group_chat'))>=3) AS threeRoundChats,
      (SELECT COUNT(*) FROM cohort c WHERE EXISTS(SELECT 1 FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.scene IN ('image','image_generation'))) AS firstImages,
      (SELECT COUNT(*) FROM growth_plan_requests WHERE created_at_ms>=?) AS planRequests,
      (SELECT COUNT(*) FROM growth_plan_requests WHERE status='approved' AND reviewed_at_ms>=?) AS approvals,
      (SELECT COUNT(*) FROM growth_trial_enrollments WHERE created_at_ms>=?) AS trialEnrollments`).bind(since,since,since,since,since).first(),
    env.DB.prepare(`WITH cohort AS (${cohort}) SELECT
      COUNT(CASE WHEN c.created_at_ms+172800000<=? THEN 1 END) AS day1Eligible,
      COUNT(CASE WHEN c.created_at_ms+172800000<=? AND EXISTS(SELECT 1 FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.created_at_ms>=c.created_at_ms+86400000 AND o.created_at_ms<c.created_at_ms+172800000) THEN 1 END) AS day1Returned,
      COUNT(CASE WHEN c.created_at_ms+691200000<=? THEN 1 END) AS day7Eligible,
      COUNT(CASE WHEN c.created_at_ms+691200000<=? AND EXISTS(SELECT 1 FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.created_at_ms>=c.created_at_ms+604800000 AND o.created_at_ms<c.created_at_ms+691200000) THEN 1 END) AS day7Returned FROM cohort c`).bind(since,now,now,now,now).first(),
    env.DB.prepare(`WITH cohort AS (${cohort}), channels AS (
      SELECT source,medium,campaign FROM growth_events WHERE created_at_ms>=?
      UNION SELECT COALESCE(a.source,'direct'),COALESCE(a.medium,''),COALESCE(a.campaign,'') FROM cohort c LEFT JOIN growth_attributions a ON a.user_id=c.id
    ) SELECT ch.source,ch.medium,ch.campaign,
      (SELECT COUNT(DISTINCT anonymous_id) FROM growth_events e WHERE e.name='landing_view' AND e.created_at_ms>=? AND e.source=ch.source AND e.medium=ch.medium AND e.campaign=ch.campaign) AS visitors,
      COUNT(c.id) AS registrations,
      COUNT(CASE WHEN EXISTS(SELECT 1 FROM billing_operations o WHERE o.user_id=c.id AND ${delivered} AND o.scene IN ('single_chat','group_chat')) THEN 1 END) AS firstChats,
      COUNT(CASE WHEN EXISTS(SELECT 1 FROM growth_plan_requests r WHERE r.user_id=c.id AND r.status='approved' AND r.reviewed_at_ms>=?) THEN 1 END) AS approvals
      FROM channels ch LEFT JOIN (SELECT c.*,COALESCE(a.source,'direct') AS source,COALESCE(a.medium,'') AS medium,COALESCE(a.campaign,'') AS campaign FROM cohort c LEFT JOIN growth_attributions a ON a.user_id=c.id) c
      ON c.source=ch.source AND c.medium=ch.medium AND c.campaign=ch.campaign GROUP BY ch.source,ch.medium,ch.campaign ORDER BY registrations DESC,visitors DESC LIMIT 100`).bind(since,since,since,since).all(),
    env.DB.prepare("SELECT CAST(AVG(reviewed_at_ms-created_at_ms) AS INTEGER) AS value FROM growth_plan_requests WHERE status='approved' AND reviewed_at_ms>=?").bind(since).first<{ value: number | null }>(),
  ])
  return GrowthAnalyticsResponseSchema.parse({ generatedAtMs: now,funnel,retention,channels: channels.results,averageApprovalMs: duration?.value??null })
}
