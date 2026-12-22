"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query"
import type { DiscoverAgent, DiscoverAgentDetail, DiscoverListResponse } from "@repo/contracts"
import { getMyAgentInbox } from "@/auth/api"
import { getConversationStates } from "@/auth/conversation-workspace"
import { setDiscoverFavorite, startDiscoverChat } from "@/auth/discover"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { saveInboxSelection } from "../../_components/inbox/inbox-selection"

export function useDiscoverActions() {
  const { profile } = useWebDashboardContext()
  const router = useRouter()
  const queryClient = useQueryClient()
  const mounted = useRef(true)
  const favoriteLock = useRef(false)
  const startLock = useRef(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const favorite = useMutation({
    mutationFn: ({ id, value }: { id: string; value: boolean }) => setDiscoverFavorite(id, value),
    async onMutate({ id }) {
      await Promise.allSettled([
        queryClient.cancelQueries({ queryKey: ["discover", "list", profile.id] }),
        queryClient.cancelQueries({ queryKey: ["discover", "detail", profile.id, id] }),
      ])
    },
    onSuccess(response) {
      const patch = { isFavorite: response.isFavorite, favoriteCount: response.favoriteCount }
      queryClient.setQueriesData<InfiniteData<DiscoverListResponse>>({ queryKey: ["discover", "list", profile.id] }, (current) => current ? {
        ...current,
        pages: current.pages.map((page) => ({ ...page, items: page.items.map((item) => item.id === response.agentId ? { ...item, ...patch } : item) })),
      } : current)
      queryClient.setQueryData<DiscoverAgentDetail>(["discover", "detail", profile.id, response.agentId], (current) => current ? { ...current, ...patch } : current)
      void queryClient.invalidateQueries({ queryKey: ["discover", "list", profile.id] })
    },
    onError(cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "收藏更新失败，请稍后重试。")
    },
    onSettled() { favoriteLock.current = false },
  })

  const start = useMutation({
    mutationFn: (id: string) => startDiscoverChat(id),
    async onSuccess(response) {
      const inboxKey = ["dashboard", "my-agent-inbox"] as const
      await Promise.allSettled([
        queryClient.cancelQueries({ queryKey: inboxKey }),
        queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
        queryClient.invalidateQueries({ queryKey: ["companion-library", profile.id] }),
      ])
      await queryClient.invalidateQueries({ queryKey: inboxKey, refetchType: "none" })
      if (!mounted.current) return
      try {
        const inbox = await queryClient.fetchQuery({ queryKey: inboxKey, queryFn: getMyAgentInbox, staleTime: 0 })
        if (!inbox.items.some((item) => item.id === response.agentId)) queryClient.removeQueries({ queryKey: inboxKey, exact: true })
      } catch {
        queryClient.removeQueries({ queryKey: inboxKey, exact: true })
      }
      const statesKey = ["conversation-states", profile.id] as const
      try {
        await queryClient.fetchQuery({ queryKey: statesKey, queryFn: ({ signal }) => getConversationStates(signal), staleTime: 0 })
      } catch {
        queryClient.removeQueries({ queryKey: statesKey, exact: true })
      }
      if (!mounted.current) return
      saveInboxSelection(profile.id, { conversationId: `agent:${response.agentId}`, filter: "all", archived: false })
      router.push("/")
    },
    onError(cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "暂时无法开始聊天，请稍后重试。")
    },
    onSettled() { startLock.current = false },
  })

  return {
    error,
    clearError: () => setError(null),
    pendingFavoriteId: favorite.isPending ? favorite.variables?.id ?? null : null,
    startingId: start.isPending ? start.variables ?? null : null,
    toggleFavorite(agent: DiscoverAgent) {
      if (favoriteLock.current || startLock.current) return
      favoriteLock.current = true
      setError(null)
      favorite.mutate({ id: agent.id, value: !agent.isFavorite })
    },
    startChat(agent: DiscoverAgent) {
      if (startLock.current || favoriteLock.current) return
      startLock.current = true
      setError(null)
      start.mutate(agent.id)
    },
  }
}
