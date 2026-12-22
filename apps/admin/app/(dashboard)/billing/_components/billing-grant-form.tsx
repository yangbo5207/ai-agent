"use client"

import { useRef, useState } from 'react'
import { CreateBillingGrantRequestSchema, type CreateBillingGrantRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { billingApi } from '../api'
import { billingError, billingPoints } from './billing-shared'
import { BillingConfirmation } from './billing-confirmation'

export function BillingGrantForm({ userId, onSaved, onBusyChange }: { userId: string; onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const [kind, setKind] = useState<'paid' | 'promo'>('promo')
  const [amount, setAmount] = useState('')
  const [cash, setCash] = useState('')
  const [expiry, setExpiry] = useState('')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const pending = useRef<{ digest: string; key: string } | null>(null)
  const running = useRef(false)
  const [review, setReview] = useState<CreateBillingGrantRequest | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const raw = { userId, kind, units: Math.round(Number(amount) * 1000), cashAmountMicros: kind === 'paid' ? Math.round(Number(cash) * 1_000_000) : 0, expiresAtMs: kind === 'promo' && expiry ? new Date(expiry).getTime() : null, reason: reason.trim() }
    if (!amount.trim() || !Number.isFinite(Number(amount)) || Math.abs(Number(amount) * 1000 - raw.units) > 0.00001 || (kind === 'paid' && !cash.trim())) {
      setFeedback({ error: true, text: '请填写有效点数，最多三位小数；人工确认充值还需填写已收款人民币金额。' }); return
    }
    if (raw.expiresAtMs !== null && (!Number.isFinite(raw.expiresAtMs) || raw.expiresAtMs <= Date.now())) { setFeedback({ error: true, text: '有效期必须晚于当前时间。' }); return }
    if (!confirmed) { setFeedback({ error: true, text: kind === 'paid' ? '请先确认真实收款凭据。' : '请确认此次赠送额度与原因。' }); return }
    const digest = JSON.stringify(raw)
    let attempt = pending.current
    if (!attempt || attempt.digest !== digest) { attempt = { digest, key: crypto.randomUUID() }; pending.current = attempt }
    const parsed = CreateBillingGrantRequestSchema.safeParse({ ...raw, idempotencyKey: attempt.key })
    if (!parsed.success) { setFeedback({ error: true, text: parsed.error.issues[0]?.message ?? '请检查发放信息。充值点数不可超过已确认金额按 100 点/元兑换的额度。' }); return }
    setFeedback(null)
    setReview(parsed.data)
  }

  async function confirmGrant() {
    if (!review || running.current) return
    running.current = true
    setBusy(true); onBusyChange(true); setFeedback(null)
    try {
      const result = await billingApi.grant(review)
      pending.current = null
      setReview(null)
      setAmount(''); setCash(''); setReason(''); setExpiry(''); setConfirmed(false)
      setFeedback({ error: false, text: `已记入 ${billingPoints(result.units)} 点。批次编号：${result.id}` })
      onSaved()
    } catch (error) { setFeedback({ error: true, text: `${billingError(error)} 未修改表单时重试将沿用同一发放编号，避免重复入账。` }) }
    finally { running.current = false; setBusy(false); onBusyChange(false) }
  }

  return <form onSubmit={(event) => { void submit(event) }} className="space-y-4 rounded-lg border p-5">
    <div><h3 className="font-medium">人工发放额度</h3><p className="mt-2 text-xs leading-6 text-muted-foreground">目标用户：{userId}。仅在已确认到账或已批准赠送后使用；本页面不会发起真实支付。所有记录保留管理员和原因，不覆盖旧流水。</p></div>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="grant-kind">来源</Label><select id="grant-kind" value={kind} onChange={(event) => { setKind(event.target.value as 'paid' | 'promo'); setConfirmed(false) }} className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="promo">赠送额度</option><option value="paid">人工确认充值</option></select></div>
      <div className="space-y-2"><Label htmlFor="grant-amount">发放点数</Label><Input id="grant-amount" type="number" min="0.001" max="100000" step="0.001" required value={amount} onChange={(event) => { setAmount(event.target.value); setConfirmed(false) }} /></div>
      {kind === 'paid' ? <div className="space-y-2"><Label htmlFor="grant-cash">已确认人民币金额（元）</Label><Input id="grant-cash" type="number" min="0.01" max="1000" step="0.01" required value={cash} onChange={(event) => { setCash(event.target.value); setConfirmed(false) }} /><p className="text-xs text-muted-foreground">按 1 元 = 100 点计算，充值金额不能由赠送额度代替。</p></div> : null}
      {kind === 'promo' ? <div className="space-y-2"><Label htmlFor="grant-expiry">赠送到期时间（可选，本地时间）</Label><Input id="grant-expiry" type="datetime-local" value={expiry} onChange={(event) => setExpiry(event.target.value)} /><p className="text-xs text-muted-foreground">留空表示未设置到期日。</p></div> : <p className="self-center text-xs leading-6 text-muted-foreground">充值额度不设置到期日。</p>}
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="grant-reason">原因与收款凭据说明</Label><textarea id="grant-reason" rows={3} maxLength={500} required value={reason} onChange={(event) => setReason(event.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="填写业务原因或外部收款凭据编号，不填写密钥和完整支付凭证。" /></div>
      <label className="flex items-start gap-2 text-sm leading-6 sm:col-span-2"><input type="checkbox" className="mt-1 size-4" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />{kind === 'paid' ? '我已人工核实收款到账、用户和金额，确认记入此账户。' : '我确认此次赠送已获批准，赠送额度不计现金收入。'}</label>
    </fieldset>
    {feedback ? <p role={feedback.error ? 'alert' : 'status'} className={`break-words text-sm leading-6 ${feedback.error ? 'text-destructive' : 'text-foreground'}`}>{feedback.text}</p> : null}
    <Button type="submit" disabled={busy || !confirmed}>{busy ? '入账中…' : kind === 'paid' ? '确认充值入账' : '确认赠送'}</Button>
    <BillingConfirmation open={review !== null} title={review?.kind === 'paid' ? '审阅人工确认充值' : '审阅赠送额度'} description="请核对目标账户、点数与原因。确认后只追加一笔账本记录，不发起支付。" busy={busy} error={feedback?.error ? feedback.text : null} confirmLabel="确认入账" onConfirm={() => { void confirmGrant() }} onClose={() => setReview(null)}>{review ? <dl className="space-y-4 text-sm"><div><dt className="text-muted-foreground">目标用户</dt><dd className="mt-1 break-all">{review.userId}</dd></div><div><dt className="text-muted-foreground">发放点数</dt><dd className="mt-1 text-2xl font-semibold">{billingPoints(review.units)} 点</dd></div><div><dt className="text-muted-foreground">收款</dt><dd className="mt-1">{review.kind === 'paid' ? `人工已确认人民币 ${review.cashAmountMicros / 1_000_000} 元` : '赠送，不计现金收入'}</dd></div><div><dt className="text-muted-foreground">有效期</dt><dd className="mt-1">{review.expiresAtMs === null ? '未设置到期日' : new Date(review.expiresAtMs).toLocaleString('zh-CN')}</dd></div><div><dt className="text-muted-foreground">原因与凭据说明</dt><dd className="mt-1 whitespace-pre-wrap break-words">{review.reason}</dd></div><div><dt className="text-muted-foreground">本次发放编号</dt><dd className="mt-1 break-all text-xs">{review.idempotencyKey}</dd></div></dl> : null}</BillingConfirmation>
  </form>
}
