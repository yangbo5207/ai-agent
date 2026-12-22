import { z } from 'zod'

const id = z.string().trim().min(1).max(100)
const stamp = z.number().int().nonnegative().safe()
const label = z.string().trim().min(1).max(100)
const tag = z.string().trim().max(80).regex(/^[a-zA-Z0-9_.:-]*$/)
export const GrowthAttributionSchema = z.object({
  anonymousId: z.string().min(8).max(100).regex(/^[a-zA-Z0-9_-]+$/),
  source: tag.default('direct'), medium: tag.default(''), campaign: tag.default(''), referral: tag.default(''),
}).strict()
export const GrowthScenarioSchema = z.object({ id, title: label, description: z.string().trim().max(400), prompt: z.string().trim().min(1).max(1000), agentId: id.nullable() }).strict()
export const GrowthCampaignSchema = z.object({
  id, title: label, description: z.string().trim().max(500), scenarioId: id.nullable(),
  startsAtMs: stamp, endsAtMs: stamp, enabled: z.boolean(),
}).strict().refine(value => value.endsAtMs > value.startsAtMs, '活动结束时间必须晚于开始时间。')
export const GrowthImageTemplateSchema = z.object({ id, title: label, prompt: z.string().trim().min(1).max(1500) }).strict()
export const GrowthConfigSchema = z.object({
  landingTitle: z.string().trim().min(1).max(120), landingDescription: z.string().trim().max(600),
  curatedCompanionIds: z.array(id).max(24), scenarios: z.array(GrowthScenarioSchema).max(24),
  campaigns: z.array(GrowthCampaignSchema).max(20), imageTemplates: z.array(GrowthImageTemplateSchema).max(24),
  trialEnabled: z.boolean(), trialPlanId: id.nullable(),
  trialMessageLimit: z.number().int().min(0).max(10000).default(20),
  trialImageLimit: z.number().int().min(0).max(100).default(1),
}).strict().superRefine((value, ctx) => {
  for (const field of ['curatedCompanionIds', 'scenarios', 'campaigns', 'imageTemplates'] as const) {
    const keys = value[field].map(item => typeof item === 'string' ? item : item.id)
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', path: [field], message: '标识不可重复。' })
  }
  if (value.trialEnabled && !value.trialPlanId) ctx.addIssue({ code: 'custom', path: ['trialPlanId'], message: '请先选择试用套餐。' })
  for (const campaign of value.campaigns) if (campaign.scenarioId && !value.scenarios.some(s => s.id === campaign.scenarioId)) ctx.addIssue({ code: 'custom', path: ['campaigns'], message: '活动需要关联有效场景。' })
})
export const GrowthConfigResponseSchema = z.object({ config: GrowthConfigSchema, updatedAtMs: stamp })
export const UpdateGrowthConfigRequestSchema = z.object({ config: GrowthConfigSchema, expectedUpdatedAtMs: stamp }).strict()
export const GrowthCompanionSchema = z.object({ id, name: z.string(), description: z.string(), openingMessage: z.string(), imageUrl: z.string().nullable() })
export const GrowthCatalogResponseSchema = z.object({
  landingTitle: z.string(), landingDescription: z.string(), companions: z.array(GrowthCompanionSchema),
  scenarios: z.array(GrowthScenarioSchema), campaigns: z.array(GrowthCampaignSchema), imageTemplates: z.array(GrowthImageTemplateSchema),
  trial: z.object({ planId: id, name: z.string(), includedCreditUnits: stamp, durationDays: z.number().int().positive(), maxAgents: stamp, messageLimit: stamp, imageLimit: stamp }).nullable(),
})
export const GrowthHomeResponseSchema = GrowthCatalogResponseSchema.extend({ trialEnrolled: z.boolean() })
export const GrowthPlanRequestSchema = z.object({
  id, userId: id, userName: z.string(), userEmail: z.string().nullable(), planId: id, planName: z.string(), planPrice: z.string(),
  note: z.string(), status: z.enum(['pending', 'approved', 'needs_info', 'rejected']), reviewNote: z.string().nullable(),
  createdAtMs: stamp, updatedAtMs: stamp, reviewedAtMs: stamp.nullable(),
  expectedBindingId: id.nullable(), expectedBindingStatus: z.enum(['active','expired','revoked']).nullable(),
  expectedPlanUpdatedAtMs: stamp,
})
export const GrowthPlanRequestsResponseSchema = z.object({ items: z.array(GrowthPlanRequestSchema) })
export const CreateGrowthPlanRequestSchema = z.object({ planId: id, note: z.string().trim().min(1).max(1000) }).strict()
export const ReviewGrowthPlanRequestSchema = z.object({ status: z.enum(['approved','needs_info','rejected']), note: z.string().trim().min(1).max(500), expectedUpdatedAtMs: stamp }).strict()
export const GrowthEventRequestSchema = z.object({
  eventId: z.string().uuid(), name: z.enum(['landing_view','signup_open','scenario_open','companion_open','pricing_view','plan_request_open','image_template_open','share_open']),
  attribution: GrowthAttributionSchema, targetId: id.optional(),
}).strict()
export const CreateGrowthShareRequestSchema = z.object({
  kind: z.enum(['companion','image']), companionId: id.optional(), operationId: id.optional(),
  title: z.string().trim().min(1).max(120), introduction: z.string().trim().max(600),
}).strict().refine(value => value.kind === 'companion' ? !!value.companionId && !value.operationId : !!value.operationId && !value.companionId, '请选择一项可分享的伙伴或图片。')
export const GrowthShareSchema = z.object({ id, kind: z.enum(['companion','image']), title: z.string(), introduction: z.string(), imageUrl: z.string().nullable(), companionId: id.nullable(), createdAtMs: stamp, revokedAtMs: stamp.nullable() })
export const GrowthSharesResponseSchema = z.object({ items: z.array(GrowthShareSchema) })
export const GrowthAnalyticsResponseSchema = z.object({
  generatedAtMs: stamp,
  funnel: z.object({ visitors: stamp, registrations: stamp, firstChats: stamp, threeRoundChats: stamp, firstImages: stamp, planRequests: stamp, approvals: stamp, trialEnrollments: stamp }),
  retention: z.object({ day1Eligible: stamp, day1Returned: stamp, day7Eligible: stamp, day7Returned: stamp }),
  channels: z.array(z.object({ source: z.string(), medium: z.string(), campaign: z.string(), visitors: stamp, registrations: stamp, firstChats: stamp, approvals: stamp })),
  averageApprovalMs: stamp.nullable(),
})
export type GrowthAttribution = z.infer<typeof GrowthAttributionSchema>
export type GrowthConfig = z.infer<typeof GrowthConfigSchema>
export type GrowthConfigResponse = z.infer<typeof GrowthConfigResponseSchema>
export type UpdateGrowthConfigRequest = z.infer<typeof UpdateGrowthConfigRequestSchema>
export type GrowthCatalogResponse = z.infer<typeof GrowthCatalogResponseSchema>
export type GrowthHomeResponse = z.infer<typeof GrowthHomeResponseSchema>
export type GrowthPlanRequest = z.infer<typeof GrowthPlanRequestSchema>
export type GrowthPlanRequestsResponse = z.infer<typeof GrowthPlanRequestsResponseSchema>
export type CreateGrowthPlanRequest = z.infer<typeof CreateGrowthPlanRequestSchema>
export type ReviewGrowthPlanRequest = z.infer<typeof ReviewGrowthPlanRequestSchema>
export type GrowthEventRequest = z.infer<typeof GrowthEventRequestSchema>
export type CreateGrowthShareRequest = z.infer<typeof CreateGrowthShareRequestSchema>
export type GrowthShare = z.infer<typeof GrowthShareSchema>
export type GrowthSharesResponse = z.infer<typeof GrowthSharesResponseSchema>
export type GrowthAnalyticsResponse = z.infer<typeof GrowthAnalyticsResponseSchema>
