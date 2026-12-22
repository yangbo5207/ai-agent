import { z } from 'zod'
import { AssignSubscriptionUserResponseSchema } from './assign.contract'

export const RevokeSubscriptionUserRequestSchema = z.object({
  userId: z.string().trim().min(1).max(100),
  expectedBindingId: z.string().trim().min(1).max(100),
  expectedBindingStatus: z.enum(['active', 'expired', 'revoked']),
  reason: z.string().trim().min(1).max(500),
  idempotencyKey: z.string().trim().min(8).max(160),
}).strict()
export const RenewSubscriptionUserRequestSchema = RevokeSubscriptionUserRequestSchema.extend({
  expectedPlanUpdatedAtMs: z.number().int().nonnegative().optional(),
})
export const RenewSubscriptionUserResponseSchema = AssignSubscriptionUserResponseSchema
export const RevokeSubscriptionUserResponseSchema = AssignSubscriptionUserResponseSchema
export type RenewSubscriptionUserRequest = z.infer<typeof RenewSubscriptionUserRequestSchema>
export type RevokeSubscriptionUserRequest = z.infer<typeof RevokeSubscriptionUserRequestSchema>
export type RenewSubscriptionUserResponse = z.infer<typeof RenewSubscriptionUserResponseSchema>
export type RevokeSubscriptionUserResponse = z.infer<typeof RevokeSubscriptionUserResponseSchema>
