import type { BillingConsentRequest, BillingLedgerResponse, BillingOperationsResponse, BillingOverviewResponse, BillingUsageResponse, HeraHavenImageResponse } from "@repo/contracts"
import { http } from "@/lib/http"

export const creditsApi = {
  overview: (signal?: AbortSignal) => http.get<BillingOverviewResponse>("/rpc/billing/overview", { signal }),
  consent: (input: BillingConsentRequest) => http.patch<BillingOverviewResponse>("/rpc/billing/consent", input),
  ledger: (page: number, signal?: AbortSignal) => http.get<BillingLedgerResponse>("/rpc/billing/ledger", { params: { page, pageSize: 24 }, signal }),
  usage: (page: number, signal?: AbortSignal) => http.get<BillingUsageResponse>("/rpc/billing/usage", { params: { page, pageSize: 24 }, signal }),
  operations: (page: number, signal?: AbortSignal) => http.get<BillingOperationsResponse>("/rpc/billing/operations", { params: { page, pageSize: 24 }, signal }),
  image: (id: string) => http.getRaw(`/rpc/image-generation/herahaven/operations/${encodeURIComponent(id)}/image`),
  recoverImage: (id: string, key: string) => http.post<HeraHavenImageResponse>(`/rpc/image-generation/herahaven/operations/${encodeURIComponent(id)}/recover`, undefined, { idempotencyKey: key }),
}
