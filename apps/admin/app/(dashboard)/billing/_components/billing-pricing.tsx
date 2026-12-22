"use client"

import { useRef, useState } from 'react'
import { CreateBillingPriceRequestSchema, UpdateBillingSettingsRequestSchema, type BillingPriceVersion, type BillingSettings, type BillingScene, type CreateBillingPriceRequest, type UpdateBillingSettingsRequest } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Label } from '@repo/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { billingApi } from '../api'
import { billingError, billingLabel, billingMoney, billingPoints, billingTime } from './billing-shared'
import { BillingConfirmation } from './billing-confirmation'

type PriceForm = {
  provider: string; model: string; scene: BillingScene; currency: 'CNY' | 'USD'; input: string; cacheRead: string; cacheWrite: string; output: string; image: string;
  aliases: string; pricingMode: 'usage' | 'fixed'; fixedCharge: string; procurementStatus: 'confirmed' | 'estimated';
  fx: string; purchase: string; sale: string; buffer: string; fee: string; maxInput: string; maxOutput: string; maxCalls: string; effective: string; reason: string; confirmed: boolean
}
const scenes: BillingScene[] = ['single_chat', 'group_chat', 'companion_draft', 'image_generation', 'image', 'connection_test', 'internal']
const isImageScene = (scene: BillingScene) => scene === 'image' || scene === 'image_generation'
const supportsFixedPrice = (scene: BillingScene) => isImageScene(scene) || scene === 'single_chat' || scene === 'group_chat'
const estimatedProcurementNote = '暂估采购成本尚未核实；填 0 仅用于后台成本占位，不代表供应商免费或平台已盈利。确认真实成本后，请发布新版本。'
function fixedPriceLabel(scene: BillingScene, units: number) {
  return isImageScene(scene) ? `${billingPoints(units)} 点 / 张` : `${units.toLocaleString('zh-CN')} 记账单位 / 次发送（${billingPoints(units)} 点）`
}
function localTime(timestamp: number) { const date = new Date(timestamp); return new Date(timestamp - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }
function initialPrice(price?: BillingPriceVersion): PriceForm {
  const scene = price?.scene ?? 'single_chat'
  const fixedUnits = price?.pricingMode === 'fixed' ? price.fixedChargeUnits : isImageScene(scene) ? 20_000 : 1
  return {
    provider: price?.provider ?? '', model: price?.model ?? '', scene, currency: price?.currency ?? 'CNY',
    pricingMode: price?.pricingMode ?? (price ? 'usage' : 'fixed'), fixedCharge: String(isImageScene(scene) ? fixedUnits / 1000 : fixedUnits), procurementStatus: price?.procurementStatus ?? 'confirmed',
    aliases: price?.reportedModelAliases?.join(', ') ?? '',
    input: price ? String(price.inputMicrosPerMillion / 1_000_000) : '', cacheRead: price ? String(price.cacheReadMicrosPerMillion / 1_000_000) : '', cacheWrite: price ? String(price.cacheWriteMicrosPerMillion / 1_000_000) : '', output: price ? String(price.outputMicrosPerMillion / 1_000_000) : '', image: price?.imageCostMicros != null ? String(price.imageCostMicros / 1_000_000) : '',
    fx: String((price?.fxPpm ?? 1_000_000) / 1_000_000), purchase: String((price?.purchaseMultiplierPpm ?? 1_000_000) / 1_000_000), sale: String((price?.saleMultiplierPpm ?? 3_000_000) / 1_000_000), buffer: String((price?.bufferPpm ?? 1_200_000) / 1_000_000), fee: String((price?.serviceFeeUnits ?? 0) / 1000),
    maxInput: String(price?.maxInputTokens ?? 8000), maxOutput: String(price?.maxOutputTokens ?? 2000), maxCalls: String(price?.maxCalls ?? 8), effective: localTime(Date.now()), reason: '', confirmed: false,
  }
}

export function BillingPricing({ prices, settings, onChanged }: { prices: BillingPriceVersion[]; settings: BillingSettings; onChanged: () => void }) {
  const [seed, setSeed] = useState<BillingPriceVersion | undefined>()
  const [editorVersion, setEditorVersion] = useState(0)
  const [editorBusy, setEditorBusy] = useState(false)
  return <div className="space-y-7">
    <BillingSettingsForm settings={settings} onChanged={onChanged} />
    <section className="space-y-3"><h2 className="text-lg font-semibold">价格版本</h2><p className="text-sm leading-6 text-muted-foreground">已发布版本不可覆盖。复制旧版本并发布新版本；进行中的请求继续使用原报价，用户需要主动接受新价格。草稿不会用于扣点。</p>
      {prices.length === 0 ? <p className="py-4 text-sm text-muted-foreground">尚未配置价格。采购价未知时，固定计次可选择暂估成本并以 0 占位；按用量计费需要已确认的采购成本。</p> : <Table>
        <TableHeader><TableRow><TableHead>模型 / 版本</TableHead><TableHead>场景</TableHead><TableHead>状态 / 生效</TableHead><TableHead>计价方式</TableHead><TableHead>用户扣费标准</TableHead><TableHead>操作</TableHead></TableRow></TableHeader>
        <TableBody>{prices.map((price) => <TableRow key={price.id}>
          <TableCell className="min-w-40"><p className="break-words font-medium">{price.model}</p><p className="text-xs text-muted-foreground">{price.provider}</p><p className="mt-1 max-w-56 break-all text-[10px] text-muted-foreground">{price.id}</p></TableCell>
          <TableCell className="whitespace-nowrap">{billingLabel(price.scene)}</TableCell>
          <TableCell className="min-w-36"><p>{billingLabel(price.status)}</p><p className="mt-1 text-xs text-muted-foreground">{billingTime(price.effectiveAtMs)}</p><p className={`mt-1 text-xs ${price.procurementStatus === 'estimated' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>{price.procurementStatus === 'estimated' ? '采购成本暂估' : '采购成本已确认'}</p></TableCell>
          <TableCell className="whitespace-nowrap text-xs leading-6">{price.pricingMode === 'fixed' ? <>固定计次<br />采购成本独立记录</> : <>按用量<br />售价 ×{price.saleMultiplierPpm / 1_000_000}<br />缓冲 ×{price.bufferPpm / 1_000_000}</>}</TableCell>
          <TableCell className="min-w-44 text-xs leading-6 tabular-nums">{price.pricingMode === 'fixed' ? <>{fixedPriceLabel(price.scene, price.fixedChargeUnits)}<br />不叠加 token 费或处理费</> : <>输入 {billingPoints(price.inputUnitsPerMillion)} 点/M<br />输出 {billingPoints(price.outputUnitsPerMillion)} 点/M{price.imageUnits !== null ? <><br />图片 {billingPoints(price.imageUnits)} 点/张</> : null}<br />处理费 {billingPoints(price.serviceFeeUnits)} 点</>}</TableCell>
          <TableCell><Button type="button" variant="outline" size="sm" disabled={editorBusy} onClick={() => { if (window.confirm('复制为新版本将替换下面尚未保存的价格表单，是否继续？')) { setSeed(price); setEditorVersion((value) => value + 1) } }}>复制为新版本</Button></TableCell>
        </TableRow>)}</TableBody>
      </Table>}
    </section>
    <PriceEditor key={editorVersion} seed={seed} onChanged={onChanged} onBusyChange={setEditorBusy} />
  </div>
}

function BillingSettingsForm({ settings, onChanged }: { settings: BillingSettings; onChanged: () => void }) {
  const [mode, setMode] = useState(settings.mode)
  const [perOperation, setPerOperation] = useState(String(settings.maxOperationCostMicros / 1_000_000))
  const [daily, setDaily] = useState(String(settings.dailyCostBudgetMicros / 1_000_000))
  const [total, setTotal] = useState(String(settings.totalCostBudgetMicros / 1_000_000))
  const [margin, setMargin] = useState(String(settings.minimumMarginBps / 100))
  const [fee, setFee] = useState(String(settings.feeBps / 100))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const [review, setReview] = useState<UpdateBillingSettingsRequest | null>(null)
  const running = useRef(false)
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const result = UpdateBillingSettingsRequestSchema.safeParse({ mode, maxOperationCostMicros: Math.round(Number(perOperation) * 1_000_000), dailyCostBudgetMicros: Math.round(Number(daily) * 1_000_000), totalCostBudgetMicros: Math.round(Number(total) * 1_000_000), minimumMarginBps: Math.round(Number(margin) * 100), feeBps: Math.round(Number(fee) * 100), reason: reason.trim() })
    if (!result.success) { setFeedback({ error: true, text: result.error.issues[0]?.message ?? '请检查预算设置。' }); return }
    setFeedback(null)
    setReview(result.data)
  }
  async function confirmSettings() {
    if (!review || running.current) return
    running.current = true
    setBusy(true); setFeedback(null)
    try { await billingApi.settings(review); setReview(null); setReason(''); setFeedback({ error: false, text: '计费模式与预算已保存。' }); onChanged() }
    catch (error) { setFeedback({ error: true, text: billingError(error) }) }
    finally { running.current = false; setBusy(false) }
  }
  return <form onSubmit={(event) => { void save(event) }} className="space-y-4 rounded-lg border p-5"><div><h2 className="text-lg font-semibold">计费模式与成本风控</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">成本预算以人民币记录，仅在正式扣点模式执行。正式扣点模式下 0 表示没有可用采购预算，不表示无限额；观察模式仍可能产生供应商费用。切换模式不追溯改写已有账单。最低贡献率仅约束按用量定价；固定计次价格由管理员确认，可能低于采购成本，但仍受采购预算限制。</p></div><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><div className="space-y-2"><Label htmlFor="billing-mode">计费模式</Label><select id="billing-mode" value={mode} onChange={(event) => setMode(event.target.value as BillingSettings['mode'])} className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="shadow">只计量，不扣点</option><option value="enforce">正式扣点</option></select></div>
    {([{ id: 'operation', label: '单次成本上限（元）', value: perOperation, update: setPerOperation }, { id: 'daily', label: '每日采购预算（UTC，元）', value: daily, update: setDaily }, { id: 'total', label: '累计采购预算（元）', value: total, update: setTotal }, { id: 'margin', label: '最低贡献率（%）', value: margin, update: setMargin }, { id: 'fee', label: '支付等比例费用（%）', value: fee, update: setFee }]).map((field) => <div key={field.id} className="space-y-2"><Label htmlFor={`budget-${field.id}`}>{field.label}</Label><Input id={`budget-${field.id}`} type="number" min="0" max={field.id === 'margin' ? '95' : field.id === 'fee' ? '50' : undefined} step={field.id === 'margin' || field.id === 'fee' ? '0.01' : '0.000001'} required value={field.value} onChange={(event) => field.update(event.target.value)} /></div>)}
    <div className="space-y-2 sm:col-span-2 lg:col-span-3"><Label htmlFor="budget-reason">调整原因</Label><Input id="budget-reason" required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></div></fieldset>{feedback ? <p role={feedback.error ? 'alert' : 'status'} className={`text-sm ${feedback.error ? 'text-destructive' : ''}`}>{feedback.text}</p> : null}<Button type="submit" disabled={busy}>{busy ? '保存中…' : '审阅并保存风控设置'}</Button><BillingConfirmation open={review !== null} title="确认计费模式与预算" description={review?.mode === 'enforce' ? '正式扣点仅对主动接受价格版本和单次上限的用户生效。启用前请确认计量、采购与定价已经核对。' : '观察模式只记录用量，不扣用户陪伴点，但调用仍可能产生供应商费用。已有操作保留原模式。'} busy={busy} error={feedback?.error ? feedback.text : null} confirmLabel="确认保存设置" onConfirm={() => { void confirmSettings() }} onClose={() => setReview(null)}>{review ? <dl className="space-y-4 text-sm"><div><dt className="text-muted-foreground">模式</dt><dd>{billingLabel(review.mode)}</dd></div><div><dt className="text-muted-foreground">单次 / 每日 / 累计采购预算</dt><dd className="mt-1">{billingMoney(review.maxOperationCostMicros)} / {billingMoney(review.dailyCostBudgetMicros)} / {billingMoney(review.totalCostBudgetMicros)}</dd></div><div><dt className="text-muted-foreground">最低贡献率 / 比例费用</dt><dd>{review.minimumMarginBps / 100}% / {review.feeBps / 100}%</dd></div><div><dt className="text-muted-foreground">调整原因</dt><dd className="mt-1 whitespace-pre-wrap break-words">{review.reason}</dd></div></dl> : null}</BillingConfirmation></form>
}

function PriceEditor({ seed, onChanged, onBusyChange }: { seed?: BillingPriceVersion; onChanged: () => void; onBusyChange: (busy: boolean) => void }) {
  const [form, setForm] = useState(() => initialPrice(seed))
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const [review, setReview] = useState<CreateBillingPriceRequest | null>(null)
  const running = useRef(false)
  function update<K extends keyof PriceForm>(key: K, value: PriceForm[K]) { setForm((current) => ({ ...current, [key]: value })) }
  function changeScene(scene: BillingScene) {
    setForm((current) => ({ ...current, scene, pricingMode: supportsFixedPrice(scene) ? current.pricingMode : 'usage', fixedCharge: isImageScene(scene) ? '20' : '1' }))
  }
  function changeProcurementStatus(procurementStatus: PriceForm['procurementStatus']) {
    setForm((current) => ({ ...current, procurementStatus, confirmed: false, ...(procurementStatus === 'estimated' ? {
      input: current.input || '0', cacheRead: current.cacheRead || '0', cacheWrite: current.cacheWrite || '0', output: current.output || '0', image: current.image || '0',
    } : {}) }))
  }
  const fixed = form.pricingMode === 'fixed'
  const estimated = form.procurementStatus === 'estimated'
  const fixedChargeUnits = Number(form.fixedCharge) * (isImageScene(form.scene) ? 1000 : 1)
  const fixedPreview = form.fixedCharge.trim() && Number.isFinite(fixedChargeUnits) ? fixedPriceLabel(form.scene, Math.round(fixedChargeUnits)) : '待填写扣费金额'
  const multiplier = Number(form.fx) * Number(form.purchase) * Number(form.sale) * Number(form.buffer)
  const previewRate = (value: string) => value.trim() && Number.isFinite(Number(value) * multiplier) ? `${(Math.ceil(Number(value) * multiplier * 100_000) / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 3 })} 点` : '待填写采购价'
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const status = submitter instanceof HTMLButtonElement && submitter.value === 'published' ? 'published' : 'draft'
    const micro = (value: string) => Math.round(Number(value) * 1_000_000)
    if (status === 'published' && estimated && !fixed) { setFeedback({ error: true, text: '暂估采购成本仅支持固定计次。请切换为固定计次，或核实采购成本后改为已确认。' }); return }
    if (fixed && (!form.fixedCharge.trim() || !Number.isFinite(fixedChargeUnits) || fixedChargeUnits < 1 || !Number.isSafeInteger(Math.round(fixedChargeUnits)) || Math.abs(fixedChargeUnits - Math.round(fixedChargeUnits)) > 0.00001)) {
      setFeedback({ error: true, text: isImageScene(form.scene) ? '图片扣费至少为 0.001 点，最多保留三位小数。' : '每次发送扣费请填写大于 0 的整数记账单位。' }); return
    }
    const result = CreateBillingPriceRequestSchema.safeParse({ provider: form.provider, model: form.model, reportedModelAliases: form.aliases.split(/[,，]/).map((value) => value.trim()).filter(Boolean), scene: form.scene, pricingMode: form.pricingMode, fixedChargeUnits: fixed ? Math.round(fixedChargeUnits) : 0, procurementStatus: form.procurementStatus, currency: form.currency, status, inputMicrosPerMillion: micro(form.input), cacheReadMicrosPerMillion: micro(form.cacheRead), cacheWriteMicrosPerMillion: micro(form.cacheWrite), outputMicrosPerMillion: micro(form.output), imageCostMicros: form.image.trim() ? micro(form.image) : null, fxPpm: micro(form.fx), purchaseMultiplierPpm: micro(form.purchase), saleMultiplierPpm: micro(form.sale), bufferPpm: micro(form.buffer), serviceFeeUnits: fixed ? 0 : Math.round(Number(form.fee) * 1000), maxInputTokens: Number(form.maxInput), maxOutputTokens: Number(form.maxOutput), maxCalls: Number(form.maxCalls), confirmed: form.confirmed, effectiveAtMs: new Date(form.effective).getTime(), reason: form.reason.trim() })
    if (!result.success) { setFeedback({ error: true, text: result.error.issues[0]?.message ?? '请检查价格配置。' }); return }
    if (status === 'published' && !form.confirmed) { setFeedback({ error: true, text: '发布前必须确认用户扣费标准、采购成本状态和适用范围。' }); return }
    if (form.currency === 'CNY' && Number(form.fx) !== 1) { setFeedback({ error: true, text: '人民币采购价的人民币转换汇率应为 1。' }); return }
    setFeedback(null)
    if (status === 'published') { setReview(result.data); return }
    await savePrice(result.data)
  }
  async function savePrice(input: CreateBillingPriceRequest) {
    if (running.current) return
    running.current = true
    setBusy(true); onBusyChange(true); setFeedback(null)
    try { const saved = await billingApi.price(input); setReview(null); setFeedback({ error: false, text: `已${saved.status === 'published' ? '发布' : '保存草稿'}，新版本编号：${saved.id}` }); update('reason', ''); update('confirmed', false); onChanged() }
    catch (error) { setFeedback({ error: true, text: billingError(error) }) }
    finally { running.current = false; setBusy(false); onBusyChange(false) }
  }
  const amountFields: { key: keyof Pick<PriceForm, 'input' | 'cacheRead' | 'cacheWrite' | 'output' | 'image'>; label: string; optional?: boolean }[] = [{ key: 'input', label: '普通输入 / 百万 token' }, { key: 'cacheRead', label: '缓存读取 / 百万 token' }, { key: 'cacheWrite', label: '缓存写入 / 百万 token' }, { key: 'output', label: '输出 / 百万 token' }, { key: 'image', label: '成功图片 / 张', optional: true }]
  return <form onSubmit={(event) => { void submit(event) }} className="space-y-5 rounded-lg border p-5"><div><h2 className="text-lg font-semibold">{seed ? '复制并创建新价格版本' : '创建价格版本'}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">用户售价与采购成本分别填写。真实采购价未知时，固定计次可选择「暂估」并先填 0，后续再更新真实成本；按用量计费须确认供应商报价。HeraHaven 与 GPT Image 的采购成本分别记录。</p>{seed ? <p className="mt-2 break-all text-xs text-muted-foreground">参考旧版本：{seed.id}，旧版本不会修改。</p> : null}</div>
    <p className="rounded-lg bg-muted/50 p-3 text-sm leading-6">{fixed ? '固定计次仅用于平台连接。聊天按成功交付的一次发送扣费，群聊中的多条伙伴回复不重复计次；图片按成功交付张数扣费。模型、token 和采购成本仍独立记录，不叠加 token 费或处理费。' : '按用量模式的固定处理费覆盖内部分析、额外思考、重试和记忆等处理成本。正式扣点模式下内部预算不足会停止后续内部调用；设为 0 不代表免费无限处理。'}</p>
    <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="space-y-2"><Label htmlFor="price-provider">供应商标识</Label><Input id="price-provider" required maxLength={80} value={form.provider} onChange={(event) => update('provider', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="price-model">精确型号</Label><Input id="price-model" required maxLength={160} value={form.model} onChange={(event) => update('model', event.target.value)} /></div><div className="space-y-2"><Label htmlFor="price-scene">适用场景</Label><select id="price-scene" value={form.scene} onChange={(event) => changeScene(event.target.value as BillingScene)} className="h-9 w-full rounded-md border bg-background px-3 text-sm">{scenes.map((scene) => <option key={scene} value={scene}>{billingLabel(scene)}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="price-mode">用户扣费方式</Label><select id="price-mode" value={form.pricingMode} onChange={(event) => { const pricingMode = event.target.value as PriceForm['pricingMode']; setForm((current) => ({ ...current, pricingMode, fixedCharge: isImageScene(current.scene) ? '20' : '1' })) }} className="h-9 w-full rounded-md border bg-background px-3 text-sm">{supportsFixedPrice(form.scene) ? <option value="fixed">固定计次</option> : null}<option value="usage">按模型用量</option></select><p className="text-xs leading-6 text-muted-foreground">仅单聊、群聊和图片支持固定计次；BYOK 不扣平台陪伴点。</p></div>
      {fixed ? <div className="space-y-2 sm:col-span-2"><Label htmlFor="price-fixed-charge">{isImageScene(form.scene) ? '每张成功图片扣费（点）' : '每次成功发送扣费（记账单位）'}</Label><Input id="price-fixed-charge" required type="number" min={isImageScene(form.scene) ? '0.001' : '1'} step={isImageScene(form.scene) ? '0.001' : '1'} value={form.fixedCharge} onChange={(event) => update('fixedCharge', event.target.value)} aria-describedby="price-fixed-help" /><p id="price-fixed-help" className="text-xs leading-6 text-muted-foreground">{fixedPreview}。1 点 = 1,000 记账单位；默认图片 20 点 / 张，消息 1 记账单位 / 次。</p></div> : null}
      <div className="space-y-2 sm:col-span-2 lg:col-span-3"><Label htmlFor="price-aliases">允许的供应商返回型号（可选）</Label><Input id="price-aliases" maxLength={3400} value={form.aliases} onChange={(event) => update('aliases', event.target.value)} /><p className="text-xs leading-6 text-muted-foreground">逗号分隔，最多 20 个精确名称，不接受通配符。必须根据供应商实际返回型号确认；与请求型号及此名单都不匹配的结果进入待核对，不会自动扣费。</p></div>
      <div className="space-y-2"><Label htmlFor="price-currency">采购币种</Label><select id="price-currency" value={form.currency} onChange={(event) => { const currency = event.target.value as 'CNY' | 'USD'; update('currency', currency); update('fx', currency === 'CNY' ? '1' : '') }} className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="CNY">人民币 CNY</option><option value="USD">美元 USD</option></select></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="price-procurement-status">采购成本状态</Label><select id="price-procurement-status" value={form.procurementStatus} onChange={(event) => changeProcurementStatus(event.target.value as PriceForm['procurementStatus'])} aria-describedby="price-procurement-help" className="h-9 w-full rounded-md border bg-background px-3 text-sm"><option value="confirmed">已确认采购价</option><option value="estimated">暂估成本（未知先填 0）</option></select><p id="price-procurement-help" className={`text-xs leading-6 ${estimated ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>{estimated ? `${estimatedProcurementNote}${fixed ? '' : ' 暂估成本仅支持发布固定计次价格。'}` : '根据供应商报价或采购记录填写成本。选择暂估时仅将空白成本项填为 0，已有金额会保留。'}</p></div>
      {amountFields.map((field) => <div key={field.key} className="space-y-2"><Label htmlFor={`price-${field.key}`}>{field.label}（{form.currency}）{field.optional ? '，可空' : ''}</Label><Input id={`price-${field.key}`} type="number" min="0" step="0.000001" required={!field.optional} value={form[field.key]} onChange={(event) => update(field.key, event.target.value)} /></div>)}
      {([{ key: 'fx', label: '1 单位采购币种折合人民币', step: '0.000001', min: '0.000001' }, { key: 'purchase', label: '采购折扣或上浮系数', step: '0.000001', min: '0.000001' }, { key: 'sale', label: '销售倍率', step: '0.000001', min: '0.000001' }, { key: 'buffer', label: '成本缓冲倍率', step: '0.000001', min: '0.000001' }, { key: 'fee', label: '固定处理费（点 / 次）', step: '0.001', min: '0' }, { key: 'maxInput', label: '单调用输入 token 上限', step: '1', min: '1' }, { key: 'maxOutput', label: '单调用输出 token 上限', step: '1', min: '1' }, { key: 'maxCalls', label: '单次操作最大模型调用数', step: '1', min: '1' }] as const).filter((field) => !fixed || !['sale', 'buffer', 'fee'].includes(field.key)).map((field) => <div key={field.key} className="space-y-2"><Label htmlFor={`price-${field.key}`}>{field.label}</Label><Input id={`price-${field.key}`} required type="number" min={field.min} step={field.step} value={form[field.key]} onChange={(event) => update(field.key, event.target.value)} /></div>)}
      <div className="space-y-2"><Label htmlFor="price-effective">生效时间（本地时间）</Label><Input id="price-effective" required type="datetime-local" value={form.effective} onChange={(event) => update('effective', event.target.value)} /></div>
      <div className="space-y-2 sm:col-span-2 lg:col-span-3"><Label htmlFor="price-reason">报价依据与调整原因</Label><textarea id="price-reason" required maxLength={500} rows={3} className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder="采购价来源或暂估原因、适用地区或档位、调整原因。不要填写供应商密钥。" /></div><label className="flex items-start gap-2 text-sm leading-6 sm:col-span-2 lg:col-span-3"><input type="checkbox" className="mt-1 size-4" checked={form.confirmed} onChange={(event) => update('confirmed', event.target.checked)} />{estimated ? '我确认用户扣费标准、币种汇率、型号映射与适用范围，理解采购成本尚为暂估、0 仅为占位，仍发布此固定价格用于新的付费请求。' : '我已确认采购价、币种汇率、型号映射与适用范围，以及此版本对用户的扣费标准。'}</label>
    </fieldset>
    <section className="rounded-lg bg-muted/50 p-4"><h3 className="text-sm font-medium">发布前预览</h3>
      {fixed ? <><p className="mt-3 text-base font-medium tabular-nums">{fixedPreview}</p><p className="mt-2 text-xs leading-6 text-muted-foreground">每次仅按成功交付计费，不受 token 用量、销售倍率和处理费影响，精确到 1 记账单位（0.001 点）。{isImageScene(form.scene) ? '多张图片按成功张数累计。' : '一次发送即使产生多条伙伴回复，也只收取一次。'}采购成本按填写的{estimated ? '暂估金额' : '采购价'}、汇率和采购系数 ×{form.purchase || '?'} 单独记录。</p><p className="mt-3 text-sm leading-6 text-amber-700 dark:text-amber-400">固定售价可能低于采购及内部处理成本，尤其默认消息价格仅为 0.001 点。此模式不受最低贡献率约束，请结合核实后的成本调整价格；预算上限仍然生效。</p></> : <><p className="mt-2 text-xs leading-6 text-muted-foreground">采购折扣或上浮系数 ×{form.purchase || '?'}，销售倍率 ×{form.sale || '?'}，缓冲 ×{form.buffer || '?'}。以下为界面演算，保存后以服务器返回的公开费率为准，不包含未知内部成本。</p><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">{amountFields.map((field) => <div key={field.key}><dt className="text-xs text-muted-foreground">{field.label}</dt><dd className="mt-1 tabular-nums">{previewRate(form[field.key])}</dd></div>)}<div><dt className="text-xs text-muted-foreground">固定处理费</dt><dd className="mt-1">{form.fee || '0'} 点 / 次</dd></div></dl></>}
      {estimated ? <p className="mt-3 text-xs leading-6 text-amber-700 dark:text-amber-400">{estimatedProcurementNote}</p> : null}
      {seed ? <p className="mt-3 text-xs leading-6 text-muted-foreground">{seed.pricingMode === 'fixed' ? `旧版固定扣费：${fixedPriceLabel(seed.scene, seed.fixedChargeUnits)}` : `旧版按用量：输入 ${billingPoints(seed.inputUnitsPerMillion)} 点/M，输出 ${billingPoints(seed.outputUnitsPerMillion)} 点/M`}。旧版采购状态：{seed.procurementStatus === 'estimated' ? '暂估' : '已确认'}；图片成本：{seed.imageCostMicros === null ? '未配置' : seed.currency === 'CNY' ? billingMoney(seed.imageCostMicros) : `${seed.imageCostMicros / 1_000_000} USD`}。</p> : null}
    </section>
    {feedback ? <p role={feedback.error ? 'alert' : 'status'} className={`break-words text-sm leading-6 ${feedback.error ? 'text-destructive' : ''}`}>{feedback.text}</p> : null}<div className="flex flex-wrap gap-3"><Button type="submit" value="draft" variant="outline" disabled={busy}>{busy ? '保存中…' : '保存草稿'}</Button><Button type="submit" value="published" disabled={busy || !form.confirmed}>确认发布新版本</Button></div>
    <BillingConfirmation open={review !== null} title="确认发布新价格版本" description="此版本按生效时间用于新请求，不改写已经开始的操作。用户需要重新接受新版本后才能扣点。" busy={busy} error={feedback?.error ? feedback.text : null} confirmLabel="确认发布" onConfirm={() => { if (review) void savePrice(review) }} onClose={() => setReview(null)}>{review ? <dl className="space-y-4 text-sm">
      <div><dt className="text-muted-foreground">模型与场景</dt><dd className="mt-1 break-words">{review.provider} / {review.model} / {billingLabel(review.scene)}</dd></div><div><dt className="text-muted-foreground">参考版本</dt><dd className="mt-1 break-all">{seed?.id ?? '全新版本'}</dd></div>
      <div><dt className="text-muted-foreground">采购成本状态</dt><dd className="mt-1 font-medium">{review.procurementStatus === 'estimated' ? '暂估采购成本' : '已确认采购价'}</dd>{review.procurementStatus === 'estimated' ? <dd className="mt-2 leading-6 text-amber-700 dark:text-amber-400">{estimatedProcurementNote}</dd> : null}</div>
      {review.pricingMode === 'fixed' ? <><div><dt className="text-muted-foreground">固定扣费</dt><dd className="mt-1 font-medium">{fixedPriceLabel(review.scene, review.fixedChargeUnits)}</dd><dd className="mt-2 leading-6">仅成功交付计费，不叠加 token 费或处理费。{isImageScene(review.scene) ? '按成功图片张数累计。' : '单聊或群聊每次发送只计一次。'}</dd></div><div><dt className="text-muted-foreground">采购系数</dt><dd>×{review.purchaseMultiplierPpm / 1_000_000}，仅用于记录成本</dd></div><div className="text-amber-700 dark:text-amber-400">固定售价可能无法覆盖采购和内部处理成本。最低贡献率不阻止发布此价格。</div></> : <><div><dt className="text-muted-foreground">销售倍率 / 成本缓冲 / 采购系数</dt><dd>{review.saleMultiplierPpm / 1_000_000} / {review.bufferPpm / 1_000_000} / {review.purchaseMultiplierPpm / 1_000_000}</dd></div><div><dt className="text-muted-foreground">按用量费率预览</dt><dd className="mt-1 leading-7">普通输入 {previewRate(form.input)} / M<br />缓存读取 {previewRate(form.cacheRead)} / M<br />缓存写入 {previewRate(form.cacheWrite)} / M<br />输出 {previewRate(form.output)} / M<br />图片 {form.image.trim() ? `${previewRate(form.image)} / 张` : '不适用'}<br />处理费 {form.fee} 点 / 次</dd></div></>}
      <div><dt className="text-muted-foreground">生效时间</dt><dd>{billingTime(review.effectiveAtMs)}</dd></div><div><dt className="text-muted-foreground">依据与原因</dt><dd className="mt-1 whitespace-pre-wrap break-words">{review.reason}</dd></div>
    </dl> : null}</BillingConfirmation>
  </form>
}
