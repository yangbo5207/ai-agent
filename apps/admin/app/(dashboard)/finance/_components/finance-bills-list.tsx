import { Pencil, Trash2 } from 'lucide-react'
import type { FinancialBillListItem } from '@repo/contracts'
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

type FinanceBillsListProps = {
  bills: FinancialBillListItem[]
  deletingBillId: string | null
  isBusy: boolean
  onEditBill: (bill: FinancialBillListItem) => void
  onDeleteBill: (bill: FinancialBillListItem) => void
}

function formatMoney(cents: number) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
  }).format(cents / 100)
}

function getRefundLabel(bill: FinancialBillListItem) {
  if (!bill.isRefunded) return '未退款'
  if (bill.refundAmountCents === 0) return '已标记退款'
  return bill.refundAmountCents >= bill.paidAmountCents ? '全额退款' : '部分退款'
}

export function FinanceBillsList({ bills, deletingBillId, isBusy, onEditBill, onDeleteBill }: FinanceBillsListProps) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table className="min-w-[760px]" aria-label="月度财务账单" aria-busy={isBusy}>
        <TableHeader className="[&_tr]:border-border/80">
          <TableRow>
            <TableHead className="pl-4">用户 / 备注</TableHead>
            <TableHead>付费时间</TableHead>
            <TableHead className="text-right">付费金额</TableHead>
            <TableHead className="text-right">退款情况</TableHead>
            <TableHead className="text-right">净收款</TableHead>
            <TableHead className="w-[174px] pr-4 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bills.map((bill) => (
            <TableRow key={bill.id} className="border-border/80">
              <TableCell className="max-w-[260px] py-4 pl-4">
                <div className="space-y-1.5">
                  <p className="truncate font-medium leading-none text-foreground" title={bill.wechatNickname}>
                    {bill.wechatNickname}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={bill.email}>{bill.email}</p>
                  {bill.note ? (
                    <p className="max-w-[240px] truncate text-xs text-muted-foreground" title={bill.note}>{bill.note}</p>
                  ) : null}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{formatAdminDateTime(bill.paidAtMs)}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">{formatMoney(bill.paidAmountCents)}</TableCell>
              <TableCell className="text-right tabular-nums">
                <div className="flex flex-col items-end gap-1.5">
                  <Badge
                    variant={bill.isRefunded ? 'outline' : 'secondary'}
                    className={bill.isRefunded
                      ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                      : undefined}
                  >
                    {getRefundLabel(bill)}
                  </Badge>
                  <span className={bill.refundAmountCents > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground'}>
                    {formatMoney(bill.refundAmountCents)}
                  </span>
                </div>
              </TableCell>
              <TableCell className={bill.netRevenueCents >= 0
                ? 'text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-300'
                : 'text-right font-semibold tabular-nums text-rose-700 dark:text-rose-300'}>
                {formatMoney(bill.netRevenueCents)}
              </TableCell>
              <TableCell className="pr-4">
                <div className="flex justify-end gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="transition-colors motion-reduce:transition-none"
                    disabled={isBusy}
                    onClick={() => onEditBill(bill)}
                    aria-label={`编辑 ${bill.wechatNickname} 的账单`}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    编辑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive transition-colors hover:text-destructive motion-reduce:transition-none"
                    disabled={isBusy}
                    onClick={() => onDeleteBill(bill)}
                    aria-label={`删除 ${bill.wechatNickname} 的账单`}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {deletingBillId === bill.id ? '删除中…' : '删除'}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
