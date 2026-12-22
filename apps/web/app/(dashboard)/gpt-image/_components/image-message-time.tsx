"use client"

import { useAuiState } from "@assistant-ui/react"
import { formatImageTime } from "./types"

export function ImageMessageTime({ compact = false }: { compact?: boolean }) {
  const createdAt = useAuiState((s) => s.message.createdAt)
  return <time dateTime={createdAt.toISOString()} title={createdAt.toLocaleString("zh-CN", { hour12: false })} className="shrink-0 text-[10px] tabular-nums text-neutral-400">{formatImageTime(createdAt, compact)}</time>
}
