import type { SubscriptionPlanListItem } from '@repo/contracts'
import { Badge } from '@repo/ui/badge'
import { Button } from '@repo/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { planCapabilities, planCreditSchedule, planPeriod, planStatus } from './subscription-shared'

export type PlanAction = 'disable' | 'enable' | 'delete'
export function SubscriptionPlansList({ plans, busy, onEdit, onAssign, onAction }: {
  plans: SubscriptionPlanListItem[]; busy: boolean; onEdit: (plan: SubscriptionPlanListItem) => void;
  onAssign: (plan: SubscriptionPlanListItem) => void; onAction: (plan: SubscriptionPlanListItem, action: PlanAction) => void
}) {
  return <div className="overflow-hidden rounded-lg border"><Table>
    <TableHeader><TableRow><TableHead>套餐</TableHead><TableHead>展示价格</TableHead><TableHead>额度 / 有效期</TableHead><TableHead>套餐权益</TableHead><TableHead>状态</TableHead><TableHead className="text-right">管理</TableHead></TableRow></TableHeader>
    <TableBody>{plans.map((plan) => <TableRow key={plan.id}>
      <TableCell className="min-w-48 max-w-80"><p className="font-medium">{plan.name}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{plan.code}</p>{plan.description ? <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">{plan.description}</p> : null}</TableCell>
      <TableCell className="whitespace-nowrap"><p className="text-base font-medium tabular-nums">{plan.price}</p><p className="mt-1 text-xs text-muted-foreground">{planPeriod(plan.billingPeriod) === '一次性' ? '一次性标价' : `每${planPeriod(plan.billingPeriod)}`}</p></TableCell>
      <TableCell className="min-w-40"><p className="text-sm tabular-nums">{planCreditSchedule(plan)}</p><p className="mt-1 text-xs text-muted-foreground">{plan.durationDays === null ? '长期有效' : `授权后 ${plan.durationDays} 天有效`}</p><p className="mt-1 text-xs text-muted-foreground">{plan.allowedModels.length ? `限 ${plan.allowedModels.length} 个平台型号` : '全部平台模型'}</p></TableCell>
      <TableCell className="min-w-48"><p className="mb-2 text-sm">{plan.maxAgents} 个伙伴</p><div className="flex max-w-72 flex-wrap gap-1.5">{planCapabilities.filter((capability) => plan[capability.key]).map((capability) => <Badge key={capability.key} variant="secondary">{capability.label}</Badge>)}{!planCapabilities.some((capability) => plan[capability.key]) ? <span className="text-xs text-muted-foreground">未开启附加能力</span> : null}</div></TableCell>
      <TableCell className="whitespace-nowrap"><Badge variant={plan.status === 'active' ? 'secondary' : 'outline'}>{planStatus(plan.status)}</Badge></TableCell>
      <TableCell><div className="flex min-w-64 flex-wrap justify-end gap-2"><Button type="button" size="sm" disabled={busy || plan.status !== 'active'} onClick={() => onAssign(plan)}>分配用户</Button><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onEdit(plan)}>编辑</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onAction(plan, plan.status === 'active' ? 'disable' : 'enable')}>{plan.status === 'active' ? '停用' : '启用'}</Button><Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => onAction(plan, 'delete')}>删除</Button></div></TableCell>
    </TableRow>)}</TableBody>
  </Table></div>
}
