import { BizCode, GrowthShareSchema, ImageGenerationProxyResponseSchema, type CreateGrowthShareRequest } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { loadBillingImage, loadBillingJson } from '@/billing/result-storage'
import { assertGeneratedImageFile } from '@/lib/avatar-storage'
import { growthNotFound, publicCompanionCondition, safeGrowthImage } from './service'

type ShareRow = { id: string; kind: 'companion'|'image'; title: string; introduction: string; imageKey: string|null; companionId: string|null; createdAtMs: number; revokedAtMs: number|null }
const select = `SELECT s.id,s.kind,s.title,s.introduction,s.image_key AS imageKey,s.companion_id AS companionId,s.created_at_ms AS createdAtMs,s.revoked_at_ms AS revokedAtMs FROM growth_shares s`
const publicShareCondition = `s.revoked_at_ms IS NULL AND EXISTS(SELECT 1 FROM users WHERE id=s.user_id AND status='active')
 AND (s.kind='image' OR EXISTS(SELECT 1 FROM user_agent_companions a JOIN users u ON u.id=a.user_id WHERE a.id=s.companion_id AND ${publicCompanionCondition}))`
const view = (row: ShareRow) => GrowthShareSchema.parse({ ...row, imageUrl: row.imageKey ? `/public/growth/shares/${row.id}/image` : null })

export async function listGrowthShares(env: ApiBindings, userId: string) {
  const result = await env.DB.prepare(`${select} WHERE s.user_id=? ORDER BY s.revoked_at_ms IS NOT NULL,s.created_at_ms DESC LIMIT 100`).bind(userId).all<ShareRow>()
  return { items: result.results.map(view) }
}
export async function getGrowthShare(env: ApiBindings, id: string) {
  const row = await env.DB.prepare(`${select} WHERE s.id=? AND ${publicShareCondition}`).bind(id).first<ShareRow>()
  if (!row) throw growthNotFound()
  return view(row)
}
export async function getGrowthShareImage(env: ApiBindings, id: string) {
  const row = await env.DB.prepare(`${select} WHERE s.id=? AND ${publicShareCondition}`).bind(id).first<ShareRow>()
  if (!row?.imageKey) throw growthNotFound()
  return safeGrowthImage(env,row.imageKey)
}
export async function revokeGrowthShare(env: ApiBindings, userId: string, id: string) {
  const result = await env.DB.prepare('UPDATE growth_shares SET revoked_at_ms=COALESCE(revoked_at_ms,?) WHERE id=? AND user_id=?').bind(Date.now(),id,userId).run()
  if (!result.meta.changes) throw growthNotFound()
  return { success: true as const }
}

export async function createGrowthShare(env: ApiBindings, userId: string, input: CreateGrowthShareRequest) {
  const now = Date.now()
  const total = await env.DB.prepare('SELECT COUNT(*) AS count FROM growth_shares WHERE user_id=? AND revoked_at_ms IS NULL').bind(userId).first<{ count: number }>()
  if ((total?.count ?? 0)>=100) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'分享卡已达到上限，请先撤销不再使用的分享。',429)
  const recent = await env.DB.prepare('SELECT COUNT(*) AS count FROM growth_shares WHERE user_id=? AND created_at_ms>?').bind(userId,now-86_400_000).first<{ count: number }>()
  if ((recent?.count ?? 0)>=20) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'每24小时最多创建20张分享卡，请稍后再试。',429)
  let body: ArrayBuffer | null = null, mimeType: string | null = null
  if (input.kind==='companion') {
    const row = await env.DB.prepare(`SELECT a.image_key AS imageKey FROM user_agent_companions a JOIN users u ON u.id=a.user_id WHERE a.id=? AND ${publicCompanionCondition}`)
      .bind(input.companionId).first<{ imageKey: string|null }>()
    if (!row) throw growthNotFound()
    if (row.imageKey) {
      const object = await env.AVATAR_BUCKET.get(row.imageKey)
      if (!object) throw growthNotFound()
      if (object.size>20*1024*1024) throw new AppError(BizCode.COMMON_INVALID_REQUEST,'图片超过分享大小上限。',422)
      body = await object.arrayBuffer(); mimeType = object.httpMetadata?.contentType ?? null
    }
  } else {
    const op = await env.DB.prepare(`SELECT result_reference FROM billing_operations WHERE id=? AND user_id=? AND scene IN ('image','image_generation') AND delivered=1 AND status='settled'`)
      .bind(input.operationId,userId).first<{ result_reference: string|null }>()
    if (!op?.result_reference) throw growthNotFound()
    let result: { kind?: string; stage?: string; key?: string }
    try { result = JSON.parse(op.result_reference) } catch { throw growthNotFound() }
    if (!result || typeof result !== 'object') throw growthNotFound()
    if (result.kind==='herahaven-image' && result.stage==='stored' && result.key) {
      const object = await loadBillingImage(env,userId,input.operationId!,result.key)
      if (object.size>20*1024*1024) throw new AppError(BizCode.COMMON_INVALID_REQUEST,'图片超过分享大小上限。',422)
      body = await object.arrayBuffer(); mimeType = object.httpMetadata?.contentType ?? null
    } else if (result.kind==='byok-image' && result.key) {
      const stored = ImageGenerationProxyResponseSchema.parse(await loadBillingJson(env,userId,input.operationId!,result.key))
      // Remote URLs are deliberately not fetched: only already stored, owned image bytes are shareable.
      if (/^https?:/i.test(stored.image) || stored.image.length>28*1024*1024) throw new AppError(BizCode.COMMON_INVALID_REQUEST,'此图片没有可分享的服务端原图。',422)
      try { body = Uint8Array.from(atob(stored.image),character=>character.charCodeAt(0)).buffer } catch { throw growthNotFound() }
      mimeType = stored.mimeType
    } else throw growthNotFound()
  }
  const id = crypto.randomUUID().replaceAll('-','')
  let imageKey: string|null = null
  if (body && mimeType) {
    const { extension } = assertGeneratedImageFile(new File([body],'share-image',{ type: mimeType }),body)
    imageKey = `growth-shares/${id}/image.${extension}`
    await env.AVATAR_BUCKET.put(imageKey,body,{ httpMetadata: { contentType: mimeType, cacheControl: 'private, no-store' } })
  } else if (input.kind==='image') throw growthNotFound()
  try {
    const inserted = await env.DB.prepare(`INSERT INTO growth_shares(id,user_id,kind,companion_id,operation_id,title,introduction,image_key,created_at_ms)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND status='active')
      AND (SELECT COUNT(*) FROM growth_shares WHERE user_id=? AND revoked_at_ms IS NULL)<100
      AND (SELECT COUNT(*) FROM growth_shares WHERE user_id=? AND created_at_ms>?)<20
      AND (?='image' OR EXISTS(SELECT 1 FROM user_agent_companions a JOIN users u ON u.id=a.user_id WHERE a.id=? AND ${publicCompanionCondition}))`)
      .bind(id,userId,input.kind,input.companionId??null,input.operationId??null,input.title,input.introduction,imageKey,now,userId,userId,userId,now-86_400_000,input.kind,input.companionId??null).run()
    if (!inserted.meta.changes) throw growthNotFound()
  } catch (error) {
    // A transport error can follow a commit: never delete a snapshot referenced by a saved share.
    if (imageKey) {
      const saved = await env.DB.prepare('SELECT id FROM growth_shares WHERE id=?').bind(id).first()
      if (!saved) await env.AVATAR_BUCKET.delete(imageKey)
    }
    throw error
  }
  return GrowthShareSchema.parse({ id,kind:input.kind,title:input.title,introduction:input.introduction,imageUrl:imageKey?`/public/growth/shares/${id}/image`:null,companionId:input.companionId??null,createdAtMs:now,revokedAtMs:null })
}
