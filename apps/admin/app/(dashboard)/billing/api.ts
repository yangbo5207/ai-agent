import type { BillingAdminOverviewResponse, BillingGrant, BillingLedgerResponse, BillingOperation, BillingOperationsResponse, BillingOverviewResponse, BillingPriceVersion, BillingSettings, BillingUsageResponse, CreateBillingGrantRequest, CreateBillingPriceRequest, UpdateBillingSettingsRequest } from '@repo/contracts'
import { http } from '@/lib/http'

export const billingApi = {
  overview: (signal?: AbortSignal) => http.get<BillingAdminOverviewResponse>('/rpc/billing/admin/overview', { signal }),
  user: (id: string, signal?: AbortSignal) => http.get<BillingOverviewResponse>(`/rpc/billing/admin/users/${encodeURIComponent(id)}/overview`, { signal }),
  ledger: (id: string, page: number, signal?: AbortSignal) => http.get<BillingLedgerResponse>(`/rpc/billing/admin/users/${encodeURIComponent(id)}/ledger`, { params: { page, pageSize: 24 }, signal }),
  usage: (id: string, page: number, signal?: AbortSignal) => http.get<BillingUsageResponse>(`/rpc/billing/admin/users/${encodeURIComponent(id)}/usage`, { params: { page, pageSize: 24 }, signal }),
  operations: (id: string, page: number, signal?: AbortSignal) => http.get<BillingOperationsResponse>(`/rpc/billing/admin/users/${encodeURIComponent(id)}/operations`, { params: { page, pageSize: 24 }, signal }),
  grant: (input: CreateBillingGrantRequest) => http.post<BillingGrant>('/rpc/billing/admin/grants', input, { headers: { 'Idempotency-Key': input.idempotencyKey } }),
  price: (input: CreateBillingPriceRequest) => http.post<BillingPriceVersion>('/rpc/billing/admin/prices', input),
  settings: (input: UpdateBillingSettingsRequest) => http.patch<BillingSettings>('/rpc/billing/admin/settings', input),
  refund: (id: string, input: { reason: string; idempotencyKey: string }) => http.post<BillingOperation>(`/rpc/billing/admin/operations/${encodeURIComponent(id)}/refund`, input, { headers: { 'Idempotency-Key': input.idempotencyKey } }),
  reconcile: (id: string, input: { reason: string; idempotencyKey: string }) => http.post<BillingOperation>(`/rpc/billing/admin/operations/${encodeURIComponent(id)}/reconcile`, input, { headers: { 'Idempotency-Key': input.idempotencyKey } }),
}
