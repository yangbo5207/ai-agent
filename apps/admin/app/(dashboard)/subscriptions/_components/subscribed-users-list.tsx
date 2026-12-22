import type { SubscriptionPlanListItem, SubscriptionUserListItem } from '@repo/contracts'
import { Badge } from '@repo/ui/badge'
import { Button } from '@repo/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@repo/ui/table'
import { formatAdminDateTime } from '@/lib/admin-ui'
import type { SubscriptionAction } from '../../subscription-plans/_components/assign-subscription-sheet'
import { subscriptionPoints } from '../../subscription-plans/_components/subscription-shared'

type SubscribedUsersListProps = {
  subscriptions: SubscriptionUserListItem[]
  plans: SubscriptionPlanListItem[]
  canAssign: boolean
  onManage: (userId: string, action: SubscriptionAction) => void
}

function formatBillingPeriod(period: SubscriptionUserListItem['planBillingPeriod']) {
  if (period === 'month') {
    return '按月标价'
  }

  if (period === 'year') {
    return '按年标价'
  }

  return '一次性标价'
}

export function SubscribedUsersList({ subscriptions, plans, canAssign, onManage }: SubscribedUsersListProps) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table>
        <TableHeader className="[&_tr]:border-border/80">
          <TableRow>
            <TableHead>用户</TableHead>
            <TableHead>最近授权套餐</TableHead>
            <TableHead>额度 / 有效期</TableHead>
            <TableHead>分配记录</TableHead>
            <TableHead className="text-right">管理</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {subscriptions.map((subscription) => (
            <TableRow key={subscription.id} className="border-border/80">
              <TableCell>
                <div className="space-y-1">
                  <p className="font-medium leading-none text-foreground">{subscription.userName}</p>
                  <p className="max-w-64 break-all text-xs text-muted-foreground">{subscription.userEmail ?? '未设置邮箱'}</p>
                  <p className="max-w-64 break-all font-mono text-xs text-muted-foreground">{subscription.userId}</p>
                  {subscription.userStatus !== 'active' ? <Badge variant="outline">{subscription.userStatus === 'deleted' ? '用户已删除' : '用户已停用'}</Badge> : null}
                </div>
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p>{subscription.planName}</p>
                  <div className="flex flex-wrap gap-1"><Badge variant="secondary">{subscription.planCode}</Badge><Badge variant={subscription.status === 'active' ? 'default' : 'outline'}>{{ active: '有效', expired: '已到期', revoked: '已撤销' }[subscription.status]}</Badge></div>
                  <p className="text-xs text-muted-foreground">{subscription.planPrice} · {formatBillingPeriod(subscription.planBillingPeriod)}</p>
                </div>
              </TableCell>
              <TableCell>
                <div className="space-y-1">
                  <p>{subscription.status === 'active' ? '本期套餐额度' : '最近一期套餐额度'} {subscriptionPoints(subscription.includedCreditUnits)} 点</p>
                  <p className="text-xs text-muted-foreground">{subscription.expiresAtMs === null ? '不限期' : `到期 ${formatAdminDateTime(subscription.expiresAtMs)}`}</p>
                  {subscription.creditStartAtMs === null && subscription.status === 'active' ? <p className="max-w-56 text-xs leading-5 text-muted-foreground">套餐额度自动同步，保留原有效期与额度周期；无需额外领取。</p> : subscription.nextGrantAtMs !== null ? <p className="text-xs text-muted-foreground">下次额度更新 {formatAdminDateTime(subscription.nextGrantAtMs)}</p> : null}
                </div>
              </TableCell>
              <TableCell><div className="space-y-1 text-xs text-muted-foreground"><p>{formatAdminDateTime(subscription.assignedAtMs)}</p><p className="max-w-44 break-all font-mono">操作人：{subscription.assignedByUserId ?? '系统'}</p></div></TableCell>
              <TableCell className="text-right"><div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="outline" size="sm" disabled={!canAssign || subscription.userStatus !== 'active'} onClick={() => onManage(subscription.userId, 'assign')}>更换套餐</Button><Button type="button" variant="outline" size="sm" disabled={subscription.userStatus !== 'active' || !plans.some((plan) => plan.id === subscription.planId && plan.status === 'active')} onClick={() => onManage(subscription.userId, 'renew')}>立即续期</Button><Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={subscription.status === 'revoked'} onClick={() => onManage(subscription.userId, 'revoke')}>撤销授权</Button></div></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
