import { getHeraHavenConversationArtworks, type HeraHavenImageConversation, type HeraHavenImageArtwork } from "@/auth/local-herahaven-image-history"

export type ImagePreview = {
  image: string
  prompt: string
  filename: string
  metadata?: string
  operationId?: string
}

export type ConversationImage = HeraHavenImageArtwork

export function getConversationImages(conversation: HeraHavenImageConversation): ConversationImage[] {
  return getHeraHavenConversationArtworks(conversation)
}

export function formatImageDuration(durationMs: unknown) {
  if (typeof durationMs !== "number") return ""
  const seconds = Math.floor(durationMs / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`
}

export function formatImageTime(value: Date | number, compact = false) {
  const date = new Date(value)
  return date.toLocaleString("zh-CN", {
    ...(compact || date.toDateString() === new Date().toDateString() ? {} : { month: "numeric", day: "numeric" }),
    hour: "2-digit", minute: "2-digit", hour12: false,
  })
}
