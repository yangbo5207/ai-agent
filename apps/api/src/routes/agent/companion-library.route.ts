import { Hono, type Context } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  BizCode,
  CompanionLibraryResponseSchema,
  CompanionStartResponseSchema,
  UpdateCompanionLibraryRequestSchema,
  UpdateCompanionLibraryResponseSchema,
  buildSuccess,
} from '@repo/contracts'
import { buildValidationErrorHandler } from '@/auth/http'
import { requireWebAccessToken } from '@/auth/web-access'
import type { ApiBindings } from '@/bindings'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import { assertSubscriptionFeature } from '@/subscription/entitlements'
import {
  listCompanionLibrary,
  startLibraryCompanion,
  updateCompanionLibrary,
} from './companion-library.repository'

const companionLibraryRoute = new Hono<{ Bindings: ApiBindings }>()
const targetSchema = z.object({ id: z.string().min(1).max(200) })
const targetValidator = () => zValidator('param', targetSchema, buildValidationErrorHandler('伙伴参数无效'))

async function requireViewer(c: Context<{ Bindings: ApiBindings }>) {
  const { sub } = await requireWebAccessToken(c)
  const user = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'")
    .bind(sub).first<{ id: string }>()
  if (!user) throw new AppError(BizCode.AUTH_FORBIDDEN, '当前账号无法管理伙伴', 403)
  c.header('Cache-Control', 'private, no-store')
  return sub
}

companionLibraryRoute.get('/', async (c) => {
  const userId = await requireViewer(c)
  const response = CompanionLibraryResponseSchema.parse({ items: await listCompanionLibrary(c.env.DB, userId) })
  return c.json(buildSuccess(response, createApiMeta()))
})

companionLibraryRoute.patch('/:id', targetValidator(),
  zValidator('json', UpdateCompanionLibraryRequestSchema, buildValidationErrorHandler('伙伴设置无效')),
  async (c) => {
    const userId = await requireViewer(c)
    const target = { userId, agentId: c.req.valid('param').id }
    if (c.req.valid('json').visibility === 'public') await assertSubscriptionFeature(c.env, userId, 'supportsDiscoverSquare')
    const response = UpdateCompanionLibraryResponseSchema.parse(
      await updateCompanionLibrary(c.env.DB, target, c.req.valid('json')),
    )
    return c.json(buildSuccess(response, createApiMeta()))
  })

companionLibraryRoute.post('/:id/start', targetValidator(), async (c) => {
  const userId = await requireViewer(c)
  const target = { userId, agentId: c.req.valid('param').id }
  const response = CompanionStartResponseSchema.parse(await startLibraryCompanion(c.env.DB, target))
  return c.json(buildSuccess(response, createApiMeta()))
})

export default companionLibraryRoute
