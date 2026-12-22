"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useChat, type UIMessage } from "@ai-sdk/react"
import {
  AssistantRuntimeProvider,
  useExternalStoreRuntime,
  type AssistantRuntime,
  type ThreadMessageLike,
} from "@assistant-ui/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  AgentConversationResponse,
  AgentMessageFeedback,
  AgentMessageFeedbackRating,
  MyAgentInboxItem,
} from "@repo/contracts"
import { getAgentConversation, getAgentConversationMessages, submitAgentMessageFeedback } from "@/auth/api"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { notifyBillingChanged } from "@/components/billing/billing-events"
import { useConversationDraft, useConversationReading } from "./conversation-continuity"
import { InboxChatContext } from "./inbox-context"
import {
  flattenHistory,
  formatChatError,
  initialMessages,
  reconcileMessages,
  replaceLatestPage,
  toUiMessage,
  type HistoryPage,
} from "./inbox-history"
import { createInboxTransport } from "./inbox-transport"
import { useChatBilling } from "./use-chat-billing"

type InboxRuntimeProps = {
  conversation: MyAgentInboxItem
  serverConversation: AgentConversationResponse
  selectedConversationId: string
  isTransitioning: boolean
  onConversationUpdated: () => void
  children: ReactNode
}

export function InboxRuntime({
  conversation,
  serverConversation,
  selectedConversationId,
  isTransitioning,
  onConversationUpdated,
  children,
}: InboxRuntimeProps) {
  const { profile, session } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const mountedRef = useRef(true)
  const requestInFlightRef = useRef(false)
  const activeSendRef = useRef<{ failed: boolean; cause: unknown } | null>(null)
  const preservedLocalIdsRef = useRef<ReadonlySet<string>>(new Set())
  const historyInFlightRef = useRef(false)
  const syncPromiseRef = useRef<Promise<void> | null>(null)
  const scrollRestoreRef = useRef<{ height: number; top: number } | null>(null)
  const [pages, setPages] = useState<HistoryPage[]>(() => [{ id: "latest", messages: serverConversation.messages }])
  const pagesRef = useRef(pages)
  const lastObservedServerRef = useRef(serverConversation)
  const [nextCursor, setNextCursor] = useState(serverConversation.nextCursor)
  const [isLoadingHistory, setIsLoadingHistory] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [isCheckingBilling, setIsCheckingBilling] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [interruptedMessages, setInterruptedMessages] = useState<Record<string, "cancelled" | "error">>({})
  const [feedbackOverrides, setFeedbackOverrides] = useState<Record<string, AgentMessageFeedback | null>>({})
  const [initialChatMessages] = useState(() => initialMessages(serverConversation))
  const sendFailureKey = useMemo(() => ["conversation-send-error", profile.id, "agent", conversation.id] as const, [conversation.id, profile.id])
  const sendFailure = useQuery({ queryKey: sendFailureKey, queryFn: (): string | null => null, enabled: false, initialData: null }).data
  const billingOperationKey = useMemo(() => ["conversation-billing-operation", profile.id, session.sessionId, "agent", serverConversation.conversationId] as const, [profile.id, session.sessionId, serverConversation.conversationId])
  const billingOperationId = useQuery({ queryKey: billingOperationKey, queryFn: (): string | null => null, enabled: false, initialData: null }).data
  const transport = useMemo(
    () => createInboxTransport(conversation, serverConversation.conversationId, (operationId) => {
      queryClient.setQueryData(billingOperationKey, operationId)
      notifyBillingChanged()
    }),
    [billingOperationKey, conversation, queryClient, serverConversation.conversationId],
  )
  const { messages, sendMessage, status, error, stop, setMessages } = useChat({
    id: serverConversation.conversationId,
    transport,
    messages: initialChatMessages,
    onError(cause) {
      // AI SDK reports transport failures here but usually resolves sendMessage.
      // Track the request explicitly so a rejected connection cannot lose input.
      if (activeSendRef.current) {
        activeSendRef.current.failed = true
        activeSendRef.current.cause = cause
      }
    },
    onFinish({ message, isAbort, isError }) {
      if (isError && activeSendRef.current) activeSendRef.current.failed = true
      if (mountedRef.current && (isAbort || isError)) {
        setInterruptedMessages((current) => ({ ...current, [message.id]: isAbort ? "cancelled" : "error" }))
      }
    },
  })
  const isRunning = status === "submitted" || status === "streaming"
  const billing = useChatBilling("single_chat", isRunning)
  const persistedMessages = useMemo(() => flattenHistory(pages), [pages])
  const persistedById = useMemo(() => new Map(persistedMessages.map((message) => [message.id, message])), [persistedMessages])
  const persistedAssistantIds = useMemo(() => new Set(persistedMessages
    .filter((message) => message.role === "assistant" && message.status === "completed")
    .map((message) => message.id)), [persistedMessages])

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const applyServerConversation = useCallback((response: AgentConversationResponse) => {
    const previousPages = pagesRef.current
    const previousIds = new Set(flattenHistory(previousPages).map((message) => message.id))
    const updatedPages = replaceLatestPage(previousPages, response.messages)
    pagesRef.current = updatedPages
    setPages(updatedPages)
    const preservedLocalIds = preservedLocalIdsRef.current
    setMessages((current) => reconcileMessages(current, flattenHistory(updatedPages), previousIds, preservedLocalIds))
    // Older loaded pages own the cursor even if a new latest page pushes some
    // messages out of the server's twenty-message window.
    if (previousPages.length === 1) setNextCursor(response.nextCursor)
  }, [setMessages])

  const synchronizeConversation = useCallback((): Promise<void> => {
    if (syncPromiseRef.current) return syncPromiseRef.current
    if (!mountedRef.current) {
      onConversationUpdated()
      void queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] })
      return queryClient.invalidateQueries({ queryKey: ["agent-conversation", conversation.id] })
    }
    setIsSyncing(true)
    setSyncError(null)
    const promise = (async () => {
      try {
        // Cancel a background read started before this turn was saved, so it
        // cannot overwrite the fresh IDs with an older snapshot later.
        await queryClient.cancelQueries({ queryKey: ["agent-conversation", conversation.id] })
        const response = await getAgentConversation(conversation.id)
        if (mountedRef.current) {
          queryClient.setQueryData(["agent-conversation", conversation.id], response)
          applyServerConversation(response)
        } else {
          // A newly mounted session may already be chatting with this Agent.
          // Refresh its query instead of publishing this older session's read.
          void queryClient.invalidateQueries({ queryKey: ["agent-conversation", conversation.id] })
        }
        onConversationUpdated()
      } catch (cause) {
        if (mountedRef.current) setSyncError(`回复记录同步失败：${formatChatError(cause)}`)
      } finally {
        syncPromiseRef.current = null
        if (mountedRef.current) setIsSyncing(false)
        void queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] })
      }
    })()
    syncPromiseRef.current = promise
    return promise
  }, [applyServerConversation, conversation.id, onConversationUpdated, profile.id, queryClient])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible" || requestInFlightRef.current || historyInFlightRef.current || isRunning || isSyncing || isTransitioning) return
      void queryClient.invalidateQueries({ queryKey: ["agent-conversation", conversation.id], exact: true })
    }
    const timer = setInterval(refresh, 15_000)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [conversation.id, isRunning, isSyncing, isTransitioning, queryClient])

  useEffect(() => {
    if (requestInFlightRef.current || isRunning || isSyncing || historyInFlightRef.current) return
    if (serverConversation !== lastObservedServerRef.current) {
      lastObservedServerRef.current = serverConversation
      applyServerConversation(serverConversation)
    }
  }, [applyServerConversation, isLoadingHistory, isRunning, isSyncing, serverConversation])

  const feedbackMutation = useMutation({
    mutationFn: ({ messageId, rating }: { messageId: string; rating: AgentMessageFeedbackRating }) =>
      submitAgentMessageFeedback(conversation.id, messageId, { rating, reason: rating === "positive" ? "helpful" : "other" }),
    onSuccess(response) {
      if (mountedRef.current) {
        setFeedbackOverrides((current) => ({ ...current, [response.messageId]: response.feedback }))
      }
      void queryClient.invalidateQueries({ queryKey: ["agent-conversation", conversation.id] })
    },
    onError(_error, { messageId }) {
      // Feedback primitives update optimistically; reconverting the external
      // message restores the saved rating if the request fails.
      setFeedbackOverrides((current) => ({
        ...current,
        [messageId]: current[messageId] ?? persistedById.get(messageId)?.feedback ?? null,
      }))
    },
  })

  async function loadOlderMessages() {
    if (!nextCursor || historyInFlightRef.current || requestInFlightRef.current || isRunning || isSyncing || isTransitioning) return
    historyInFlightRef.current = true
    setIsLoadingHistory(true)
    setHistoryError(null)
    const requestedCursor = nextCursor
    let restoringScroll = false
    try {
      const response = await getAgentConversationMessages(conversation.id, requestedCursor)
      if (!mountedRef.current) return
      const existingIds = new Set(flattenHistory(pagesRef.current).map((message) => message.id))
      const older = response.messages.filter((message) => !existingIds.has(message.id))
      if (older.length) {
        const viewport = viewportRef.current
        if (viewport) {
          scrollRestoreRef.current = { height: viewport.scrollHeight, top: viewport.scrollTop }
          restoringScroll = true
        }
        const updatedPages = [{ id: requestedCursor, messages: older }, ...pagesRef.current]
        pagesRef.current = updatedPages
        setPages(updatedPages)
        setMessages((current) => {
          const currentIds = new Set(current.map((message) => message.id))
          return [...older.filter((message) => !currentIds.has(message.id)).map(toUiMessage), ...current]
        })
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
    // The external-store adapter publishes messages in an effect. Restore
    // after that publication has committed its new message elements.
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
  }, [pages])

  const convertMessage = useCallback((message: UIMessage): ThreadMessageLike => {
    const persisted = persistedById.get(message.id)
    const feedback = feedbackOverrides[message.id] ?? persisted?.feedback
    const interrupted = interruptedMessages[message.id]
    return {
      id: message.id,
      role: message.role,
      content: message.parts.filter((part) => part.type === "text").map((part) => ({ type: "text" as const, text: part.text })),
      ...(persisted ? { createdAt: new Date(persisted.createdAtMs) } : {}),
      ...(message.role === "assistant" && (interrupted || persisted?.status === "failed")
        ? { status: { type: "incomplete" as const, reason: interrupted ?? "error" } }
        : {}),
      metadata: { submittedFeedback: feedback ? { type: feedback.rating } : undefined },
    }
  }, [feedbackOverrides, interruptedMessages, persistedById])

  const persistedIds = useMemo(() => persistedMessages
    .filter((message) => message.role !== "assistant" || message.content.trim())
    .map((message) => message.id), [persistedMessages])
  const { isRestoringReading, skipReadingRestore } = useConversationReading({
    kind: "agent", targetId: conversation.id, viewportRef,
    messageIds: persistedIds, incomingIds: persistedAssistantIds,
    isReady: true, isBusy: isRunning || isSyncing || isTransitioning,
    isLoadingHistory, historyError, hasOlderMessages: Boolean(nextCursor), loadOlderMessages,
  })

  const runtime: AssistantRuntime = useExternalStoreRuntime<UIMessage>({
    messages,
    convertMessage,
    isRunning,
    isDisabled: isTransitioning || selectedConversationId !== conversation.id,
    isSendDisabled: isRunning || isSyncing || isCheckingBilling || billing.loading || Boolean(billing.blocked) || Boolean(syncError) || isLoadingHistory || isRestoringReading,
    unstable_persistsHistory: true,
    async onNew(message) {
      const text = message.content.filter((part) => part.type === "text").map((part) => part.text).join("").trim()
      if (!text || requestInFlightRef.current || historyInFlightRef.current || isSyncing || syncError || isTransitioning || isRestoringReading) return
      requestInFlightRef.current = true
      setIsCheckingBilling(true)
      try {
        if (!(await billing.ensureReady())) {
          const restored = restoreDraft(text)
          if (mountedRef.current && restored) runtime.thread.composer.setText(text)
          requestInFlightRef.current = false
          return
        }
      } catch (cause) {
        const restored = restoreDraft(text)
        if (mountedRef.current && restored) runtime.thread.composer.setText(text)
        queryClient.setQueryData(sendFailureKey, formatChatError(cause))
        requestInFlightRef.current = false
        return
      } finally { if (mountedRef.current) setIsCheckingBilling(false) }
      if (!mountedRef.current) { restoreDraft(text); requestInFlightRef.current = false; return }
      queryClient.setQueryData(billingOperationKey, null)
      // An interrupted earlier turn must never claim the IDs for a new reply
      // just because both replies begin with the same words.
      preservedLocalIdsRef.current = new Set(messages.filter((item) => !persistedById.has(item.id)).map((item) => item.id))
      const request = { failed: false, cause: null as unknown }
      activeSendRef.current = request
      queryClient.setQueryData(sendFailureKey, null)
      try {
        await sendMessage({ text })
      } catch (cause) {
        request.failed = true
        request.cause = cause
      } finally {
        notifyBillingChanged()
        void billing.refresh().catch(() => undefined)
        // Stopping a stream is not a rollback: the user message may already
        // have been saved, while the partial reply exists only in this tab.
        try {
          await synchronizeConversation()
        } finally {
          if (request.failed) {
            const restored = restoreDraft(text)
            queryClient.setQueryData(sendFailureKey, `${formatChatError(request.cause)}。${restored ? "输入已恢复到草稿" : "已保留当前草稿"}，请先确认消息记录，避免重复发送。`)
          }
          if (activeSendRef.current === request) activeSendRef.current = null
          requestInFlightRef.current = false
        }
      }
    },
    async onCancel() { await stop() },
    adapters: {
      feedback: {
        submit({ message, type }) {
          if (!persistedAssistantIds.has(message.id) || isRunning || isSyncing || isTransitioning || feedbackMutation.isPending) return
          feedbackMutation.mutate({ messageId: message.id, rating: type })
        },
      },
    },
  })

  const restoreDraft = useConversationDraft(runtime, "agent", conversation.id)

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <InboxChatContext.Provider value={{
        conversation,
        isTransitioning,
        isSyncing,
        isCheckingBilling,
        billing,
        billingOperationId,
        error: sendFailure ?? (error ? formatChatError(error) : null),
        syncError,
        retrySync: synchronizeConversation,
        feedbackError: feedbackMutation.error ? `反馈保存失败：${formatChatError(feedbackMutation.error)}` : null,
        isFeedbackPending: feedbackMutation.isPending,
        hasOlderMessages: Boolean(nextCursor),
        isLoadingHistory,
        historyError,
        loadOlderMessages,
        viewportRef,
        persistedAssistantIds,
        isRestoringReading,
        skipReadingRestore,
      }}>
        {children}
      </InboxChatContext.Provider>
    </AssistantRuntimeProvider>
  )
}
