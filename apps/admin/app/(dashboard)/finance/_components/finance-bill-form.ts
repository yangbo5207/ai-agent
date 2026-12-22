import { CreateFinancialBillRequestSchema, type CreateFinancialBillRequest, type FinancialBillListItem } from '@repo/contracts'

export type FinanceBillForm = {
  wechatNickname: string
  email: string
  paidAmount: string
  paidAt: string
  isRefunded: boolean
  refundAmount: string
  note: string
}

export type FinanceBillErrors = Partial<Record<keyof FinanceBillForm, string>>

export function formatFinanceMoney(cents: number) {
  return new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' }).format(cents / 100)
}

export function formatFinanceMonth(month: string) {
  const [year, number] = month.split('-')
  return `${year} 年 ${Number(number)} 月`
}

export function localDateTime(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export function createBillForm(bill: FinancialBillListItem | null, month: string): FinanceBillForm {
  const now = localDateTime()
  return {
    wechatNickname: bill?.wechatNickname ?? '',
    email: bill?.email ?? '',
    paidAmount: bill ? (bill.paidAmountCents / 100).toFixed(2) : '',
    paidAt: bill ? localDateTime(new Date(bill.paidAtMs)) : month && month !== now.slice(0, 7) ? `${month}-01T${now.slice(11)}` : now,
    isRefunded: bill?.isRefunded ?? false,
    refundAmount: bill?.isRefunded ? (bill.refundAmountCents / 100).toFixed(2) : '',
    note: bill?.note ?? '',
  }
}

export function parseFinanceAmount(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null
  const [whole = '0', fraction = ''] = value.trim().split('.')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents : null
}

export function buildBillPayload(form: FinanceBillForm, bill: FinancialBillListItem | null): {
  errors: FinanceBillErrors
  payload?: CreateFinancialBillRequest
} {
  const errors: FinanceBillErrors = {}
  const paidAmountCents = parseFinanceAmount(form.paidAmount)
  const refundAmountCents = form.isRefunded ? parseFinanceAmount(form.refundAmount) : 0
  const paidAtMs = bill && form.paidAt === localDateTime(new Date(bill.paidAtMs))
    ? bill.paidAtMs : new Date(form.paidAt).getTime()

  if (!form.wechatNickname.trim() || form.wechatNickname.trim().length > 80) errors.wechatNickname = '请输入 1 至 80 个字的微信昵称。'
  if (paidAmountCents === null) errors.paidAmount = '请输入有效的非负金额，最多保留两位小数。'
  if (!Number.isSafeInteger(paidAtMs) || paidAtMs < 0) errors.paidAt = '请选择有效的付费时间。'
  if (refundAmountCents === null) errors.refundAmount = '请输入退款金额，最多保留两位小数。'
  if (paidAmountCents !== null && refundAmountCents !== null && refundAmountCents > paidAmountCents) {
    errors.refundAmount = '退款金额不能超过付费金额。'
  }
  if (form.note.trim().length > 500) errors.note = '备注最多填写 500 个字。'

  const parsed = CreateFinancialBillRequestSchema.safeParse({
    wechatNickname: form.wechatNickname,
    email: form.email,
    paidAmountCents: paidAmountCents ?? -1,
    paidAtMs,
    billingMonth: form.paidAt.slice(0, 7),
    isRefunded: form.isRefunded,
    refundAmountCents: refundAmountCents ?? -1,
    note: form.note,
  })
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      if (issue.path[0] === 'email') errors.email = '请输入有效的邮箱地址。'
      if (issue.path[0] === 'billingMonth') errors.paidAt = '请选择有效的付费时间。'
    }
  }
  return parsed.success && Object.keys(errors).length === 0 ? { errors, payload: parsed.data } : { errors }
}
