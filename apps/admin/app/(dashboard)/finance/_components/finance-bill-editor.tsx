"use client"

import { useRef, useState, type FormEvent } from 'react'
import type { CreateFinancialBillRequest, FinancialBillListItem, UpdateFinancialBillRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { FinanceBillFields } from './finance-bill-fields'
import { buildBillPayload, createBillForm, formatFinanceMoney, formatFinanceMonth, parseFinanceAmount, type FinanceBillErrors, type FinanceBillForm } from './finance-bill-form'

type Props = {
  bill: FinancialBillListItem | null
  month: string
  onCreate: (input: CreateFinancialBillRequest) => Promise<unknown>
  onUpdate: (input: UpdateFinancialBillRequest) => Promise<unknown>
  onSaved: (message: string) => void
  onClose: () => void
}

export function FinanceBillEditor({ bill, month, onCreate, onUpdate, onSaved, onClose }: Props) {
  const [initial] = useState(() => createBillForm(bill, month))
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<FinanceBillErrors>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const running = useRef(false)
  const opener = useRef<HTMLElement | null>(null)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const paid = parseFinanceAmount(form.paidAmount)
  const refund = form.isRefunded ? parseFinanceAmount(form.refundAmount) : 0
  const net = paid !== null && refund !== null && refund <= paid ? paid - refund : null
  const changedMonth = bill && form.paidAt.slice(0, 7) !== bill.billingMonth

  function change<K extends keyof FinanceBillForm>(field: K, value: FinanceBillForm[K]) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function requestClose() {
    if (running.current) return
    if (dirty) setConfirmDiscard(true)
    else onClose()
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || confirmDiscard) return
    setError('')
    const { errors: nextErrors, payload } = buildBillPayload(form, bill)
    setErrors(nextErrors)
    if (!payload) {
      setError('请修正标出的信息后再保存。')
      document.getElementById(`finance-${Object.keys(nextErrors)[0]}`)?.focus()
      return
    }
    running.current = true
    setBusy(true)
    try {
      if (bill) await onUpdate({ ...payload, billId: bill.id })
      else await onCreate(payload)
      onSaved(`${payload.wechatNickname}的账单已${bill ? '保存' : '新增'}，计入${formatFinanceMonth(payload.billingMonth)}。`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请稍后重试。已保留填写内容。')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) requestClose() }}>
      <SheetContent className="w-full sm:max-w-xl motion-reduce:animate-none motion-reduce:transition-none" showCloseButton={!busy}
        onOpenAutoFocus={() => { if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = opener.current?.isConnected ? opener.current : document.getElementById('finance-add-bill')
          target?.focus({ preventScroll: true })
        }}
        onEscapeKeyDown={(event) => { if (busy || confirmDiscard) event.preventDefault() }}
        onInteractOutside={(event) => event.preventDefault()}>
        <SheetHeader className="shrink-0 pr-10">
          <SheetTitle>{bill ? '编辑账单' : '新增账单'}</SheetTitle>
          <SheetDescription>{bill ? `正在编辑${bill.wechatNickname}的账单。` : '录入付款人和收款信息。'}账单按付费时间自动归入月份。</SheetDescription>
        </SheetHeader>
        <form id="finance-bill-editor" onSubmit={(event) => { void save(event) }} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <fieldset disabled={busy || confirmDiscard}>
            <FinanceBillFields form={form} errors={errors} onChange={change} />
          </fieldset>
          {changedMonth && /^\d{4}-\d{2}$/.test(form.paidAt.slice(0, 7)) ? (
            <p className="mt-4 rounded-md bg-muted p-3 text-sm" role="status">保存后此账单将移至{formatFinanceMonth(form.paidAt.slice(0, 7))}，并更新两个月份的统计。</p>
          ) : null}
          {error ? <p role="alert" className="mt-4 text-sm text-destructive">{error}</p> : null}
        </form>
        <SheetFooter className="shrink-0 border-t">
          {confirmDiscard ? (
            <div className="space-y-3">
              <p role="alert" className="text-sm">还有未保存的修改，确定放弃吗？</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" autoFocus onClick={() => setConfirmDiscard(false)}>继续编辑</Button>
                <Button type="button" variant="destructive" onClick={onClose}>放弃并关闭</Button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between text-sm"><span className="text-muted-foreground">本条账单净收款</span><span className="font-semibold tabular-nums">{net === null ? '—' : formatFinanceMoney(net)}</span></div>
              <Button type="submit" form="finance-bill-editor" disabled={busy || Boolean(bill && !dirty)}>{busy ? '正在保存…' : bill ? '保存修改' : '新增账单'}</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>取消</Button>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
