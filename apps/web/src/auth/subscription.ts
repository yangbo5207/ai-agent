import type { SubscriptionOverviewResponse } from "@repo/contracts"
import { http } from "@/lib/http"

export function getSubscriptionOverview(signal?: AbortSignal) {
  return http.get<SubscriptionOverviewResponse>("/rpc/subscription/overview", { signal })
}
