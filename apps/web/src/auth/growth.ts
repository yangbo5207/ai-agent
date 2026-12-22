import type { GrowthCatalogResponse, GrowthHomeResponse, CreateGrowthShareRequest, GrowthShare, GrowthSharesResponse } from '@repo/contracts'
import { http } from '@/lib/http'
import { getWebClientEnv } from '@/env.client'

export const getGrowthCatalog = (signal?: AbortSignal) => http.get<GrowthCatalogResponse>('/public/growth/catalog', { signal, headers: { authorization: '' } })
export const getGrowthHome = (signal?: AbortSignal) => http.get<GrowthHomeResponse>('/rpc/growth/home', { signal })
export const createGrowthShare = (input: CreateGrowthShareRequest) => http.post<GrowthShare, CreateGrowthShareRequest>('/rpc/growth/shares', input)
export const listGrowthShares = () => http.get<GrowthSharesResponse>('/rpc/growth/shares')
export const revokeGrowthShare = (id: string) => http.delete<{ success: true }>(`/rpc/growth/shares/${encodeURIComponent(id)}`)
export const getGrowthShare = (id: string, signal?: AbortSignal) => http.get<GrowthShare>(`/public/growth/shares/${encodeURIComponent(id)}`, { signal, headers: { authorization: '' } })

// Catalog image paths are same-API public resources, never bearer-token URLs.
export function growthImageUrl(path: string | null) {
  if (!path) return undefined
  return new URL(path, getWebClientEnv().NEXT_PUBLIC_API_BASE_URL).href
}
