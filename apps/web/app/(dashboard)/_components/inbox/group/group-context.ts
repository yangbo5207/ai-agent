"use client"

import { createContext, useContext, type RefObject } from "react"
import type { AgentGroupChat, AgentGroupChatMessage } from "@repo/contracts"
import type { ChatBillingState } from "../use-chat-billing"

export type GroupChatContextValue = {
  groupChat: AgentGroupChat
  messagesById: ReadonlyMap<string, AgentGroupChatMessage>
  viewportRef: RefObject<HTMLDivElement | null>
  isLoading: boolean
  isSending: boolean
  isSyncing: boolean
  isCheckingBilling: boolean
  billing: ChatBillingState
  billingOperationId: string | null
  loadError: string | null
  sendError: string | null
  syncError: string | null
  historyError: string | null
  isLoadingHistory: boolean
  hasOlderMessages: boolean
  retryLoad: () => void
  retrySync: () => Promise<void>
  loadOlderMessages: () => Promise<void>
  isRestoringReading: boolean
  skipReadingRestore: () => void
}

export const GroupChatContext = createContext<GroupChatContextValue | null>(null)

export function useGroupChat() {
  const context = useContext(GroupChatContext)
  if (!context) throw new Error("Group chat components must be rendered inside GroupRuntime")
  return context
}
