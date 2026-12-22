"use client"

import { useRef, useState } from 'react'
import type { DeleteFinancialBillRequest, FinancialBillListItem } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { formatAdminDateTime } from '@/lib/admin-ui'
import { formatFinanceMoney, formatFinanceMonth } from './finance-bill-form'

type Props = {
  bill: FinancialBillListItem
  onDelete: (input: DeleteFinancialBillRequest) => Promise<unknown>
  onDeleted: (message: string) => void
  onClose: () => void
}

export function FinanceDeleteConfirmation({ bill, onDelete, onDeleted, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const cancel = useRef<HTMLButtonElement>(null)

  async function confirmDelete() {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    try {
      await onDelete({ billId: bill.id })
      onDeleted(`${bill.wechatNickname}的账单已删除，${formatFinanceMonth(bill.billingMonth)}的统计已更新。`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除失败，请稍后重试。')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !running.current) onClose() }}>
      <SheetContent className="w-full sm:max-w-lg motion-reduce:animate-none motion-reduce:transition-none" showCloseButton={!busy}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement
          cancel.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = opener.current?.isConnected ? opener.current : document.getElementById('finance-add-bill')
          target?.focus({ preventScroll: true })
        }}
        onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }}
        onInteractOutside={(event) => { if (busy) event.preventDefault() }}>
        <SheetHeader className="shrink-0 pr-10">
          <SheetTitle>确认删除账单？</SheetTitle>
          <SheetDescription>请核对下面的账单。删除后无法撤销，当月的收款、退款和净收款统计会同步调整。</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
          <div className="rounded-lg border p-4">
            <p className="font-medium">{bill.wechatNickname}</p>
            <p className="mt-1 break-all text-sm text-muted-foreground">{bill.email}</p>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">所属月份</dt><dd>{formatFinanceMonth(bill.billingMonth)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">付费时间</dt><dd>{formatAdminDateTime(bill.paidAtMs)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">付费金额</dt><dd className="tabular-nums">{formatFinanceMoney(bill.paidAmountCents)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">退款金额</dt><dd className="tabular-nums">{formatFinanceMoney(bill.refundAmountCents)}</dd></div>
              <div className="flex justify-between gap-4 border-t pt-3"><dt>净收款</dt><dd className="font-semibold tabular-nums">{formatFinanceMoney(bill.netRevenueCents)}</dd></div>
            </dl>
          </div>
          <p className="text-sm text-muted-foreground">此操作仅删除财务记录，不会向付款人退款。</p>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </div>
        <SheetFooter className="shrink-0 border-t">
          <Button type="button" variant="destructive" disabled={busy} onClick={() => { void confirmDelete() }}>{busy ? '正在删除…' : '确认删除'}</Button>
          <Button ref={cancel} type="button" variant="outline" disabled={busy} onClick={onClose}>保留账单</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
