import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { Switch } from '@repo/ui/switch'
import type { FinanceBillErrors, FinanceBillForm } from './finance-bill-form'

type Props = {
  form: FinanceBillForm
  errors: FinanceBillErrors
  onChange: <K extends keyof FinanceBillForm>(field: K, value: FinanceBillForm[K]) => void
}

export function FinanceBillFields({ form, errors, onChange }: Props) {
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2" aria-label="付款人">
        <div className="space-y-2">
          <Label htmlFor="finance-wechatNickname">微信昵称 <span className="text-destructive">*</span></Label>
          <Input id="finance-wechatNickname" required maxLength={80} autoComplete="off" placeholder="例如：小杨"
            value={form.wechatNickname} onChange={(event) => onChange('wechatNickname', event.target.value)}
            aria-invalid={Boolean(errors.wechatNickname)} aria-describedby={errors.wechatNickname ? 'finance-nickname-error' : undefined} />
          {errors.wechatNickname ? <p id="finance-nickname-error" className="text-xs text-destructive">{errors.wechatNickname}</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="finance-email">邮箱 <span className="text-destructive">*</span></Label>
          <Input id="finance-email" type="email" required maxLength={254} autoComplete="off" placeholder="user@example.com"
            value={form.email} onChange={(event) => onChange('email', event.target.value)}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'finance-email-error' : undefined} />
          {errors.email ? <p id="finance-email-error" className="text-xs text-destructive">{errors.email}</p> : null}
        </div>
      </section>
      <section className="grid gap-4 border-t pt-5 sm:grid-cols-2" aria-label="收款信息">
        <div className="space-y-2">
          <Label htmlFor="finance-paidAmount">付费金额（元）<span className="text-destructive">*</span></Label>
          <Input id="finance-paidAmount" type="text" inputMode="decimal" required placeholder="0.00"
            value={form.paidAmount} onChange={(event) => onChange('paidAmount', event.target.value)}
            aria-invalid={Boolean(errors.paidAmount)} aria-describedby={errors.paidAmount ? 'finance-paid-error' : undefined} />
          {errors.paidAmount ? <p id="finance-paid-error" className="text-xs text-destructive">{errors.paidAmount}</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor="finance-paidAt">付费时间 <span className="text-destructive">*</span></Label>
          <Input id="finance-paidAt" type="datetime-local" required min="1970-01-01T00:00" max="9999-12-31T23:59"
            value={form.paidAt} onChange={(event) => onChange('paidAt', event.target.value)}
            aria-invalid={Boolean(errors.paidAt)} aria-describedby={errors.paidAt ? 'finance-date-error' : undefined} />
          {errors.paidAt ? <p id="finance-date-error" className="text-xs text-destructive">{errors.paidAt}</p> : null}
        </div>
      </section>
      <section className="space-y-4 border-t pt-5" aria-label="退款信息">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="finance-isRefunded">记录退款</Label>
            <p className="text-xs text-muted-foreground">用于登记已发生的退款，不会发起实际退款。</p>
          </div>
          <Switch id="finance-isRefunded" checked={form.isRefunded} onCheckedChange={(checked) => onChange('isRefunded', checked)} />
        </div>
        {form.isRefunded ? (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-reduce:animate-none">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="finance-refundAmount">退款金额（元）<span className="text-destructive">*</span></Label>
              <Button type="button" variant="outline" size="sm" disabled={!form.paidAmount.trim()}
                onClick={() => onChange('refundAmount', form.paidAmount)}>填入全额</Button>
            </div>
            <Input id="finance-refundAmount" type="text" inputMode="decimal" required placeholder="0.00"
              value={form.refundAmount} onChange={(event) => onChange('refundAmount', event.target.value)}
              aria-invalid={Boolean(errors.refundAmount)} aria-describedby={errors.refundAmount ? 'finance-refund-error' : 'finance-refund-help'} />
            <p id="finance-refund-help" className="text-xs text-muted-foreground">退款金额不能超过付费金额。</p>
            {errors.refundAmount ? <p id="finance-refund-error" className="text-xs text-destructive">{errors.refundAmount}</p> : null}
          </div>
        ) : null}
      </section>
      <div className="space-y-2 border-t pt-5">
        <Label htmlFor="finance-note">备注 <span className="font-normal text-muted-foreground">（选填）</span></Label>
        <textarea id="finance-note" rows={3} maxLength={500} value={form.note}
          onChange={(event) => onChange('note', event.target.value)} placeholder="可填写套餐、渠道或补充说明"
          aria-invalid={Boolean(errors.note)} aria-describedby="finance-note-help"
          className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50" />
        <p id="finance-note-help" className="text-right text-xs text-muted-foreground">{form.note.length} / 500</p>
        {errors.note ? <p className="text-xs text-destructive">{errors.note}</p> : null}
      </div>
    </div>
  )
}
