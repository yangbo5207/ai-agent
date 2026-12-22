import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import {
  BizCode,
  HeraHavenImageRequestSchema,
  HeraHavenImageResponseSchema,
  buildSuccess,
} from '@repo/contracts'
import { buildValidationErrorHandler } from '@/auth/http'
import { requireBillingIdentity } from '@/billing/access'
import type { ApiBindings } from '@/bindings'
import {
  beginBillingOperation,
  claimBillingCall,
  finishBillingOperation,
  getOwnedBillingOperation,
  markBillingCallsDelivered,
  recordUsageEvent,
  updateBillingOperationResult,
  type BillingOperation,
} from '@/billing/service'
import { hashBillingRequest, requireNewBillingOperation } from '@/billing/metered-fetch'
import { billingImageBase64, loadBillingImage, storeBillingImage } from '@/billing/result-storage'
import { generateHeraHavenImage, getHeraHavenModelId, recoverHeraHavenImage } from '@/image-generation/herahaven'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'

const heraHavenImageRoute = new Hono<{ Bindings: ApiBindings }>()

const imageCheckpointSchema = z.object({
  kind: z.literal('herahaven-image'),
  stage: z.enum(['created', 'buying', 'purchased', 'stored']),
  messageId: z.string().min(1),
  modelId: z.string().uuid(),
  imagePath: z.string().optional(),
  key: z.string().optional(),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
  durationMs: z.number().nonnegative().optional(),
})
type ImageCheckpoint = z.infer<typeof imageCheckpointSchema>

function parseCheckpoint(operation: BillingOperation) {
  try {
    return imageCheckpointSchema.parse(JSON.parse(operation.resultReference ?? 'null'))
  } catch {
    throw new AppError(BizCode.COMMON_NOT_FOUND, '此任务尚无可恢复的图片。', 404)
  }
}

async function storedImageResult(env: ApiBindings, userId: string, operation: BillingOperation, checkpoint: ImageCheckpoint) {
  if (!checkpoint.key || !checkpoint.mimeType) {
    throw new AppError(BizCode.COMMON_NOT_FOUND, '图片仍在生成或待核对，请在陪伴点与用量中查看。', 404)
  }
  const object = await loadBillingImage(env, userId, operation.id, checkpoint.key)
  return HeraHavenImageResponseSchema.parse({
    image: await billingImageBase64(object),
    mimeType: checkpoint.mimeType,
    messageId: checkpoint.messageId,
    modelId: checkpoint.modelId,
    durationMs: checkpoint.durationMs ?? 0,
    operationId: operation.id,
  })
}

heraHavenImageRoute.post('/generate',
  zValidator('json', HeraHavenImageRequestSchema, buildValidationErrorHandler('Invalid HeraHaven image payload')),
  async (c) => {
    const claims = await requireBillingIdentity(c, 'web')
    const payload = c.req.valid('json')
    const operation = await beginBillingOperation(c.env, {
      userId: claims.sub,
      sessionId: claims.sid,
      scene: 'image_generation',
      provider: 'herahaven',
      model: getHeraHavenModelId(),
      credentialSource: 'platform',
      idempotencyKey: c.req.header('Idempotency-Key') ?? crypto.randomUUID(),
      requestHash: await hashBillingRequest(payload),
    })
    c.header('Cache-Control', 'no-store')
    c.header('X-Billing-Operation-Id', operation.id)
    if (operation.replay && operation.resultReference) {
      const checkpoint = parseCheckpoint(operation)
      if (checkpoint.stage === 'stored') {
        const result = await storedImageResult(c.env, claims.sub, operation, checkpoint)
        await completeRecoveredImage(c.env, operation, checkpoint)
        return c.json(buildSuccess(result, createApiMeta()))
      }
    }
    requireNewBillingOperation(operation)
    const startedAt = Date.now()
    let checkpoint: ImageCheckpoint | undefined
    let callClaimed = false
    let usageRecorded = false
    const callId = `${operation.id}:image`

    const work = (async () => {
      try {
        // Keep the purchased result recoverable even if the browser disconnects.
        const result = await generateHeraHavenImage(payload, AbortSignal.timeout(180000), async (progress) => {
          if (progress.stage === 'buying') {
            await claimBillingCall(c.env, {
              operationId: operation.id, callId, phase: 'image_generation',
              provider: 'herahaven', model: getHeraHavenModelId(), credentialSource: 'platform',
              estimatedInputTokens: 0, maxOutputTokens: 0, imageCount: 1, billable: true,
            })
            callClaimed = true
          }
          checkpoint = { kind: 'herahaven-image', ...progress, durationMs: Date.now() - startedAt }
          await updateBillingOperationResult(c.env, operation.id, JSON.stringify(checkpoint))
          if (progress.stage === 'purchased') {
            await recordUsageEvent(c.env, {
              operationId: operation.id, callId, phase: 'image_generation',
              provider: 'herahaven', model: progress.modelId, credentialSource: 'platform',
              imageCount: 1, success: true, delivered: false, billable: true,
              providerRequestId: progress.messageId, durationMs: Date.now() - startedAt,
              usageSource: 'provider',
            })
            usageRecorded = true
          }
        })
        const key = await storeBillingImage(c.env, claims.sub, operation.id, result)
        checkpoint = { kind: 'herahaven-image', stage: 'stored', key,
          mimeType: result.mimeType, messageId: result.messageId, modelId: result.modelId, durationMs: result.durationMs }
        const resultReference = JSON.stringify(checkpoint)
        await updateBillingOperationResult(c.env, operation.id, resultReference)
        await markBillingCallsDelivered(c.env, { operationId: operation.id, callIds: [callId] })
        await finishBillingOperation(c.env, operation, { success: true, delivered: true, resultReference })
        return HeraHavenImageResponseSchema.parse({ ...result, operationId: operation.id })
      } catch (error) {
        const upstreamStatus = error instanceof AppError
          ? (error.details as { upstreamStatus?: number } | undefined)?.upstreamStatus
          : undefined
        const purchaseRejected = checkpoint?.stage === 'buying'
          && upstreamStatus !== undefined && [400, 401, 402, 403, 404, 422, 429].includes(upstreamStatus)
        if (callClaimed && !usageRecorded) {
          await recordUsageEvent(c.env, {
            operationId: operation.id, callId, phase: 'image_generation',
            provider: 'herahaven', model: getHeraHavenModelId(), credentialSource: 'platform',
            success: checkpoint?.stage === 'purchased' || checkpoint?.stage === 'stored', delivered: false, billable: true,
            ...(['purchased', 'stored'].includes(checkpoint?.stage ?? '') ? { imageCount: 1 } : {}),
            providerRequestId: checkpoint?.messageId, durationMs: Date.now() - startedAt, usageSource: 'unknown',
          })
        }
        await finishBillingOperation(c.env, operation, {
          success: false, delivered: false,
          uncertain: callClaimed && !purchaseRejected,
          ...(checkpoint ? { resultReference: JSON.stringify(checkpoint) } : {}),
        })
        throw error
      }
    })()
    c.executionCtx.waitUntil(work.then(() => undefined, () => undefined))
    return c.json(buildSuccess(await work, createApiMeta()))
  },
)

heraHavenImageRoute.get('/operations/:operationId/image', async (c) => {
  const claims = await requireBillingIdentity(c, 'web')
  const operation = await getOwnedBillingOperation(c.env, claims.sub, c.req.param('operationId'))
  if (!operation) throw new AppError(BizCode.COMMON_NOT_FOUND, '生图任务不存在。', 404)
  const checkpoint = parseCheckpoint(operation)
  if (!checkpoint.key) throw new AppError(BizCode.COMMON_NOT_FOUND, '图片还未保存，可在任务中尝试找回。', 404)
  const object = await loadBillingImage(c.env, claims.sub, operation.id, checkpoint.key)
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
  object.writeHttpMetadata(headers)
  return new Response(object.body, { headers })
})

heraHavenImageRoute.post('/operations/:operationId/recover', async (c) => {
  const claims = await requireBillingIdentity(c, 'web')
  const operation = await getOwnedBillingOperation(c.env, claims.sub, c.req.param('operationId'))
  if (!operation) throw new AppError(BizCode.COMMON_NOT_FOUND, '生图任务不存在。', 404)
  const checkpoint = parseCheckpoint(operation)
  if (checkpoint.stage === 'stored') {
    const result = await storedImageResult(c.env, claims.sub, operation, checkpoint)
    await completeRecoveredImage(c.env, operation, checkpoint)
    return c.json(buildSuccess(result, createApiMeta()))
  }
  if (checkpoint.stage !== 'purchased' || !checkpoint.imagePath) {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '上游购买结果尚未确认，请联系管理员核对；不会重复购买。', 409)
  }
  // Restoring the same object and settling the same operation are idempotent.
  const result = await recoverHeraHavenImage(checkpoint.imagePath, AbortSignal.timeout(60000))
  const key = await storeBillingImage(c.env, claims.sub, operation.id, result)
  const saved: ImageCheckpoint = { ...checkpoint, stage: 'stored', key, mimeType: result.mimeType, imagePath: undefined }
  const resultReference = JSON.stringify(saved)
  await updateBillingOperationResult(c.env, operation.id, resultReference)
  await completeRecoveredImage(c.env, operation, saved)
  return c.json(buildSuccess(HeraHavenImageResponseSchema.parse({
    ...result, messageId: saved.messageId, modelId: saved.modelId, durationMs: saved.durationMs ?? 0,
    operationId: operation.id,
  }), createApiMeta()))
})

async function completeRecoveredImage(env: ApiBindings, operation: BillingOperation, checkpoint: ImageCheckpoint) {
  if (['settled', 'released'].includes(operation.status)) return
  const callId = `${operation.id}:image`
  await recordUsageEvent(env, {
    operationId: operation.id, callId, phase: 'image_generation', provider: 'herahaven',
    model: checkpoint.modelId, credentialSource: 'platform', imageCount: 1, success: true,
    delivered: false, billable: true, providerRequestId: checkpoint.messageId,
    durationMs: checkpoint.durationMs ?? 0, usageSource: 'provider',
  })
  await markBillingCallsDelivered(env, { operationId: operation.id, callIds: [callId] })
  await finishBillingOperation(env, operation, {
    success: true, delivered: true, resultReference: JSON.stringify(checkpoint),
  })
}

export default heraHavenImageRoute
