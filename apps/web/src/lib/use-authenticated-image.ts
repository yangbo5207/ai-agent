"use client"

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import { http } from "@/lib/http"

const imageQueryPrefix = "authenticated-image"
const managedClients = new WeakSet<QueryClient>()

function manageImageUrls(queryClient: QueryClient) {
  if (managedClients.has(queryClient)) return
  managedClients.add(queryClient)

  // The account's query cache owns each URL, not any individual avatar. Keep
  // it alive across conversation changes and release it when the cache expires.
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "removed" || event.query.queryKey[0] !== imageQueryPrefix) return
    const src = event.query.state.data
    if (typeof src === "string") URL.revokeObjectURL(src)
  })
}

export function useAuthenticatedImage(imageUrl: string | null) {
  const queryClient = useQueryClient()
  const queryKey = [imageQueryPrefix, imageUrl] as const
  const image = useQuery({
    queryKey,
    enabled: Boolean(imageUrl),
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: 1,
    queryFn: async ({ signal }): Promise<string | null> => {
      if (!imageUrl) return null
      manageImageUrls(queryClient)

      // Avatar keys are immutable; uploading a replacement produces a new URL.
      // Even a broad query invalidation should reuse the existing decoded image.
      const cached = queryClient.getQueryData<string>(queryKey)
      if (cached) return cached

      const blob = await http.getRaw(imageUrl, { signal })
      signal.throwIfAborted()
      const src = URL.createObjectURL(blob)
      try {
        const preview = new Image()
        preview.src = src
        await preview.decode()
        signal.throwIfAborted()
        return src
      } catch (error) {
        URL.revokeObjectURL(src)
        throw error
      }
    },
  })

  return image.data ?? null
}
