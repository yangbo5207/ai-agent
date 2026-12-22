import { Hono } from 'hono'
import {
  AssignSubscriptionUserRequestSchema,
  AssignSubscriptionUserResponseSchema,
  BizCode,
  LookupSubscriptionUserQuerySchema,
  LookupSubscriptionUserResponseSchema,
  RenewSubscriptionUserRequestSchema,
  RevokeSubscriptionUserRequestSchema,
  SubscriptionUserListQuerySchema,
  SubscriptionUserListResponseSchema,
  buildSuccess,
} from '@repo/contracts'
import { zValidator } from '@hono/zod-validator'
import { buildValidationErrorHandler } from '@/auth/http'
import {
  findCurrentUserSubscriptionPlan,
  findSubscriptionTargetUser,
  findSubscriptionUserList,
} from '@/auth/repository'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { getDb } from '@/db/client'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import { mutateUserSubscription, syncUserSubscription } from '@/subscription/service'

const subscriptionUserRoute = new Hono<{ Bindings: ApiBindings }>()

subscriptionUserRoute.get('/list', zValidator('query', SubscriptionUserListQuerySchema, buildValidationErrorHandler('Invalid subscription list query')), async (c) => {
  await requireBillingIdentity(c, 'admin')
  await syncUserSubscription(c.env)
  const query = c.req.valid('query')
  const offset = (query.page - 1) * query.pageSize
  const { items, total } = await findSubscriptionUserList(getDb(c.env.DB), {
    offset,
    limit: query.pageSize,
  })
  const res = SubscriptionUserListResponseSchema.parse({
    items,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.ceil(total / query.pageSize),
  })

  return c.json(buildSuccess(res, createApiMeta()))
})

subscriptionUserRoute.get('/lookup', zValidator('query', LookupSubscriptionUserQuerySchema, buildValidationErrorHandler('Invalid subscription user query')), async (c) => {
  await requireBillingIdentity(c, 'admin')
  const db = getDb(c.env.DB)
  const user = await findSubscriptionTargetUser(db, c.req.valid('query'))
  if (!user) throw new AppError(BizCode.COMMON_NOT_FOUND, '未找到唯一匹配的用户，请核对用户 ID 或完整邮箱。', 404)
  await syncUserSubscription(c.env, user.id)
  const current = await findCurrentUserSubscriptionPlan(db, user.id)
  const response = LookupSubscriptionUserResponseSchema.parse({ user, current })
  return c.json(buildSuccess(response, createApiMeta()))
})

subscriptionUserRoute.post(
  '/assign',
  zValidator('json', AssignSubscriptionUserRequestSchema, buildValidationErrorHandler('Invalid subscription assign payload')),
  async (c) => {
    const claims = await requireBillingIdentity(c, 'admin')
    const payload = c.req.valid('json')
    const db = getDb(c.env.DB)

    const user = await findSubscriptionTargetUser(db, payload)

    if (!user) {
      throw new AppError(BizCode.COMMON_NOT_FOUND, '未找到唯一匹配的用户，请核对用户 ID 或完整邮箱。', 404)
    }
    if (user.status !== 'active' || !user.isWebUser) throw new AppError(BizCode.BIZ_RULE_VIOLATION, '只能为正常状态的 Web 用户分配套餐。', 422)

    const result = await mutateUserSubscription(c.env, {
      action: 'assign',
      userId: user.id,
      normalizedEmail: payload.email,
      planId: payload.planId,
      expectedBindingId: payload.expectedBindingId,
      expectedBindingStatus: payload.expectedBindingStatus,
      expectedPlanUpdatedAtMs: payload.expectedPlanUpdatedAtMs,
      actorUserId: claims.sub,
      actorSessionId: claims.sid,
      reason: payload.reason,
      idempotencyKey: payload.idempotencyKey,
    })

    const res = AssignSubscriptionUserResponseSchema.parse({
      success: true,
      userId: user.id,
      planId: payload.planId,
      changed: result.changed,
    })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

subscriptionUserRoute.post('/renew', zValidator('json', RenewSubscriptionUserRequestSchema, buildValidationErrorHandler('Invalid subscription renewal')), async (c) => {
  const claims = await requireBillingIdentity(c, 'admin')
  const result = await mutateUserSubscription(c.env, { ...c.req.valid('json'), action: 'renew', actorUserId: claims.sub, actorSessionId: claims.sid })
  return c.json(buildSuccess(result, createApiMeta()))
})

subscriptionUserRoute.post('/revoke', zValidator('json', RevokeSubscriptionUserRequestSchema, buildValidationErrorHandler('Invalid subscription revocation')), async (c) => {
  const claims = await requireBillingIdentity(c, 'admin')
  const result = await mutateUserSubscription(c.env, { ...c.req.valid('json'), action: 'revoke', actorUserId: claims.sub, actorSessionId: claims.sid })
  return c.json(buildSuccess(result, createApiMeta()))
})

export default subscriptionUserRoute
