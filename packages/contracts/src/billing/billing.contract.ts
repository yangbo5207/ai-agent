import { z } from 'zod'

const units = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const positiveUnits = units.refine((value) => value > 0, 'Amount must be positive')
export const BillingSceneSchema = z.enum(['single_chat', 'group_chat', 'companion_draft', 'image_generation', 'image', 'connection_test', 'internal'])
export const BillingModeSchema = z.enum(['shadow', 'enforce'])
export const BillingSettingsSchema = z.object({
  mode: BillingModeSchema,
  maxOperationCostMicros: units,
  dailyCostBudgetMicros: units,
  totalCostBudgetMicros: units,
  minimumMarginBps: z.number().int().min(0).max(9500),
  feeBps: z.number().int().min(0).max(5000),
  updatedAtMs: units,
})
export const UpdateBillingSettingsRequestSchema = BillingSettingsSchema.omit({ updatedAtMs: true }).extend({ reason: z.string().trim().min(1).max(500) }).strict()
const BillingPriceInputSchema = z.object({
  provider: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(160), scene: BillingSceneSchema,
  status: z.enum(['draft', 'published']), currency: z.enum(['CNY', 'USD']),
  // Missing fields on stored versions retain the original usage-based pricing.
  pricingMode: z.enum(['usage', 'fixed']).default('usage'), fixedChargeUnits: units.default(0),
  procurementStatus: z.enum(['confirmed', 'estimated']).default('confirmed'),
  inputMicrosPerMillion: units, cacheReadMicrosPerMillion: units, cacheWriteMicrosPerMillion: units, outputMicrosPerMillion: units,
  imageCostMicros: units.nullable(), fxPpm: positiveUnits, purchaseMultiplierPpm: positiveUnits,
  saleMultiplierPpm: positiveUnits, bufferPpm: positiveUnits, serviceFeeUnits: units,
  maxInputTokens: z.number().int().min(1).max(1_000_000), maxOutputTokens: z.number().int().min(1).max(128_000),
  maxCalls: z.number().int().min(1).max(64), confirmed: z.boolean(), effectiveAtMs: units,
  reportedModelAliases: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
  reason: z.string().trim().min(1).max(500),
}).strict()
export const CreateBillingPriceRequestSchema = z.preprocess((input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const value = input as Record<string, unknown>
  const image = value.scene === 'image' || value.scene === 'image_generation'
  const chat = value.scene === 'single_chat' || value.scene === 'group_chat'
  return {
    ...value,
    pricingMode: value.pricingMode === undefined ? (image || chat ? 'fixed' : 'usage') : value.pricingMode,
    fixedChargeUnits: value.fixedChargeUnits === undefined ? (image ? 20_000 : chat ? 1 : 0) : value.fixedChargeUnits,
  }
}, BillingPriceInputSchema)
export const BillingPriceVersionSchema = BillingPriceInputSchema.extend({
  id: z.string(), createdAtMs: units, createdByUserId: z.string().nullable(),
  inputUnitsPerMillion: units, cacheReadUnitsPerMillion: units, cacheWriteUnitsPerMillion: units, outputUnitsPerMillion: units,
  imageUnits: units.nullable(),
})
export const BillingAccountSchema = z.object({
  userId: z.string(), availableUnits: units, reservedUnits: units, status: z.enum(['active', 'frozen']),
  maxOperationUnits: units, priceVersionIds: z.array(z.string()),
})
export const BillingQuoteQuerySchema = z.object({
  scene: z.enum(['single_chat', 'group_chat', 'image_generation', 'image', 'companion_draft']),
  credentialSource: z.enum(['platform', 'byok']).default('platform'),
}).strict()
export const BillingQuoteResponseSchema = z.object({
  scene: BillingQuoteQuerySchema.shape.scene, credentialSource: z.enum(['platform', 'byok']), mode: BillingModeSchema,
  account: BillingAccountSchema, provider: z.string().nullable(), model: z.string().nullable(),
  priceVersionId: z.string().nullable(), pricingMode: z.enum(['usage', 'fixed']).nullable(),
  procurementStatus: z.enum(['confirmed', 'estimated']).nullable(), fixedChargeUnits: units.nullable(), reserveUnits: units,
  canProceed: z.boolean(),
  blockingReason: z.enum(['none', 'entitlement_required', 'platform_unavailable', 'price_unavailable', 'budget_unavailable', 'consent_required', 'limit_exceeded', 'insufficient_balance', 'account_frozen']),
  message: z.string(), pendingOperations: units,
})
export const BillingConsentRequestSchema = z.object({
  maxOperationUnits: units.max(1_000_000_000), priceVersionIds: z.array(z.string().min(1).max(100)).max(200),
}).strict()
export const BillingGrantSchema = z.object({
  source: z.enum(['manual', 'subscription']).default('manual'),
  subscriptionBindingId: z.string().nullable().default(null),
  periodStartAtMs: units.nullable().default(null),
  id: z.string(), userId: z.string(), kind: z.enum(['paid', 'promo']), units: units,
  availableUnits: units, reservedUnits: units, consumedUnits: units, cashAmountMicros: units,
  expiresAtMs: units.nullable(), createdAtMs: units, reason: z.string(),
})
export const CreateBillingGrantRequestSchema = z.object({
  userId: z.string().trim().min(1).max(100), kind: z.enum(['paid', 'promo']), units: positiveUnits.max(100_000_000),
  cashAmountMicros: units.max(1_000_000_000).multipleOf(10_000), expiresAtMs: units.nullable(),
  idempotencyKey: z.string().trim().min(1).max(200), reason: z.string().trim().min(1).max(500),
}).strict().refine((value) => value.kind === 'promo' ? value.cashAmountMicros === 0 : value.cashAmountMicros >= value.units * 10, {
  message: 'Paid grants require confirmed cash at the published 100 points/CNY rate; promotional grants have no cash revenue',
}).refine(value=>value.kind!=='paid'||value.expiresAtMs===null,{message:'Paid credits do not expire'})
export const BillingOperationSchema = z.object({
  subscriptionBindingId: z.string().nullable().default(null),
  id: z.string(), userId: z.string(), scene: BillingSceneSchema, provider: z.string(), model: z.string(),
  credentialSource: z.enum(['platform', 'byok']), mode: BillingModeSchema,
  status: z.enum(['reserved', 'running', 'reconciling', 'settled', 'released']),
  priceVersionId: z.string().nullable(), parentOperationId: z.string().nullable(),
  reservedUnits: units, chargedUnits: units, refundedUnits: units, maxCostMicros: units, knownCostMicros: units, internalCostBudgetMicros: units,
  maxInputTokens: units, maxOutputTokens: units, maxCalls: units,
  resultReference: z.string().nullable(), createdAtMs: units, updatedAtMs: units, reconcileAtMs: units,
  delivered: z.boolean(), replay: z.boolean(),
})
export const BillingLedgerEntrySchema = z.object({
  id: z.string(), userId: z.string(), grantId: z.string(), operationId: z.string().nullable(),
  kind: z.enum(['grant', 'reserve', 'settle', 'release', 'expire', 'refund']),
  availableDelta: z.number().int(), reservedDelta: z.number().int(), revenueMicros: z.number().int().safe(),
  reversalOf: z.string().nullable(),
  reason: z.string(), actorUserId: z.string().nullable(), createdAtMs: units,
})
export const BillingUsageEventSchema = z.object({
  callId: z.string(), operationId: z.string(), userId: z.string(), phase: z.string(), provider: z.string(), model: z.string(), reportedModel:z.string().nullable(),
  credentialSource: z.enum(['platform', 'byok']), attemptNo: units,
  status: z.enum(['pending', 'completed', 'unknown']), usageSource: z.enum(['provider', 'estimated', 'unknown']),
  inputTokens: units.nullable(), cacheReadTokens: units.nullable(), cacheWriteTokens: units.nullable(), outputTokens: units.nullable(),
  reasoningTokens: units.nullable(), imageCount: units.nullable(), costMicros: units.nullable(), chargeUnits: units.nullable(),
  reservedCostMicros: units, durationMs: units, success: z.boolean(), delivered: z.boolean(), billable: z.boolean(),
  providerRequestId: z.string().nullable(), createdAtMs: units,
  procurementStatus: z.enum(['confirmed', 'estimated']).nullable().default(null),
})
const page = { page: z.number().int().min(1), pageSize: z.number().int().min(1).max(100), total: units }
export const BillingPageQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(1_000_000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(24) })
export const BillingLedgerResponseSchema = z.object({ items: z.array(BillingLedgerEntrySchema), ...page })
export const BillingUsageResponseSchema = z.object({ items: z.array(BillingUsageEventSchema), ...page })
export const BillingOperationsResponseSchema = z.object({ items: z.array(BillingOperationSchema), ...page })
export const BillingOverviewResponseSchema = z.object({
  balances: z.object({ paidAvailableUnits: units, manualPromoAvailableUnits: units, subscriptionAvailableUnits: units }),
  mode: BillingModeSchema, account: BillingAccountSchema, grants: z.array(BillingGrantSchema),
  prices: z.array(BillingPriceVersionSchema), recentOperations: z.array(BillingOperationSchema),
})
export const BillingAdminOverviewResponseSchema = z.object({
  settings: BillingSettingsSchema,
  summary: z.object({ totalAccounts: units, availableUnits: units, reservedUnits: units, chargedUnits: units,
    paidCashMicros: units, recognizedRevenueMicros: units, knownCostMicros: units, unknownCostCalls: units,
    byokCalls: units, operations: units, reconciling: units }),
  accounts: z.array(BillingAccountSchema), prices: z.array(BillingPriceVersionSchema),
  models: z.array(z.object({ provider: z.string(), model: z.string(), credentialSource: z.enum(['platform', 'byok']),
    calls: units, inputTokens: units, outputTokens: units, cacheReadTokens: units, knownCostMicros: units, unknownCostCalls: units })),
  recentOperations: z.array(BillingOperationSchema),
})
export const ReconcileBillingOperationRequestSchema = z.object({ reason: z.string().trim().min(1).max(500), idempotencyKey:z.string().trim().min(1).max(200) }).strict()
export type ReconcileBillingOperationRequest = z.infer<typeof ReconcileBillingOperationRequestSchema>
export const RefundBillingOperationRequestSchema = z.object({
  reason: z.string().trim().min(1).max(500), idempotencyKey: z.string().trim().min(1).max(200),
}).strict()
export type RefundBillingOperationRequest = z.infer<typeof RefundBillingOperationRequestSchema>
export type BillingScene = z.infer<typeof BillingSceneSchema>
export type BillingMode = z.infer<typeof BillingModeSchema>
export type BillingSettings = z.infer<typeof BillingSettingsSchema>
export type UpdateBillingSettingsRequest = z.infer<typeof UpdateBillingSettingsRequestSchema>
export type CreateBillingPriceRequest = z.infer<typeof CreateBillingPriceRequestSchema>
export type BillingPriceVersion = z.infer<typeof BillingPriceVersionSchema>
export type BillingAccount = z.infer<typeof BillingAccountSchema>
export type BillingQuoteQuery = z.infer<typeof BillingQuoteQuerySchema>
export type BillingQuoteResponse = z.infer<typeof BillingQuoteResponseSchema>
export type BillingConsentRequest = z.infer<typeof BillingConsentRequestSchema>
export type BillingGrant = z.infer<typeof BillingGrantSchema>
export type CreateBillingGrantRequest = z.infer<typeof CreateBillingGrantRequestSchema>
export type BillingOperation = z.infer<typeof BillingOperationSchema>
export type BillingLedgerEntry = z.infer<typeof BillingLedgerEntrySchema>
export type BillingUsageEvent = z.infer<typeof BillingUsageEventSchema>
export type BillingLedgerResponse = z.infer<typeof BillingLedgerResponseSchema>
export type BillingUsageResponse = z.infer<typeof BillingUsageResponseSchema>
export type BillingOperationsResponse = z.infer<typeof BillingOperationsResponseSchema>
export type BillingOverviewResponse = z.infer<typeof BillingOverviewResponseSchema>
export type BillingAdminOverviewResponse = z.infer<typeof BillingAdminOverviewResponseSchema>
