import type {
  AgentCareEventsResponse,
  AgentCarePlanResponse,
  AgentConversationMessagesResponse,
  AgentConversationResponse,
  AddAgentGroupChatMembersRequest,
  AddAgentGroupChatMembersResponse,
  AvatarUploadResponse,
  CreateMyAgentCompanionRequest,
  CreateMyAgentCompanionResponse,
  CreateAgentGroupChatRequest,
  CreateAgentGroupChatResponse,
  GenerateAgentCareEventRequest,
  GenerateAgentCareEventResponse,
  GenerateMyAgentCompanionDraftRequest,
  GenerateMyAgentCompanionDraftResponse,
  AgentGroupChatDetailResponse,
  AgentGroupChatListResponse,
  AgentGroupChatMessagesResponse,
  MyAgentMemoriesResponse,
  MyAgentMemoriesQuery,
  CreateAgentMemoryRequest,
  CreateAgentMemoryResponse,
  MyAgentCompanionDetailResponse,
  MyAgentInboxResponse,
  SendAgentGroupChatMessageRequest,
  SendAgentGroupChatMessageResponse,
  UpdateAgentMemoryRequest,
  UpdateAgentMemoryResponse,
  UpsertAgentCarePlanRequest,
  UpdateMyAgentCompanionRequest,
  UpdateMyAgentCompanionResponse,
  UploadMyAgentCompanionImageResponse,
  UserProfileResponse,
  UpdateUserProfileRequest,
  MyAgentSummaryResponse,
  LlmTestConnectionRequest,
  LlmTestConnectionResponse,
  SubmitAgentMessageFeedbackRequest,
  SubmitAgentMessageFeedbackResponse,
  CompanionSkillBindingTarget,
  CompanionSkillCatalogResponse,
  CompanionSkillEvaluationSummary,
  CompanionSkillRunListResponse,
  CompanionSkillSessionListResponse,
  CancelCompanionSkillSessionResponse,
  CancelCompanionSkillBackgroundJobResponse,
  CompanionSkillBackgroundJobListResponse,
  CompanionSkillPermissionGrantListResponse,
  CreateCompanionSkillBackgroundJobRequest,
  CreateCompanionSkillBackgroundJobResponse,
  UpdateCompanionSkillBindingRequest,
  UpdateCompanionSkillBindingResponse,
  UpdateCompanionSkillPermissionGrantRequest,
  UpdateCompanionSkillPermissionGrantResponse,
  WebGithubAuthUrlResponse,
  WebGithubTicketLoginRequest,
  WebGithubTicketLoginResponse,
  WebLogoutRequest,
  WebPasswordLoginRequest,
  WebPasswordLoginResponse,
  WebTokenRefreshRequest,
  WebTokenRefreshResponse,
} from '@repo/contracts'
import { http } from '@/lib/http'

export function loginWithWebPassword(input: WebPasswordLoginRequest) {
  return http.post<WebPasswordLoginResponse, WebPasswordLoginRequest>('/auth/web/password/login', input)
}

export function getWebGithubAuthUrl() {
  return http.get<WebGithubAuthUrlResponse>('/auth/web/github/authorize',{headers:{Authorization:''}})
}

export function loginWithWebGithubTicket(input: WebGithubTicketLoginRequest) {
  return http.post<WebGithubTicketLoginResponse, WebGithubTicketLoginRequest>('/auth/web/github/ticket/login', input,{headers:{Authorization:''}})
}

export function refreshWebSession(input: WebTokenRefreshRequest) {
  return http.post<WebTokenRefreshResponse, WebTokenRefreshRequest>('/auth/web/token/refresh', input)
}

export function logoutWebSession(input: WebLogoutRequest) {
  return http.post<{ success: true }, WebLogoutRequest>('/auth/web/logout', input)
}

export function getWebUserProfile(accessToken?: string) {
  return http.get<UserProfileResponse>('/rpc/user/profile', accessToken ? {
    headers: {
      authorization: `Bearer ${accessToken}`,
    },
  } : undefined)
}

export function uploadWebUserAvatar(file: File) {
  const formData = new FormData()
  formData.set('file', file)

  return http.post<AvatarUploadResponse, FormData>('/rpc/user/profile/avatar', formData)
}

export function updateWebUserProfile(input: UpdateUserProfileRequest) {
  return http.patch<UserProfileResponse, UpdateUserProfileRequest>('/rpc/user/profile', input)
}

export function getMyAgentSummary() {
  return http.get<MyAgentSummaryResponse>('/rpc/agent/my/summary')
}

export function testLlmConnection(input: LlmTestConnectionRequest, signal?: AbortSignal) {
  return http.post<LlmTestConnectionResponse, LlmTestConnectionRequest>('/rpc/llm/test-connection', input, { signal })
}

export function getCompanionSkillCatalog(target: CompanionSkillBindingTarget, signal?: AbortSignal) {
  const search = new URLSearchParams({ scopeType: target.scopeType })

  if (target.scopeId) {
    search.set('scopeId', target.scopeId)
  }

  return http.get<CompanionSkillCatalogResponse>(`/rpc/skills/catalog?${search.toString()}`, { signal })
}

export function updateCompanionSkillBinding(input: UpdateCompanionSkillBindingRequest) {
  return http.patch<UpdateCompanionSkillBindingResponse, UpdateCompanionSkillBindingRequest>(
    '/rpc/skills/binding',
    input,
  )
}

export function getCompanionSkillRuns(limit = 30, signal?: AbortSignal) {
  return http.get<CompanionSkillRunListResponse>(`/rpc/skills/runs?limit=${limit}`, { signal })
}

export function getCompanionSkillEvaluationSummary() {
  return http.get<CompanionSkillEvaluationSummary>('/rpc/skills/evaluations/summary')
}

export function getCompanionSkillSessions(activeOnly = true, limit = 20, signal?: AbortSignal) {
  return http.get<CompanionSkillSessionListResponse>(
    `/rpc/skills/sessions?activeOnly=${activeOnly ? 'true' : 'false'}&limit=${limit}`,
    { signal },
  )
}

export function cancelCompanionSkillSession(sessionId: string) {
  return http.post<CancelCompanionSkillSessionResponse>(
    `/rpc/skills/sessions/${encodeURIComponent(sessionId)}/cancel`,
  )
}

export function getCompanionSkillPermissionGrants(signal?: AbortSignal) {
  return http.get<CompanionSkillPermissionGrantListResponse>('/rpc/skills/permissions', { signal })
}

export function updateCompanionSkillPermissionGrant(input: UpdateCompanionSkillPermissionGrantRequest) {
  return http.patch<UpdateCompanionSkillPermissionGrantResponse, UpdateCompanionSkillPermissionGrantRequest>(
    '/rpc/skills/permissions',
    input,
  )
}

export function getCompanionSkillBackgroundJobs(limit = 20, signal?: AbortSignal) {
  return http.get<CompanionSkillBackgroundJobListResponse>(`/rpc/skills/background-jobs?limit=${limit}`, { signal })
}

export function createCompanionSkillBackgroundJob(input: CreateCompanionSkillBackgroundJobRequest) {
  return http.post<CreateCompanionSkillBackgroundJobResponse, CreateCompanionSkillBackgroundJobRequest>(
    '/rpc/skills/background-jobs',
    input,
  )
}

export function cancelCompanionSkillBackgroundJob(jobId: string) {
  return http.post<CancelCompanionSkillBackgroundJobResponse>(
    `/rpc/skills/background-jobs/${encodeURIComponent(jobId)}/cancel`,
  )
}

export function getMyAgentInbox() {
  return http.get<MyAgentInboxResponse>('/rpc/agent/my/inbox')
}

export function getAgentConversation(agentId: string) {
  return http.get<AgentConversationResponse>(`/rpc/chat/inbox/${agentId}/conversation`)
}

export function getAgentConversationMessages(agentId: string, cursor: string) {
  return http.get<AgentConversationMessagesResponse>(`/rpc/chat/inbox/${agentId}/messages?cursor=${encodeURIComponent(cursor)}`)
}

export function submitAgentMessageFeedback(
  agentId: string,
  messageId: string,
  input: SubmitAgentMessageFeedbackRequest,
) {
  return http.post<SubmitAgentMessageFeedbackResponse, SubmitAgentMessageFeedbackRequest>(
    `/rpc/chat/inbox/${agentId}/messages/${messageId}/feedback`,
    input,
  )
}

export function getAgentGroupChats() {
  return http.get<AgentGroupChatListResponse>('/rpc/chat/group')
}

export function createAgentGroupChat(input: CreateAgentGroupChatRequest) {
  return http.post<CreateAgentGroupChatResponse, CreateAgentGroupChatRequest>('/rpc/chat/group', input)
}

export function getAgentGroupChatDetail(groupChatId: string) {
  return http.get<AgentGroupChatDetailResponse>(`/rpc/chat/group/${groupChatId}`)
}

export function getAgentGroupChatMessages(groupChatId: string, cursor: string) {
  return http.get<AgentGroupChatMessagesResponse>(`/rpc/chat/group/${groupChatId}/messages?cursor=${encodeURIComponent(cursor)}`)
}

export function addAgentGroupChatMembers(groupChatId: string, input: AddAgentGroupChatMembersRequest) {
  return http.post<AddAgentGroupChatMembersResponse, AddAgentGroupChatMembersRequest>(
    `/rpc/chat/group/${groupChatId}/members`,
    input,
  )
}

export function removeAgentGroupChatMember(groupChatId: string, memberId: string) {
  return http.delete<{ success: true }>(`/rpc/chat/group/${groupChatId}/members/${memberId}`)
}

export function sendAgentGroupChatMessage(input: SendAgentGroupChatMessageRequest) {
  return http.post<SendAgentGroupChatMessageResponse, SendAgentGroupChatMessageRequest>('/rpc/chat/group/send', input, { headers: { 'Idempotency-Key': crypto.randomUUID() } })
}

export function createMyAgentCompanion(input: CreateMyAgentCompanionRequest) {
  return http.post<CreateMyAgentCompanionResponse, CreateMyAgentCompanionRequest>('/rpc/agent/my/create', input)
}

export function generateMyAgentCompanionDraft(input: GenerateMyAgentCompanionDraftRequest) {
  return http.post<GenerateMyAgentCompanionDraftResponse, GenerateMyAgentCompanionDraftRequest>(
    '/rpc/agent/my/generate-draft',
    input,
  )
}

export function getMyAgentCompanionDetail(agentId: string) {
  return http.get<MyAgentCompanionDetailResponse>(`/rpc/agent/my/${agentId}`)
}

export function getMyAgentMemories(agentId: string, query: Partial<MyAgentMemoriesQuery> = {}, signal?: AbortSignal) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value))
  }
  const suffix = search.size ? `?${search.toString()}` : ''
  return http.get<MyAgentMemoriesResponse>(`/rpc/agent/my/${encodeURIComponent(agentId)}/memories${suffix}`, { signal })
}

export function createMyAgentMemory(agentId: string, input: CreateAgentMemoryRequest) {
  return http.post<CreateAgentMemoryResponse, CreateAgentMemoryRequest>(
    `/rpc/agent/my/${encodeURIComponent(agentId)}/memories`, input,
  )
}

export function getAgentCarePlan(agentId: string) {
  return http.get<AgentCarePlanResponse>(`/rpc/agent/my/${agentId}/care-plan`)
}

export function updateAgentCarePlan(agentId: string, input: UpsertAgentCarePlanRequest) {
  return http.patch<AgentCarePlanResponse, UpsertAgentCarePlanRequest>(`/rpc/agent/my/${agentId}/care-plan`, input)
}

export function getAgentCareEvents(agentId: string) {
  return http.get<AgentCareEventsResponse>(`/rpc/agent/my/${agentId}/care-events`)
}

export function generateAgentCareEvent(agentId: string, input: GenerateAgentCareEventRequest) {
  return http.post<GenerateAgentCareEventResponse, GenerateAgentCareEventRequest>(
    `/rpc/agent/my/${agentId}/care-events/generate`,
    input,
  )
}

export function updateMyAgentMemory(agentId: string, memoryId: string, input: UpdateAgentMemoryRequest) {
  return http.patch<UpdateAgentMemoryResponse, UpdateAgentMemoryRequest>(`/rpc/agent/my/${encodeURIComponent(agentId)}/memories/${encodeURIComponent(memoryId)}`, input)
}

export function deleteMyAgentMemory(agentId: string, memoryId: string) {
  return http.delete<{ success: true }>(`/rpc/agent/my/${encodeURIComponent(agentId)}/memories/${encodeURIComponent(memoryId)}`)
}

export function updateMyAgentCompanion(agentId: string, input: UpdateMyAgentCompanionRequest) {
  return http.patch<UpdateMyAgentCompanionResponse, UpdateMyAgentCompanionRequest>(`/rpc/agent/my/${agentId}`, input)
}

export function uploadMyAgentCompanionImage(file: File) {
  const formData = new FormData()
  formData.set('file', file)

  return http.post<UploadMyAgentCompanionImageResponse, FormData>('/rpc/agent/my/image/upload', formData)
}
