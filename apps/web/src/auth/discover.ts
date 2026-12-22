import type { DiscoverAgentDetail, DiscoverFavoriteResponse, DiscoverListResponse, DiscoverSort, DiscoverStartResponse } from "@repo/contracts"
import { http } from "@/lib/http"

export type DiscoverFilters = { q?: string; sort?: DiscoverSort; favorites?: boolean; cursor?: string }

export function listDiscoverAgents(filters: DiscoverFilters, signal?: AbortSignal) {
  const query = new URLSearchParams()
  if (filters.q) query.set("q", filters.q)
  if (filters.sort) query.set("sort", filters.sort)
  if (filters.favorites) query.set("favorites", "true")
  if (filters.cursor) query.set("cursor", filters.cursor)
  return http.get<DiscoverListResponse>(`/rpc/agent/discover?${query}`, { signal })
}

export function getDiscoverAgent(id: string, signal?: AbortSignal) {
  return http.get<DiscoverAgentDetail>(`/rpc/agent/discover/${encodeURIComponent(id)}`, { signal })
}

export function setDiscoverFavorite(id: string, favorite: boolean) {
  return http.patch<DiscoverFavoriteResponse>(`/rpc/agent/discover/${encodeURIComponent(id)}/favorite`, { favorite })
}

export function startDiscoverChat(id: string) {
  return http.post<DiscoverStartResponse>(`/rpc/agent/discover/${encodeURIComponent(id)}/start`)
}
