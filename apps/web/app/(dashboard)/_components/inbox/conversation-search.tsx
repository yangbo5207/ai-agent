"use client"

import { useEffect, useMemo, useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { ArrowUpRight, LoaderCircle, MessageCircle, Search, Users } from "lucide-react"
import { searchConversationMessages } from "@/auth/conversation-workspace"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import styles from "./inbox-theme.module.css"

export type ConversationHistoryTarget = { kind: "agent" | "group"; targetId: string; messageId: string }

const dateFormatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })

function SearchExcerpt({ content, query }: { content: string; query: string }) {
  const matchAt = content.toLocaleLowerCase().indexOf(query.toLocaleLowerCase())
  const start = Math.max(0, matchAt - 50)
  const excerpt = content.slice(start, start + 230)
  const localMatch = matchAt - start
  return <span className="line-clamp-3 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-muted)]">
    {start > 0 ? "…" : null}
    {matchAt < 0 ? excerpt : <>{excerpt.slice(0, localMatch)}<mark className="rounded bg-[var(--companion-accent-soft)] px-0.5 text-[var(--companion-accent)]">{excerpt.slice(localMatch, localMatch + query.length)}</mark>{excerpt.slice(localMatch + query.length)}</>}
    {start + 230 < content.length ? "…" : null}
  </span>
}

export function ConversationSearch({ open, onOpenChange, onSelect }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (target: ConversationHistoryTarget) => void
}) {
  const { profile } = useWebDashboardContext()
  const [input, setInput] = useState("")
  const [query, setQuery] = useState("")
  const [kind, setKind] = useState<"all" | "agent" | "group">("all")

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(input.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [input])

  const results = useInfiniteQuery({
    queryKey: ["conversation-search", profile.id, query, kind],
    queryFn: ({ pageParam, signal }) => searchConversationMessages({ q: query, ...(kind === "all" ? {} : { kind }), ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: open && Boolean(query),
    staleTime: 15_000,
    retry: false,
  })
  const items = useMemo(() => {
    const unique = new Map<string, NonNullable<typeof results.data>["pages"][number]["items"][number]>()
    for (const page of results.data?.pages ?? []) for (const item of page.items) unique.set(`${item.kind}:${item.targetId}:${item.messageId}`, item)
    return [...unique.values()]
  }, [results.data])
  const isDebouncing = input.trim() !== query

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(styles.theme, "flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-[24px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-2xl")}>
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6 pr-12">
          <DialogTitle className="text-base text-[var(--companion-fg)]">寻找聊过的故事</DialogTitle>
          <DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">搜索所有单聊与群聊记录，包括已归档的对话。</DialogDescription>
        </DialogHeader>
        <div className="shrink-0 space-y-3 border-b border-[var(--companion-border)] px-6 pb-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--companion-dim)]" />
            <Input autoFocus aria-label="搜索聊天记录" className="h-11 rounded-xl border-[var(--companion-border)] bg-[var(--companion-elevated)] pl-10 text-sm text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-[var(--companion-accent)]" maxLength={200} onChange={(event) => setInput(event.currentTarget.value)} placeholder="输入消息里的关键词" value={input} />
          </div>
          <div className="flex gap-2" role="group" aria-label="搜索范围">
            {([{ value: "all", label: "全部记录" }, { value: "agent", label: "单聊" }, { value: "group", label: "群聊" }] as const).map((option) => <button key={option.value} type="button" aria-pressed={kind === option.value} onClick={() => setKind(option.value)} className={cn("rounded-full px-3 py-1.5 text-xs transition-colors focus-visible:outline-2", kind === option.value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]")}>{option.label}</button>)}
          </div>
        </div>
        <div className="min-h-48 flex-1 overflow-y-auto px-3 py-3" aria-busy={Boolean(query) && (results.isFetching || isDebouncing)}>
          {!input.trim() ? <p className="px-3 py-12 text-center text-sm text-[var(--companion-dim)]">用一个关键词，找回那段对话。</p> : isDebouncing || results.isPending ? <div role="status" className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--companion-muted)]"><LoaderCircle className="size-4 animate-spin" />正在搜索聊天记录…</div> : results.isError && !items.length ? <div role="alert" className="space-y-3 px-3 py-10 text-center"><p className="text-xs text-[var(--companion-danger)]">{results.error instanceof Error ? results.error.message : "聊天记录搜索失败"}</p><Button type="button" className="rounded-full" variant="secondary" onClick={() => void results.refetch()}>重新搜索</Button></div> : !items.length ? <p className="px-3 py-12 text-center text-sm text-[var(--companion-muted)]">没有找到相关消息，试试其他关键词。</p> : <>
            <div className="space-y-1">
              {items.map((item) => <button type="button" key={`${item.kind}:${item.targetId}:${item.messageId}`} onClick={() => { onSelect({ kind: item.kind, targetId: item.targetId, messageId: item.messageId }); onOpenChange(false) }} className="group flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-[var(--companion-hover)] focus-visible:outline-2">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]">{item.kind === "group" ? <Users className="size-4" /> : <MessageCircle className="size-4" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><span className="truncate text-sm font-medium text-[var(--companion-fg)]">{item.conversationTitle}</span><time className="text-[10px] text-[var(--companion-dim)]" dateTime={new Date(item.createdAtMs).toISOString()}>{dateFormatter.format(item.createdAtMs)}</time></span>
                  <span className="mb-1 block text-[11px] text-[var(--companion-dim)]">{item.senderName || "消息"}</span>
                  <SearchExcerpt content={item.content} query={query} />
                </span>
                <ArrowUpRight className="mt-1 size-4 shrink-0 text-[var(--companion-dim)] group-hover:text-[var(--companion-accent)]" />
              </button>)}
            </div>
            {results.isFetchNextPageError ? <p role="alert" className="px-3 py-3 text-center text-xs text-[var(--companion-danger)]">更多结果加载失败，可以重试。</p> : null}
            {results.hasNextPage ? <div className="pt-3 text-center"><Button className="rounded-full text-xs" type="button" variant="secondary" disabled={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()}>{results.isFetchingNextPage ? <LoaderCircle className="size-3.5 animate-spin" /> : null}{results.isFetchingNextPage ? "正在加载" : "加载更多结果"}</Button></div> : <p className="py-4 text-center text-[11px] text-[var(--companion-dim)]">已显示全部 {items.length} 条结果</p>}
          </>}
        </div>
      </DialogContent>
    </Dialog>
  )
}
