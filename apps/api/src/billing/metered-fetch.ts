import { BizCode } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { claimBillingCall, finishBillingOperation, markBillingCallsDelivered, recordUsageEvent, type BillingOperation } from './service'
export { resolveBillingProvider } from './provider'

export type BillingFetchContext = {
  env: ApiBindings
  operation: BillingOperation
  provider: string
  model: string
  credentialSource: 'platform' | 'byok'
  maxCalls?: number
  maxInputBytes?: number
  requestCount?: number
  settlements?: Set<Promise<void>>
  uncertain?: boolean
  completedCalls?: Array<{ id: string; phase: string; success: boolean }>
  deadlineAtMs?: number
  phaseAttempts?: Record<string, number>
}

type Usage = { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number; imageCount?: number }
const object = (value: unknown): Record<string, unknown> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
const count = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined

export async function hashBillingRequest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function requireNewBillingOperation(operation: BillingOperation) {
  if (operation.replay) throw new AppError(BizCode.BIZ_CONFLICT, '这次操作已经提交，请查看原有结果或消费记录，不要重复生成。', 409)
}

export async function finishMeteredOperation(context: BillingFetchContext, options: Parameters<typeof finishBillingOperation>[2]) {
  await Promise.allSettled([...(context.settlements ?? [])])
  return finishBillingOperation(context.env, context.operation, { ...options, uncertain: options.uncertain || context.uncertain })
}

export async function markMeteredCallsDelivered(context: BillingFetchContext, callIds: string[]) {
  if (callIds.length) await markBillingCallsDelivered(context.env, { operationId: context.operation.id, callIds })
}

export async function markLatestMeteredCallDelivered(context: BillingFetchContext, phase: string) {
  const call = [...(context.completedCalls ?? [])].reverse().find((item) => item.phase === phase && item.success)
  if (call) await markMeteredCallsDelivered(context, [call.id])
}

/** Request-local wrapper: no global fetch replacement or node compatibility required. */
export function createMeteredFetch({ context, phase, billable, maxOutputTokens = 2048 }: {
  context: BillingFetchContext
  phase: string
  billable: boolean
  maxOutputTokens?: number
}): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null
    const requestHeaders = new Headers(init?.headers ?? request?.headers)
    const secrets = ['authorization', 'authorization-token', 'x-openai-actor-authorization']
      .flatMap((name) => { const value = requestHeaders.get(name); return value ? [value, value.replace(/^Bearer\s+/i, '')] : [] })
      .filter(Boolean)
    const safeMetadata = (value: string) => secrets.reduce((result, secret) => result.split(secret).join('[redacted]'), value).slice(0, 200)
    context.deadlineAtMs ??= Date.now() + 180_000
    const remainingMs = context.deadlineAtMs - Date.now()
    if (remainingMs <= 0) throw new AppError(BizCode.SYSTEM_UPSTREAM_TIMEOUT, '本轮模型调用已超时。', 504)
    const suppliedSignal = init?.signal ?? request?.signal
    const requestTimeoutMs = phase === 'image_generation' && context.credentialSource === 'byok' ? 180_000 : 90_000
    const signal = AbortSignal.any([AbortSignal.timeout(Math.min(remainingMs, requestTimeoutMs)), ...(suppliedSignal ? [suppliedSignal] : [])])
    if (signal.aborted) throw signal.reason
    const bodyText = typeof init?.body === 'string' ? init.body : request ? await request.clone().text() : ''
    let body: Record<string, unknown> | null = null
    try { body = object(JSON.parse(bodyText)) } catch { /* Unknown payloads are not guessed. */ }
    const url = new URL(request?.url ?? String(input))
    const isResponses = url.pathname.replace(/\/$/, '').endsWith('/responses')
    const isCompletions = url.pathname.replace(/\/$/, '').endsWith('/chat/completions')
    let outputLimit = Math.min(maxOutputTokens, context.operation.maxOutputTokens)
    if ((isResponses || isCompletions) && (!body || !Number.isSafeInteger(outputLimit) || outputLimit < 1)) {
      throw new AppError(BizCode.BIZ_RULE_VIOLATION, '模型请求缺少明确的输出预算。', 422)
    }
    if (body && (isResponses || isCompletions)) {
      const existingLimit = count(body.max_output_tokens ?? body.max_completion_tokens ?? body.max_tokens)
      const limit = Math.min(outputLimit, existingLimit && existingLimit > 0 ? existingLimit : outputLimit)
      delete body.max_output_tokens
      delete body.max_completion_tokens
      delete body.max_tokens
      if (isResponses) body.max_output_tokens = limit
      else if (/^(?:o\d|gpt-[5-9])/.test(String(body.model))) body.max_completion_tokens = limit
      else body.max_tokens = limit
      if (isCompletions && body.stream === true) body.stream_options = { ...object(body.stream_options), include_usage: true }
      // Multiple alternatives would multiply the authorized output budget.
      if (isCompletions) body.n = 1
      outputLimit = limit
    }
    const outgoing = body ? JSON.stringify(body) : bodyText
    const inputBytes = new TextEncoder().encode(outgoing).byteLength
    if (inputBytes > Math.min(context.maxInputBytes ?? 160_000, context.operation.maxInputTokens)) throw new AppError(BizCode.BIZ_RULE_VIOLATION, '本轮上下文超过安全用量上限，请缩短输入或减少上下文。', 422)
    context.requestCount = (context.requestCount ?? 0) + 1
    if (context.requestCount > Math.min(context.maxCalls ?? 16, context.operation.maxCalls)) throw new AppError(BizCode.BIZ_RULE_VIOLATION, '本次操作已达到模型调用上限。', 422)

    const callId = crypto.randomUUID()
    context.phaseAttempts ??= {}
    const attemptNo = (context.phaseAttempts[phase] ?? 0) + 1
    context.phaseAttempts[phase] = attemptNo
    const startedAt = Date.now()
    const actualRequestModel = typeof body?.model === 'string' ? body.model : context.model
    if (actualRequestModel !== context.model) throw new AppError(BizCode.BIZ_RULE_VIOLATION, '模型与本次用量报价不一致。', 422)
    await claimBillingCall(context.env, {
      operationId: context.operation.id, callId, phase, attemptNo,
      provider: context.provider, model: context.model, credentialSource: context.credentialSource,
      estimatedInputTokens: inputBytes, maxOutputTokens: isResponses || isCompletions ? outputLimit : 0,
      billable,
    })
    let usage: Usage = {}
    let providerRequestId: string | undefined
    let reportedModel = safeMetadata(context.model).slice(0, 120)
    let failedPayload = false
    let completed = false
    let persistence: Promise<void> | undefined
    const persist = (success: boolean) => {
      if (persistence) return persistence
      const known = (usage.inputTokens !== undefined && usage.outputTokens !== undefined) || (!(isResponses || isCompletions) && usage.imageCount !== undefined)
      const fixedZeroEstimate = context.operation.mode === 'enforce' && context.operation.maxCostMicros === 0
      if (!known && context.credentialSource === 'platform' && !fixedZeroEstimate) context.uncertain = true
      const task = recordUsageEvent(context.env, {
        operationId: context.operation.id, callId, phase, attemptNo,
        provider: context.provider, model: reportedModel, credentialSource: context.credentialSource,
        ...usage, durationMs: Date.now() - startedAt, success: success && !failedPayload,
        billable, delivered: false, providerRequestId,
        usageSource: known ? 'provider' : 'unknown',
      }).then(() => {
        context.completedCalls ??= []
        context.completedCalls.push({ id: callId, phase, success: success && !failedPayload })
      }).catch((error) => { context.uncertain = true; throw error })
      persistence = task
      context.settlements ??= new Set()
      context.settlements.add(task)
      void task.then(() => context.settlements?.delete(task), () => context.settlements?.delete(task))
      return task
    }
    const observe = (payload: unknown) => {
      const data = object(payload)
      if (!data) return
      const response = object(data.response) ?? data
      const raw = object(response.usage) ?? object(data.usage)
      const images = Array.isArray(response.data) ? response.data.filter((item) => {
        const image = object(item)
        return typeof image?.b64_json === 'string' || typeof image?.url === 'string'
      }).length : 0
      const toolImages = Array.isArray(response.output) ? response.output.filter((item) => {
        const image = object(item)
        return image?.type === 'image_generation_call' && typeof image.result === 'string' && image.result.length > 0
      }).length : 0
      if (images || toolImages) usage.imageCount = images + toolImages
      if (typeof response.id === 'string') providerRequestId ??= safeMetadata(response.id)
      if (typeof response.model === 'string') reportedModel = safeMetadata(response.model).slice(0, 120)
      if (data.error || response.error || ['response.failed', 'error'].includes(String(data.type)) || ['failed', 'cancelled', 'canceled'].includes(String(response.status))) failedPayload = true
      if (raw) {
        const inputDetails = object(raw.input_tokens_details ?? raw.prompt_tokens_details)
        const outputDetails = object(raw.output_tokens_details ?? raw.completion_tokens_details)
        usage = {
          ...usage,
          inputTokens: count(raw.input_tokens ?? raw.prompt_tokens) ?? usage.inputTokens,
          outputTokens: count(raw.output_tokens ?? raw.completion_tokens) ?? usage.outputTokens,
          cacheReadTokens: count(inputDetails?.cached_tokens ?? raw.prompt_cache_hit_tokens ?? raw.cache_read_input_tokens) ?? usage.cacheReadTokens,
          cacheWriteTokens: count(inputDetails?.cache_write_tokens ?? raw.cache_creation_input_tokens) ?? usage.cacheWriteTokens,
          reasoningTokens: count(outputDetails?.reasoning_tokens) ?? usage.reasoningTokens,
        }
      }
    }
    let response: Response
    try {
      response = await fetch(input, { ...init, ...(outgoing ? { body: outgoing } : {}), signal, redirect: 'manual' })
    } catch {
      await persist(false)
      throw new AppError(BizCode.SYSTEM_UPSTREAM_TIMEOUT, signal.aborted ? '模型请求已取消或超时。' : '模型服务连接失败，请稍后再试。', 504)
    }
    const requestIdHeader = response.headers.get('x-request-id') ?? response.headers.get('request-id')
    providerRequestId = requestIdHeader ? safeMetadata(requestIdHeader) : undefined
    if (!response.body) { await persist(false); return response }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const sse = (response.headers.get('content-type') ?? '').includes('text/event-stream')
    let buffer = ''
    let truncated = false
    let terminal = false
    const parse = (final: boolean) => {
      if (!sse) {
        if (final && !truncated) { try { observe(JSON.parse(buffer)) } catch { /* Keep missing usage unknown. */ } }
        return
      }
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = final ? '' : events.pop() ?? ''
      for (const event of events) {
        const data = event.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n').trim()
        if (data === '[DONE]') { terminal = true; continue }
        if (!data) continue
        try {
          const payload: unknown = JSON.parse(data)
          observe(payload)
          if (['response.completed', 'response.failed'].includes(String(object(payload)?.type))) terminal = true
        } catch { /* Non-JSON frames carry no verified usage. */ }
      }
    }
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read()
          if (done) {
            completed = true
            buffer += decoder.decode()
            parse(true)
            await persist(response.ok)
            controller.close()
            return
          }
          if (!truncated) {
            buffer += decoder.decode(value, { stream: true })
            if (sse) parse(false)
            // Bound memory for image/base64 responses; unavailable usage stays unknown.
            if (buffer.length > (sse ? 1_000_000 : 16_000_000)) { buffer = ''; truncated = true }
          }
          if (terminal) await persist(response.ok)
          controller.enqueue(value)
        } catch (error) {
          await persist(false).catch(() => undefined)
          controller.error(error)
        }
      },
      async cancel(reason) {
        try { await reader.cancel(reason) } finally { if (!completed) await persist(false) }
      },
    })
    const headers = new Headers(response.headers)
    headers.set('x-billing-call-id', callId)
    return new Response(stream, { status: response.status, statusText: response.statusText, headers })
  }
}
