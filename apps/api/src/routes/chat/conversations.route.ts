import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  BizCode,
  ConversationContextResponseSchema,
  ConversationKindSchema,
  ConversationListResponseSchema,
  ConversationSearchResponseSchema,
  MarkConversationReadRequestSchema,
  MarkConversationReadResponseSchema,
  UpdateConversationRequestSchema,
  UpdateConversationResponseSchema,
  UploadMyAgentCompanionImageResponseSchema,
  buildSuccess,
} from '@repo/contracts'
import { buildValidationErrorHandler } from '@/auth/http'
import { findAgentGroupChat } from '@/auth/repository'
import { requireWebAccessToken } from '@/auth/web-access'
import type { ApiBindings } from '@/bindings'
import { getDb } from '@/db/client'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import { assertAvatarFile, buildAgentImageKey } from '@/lib/avatar-storage'
import {
  getConversationContext,
  getConversationState,
  listConversationStates,
  markConversationRead,
  requireOwnedConversation,
  searchConversationMessages,
  updateConversation,
} from './conversations.repository'

const conversationsRoute = new Hono<{ Bindings: ApiBindings }>()
const targetSchema = z.object({ kind: ConversationKindSchema, targetId: z.string().min(1).max(200) })
const searchSchema = z.object({
  q: z.string().trim().min(1).max(200),
  kind: ConversationKindSchema.optional(),
  targetId: z.string().min(1).max(200).optional(),
  cursor: z.string().min(1).max(4000).optional(),
}).refine((value) => !value.targetId || Boolean(value.kind), { message: 'Specify a kind with targetId' })
const contextSchema = z.object({
  messageId: z.string().min(1).max(200).optional(),
  before: z.string().min(1).max(4000).optional(),
  after: z.string().min(1).max(4000).optional(),
}).refine((value) => Object.values(value).filter(Boolean).length <= 1, {
  message: 'Use only messageId, before, or after',
})

conversationsRoute.get('/', async (c) => {
  const { sub } = await requireWebAccessToken(c)
  const response = ConversationListResponseSchema.parse({ items: await listConversationStates(c.env.DB, sub) })
  return c.json(buildSuccess(response, createApiMeta()))
})

conversationsRoute.get('/search',
  zValidator('query', searchSchema, buildValidationErrorHandler('搜索条件无效')),
  async (c) => {
    const { sub } = await requireWebAccessToken(c)
    const query = c.req.valid('query')
    if (query.kind && query.targetId) {
      await requireOwnedConversation(c.env.DB, { userId: sub, kind: query.kind, targetId: query.targetId })
    }
    const response = ConversationSearchResponseSchema.parse(await searchConversationMessages(c.env.DB, {
      userId: sub, query: query.q, kind: query.kind, targetId: query.targetId, cursor: query.cursor,
    }))
    return c.json(buildSuccess(response, createApiMeta()))
  })

conversationsRoute.post('/image/upload', async (c) => {
  const { sub } = await requireWebAccessToken(c)
  const imageFile = (await c.req.formData()).get('file')
  if (!(imageFile instanceof File)) {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '请选择群头像图片', 400)
  }
  const extension = assertAvatarFile(imageFile)
  const now = Date.now()
  const key = buildAgentImageKey(sub, imageFile, now)
  await c.env.AVATAR_BUCKET.put(key, await imageFile.arrayBuffer(), {
    httpMetadata: {
      contentType: imageFile.type,
      cacheControl: 'public, max-age=31536000, immutable',
      contentDisposition: `inline; filename="group-avatar.${extension}"`,
    },
  })
  const response = UploadMyAgentCompanionImageResponseSchema.parse({ key, updatedAtMs: now })
  return c.json(buildSuccess(response, createApiMeta()))
})

conversationsRoute.patch('/:kind/:targetId',
  zValidator('param', targetSchema, buildValidationErrorHandler('会话参数无效')),
  zValidator('json', UpdateConversationRequestSchema, buildValidationErrorHandler('会话设置无效')),
  async (c) => {
    const { sub } = await requireWebAccessToken(c)
    const target = { ...c.req.valid('param'), userId: sub }
    const payload = c.req.valid('json')
    await requireOwnedConversation(c.env.DB, target)
    if (target.kind !== 'group' && (payload.title !== undefined || payload.imageKey !== undefined)) {
      throw new AppError(BizCode.COMMON_INVALID_REQUEST, '只有群聊支持修改名称与群头像', 400)
    }
    if (payload.imageKey) {
      if (!payload.imageKey.startsWith(`avatars/agents/${sub}/`)) {
        throw new AppError(BizCode.AUTH_FORBIDDEN, '只能使用自己上传的群头像', 403)
      }
      if (!await c.env.AVATAR_BUCKET.head(payload.imageKey)) {
        throw new AppError(BizCode.COMMON_NOT_FOUND, '群头像不存在，请重新上传', 404)
      }
    }
    await updateConversation(c.env.DB, target, payload)
    const [state, groupChat] = await Promise.all([
      getConversationState(c.env.DB, target),
      target.kind === 'group' ? findAgentGroupChat(getDb(c.env.DB), { userId: sub, groupChatId: target.targetId }) : undefined,
    ])
    const response = UpdateConversationResponseSchema.parse({ state, ...(groupChat ? { groupChat } : {}) })
    return c.json(buildSuccess(response, createApiMeta()))
  })

conversationsRoute.post('/:kind/:targetId/read',
  zValidator('param', targetSchema, buildValidationErrorHandler('会话参数无效')),
  zValidator('json', MarkConversationReadRequestSchema, buildValidationErrorHandler('已读消息无效')),
  async (c) => {
    const { sub } = await requireWebAccessToken(c)
    const target = { ...c.req.valid('param'), userId: sub }
    await requireOwnedConversation(c.env.DB, target)
    await markConversationRead(c.env.DB, target, c.req.valid('json').messageId)
    const response = MarkConversationReadResponseSchema.parse({ state: await getConversationState(c.env.DB, target) })
    return c.json(buildSuccess(response, createApiMeta()))
  })

conversationsRoute.get('/:kind/:targetId/context',
  zValidator('param', targetSchema, buildValidationErrorHandler('会话参数无效')),
  zValidator('query', contextSchema, buildValidationErrorHandler('消息上下文参数无效')),
  async (c) => {
    const { sub } = await requireWebAccessToken(c)
    const target = { ...c.req.valid('param'), userId: sub }
    const response = ConversationContextResponseSchema.parse(await getConversationContext(c.env.DB, target, c.req.valid('query')))
    return c.json(buildSuccess(response, createApiMeta()))
  })

export default conversationsRoute
