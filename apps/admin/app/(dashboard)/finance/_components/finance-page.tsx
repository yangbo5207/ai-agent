"use client"

import { useState } from 'react'
import type { CreateFinancialBillRequest, DeleteFinancialBillRequest, FinancialBillListItem, FinancialBillMonth, UpdateFinancialBillRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@repo/ui/card'
import { cn } from '@repo/ui/lib/utils'
import { FinanceBillEditor } from './finance-bill-editor'
import { formatFinanceMoney, formatFinanceMonth, localDateTime } from './finance-bill-form'
import { FinanceBillsList } from './finance-bills-list'
import { FinanceDeleteConfirmation } from './finance-delete-confirmation'
import { FinanceToolbar, type FinanceRefundFilter } from './finance-toolbar'

type FinancePageProps = {
  selectedMonth: string
  months: FinancialBillMonth[]
  bills: FinancialBillListItem[]
  totalPaidAmountCents: number
  totalRefundAmountCents: number
  totalNetRevenueCents: number
  isLoading: boolean
  isRefreshing: boolean
  isCreatingBill: boolean
  isUpdatingBill: boolean
  errorMessage: string
  deletingBillId: string | null
  onMonthChange: (month: string) => void
  onCreateBill: (input: CreateFinancialBillRequest) => Promise<unknown>
  onUpdateBill: (input: UpdateFinancialBillRequest) => Promise<unknown>
  onDeleteBill: (input: DeleteFinancialBillRequest) => Promise<unknown>
  onRetry: () => void
}

export function FinancePage(props: FinancePageProps) {
  const [editor, setEditor] = useState<{ bill: FinancialBillListItem | null; month: string } | null>(null)
  const [deletingBill, setDeletingBill] = useState<FinancialBillListItem | null>(null)
  const [feedback, setFeedback] = useState('')
  const [search, setSearch] = useState('')
  const [refundFilter, setRefundFilter] = useState<FinanceRefundFilter>('all')
  const month = props.selectedMonth || localDateTime().slice(0, 7)
  const isBusy = props.isCreatingBill || props.isUpdatingBill || Boolean(props.deletingBillId)
  const query = search.trim().toLocaleLowerCase()
  const visibleBills = props.bills.filter((bill) => {
    const matchesText = `${bill.wechatNickname} ${bill.email} ${bill.note ?? ''}`.toLocaleLowerCase().includes(query)
    const matchesRefund = refundFilter === 'all' || (refundFilter === 'refunded' ? bill.isRefunded : !bill.isRefunded)
    return matchesText && matchesRefund
  })
  const hasFilters = Boolean(search.trim()) || refundFilter !== 'all'
  const summary = [
    { label: '付费总额', value: props.totalPaidAmountCents, className: 'text-foreground' },
    { label: '退款总额', value: props.totalRefundAmountCents, className: 'text-rose-700 dark:text-rose-300' },
    { label: '净收款', value: props.totalNetRevenueCents, className: 'text-emerald-700 dark:text-emerald-300' },
  ]

  function openEditor(bill: FinancialBillListItem | null = null) {
    setFeedback('')
    setEditor({ bill, month })
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-4 md:px-6 md:py-6">
      <div className="space-y-1"><h1 className="text-2xl font-semibold tracking-tight">财务管理</h1><p className="text-sm text-muted-foreground">按月查看收款与退款，新增或编辑账单后自动更新统计。</p></div>
      <FinanceToolbar selectedMonth={month} months={props.months} search={search} refundFilter={refundFilter}
        isBusy={isBusy} isLoading={props.isLoading} isRefreshing={props.isRefreshing}
        onMonthChange={(value) => { setFeedback(''); props.onMonthChange(value) }} onSearchChange={setSearch}
        onRefundFilterChange={setRefundFilter} onCreate={() => openEditor()} onRefresh={props.onRetry} />
      {feedback ? <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{feedback}</p> : null}
      {props.errorMessage ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-background p-4">
          <p className="text-sm text-destructive">账单加载失败：{props.errorMessage}</p>
          <Button type="button" variant="outline" disabled={props.isRefreshing} onClick={props.onRetry}>重新加载</Button>
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-3" aria-label={`${formatFinanceMonth(month)}全部账单统计`} aria-busy={props.isLoading}>
        {summary.map((item) => (
          <Card key={item.label} className="gap-2 py-4"><CardContent>
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className={cn('mt-2 text-2xl font-semibold tabular-nums', item.className)}>{props.isLoading || props.errorMessage ? '—' : formatFinanceMoney(item.value)}</p>
            <p className="mt-2 text-xs text-muted-foreground">{formatFinanceMonth(month)} · 全部账单</p>
          </CardContent></Card>
        ))}
      </div>
      <Card>
        <CardHeader className="gap-2"><CardTitle>账单明细</CardTitle>
          <CardDescription aria-live="polite">{props.isLoading ? '正在加载账单…' : `${formatFinanceMonth(month)}共 ${props.bills.length} 条账单${hasFilters ? `，当前显示 ${visibleBills.length} 条` : ''}。上方统计不受搜索和退款筛选影响。`}</CardDescription>
        </CardHeader>
        <CardContent aria-busy={props.isLoading || props.isRefreshing}>
          {props.isLoading ? <div role="status" className="flex min-h-48 items-center justify-center text-sm text-muted-foreground">正在加载账单，请稍候…</div>
            : visibleBills.length ? <FinanceBillsList bills={visibleBills} deletingBillId={props.deletingBillId} isBusy={isBusy}
              onEditBill={openEditor} onDeleteBill={(bill) => { setFeedback(''); setDeletingBill(bill) }} />
              : !props.errorMessage ? (
                <div className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-md border border-dashed p-6 text-center">
                  <p className="font-medium">{hasFilters ? '没有匹配的账单' : '这个月还没有账单'}</p>
                  <p className="text-sm text-muted-foreground">{hasFilters ? '尝试其他关键词，或清除筛选查看当月全部账单。' : '可以新增一条账单，或切换月份查看历史记录。'}</p>
                  {hasFilters ? <Button type="button" variant="outline" onClick={() => { setSearch(''); setRefundFilter('all') }}>清除筛选</Button>
                    : <Button type="button" variant="outline" disabled={isBusy} onClick={() => openEditor()}>新增第一条账单</Button>}
                </div>
              ) : null}
        </CardContent>
      </Card>
      {editor ? <FinanceBillEditor bill={editor.bill} month={editor.month} onCreate={props.onCreateBill} onUpdate={props.onUpdateBill}
        onClose={() => setEditor(null)} onSaved={(message) => { setEditor(null); setSearch(''); setRefundFilter('all'); setFeedback(message) }} /> : null}
      {deletingBill ? <FinanceDeleteConfirmation bill={deletingBill} onDelete={props.onDeleteBill}
        onClose={() => setDeletingBill(null)} onDeleted={(message) => { setDeletingBill(null); setFeedback(message) }} /> : null}
    </div>
  )
}
