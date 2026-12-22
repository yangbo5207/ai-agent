import type {
  ConversationContextResponse,
  ConversationKind,
  ConversationListResponse,
  ConversationSearchResponse,
  MarkConversationReadResponse,
  UpdateConversationRequest,
  UpdateConversationResponse,
  UploadMyAgentCompanionImageResponse,
} from "@repo/contracts"
import { http } from "@/lib/http"

const endpoint = "/rpc/chat/conversations"

function conversationPath(kind: ConversationKind, targetId: string) {
  return `${endpoint}/${kind}/${encodeURIComponent(targetId)}`
}

export function getConversationStates(signal?: AbortSignal) {
  return http.get<ConversationListResponse>(endpoint, { signal })
}

export function updateConversation(kind: ConversationKind, targetId: string, input: UpdateConversationRequest) {
  return http.patch<UpdateConversationResponse, UpdateConversationRequest>(conversationPath(kind, targetId), input)
}

export function markConversationRead(kind: ConversationKind, targetId: string, messageId: string) {
  return http.post<MarkConversationReadResponse>(`${conversationPath(kind, targetId)}/read`, { messageId })
}

export function uploadConversationImage(file: File) {
  const formData = new FormData()
  formData.set("file", file)
  return http.post<UploadMyAgentCompanionImageResponse, FormData>(`${endpoint}/image/upload`, formData)
}

export function searchConversationMessages(input: { q: string; kind?: ConversationKind; targetId?: string; cursor?: string }, signal?: AbortSignal) {
  const query = new URLSearchParams({ q: input.q })
  if (input.kind) query.set("kind", input.kind)
  if (input.targetId) query.set("targetId", input.targetId)
  if (input.cursor) query.set("cursor", input.cursor)
  return http.get<ConversationSearchResponse>(`${endpoint}/search?${query}`, { signal })
}

export function getConversationMessageContext(kind: ConversationKind, targetId: string, input: { messageId?: string; before?: string; after?: string }, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (input.messageId) query.set("messageId", input.messageId)
  if (input.before) query.set("before", input.before)
  if (input.after) query.set("after", input.after)
  return http.get<ConversationContextResponse>(`${conversationPath(kind, targetId)}/context?${query}`, { signal })
}
