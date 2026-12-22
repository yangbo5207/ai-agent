import type {
  HeraHavenImageRequest,
  HeraHavenImageResponse,
} from "@repo/contracts"
import { http } from "@/lib/http"
import { notifyBillingChanged } from "@/components/billing/billing-events"

export async function generateHeraHavenImage(input: HeraHavenImageRequest, signal: AbortSignal) {
  try {
    return await http.post<HeraHavenImageResponse, HeraHavenImageRequest>(
      "/rpc/image-generation/herahaven/generate",
      input,
      { signal, timeout: 190000 },
    )
  } finally {
    notifyBillingChanged()
  }
}
