import { z } from 'zod'

export const SubscriptionAllowanceFields = {
  includedCreditUnits: z.number().int().min(0).max(100_000_000).default(0),
  durationDays: z.number().int().min(1).max(36_500).nullable().default(null),
  grantIntervalDays: z.number().int().min(1).max(36_500).nullable().default(null),
  allowedModels: z.array(z.object({ provider: z.string().trim().min(1).max(80), model: z.string().trim().min(1).max(160) }).strict()).max(100).default([]),
}

export const SubscriptionPlanListItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.string(),
  billingPeriod: z.enum(['month', 'year', 'one_time']),
  maxAgents: z.number().int().nonnegative(),
  ...SubscriptionAllowanceFields,
  supportsGroupChat: z.boolean(),
  supportsMultiAgentLinkage: z.boolean(),
  supportsDiscoverSquare: z.boolean(),
  supportsAgentTimeEvolution: z.boolean(),
  status: z.enum(['active', 'disabled', 'deleted']),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  deletedAtMs: z.number().int().nonnegative().nullable(),
})

export const SubscriptionPlanListResponseSchema = z.object({
  items: z.array(SubscriptionPlanListItemSchema),
})

export type SubscriptionPlanListItem = z.infer<typeof SubscriptionPlanListItemSchema>
export type SubscriptionPlanListResponse = z.infer<typeof SubscriptionPlanListResponseSchema>
