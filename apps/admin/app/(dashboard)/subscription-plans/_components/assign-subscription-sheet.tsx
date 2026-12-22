"use client"

import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { LookupSubscriptionUserResponse, SubscriptionPlanListItem } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { formatAdminDateTime } from '@/lib/admin-ui'
import { assignSubscriptionUser, lookupSubscriptionUser, renewSubscriptionUser, revokeSubscriptionUser } from '../../subscriptions/api'
import { planCapabilities, planCreditSchedule, planPeriod, subscriptionError } from './subscription-shared'

export type SubscriptionAction = 'assign' | 'renew' | 'revoke'
type Review = { action: SubscriptionAction; target: LookupSubscriptionUserResponse; plan: SubscriptionPlanListItem | null; reason: string; idempotencyKey: string }
const actionLabel: Record<SubscriptionAction, string> = { assign: '分配套餐', renew: '立即续期', revoke: '撤销授权' }
const statusLabel = { active: '有效', expired: '已到期', revoked: '已撤销' }

export function AssignSubscriptionSheet({ plans, initialPlanId = '', initialUserId = '', initialAction = 'assign', onClose, onAssigned }: {
  plans: SubscriptionPlanListItem[]; initialPlanId?: string; initialUserId?: string; initialAction?: SubscriptionAction; onClose: () => void; onAssigned: (message: string) => void
}) {
  const { profile, session } = useAdminDashboardContext()
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<'userId' | 'email'>('userId')
  const [identifier, setIdentifier] = useState(initialUserId)
  const [planId, setPlanId] = useState(initialPlanId)
  const [action, setAction] = useState<SubscriptionAction>(initialAction)
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<LookupSubscriptionUserResponse | null>(null)
  const [looking, setLooking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<Review | null>(null)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const running = useRef(false)
  const activePlans = plans.filter((plan) => plan.status === 'active')
  const selected = activePlans.find((plan) => plan.id === (action === 'renew' ? result?.current?.plan.id : planId))
  const eligible = result?.user.status === 'active' && result.user.isWebUser
  const samePlan = action === 'assign' && Boolean(result?.current && result.current.plan.id === planId)
  const canReview = Boolean(result && reason.trim() && (action === 'revoke' ? result.current && result.current.status !== 'revoked' : eligible && selected && !samePlan))
  useEffect(() => () => request.current?.abort(), [])

  function clearLookup() { request.current?.abort(); request.current = null; setLooking(false); setResult(null); setReview(null); setError('') }
  async function lookup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (looking || busy || !identifier.trim()) return
    const controller = new AbortController()
    request.current?.abort(); request.current = controller
    setLooking(true); setResult(null); setReview(null); setError('')
    try {
      const [user] = await Promise.all([
        lookupSubscriptionUser(kind === 'email' ? { email: identifier.trim() } : { userId: identifier.trim() }, controller.signal),
        queryClient.refetchQueries({ queryKey: ['subscription-management', profile.id, session.sessionId, 'plans'] }, { throwOnError: true }),
      ])
      if (request.current === controller && !controller.signal.aborted) setResult(user)
    } catch (cause) { if (!controller.signal.aborted) setError(subscriptionError(cause)) }
    finally { if (request.current === controller) { request.current = null; setLooking(false) } }
  }
  function prepareReview() {
    if (!canReview || !result) return
    setError('')
    setReview({ action, target: result, plan: selected ?? null, reason: reason.trim(), idempotencyKey: crypto.randomUUID() })
  }
  async function submit() {
    if (running.current || !review) return
    running.current = true; setBusy(true); setError('')
    try {
      const common = { userId: review.target.user.id, reason: review.reason, idempotencyKey: review.idempotencyKey }
      let changed = false
      if (review.action === 'assign' && review.plan) {
        const saved = await assignSubscriptionUser({ ...common, planId: review.plan.id, expectedBindingId: review.target.current?.bindingId ?? null, expectedBindingStatus: review.target.current?.status ?? null, expectedPlanUpdatedAtMs: review.plan.updatedAtMs })
        changed = saved.changed
      } else if (review.action === 'renew' && review.target.current && review.plan) {
        const saved = await renewSubscriptionUser({ ...common, expectedBindingId: review.target.current.bindingId, expectedBindingStatus: review.target.current.status, expectedPlanUpdatedAtMs: review.plan.updatedAtMs })
        changed = saved.changed
      } else if (review.action === 'revoke' && review.target.current) {
        const saved = await revokeSubscriptionUser({ ...common, expectedBindingId: review.target.current.bindingId, expectedBindingStatus: review.target.current.status })
        changed = saved.changed
      } else throw new Error('授权信息不完整，请返回重新查找用户。')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['subscription-management', profile.id, session.sessionId] }),
        queryClient.invalidateQueries({ queryKey: ['billing-plan-report', profile.id, session.sessionId] }),
      ])
      onAssigned(changed ? `${review.target.user.name || review.target.user.email || review.target.user.id}：${actionLabel[review.action]}已完成。` : '这项授权已处理，未重复增加或重置套餐额度。')
    } catch (cause) {
      setError(`${subscriptionError(cause)} 重试将使用同一操作编号，不重复增加额度；若提示授权或套餐已变化，请返回重新查找后确认。`)
    } finally { running.current = false; setBusy(false) }
  }

  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <SheetContent className="w-full sm:max-w-xl" showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => event.preventDefault()}>
      <SheetHeader className="pr-10"><SheetTitle>{review ? `确认${actionLabel[review.action]}` : '管理用户套餐授权'}</SheetTitle><SheetDescription className="leading-6">精确查找用户，核对套餐内含额度、有效期与现有授权。分配后即可使用包含点数，无需独立发放或领取。所有操作记录原因，不创建现金付款记录。</SheetDescription></SheetHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
        {!review ? <>
          <form onSubmit={(event) => { void lookup(event) }} className="space-y-3 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-3"><Label htmlFor="subscription-user-identifier">查找用户</Label><select aria-label="查找方式" value={kind} disabled={busy || looking} onChange={(event) => { clearLookup(); setKind(event.target.value as 'userId' | 'email'); setIdentifier('') }} className="h-8 rounded-md border bg-background px-2 text-xs"><option value="userId">用户 ID</option><option value="email">邮箱地址</option></select></div>
            <div className="flex gap-2"><Input id="subscription-user-identifier" required type={kind === 'email' ? 'email' : 'text'} maxLength={kind === 'email' ? 254 : 100} autoComplete="off" value={identifier} disabled={busy || looking} placeholder={kind === 'email' ? 'user@example.com' : '粘贴完整用户 ID'} onChange={(event) => { clearLookup(); setIdentifier(event.target.value) }} /><Button type="submit" variant="outline" disabled={busy || looking || !identifier.trim()}>{looking ? '查找中…' : '查找'}</Button></div>
            <p className="text-xs leading-5 text-muted-foreground">用户可从 Web 个人资料页复制自己的 ID，不受列表分页限制。</p>
          </form>
          {result ? <section className="space-y-3 rounded-lg border p-4" aria-label="查找结果"><div><h3 className="font-medium">{result.user.name || '未设置名称'}</h3><p className="mt-1 break-all text-sm text-muted-foreground">{result.user.email ?? '未设置邮箱'}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{result.user.id}</p></div>
            <div className="border-t pt-3 text-sm"><p className="text-xs text-muted-foreground">最近授权</p>{result.current ? <><p className="mt-1 font-medium">{result.current.plan.name} · {statusLabel[result.current.status]}</p><p className="mt-1 text-xs text-muted-foreground">到期：{result.current.expiresAtMs === null ? '不限期' : formatAdminDateTime(result.current.expiresAtMs)}</p><p className="mt-1 text-xs text-muted-foreground">{result.current.status === 'active' ? '本期套餐额度：' : '最近一期套餐额度：'}{planCreditSchedule(result.current.plan)}{result.current.nextGrantAtMs !== null ? ` · 下次额度更新 ${formatAdminDateTime(result.current.nextGrantAtMs)}` : ''}</p>{result.current.status === 'active' ? <p className="mt-2 text-xs leading-6 text-muted-foreground">提高套餐额度会自动补齐本期差额，无需重新分配或续期；已消费、已预占、原到期日与原额度周期保留，不补历史周期。降低额度不追回本期点数，后续周期按最新额度执行；其他权益保持开通时的配置。</p> : null}</> : <p className="mt-1">尚未分配套餐</p>}</div>
            {!eligible ? <p role="alert" className="text-sm leading-6 text-destructive">{result.user.status !== 'active' ? '该用户已停用或删除，不能分配或续期；可核对并撤销已有授权。' : '该账户不是 Web 用户，不能分配或续期。'}</p> : null}
          </section> : null}
          <div className="space-y-2"><Label htmlFor="subscription-action">操作类型</Label><select id="subscription-action" value={action} disabled={busy} onChange={(event) => setAction(event.target.value as SubscriptionAction)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="assign">分配 / 更换套餐</option><option value="renew">立即续期（重新开始周期）</option><option value="revoke">撤销套餐授权</option></select></div>
          {action === 'assign' ? <div className="space-y-2"><Label htmlFor="subscription-plan-choice">要分配的套餐</Label><select id="subscription-plan-choice" value={planId} disabled={busy || activePlans.length === 0} onChange={(event) => setPlanId(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="">请选择启用中的套餐</option>{activePlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.price} / {planPeriod(plan.billingPeriod)}</option>)}</select>{activePlans.length === 0 ? <p className="text-xs text-destructive">暂无可分配套餐，请先创建或启用一个套餐。</p> : null}</div> : null}
          {action !== 'revoke' && selected ? <div className="space-y-2 rounded-lg bg-muted/50 p-4 text-sm"><p className="font-medium">{selected.name} · {selected.code}</p><p>{planCreditSchedule(selected)}</p><p className="text-xs text-muted-foreground">{selected.durationDays === null ? '长期有效' : `从本次确认成功起 ${selected.durationDays} 天有效`} · {selected.maxAgents} 个伙伴</p><p className="text-xs text-muted-foreground">{selected.allowedModels.length ? `限 ${selected.allowedModels.length} 个平台模型` : '允许全部平台模型'}</p><p className="text-xs leading-6 text-muted-foreground">套餐包含点数随授权自动可用。每期额度至下一次额度更新或套餐到期时失效，不结转；长期共用一份额度时不设到期。</p></div> : null}
          {action === 'renew' && result && (!result.current || !selected) ? <p role="alert" className="text-sm text-destructive">没有可续期的启用中套餐，请选择分配其他套餐。</p> : null}
          {samePlan ? <p role="status" className="text-sm leading-6 text-muted-foreground">该用户已有此套餐记录，重复分配不会重置余额或有效期。有效授权会自动同步提高后的本期额度，无需重新分配或续期；已结束的授权不会因重复分配而恢复。</p> : null}
          <div className="space-y-2"><Label htmlFor="subscription-action-reason">操作原因</Label><textarea id="subscription-action-reason" required maxLength={500} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="例如：人工确认本期服务资格、套餐升级或终止授权" /></div>
        </> : <dl className="space-y-5 rounded-lg border p-5 text-sm">
          <div><dt className="text-muted-foreground">用户</dt><dd className="mt-1 font-medium">{review.target.user.name || '未设置名称'}</dd><dd className="mt-1 break-all">{review.target.user.email ?? '未设置邮箱'}</dd><dd className="mt-2 break-all font-mono text-xs text-muted-foreground">{review.target.user.id}</dd></div>
          <div><dt className="text-muted-foreground">原授权</dt><dd className="mt-1">{review.target.current ? `${review.target.current.plan.name} · ${statusLabel[review.target.current.status]}` : '无套餐'}</dd></div>
          {review.action !== 'revoke' && review.plan ? <>
            <div><dt className="text-muted-foreground">本次生效套餐</dt><dd className="mt-1 font-medium">{review.plan.name} · {review.plan.code}</dd><dd className="mt-1">{planCreditSchedule(review.plan)}</dd><dd className="mt-1">{review.plan.durationDays === null ? '长期有效' : `从确认成功时开始 ${review.plan.durationDays} 天有效`}</dd><dd className="mt-1 text-xs text-muted-foreground">展示价格 {review.plan.price} / {planPeriod(review.plan.billingPeriod)}，本操作不收款。</dd></div>
            <div><dt className="text-muted-foreground">套餐权益</dt><dd className="mt-1">{review.plan.maxAgents} 个伙伴{planCapabilities.filter((capability) => capability.key !== 'supportsAgentTimeEvolution' && review.plan?.[capability.key]).map((capability) => ` · ${capability.label}`).join('')}</dd><dd className="mt-2 break-all text-xs text-muted-foreground">{review.plan.allowedModels.length ? `允许的平台模型：${review.plan.allowedModels.map((model) => `${model.provider}/${model.model}`).join('、')}` : '允许全部平台模型'}</dd></div>
            {review.action === 'renew' ? <div className="rounded-md bg-amber-500/10 p-3 text-amber-800 dark:text-amber-300">立即按最新套餐配置重开周期，原到期时间不顺延。即使原套餐尚未到期，旧周期未用的套餐点数也会失效。</div> : null}
          </> : <div><dt className="text-muted-foreground">撤销影响</dt><dd className="mt-1 leading-6">停止套餐权益和后续额度更新，当前未用的套餐点数失效；操作不能自动恢复原周期。</dd></div>}
          <div><dt className="text-muted-foreground">原因</dt><dd className="mt-1 whitespace-pre-wrap break-words">{review.reason}</dd></div>
        </dl>}
        <p className="rounded-lg bg-muted/50 p-3 text-xs leading-6 text-muted-foreground">更换、续期或撤销会使原套餐未使用额度失效；已预占额度继续按原账单结算，过期释放不恢复可用额度。充值和单独手工赠送不受影响。不会模拟付款、自动扣款或续费。</p>
        {error ? <p role="alert" className="break-words text-sm leading-6 text-destructive">{error}</p> : null}
      </div>
      <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-end"><Button type="button" variant="outline" disabled={busy} onClick={() => review ? clearLookup() : onClose()}>{review ? '返回重新核对' : '取消'}</Button><Button type="button" variant={(review?.action ?? action) === 'revoke' ? 'destructive' : 'default'} disabled={busy || looking || (!review && !canReview)} onClick={() => review ? void submit() : prepareReview()}>{busy ? '处理中…' : review ? `确认${actionLabel[review.action]}` : '审阅授权信息'}</Button></SheetFooter>
    </SheetContent>
  </Sheet>
}
