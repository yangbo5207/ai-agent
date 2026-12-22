import { z } from 'zod'
import { SubscriptionPlanPriceSchema } from './create.contract'
import { SubscriptionAllowanceFields } from './list.contract'

export const UpdateSubscriptionPlanRequestSchema = z.object({
  planId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().default(''),
  price: SubscriptionPlanPriceSchema,
  billingPeriod: z.enum(['month', 'year', 'one_time']),
  maxAgents: z.number().int().nonnegative(),
  ...SubscriptionAllowanceFields,
  supportsGroupChat: z.boolean(),
  supportsMultiAgentLinkage: z.boolean(),
  supportsDiscoverSquare: z.boolean(),
  supportsAgentTimeEvolution: z.boolean(),
})

export type UpdateSubscriptionPlanRequest = z.infer<typeof UpdateSubscriptionPlanRequestSchema>
