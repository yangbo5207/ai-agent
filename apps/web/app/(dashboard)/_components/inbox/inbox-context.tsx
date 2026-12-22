"use client"

import { createContext, useContext, type RefObject } from "react"
import type { MyAgentInboxItem } from "@repo/contracts"
import type { ChatBillingState } from "./use-chat-billing"

export type InboxChatContextValue = {
  conversation: MyAgentInboxItem
  isTransitioning: boolean
  isSyncing: boolean
  isCheckingBilling: boolean
  billing: ChatBillingState
  billingOperationId: string | null
  error: string | null
  syncError: string | null
  retrySync: () => Promise<void>
  feedbackError: string | null
  isFeedbackPending: boolean
  hasOlderMessages: boolean
  isLoadingHistory: boolean
  historyError: string | null
  loadOlderMessages: () => Promise<void>
  viewportRef: RefObject<HTMLDivElement | null>
  persistedAssistantIds: ReadonlySet<string>
  isRestoringReading: boolean
  skipReadingRestore: () => void
}

export const InboxChatContext = createContext<InboxChatContextValue | null>(null)

export function useInboxChat() {
  const context = useContext(InboxChatContext)
  if (!context) throw new Error("Inbox chat components must be inside InboxRuntime")
  return context
}
