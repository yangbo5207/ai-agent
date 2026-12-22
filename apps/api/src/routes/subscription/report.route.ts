import { Hono } from 'hono'
import { SubscriptionReportResponseSchema, buildSuccess } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { createApiMeta } from '@/lib/api-meta'
import { syncUserSubscription } from '@/subscription/service'

const route = new Hono<{ Bindings: ApiBindings }>()
route.get('/', async (c) => {
  await requireBillingIdentity(c, 'admin')
  await syncUserSubscription(c.env)
  const now = Date.now()
  const { results } = await c.env.DB.prepare(`
    WITH subjects AS (
      SELECT p.id AS planId,p.name AS planName FROM subscription_plans p
      WHERE p.status!='deleted' OR EXISTS(SELECT 1 FROM user_subscription_bindings b WHERE b.subscription_plan_id=p.id)
      UNION ALL SELECT NULL,'无套餐或接入前记录'
    ), bindings AS (
      SELECT subscription_plan_id AS plan_id,COUNT(*) AS count
      FROM user_subscription_bindings WHERE status='active' AND (expires_at_ms IS NULL OR expires_at_ms>?)
      GROUP BY subscription_plan_id
    ), grants AS (
      SELECT b.subscription_plan_id AS plan_id,SUM(g.units) AS units
      FROM credit_grants g JOIN user_subscription_bindings b ON b.id=g.subscription_binding_id
      WHERE g.source='subscription' GROUP BY b.subscription_plan_id
    ), attributed AS (
      SELECT o.*,b.subscription_plan_id AS plan_id FROM billing_operations o
      LEFT JOIN user_subscription_bindings b ON b.id=o.subscription_binding_id
    ), operations AS (
      SELECT plan_id,SUM(CASE WHEN scene!='internal' THEN 1 ELSE 0 END) AS count,SUM(charged_units) AS charged,SUM(refunded_units) AS refunded
      FROM attributed GROUP BY plan_id
    ), revenue AS (
      SELECT o.plan_id,SUM(l.revenue_micros) AS micros FROM credit_ledger l
      JOIN attributed o ON o.id=l.operation_id GROUP BY o.plan_id
    ), costs AS (
      SELECT o.plan_id,SUM(COALESCE(u.cost_micros,0)) AS micros,
        SUM(CASE WHEN u.cost_micros IS NULL THEN 1 ELSE 0 END) AS unknown_calls,
        SUM(CASE WHEN json_extract(p.payload_json,'$.procurementStatus')='estimated' THEN 1 ELSE 0 END) AS estimated_calls
      FROM model_usage_events u JOIN attributed o ON o.id=u.operation_id
      LEFT JOIN billing_price_versions p ON p.id=o.price_version_id
      WHERE u.credential_source='platform' GROUP BY o.plan_id
    )
    SELECT s.planId,s.planName,COALESCE(b.count,0) AS activeBindings,
      COALESCE(g.units,0) AS grantedUnits,COALESCE(o.count,0) AS operations,
      COALESCE(o.charged,0) AS chargedUnits,COALESCE(o.refunded,0) AS refundedUnits,
      COALESCE(r.micros,0) AS recognizedRevenueMicros,COALESCE(c.micros,0) AS knownCostMicros,
      COALESCE(c.unknown_calls,0) AS unknownCostCalls,COALESCE(c.estimated_calls,0) AS estimatedCostCalls
    FROM subjects s LEFT JOIN bindings b ON b.plan_id IS s.planId
    LEFT JOIN grants g ON g.plan_id IS s.planId LEFT JOIN operations o ON o.plan_id IS s.planId
    LEFT JOIN revenue r ON r.plan_id IS s.planId LEFT JOIN costs c ON c.plan_id IS s.planId
    ORDER BY activeBindings DESC,s.planName
  `).bind(now).all()
  return c.json(buildSuccess(SubscriptionReportResponseSchema.parse({ generatedAtMs: now, items: results }), createApiMeta()))
})
export default route
