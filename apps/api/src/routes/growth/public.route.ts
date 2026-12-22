import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { GrowthEventRequestSchema, buildSuccess } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { buildValidationErrorHandler } from '@/auth/http'
import { createApiMeta } from '@/lib/api-meta'
import { getGrowthCatalog, publicGrowthPortrait, recordGrowthEvent } from '@/growth/service'
import { getGrowthShare, getGrowthShareImage } from '@/growth/shares'

const route = new Hono<{ Bindings: ApiBindings }>()
route.use('*',bodyLimit({ maxSize: 4096 }))
route.use('*',async(c,next)=>{ c.header('Cache-Control','private, no-store'); await next() })
const target = zValidator('param',z.object({ id:z.string().min(1).max(100) }),buildValidationErrorHandler('分享标识无效'))
route.get('/catalog',async c=>c.json(buildSuccess(await getGrowthCatalog(c.env),createApiMeta())))
route.get('/companions/:id/image',target,async c=>publicGrowthPortrait(c.env,c.req.valid('param').id))
route.get('/shares/:id',target,async c=>c.json(buildSuccess(await getGrowthShare(c.env,c.req.valid('param').id),createApiMeta())))
route.get('/shares/:id/image',target,async c=>getGrowthShareImage(c.env,c.req.valid('param').id))
route.post('/events',zValidator('json',GrowthEventRequestSchema,buildValidationErrorHandler('事件参数无效')),async c=>
  c.json(buildSuccess(await recordGrowthEvent(c.env,c.req.valid('json'),c.req.header('CF-Connecting-IP')??''),createApiMeta())))
export default route
