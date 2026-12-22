import { z } from 'zod'

export const UpdateUserProfileRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
}).strict()

export const UserProfileResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  avatarKey: z.string().nullable(),
  roles: z.array(z.string()),
  status: z.enum(['active', 'suspended', 'deleted']),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  lastLoginAtMs: z.number().int().nonnegative().nullable(),
})

export type UpdateUserProfileRequest = z.infer<typeof UpdateUserProfileRequestSchema>
export type UserProfileResponse = z.infer<typeof UserProfileResponseSchema>
