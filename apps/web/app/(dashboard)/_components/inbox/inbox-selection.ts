import type { InboxFilter } from "./inbox-conversations"

export type InboxSelection = {
  conversationId: string | null
  filter: InboxFilter
  archived: boolean
}

export function readInboxSelection(userId: string): InboxSelection | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(`companion:inbox-selection:v1:${userId}`)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return null
    const item = value as Record<string, unknown>
    if (item.conversationId !== null && (typeof item.conversationId !== "string" || !/^(agent|group):.+$/.test(item.conversationId))) return null
    if (!["all", "agents", "groups"].includes(String(item.filter))) return null
    return { conversationId: item.conversationId as string | null, filter: item.filter as InboxFilter, archived: item.archived === true }
  } catch {
    return null
  }
}

export function saveInboxSelection(userId: string, selection: InboxSelection) {
  try {
    window.localStorage.setItem(`companion:inbox-selection:v1:${userId}`, JSON.stringify(selection))
  } catch {
    // An unavailable browser store must not interrupt a conversation.
  }
}
