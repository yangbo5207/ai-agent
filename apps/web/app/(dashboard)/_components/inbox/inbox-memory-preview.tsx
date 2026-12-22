"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ThreadPrimitive } from "@assistant-ui/react"
import { Brain, MessageCircle } from "lucide-react"
import { getMyAgentMemories } from "@/auth/api"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { useInboxChat } from "./inbox-context"

function useMemoryPreview() {
  const { profile } = useWebDashboardContext()
  const { conversation } = useInboxChat()
  return useQuery({
    queryKey: ["agent-memory-preview", profile.id, conversation.id],
    queryFn: ({ signal }) => getMyAgentMemories(conversation.id, { pageSize: 3, status: "active", sort: "recent" }, signal),
    staleTime: 10_000, refetchInterval: 20_000, retry: 1,
  })
}

export function InboxContinuityHints({ disabled }: { disabled: boolean }) {
  const { conversation } = useInboxChat()
  const memories = useMemoryPreview()
  const memory = memories.data?.items[0]
  return <div className="flex min-h-8 min-w-0 items-center gap-3 text-xs text-[var(--companion-muted)]">
    {conversation.lastAssistantMessage ? <ThreadPrimitive.Suggestion prompt="我们接着上次的话题聊吧。" send={false} disabled={disabled} className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1.5 hover:bg-[var(--companion-hover)] hover:text-[var(--companion-accent)] disabled:opacity-40" title={conversation.lastAssistantMessage.slice(0, 300)}><MessageCircle className="size-3.5" />继续上次话题</ThreadPrimitive.Suggestion> : <span className="shrink-0">从一句你好开始</span>}
    {memory ? <Link href={`/memories?agent=${encodeURIComponent(conversation.id)}`} className="flex min-w-0 items-center gap-1.5 py-1.5 hover:text-[var(--companion-accent)]" title={`已保存：${memory.content}。点击查看或修改。`}><Brain className="size-3.5 shrink-0" /><span className="truncate">已保存：{memory.content}</span></Link> : <span className="truncate text-[var(--companion-dim)]">你可以随时查看、修改共同记忆</span>}
  </div>
}

export function InboxMemoryPreview() {
  const { conversation } = useInboxChat()
  const memories = useMemoryPreview()
  return <section aria-label="共同记忆">
    <div className="mb-3 flex items-center justify-between"><h3 className="flex items-center gap-2 text-xs text-[var(--companion-muted)]"><Brain className="size-3.5" />TA 记住的事</h3><Link className="text-xs text-[var(--companion-accent)] hover:underline" href={`/memories?agent=${encodeURIComponent(conversation.id)}`}>查看 / 修改</Link></div>
    {memories.data?.items.length ? <ul className="space-y-2">{memories.data.items.map((memory) => <li key={memory.id} className="rounded-xl bg-[var(--companion-elevated)] px-3 py-2.5 text-xs leading-6 text-[var(--companion-fg)]">{memory.content}</li>)}</ul> : <p className="text-xs leading-6 text-[var(--companion-dim)]">{memories.isError ? "记忆暂时没有读取成功，可以到共同记忆页面重试。" : memories.isPending ? "正在读取已保存的记忆…" : "还没有保存记忆。聊聊你的喜好，也可以手动记录。"}</p>}
  </section>
}
