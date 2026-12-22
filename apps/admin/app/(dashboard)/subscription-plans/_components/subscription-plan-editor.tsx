"use client"

import { useRef, useState } from 'react'
import { CreateSubscriptionPlanRequestSchema, UpdateSubscriptionPlanRequestSchema, type CreateSubscriptionPlanRequest, type SubscriptionPlanListItem, type UpdateSubscriptionPlanRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { planCapabilities, subscriptionError } from './subscription-shared'

type Props = {
  plan: SubscriptionPlanListItem | null
  onCreate: (input: CreateSubscriptionPlanRequest) => Promise<unknown>
  onUpdate: (input: UpdateSubscriptionPlanRequest) => Promise<unknown>
  onSaved: (message: string) => void
  onClose: () => void
}

export function SubscriptionPlanEditor({ plan, onCreate, onUpdate, onSaved, onClose }: Props) {
  const [form, setForm] = useState<CreateSubscriptionPlanRequest>(() => ({
    code: plan?.code ?? '', name: plan?.name ?? '', description: plan?.description ?? '',
    price: plan?.price ?? '', billingPeriod: plan?.billingPeriod ?? 'month', maxAgents: plan?.maxAgents ?? 1,
    supportsGroupChat: plan?.supportsGroupChat ?? false, supportsMultiAgentLinkage: plan?.supportsMultiAgentLinkage ?? false,
    supportsDiscoverSquare: plan?.supportsDiscoverSquare ?? false, supportsAgentTimeEvolution: plan?.supportsAgentTimeEvolution ?? false,
    includedCreditUnits: plan?.includedCreditUnits ?? 0, durationDays: plan ? plan.durationDays : 30,
    grantIntervalDays: plan?.grantIntervalDays ?? null, allowedModels: plan?.allowedModels ?? [],
  }))
  const [creditPoints, setCreditPoints] = useState(String((plan?.includedCreditUnits ?? 0) / 1000))
  const [durationDays, setDurationDays] = useState(plan ? plan.durationDays === null ? '' : String(plan.durationDays) : '30')
  const [grantIntervalDays, setGrantIntervalDays] = useState(plan?.grantIntervalDays == null ? '' : String(plan.grantIntervalDays))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const update = <K extends keyof CreateSubscriptionPlanRequest>(key: K, value: CreateSubscriptionPlanRequest[K]) => setForm((current) => ({ ...current, [key]: value }))
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current) return
    setError('')
    if (!/^\d+(?:\.\d{1,2})?$/.test(form.price.trim())) { setError('价格请输入非负金额，最多保留两位小数。'); return }
    const rawUnits = Number(creditPoints) * 1000
    if (!creditPoints.trim() || !Number.isFinite(rawUnits) || rawUnits < 0 || rawUnits > 100_000_000 || !Number.isSafeInteger(Math.round(rawUnits)) || Math.abs(rawUnits - Math.round(rawUnits)) > 0.00001) { setError('套餐额度请输入 0 至 100,000 点，最多保留三位小数。'); return }
    const payload = { ...form, includedCreditUnits: Math.round(rawUnits), durationDays: durationDays.trim() ? Number(durationDays) : null, grantIntervalDays: grantIntervalDays.trim() ? Number(grantIntervalDays) : null, allowedModels: form.allowedModels.map((model) => ({ provider: model.provider.trim(), model: model.model.trim() })) }
    const { code: _code, ...editable } = payload
    const parsed = plan ? UpdateSubscriptionPlanRequestSchema.safeParse({ ...editable, planId: plan.id }) : CreateSubscriptionPlanRequestSchema.safeParse(payload)
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? '请检查套餐信息。'); return }
    running.current = true; setBusy(true)
    try {
      if (plan) await onUpdate(parsed.data as UpdateSubscriptionPlanRequest)
      else await onCreate(parsed.data as CreateSubscriptionPlanRequest)
      onSaved(plan ? '套餐已保存，额度调整已同步有效订阅。' : '套餐已创建并启用。')
    } catch (cause) { setError(subscriptionError(cause)) }
    finally { running.current = false; setBusy(false) }
  }
  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
    <SheetContent className="w-full sm:max-w-xl" showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => event.preventDefault()}>
      <SheetHeader className="pr-10"><SheetTitle>{plan ? '编辑套餐' : '创建套餐'}</SheetTitle><SheetDescription className="leading-6">配置套餐价格、内含陪伴点、有效期与可用权益。分配套餐后即可使用包含额度，无需另外发放或领取；不接在线支付。</SheetDescription></SheetHeader>
      <form id="subscription-plan-editor" onSubmit={(event) => { void save(event) }} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-4">
        <fieldset disabled={busy} className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="plan-name">套餐名称</Label><Input id="plan-name" required maxLength={120} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="例如：陪伴进阶" /></div>
            <div className="space-y-2"><Label htmlFor="plan-code">唯一编码</Label><Input id="plan-code" required maxLength={80} value={form.code} disabled={Boolean(plan)} onChange={(event) => update('code', event.target.value)} placeholder="例如：companion_plus" /><p className="text-xs text-muted-foreground">创建后不可修改。</p></div>
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="plan-description">套餐说明</Label><textarea id="plan-description" rows={3} maxLength={500} value={form.description} onChange={(event) => update('description', event.target.value)} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="介绍适合的人群和主要能力" /></div>
          </section>
          <section className="space-y-4 border-t pt-5"><h3 className="text-sm font-medium">展示价格</h3><div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="plan-price">价格金额</Label><Input id="plan-price" required type="number" min="0" step="0.01" value={form.price} onChange={(event) => update('price', event.target.value)} placeholder="99.00" /></div>
            <div className="space-y-2"><Label htmlFor="plan-period">标价周期</Label><select id="plan-period" value={form.billingPeriod} onChange={(event) => update('billingPeriod', event.target.value as CreateSubscriptionPlanRequest['billingPeriod'])} className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="month">每月</option><option value="year">每年</option><option value="one_time">一次性</option></select></div>
          </div><p className="text-xs leading-6 text-muted-foreground">标价周期用于价格展示；实际有效期由下方天数决定。手动授权不会创建付款记录，也不会自动续费。</p></section>
          <section className="space-y-4 border-t pt-5">
            <h3 className="text-sm font-medium">额度与有效期</h3>
            <div className="space-y-2"><Label htmlFor="plan-credit-points">套餐内含额度（点）</Label><Input id="plan-credit-points" required type="number" min="0" max="100000" step="0.001" value={creditPoints} onChange={(event) => setCreditPoints(event.target.value)} /><p className="text-xs leading-6 text-muted-foreground">分配套餐即包含这些点数。精确到 0.001 点（1 个记账单位）；填 0 表示套餐不含点数，上限 100,000 点。</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="plan-duration">套餐有效期（天）</Label><Input id="plan-duration" type="number" min="1" max="36500" step="1" value={durationDays} onChange={(event) => setDurationDays(event.target.value)} placeholder="留空表示长期有效" /><p className="text-xs leading-6 text-muted-foreground">留空不限期，到期后权益自动失效。</p></div>
              <div className="space-y-2"><Label htmlFor="plan-grant-interval">额度周期（天）</Label><Input id="plan-grant-interval" type="number" min="1" max="36500" step="1" value={grantIntervalDays} onChange={(event) => setGrantIntervalDays(event.target.value)} placeholder="留空表示整个授权共用一份额度" /><p className="text-xs leading-6 text-muted-foreground">留空时整个授权共用一份额度；填写后在有效期内按周期自动更新额度，无需额外操作。</p></div>
            </div>
            <p className="text-xs leading-6 text-muted-foreground">每期额度有效至下一次额度更新或套餐到期，以较早者为准，不结转。长期有效且共用一份额度时不设到期。</p>
            {plan ? <p className="text-xs leading-6 text-muted-foreground">提高额度会自动为有效授权补齐本期差额，无需额外操作；已消费、已预占、原到期日与原额度周期保持不变，不补历史周期。降低额度不追回本期点数，后续周期按最新额度执行。其他权益仍按开通时的配置生效。</p> : null}
          </section>
          <section className="space-y-4 border-t pt-5"><h3 className="text-sm font-medium">套餐权益</h3><div className="space-y-2"><Label htmlFor="plan-max-agents">可创建伙伴数量</Label><Input id="plan-max-agents" required type="number" min="0" step="1" value={form.maxAgents} onChange={(event) => update('maxAgents', Number(event.target.value))} /><p className="text-xs text-muted-foreground">0 表示不包含伙伴创建额度，不代表无限制。</p></div>
            <div className="grid gap-3 sm:grid-cols-2">{planCapabilities.map((capability) => <label key={capability.key} className="flex items-start gap-3 rounded-md border p-3"><input type="checkbox" className="mt-1 size-4" disabled={capability.key === 'supportsAgentTimeEvolution'} checked={form[capability.key]} onChange={(event) => update(capability.key, event.target.checked)} /><span><span className="block text-sm font-medium">{capability.label}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{capability.description}</span></span></label>)}</div>
            <p className="text-xs leading-6 text-muted-foreground">由服务端核对有效套餐后执行权益限制，不以客户端开关代替授权。</p>
          </section>
          <section className="space-y-4 border-t pt-5">
            <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium">允许使用的平台模型</h3><Button type="button" variant="outline" size="sm" disabled={form.allowedModels.length >= 100} onClick={() => update('allowedModels', [...form.allowedModels, { provider: '', model: '' }])}>添加型号</Button></div>
            <p className="text-xs leading-6 text-muted-foreground">列表为空表示允许全部平台模型。填写供应商标识与精确型号，不支持通配符；不在名单内的模型将被服务端拒绝。最多配置 100 个型号。</p>
            {form.allowedModels.map((model, index) => <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
              <div className="space-y-1"><Label htmlFor={`plan-provider-${index}`} className="text-xs">供应商</Label><Input id={`plan-provider-${index}`} required maxLength={80} value={model.provider} placeholder="deepseek" onChange={(event) => update('allowedModels', form.allowedModels.map((row, i) => i === index ? { ...row, provider: event.target.value } : row))} /></div>
              <div className="space-y-1"><Label htmlFor={`plan-model-${index}`} className="text-xs">精确型号</Label><Input id={`plan-model-${index}`} required maxLength={160} value={model.model} placeholder="deepseek-chat" onChange={(event) => update('allowedModels', form.allowedModels.map((row, i) => i === index ? { ...row, model: event.target.value } : row))} /></div>
              <Button type="button" variant="ghost" size="sm" className="mt-5" aria-label={`移除第 ${index + 1} 个模型`} onClick={() => update('allowedModels', form.allowedModels.filter((_, i) => i !== index))}>移除</Button>
            </div>)}
          </section>
        </fieldset>
        {error ? <p role="alert" className="break-words text-sm text-destructive">{error}</p> : null}
      </form>
      <SheetFooter className="shrink-0 border-t sm:flex-row sm:justify-end"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>取消</Button><Button form="subscription-plan-editor" type="submit" disabled={busy}>{busy ? '保存中…' : plan ? '保存套餐' : '创建套餐'}</Button></SheetFooter>
    </SheetContent>
  </Sheet>
}
