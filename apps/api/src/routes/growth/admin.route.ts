import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { ReviewGrowthPlanRequestSchema, UpdateGrowthConfigRequestSchema, buildSuccess } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { buildValidationErrorHandler } from '@/auth/http'
import { createApiMeta } from '@/lib/api-meta'
import { getGrowthAnalytics, getGrowthConfig, listGrowthPlanRequests, reviewGrowthPlanRequest, updateGrowthConfig } from '@/growth/service'

const route = new Hono<{ Bindings: ApiBindings }>()
route.use('*',bodyLimit({ maxSize: 128*1024 }))
route.get('/config',async c=>{
  await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await getGrowthConfig(c.env),createApiMeta()))
})
route.patch('/config',zValidator('json',UpdateGrowthConfigRequestSchema,buildValidationErrorHandler('配置参数无效')),async c=>{
  const actor=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await updateGrowthConfig(c.env,actor.sub,c.req.valid('json')),createApiMeta()))
})
route.get('/plan-requests',async c=>{
  await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await listGrowthPlanRequests(c.env),createApiMeta()))
})
route.post('/plan-requests/:id/review',zValidator('param',z.object({ id:z.string().min(1).max(100) }),buildValidationErrorHandler('申请标识无效')),
  zValidator('json',ReviewGrowthPlanRequestSchema,buildValidationErrorHandler('审核参数无效')),async c=>{
    const actor=await requireBillingIdentity(c,'admin')
    return c.json(buildSuccess(await reviewGrowthPlanRequest(c.env,actor,c.req.valid('param').id,c.req.valid('json')),createApiMeta()))
  })
route.get('/analytics',async c=>{
  await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await getGrowthAnalytics(c.env),createApiMeta()))
})
export default route
