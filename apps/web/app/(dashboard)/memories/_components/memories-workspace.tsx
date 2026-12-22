"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type { AgentMemory, CompanionLibraryItem, MyAgentMemoriesResponse } from "@repo/contracts"
import { Brain, Check, ChevronDown, CircleAlert, Heart, LoaderCircle, Plus, RefreshCw, Sparkles, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { getMyAgentMemories } from "@/auth/api"
import { getCompanionLibrary } from "@/auth/companion-library"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { MemoryCard, MemoryCardSkeleton } from "./memory-card"
import { MemoryCompanions } from "./memory-companions"
import { MemoryDeleteDialog } from "./memory-delete-dialog"
import { MemoryEditorDialog } from "./memory-editor-dialog"
import { defaultMemoryFilters, type MemoryFilters } from "./memory-model"
import { MemoryToolbar } from "./memory-toolbar"
import { useMemoryActions } from "./use-memory-actions"

export function MemoriesWorkspace() {
  const { profile } = useWebDashboardContext()
  return <MemoriesSession key={profile.id} userId={profile.id} />
}

function MemoriesSession({ userId }: { userId: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const agentId = params.get("agent") ?? params.get("agentId")
  const [defaultAgentId, setDefaultAgentId] = useState<string | null>(null)
  const library = useQuery({ queryKey: ["companion-library", userId], queryFn: ({ signal }) => getCompanionLibrary(signal), staleTime: 30_000, retry: 1 })
  const agents = library.data?.items ?? []
  const firstAgentId = (agents.find((agent) => !agent.archived) ?? agents[0])?.id ?? null
  useEffect(() => { if (!defaultAgentId && firstAgentId) setDefaultAgentId(firstAgentId) }, [defaultAgentId, firstAgentId])
  // Background library refreshes may reorder companions. Keep the selected
  // companion and its open editor stable until the user changes the selection.
  const selectedAgent = agents.find((agent) => agent.id === (agentId || defaultAgentId || firstAgentId))

  return (
    <DashboardShell appearance="companion" hideHeader title="共同记忆">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <Brain aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">共同记忆</h1>
        <Link href="/companions" className={cn(styles.textLink, "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs")}><Heart aria-hidden="true" className="size-3.5" />我的伙伴</Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <section className="mb-7 sm:mb-9">
            <p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Sparkles aria-hidden="true" className="size-3.5" />陪伴，是慢慢懂得你的过程</p>
            <h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">那些小事，值得被记住</h2>
            <p className="mt-3 text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">喜欢的事、在意的边界、共同的约定。看看 TA 记住了什么，也让每一份理解更准确。</p>
          </section>
          {library.isError ? <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-xs leading-6 text-[var(--companion-danger)]"><p className="mr-auto">{library.data ? "伙伴列表更新失败，已加载的伙伴仍可查看。" : "暂时无法读取伙伴列表。"}</p><Button type="button" variant="ghost" disabled={library.isFetching} onClick={() => { void library.refetch() }} className="rounded-full text-xs"><RefreshCw className="size-3.5" />重新加载</Button></div> : null}
          {library.isPending ? <div aria-busy="true" aria-label="正在读取伙伴和记忆" className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]"><div className="h-60 animate-pulse rounded-2xl bg-[var(--companion-panel)]" /><div className="grid gap-4 sm:grid-cols-2">{Array.from({ length: 4 }, (_, index) => <MemoryCardSkeleton key={index} />)}</div></div> : agents.length ? <div className="grid items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-8">
            <MemoryCompanions agents={agents} selectedId={selectedAgent?.id ?? null} onSelect={(id) => router.replace(`/memories?agent=${encodeURIComponent(id)}`, { scroll: false })} />
            {selectedAgent ? <MemoryLibrary key={selectedAgent.id} agent={selectedAgent} userId={userId} /> : <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-14 text-center"><Brain className="mx-auto size-8 text-[var(--companion-dim)]" /><h3 className="mt-4 text-base font-medium">暂时找不到这位伙伴</h3><p className="mt-3 text-xs leading-7 text-[var(--companion-muted)]">可以从列表选择其他伙伴，继续整理你们的记忆。</p><Button type="button" variant="secondary" onClick={() => { if (firstAgentId) router.replace(`/memories?agent=${encodeURIComponent(firstAgentId)}`, { scroll: false }) }} className="mt-5 rounded-full px-5 text-xs">查看我的伙伴记忆</Button></div>}
          </div> : !library.isError ? <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-16 text-center"><span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Heart className="size-6" /></span><h3 className="mt-5 text-base font-medium">先遇见一位伙伴，再留下共同记忆</h3><p className="mx-auto mt-3 max-w-sm text-xs leading-7 text-[var(--companion-muted)]">创建自己的伙伴，或从发现页开始一段新的陪伴。属于你们的点滴，会在这里慢慢积累。</p><Link href="/discover" className={cn(styles.primaryLink, "mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent)] px-6 text-xs font-medium")}><Heart className="size-3.5" />去发现伙伴</Link></div> : null}
        </div>
      </div>
    </DashboardShell>
  )
}

function MemoryLibrary({ agent, userId }: { agent: CompanionLibraryItem; userId: string }) {
  const [filters, setFilters] = useState<MemoryFilters>({ ...defaultMemoryFilters })
  const [queryText, setQueryText] = useState("")
  const [editor, setEditor] = useState<{ memory: AgentMemory | null } | null>(null)
  const [deleting, setDeleting] = useState<AgentMemory | null>(null)
  const [metadata, setMetadata] = useState<Pick<MyAgentMemoriesResponse, "counts" | "types"> | null>(null)
  const actionTrigger = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const actions = useMemoryActions(agent.id)
  useEffect(() => {
    const timer = window.setTimeout(() => setQueryText(filters.q.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [filters.q])
  const effectiveFilters = { ...filters, q: queryText }
  const searching = queryText !== filters.q.trim()
  const list = useInfiniteQuery({
    queryKey: ["agent-memories", agent.id, userId, effectiveFilters],
    queryFn: ({ pageParam, signal }) => getMyAgentMemories(agent.id, { ...effectiveFilters, page: pageParam, pageSize: 24 }, signal),
    initialPageParam: 1,
    getNextPageParam: (page) => page.page * page.pageSize < page.total ? page.page + 1 : undefined,
    staleTime: 30_000,
    retry: 1,
  })
  const memories = useMemo(() => [...new Map((list.data?.pages.flatMap((page) => page.items) ?? []).filter((memory) => memory.agentId === agent.id && memory.status !== "deleted").map((memory) => [memory.id, memory])).values()], [agent.id, list.data])
  const summary = list.data?.pages[0]
  useEffect(() => { if (summary) setMetadata({ counts: summary.counts, types: summary.types }) }, [summary])
  const filtered = Boolean(filters.q.trim() || filters.type || filters.status !== "all")
  const resetAvailable = filtered || filters.sort !== "recent"

  function resetFilters() { setFilters({ ...defaultMemoryFilters }); setQueryText("") }
  function openEditor(memory: AgentMemory | null) {
    actions.clearFeedback()
    actionTrigger.current = document.getElementById(memory ? `memory-edit-${memory.id}` : "memory-new")
    setEditor({ memory })
  }
  function restoreFocus() {
    if (actionTrigger.current?.isConnected) actionTrigger.current.focus()
    else heading.current?.focus()
  }

  return (
    <section className="min-w-0" aria-labelledby="memory-library-title">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <AgentAvatar imageKey={agent.imageKey} name={agent.name} className="size-11 rounded-full border-[var(--companion-border)] text-xs" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" />
        <div className="min-w-0 flex-1 basis-32"><h2 id="memory-library-title" ref={heading} tabIndex={-1} className="break-words text-sm font-medium outline-offset-4 [overflow-wrap:anywhere]">与 {agent.name} 的记忆</h2><p className="mt-1.5 text-[11px] text-[var(--companion-dim)]">{agent.archived ? "伙伴已归档，记忆仍可查看和整理" : agent.status === "draft" ? "先记下想让 TA 了解的事" : "每一份理解，都可以由你修正"}</p></div>
        <Button id="memory-new" type="button" onClick={() => openEditor(null)} disabled={actions.busy} className="h-9 rounded-full px-4 text-xs"><Plus className="size-3.5" />记下一件事</Button>
      </div>
      <MemoryToolbar filters={filters} counts={summary?.counts ?? metadata?.counts ?? null} types={summary?.types ?? metadata?.types ?? []} onChange={(patch) => setFilters((current) => ({ ...current, ...patch }))} />
      <div className="mb-4 mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--companion-dim)]">
        <p aria-live="polite">{actions.busy ? "正在更新记忆…" : searching || list.isPending ? "正在寻找记忆…" : summary ? `${summary.total} 条${filtered ? "匹配的" : ""}记忆 · 已显示 ${memories.length} 条` : "记忆暂时无法读取"}{(list.isFetching || actions.busy) && !list.isPending && !searching ? <LoaderCircle aria-label="正在更新" className="ml-2 inline size-3 animate-spin" /> : null}</p>
        <div className="flex items-center gap-3">{resetAvailable ? <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 rounded-sm hover:text-[var(--companion-accent)]"><X className="size-3" />重置筛选</button> : null}<button type="button" disabled={list.isFetching || actions.busy} onClick={() => { void list.refetch() }} className="inline-flex items-center gap-1 rounded-sm hover:text-[var(--companion-accent)] disabled:opacity-50"><RefreshCw className="size-3" />刷新</button></div>
      </div>
      {actions.error || actions.notice ? <div role={actions.error ? "alert" : "status"} className={cn("mb-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-xs leading-6", actions.error ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>
        {actions.error ? <CircleAlert className="mt-1 size-4 shrink-0" /> : <Check className="mt-1 size-4 shrink-0" />}<p className="min-w-0 flex-1 break-words">{actions.error || actions.notice}</p><button type="button" aria-label="关闭提示" onClick={actions.clearFeedback} className="flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3" /></button>
      </div> : null}
      {list.isError ? <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-4 text-xs leading-6 text-[var(--companion-danger)]"><p className="mr-auto">{list.isFetchNextPageError ? "更多记忆未能加载，已显示的内容仍可查看。" : list.data ? "最新列表读取失败，当前为已加载的内容。" : "暂时无法读取记忆，请重试。"}</p><Button type="button" variant="ghost" disabled={list.isFetching || actions.busy} className="rounded-full text-xs" onClick={() => { if (list.isFetchNextPageError) void list.fetchNextPage(); else void list.refetch() }}><RefreshCw className="size-3.5" />重试</Button></div> : null}
      {list.isPending ? <div className="grid gap-4 xl:grid-cols-2" aria-busy="true" aria-label="正在加载记忆">{Array.from({ length: 4 }, (_, index) => <MemoryCardSkeleton key={index} />)}</div> : memories.length ? <>
        <div className="grid gap-4 xl:grid-cols-2">{memories.map((memory) => <MemoryCard key={memory.id} memory={memory} busy={actions.busy} onEdit={() => openEditor(memory)} onToggle={() => { void actions.update(memory, { status: memory.status === "active" ? "disabled" : "active" }, memory.status === "active" ? "记忆已停用，之后不会从长期记忆库引用这条记录。" : "记忆已启用，将按重要度参与后续对话。") }} onDelete={() => { actions.clearFeedback(); actionTrigger.current = document.getElementById(`memory-delete-${memory.id}`); setDeleting(memory) }} />)}</div>
        {list.hasNextPage ? <div className="mt-6 text-center"><Button type="button" variant="outline" className="h-10 rounded-full px-6 text-xs" disabled={list.isFetching || actions.busy || searching || (list.isError && !list.isFetchNextPageError)} onClick={() => { void list.fetchNextPage() }}>{list.isFetchingNextPage ? <LoaderCircle className="size-3.5 animate-spin" /> : <ChevronDown className="size-3.5" />}{list.isFetchingNextPage ? "正在翻找记忆…" : "查看更多记忆"}</Button></div> : null}
      </> : !list.isError ? <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-12 text-center"><span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Brain className="size-5" /></span><h3 className="mt-4 text-sm font-medium">{filtered ? "没有找到这样的记忆" : "从一件希望 TA 记住的小事开始"}</h3><p className="mx-auto mt-3 max-w-sm text-xs leading-7 text-[var(--companion-muted)]">{filtered ? "试试更短的关键词，或调整分类与状态。" : "你可以主动记下一份喜好、边界或约定。单聊中积累的长期记忆，也会出现在这里。"}</p><Button type="button" variant="secondary" disabled={actions.busy} onClick={() => filtered ? resetFilters() : openEditor(null)} className="mt-5 h-9 rounded-full px-5 text-xs">{filtered ? "清空筛选" : "写下第一条记忆"}</Button></div> : null}
      <details className="mt-6 rounded-2xl border border-[var(--companion-border)] px-4 py-3 text-[11px] text-[var(--companion-dim)]"><summary className="w-fit cursor-pointer rounded-sm leading-6 outline-offset-4">这些记忆怎样参与陪伴？</summary><div className="mt-3 space-y-2 border-t border-[var(--companion-border)] pt-3 leading-7"><p>已启用的记忆会按重要度被选入这位伙伴的单聊和群聊上下文，并不保证每条记忆在每一轮都被使用。</p><p>停用可以随时恢复；删除会从记忆库移除。两者都不会删除原始聊天与会话摘要，也不会关闭后续聊天中的记忆形成。</p></div></details>
      {editor ? <MemoryEditorDialog key={editor.memory?.id ?? "new"} agent={agent} memory={editor.memory} busy={actions.busy} error={actions.error} onClose={() => { setEditor(null); actions.clearFeedback() }} onRestoreFocus={restoreFocus} onSave={async (input) => { const saved = editor.memory ? await actions.update(editor.memory, input) : await actions.create(input); if (saved) { setEditor(null); if (!editor.memory) resetFilters() } return saved }} /> : null}
      {deleting ? <MemoryDeleteDialog memory={deleting} busy={actions.busy} error={actions.error} onClose={() => { setDeleting(null); actions.clearFeedback() }} onRestoreFocus={restoreFocus} onConfirm={() => { void actions.remove(deleting).then((removed) => { if (removed) setDeleting(null) }) }} /> : null}
    </section>
  )
}
