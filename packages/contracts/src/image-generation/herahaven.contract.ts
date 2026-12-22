import { z } from 'zod'

export const HeraHavenImageRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(10000),
}).strict()

export const HeraHavenImageResponseSchema = z.object({
  image: z.string().min(1),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  messageId: z.string().min(1),
  modelId: z.string().uuid(),
  durationMs: z.number().int().nonnegative(),
  operationId: z.string().optional(),
})

export type HeraHavenImageRequest = z.infer<typeof HeraHavenImageRequestSchema>
export type HeraHavenImageResponse = z.infer<typeof HeraHavenImageResponseSchema>
