import { z } from 'zod'
import { SubscriptionUserTargetSchema } from './lookup.contract'

export const AssignSubscriptionUserRequestSchema = SubscriptionUserTargetSchema.extend({
  planId: z.string().trim().min(1).max(100),
  expectedBindingId: z.string().trim().min(1).max(100).nullable(),
  expectedBindingStatus: z.enum(['active', 'expired', 'revoked']).nullable(),
  expectedPlanUpdatedAtMs: z.number().int().nonnegative().optional(),
  reason: z.string().trim().min(1).max(500),
  idempotencyKey: z.string().trim().min(8).max(160),
}).refine((value) => Boolean(value.userId) !== Boolean(value.email), '请仅提供用户 ID 或邮箱中的一项。')
  .refine((value) => (value.expectedBindingId === null) === (value.expectedBindingStatus === null), '当前订阅标识和状态必须同时提供。')

export const AssignSubscriptionUserResponseSchema = z.object({
  success: z.literal(true),
  userId: z.string(),
  planId: z.string(),
  changed: z.boolean(),
})

export type AssignSubscriptionUserRequest = z.infer<typeof AssignSubscriptionUserRequestSchema>
export type AssignSubscriptionUserResponse = z.infer<typeof AssignSubscriptionUserResponseSchema>
