import type { GrowthAnalyticsResponse, GrowthConfigResponse, GrowthPlanRequest, GrowthPlanRequestsResponse, IssueRecoveryTokenRequest, IssueRecoveryTokenResponse, RecoveryRequestsResponse, RejectRecoveryRequest, RejectRecoveryResponse, ReviewGrowthPlanRequest, UpdateGrowthConfigRequest } from '@repo/contracts'
import { http } from '@/lib/http'

export const growthApi = {
  config: (signal?: AbortSignal) => http.get<GrowthConfigResponse>('/rpc/growth/admin/config', { signal }),
  saveConfig: (input: UpdateGrowthConfigRequest) => http.patch<GrowthConfigResponse>('/rpc/growth/admin/config', input),
  requests: (signal?: AbortSignal) => http.get<GrowthPlanRequestsResponse>('/rpc/growth/admin/plan-requests', { signal }),
  review: (id: string, input: ReviewGrowthPlanRequest) => http.post<GrowthPlanRequest>(`/rpc/growth/admin/plan-requests/${encodeURIComponent(id)}/review`, input),
  analytics: (signal?: AbortSignal) => http.get<GrowthAnalyticsResponse>('/rpc/growth/admin/analytics', { signal }),
  recoveryRequests: (page: number, signal?: AbortSignal) => http.get<RecoveryRequestsResponse>(`/auth/web/recovery/admin/requests?page=${page}&pageSize=20`, { signal }),
  issueRecovery: (id: string, input: IssueRecoveryTokenRequest) => http.post<IssueRecoveryTokenResponse>(`/auth/web/recovery/admin/requests/${encodeURIComponent(id)}/issue`, input),
  rejectRecovery: (id: string, input: RejectRecoveryRequest) => http.post<RejectRecoveryResponse>(`/auth/web/recovery/admin/requests/${encodeURIComponent(id)}/reject`, input),
}
