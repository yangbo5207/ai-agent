"use client"

import { useState } from 'react'
import { RefreshCw, UserPlus } from 'lucide-react'
import { Button } from '@repo/ui/button'
import { useAdminSubscriptionsPage } from '../hooks/use-admin-subscriptions-page'
import { AssignSubscriptionSheet, type SubscriptionAction } from '../../subscription-plans/_components/assign-subscription-sheet'
import { SubscriptionNavigation, subscriptionError } from '../../subscription-plans/_components/subscription-shared'
import { SubscribedUsersList } from './subscribed-users-list'

export function SubscriptionsPage() {
  const state = useAdminSubscriptionsPage()
  const [assignment, setAssignment] = useState<{ userId: string; action: SubscriptionAction } | null>(null)
  const [feedback, setFeedback] = useState('')
  const assignable = !state.isLoading && !state.error && state.plans.some((plan) => plan.status === 'active')
  return <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight">用户订阅</h1><p className="mt-2 text-sm leading-6 text-muted-foreground">按用户 ID 或邮箱分配套餐即可使用内含点数，查看到期状态与下次额度更新时间。</p></div><Button disabled={!assignable} onClick={() => { setAssignment({ userId: '', action: 'assign' }); setFeedback('') }}><UserPlus className="size-4" />分配套餐</Button></header>
    <SubscriptionNavigation active="users" />
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">最近套餐授权</h2><p className="mt-1 text-xs text-muted-foreground">共 {state.total} 位用户；每人显示最近一次授权，包含已到期与已撤销记录。</p></div><Button type="button" variant="ghost" size="sm" disabled={state.isFetching} onClick={() => { void state.refetch() }}><RefreshCw className="size-4" />刷新</Button></div>
      {feedback ? <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">{feedback}</p> : null}
      {state.error ? <div role="alert" className="rounded-lg border border-destructive/30 p-5 text-sm text-destructive"><p>{subscriptionError(state.error)}</p><Button type="button" variant="outline" className="mt-3" disabled={state.isFetching} onClick={() => { void state.refetch() }}>重新加载</Button></div> : state.isLoading ? <p role="status" className="rounded-lg border py-14 text-center text-sm text-muted-foreground">正在读取用户订阅…</p> : state.subscriptions.length ? <SubscribedUsersList subscriptions={state.subscriptions} plans={state.plans} canAssign={Boolean(assignable)} onManage={(userId, action) => { setAssignment({ userId, action }); setFeedback('') }} /> : <div className="rounded-lg border border-dashed py-14 text-center"><p className="text-sm font-medium">{state.page > 1 ? '这一页暂无记录' : '还没有套餐授权'}</p><p className="mt-2 text-sm text-muted-foreground">通过完整用户 ID 或邮箱查找并分配，不受用户列表分页限制。</p></div>}
      <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-muted-foreground"><span>第 {state.page} / {Math.max(1, state.totalPages)} 页</span><Button type="button" variant="outline" size="sm" disabled={state.isLoading || state.page <= 1} onClick={() => state.setPage((page) => Math.max(1, page - 1))}>上一页</Button><Button type="button" variant="outline" size="sm" disabled={state.isLoading || state.page >= state.totalPages} onClick={() => state.setPage((page) => page + 1)}>下一页</Button></div>
      <p className="text-xs leading-6 text-muted-foreground">本期套餐额度包含自动补齐的差额，不是当前剩余余额。提高套餐额度会自动同步有效授权，保留已消费、已预占、原到期日与原额度周期，不补历史周期；降低额度不追回本期点数，后续周期按最新额度执行。其他权益按开通时的配置生效，无需额外领取或重新分配。</p>
      <p className="text-xs leading-6 text-muted-foreground">立即续期会从现在重开周期，不顺延原到期日；更换、续期或撤销均使旧套餐未用额度失效，充值与独立赠送不受影响。所有操作保留历史，不自动收款或续费。</p>
    </section>
    {assignment ? <AssignSubscriptionSheet plans={state.plans} initialUserId={assignment.userId} initialAction={assignment.action} onClose={() => setAssignment(null)} onAssigned={(message) => { setFeedback(message); setAssignment(null) }} /> : null}
  </div>
}
