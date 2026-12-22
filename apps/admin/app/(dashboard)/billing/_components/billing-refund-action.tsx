"use client"

import { useRef, useState } from 'react'
import type { BillingOperation } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { billingApi } from '../api'
import { BillingConfirmation } from './billing-confirmation'

export function BillingRefundAction({ operation, onChanged }: { operation: BillingOperation; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const running = useRef(false)
  const pending = useRef<{ reason: string; idempotencyKey: string } | null>(null)
  const reconcile = operation.status === 'reconciling'
  const action = reconcile ? '确认未交付并释放预占' : '退回陪伴点'
  const amount = reconcile ? operation.reservedUnits : operation.chargedUnits

  async function submit() {
    if (running.current || done) return
    if (!pending.current) {
      if (!reason.trim() || reason.trim().length > 500) { setError('请填写 1 至 500 字的处理原因。'); return }
      pending.current = { reason: reason.trim(), idempotencyKey: crypto.randomUUID() }
    }
    running.current = true; setBusy(true); setError(null)
    try {
      const result = await (reconcile ? billingApi.reconcile(operation.id, pending.current) : billingApi.refund(operation.id, pending.current))
      if (reconcile ? result.status !== 'released' : result.refundedUnits <= 0) throw new Error('服务端尚未确认处理结果，请刷新操作状态。')
      setDone(reconcile ? '已释放用户预占，采购成本仍待核对' : '已退回陪伴点')
      setOpen(false); onChanged?.()
    } catch (value) { setError(`${value instanceof Error ? value.message : '处理未完成。'} 重试会保留原编号和原因。`) }
    finally { running.current = false; setBusy(false) }
  }
  if (done) return <span role="status" className="text-xs">{done}</span>
  if (!reconcile && (operation.status !== 'settled' || operation.chargedUnits <= 0 || operation.refundedUnits > 0)) return null
  return <div className="mt-2 max-w-56">
    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setOpen(true)}>{busy ? '处理中…' : error && pending.current ? '重试处理' : reconcile ? '核对未交付任务' : '退回陪伴点'}</Button>
    <BillingConfirmation open={open} title={action} description={reconcile ? '仅在已确认任务未交付时释放用户预占。不会重试供应商，未知上游成本仍保留为待核对，并继续占用平台采购预算。' : '完整冲正本次消费，只能退回一次。此操作不退款现金，原额度批次和有效期不变。'} busy={busy} error={error} confirmLabel={pending.current ? '按原编号重试处理' : action} onConfirm={() => { void submit() }} onClose={() => setOpen(false)}>
      <dl className="space-y-3 text-sm"><div><dt className="text-muted-foreground">用户</dt><dd className="mt-1 break-all">{operation.userId}</dd></div><div><dt className="text-muted-foreground">操作编号</dt><dd className="mt-1 break-all">{operation.id}</dd></div><div><dt className="text-muted-foreground">模型 / 场景</dt><dd className="mt-1 break-words">{operation.model} / {operation.scene}</dd></div><div><dt className="text-muted-foreground">{reconcile ? '本次操作预占记录' : '退回点数'}</dt><dd className="mt-1 text-2xl font-semibold">{(amount / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 3 })} 点</dd></div></dl>
      <p className="rounded-lg border p-3 text-sm leading-6">如果原赠送批次已经过期，退回后仍不可使用，不会延长有效期。</p>
      <div className="space-y-2"><label htmlFor={`billing-action-reason-${operation.id}`} className="text-sm font-medium">{reconcile ? '确认未交付的依据与处理原因' : '退点原因'}</label><textarea id={`billing-action-reason-${operation.id}`} className="w-full rounded-md border bg-background p-3 text-sm" rows={4} maxLength={500} value={reason} disabled={busy || pending.current !== null} onChange={(event) => setReason(event.target.value)} /><p className="text-xs leading-6 text-muted-foreground">提交失败后保留同一编号和原因重试，避免重复处理。</p></div>
    </BillingConfirmation>
  </div>
}
