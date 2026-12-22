import { z } from 'zod'

export const EnableSubscriptionPlanRequestSchema = z.object({
  planId: z.string().trim().min(1).max(100),
}).strict()

export type EnableSubscriptionPlanRequest = z.infer<typeof EnableSubscriptionPlanRequestSchema>
