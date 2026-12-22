import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { uuidv7 } from 'uuidv7'
import {
  BizCode,
  DiscoverAgentDetailSchema,
  DiscoverFavoriteRequestSchema,
  DiscoverFavoriteResponseSchema,
  DiscoverListQuerySchema,
  DiscoverListResponseSchema,
  DiscoverStartResponseSchema,
  buildSuccess,
} from '@repo/contracts'
import { buildValidationErrorHandler } from '@/auth/http'
import { requireWebAccessToken } from '@/auth/web-access'
import type { ApiBindings } from '@/bindings'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import { assertCanCreateCompanion } from '@/subscription/entitlements'
import {
  createDiscoverCopy,
  findAdoptedAgent,
  getDiscoverAgent,
  listDiscoverAgents,
  requireDiscoverSource,
  requireDiscoverUser,
  restoreDiscoverConversation,
  setDiscoverFavorite,
} from './discover.repository'

const discoverRoute = new Hono<{ Bindings: ApiBindings }>()
const targetSchema = z.object({ id: z.string().min(1).max(200) })
const targetValidator = () => zValidator('param', targetSchema, buildValidationErrorHandler('伙伴参数无效'))

async function requireViewer(c: Context<{ Bindings: ApiBindings }>) {
  const { sub } = await requireWebAccessToken(c)
  await requireDiscoverUser(c.env.DB, sub)
  c.header('Cache-Control', 'private, no-store')
  return sub
}

async function cleanUnusedCopyImage(env: ApiBindings, userId: string, imageKey: string) {
  try {
    // An uncertain transport error can happen after D1 commits. Confirm that
    // no owned companion references this exact new object before removing it.
    const used = await env.DB.prepare('SELECT id FROM user_agent_companions WHERE user_id = ? AND image_key = ? LIMIT 1')
      .bind(userId, imageKey).first<{ id: string }>()
    if (!used) await env.AVATAR_BUCKET.delete(imageKey)
  } catch (error) {
    console.warn('Unused discover portrait cleanup failed', error)
  }
}

discoverRoute.get('/',
  zValidator('query', DiscoverListQuerySchema, buildValidationErrorHandler('发现页筛选条件无效')),
  async (c) => {
    const userId = await requireViewer(c)
    const response = DiscoverListResponseSchema.parse(await listDiscoverAgents(c.env.DB, userId, c.req.valid('query')))
    return c.json(buildSuccess(response, createApiMeta()))
  })

discoverRoute.get('/:id/image', targetValidator(), async (c) => {
  await requireViewer(c)
  const source = await requireDiscoverSource(c.env.DB, c.req.valid('param').id)
  if (!source.imageKey) throw new AppError(BizCode.COMMON_NOT_FOUND, '这个伙伴尚未设置形象', 404)
  const object = await c.env.AVATAR_BUCKET.get(source.imageKey)
  if (!object) throw new AppError(BizCode.COMMON_NOT_FOUND, '伙伴形象暂不可用', 404)

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('Cache-Control', 'private, no-cache, must-revalidate')
  headers.set('Vary', 'Authorization')
  headers.set('ETag', object.httpEtag)
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(object.body, { headers })
})

discoverRoute.get('/:id', targetValidator(), async (c) => {
  const userId = await requireViewer(c)
  const response = DiscoverAgentDetailSchema.parse(await getDiscoverAgent(c.env.DB, userId, c.req.valid('param').id))
  return c.json(buildSuccess(response, createApiMeta()))
})

discoverRoute.patch('/:id/favorite', targetValidator(),
  zValidator('json', DiscoverFavoriteRequestSchema, buildValidationErrorHandler('收藏参数无效')),
  async (c) => {
    const userId = await requireViewer(c)
    const response = DiscoverFavoriteResponseSchema.parse(await setDiscoverFavorite(
      c.env.DB, userId, c.req.valid('param').id, c.req.valid('json').favorite,
    ))
    return c.json(buildSuccess(response, createApiMeta()))
  })

discoverRoute.post('/:id/start', targetValidator(), async (c) => {
  const userId = await requireViewer(c)
  const source = await requireDiscoverSource(c.env.DB, c.req.valid('param').id)
  const existing = source.userId === userId ? { id: source.id } : await findAdoptedAgent(c.env.DB, userId, source.id)
  if (existing) {
    await restoreDiscoverConversation(c.env.DB, userId, source.id, existing.id)
    const response = DiscoverStartResponseSchema.parse({ agentId: existing.id, created: false })
    return c.json(buildSuccess(response, createApiMeta()))
  }

  await assertCanCreateCompanion(c.env, userId)
  const agentId = uuidv7()
  let imageKey: string | null = null
  try {
    if (source.imageKey) {
      const object = await c.env.AVATAR_BUCKET.get(source.imageKey)
      if (!object) throw new AppError(BizCode.COMMON_NOT_FOUND, '伙伴形象暂不可用，请稍后再试', 404)
      const contentType = object.httpMetadata?.contentType ?? 'image/png'
      const extension = contentType === 'image/jpeg' ? 'jpg' : contentType === 'image/webp' ? 'webp' : 'png'
      imageKey = `avatars/agents/${userId}/discover-${agentId}.${extension}`
      await c.env.AVATAR_BUCKET.put(imageKey, object.body, {
        httpMetadata: {
          contentType,
          cacheControl: 'private, max-age=31536000, immutable',
          contentDisposition: `inline; filename="companion.${extension}"`,
        },
      })
    }

    const result = await createDiscoverCopy({ db: c.env.DB, userId, source, agentId, imageKey })
    const response = DiscoverStartResponseSchema.parse(result)
    return c.json(buildSuccess(response, createApiMeta()))
  } finally {
    if (imageKey) await cleanUnusedCopyImage(c.env, userId, imageKey)
  }
})

export default discoverRoute
