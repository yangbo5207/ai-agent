import { z } from 'zod'
import { SubscriptionAllowanceFields } from './list.contract'

export const SubscriptionPlanPriceSchema = z.string().trim().min(1).max(40)
  .regex(/^\d+(?:\.\d{1,2})?$/, '请输入非负金额，最多保留两位小数。')
  .refine((value) => Number.isSafeInteger(Math.round(Number(value) * 100)), '套餐金额超出支持范围。')

export const CreateSubscriptionPlanRequestSchema = z.object({
  code: z.string().trim().min(1).max(80),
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

export const CreateSubscriptionPlanResponseSchema = z.object({
  id: z.string(),
})

export type CreateSubscriptionPlanRequest = z.infer<typeof CreateSubscriptionPlanRequestSchema>
export type CreateSubscriptionPlanResponse = z.infer<typeof CreateSubscriptionPlanResponseSchema>
