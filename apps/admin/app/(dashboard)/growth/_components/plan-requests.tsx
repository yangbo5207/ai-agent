"use client"

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { GrowthPlanRequest, ReviewGrowthPlanRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { formatAdminDateTime } from '@/lib/admin-ui'
import { getSubscriptionPlanList } from '../../subscription-plans/api'
import { planCreditSchedule } from '../../subscription-plans/_components/subscription-shared'
import { lookupSubscriptionUser } from '../../subscriptions/api'
import { growthApi } from '../api'
import { GrowthEmpty, GrowthError, growthError, requestStatusLabels } from './growth-shared'

export function PlanRequests({ active }: { active: boolean }) {
  const { profile, session } = useAdminDashboardContext()
  const client = useQueryClient()
  const prefix = ['growth-admin', profile.id, session.sessionId] as const
  const query = useQuery({ queryKey: [...prefix, 'requests'], queryFn: ({ signal }) => growthApi.requests(signal), enabled: active, staleTime: 15_000 })
  const [status, setStatus] = useState('open')
  const [search, setSearch] = useState('')
  const [reviewing, setReviewing] = useState<GrowthPlanRequest | null>(null)
  const [notice, setNotice] = useState('')
  const needle = search.trim().toLocaleLowerCase()
  const items = (query.data?.items ?? []).filter((item) => (status === 'all' || status === 'open' ? status === 'all' || item.status === 'pending' || item.status === 'needs_info' : item.status === status) && (!needle || `${item.userId} ${item.userName} ${item.userEmail ?? ''} ${item.planName}`.toLocaleLowerCase().includes(needle)))
  async function changed(value: GrowthPlanRequest) {
    setReviewing(null); setNotice(`申请已处理：${requestStatusLabels[value.status]}。${value.status === 'approved' ? '套餐分配已由服务端一并完成。' : ''}`)
    await Promise.all([
      client.invalidateQueries({ queryKey: prefix }),
      client.invalidateQueries({ queryKey: ['subscription-management', profile.id, session.sessionId] }),
      client.invalidateQueries({ queryKey: ['billing-plan-report', profile.id, session.sessionId] }),
    ])
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">套餐开通申请</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">批准后立即分配申请套餐，包含的点数自动可用；不是付款确认。更换套餐会使原套餐未用额度失效，审批前请核对当前授权。</p></div><Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch() }}>刷新申请</Button></div>
    <div className="flex flex-wrap gap-3"><Input className="sm:max-w-sm" aria-label="查找套餐申请" placeholder="用户名称、邮箱、ID 或套餐" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="申请状态" value={status} onChange={(event) => setStatus(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="open">待处理及待补充</option><option value="all">全部状态</option>{Object.entries(requestStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
    {notice ? <p role="status" className="rounded-lg bg-muted/50 p-3 text-sm">{notice}</p> : null}
    {query.isError ? <GrowthError error={query.error} retry={() => { void query.refetch() }} /> : query.isPending ? <p role="status" className="text-sm text-muted-foreground">正在读取申请…</p> : items.length ? <Table><TableHeader><TableRow><TableHead>申请用户</TableHead><TableHead>申请套餐</TableHead><TableHead>状态</TableHead><TableHead>提交时间</TableHead><TableHead>操作</TableHead></TableRow></TableHeader><TableBody>{items.map((item) => <TableRow key={item.id}><TableCell><p className="font-medium">{item.userName || '未设置名称'}</p><p className="mt-1 break-all text-xs text-muted-foreground">{item.userEmail || item.userId}</p></TableCell><TableCell><p>{item.planName}</p><p className="mt-1 text-xs text-muted-foreground">申请时标价 {item.planPrice}</p></TableCell><TableCell>{requestStatusLabels[item.status]}</TableCell><TableCell className="whitespace-nowrap">{formatAdminDateTime(item.createdAtMs)}</TableCell><TableCell><Button size="sm" variant="outline" onClick={() => { setReviewing(item); setNotice('') }}>{item.status === 'pending' || item.status === 'needs_info' ? '核对并处理' : '查看记录'}</Button></TableCell></TableRow>)}</TableBody></Table> : <GrowthEmpty>当前没有匹配的申请。</GrowthEmpty>}
    {query.data ? <p className="text-xs leading-6 text-muted-foreground">本页读取最近最多 100 条申请，待处理项优先；当前筛选匹配 {items.length} 条。</p> : null}
    {reviewing ? <PlanRequestReview key={`${reviewing.id}:${reviewing.updatedAtMs}`} item={reviewing} onClose={() => setReviewing(null)} onSaved={changed} /> : null}
  </div>
}

function PlanRequestReview({ item, onClose, onSaved }: { item: GrowthPlanRequest; onClose: () => void; onSaved: (value: GrowthPlanRequest) => Promise<void> }) {
  const { profile, session } = useAdminDashboardContext()
  const [decision, setDecision] = useState<ReviewGrowthPlanRequest['status']>('approved')
  const [note, setNote] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const open = item.status === 'pending' || item.status === 'needs_info'
  const lookup = useQuery({ queryKey: ['growth-admin', profile.id, session.sessionId, 'request-user', item.id, item.updatedAtMs], queryFn: ({ signal }) => lookupSubscriptionUser({ userId: item.userId }, signal), enabled: open, staleTime: 0 })
  const plans = useQuery({ queryKey: ['subscription-management', profile.id, session.sessionId, 'plans'], queryFn: ({ signal }) => getSubscriptionPlanList(signal), enabled: open, staleTime: 0 })
  const plan = plans.data?.items.find((value) => value.id === item.planId)
  const target = lookup.data
  const snapshotMatches = target && (target.current?.bindingId ?? null) === item.expectedBindingId && (target.current?.status ?? null) === item.expectedBindingStatus && plan?.updatedAtMs === item.expectedPlanUpdatedAtMs
  const canApprove = Boolean(snapshotMatches && plan?.status === 'active' && target?.user.status === 'active' && target.user.isWebUser && !lookup.isError && !plans.isError && !lookup.isFetching && !plans.isFetching)
  async function submit() {
    if (running.current || !open || !note.trim() || !confirmed || decision === 'approved' && !canApprove) return
    running.current = true; setBusy(true); setError('')
    try { const value = await growthApi.review(item.id, { status: decision, note: note.trim(), expectedUpdatedAtMs: item.updatedAtMs }); await onSaved(value) }
    catch (cause) { setError(`${growthError(cause)} 若申请、套餐或现有授权已变化，请关闭并刷新记录后重新核对。`) }
    finally { running.current = false; setBusy(false) }
  }
  return <Sheet open onOpenChange={(value) => { if (!value && !busy) onClose() }}><SheetContent className="w-full sm:max-w-xl" showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => { if (busy) event.preventDefault() }}>
    <SheetHeader><SheetTitle>{open ? '核对套餐申请' : '申请处理记录'}</SheetTitle><SheetDescription>核对申请人与套餐后处理。批准会实际改变用户套餐及其内含额度，不产生现金订单。</SheetDescription></SheetHeader>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
      <dl className="space-y-3 rounded-lg border p-4 text-sm"><div><dt className="text-muted-foreground">申请人</dt><dd className="mt-1">{item.userName || '未设置名称'} · {item.userEmail || '未设置邮箱'}</dd><dd className="mt-1 break-all font-mono text-xs">{item.userId}</dd></div><div><dt className="text-muted-foreground">申请套餐</dt><dd className="mt-1">{item.planName} · 申请时标价 {item.planPrice}</dd></div><div><dt className="text-muted-foreground">用户说明</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-6">{item.note}</dd></div><div><dt className="text-muted-foreground">状态</dt><dd className="mt-1">{requestStatusLabels[item.status]}</dd></div>{item.reviewNote ? <div><dt className="text-muted-foreground">上次处理反馈</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-6">{item.reviewNote}</dd></div> : null}</dl>
      {open ? <>
        {lookup.isError ? <GrowthError error={lookup.error} retry={() => { void lookup.refetch() }} /> : null}{plans.isError ? <GrowthError error={plans.error} retry={() => { void plans.refetch() }} /> : null}
        {lookup.isPending || plans.isPending ? <p role="status" className="text-sm text-muted-foreground">正在核对真实用户与当前套餐…</p> : target ? <div className="space-y-2 rounded-lg bg-muted/50 p-4 text-sm"><p>当前授权：{target.current ? `${target.current.plan.name} · ${target.current.status === 'active' ? '有效' : target.current.status === 'expired' ? '已到期' : '已撤销'}` : '无套餐'}</p>{target.current ? <p className="text-xs leading-6 text-muted-foreground">{planCreditSchedule(target.current.plan)} · {target.current.expiresAtMs === null ? '无固定到期日' : `到期 ${formatAdminDateTime(target.current.expiresAtMs)}`}</p> : null}<p>申请套餐：{plan ? `${plan.name} · ${planCreditSchedule(plan)}` : '当前已不可用'}</p>{plan ? <p className="text-xs text-muted-foreground">{plan.durationDays === null ? '无固定到期日' : `批准后 ${plan.durationDays} 天有效`} · 最多 {plan.maxAgents} 位伙伴</p> : null}{!canApprove ? <p className="text-xs leading-6 text-destructive">当前用户、套餐或授权与申请条件不符，暂不能批准。可要求用户补充并重新提交，服务端会再次核对，避免覆盖已变化的授权。</p> : null}</div> : null}
        <fieldset disabled={busy} className="space-y-4"><label className="grid gap-2 text-sm">处理结果<select value={decision} onChange={(event) => { setDecision(event.target.value as ReviewGrowthPlanRequest['status']); setConfirmed(false) }} className="h-10 rounded-md border bg-background px-3"><option value="approved">批准并分配套餐</option><option value="needs_info">请用户补充信息</option><option value="rejected">不予开通</option></select></label><label className="grid gap-2 text-sm">给用户的处理说明<textarea required rows={4} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className="rounded-md border bg-background px-3 py-2" placeholder="说明开通结果，或明确还需要用户补充什么信息。" /></label><label className="flex items-start gap-2 rounded-md border p-3 text-sm leading-6"><input type="checkbox" className="mt-1.5" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>{decision === 'approved' ? '已核对身份与申请：批准即分配套餐，替换原绑定并使原套餐未用点数失效；新套餐内含额度自动可用，充值余额不变，不模拟收款。' : '已核对说明，确认将处理结果反馈给用户；本次不改变套餐或余额。'}</span></label></fieldset>
      </> : null}
      {error ? <p role="alert" className="text-sm leading-6 text-destructive">{error}</p> : null}
    </div><SheetFooter className="border-t sm:flex-row sm:justify-end"><Button variant="outline" disabled={busy} onClick={onClose}>{open ? '取消' : '关闭'}</Button>{open ? <Button disabled={busy || !confirmed || !note.trim() || decision === 'approved' && !canApprove} onClick={() => { void submit() }}>{busy ? '处理中…' : decision === 'approved' ? '确认批准并分配' : '提交处理结果'}</Button> : null}</SheetFooter>
  </SheetContent></Sheet>
}
