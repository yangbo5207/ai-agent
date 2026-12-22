import { Hono } from 'hono'
import { SubscriptionOverviewResponseSchema, buildSuccess } from '@repo/contracts'
import { listSubscriptionPlans } from '@/auth/repository'
import { requireBillingIdentity } from '@/billing/access'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { createApiMeta } from '@/lib/api-meta'
import { getUserSubscriptionState, syncUserSubscription } from '@/subscription/service'

const subscriptionOverviewRoute = new Hono<{ Bindings: ApiBindings }>()

subscriptionOverviewRoute.get('/', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  const claims = await requireBillingIdentity(c, 'web')
  const db = getDb(c.env.DB)
  await syncUserSubscription(c.env, claims.sub)
  const [plans, state] = await Promise.all([
    listSubscriptionPlans(db),
    getUserSubscriptionState(c.env, claims.sub),
  ])
  const response = SubscriptionOverviewResponseSchema.parse({
    plans: plans.filter((plan) => plan.status === 'active'),
    ...state,
  })
  return c.json(buildSuccess(response, createApiMeta()))
})

export default subscriptionOverviewRoute
