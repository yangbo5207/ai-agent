import type { UIMessage } from "@ai-sdk/react"
import type { AgentConversationMessage, AgentConversationResponse } from "@repo/contracts"

export const OPENING_MESSAGE_ID = "initial-assistant-message"

export type HistoryPage = {
  id: string
  messages: AgentConversationMessage[]
}

export function toUiMessage(message: AgentConversationMessage): UIMessage {
  return { id: message.id, role: message.role, parts: [{ type: "text", text: message.content }] }
}

export function getMessageText(message: UIMessage) {
  return message.parts.filter((part) => part.type === "text").map((part) => part.text).join("")
}

function storedMessageText(message: UIMessage) {
  // Keep in sync with normalizeStoredMessage in the inbox API route.
  return getMessageText(message).replace(/\s+\n/g, "\n").trim().slice(0, 8000)
}

export function initialMessages(conversation: AgentConversationResponse): UIMessage[] {
  return conversation.messages.length ? conversation.messages.map(toUiMessage) : [{
    id: OPENING_MESSAGE_ID,
    role: "assistant",
    parts: [{ type: "text", text: conversation.openingMessage?.trim() || "我已经准备好陪你聊天了。你可以直接说今天想聊什么。" }],
  }]
}

export function flattenHistory(pages: HistoryPage[]) {
  const messages = new Map<string, AgentConversationMessage>()
  for (const page of pages) {
    for (const message of page.messages) messages.set(message.id, message)
  }
  return [...messages.values()]
}

export function replaceLatestPage(pages: HistoryPage[], latest: AgentConversationMessage[]): HistoryPage[] {
  const latestIds = new Set(latest.map((message) => message.id))
  const olderPages = pages.filter((page) => page.id !== "latest")
    .map((page) => ({ ...page, messages: page.messages.filter((message) => !latestIds.has(message.id)) }))
    .filter((page) => page.messages.length > 0)
  const olderIds = new Set(flattenHistory(olderPages).map((message) => message.id))
  const retained = (pages.find((page) => page.id === "latest")?.messages ?? [])
    .filter((message) => !latestIds.has(message.id) && !olderIds.has(message.id))

  return [
    ...olderPages,
    ...(retained.length ? [{ id: `retained-${retained[0]!.id}`, messages: retained }] : []),
    { id: "latest", messages: latest },
  ]
}

// The plain-text stream does not expose the IDs assigned by the server. Match
// only newly persisted records, keeping interrupted replies in their original
// position until the server actually returns a corresponding saved message.
export function reconcileMessages(
  current: UIMessage[],
  persisted: AgentConversationMessage[],
  previousIds: ReadonlySet<string>,
  preservedLocalIds: ReadonlySet<string>,
): UIMessage[] {
  const indices = new Map(persisted.map((message, index) => [message.id, index]))
  const candidates = persisted.filter((message) => !previousIds.has(message.id))
  const matchedIds = new Set<string>()
  const result: UIMessage[] = []
  let cursor = 0

  for (const message of current) {
    if (message.id === OPENING_MESSAGE_ID && persisted.length > 0) continue
    let index = indices.get(message.id)
    if (index === undefined && !preservedLocalIds.has(message.id)) {
      const text = storedMessageText(message)
      const match = candidates.find((candidate) =>
        !matchedIds.has(candidate.id) && candidate.role === message.role &&
        (candidate.content === text || (message.role === "assistant" && text.length > 0 && candidate.content.startsWith(text))),
      )
      if (match) {
        matchedIds.add(match.id)
        index = indices.get(match.id)
      }
    }
    if (index === undefined) {
      result.push(message)
    } else if (index >= cursor) {
      result.push(...persisted.slice(cursor, index + 1).map(toUiMessage))
      cursor = index + 1
    }
  }
  result.push(...persisted.slice(cursor).map(toUiMessage))
  return result
}

export function formatChatError(error: unknown) {
  if (!(error instanceof Error)) return "聊天请求失败，请检查网络和 LLM 配置。"
  try {
    const parsed = JSON.parse(error.message) as { error?: { message?: unknown } }
    if (typeof parsed.error?.message === "string" && parsed.error.message.trim()) return parsed.error.message
  } catch {
    // Non-JSON errors already contain the message to display.
  }
  return error.message || "聊天请求失败，请检查网络和 LLM 配置。"
}
