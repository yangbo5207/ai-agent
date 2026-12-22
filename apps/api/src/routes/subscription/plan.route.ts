import { uuidv7 } from 'uuidv7'
import { Hono, type Context } from 'hono'
import {
  BizCode,
  CreateSubscriptionPlanRequestSchema,
  CreateSubscriptionPlanResponseSchema,
  DeleteSubscriptionPlanRequestSchema,
  DisableSubscriptionPlanRequestSchema,
  EnableSubscriptionPlanRequestSchema,
  SubscriptionPlanListResponseSchema,
  UpdateSubscriptionPlanRequestSchema,
  buildSuccess,
} from '@repo/contracts'
import { zValidator } from '@hono/zod-validator'
import { buildValidationErrorHandler } from '@/auth/http'
import {
  createSubscriptionPlan,
  deleteSubscriptionPlan,
  disableSubscriptionPlan,
  enableSubscriptionPlan,
  listSubscriptionPlans,
  updateSubscriptionPlan,
} from '@/auth/repository'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { getDb } from '@/db/client'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import { syncUserSubscription } from '@/subscription/service'

const subscriptionPlanRoute = new Hono<{ Bindings: ApiBindings }>()

async function requireAdminOwner(c: Context<{ Bindings: ApiBindings }>) {
  return requireBillingIdentity(c, 'admin')
}

subscriptionPlanRoute.get('/list', async (c) => {
  await requireAdminOwner(c)

  const plans = await listSubscriptionPlans(getDb(c.env.DB))
  const res = SubscriptionPlanListResponseSchema.parse({
    items: plans,
  })

  return c.json(buildSuccess(res, createApiMeta()))
})

subscriptionPlanRoute.post(
  '/create',
  zValidator('json', CreateSubscriptionPlanRequestSchema, buildValidationErrorHandler('Invalid subscription plan create payload')),
  async (c) => {
    await requireAdminOwner(c)

    const payload = c.req.valid('json')

    const planId = uuidv7()

    try {
      await createSubscriptionPlan({
        db: getDb(c.env.DB),
        id: planId,
        code: payload.code,
        name: payload.name,
        description: payload.description || null,
        price: payload.price,
        billingPeriod: payload.billingPeriod,
        maxAgents: payload.maxAgents,
        includedCreditUnits: payload.includedCreditUnits,
        durationDays: payload.durationDays,
        grantIntervalDays: payload.grantIntervalDays,
        allowedModels: payload.allowedModels,
        supportsGroupChat: payload.supportsGroupChat,
        supportsMultiAgentLinkage: payload.supportsMultiAgentLinkage,
        supportsDiscoverSquare: payload.supportsDiscoverSquare,
        supportsAgentTimeEvolution: payload.supportsAgentTimeEvolution,
        nowMs: Date.now(),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : ''
      if (message.includes('unique') || message.includes('constraint')) {
        throw new AppError(BizCode.BIZ_CONFLICT, 'Plan code already exists', 409)
      }
      throw error
    }

    const res = CreateSubscriptionPlanResponseSchema.parse({
      id: planId,
    })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

subscriptionPlanRoute.post(
  '/update',
  zValidator('json', UpdateSubscriptionPlanRequestSchema, buildValidationErrorHandler('Invalid subscription plan update payload')),
  async (c) => {
    const claims = await requireAdminOwner(c)

    const payload = c.req.valid('json')
    const updated = await updateSubscriptionPlan({
      db: getDb(c.env.DB),
      planId: payload.planId,
      name: payload.name,
      description: payload.description || null,
      price: payload.price,
      billingPeriod: payload.billingPeriod,
      maxAgents: payload.maxAgents,
      includedCreditUnits: payload.includedCreditUnits,
      durationDays: payload.durationDays,
      grantIntervalDays: payload.grantIntervalDays,
      allowedModels: payload.allowedModels,
      supportsGroupChat: payload.supportsGroupChat,
      supportsMultiAgentLinkage: payload.supportsMultiAgentLinkage,
      supportsDiscoverSquare: payload.supportsDiscoverSquare,
      supportsAgentTimeEvolution: payload.supportsAgentTimeEvolution,
      nowMs: Date.now(),
    })
    if (!updated) throw new AppError(BizCode.COMMON_NOT_FOUND, '套餐不存在或已删除。', 404)
    await syncUserSubscription(c.env, undefined, Date.now(), {
      planId: payload.planId, actorUserId: claims.sub, expectedCatalogUpdatedAtMs: updated.updatedAtMs,
    })

    return c.json(buildSuccess({ success: true }, createApiMeta()))
  },
)

subscriptionPlanRoute.post(
  '/disable',
  zValidator('json', DisableSubscriptionPlanRequestSchema, buildValidationErrorHandler('Invalid subscription plan disable payload')),
  async (c) => {
    await requireAdminOwner(c)

    const payload = c.req.valid('json')
    const updated = await disableSubscriptionPlan({
      db: getDb(c.env.DB),
      planId: payload.planId,
      nowMs: Date.now(),
    })
    if (!updated) throw new AppError(BizCode.COMMON_NOT_FOUND, '套餐不存在或已删除。', 404)

    return c.json(buildSuccess({ success: true }, createApiMeta()))
  },
)

subscriptionPlanRoute.post(
  '/enable',
  zValidator('json', EnableSubscriptionPlanRequestSchema, buildValidationErrorHandler('Invalid subscription plan enable payload')),
  async (c) => {
    await requireAdminOwner(c)
    const payload = c.req.valid('json')
    const updated = await enableSubscriptionPlan({ db: getDb(c.env.DB), planId: payload.planId, nowMs: Date.now() })
    if (!updated) throw new AppError(BizCode.COMMON_NOT_FOUND, '套餐不存在或已删除。', 404)
    return c.json(buildSuccess({ success: true }, createApiMeta()))
  },
)

subscriptionPlanRoute.post(
  '/delete',
  zValidator('json', DeleteSubscriptionPlanRequestSchema, buildValidationErrorHandler('Invalid subscription plan delete payload')),
  async (c) => {
    await requireAdminOwner(c)

    const payload = c.req.valid('json')
    const updated = await deleteSubscriptionPlan({
      db: getDb(c.env.DB),
      planId: payload.planId,
      nowMs: Date.now(),
    })
    if (!updated) throw new AppError(BizCode.COMMON_NOT_FOUND, '套餐不存在或已删除。', 404)

    return c.json(buildSuccess({ success: true }, createApiMeta()))
  },
)

export default subscriptionPlanRoute
