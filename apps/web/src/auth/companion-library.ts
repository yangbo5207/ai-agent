import type { CompanionLibraryItem, CompanionLibraryResponse, CompanionStartResponse, UpdateCompanionLibraryRequest } from "@repo/contracts"
import { http } from "@/lib/http"

const endpoint = "/rpc/agent/library"

export function getCompanionLibrary(signal?: AbortSignal) {
  return http.get<CompanionLibraryResponse>(endpoint, { signal })
}

export function updateCompanionLibrary(id: string, changes: UpdateCompanionLibraryRequest) {
  return http.patch<CompanionLibraryItem>(`${endpoint}/${encodeURIComponent(id)}`, changes)
}

export function startCompanionChat(id: string) {
  return http.post<CompanionStartResponse>(`${endpoint}/${encodeURIComponent(id)}/start`)
}
