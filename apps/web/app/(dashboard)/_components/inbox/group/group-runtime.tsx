"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AssistantRuntimeProvider, useExternalStoreRuntime, type AssistantRuntime, type ThreadMessageLike } from "@assistant-ui/react"
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { AgentGroupChat, AgentGroupChatDetailResponse, AgentGroupChatListResponse, AgentGroupChatMessage } from "@repo/contracts"
import { getAgentGroupChatDetail, getAgentGroupChatMessages, sendAgentGroupChatMessage } from "@/auth/api"
import { readLocalLlmConfigStore } from "@/auth/local-llm-config"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { notifyBillingChanged } from "@/components/billing/billing-events"
import { useConversationDraft, useConversationReading } from "../conversation-continuity"
import { formatChatError } from "../inbox-history"
import { useChatBilling } from "../use-chat-billing"
import { GroupChatContext } from "./group-context"

type GroupRequestState = { sendError: string | null; syncError: string | null }
const initialRequestState: GroupRequestState = { sendError: null, syncError: null }

function mergeMessages(current: AgentGroupChatMessage[], incoming: AgentGroupChatMessage[]) {
  const messages = new Map(current.map((message) => [message.id, message]))
  for (const message of incoming) messages.set(message.id, message)
  return [...messages.values()].sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id))
}

function convertMessage(message: AgentGroupChatMessage): ThreadMessageLike {
  return {
    id: message.id,
    role: message.senderType === "user" ? "user" : "assistant",
    createdAt: new Date(message.createdAtMs),
    content: [{ type: "text", text: message.content }],
    ...(message.senderType !== "user" && message.status === "failed" ? { status: { type: "incomplete" as const, reason: "error" as const } } : {}),
  }
}

export function GroupRuntime({ groupChat, children }: { groupChat: AgentGroupChat; children: ReactNode }) {
  const { profile, session } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const groupId = groupChat.id
  const detailKey = useMemo(() => ["agent-group-chat", groupId] as const, [groupId])
  const requestStateKey = useMemo(() => ["agent-group-chat-request", groupId] as const, [groupId])
  const billingOperationKey = useMemo(() => ["conversation-billing-operation", profile.id, session.sessionId, "group", groupId] as const, [groupId, profile.id, session.sessionId])
  const billingOperationId = useQuery({ queryKey: billingOperationKey, queryFn: (): string | null => null, enabled: false, initialData: null }).data
  const pendingCount = useIsMutating({ mutationKey: ["send-agent-group-chat", groupId], exact: true })
  const billing = useChatBilling("group_chat", pendingCount > 0)
  const detailQuery = useQuery({ queryKey: detailKey, queryFn: () => getAgentGroupChatDetail(groupId), enabled: pendingCount === 0, refetchInterval: 15_000, refetchIntervalInBackground: false })
  const requestStateQuery = useQuery({ queryKey: requestStateKey, queryFn: () => initialRequestState, enabled: false, initialData: initialRequestState })
  const [messages, setMessages] = useState<AgentGroupChatMessage[]>(() => detailQuery.data?.messages ?? [])
  const messagesRef = useRef(messages)
  const [optimisticMessage, setOptimisticMessage] = useState<AgentGroupChatMessage | null>(null)
  const [nextCursor, setNextCursor] = useState(detailQuery.data?.nextCursor ?? null)
  const cursorInitializedRef = useRef(Boolean(detailQuery.data))
  const mountedRef = useRef(true)
  const sendInFlightRef = useRef(false)
  const historyInFlightRef = useRef(false)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const scrollRestoreRef = useRef<{ height: number; top: number } | null>(null)
  const syncPromiseRef = useRef<Promise<void> | null>(null)
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isCheckingBilling, setIsCheckingBilling] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const { sendError, syncError } = requestStateQuery.data
  const currentGroup = detailQuery.data?.groupChat ?? groupChat

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const applyMessages = useCallback((incoming: AgentGroupChatMessage[]) => {
    const merged = mergeMessages(messagesRef.current, incoming)
    messagesRef.current = merged
    setMessages(merged)
  }, [])

  useEffect(() => {
    if (!detailQuery.data) return
    applyMessages(detailQuery.data.messages)
    // Once initialized, this cursor belongs to the oldest loaded page. A
    // background refresh of the latest sixty messages must not replace it.
    if (!cursorInitializedRef.current) {
      cursorInitializedRef.current = true
      setNextCursor(detailQuery.data.nextCursor)
    }
  }, [applyMessages, detailQuery.data])

  const synchronize = useCallback((): Promise<void> => {
    if (syncPromiseRef.current) return syncPromiseRef.current
    if (mountedRef.current) setIsSyncing(true)
    const promise = (async () => {
      try {
        await queryClient.cancelQueries({ queryKey: detailKey, exact: true })
        const response = await getAgentGroupChatDetail(groupId)
        queryClient.setQueryData(detailKey, response)
        queryClient.setQueryData<GroupRequestState>(requestStateKey, (state) => ({ ...(state ?? initialRequestState), syncError: null }))
        if (mountedRef.current) applyMessages(response.messages)
      } catch (cause) {
        queryClient.setQueryData<GroupRequestState>(requestStateKey, (state) => ({ ...(state ?? initialRequestState), syncError: `消息记录同步失败：${formatChatError(cause)}` }))
      } finally {
        syncPromiseRef.current = null
        if (mountedRef.current) setIsSyncing(false)
        void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"], exact: true })
        void queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] })
      }
    })()
    syncPromiseRef.current = promise
    return promise
  }, [applyMessages, detailKey, groupId, profile.id, queryClient, requestStateKey])

  const sendMutation = useMutation({
    mutationKey: ["send-agent-group-chat", groupId],
    mutationFn: (text: string) => {
      const store = readLocalLlmConfigStore()
      const selected = store.items.find((item) => item.enabled && item.id === store.selectedConfigId)
      return sendAgentGroupChatMessage({
        groupChatId: groupId,
        message: text,
        ...(selected ? { llmConfig: {
          providerName: selected.providerName, baseURL: selected.baseURL, model: selected.model,
          apiKey: selected.apiKey, wireApi: selected.wireApi,
          ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
        } } : {}),
      })
    },
    async onMutate() { await queryClient.cancelQueries({ queryKey: detailKey, exact: true }) },
    onSuccess(response) {
      if (response.operationId) queryClient.setQueryData(billingOperationKey, response.operationId)
      const received = [response.userMessage, ...response.agentMessages]
      if (mountedRef.current) setOptimisticMessage(null)
      queryClient.setQueryData<AgentGroupChatDetailResponse>(detailKey, (current) => ({
        groupChat: response.groupChat,
        messages: mergeMessages(current?.messages ?? [], received),
        nextCursor: current?.nextCursor ?? null,
      }))
      queryClient.setQueryData<AgentGroupChatListResponse>(["agent-group-chats"], (current) => ({
        items: [response.groupChat, ...(current?.items ?? []).filter((item) => item.id !== groupId)],
      }))
      if (mountedRef.current) applyMessages(received)
    },
    async onError(cause, text) {
      const restored = restoreDraft(text)
      queryClient.setQueryData<GroupRequestState>(requestStateKey, (state) => ({ ...(state ?? initialRequestState), sendError: `${formatChatError(cause)}。${restored ? "输入已恢复到草稿" : "已保留当前草稿"}，请先确认消息记录，避免重复发送。` }))
      if (mountedRef.current) setOptimisticMessage(null)
      // The API persists the user message before generating replies. Even a
      // failed HTTP request may have saved messages; never blindly resend.
      await synchronize()
    },
    onSettled() {
      notifyBillingChanged()
      void billing.refresh().catch(() => undefined)
      void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"], exact: true })
      void queryClient.invalidateQueries({ queryKey: detailKey, exact: true })
      void queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] })
    },
    retry: false,
  })
  const isSending = sendMutation.isPending || pendingCount > 0

  async function loadOlderMessages() {
    if (!nextCursor || historyInFlightRef.current || sendInFlightRef.current || isSending || isSyncing) return
    historyInFlightRef.current = true
    setIsLoadingHistory(true)
    setHistoryError(null)
    let restoringScroll = false
    try {
      const response = await getAgentGroupChatMessages(groupId, nextCursor)
      if (!mountedRef.current) return
      const known = new Set(messagesRef.current.map((message) => message.id))
      if (response.messages.some((message) => !known.has(message.id))) {
        const viewport = viewportRef.current
        if (viewport) {
          scrollRestoreRef.current = { height: viewport.scrollHeight, top: viewport.scrollTop }
          restoringScroll = true
        }
        applyMessages(response.messages)
      }
      setNextCursor(response.nextCursor)
    } catch (cause) {
      if (mountedRef.current) setHistoryError(formatChatError(cause))
    } finally {
      if (!restoringScroll) {
        historyInFlightRef.current = false
        if (mountedRef.current) setIsLoadingHistory(false)
      }
    }
  }

  useLayoutEffect(() => {
    if (!scrollRestoreRef.current) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const viewport = viewportRef.current
        const position = scrollRestoreRef.current
        if (viewport && position) viewport.scrollTop = position.top + Math.max(0, viewport.scrollHeight - position.height)
        scrollRestoreRef.current = null
        historyInFlightRef.current = false
        setIsLoadingHistory(false)
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [messages])

  const persistedIds = useMemo(() => messages.map((message) => message.id), [messages])
  const incomingIds = useMemo(() => new Set(messages.filter((message) => message.senderType === "agent" && message.status === "completed").map((message) => message.id)), [messages])
  const { isRestoringReading, skipReadingRestore } = useConversationReading({
    kind: "group", targetId: groupId, viewportRef,
    messageIds: persistedIds, incomingIds,
    isReady: Boolean(detailQuery.data) && (!detailQuery.data?.messages.length || messages.length > 0), isBusy: isSending || isSyncing,
    isLoadingHistory, historyError, hasOlderMessages: Boolean(nextCursor), loadOlderMessages,
  })

  const visibleMessages = useMemo(() => optimisticMessage ? [...messages, optimisticMessage] : messages, [messages, optimisticMessage])
  const messagesById = useMemo(() => new Map(visibleMessages.map((message) => [message.id, message])), [visibleMessages])
  const runtime: AssistantRuntime = useExternalStoreRuntime<AgentGroupChatMessage>({
    messages: visibleMessages,
    convertMessage,
    isLoading: !detailQuery.data && detailQuery.isPending,
    isRunning: isSending,
    isDisabled: !detailQuery.data || currentGroup.members.length === 0,
    isSendDisabled: isSending || isSyncing || isCheckingBilling || billing.loading || Boolean(billing.blocked) || Boolean(syncError) || isLoadingHistory || isRestoringReading,
    unstable_persistsHistory: true,
    async onNew(message) {
      const text = message.content.filter((part) => part.type === "text").map((part) => part.text).join("").trim()
      if (!text || sendInFlightRef.current || historyInFlightRef.current || isSending || isSyncing || syncError || isRestoringReading) return
      if (text.length > 4000) {
        queryClient.setQueryData<GroupRequestState>(requestStateKey, (state) => ({ ...(state ?? initialRequestState), sendError: "每条群聊消息最多 4000 个字符。" }))
        restoreDraft(text)
        runtime.thread.composer.setText(text)
        return
      }
      sendInFlightRef.current = true
      setIsCheckingBilling(true)
      try {
        if (!(await billing.ensureReady())) {
          const restored = restoreDraft(text)
          if (mountedRef.current && restored) runtime.thread.composer.setText(text)
          sendInFlightRef.current = false
          return
        }
      } catch (cause) {
        const restored = restoreDraft(text)
        if (mountedRef.current && restored) runtime.thread.composer.setText(text)
        queryClient.setQueryData<GroupRequestState>(requestStateKey, (state) => ({ ...(state ?? initialRequestState), sendError: formatChatError(cause) }))
        sendInFlightRef.current = false
        return
      } finally { if (mountedRef.current) setIsCheckingBilling(false) }
      if (!mountedRef.current) { restoreDraft(text); sendInFlightRef.current = false; return }
      queryClient.setQueryData(billingOperationKey, null)
      queryClient.setQueryData(requestStateKey, initialRequestState)
      setOptimisticMessage({
        id: `pending-${crypto.randomUUID()}`, groupChatId: groupId, senderType: "user", agentId: null,
        agentName: null, agentImageKey: null, content: text, status: "completed",
        turnIndex: currentGroup.messageCount + 1, createdAtMs: Date.now(),
      })
      try {
        await sendMutation.mutateAsync(text)
      } catch {
        // onError owns history reconciliation and draft restoration.
      } finally {
        sendInFlightRef.current = false
        if (mountedRef.current) setOptimisticMessage(null)
      }
    },
  })

  const restoreDraft = useConversationDraft(runtime, "group", groupId)

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <GroupChatContext.Provider value={{
        groupChat: currentGroup, messagesById, viewportRef, isSending, isSyncing, isCheckingBilling, billing, billingOperationId,
        isLoading: !detailQuery.data && detailQuery.isPending,
        loadError: detailQuery.isError ? formatChatError(detailQuery.error) : null,
        sendError, syncError, historyError, isLoadingHistory, hasOlderMessages: Boolean(nextCursor),
        retryLoad: () => { void detailQuery.refetch() }, retrySync: synchronize, loadOlderMessages,
        isRestoringReading, skipReadingRestore,
      }}>
        {children}
      </GroupChatContext.Provider>
    </AssistantRuntimeProvider>
  )
}
