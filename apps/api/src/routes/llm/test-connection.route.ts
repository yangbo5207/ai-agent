import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import {
  BizCode,
  LlmTestConnectionRequestSchema,
  LlmTestConnectionResponseSchema,
  buildSuccess,
  type LlmTestConnectionRequest,
} from '@repo/contracts'
import { buildValidationErrorHandler } from '@/auth/http'
import { requireWebAccessToken } from '@/auth/web-access'
import type { ApiBindings } from '@/bindings'
import { beginBillingOperation } from '@/billing/service'
import {
  createMeteredFetch, finishMeteredOperation, hashBillingRequest, markLatestMeteredCallDelivered,
  requireNewBillingOperation, resolveBillingProvider, type BillingFetchContext,
} from '@/billing/metered-fetch'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'

const llmTestConnectionRoute = new Hono<{ Bindings: ApiBindings }>()


function buildEndpoint(config: LlmTestConnectionRequest['config']) {
  const url = new URL(config.baseURL)

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, 'LLM Base URL is invalid', 400)
  }

  const baseURL = config.baseURL.replace(/\/$/, '')
  const suffix = config.wireApi === 'responses' ? '/responses' : '/chat/completions'

  return baseURL.endsWith(suffix) ? baseURL : `${baseURL}${suffix}`
}

function buildRequestBody(config: LlmTestConnectionRequest['config']) {
  const prompt = 'Reply with exactly: ok'

  if (config.wireApi === 'responses') {
    return {
      model: config.model,
      input: prompt,
      max_output_tokens: 16,
      ...(config.reasoningEffort ? { reasoning: { effort: config.reasoningEffort } } : {}),
    }
  }

  return {
    model: config.model,
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 16,
    temperature: 0,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getUpstreamErrorMessage(body: unknown, apiKey: string) {
  if (!isRecord(body)) return null
  const message = isRecord(body.error) ? body.error.message : body.message
  if (typeof message !== 'string' || !message.trim()) return null

  return message.split(apiKey).join('[redacted]')
    .replace(/Bearer\s+[^\s"'<>]+/gi, 'Bearer [redacted]')
    .slice(0, 240)
}

function isProtocolResponse(body: unknown, protocol: LlmTestConnectionRequest['config']['wireApi']) {
  if (!isRecord(body) || body.error != null || ['failed', 'cancelled', 'canceled'].includes(String(body.status))) {
    return false
  }

  if (protocol === 'responses') {
    // A token-limited, incomplete response still proves the protocol request was accepted.
    return body.object === 'response' && Array.isArray(body.output)
  }

  return Array.isArray(body.choices)
    && body.choices.some((choice) => isRecord(choice) && isRecord(choice.message))
}

llmTestConnectionRoute.post(
  '/',
  zValidator('json', LlmTestConnectionRequestSchema, buildValidationErrorHandler('Invalid LLM connection payload')),
  async (c) => {
    const claims = await requireWebAccessToken(c)

    const payload = c.req.valid('json')
    const provider = resolveBillingProvider(payload.config.baseURL)
    const operation = await beginBillingOperation(c.env, {
      userId: claims.sub, sessionId: claims.sid, scene: 'connection_test', provider, model: payload.config.model, credentialSource: 'byok',
      idempotencyKey: c.req.header('Idempotency-Key') ?? crypto.randomUUID(),
      requestHash: await hashBillingRequest(payload),
    })
    c.header('X-Billing-Operation-Id', operation.id)
    if (operation.replay && operation.resultReference) {
      const res = LlmTestConnectionResponseSchema.parse(JSON.parse(operation.resultReference))
      return c.json(buildSuccess(res, createApiMeta()))
    }
    requireNewBillingOperation(operation)
    const billing: BillingFetchContext = { env: c.env, operation, provider, model: payload.config.model,
      credentialSource: 'byok', maxCalls: 1, maxInputBytes: 4000 }
    const meteredFetch = createMeteredFetch({ context: billing, phase: 'connection_test', billable: false, maxOutputTokens: 16 })
    const startedAt = Date.now()
    const controller = new AbortController()
    const requestSignal = c.req.raw.signal
    const abortFromRequest = () => controller.abort()
    let timedOut = false
    const timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, 30_000)
    requestSignal.addEventListener('abort', abortFromRequest, { once: true })
    if (requestSignal.aborted) controller.abort()

    try {
      const response = await meteredFetch(buildEndpoint(payload.config), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${payload.config.apiKey}`,
        },
        body: JSON.stringify(buildRequestBody(payload.config)),
        signal: controller.signal,
      })
      const text = await response.text()
      let body: unknown = null
      try { body = JSON.parse(text) } catch { /* Non-JSON responses cannot confirm an LLM connection. */ }

      if (!response.ok || !isProtocolResponse(body, payload.config.wireApi)) {
        const upstreamMessage = getUpstreamErrorMessage(body, payload.config.apiKey)
        throw new AppError(
          BizCode.SYSTEM_UPSTREAM_TIMEOUT,
          upstreamMessage ?? (response.ok
            ? 'LLM upstream did not return a valid response for the selected protocol'
            : `LLM upstream failed, HTTP ${response.status}`),
          504,
        )
      }

      const res = LlmTestConnectionResponseSchema.parse({
        protocol: payload.config.wireApi,
        latencyMs: Date.now() - startedAt,
        upstreamStatus: response.status,
      })
      await markLatestMeteredCallDelivered(billing, 'connection_test')
      await finishMeteredOperation(billing, { success: true, delivered: true, resultReference: JSON.stringify(res) })
      return c.json(buildSuccess(res, createApiMeta()))
    } catch (error) {
      await finishMeteredOperation(billing, { success: false, delivered: false })
      if (error instanceof AppError) throw error
      throw new AppError(
        BizCode.SYSTEM_UPSTREAM_TIMEOUT,
        timedOut ? 'LLM connection test timed out after 30 seconds'
          : requestSignal.aborted ? 'LLM connection test was cancelled'
          : 'LLM upstream request failed',
        504,
      )
    } finally {
      clearTimeout(timeout)
      requestSignal.removeEventListener('abort', abortFromRequest)
    }
  },
)

export default llmTestConnectionRoute
