import { z } from 'zod'
import { AgentGroupChatSchema } from './group-chat.contract'

export const ConversationKindSchema = z.enum(['agent', 'group'])

export const ConversationStateSchema = z.object({
  kind: ConversationKindSchema,
  targetId: z.string().min(1),
  pinned: z.boolean(),
  archived: z.boolean(),
  unreadCount: z.number().int().nonnegative(),
})

export const ConversationListResponseSchema = z.object({
  items: z.array(ConversationStateSchema),
})

export const UpdateConversationRequestSchema = z.object({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  title: z.string().trim().min(1).max(120).optional(),
  imageKey: z.string().trim().min(1).max(300).nullable().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: 'At least one conversation property is required',
})

export const UpdateConversationResponseSchema = z.object({
  state: ConversationStateSchema,
  groupChat: AgentGroupChatSchema.optional(),
})

export const MarkConversationReadRequestSchema = z.object({
  messageId: z.string().min(1).max(200),
})

export const MarkConversationReadResponseSchema = z.object({
  state: ConversationStateSchema,
})

export const ChatHistoryMessageSchema = z.object({
  id: z.string().min(1),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  createdAtMs: z.number().int().nonnegative(),
  senderName: z.string().nullable(),
  imageKey: z.string().nullable(),
})

export const ConversationSearchResultSchema = z.object({
  kind: ConversationKindSchema,
  targetId: z.string().min(1),
  conversationTitle: z.string(),
  messageId: z.string().min(1),
  senderName: z.string(),
  content: z.string(),
  createdAtMs: z.number().int().nonnegative(),
})

export const ConversationSearchResponseSchema = z.object({
  items: z.array(ConversationSearchResultSchema),
  nextCursor: z.string().nullable(),
})

export const ConversationContextResponseSchema = z.object({
  kind: ConversationKindSchema,
  targetId: z.string().min(1),
  conversationTitle: z.string(),
  messages: z.array(ChatHistoryMessageSchema),
  beforeCursor: z.string().nullable(),
  afterCursor: z.string().nullable(),
})

export type ConversationKind = z.infer<typeof ConversationKindSchema>
export type ConversationState = z.infer<typeof ConversationStateSchema>
export type ConversationListResponse = z.infer<typeof ConversationListResponseSchema>
export type UpdateConversationRequest = z.infer<typeof UpdateConversationRequestSchema>
export type UpdateConversationResponse = z.infer<typeof UpdateConversationResponseSchema>
export type MarkConversationReadRequest = z.infer<typeof MarkConversationReadRequestSchema>
export type MarkConversationReadResponse = z.infer<typeof MarkConversationReadResponseSchema>
export type ChatHistoryMessage = z.infer<typeof ChatHistoryMessageSchema>
export type ConversationSearchResult = z.infer<typeof ConversationSearchResultSchema>
export type ConversationSearchResponse = z.infer<typeof ConversationSearchResponseSchema>
export type ConversationContextResponse = z.infer<typeof ConversationContextResponseSchema>
