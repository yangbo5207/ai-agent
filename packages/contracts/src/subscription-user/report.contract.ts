import { z } from 'zod'

const amount = z.number().int().nonnegative().safe()
export const SubscriptionReportResponseSchema = z.object({
  generatedAtMs: amount,
  items: z.array(z.object({
    planId: z.string().nullable(), planName: z.string(), activeBindings: amount,
    grantedUnits: amount, operations: amount, chargedUnits: amount, refundedUnits: amount,
    recognizedRevenueMicros: z.number().int().safe(), knownCostMicros: amount,
    unknownCostCalls: amount, estimatedCostCalls: amount,
  })),
})
export type SubscriptionReportResponse = z.infer<typeof SubscriptionReportResponseSchema>
