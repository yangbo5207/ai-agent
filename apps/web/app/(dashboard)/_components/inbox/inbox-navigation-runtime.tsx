"use client"

import { useMemo, type ReactNode } from "react"
import { AssistantRuntimeProvider, useExternalStoreRuntime, type ThreadMessage } from "@assistant-ui/react"
import type { InboxConversation } from "./inbox-conversations"

const emptyMessages: ThreadMessage[] = []

export function InboxNavigationRuntime({ conversations, selectedConversationId, onSelectConversation, children }: {
  conversations: InboxConversation[]
  selectedConversationId: string
  onSelectConversation: (id: string) => void
  children: ReactNode
}) {
  const threads = useMemo(() => conversations.map((conversation) => ({
    id: conversation.id,
    title: conversation.name,
    status: "regular" as const,
  })), [conversations])
  const runtime = useExternalStoreRuntime({
    isDisabled: true,
    messages: emptyMessages,
    onNew: async () => {},
    adapters: {
      threadList: { threadId: selectedConversationId, threads, onSwitchToThread: onSelectConversation },
    },
  })

  // Navigation outlives each keyed chat session, preserving list scroll,
  // search state and avatar object URLs across both private and group chats.
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
}
