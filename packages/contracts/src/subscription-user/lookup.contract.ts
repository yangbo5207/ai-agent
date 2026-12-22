import { z } from 'zod'
import { SubscriptionBindingSchema } from '../subscription-plan/overview.contract'

export const SubscriptionUserTargetSchema = z.object({
  userId: z.string().trim().min(1).max(100).optional(),
  email: z.string().trim().max(254).email().transform((value) => value.toLowerCase()).optional(),
}).strict()

export const LookupSubscriptionUserQuerySchema = SubscriptionUserTargetSchema.refine(
  (value) => Boolean(value.userId) !== Boolean(value.email),
  '请仅提供用户 ID 或邮箱中的一项。',
)

export const LookupSubscriptionUserResponseSchema = z.object({
  user: z.object({
    id: z.string(), name: z.string(), email: z.string().email().nullable(),
    status: z.enum(['active', 'suspended', 'deleted']), isWebUser: z.boolean(),
  }),
  current: SubscriptionBindingSchema.nullable(),
})

export type LookupSubscriptionUserQuery = z.infer<typeof LookupSubscriptionUserQuerySchema>
export type LookupSubscriptionUserResponse = z.infer<typeof LookupSubscriptionUserResponseSchema>
