import { z } from 'zod'

export const CompanionLibraryItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  headline: z.string().max(200),
  description: z.string().max(1200),
  imageKey: z.string().nullable(),
  visibility: z.enum(['private', 'public']),
  status: z.enum(['draft', 'published', 'archived']),
  sourceAgentId: z.string().nullable(),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  lastMessage: z.string().nullable(),
  lastMessageAtMs: z.number().int().nonnegative().nullable(),
  messageCount: z.number().int().nonnegative(),
  pinned: z.boolean(),
  archived: z.boolean(),
})

export const CompanionLibraryResponseSchema = z.object({
  items: z.array(CompanionLibraryItemSchema),
})

export const UpdateCompanionLibraryRequestSchema = z.object({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  visibility: z.enum(['private', 'public']).optional(),
}).strict().refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: '请选择要修改的伙伴设置',
})

export const UpdateCompanionLibraryResponseSchema = CompanionLibraryItemSchema

export const CompanionStartResponseSchema = z.object({
  agentId: z.string().min(1),
})

export type CompanionLibraryItem = z.infer<typeof CompanionLibraryItemSchema>
export type CompanionLibraryResponse = z.infer<typeof CompanionLibraryResponseSchema>
export type UpdateCompanionLibraryRequest = z.infer<typeof UpdateCompanionLibraryRequestSchema>
export type UpdateCompanionLibraryResponse = z.infer<typeof UpdateCompanionLibraryResponseSchema>
export type CompanionStartResponse = z.infer<typeof CompanionStartResponseSchema>
