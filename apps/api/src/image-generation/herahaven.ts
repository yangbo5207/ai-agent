import { z } from 'zod'
import { BizCode, type HeraHavenImageRequest } from '@repo/contracts'
import { AppError } from '@/lib/app-error'
import { heraHavenConfig } from './herahaven-config'

const maxImageBytes = 20 * 1024 * 1024

export type HeraHavenImageProgress = {
  stage: 'created' | 'buying' | 'purchased'
  messageId: string
  modelId: string
  imagePath?: string
}

export function getHeraHavenModelId() {
  return heraHavenConfig.modelId
}

const chatResponseSchema = z.object({
  newMessages: z.array(z.object({
    id: z.string().min(1),
    role: z.string().optional(),
  })).min(1),
})
const buyResponseSchema = z.object({ image: z.string().min(1) })

function upstreamError(message: string, upstreamStatus?: number) {
  return new AppError(BizCode.SYSTEM_UPSTREAM_TIMEOUT, message, 504,
    upstreamStatus === undefined ? undefined : { upstreamStatus })
}

async function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function post(path: string, body: unknown, token: string, signal: AbortSignal) {
  return fetch(`${heraHavenConfig.apiOrigin}${path}`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/json', 'Authorization-Token': token },
    body: JSON.stringify(body),
    signal,
  })
}

async function assertResponse(response: Response, stage: string) {
  if (response.ok) return

  await response.body?.cancel()
  if (response.status >= 300 && response.status < 400) {
    throw upstreamError(`HeraHaven ${stage}返回了重定向，已拒绝转发访问凭证（HTTP ${response.status}）。`)
  }
  if (response.status === 401 || response.status === 403) {
    throw upstreamError('HeraHaven 服务端访问凭证无效或已过期，请更新服务端 Token。', response.status)
  }
  if (response.status === 402) {
    throw upstreamError('HeraHaven 账户余额不足，无法生成图片。', response.status)
  }
  if (response.status === 429) {
    throw upstreamError('HeraHaven 请求过于频繁，请稍后重试。', response.status)
  }
  throw upstreamError(`HeraHaven ${stage}失败（HTTP ${response.status}）。`, response.status)
}

async function downloadImage(path: string, token: string, signal: AbortSignal): Promise<{
  image: string
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
}> {
  const { imageOrigin } = heraHavenConfig
  const url = new URL(path, `${imageOrigin}/`)

  // Never forward the provider token to an arbitrary URL returned by upstream.
  if (url.origin !== imageOrigin || url.username || url.password) {
    throw upstreamError('HeraHaven 返回了无效的图片地址。')
  }

  const response = await fetch(url, {
    headers: { 'Authorization-Token': token },
    redirect: 'manual',
    signal,
  })
  await assertResponse(response, '图片下载')

  const mimeType = response.headers.get('content-type')?.split(';')[0]?.trim()
  if (mimeType !== 'image/png' && mimeType !== 'image/jpeg' && mimeType !== 'image/webp') {
    await response.body?.cancel()
    throw upstreamError('HeraHaven 返回的文件不是 PNG、JPEG 或 WebP 图片。')
  }

  const reader = response.body?.getReader()
  if (!reader) throw upstreamError('HeraHaven 返回了空图片。')

  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maxImageBytes) {
      await reader.cancel()
      throw upstreamError('生成的图片超过 20 MB。')
    }
    chunks.push(value)
  }
  if (!length) throw upstreamError('HeraHaven 返回了空图片。')

  const bytes = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const segments: string[] = []
  for (let index = 0; index < bytes.length; index += 8192) {
    segments.push(String.fromCharCode(...bytes.subarray(index, index + 8192)))
  }

  return { image: btoa(segments.join('')), mimeType }
}

// Recovery only downloads an already purchased image; it never repeats buy-message.
export function recoverHeraHavenImage(imagePath: string, signal: AbortSignal) {
  return downloadImage(imagePath, heraHavenConfig.token, signal)
}

export async function generateHeraHavenImage(
  payload: HeraHavenImageRequest,
  requestSignal: AbortSignal,
  onProgress?: (progress: HeraHavenImageProgress) => Promise<void>,
) {
  const startedAt = Date.now()
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(180000)])
  const { token, modelId, chatSessionId, chatSessionTimeElapsed, premadeId } = heraHavenConfig
  let stage = '创建消息'

  try {
    const chatResponse = await post('/api/user/chat', {
      newMessage: { type: 'text', role: 'user', content: `can i see: ${payload.prompt}`, gift: null },
      modelId,
      chatSessionId,
      chatSessionTimeElapsed,
      ...(premadeId ? { premadeId } : {}),
    }, token, signal)
    await assertResponse(chatResponse, '创建消息')
    stage = '解析消息响应'
    const chatData = chatResponseSchema.safeParse(await chatResponse.json())
    if (!chatData.success) throw upstreamError('HeraHaven 没有返回可用于生成图片的消息。')

    const messages = chatData.data.newMessages
    const message = messages.find((item) => item.role === 'assistant') ?? messages[0]!
    await onProgress?.({ stage: 'created', messageId: message.id, modelId })
    stage = '生成图片'
    await wait(1000, signal)

    await onProgress?.({ stage: 'buying', messageId: message.id, modelId })
    // A 500/timeout may happen after a charge. Without provider idempotency,
    // retrying this purchase can pay twice; keep its message ID for reconciliation.
    const buyResponse = await post('/api/user/buy-message', { modelId, messageId: message.id }, token, signal)
    await assertResponse(buyResponse, '生成图片')
    stage = '解析生图响应'
    const buyData = buyResponseSchema.safeParse(await buyResponse.json())
    if (!buyData.success) throw upstreamError('HeraHaven 生图响应中没有图片。')
    await onProgress?.({ stage: 'purchased', messageId: message.id, modelId, imagePath: buyData.data.image })

    stage = '图片下载'
    return {
      ...await downloadImage(buyData.data.image, token, signal),
      messageId: message.id,
      modelId,
      durationMs: Date.now() - startedAt,
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    if (requestSignal.aborted) throw requestSignal.reason
    console.error('[HeraHaven image generation]', {
      stage,
      name: error instanceof Error ? error.name : 'UnknownError',
      message: error instanceof Error ? error.message.replaceAll(token, '[redacted]').slice(0, 500) : 'Unknown failure',
    })
    throw upstreamError(signal.aborted
      ? `HeraHaven ${stage}超时，请稍后再试。`
      : `HeraHaven ${stage}失败，请查看 API 服务端日志。`)
  }
}
