import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { CreateGrowthPlanRequestSchema, CreateGrowthShareRequestSchema, GrowthEventRequestSchema, buildSuccess } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { buildValidationErrorHandler } from '@/auth/http'
import { createApiMeta } from '@/lib/api-meta'
import { createGrowthPlanRequest, enrollNewUserTrial, getGrowthCatalog, listGrowthPlanRequests, recordGrowthEvent } from '@/growth/service'
import { createGrowthShare, listGrowthShares, revokeGrowthShare } from '@/growth/shares'

const route = new Hono<{ Bindings: ApiBindings }>()
route.use('*',bodyLimit({ maxSize: 8192 }))
route.get('/home',async c=>{
  const claims=await requireBillingIdentity(c,'web')
  const trial=await enrollNewUserTrial(c.env,claims.sub)
  return c.json(buildSuccess({ ...await getGrowthCatalog(c.env),trialEnrolled:trial.enrolled },createApiMeta()))
})
route.get('/plan-requests',async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await listGrowthPlanRequests(c.env,claims.sub),createApiMeta()))
})
route.post('/plan-requests',zValidator('json',CreateGrowthPlanRequestSchema,buildValidationErrorHandler('申请参数无效')),async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await createGrowthPlanRequest(c.env,claims.sub,c.req.valid('json')),createApiMeta()))
})
route.post('/events',zValidator('json',GrowthEventRequestSchema,buildValidationErrorHandler('事件参数无效')),async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await recordGrowthEvent(c.env,c.req.valid('json'),c.req.header('CF-Connecting-IP')??'',claims.sub),createApiMeta()))
})
route.get('/shares',async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await listGrowthShares(c.env,claims.sub),createApiMeta()))
})
route.post('/shares',zValidator('json',CreateGrowthShareRequestSchema,buildValidationErrorHandler('分享参数无效')),async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await createGrowthShare(c.env,claims.sub,c.req.valid('json')),createApiMeta()))
})
route.delete('/shares/:id',zValidator('param',z.object({ id:z.string().min(1).max(100) }),buildValidationErrorHandler('分享标识无效')),async c=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(await revokeGrowthShare(c.env,claims.sub,c.req.valid('param').id),createApiMeta()))
})
export default route
