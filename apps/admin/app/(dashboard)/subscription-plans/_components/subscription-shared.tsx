import Link from 'next/link'
import type { SubscriptionPlanListItem } from '@repo/contracts'
import { Button } from '@repo/ui/button'

export const planCapabilities = [
  { key: 'supportsGroupChat', label: '群聊', description: '创建群聊并与多位伙伴对话' },
  { key: 'supportsMultiAgentLinkage', label: '伙伴联动', description: '允许群内伙伴联动协作' },
  { key: 'supportsDiscoverSquare', label: '公开发布伙伴', description: '将自己创建的伙伴公开发布；基础账户也可免费浏览和领养公开伙伴，领养受伙伴数量上限约束' },
  { key: 'supportsAgentTimeEvolution', label: '时间演变（尚未开放）', description: '保留历史配置，当前没有可用的时间演变功能' },
] as const
export function planPeriod(value: SubscriptionPlanListItem['billingPeriod']) {
  return value === 'month' ? '月' : value === 'year' ? '年' : '一次性'
}
export function planStatus(value: string) { return value === 'active' ? '启用中' : value === 'disabled' ? '已停用' : '已删除' }
export function subscriptionPoints(units: number) { return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 }).format(units / 1000) }
export function planCreditSchedule(plan: Pick<SubscriptionPlanListItem, 'includedCreditUnits' | 'grantIntervalDays'>) {
  return plan.includedCreditUnits === 0 ? '不含陪伴点' : `${subscriptionPoints(plan.includedCreditUnits)} 点${plan.grantIntervalDays === null ? '，整个授权共用' : ` / 每 ${plan.grantIntervalDays} 天`}`
}
export function subscriptionError(error: unknown) { return error instanceof Error ? error.message : '操作未完成，请重试。' }
export function SubscriptionNavigation({ active, onViewChange }: { active: 'plans' | 'users' | 'requests'; onViewChange?: (view: 'plans' | 'requests') => void }) {
  return <nav aria-label="套餐管理分区" className="flex flex-wrap gap-2 border-b pb-4">
    {onViewChange ? <Button variant={active === 'plans' ? 'secondary' : 'ghost'} size="sm" aria-pressed={active === 'plans'} onClick={() => onViewChange('plans')}>套餐配置</Button> : <Button variant={active === 'plans' ? 'secondary' : 'ghost'} size="sm" asChild><Link href="/subscription-plans" aria-current={active === 'plans' ? 'page' : undefined}>套餐配置</Link></Button>}
    <Button variant={active === 'users' ? 'secondary' : 'ghost'} size="sm" asChild><Link href="/subscriptions" aria-current={active === 'users' ? 'page' : undefined}>用户订阅</Link></Button>
    {onViewChange ? <Button variant={active === 'requests' ? 'secondary' : 'ghost'} size="sm" aria-pressed={active === 'requests'} onClick={() => onViewChange('requests')}>开通申请</Button> : <Button variant="ghost" size="sm" asChild><Link href="/growth#requests">开通申请</Link></Button>}
  </nav>
}
