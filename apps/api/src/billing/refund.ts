import { uuidv7 } from 'uuidv7'
import { BizCode, type RefundBillingOperationRequest } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { getOwnedBillingOperation } from './service'

/** Full credit reversal only. Cash collection and cash refunds are separate operations. */
export async function refundBillingOperation(
  env: ApiBindings,
  actorUserId: string,
  operationId: string,
  input: RefundBillingOperationRequest,
) {
  const target = await env.DB.prepare('SELECT user_id FROM billing_operations WHERE id=?').bind(operationId).first<{ user_id: string }>()
  if (!target) throw new AppError(BizCode.COMMON_NOT_FOUND, '消费记录不存在。', 404)

  const replay = async () => {
    const row = await env.DB.prepare('SELECT operation_id,idempotency_key,reason,actor_user_id FROM billing_credit_refunds WHERE operation_id=? OR idempotency_key=?')
      .bind(operationId, input.idempotencyKey)
      .first<{ operation_id: string; idempotency_key: string; reason: string; actor_user_id: string }>()
    if (!row) return null
    if (row.operation_id !== operationId || row.idempotency_key !== input.idempotencyKey
      || row.reason !== input.reason || row.actor_user_id !== actorUserId) {
      throw new AppError(BizCode.BIZ_CONFLICT, '此消费已经冲正，或提交标识已用于另一笔操作。', 409)
    }
    return getOwnedBillingOperation(env, target.user_id, operationId)
  }
  const existing = await replay()
  if (existing) return existing
  try {
    // The insert trigger validates the current charge and restores its original
    // grants, ledger and revenue in one database statement across all workers.
    await env.DB.prepare('INSERT INTO billing_credit_refunds(id,operation_id,idempotency_key,actor_user_id,reason,created_at_ms) VALUES(?,?,?,?,?,?)')
      .bind(uuidv7(), operationId, input.idempotencyKey, actorUserId, input.reason, Date.now()).run()
  } catch {
    const raced = await replay()
    if (raced) return raced
    throw new AppError(BizCode.BIZ_CONFLICT, '仅能冲正已结算且尚未退回的陪伴点消费；待核对任务需要先核对。', 409)
  }
  return getOwnedBillingOperation(env, target.user_id, operationId)
}
