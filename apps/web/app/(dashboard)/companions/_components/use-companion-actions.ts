"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { CompanionLibraryItem, CompanionLibraryResponse, UpdateCompanionLibraryRequest } from "@repo/contracts"
import { getMyAgentInbox } from "@/auth/api"
import { startCompanionChat, updateCompanionLibrary } from "@/auth/companion-library"
import { getConversationStates } from "@/auth/conversation-workspace"
import { saveInboxSelection } from "../../_components/inbox/inbox-selection"

type CompanionOperation =
  | { kind: "start"; agent: CompanionLibraryItem }
  | { kind: "update"; agent: CompanionLibraryItem; changes: UpdateCompanionLibraryRequest; message: string }

export function useCompanionActions(userId: string) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const mounted = useRef(true)
  const locked = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const mutation = useMutation({
    async mutationFn(operation: CompanionOperation) {
      if (operation.kind === "start") return { kind: "start" as const, response: await startCompanionChat(operation.agent.id) }
      return { kind: "update" as const, agent: await updateCompanionLibrary(operation.agent.id, operation.changes) }
    },
    retry: false,
    onMutate: () => Promise.allSettled([
      queryClient.cancelQueries({ queryKey: ["companion-library", userId] }),
      queryClient.cancelQueries({ queryKey: ["conversation-states", userId] }),
    ]),
    async onSuccess(result, operation) {
      if (result.kind === "update") {
        queryClient.setQueryData<CompanionLibraryResponse>(["companion-library", userId], (current) => current ? {
          ...current, items: current.items.map((agent) => agent.id === result.agent.id ? result.agent : agent),
        } : current)
      }
      const inboxKey = ["dashboard", "my-agent-inbox"] as const
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["companion-library", userId] }),
        queryClient.invalidateQueries({ queryKey: ["conversation-states", userId] }),
        queryClient.invalidateQueries({ queryKey: ["my-agent-detail", operation.agent.id] }),
        queryClient.invalidateQueries({ queryKey: ["agent-conversation", operation.agent.id] }),
        queryClient.invalidateQueries({ queryKey: ["discover"] }),
        queryClient.cancelQueries({ queryKey: inboxKey }),
      ])
      await queryClient.invalidateQueries({ queryKey: inboxKey, refetchType: "none" })
      if (!mounted.current) return
      if (result.kind === "update") {
        if (operation.kind === "update") setNotice(operation.message)
        return
      }

      // The homepage must see the restored companion and archive state before
      // selecting it, otherwise its fallback can select an older conversation.
      const agentId = result.response.agentId
      const statesKey = ["conversation-states", userId] as const
      await Promise.allSettled([
        queryClient.fetchQuery({ queryKey: inboxKey, queryFn: getMyAgentInbox, staleTime: 0 })
          .then((inbox) => { if (!inbox.items.some((item) => item.id === agentId)) queryClient.removeQueries({ queryKey: inboxKey, exact: true }) })
          .catch(() => { queryClient.removeQueries({ queryKey: inboxKey, exact: true }) }),
        queryClient.fetchQuery({ queryKey: statesKey, queryFn: ({ signal }) => getConversationStates(signal), staleTime: 0 })
          .catch(() => { queryClient.removeQueries({ queryKey: statesKey, exact: true }) }),
      ])
      if (!mounted.current) return
      saveInboxSelection(userId, { conversationId: `agent:${agentId}`, filter: "all", archived: false })
      router.push("/")
    },
    onError(cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "操作没有完成，请稍后再试。")
    },
    onSettled() { locked.current = false },
  })

  async function run(operation: CompanionOperation) {
    if (locked.current) return false
    locked.current = true
    setError(null)
    setNotice(null)
    try { await mutation.mutateAsync(operation); return true } catch { return false }
  }

  return {
    error,
    notice,
    busy: mutation.isPending,
    pendingId: mutation.isPending ? mutation.variables?.agent.id ?? null : null,
    clearFeedback() { setError(null); setNotice(null) },
    start: (agent: CompanionLibraryItem) => run({ kind: "start", agent }),
    update: (agent: CompanionLibraryItem, changes: UpdateCompanionLibraryRequest, message: string) => run({ kind: "update", agent, changes, message }),
  }
}
