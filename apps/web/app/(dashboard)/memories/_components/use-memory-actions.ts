"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient, type InfiniteData } from "@tanstack/react-query"
import type { AgentMemory, CreateAgentMemoryRequest, MyAgentMemoriesResponse, UpdateAgentMemoryRequest } from "@repo/contracts"
import { createMyAgentMemory, deleteMyAgentMemory, updateMyAgentMemory } from "@/auth/api"
import { memoryMatches, type MemoryFilters } from "./memory-model"

type Operation =
  | { kind: "create"; input: CreateAgentMemoryRequest }
  | { kind: "update"; memory: AgentMemory; input: UpdateAgentMemoryRequest; notice: string }
  | { kind: "delete"; memory: AgentMemory }

export function useMemoryActions(agentId: string) {
  const queryClient = useQueryClient()
  const lock = useRef(false)
  const mounted = useRef(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  async function run(operation: Operation) {
    if (lock.current) return false
    lock.current = true
    setBusy(true)
    setError(null)
    setNotice(null)
    const queryKey = ["agent-memories", agentId]
    try {
      await queryClient.cancelQueries({ queryKey })
      const updated = operation.kind === "create" ? await createMyAgentMemory(agentId, operation.input)
        : operation.kind === "update" ? await updateMyAgentMemory(agentId, operation.memory.id, operation.input)
        : (await deleteMyAgentMemory(agentId, operation.memory.id), null)
      await queryClient.cancelQueries({ queryKey })
      // Update existing cards immediately. A refetch supplies the server's
      // ordering, counts and page boundaries after the mutation.
      for (const query of queryClient.getQueryCache().findAll({ queryKey })) {
        const filters = query.queryKey[3] as MemoryFilters | undefined
        if (!filters || operation.kind === "create") continue
        queryClient.setQueryData<InfiniteData<MyAgentMemoriesResponse>>(query.queryKey, (current) => !current?.pages ? current : {
          ...current,
          pages: current.pages.map((page) => ({ ...page, items: page.items.flatMap((memory) => memory.id !== operation.memory.id ? [memory] : updated && memoryMatches(updated, filters) ? [updated] : []) })),
        })
      }
      await queryClient.invalidateQueries({ queryKey })
      if (mounted.current) setNotice(operation.kind === "create" ? "新的记忆已保存。" : operation.kind === "delete" ? "这条记忆已移除，原始聊天记录仍然保留。" : operation.notice)
      return mounted.current
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : "操作没有完成，请稍后重试。")
      return false
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return {
    busy, error, notice,
    clearFeedback() { setError(null); setNotice(null) },
    create: (input: CreateAgentMemoryRequest) => run({ kind: "create", input }),
    update: (memory: AgentMemory, input: UpdateAgentMemoryRequest, notice = "记忆已更新。") => run({ kind: "update", memory, input, notice }),
    remove: (memory: AgentMemory) => run({ kind: "delete", memory }),
  }
}
