import type { BillingScene, CreateBillingPriceRequest } from '@repo/contracts'

const million = 1_000_000n
const ceil = (value: bigint, divisor: bigint) => (value + divisor - 1n) / divisor
export function safeBillingInteger(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Billing amount exceeds the supported integer range')
  return Number(value)
}
export function costRate(price: CreateBillingPriceRequest, raw: number) {
  return safeBillingInteger(ceil(BigInt(raw) * BigInt(price.fxPpm) * BigInt(price.purchaseMultiplierPpm), million * million))
}
export function saleRate(price: CreateBillingPriceRequest, raw: number) {
  // One milli-point is 10 CNY micro-units. Every published version locks all four multipliers.
  return safeBillingInteger(ceil(BigInt(raw) * BigInt(price.fxPpm) * BigInt(price.purchaseMultiplierPpm) * BigInt(price.saleMultiplierPpm) * BigInt(price.bufferPpm), million * million * million * million * 10n))
}
export function priceDisplayRates(price: CreateBillingPriceRequest) {
  if (price.pricingMode === 'fixed') return {
    inputUnitsPerMillion: 0,
    cacheReadUnitsPerMillion: 0,
    cacheWriteUnitsPerMillion: 0,
    outputUnitsPerMillion: 0,
    imageUnits: ['image', 'image_generation'].includes(price.scene) ? price.fixedChargeUnits : null,
  }
  return {
    inputUnitsPerMillion: saleRate(price, price.inputMicrosPerMillion),
    cacheReadUnitsPerMillion: saleRate(price, price.cacheReadMicrosPerMillion),
    cacheWriteUnitsPerMillion: saleRate(price, price.cacheWriteMicrosPerMillion),
    outputUnitsPerMillion: saleRate(price, price.outputMicrosPerMillion),
    imageUnits: price.imageCostMicros === null ? null : saleRate(price, price.imageCostMicros),
  }
}
export type TokenUsage = { inputTokens?: number | null; outputTokens?: number | null; cacheReadTokens?: number | null; cacheWriteTokens?: number | null; reasoningTokens?: number | null; imageCount?: number | null }
export function calculateUsage(price: CreateBillingPriceRequest, usage: TokenUsage, worst = false) {
  if (usage.imageCount != null) {
    if (price.imageCostMicros === null) return null
    return { costMicros: safeBillingInteger(BigInt(costRate(price, price.imageCostMicros)) * BigInt(usage.imageCount)), chargeUnits: price.pricingMode === 'fixed' ? null : safeBillingInteger(BigInt(saleRate(price, price.imageCostMicros)) * BigInt(usage.imageCount)) }
  }
  if (usage.inputTokens == null || usage.outputTokens == null) return null
  const read = Math.min(usage.inputTokens, usage.cacheReadTokens ?? 0)
  const write = Math.min(usage.inputTokens - read, usage.cacheWriteTokens ?? 0)
  // Cached input is a subset of input; reasoning is already included in output.
  const inputRate = worst ? Math.max(price.inputMicrosPerMillion, price.cacheReadMicrosPerMillion, price.cacheWriteMicrosPerMillion) : price.inputMicrosPerMillion
  const components = [[usage.inputTokens - read - write, inputRate], [read, price.cacheReadMicrosPerMillion], [write, price.cacheWriteMicrosPerMillion], [usage.outputTokens, price.outputMicrosPerMillion]]
  let cost = 0n
  let charge = 0n
  for (const [tokens, rate] of components) {
    cost += BigInt(tokens!) * BigInt(costRate(price, rate!))
    if (price.pricingMode !== 'fixed') charge += BigInt(tokens!) * BigInt(saleRate(price, rate!))
  }
  return { costMicros: safeBillingInteger(ceil(cost, million)), chargeUnits: price.pricingMode === 'fixed' ? null : safeBillingInteger(ceil(charge, million)) }
}
export function roundChargeUnits(value: number) { return safeBillingInteger(ceil(BigInt(value), 10n) * 10n) }
export function isZeroFixedProcurement(price: CreateBillingPriceRequest) {
  return price.pricingMode === 'fixed' && (['image', 'image_generation'].includes(price.scene)
    ? price.imageCostMicros === 0
    : [price.inputMicrosPerMillion, price.cacheReadMicrosPerMillion, price.cacheWriteMicrosPerMillion, price.outputMicrosPerMillion].every((value) => value === 0))
}
/** Shared by the read-only quote and the actual reservation; one image is purchased per route request. */
export function calculateOperationReservation(price: CreateBillingPriceRequest | null, scene: BillingScene) {
  const caps: Record<BillingScene, number> = { single_chat: 14, group_chat: 20, companion_draft: 3, image_generation: 1, image: 1, connection_test: 1, internal: 6 }
  const limits = { maxInputTokens: price?.maxInputTokens ?? 160_000, maxOutputTokens: price?.maxOutputTokens ?? 8192, maxCalls: Math.min(price?.maxCalls ?? caps[scene], caps[scene]) }
  const quote = price ? calculateUsage(price, ['image', 'image_generation'].includes(scene) ? { imageCount: 1 } : { inputTokens: limits.maxInputTokens, outputTokens: limits.maxOutputTokens }, true) : null
  const maxCostMicros = quote ? safeBillingInteger(BigInt(quote.costMicros) * BigInt(limits.maxCalls)) : 0
  const reserveUnits = price?.pricingMode === 'fixed' ? price.fixedChargeUnits : quote ? roundChargeUnits(safeBillingInteger(BigInt(quote.chargeUnits!) * BigInt(limits.maxCalls) + BigInt(price!.serviceFeeUnits))) : 0
  return { ...limits, maxCostMicros, reserveUnits, costKnown: quote !== null }
}
/** Called only for delivered operations; a local/fallback chat reply still counts as one message. */
export function calculateOperationCharge(price:CreateBillingPriceRequest,events:TokenUsage[]) {
  if(price.pricingMode==='fixed'&&['single_chat','group_chat'].includes(price.scene)) return price.fixedChargeUnits
  if(!events.length) return 0
  if(price.pricingMode==='fixed') {
    if(!['image','image_generation'].includes(price.scene)) throw new Error('Fixed pricing is not supported for this scene')
    let imageCount=0n
    for(const event of events) {
      if(event.imageCount==null||!Number.isSafeInteger(event.imageCount)||event.imageCount<0) throw new Error('Delivered image count is not confirmed')
      imageCount+=BigInt(event.imageCount)
    }
    return safeBillingInteger(imageCount*BigInt(price.fixedChargeUnits))
  }
  // Usage prices aggregate retail numerators before the single 0.01-point rounding.
  const rates=priceDisplayRates(price)
  let numerator=BigInt(price.serviceFeeUnits)*million
  for(const event of events) {
    if(event.imageCount!=null) {
      if(rates.imageUnits===null) throw new Error('Image price is not confirmed')
      numerator+=BigInt(event.imageCount)*BigInt(rates.imageUnits)*million
      continue
    }
    if(event.inputTokens==null||event.outputTokens==null) throw new Error('Usage is not confirmed')
    const read=Math.min(event.inputTokens,event.cacheReadTokens??0)
    const write=Math.min(event.inputTokens-read,event.cacheWriteTokens??0)
    numerator+=BigInt(event.inputTokens-read-write)*BigInt(rates.inputUnitsPerMillion)
      +BigInt(read)*BigInt(rates.cacheReadUnitsPerMillion)+BigInt(write)*BigInt(rates.cacheWriteUnitsPerMillion)
      +BigInt(event.outputTokens)*BigInt(rates.outputUnitsPerMillion)
  }
  return safeBillingInteger(ceil(numerator,million*10n)*10n)
}
