"use client"

import { useRef, useState } from 'react'
import { Plus, RefreshCw, Search, UserPlus } from 'lucide-react'
import type { SubscriptionPlanListItem } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { useAdminSubscriptionPlansPage } from '../hooks/use-admin-subscription-plans-page'
import { SubscriptionPlansList, type PlanAction } from './subscription-plans-list'
import { SubscriptionPlanEditor } from './subscription-plan-editor'
import { AssignSubscriptionSheet } from './assign-subscription-sheet'
import { SubscriptionNavigation, subscriptionError } from './subscription-shared'
import { PlanRequests } from '../../growth/_components/plan-requests'

const actionLabels: Record<PlanAction, string> = { disable: '停用', enable: '启用', delete: '删除' }
export function SubscriptionPlansPage() {
  const state = useAdminSubscriptionPlansPage()
  const [view, setView] = useState<'plans' | 'requests'>('plans')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [editor, setEditor] = useState<{ plan: SubscriptionPlanListItem | null } | null>(null)
  const [assignment, setAssignment] = useState<{ planId: string } | null>(null)
  const [action, setAction] = useState<{ plan: SubscriptionPlanListItem; kind: PlanAction } | null>(null)
  const [actionError, setActionError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const running = useRef(false)
  const busy = actionBusy || state.isCreatingPlan || Boolean(state.updatingPlanId || state.disablingPlanId || state.enablingPlanId || state.deletingPlanId)
  const needle = search.trim().toLocaleLowerCase()
  const plans = state.plans.filter((plan) => (status === 'all' || plan.status === status) && (!needle || `${plan.name} ${plan.code}`.toLocaleLowerCase().includes(needle)))
  const activeCount = state.plans.filter((plan) => plan.status === 'active').length
  function openAction(plan: SubscriptionPlanListItem, kind: PlanAction) { setAction({ plan, kind }); setActionError(''); setFeedback('') }
  async function confirmAction() {
    if (!action || running.current) return
    running.current = true; setActionBusy(true); setActionError('')
    try {
      const mutate = action.kind === 'delete' ? state.deletePlan : action.kind === 'enable' ? state.enablePlan : state.disablePlan
      await mutate({ planId: action.plan.id })
      setFeedback(`「${action.plan.name}」已${actionLabels[action.kind]}。`); setAction(null)
    } catch (cause) { setActionError(subscriptionError(cause)) }
    finally { running.current = false; setActionBusy(false) }
  }
  return <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight">套餐管理</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">配置套餐内含点数、有效期与可用权益，分配套餐后即可消费包含额度。</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={state.isLoading || Boolean(state.error) || activeCount === 0 || busy} onClick={() => { setAssignment({ planId: '' }); setFeedback('') }}><UserPlus className="size-4" />分配套餐</Button><Button disabled={busy} onClick={() => { setEditor({ plan: null }); setFeedback('') }}><Plus className="size-4" />创建套餐</Button></div></header>
    <SubscriptionNavigation active={view} onViewChange={setView} />
    {view === 'requests' ? <PlanRequests active /> : <>
    <dl className="grid grid-cols-3 gap-3">{[['全部套餐', state.plans.length], ['启用中', activeCount], ['已停用', state.plans.length - activeCount]].map(([label, value]) => <div key={label} className="rounded-lg border bg-card px-4 py-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{state.isLoading || state.error ? '—' : value}</dd></div>)}</dl>
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3"><div className="relative min-w-48 flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input aria-label="搜索套餐名称或编码" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索套餐名称或编码" className="pl-9" /></div><select aria-label="套餐状态" value={status} onChange={(event) => setStatus(event.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm"><option value="all">全部状态</option><option value="active">启用中</option><option value="disabled">已停用</option></select><Button type="button" variant="ghost" size="sm" className="ml-auto" disabled={state.isFetching} onClick={() => { void state.refetch() }}><RefreshCw className="size-4" />刷新</Button></div>
      {feedback ? <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">{feedback}</p> : null}
      {state.error ? <div role="alert" className="rounded-lg border border-destructive/30 p-5 text-sm text-destructive"><p>{subscriptionError(state.error)}</p><Button className="mt-3" type="button" variant="outline" disabled={state.isFetching} onClick={() => { void state.refetch() }}>重新加载</Button></div> : state.isLoading ? <p role="status" className="rounded-lg border py-14 text-center text-sm text-muted-foreground">正在读取套餐…</p> : plans.length ? <SubscriptionPlansList plans={plans} busy={busy} onEdit={(plan) => { setEditor({ plan }); setFeedback('') }} onAssign={(plan) => { setAssignment({ planId: plan.id }); setFeedback('') }} onAction={openAction} /> : <div className="rounded-lg border border-dashed py-14 text-center"><p className="text-sm font-medium">{state.plans.length ? '没有匹配的套餐' : '还没有套餐'}</p><p className="mt-2 text-sm text-muted-foreground">{state.plans.length ? '尝试其他关键词，或查看全部状态。' : '先创建套餐，再按用户 ID 或邮箱分配。'}</p></div>}
      <p className="text-xs leading-6 text-muted-foreground">分配套餐即包含陪伴点，提高额度会自动补齐有效授权的本期差额，无需额外操作。已消费、已预占、原到期日与原额度周期保留，不补历史周期；降低额度不追回本期点数，后续周期按最新额度执行。</p>
      <p className="text-xs leading-6 text-muted-foreground">其他权益按开通时的配置生效。停用或删除仅停止新的分配与续期，已有授权与历史记录保留。这里不自动收款或续费。</p>
    </section>
    </>}
    {editor ? <SubscriptionPlanEditor plan={editor.plan} onCreate={state.createPlan} onUpdate={state.updatePlan} onClose={() => setEditor(null)} onSaved={(message) => { setFeedback(message); setEditor(null) }} /> : null}
    {assignment ? <AssignSubscriptionSheet plans={state.plans} initialPlanId={assignment.planId} onClose={() => setAssignment(null)} onAssigned={(message) => { setFeedback(message); setAssignment(null) }} /> : null}
    <Sheet open={Boolean(action)} onOpenChange={(open) => { if (!open && !busy) setAction(null) }}><SheetContent className="w-full sm:max-w-lg" showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => { if (busy) event.preventDefault() }}>
      <SheetHeader className="pr-10"><SheetTitle>{action ? `确认${actionLabels[action.kind]}套餐` : '套餐操作'}</SheetTitle><SheetDescription className="leading-6">{action?.kind === 'enable' ? '启用后，此套餐重新出现在可选列表，管理员可继续为用户分配或续期。' : action?.kind === 'delete' ? '软删除后，此套餐将从管理与可选列表移除，不能再分配或续期，当前界面不能恢复。已有授权的权益和原额度周期继续生效，后续周期按套餐最新额度更新，直至到期或手动撤销；历史保留，不触发退款。' : '停用后，此套餐不接受新的分配或续期。已有授权的权益和原额度周期继续生效，后续周期按套餐最新额度更新，直至到期或手动撤销。你可以随时重新启用。'}</SheetDescription></SheetHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">{action ? <div className="rounded-lg border p-4"><p className="font-medium">{action.plan.name}</p><p className="mt-2 break-all font-mono text-xs text-muted-foreground">{action.plan.code}</p></div> : null}{actionError ? <p role="alert" className="text-sm text-destructive">{actionError}</p> : null}</div>
      <SheetFooter className="border-t sm:flex-row sm:justify-end"><Button type="button" variant="outline" disabled={busy} onClick={() => setAction(null)}>取消</Button><Button type="button" variant={action?.kind === 'delete' ? 'destructive' : 'default'} disabled={busy || !action} onClick={() => { void confirmAction() }}>{busy ? '处理中…' : action ? `确认${actionLabels[action.kind]}` : '确认'}</Button></SheetFooter>
    </SheetContent></Sheet>
  </div>
}
