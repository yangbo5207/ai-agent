import { uuidv7 } from 'uuidv7'
import { BizCode } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { subscriptionBinding, type SubscriptionBindingRow } from './state'

const bindingColumns = `b.id AS bindingId,b.plan_snapshot_json AS planSnapshotJson,b.status,b.assigned_at_ms AS assignedAtMs,
  b.expires_at_ms AS expiresAtMs,b.credit_start_at_ms AS creditStartAtMs,
  (SELECT included_credit_units FROM subscription_plans WHERE id=b.subscription_plan_id) AS catalogCreditUnits,
  (SELECT units FROM credit_grants WHERE subscription_binding_id=b.id AND source='subscription' ORDER BY period_start_at_ms DESC LIMIT 1) AS latestAllowanceUnits,
  (SELECT period_start_at_ms FROM credit_grants WHERE subscription_binding_id=b.id AND source='subscription' ORDER BY period_start_at_ms DESC LIMIT 1) AS latestAllowancePeriodStartAtMs`

export async function getUserSubscriptionState(env: ApiBindings, userId: string, nowMs = Date.now()) {
  const [row, count] = await Promise.all([
    env.DB.prepare(`SELECT ${bindingColumns} FROM user_subscription_bindings b WHERE b.user_id=? ORDER BY b.assigned_at_ms DESC,b.id DESC LIMIT 1`).bind(userId).first<SubscriptionBindingRow>(),
    env.DB.prepare('SELECT COUNT(*) AS total FROM user_agent_companions WHERE user_id=?').bind(userId).first<{ total: number }>(),
  ])
  const current = row ? subscriptionBinding(row, nowMs) : null
  return { current, effective: current?.status === 'active' ? current : null, agentCount: Number(count?.total ?? 0) }
}

// Current periods receive only positive allowance differences; new periods use the catalog.
// The original cadence and dates stay fixed. SQL audits/ledger triggers make retries safe.
export async function syncUserSubscription(env: ApiBindings, userId?: string, nowMs = Date.now(), options: {
  planId?: string; actorUserId?: string; expectedCatalogUpdatedAtMs?: number
} = {}) {
  await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO credit_accounts(user_id)
      SELECT b.user_id FROM user_subscription_bindings b JOIN users u ON u.id=b.user_id
      JOIN subscription_plans p ON p.id=b.subscription_plan_id
      WHERE (b.credit_start_at_ms IS NULL OR json_extract(b.plan_snapshot_json,'$.includedCreditUnits') IS 0)
        AND b.status='active' AND u.status='active' AND p.included_credit_units>0
        AND (b.expires_at_ms IS NULL OR b.expires_at_ms>?) AND (? IS NULL OR b.user_id=?)
        AND (? IS NULL OR b.subscription_plan_id=?)
        AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
        AND NOT EXISTS(SELECT 1 FROM credit_grants g WHERE g.subscription_binding_id=b.id AND g.source='subscription')`)
      .bind(nowMs, userId ?? null, userId ?? null, options.planId ?? null, options.planId ?? null),
    env.DB.prepare(`UPDATE user_subscription_bindings AS b SET
      plan_snapshot_json=(SELECT json_set(b.plan_snapshot_json,'$.includedCreditUnits',p.included_credit_units)
        FROM subscription_plans p WHERE p.id=b.subscription_plan_id),
      credit_start_at_ms=COALESCE(credit_start_at_ms,assigned_at_ms)
      WHERE (credit_start_at_ms IS NULL OR json_extract(plan_snapshot_json,'$.includedCreditUnits') IS 0)
        AND status='active' AND (expires_at_ms IS NULL OR expires_at_ms>?)
        AND (expires_at_ms IS NULL OR expires_at_ms>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
        AND (? IS NULL OR user_id=?) AND EXISTS(SELECT 1 FROM users u WHERE u.id=b.user_id AND u.status='active')
        AND (? IS NULL OR b.subscription_plan_id=?)
        AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
        AND EXISTS(SELECT 1 FROM subscription_plans p WHERE p.id=b.subscription_plan_id AND p.included_credit_units>0)
        AND NOT EXISTS(SELECT 1 FROM credit_grants g WHERE g.subscription_binding_id=b.id AND g.source='subscription')`)
      .bind(nowMs, userId ?? null, userId ?? null, options.planId ?? null, options.planId ?? null),
    env.DB.prepare(`WITH eligible AS (
      SELECT b.*,p.included_credit_units AS units,
        json_extract(plan_snapshot_json,'$.grantIntervalDays')*86400000 AS interval_ms
      FROM user_subscription_bindings b JOIN users u ON u.id=b.user_id
      JOIN subscription_plans p ON p.id=b.subscription_plan_id
      WHERE b.status='active' AND u.status='active' AND credit_start_at_ms IS NOT NULL AND credit_start_at_ms<=?
        AND (b.expires_at_ms IS NULL OR b.expires_at_ms>?) AND (? IS NULL OR b.user_id=?)
        AND (? IS NULL OR b.subscription_plan_id=?)
        AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
        AND json_type(plan_snapshot_json,'$.includedCreditUnits')='integer' AND p.included_credit_units>0
    ), periods AS (
      SELECT *,credit_start_at_ms+CASE WHEN interval_ms IS NULL THEN 0 ELSE CAST((?-credit_start_at_ms)/interval_ms AS INTEGER)*interval_ms END AS period_start
      FROM eligible
    ) INSERT INTO credit_grants(id,user_id,kind,units,cash_amount_micros,expires_at_ms,idempotency_key,request_hash,reason,actor_user_id,created_at_ms,source,subscription_binding_id,period_start_at_ms)
      SELECT 'subscription:'||id||':'||period_start,user_id,'promo',units,0,
        CASE WHEN interval_ms IS NULL THEN expires_at_ms ELSE MIN(COALESCE(expires_at_ms,9223372036854775807),period_start+interval_ms) END,
        'subscription:'||id||':'||period_start,json_set(plan_snapshot_json,'$.includedCreditUnits',units),
        CASE WHEN assigned_by_user_id IS NULL THEN 'Automatic legacy subscription allowance; account owner attribution, no administrator recorded'
          ELSE 'Automatic subscription period allowance; original assignment attribution' END,
        COALESCE(assigned_by_user_id,user_id),?,'subscription',id,period_start
      FROM periods WHERE 1 ON CONFLICT(user_id,idempotency_key) DO NOTHING`)
      .bind(nowMs, nowMs, userId ?? null, userId ?? null, options.planId ?? null, options.planId ?? null, nowMs, nowMs),
    env.DB.prepare(`WITH allowance_adjustment AS (SELECT ? AS now_ms,? AS actor_user_id,? AS catalog_updated_at_ms)
      INSERT INTO subscription_allowance_adjustments(id,grant_id,from_units,to_units,catalog_updated_at_ms,actor_user_id,created_at_ms)
      SELECT lower(hex(randomblob(16))),g.id,g.units,p.included_credit_units,p.updated_at_ms,
        CASE WHEN p.updated_at_ms=c.catalog_updated_at_ms THEN c.actor_user_id ELSE NULL END,c.now_ms
      FROM credit_grants g JOIN user_subscription_bindings b ON b.id=g.subscription_binding_id AND b.user_id=g.user_id
      JOIN subscription_plans p ON p.id=b.subscription_plan_id JOIN users u ON u.id=b.user_id
      CROSS JOIN allowance_adjustment c
      WHERE g.source='subscription' AND g.kind='promo' AND g.cash_amount_micros=0 AND p.included_credit_units>g.units
        AND b.status='active' AND u.status='active' AND b.credit_start_at_ms<=c.now_ms
        AND (b.expires_at_ms IS NULL OR b.expires_at_ms>c.now_ms) AND (g.expires_at_ms IS NULL OR g.expires_at_ms>c.now_ms)
        AND b.id=(SELECT id FROM user_subscription_bindings WHERE user_id=b.user_id ORDER BY assigned_at_ms DESC,id DESC LIMIT 1)
        AND g.period_start_at_ms=b.credit_start_at_ms+CASE WHEN json_extract(b.plan_snapshot_json,'$.grantIntervalDays') IS NULL THEN 0
          ELSE CAST((c.now_ms-b.credit_start_at_ms)/(json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000) AS INTEGER)
            *json_extract(b.plan_snapshot_json,'$.grantIntervalDays')*86400000 END
        AND (? IS NULL OR b.user_id=?) AND (? IS NULL OR b.subscription_plan_id=?)`)
      .bind(nowMs, options.actorUserId ?? null, options.expectedCatalogUpdatedAtMs ?? null, userId ?? null, userId ?? null, options.planId ?? null, options.planId ?? null),
    env.DB.prepare(`INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,created_at_ms)
      SELECT lower(hex(randomblob(16))),user_id,id,'expire',-available_units,0,0,'Grant expired',? FROM credit_grants
      WHERE (? IS NULL OR user_id=?) AND available_units>0 AND expires_at_ms IS NOT NULL AND expires_at_ms<=?`)
      .bind(nowMs, userId ?? null, userId ?? null, nowMs),
  ])
}

type MutationInput = {
  action: 'assign' | 'renew' | 'revoke'; userId: string; planId?: string; normalizedEmail?: string;
  expectedBindingId: string | null; expectedPlanUpdatedAtMs?: number;
  expectedBindingStatus: 'active' | 'expired' | 'revoked' | null;
  actorUserId: string; actorSessionId: string; reason: string; idempotencyKey: string
  planRequestReview?: { requestId: string; expectedUpdatedAtMs: number }
}
type MutationRow = { user_id: string; plan_id: string; request_hash: string; changed: number }

export async function mutateUserSubscription(env: ApiBindings, input: MutationInput) {
  const requestHash = JSON.stringify({ action: input.action, userId: input.userId, planId: input.planId ?? null,
    normalizedEmail: input.normalizedEmail ?? null, expectedBindingId: input.expectedBindingId,
    expectedBindingStatus: input.expectedBindingStatus,
    ...(input.planRequestReview ? { planRequestReview: input.planRequestReview } : {}),
    expectedPlanUpdatedAtMs: input.expectedPlanUpdatedAtMs ?? null, reason: input.reason })
  const conflict = () => new AppError(BizCode.BIZ_CONFLICT, '用户、套餐配置或当前订阅已变化，请重新查询并确认；同一操作标识不能更改用途。', 409)
  const replay = async () => {
    const previous = await env.DB.prepare('SELECT user_id,plan_id,request_hash,changed FROM subscription_mutations WHERE actor_user_id=? AND idempotency_key=?')
      .bind(input.actorUserId, input.idempotencyKey).first<MutationRow>()
    if (!previous) return null
    if (previous.request_hash !== requestHash) throw conflict()
    return { success: true as const, userId: previous.user_id, planId: previous.plan_id, changed: false }
  }
  const previous = await replay()
  if (previous) return previous
  const current = input.expectedBindingId ? await env.DB.prepare('SELECT subscription_plan_id,assigned_at_ms FROM user_subscription_bindings WHERE id=? AND user_id=?')
    .bind(input.expectedBindingId, input.userId).first<{ subscription_plan_id: string; assigned_at_ms: number }>() : null
  const planId = input.action === 'assign' ? input.planId : current?.subscription_plan_id
  if (!planId) throw conflict()
  const id = uuidv7(), now = Math.max(Date.now(), (current?.assigned_at_ms ?? -1) + 1, (input.planRequestReview?.expectedUpdatedAtMs ?? -1) + 1)
  try {
    // Validation, revocation, immutable snapshot, first grant and its ledger entry all run
    // in this one statement's transaction. Failed grant insertion rolls everything back.
    const mutation = env.DB.prepare(`INSERT INTO subscription_mutations
      (id,idempotency_key,request_hash,actor_user_id,actor_session_id,user_id,normalized_email,action,plan_id,
       expected_binding_id,expected_binding_status,expected_plan_updated_at_ms,new_binding_id,changed,reason,created_at_ms)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,CASE WHEN ?='renew' THEN 1
        WHEN ?='revoke' THEN EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=? AND status='active')
        ELSE NOT EXISTS(SELECT 1 FROM user_subscription_bindings WHERE id=? AND subscription_plan_id=?) END,?,?`)
      .bind(id, input.idempotencyKey, requestHash, input.actorUserId, input.actorSessionId, input.userId, input.normalizedEmail ?? null,
        input.action, planId, input.expectedBindingId, input.expectedBindingStatus, input.expectedPlanUpdatedAtMs ?? null, uuidv7(), input.action, input.action,
        input.expectedBindingId, input.expectedBindingId, planId, input.reason, now)
    if (input.planRequestReview) {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO growth_plan_request_reviews(id,request_id,expected_updated_at_ms,status,note,actor_user_id,actor_session_id,created_at_ms)
          VALUES(?,?,?,'approved',?,?,?,?)`).bind(uuidv7(),input.planRequestReview.requestId,input.planRequestReview.expectedUpdatedAtMs,input.reason,input.actorUserId,input.actorSessionId,now),
        mutation,
      ])
    } else await mutation.run()
  } catch {
    const raced = await replay()
    if (raced) return raced
    throw conflict()
  }
  const result = await env.DB.prepare('SELECT changed FROM subscription_mutations WHERE id=?').bind(id).first<{ changed: number }>()
  return { success: true as const, userId: input.userId, planId, changed: !!result?.changed }
}
