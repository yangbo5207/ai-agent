"use client"

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@repo/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { billingApi } from '../api'
import { BillingPricing } from './billing-pricing'
import { BillingUsers } from './billing-users'
import { BillingPlanReport } from './billing-plan-report'
import { BillingEmpty, BillingError, BillingLoading, BillingMetric, BillingOperations, billingLabel, billingMoney, billingPoints } from './billing-shared'

const tabs = [{ id: 'overview', label: '用量总览' }, { id: 'users', label: '用户消费' }, { id: 'models', label: '模型与供应商' }, { id: 'finance', label: '收入与成本' }, { id: 'plans', label: '套餐经营' }, { id: 'pricing', label: '定价与风控' }] as const
type BillingTab = typeof tabs[number]['id']

export function BillingWorkspace() {
  const { profile } = useAdminDashboardContext()
  return <BillingSession key={profile.id} adminId={profile.id} />
}

function BillingSession({ adminId }: { adminId: string }) {
  const [tab, setTab] = useState<BillingTab>('overview')
  const client = useQueryClient()
  const queryKey = ['billing-admin', adminId] as const
  const overview = useQuery({ queryKey: [...queryKey, 'overview'], queryFn: ({ signal }) => billingApi.overview(signal), staleTime: 30_000 })
  const refresh = () => { void client.invalidateQueries({ queryKey }); void client.invalidateQueries({ queryKey: ['billing-plan-report', adminId] }) }
  const data = overview.data
  return <main className="mx-auto w-full max-w-[1500px] space-y-6 p-4 sm:p-6 lg:p-8">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-semibold">陪伴点与计费管理</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">查看不可变消费账本、采购用量与版本费率。人工发放与旧财务手工记录相互独立，不提供真实支付入口。</p></div><Button type="button" variant="outline" onClick={refresh} disabled={overview.isFetching}>{overview.isFetching ? '读取中…' : '刷新数据'}</Button></header>
    {data ? <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm leading-6"><strong>{data.settings.mode === 'shadow' ? '当前模式：只计量，不扣用户陪伴点' : '当前模式：按已授权费率正式扣点'}</strong><p className="mt-1 text-xs text-muted-foreground">统计范围为服务端累计已记录数据。成本按采购价与汇率推算，尚未对账。供应商未返回的用量或未知成本单列待核对；BYOK 供应商费用不计平台采购支出。观察阶段调用仍可能产生供应商费用，采购预算在正式扣点模式执行；历史观察记录不追溯扣费。</p></div> : null}
    {data?.prices.some((price) => price.status === 'published' && price.procurementStatus === 'estimated') ? <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm leading-6">当前存在采购成本暂估的已发布价格。暂估为 0 的调用仍可能产生供应商费用；下方成本与收入差额不代表真实利润，需补齐采购价并对账。</p> : null}
    <nav aria-label="计费管理分区" className="flex flex-wrap gap-2 border-b pb-4">{tabs.map((item) => <Button key={item.id} type="button" variant={tab === item.id ? 'default' : 'outline'} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</Button>)}</nav>
    {overview.isPending ? <BillingLoading /> : null}
    {overview.isError ? <BillingError error={overview.error} retry={() => { void overview.refetch() }} /> : null}
    {data ? <>
      <section hidden={tab !== 'overview'} className="space-y-6"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><BillingMetric label="钱包账户" value={data.summary.totalAccounts.toLocaleString('zh-CN')} /><BillingMetric label="业务操作" value={data.summary.operations.toLocaleString('zh-CN')} /><BillingMetric label="待核对操作" value={data.summary.reconciling.toLocaleString('zh-CN')} description="待核对不代表已失败或无成本。" /><BillingMetric label="已记账消费" value={`${billingPoints(data.summary.chargedUnits)} 点`} /></div><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><BillingMetric label="全站可用点数" value={billingPoints(data.summary.availableUnits)} /><BillingMetric label="全站预占点数" value={billingPoints(data.summary.reservedUnits)} /><BillingMetric label="成本未知调用" value={data.summary.unknownCostCalls.toLocaleString('zh-CN')} /><BillingMetric label="BYOK 调用" value={data.summary.byokCalls.toLocaleString('zh-CN')} description="供应商费用由用户支付。" /></div><section><h2 className="mb-4 text-lg font-semibold">最近业务操作</h2><BillingOperations items={data.recentOperations} onChanged={refresh} /></section></section>
      <section hidden={tab !== 'users'}><BillingUsers accounts={data.accounts} active={tab === 'users'} queryKey={queryKey} onChanged={refresh} /></section>
      <section hidden={tab !== 'plans'}><BillingPlanReport active={tab === 'plans'} /></section>
      <section hidden={tab !== 'models'} className="space-y-4"><h2 className="text-lg font-semibold">模型与供应商用量</h2><p className="text-sm leading-6 text-muted-foreground">平台与自带密钥分别聚合。token 数量仅汇总供应商已返回的实际字段，缺失值不会推算。费用按配置的采购价与汇率推算，尚未对账，不等于供应商实际账单。</p>{data.models.length === 0 ? <BillingEmpty>尚无模型用量。</BillingEmpty> : <Table><TableHeader><TableRow><TableHead>供应商 / 模型</TableHead><TableHead>凭证来源</TableHead><TableHead>调用数</TableHead><TableHead>输入 token</TableHead><TableHead>输出 token</TableHead><TableHead>缓存读取 token</TableHead><TableHead>费率估算成本</TableHead><TableHead>成本未知调用</TableHead></TableRow></TableHeader><TableBody>{data.models.map((model) => <TableRow key={`${model.provider}:${model.model}:${model.credentialSource}`}><TableCell className="min-w-44"><p className="break-words">{model.model}</p><p className="mt-1 text-xs text-muted-foreground">{model.provider}</p></TableCell><TableCell>{billingLabel(model.credentialSource)}</TableCell><TableCell>{model.calls.toLocaleString('zh-CN')}</TableCell><TableCell>{model.inputTokens.toLocaleString('zh-CN')}</TableCell><TableCell>{model.outputTokens.toLocaleString('zh-CN')}</TableCell><TableCell>{model.cacheReadTokens.toLocaleString('zh-CN')}</TableCell><TableCell className="whitespace-nowrap">{model.credentialSource === 'byok' ? '用户自付' : billingMoney(model.knownCostMicros)}</TableCell><TableCell>{model.unknownCostCalls}</TableCell></TableRow>)}</TableBody></Table>}</section>
      <section hidden={tab !== 'finance'} className="space-y-5"><h2 className="text-lg font-semibold">收入与费率估算成本</h2><div className="grid gap-4 sm:grid-cols-2"><BillingMetric label="人工确认收款累计" value={billingMoney(data.summary.paidCashMicros)} description="已确认发放的充值收款，不是支付平台自动到账数据，也不等于利润。" /><BillingMetric label="已消费额度分摊收入" value={billingMoney(data.summary.recognizedRevenueMicros)} description="按已消费的付费批次分摊；赠送额度不形成现金收入。" /><BillingMetric label="平台按已配置费率估算成本" value={billingMoney(data.summary.knownCostMicros)} description="费用按已配置采购价与汇率推算，尚未对账；不含 BYOK，未知成本单列。" /><BillingMetric label="当前收入减估算成本" value={billingMoney(data.summary.recognizedRevenueMicros - data.summary.knownCostMicros)} description="仅为当前估算差额，未扣未确认成本、运维、人力或其他费用，不是净利润。" /></div><div className="rounded-lg border p-4 text-sm leading-7 text-muted-foreground">仍有 {data.summary.unknownCostCalls} 次调用缺少可估算成本。不要将未知成本按零计算，也不要据此承诺毛利。尚未消费的付费额度、营销成本与退款需要按批次和真实资金记录核对；此视图不是正式会计报表。</div></section>
      <section hidden={tab !== 'pricing'}>{!overview.isError ? <BillingPricing prices={data.prices} settings={data.settings} onChanged={refresh} /> : <p className="text-sm text-muted-foreground">请先重新读取最新价格和风控设置，再执行管理操作。</p>}</section>
    </> : null}
  </main>
}
