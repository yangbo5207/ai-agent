import { z } from 'zod'
import { SubscriptionPlanListItemSchema } from './list.contract'

export const SubscriptionPlanOverviewItemSchema = SubscriptionPlanListItemSchema.pick({
  id: true,
  code: true,
  name: true,
  description: true,
  price: true,
  billingPeriod: true,
  maxAgents: true,
  includedCreditUnits: true,
  durationDays: true,
  grantIntervalDays: true,
  allowedModels: true,
  supportsGroupChat: true,
  supportsMultiAgentLinkage: true,
  supportsDiscoverSquare: true,
  supportsAgentTimeEvolution: true,
  status: true,
})

export const SubscriptionBindingSchema = z.object({
  bindingId: z.string(),
  plan: SubscriptionPlanOverviewItemSchema,
  assignedAtMs: z.number().int().nonnegative(),
  expiresAtMs: z.number().int().nonnegative().nullable(),
  creditStartAtMs: z.number().int().nonnegative().nullable(),
  nextGrantAtMs: z.number().int().nonnegative().nullable(),
  status: z.enum(['active', 'expired', 'revoked']),
})

export const SubscriptionOverviewResponseSchema = z.object({
  plans: z.array(SubscriptionPlanOverviewItemSchema),
  current: SubscriptionBindingSchema.nullable(),
  effective: SubscriptionBindingSchema.nullable(),
  agentCount: z.number().int().nonnegative(),
})

export type SubscriptionBinding = z.infer<typeof SubscriptionBindingSchema>

export type SubscriptionPlanOverviewItem = z.infer<typeof SubscriptionPlanOverviewItemSchema>
export type SubscriptionOverviewResponse = z.infer<typeof SubscriptionOverviewResponseSchema>
