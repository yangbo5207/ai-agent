import type {
  AssignSubscriptionUserRequest,
  AssignSubscriptionUserResponse,
  LookupSubscriptionUserResponse,
  RenewSubscriptionUserRequest,
  RenewSubscriptionUserResponse,
  RevokeSubscriptionUserRequest,
  RevokeSubscriptionUserResponse,
  SubscriptionUserListResponse,
} from '@repo/contracts'
import { http } from '@/lib/http'

type GetPageInput = {
  page: number
  pageSize: number
}

export function getSubscriptionUsersForPage({ page, pageSize }: GetPageInput, signal?: AbortSignal) {
  return http.get<SubscriptionUserListResponse>('/rpc/subscription/user/list', { params: { page, pageSize }, signal })
}

export function lookupSubscriptionUser(input: { userId: string } | { email: string }, signal?: AbortSignal) {
  return http.get<LookupSubscriptionUserResponse>('/rpc/subscription/user/lookup', { params: input, signal })
}

export function assignSubscriptionUser(input: AssignSubscriptionUserRequest) {
  return http.post<AssignSubscriptionUserResponse, AssignSubscriptionUserRequest>('/rpc/subscription/user/assign', input)
}

export function renewSubscriptionUser(input: RenewSubscriptionUserRequest) {
  return http.post<RenewSubscriptionUserResponse, RenewSubscriptionUserRequest>('/rpc/subscription/user/renew', input)
}

export function revokeSubscriptionUser(input: RevokeSubscriptionUserRequest) {
  return http.post<RevokeSubscriptionUserResponse, RevokeSubscriptionUserRequest>('/rpc/subscription/user/revoke', input)
}
