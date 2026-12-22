"use client"

import { useQuery } from '@tanstack/react-query'
import type { SubscriptionReportResponse } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { http } from '@/lib/http'
import { billingMoney, billingPoints, billingTime } from './billing-shared'

export function BillingPlanReport({ active }: { active: boolean }) {
  const { profile, session } = useAdminDashboardContext()
  const query = useQuery({ queryKey: ['billing-plan-report', profile.id, session.sessionId], queryFn: ({ signal }) => http.get<SubscriptionReportResponse>('/rpc/subscription/report', { signal }), enabled: active, staleTime: 30_000 })
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">套餐经营记录</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">按操作开始时的套餐归属统计套餐额度、消费及采购用量。套餐额度随授权自动可用；手动授权不是收款，套餐标价不计入收入。</p></div><Button type="button" variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch() }}>刷新统计</Button></div>
    {query.isPending ? <p role="status" className="text-sm text-muted-foreground">正在读取套餐统计…</p> : query.isError ? <p role="alert" className="text-sm text-destructive">{query.error instanceof Error ? query.error.message : '无法读取统计，请重试。'}</p> : query.data ? <>
      <div className="overflow-hidden rounded-lg border"><Table><TableHeader><TableRow><TableHead>套餐 / 有效授权</TableHead><TableHead>累计套餐额度 / 消费</TableHead><TableHead>业务操作</TableHead><TableHead>消费分摊收入</TableHead><TableHead>费率估算成本</TableHead><TableHead>成本待核对</TableHead></TableRow></TableHeader><TableBody>{query.data.items.map((item) => <TableRow key={item.planId ?? 'unassigned'}>
        <TableCell><p className="font-medium">{item.planName}</p><p className="mt-1 text-xs text-muted-foreground">{item.activeBindings} 个有效授权</p></TableCell>
        <TableCell className="text-xs leading-6 tabular-nums">累计内含 {billingPoints(item.grantedUnits)} 点<br />已扣 {billingPoints(item.chargedUnits)} 点 · 已退 {billingPoints(item.refundedUnits)} 点</TableCell>
        <TableCell className="tabular-nums">{item.operations}</TableCell><TableCell className="tabular-nums">{billingMoney(item.recognizedRevenueMicros)}</TableCell><TableCell className="tabular-nums">{billingMoney(item.knownCostMicros)}</TableCell>
        <TableCell className="text-xs leading-6">未知成本 {item.unknownCostCalls} 次<br />暂估采购 {item.estimatedCostCalls} 次</TableCell>
      </TableRow>)}</TableBody></Table></div>
      <p className="text-xs leading-6 text-muted-foreground">更新于 {billingTime(query.data.generatedAtMs)}。后台内部任务计入采购成本，不另计业务操作次数。套餐内含额度不产生现金收款记录；消费分摊收入只来自已确认收款的充值批次。暂估采购 0 不是实际零成本，本表不计算净利润。接入前未记录套餐归属的操作单独保留，不追溯重分类。</p>
    </> : null}
  </section>
}
