import { Plus, RefreshCw, Search } from 'lucide-react'
import type { FinancialBillMonth } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { cn } from '@repo/ui/lib/utils'
import { formatFinanceMonth, localDateTime } from './finance-bill-form'

export type FinanceRefundFilter = 'all' | 'not-refunded' | 'refunded'

type Props = {
  selectedMonth: string
  months: FinancialBillMonth[]
  search: string
  refundFilter: FinanceRefundFilter
  isBusy: boolean
  isLoading: boolean
  isRefreshing: boolean
  onMonthChange: (month: string) => void
  onSearchChange: (search: string) => void
  onRefundFilterChange: (filter: FinanceRefundFilter) => void
  onCreate: () => void
  onRefresh: () => void
}

export function FinanceToolbar(props: Props) {
  const currentMonth = localDateTime().slice(0, 7)
  const monthOptions = Array.from(new Set([currentMonth, props.selectedMonth, ...props.months.map((item) => item.month)]))
    .filter(Boolean).sort().reverse()
  const selectClassName = 'h-9 rounded-md border border-input bg-background px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="grid gap-2">
        <Label htmlFor="finance-month">账单月份</Label>
        <select id="finance-month" value={props.selectedMonth || currentMonth} disabled={props.isBusy || props.isLoading}
          className={selectClassName} onChange={(event) => props.onMonthChange(event.target.value)}>
          {monthOptions.map((month) => <option key={month} value={month}>{formatFinanceMonth(month)}{month === currentMonth ? '（本月）' : ''}</option>)}
        </select>
      </div>
      <div className="grid min-w-48 flex-1 gap-2">
        <Label htmlFor="finance-search">查找账单</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input id="finance-search" type="search" placeholder="搜索昵称、邮箱或备注" className="pl-9" value={props.search}
            onChange={(event) => props.onSearchChange(event.target.value)} />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="finance-refund-filter">退款状态</Label>
        <select id="finance-refund-filter" value={props.refundFilter} className={selectClassName}
          onChange={(event) => props.onRefundFilterChange(event.target.value as FinanceRefundFilter)}>
          <option value="all">全部状态</option><option value="not-refunded">未退款</option><option value="refunded">有退款记录</option>
        </select>
      </div>
      <Button type="button" variant="outline" disabled={props.isBusy || props.isLoading || props.isRefreshing} onClick={props.onRefresh}>
        <RefreshCw aria-hidden="true" className={cn('size-4', props.isRefreshing && 'motion-safe:animate-spin')} />
        {props.isRefreshing ? '刷新中…' : '刷新'}
      </Button>
      <Button id="finance-add-bill" type="button" disabled={props.isBusy || props.isLoading} onClick={props.onCreate}>
        <Plus aria-hidden="true" className="size-4" />新增账单
      </Button>
    </div>
  )
}
