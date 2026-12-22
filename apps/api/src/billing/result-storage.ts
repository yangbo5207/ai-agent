import { BizCode } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { assertGeneratedImageFile } from '@/lib/avatar-storage'

const maxImageBytes = 20 * 1024 * 1024

/** Paid results live outside the ledger; only this owned object key is recorded. */
export async function storeBillingImage(
  env: ApiBindings,
  userId: string,
  operationId: string,
  result: { image: string; mimeType: string },
) {
  if (result.image.length > Math.ceil(maxImageBytes / 3) * 4 + 4) {
    throw new AppError(BizCode.SYSTEM_INTERNAL_ERROR, '生成图片超过保存上限。', 500)
  }
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = Uint8Array.from(atob(result.image), (character) => character.charCodeAt(0))
  } catch {
    throw new AppError(BizCode.SYSTEM_INTERNAL_ERROR, '生成图片内容无效。', 500)
  }
  const file = new File([bytes], 'generated-image', { type: result.mimeType })
  const { extension } = assertGeneratedImageFile(file, await file.arrayBuffer())
  const key = `billing-results/${userId}/${operationId}/image.${extension}`
  await env.AVATAR_BUCKET.put(key, bytes, {
    httpMetadata: {
      contentType: result.mimeType,
      cacheControl: 'private, no-store',
      contentDisposition: `inline; filename="generated-image.${extension}"`,
    },
  })
  return key
}

export async function loadBillingImage(env: ApiBindings, userId: string, operationId: string, key: string) {
  if (!key.startsWith(`billing-results/${userId}/${operationId}/`)) {
    throw new AppError(BizCode.AUTH_FORBIDDEN, '无权读取此图片。', 403)
  }
  const object = await env.AVATAR_BUCKET.get(key)
  if (!object) throw new AppError(BizCode.COMMON_NOT_FOUND, '图片尚未保存，请查看任务状态。', 404)
  return object
}

export async function billingImageBase64(object: R2ObjectBody) {
  const bytes = new Uint8Array(await object.arrayBuffer())
  const parts: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)))
  }
  return btoa(parts.join(''))
}

export async function storeBillingJson(env: ApiBindings, userId: string, operationId: string, result: unknown) {
  const key = `billing-results/${userId}/${operationId}/result.json`
  const body = JSON.stringify(result)
  if (!body || new TextEncoder().encode(body).byteLength > 32 * 1024 * 1024) {
    throw new AppError(BizCode.SYSTEM_INTERNAL_ERROR, '生成结果超过保存上限。', 500)
  }
  await env.AVATAR_BUCKET.put(key, body, {
    httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' },
  })
  return key
}

export async function loadBillingJson(env: ApiBindings, userId: string, operationId: string, key: string) {
  if (key !== `billing-results/${userId}/${operationId}/result.json`) {
    throw new AppError(BizCode.AUTH_FORBIDDEN, '无权读取此结果。', 403)
  }
  const object = await env.AVATAR_BUCKET.get(key)
  if (!object) throw new AppError(BizCode.COMMON_NOT_FOUND, '结果尚未保存。', 404)
  return object.json<unknown>()
}
