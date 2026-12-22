"use client"

import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { CreateGrowthPlanRequest, GrowthPlanRequest, GrowthPlanRequestsResponse, SubscriptionPlanOverviewItem } from '@repo/contracts'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useWebDashboardContext } from '@/components/web-dashboard-guard'
import { notifyBillingChanged } from '@/components/billing/billing-events'
import { http } from '@/lib/http'
import { trackGrowthEvent } from '@/lib/growth-events'
import { points } from '../../credits/_components/credit-format'
import styles from '../../_components/inbox/inbox-theme.module.css'

const statuses = { pending: '等待处理', needs_info: '需要补充信息', approved: '已通过', rejected: '未通过' } as const
const dateTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
function errorText(cause: unknown) { return cause instanceof Error ? cause.message : '申请暂未完成，请稍后重试。' }
function useApplications() {
  const { profile, session } = useWebDashboardContext()
  return useQuery({
    queryKey: ['growth-plan-requests', profile.id, session.sessionId],
    queryFn: ({ signal }) => http.get<GrowthPlanRequestsResponse>('/rpc/growth/plan-requests', { signal }),
    staleTime: 10_000,
    refetchInterval: (query) => query.state.data?.items.some((item) => item.status === 'pending' || item.status === 'needs_info') ? 15_000 : false,
    refetchIntervalInBackground: false,
  })
}

export function PlanApplicationHistory({ plans, trialPlanId, onContinue }: { plans: SubscriptionPlanOverviewItem[]; trialPlanId?: string; onContinue: (plan: SubscriptionPlanOverviewItem) => void }) {
  const { profile } = useWebDashboardContext()
  const query = useApplications()
  const client = useQueryClient()
  const approvedRef = useRef('')
  useEffect(() => {
    const approved = (query.data?.items ?? []).filter((item) => item.status === 'approved').map((item) => `${item.id}:${item.updatedAtMs}`).sort().join(',')
    if (approved && approved !== approvedRef.current) {
      void client.invalidateQueries({ queryKey: ['subscription-overview', profile.id] })
      notifyBillingChanged()
    }
    approvedRef.current = approved
  }, [client, profile.id, query.data])
  return <section className="mb-8 rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6" aria-labelledby="plan-applications-title">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="plan-applications-title" className="text-sm font-medium">我的开通申请</h2><Button type="button" variant="ghost" className="h-8 rounded-full text-xs" disabled={query.isFetching} onClick={() => { void query.refetch() }}>{query.isFetching ? '更新中…' : '刷新进度'}</Button></div>
    {query.isPending ? <p role="status" className="mt-3 text-xs text-[var(--companion-muted)]">正在读取申请…</p> : query.isError ? <p role="alert" className="mt-3 text-xs leading-6 text-[var(--companion-danger)]">{errorText(query.error)}</p> : query.data?.items.length ? <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">{query.data.items.map((item) => {
      const plan = plans.find((value) => value.id === item.planId && value.id !== trialPlanId)
      return <article key={item.id} className="rounded-2xl border border-[var(--companion-border)] p-4 text-xs"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-medium">{item.planName}</h3><span className="rounded-full bg-[var(--companion-accent-soft)] px-2.5 py-1 text-[var(--companion-accent)]">{statuses[item.status]}</span></div><p className="mt-2 text-[var(--companion-dim)]">提交于 {dateTime.format(item.createdAtMs)} · 申请时标价 {item.planPrice}</p>{item.reviewNote ? <p className="mt-3 whitespace-pre-wrap break-words leading-6 text-[var(--companion-muted)]">处理反馈：{item.reviewNote}</p> : null}{item.status === 'pending' ? <p className="mt-3 leading-6 text-[var(--companion-muted)]">申请已送达，等待管理员确认；当前套餐和余额保持不变。</p> : item.status === 'needs_info' ? <div className="mt-3"><p className="leading-6 text-[var(--companion-muted)]">请根据反馈补充说明后重新提交。</p>{plan ? <Button className="mt-2 h-8 rounded-full text-xs" variant="outline" onClick={() => onContinue(plan)}>补充申请信息</Button> : <p className="mt-2 leading-6 text-[var(--companion-muted)]">此套餐已不在可选列表，请联系管理员或选择其他套餐。</p>}</div> : item.status === 'approved' ? <p className="mt-3 leading-6 text-[var(--companion-muted)]">此申请已经批准，实际当前权益与余额以上方账户记录为准。</p> : null}</article>
    })}</div> : <p className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">还没有开通申请。选择下面的套餐，提交希望使用的方式和需要确认的问题，由管理员跟进。</p>}
  </section>
}

export function PlanApplicationDialog({ plan, trial = false, onClose }: { plan: SubscriptionPlanOverviewItem; trial?: boolean; onClose: () => void }) {
  const { profile, session } = useWebDashboardContext()
  const client = useQueryClient()
  const query = useApplications()
  const existing = query.data?.items.find((item) => item.planId === plan.id && (item.status === 'pending' || item.status === 'needs_info'))
  const [note, setNote] = useState('')
  const initialized = useRef(false)
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState<GrowthPlanRequest | null>(null)
  useEffect(() => { trackGrowthEvent('plan_request_open', { targetId: plan.id }) }, [plan.id])
  useEffect(() => {
    if (initialized.current || !query.data) return
    initialized.current = true
    if (existing) setNote(existing.note)
  }, [existing, query.data])
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (trial || running.current || !note.trim() || !query.data || query.isError || existing?.status === 'pending') return
    running.current = true; setBusy(true); setError('')
    try {
      const value = await http.post<GrowthPlanRequest, CreateGrowthPlanRequest>('/rpc/growth/plan-requests', { planId: plan.id, note: note.trim() })
      setSubmitted(value)
      await client.invalidateQueries({ queryKey: ['growth-plan-requests', profile.id, session.sessionId] })
    } catch (cause) { setError(errorText(cause)) }
    finally { running.current = false; setBusy(false) }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}><DialogContent className={`${styles.theme} dark max-h-[90svh] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 text-[var(--companion-fg)] sm:max-w-lg sm:p-6`} showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => { if (busy) event.preventDefault() }}>
    <DialogHeader><DialogTitle>{trial ? '新用户自动体验' : submitted ? '申请已送达' : existing?.status === 'needs_info' ? '补充开通申请' : '申请开通套餐'}</DialogTitle><DialogDescription className="leading-6 text-[var(--companion-muted)]">{trial ? '符合条件的新用户自动获得一次体验，无需提交开通申请，也不能重复申请体验套餐。' : '先告诉我们你的需要，管理员会在核对后处理。提交申请不会付款或立即更换当前套餐。'}</DialogDescription></DialogHeader>
    <div className="space-y-2 rounded-2xl border border-[var(--companion-border)] p-4 text-xs leading-6"><p className="text-sm font-medium">{plan.name} · 标价 {plan.price}</p><p>内含 {points(plan.includedCreditUnits)} 点{plan.grantIntervalDays ? ` / 每 ${plan.grantIntervalDays} 天` : ' / 整个授权期'} · {plan.durationDays === null ? '无固定到期日' : `${plan.durationDays} 天有效`}</p><p className="break-all text-[var(--companion-muted)]">申请账户：{profile.name} · {profile.email}</p><p className="break-all text-[var(--companion-dim)]">用户 ID：{profile.id}</p></div>
    {trial ? <DialogFooter><Button type="button" onClick={onClose} className="rounded-full">知道了</Button></DialogFooter> : submitted ? <div className="space-y-3"><p role="status" className="text-sm leading-7">{statuses[submitted.status]}。你可以在“我的开通申请”查看进度和管理员反馈。</p><p className="text-xs leading-6 text-[var(--companion-muted)]">当前套餐与余额不会因提交申请改变。批准后，套餐包含点数自动可用，无需独立领取。</p><DialogFooter><Button type="button" onClick={onClose} className="rounded-full">知道了</Button></DialogFooter></div> : <form onSubmit={(event) => { void submit(event) }} className="space-y-4">
      {query.isPending ? <p role="status" className="text-xs text-[var(--companion-muted)]">正在核对已有申请…</p> : null}
      {query.isError ? <p role="alert" className="text-xs leading-6 text-[var(--companion-danger)]">{errorText(query.error)} <button type="button" className="underline" onClick={() => { void query.refetch() }}>重新读取</button></p> : null}
      {existing?.reviewNote ? <p className="rounded-xl bg-[var(--companion-bg)] p-3 text-xs leading-6">需要补充：{existing.reviewNote}</p> : null}
      {existing?.status === 'pending' ? <p role="status" className="text-sm leading-6">这个套餐已有待处理申请，无需重复提交。请在申请列表查看进度。</p> : <label className="grid gap-2 text-xs">使用需求与需要确认的问题<Textarea autoFocus rows={4} required maxLength={1000} disabled={busy || query.isPending} value={note} onChange={(event) => setNote(event.target.value)} className="min-h-28 rounded-xl border-[var(--companion-border)] bg-[var(--companion-bg)] text-sm leading-6 dark:bg-[var(--companion-bg)]" placeholder="例如：希望和多位伙伴群聊，想了解套餐期限与包含额度。请不要填写密码、验证码或 API Key。" /></label>}
      <p className="text-[11px] leading-6 text-[var(--companion-muted)]">管理员批准后才会实际开通。更换套餐会替换当前授权并使旧套餐未用额度失效；充值余额不受影响。若需要续期现有套餐，请联系管理员核对续期方式。</p>
      {error ? <p role="alert" className="text-xs leading-6 text-[var(--companion-danger)]">{error}</p> : null}
      <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={onClose} className="rounded-full">{existing?.status === 'pending' ? '关闭' : '取消'}</Button>{existing?.status !== 'pending' ? <Button type="submit" disabled={busy || !note.trim() || !query.data || query.isError} className="rounded-full bg-[var(--companion-accent)] text-[var(--companion-accent-strong)] hover:bg-[#efc9db]">{busy ? '提交中…' : existing?.status === 'needs_info' ? '补充并重新提交' : '提交开通申请'}</Button> : null}</DialogFooter>
    </form>}
  </DialogContent></Dialog>
}
