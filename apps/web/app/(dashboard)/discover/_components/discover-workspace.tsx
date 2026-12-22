"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useInfiniteQuery } from "@tanstack/react-query"
import type { DiscoverSort } from "@repo/contracts"
import { ArrowRight, Compass, Heart, LoaderCircle, Plus, RefreshCw, Search, SlidersHorizontal, Sparkles, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { listDiscoverAgents } from "@/auth/discover"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { GrowthSuggestions } from "@/components/growth-suggestions"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { DiscoverCard, DiscoverCardPlaceholder } from "./discover-card"
import { useDiscoverActions } from "./use-discover-actions"

const discoveryIdeas = ["温柔", "日常", "幽默", "奇幻", "旅行", "音乐"]

export function DiscoverWorkspace() {
  const { profile } = useWebDashboardContext()
  return <DiscoverSession key={profile.id} userId={profile.id} />
}

function DiscoverSession({ userId }: { userId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const q = (searchParams.get("q") ?? "").trim().slice(0, 120)
  const sort: DiscoverSort = searchParams.get("sort") === "popular" ? "popular" : "newest"
  const favorites = searchParams.get("view") === "favorites"
  const [searchInput, setSearchInput] = useState(q)
  const actions = useDiscoverActions()
  useEffect(() => { setSearchInput(q) }, [q])

  function makeUrl(next: { q?: string; sort?: DiscoverSort; favorites?: boolean } = {}) {
    const params = new URLSearchParams()
    const query = (next.q ?? q).trim().slice(0, 120)
    const sorting = next.sort ?? sort
    if (query) params.set("q", query)
    if (sorting !== "newest") params.set("sort", sorting)
    if (next.favorites ?? favorites) params.set("view", "favorites")
    return params.size ? `/discover?${params}` : "/discover"
  }

  function setFilters(next: { q?: string; sort?: DiscoverSort; favorites?: boolean }) {
    actions.clearError()
    router.replace(makeUrl(next), { scroll: false })
  }

  const list = useInfiniteQuery({
    queryKey: ["discover", "list", userId, { q, sort, favorites }],
    queryFn: ({ pageParam, signal }) => listDiscoverAgents({ q, sort, favorites, ...(pageParam ? { cursor: pageParam } : {}) }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: 1,
  })
  const agents = useMemo(() => {
    const entries = new Map((list.data?.pages.flatMap((page) => page.items) ?? []).map((agent) => [agent.id, agent]))
    return [...entries.values()].filter((agent) => !favorites || agent.isFavorite)
  }, [favorites, list.data])
  const total = list.data?.pages[0]?.total ?? 0
  const hasFilters = Boolean(q || favorites || sort !== "newest")
  const returnTo = makeUrl()
  const actionPending = actions.pendingFavoriteId !== null || actions.startingId !== null

  return (
    <DashboardShell appearance="companion" hideHeader title="发现伙伴">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <Compass className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">发现伙伴</h1>
        <Link href="/create-agent-companion" className={cn(styles.accentLink, "ml-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-[#51404c] bg-[var(--companion-accent-soft)] px-4 text-xs hover:bg-[#4a3545]")}><Plus className="size-3.5" />创建伙伴</Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1480px] px-4 pb-10 pt-7 sm:px-7 sm:pt-10 lg:px-10">
          <section className="relative isolate mb-8 overflow-hidden rounded-[28px] border border-[#44343f] bg-[linear-gradient(115deg,#2c232d,#1d1d26_65%,#242433)] px-6 py-7 sm:px-9 sm:py-9">
            <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-72 rounded-full border border-[var(--companion-accent)]/10" /><span aria-hidden="true" className="pointer-events-none absolute -right-3 -top-7 size-44 rounded-full border border-[var(--companion-accent)]/10" />
            <p className="flex items-center gap-2 text-[10px] tracking-[0.22em] text-[var(--companion-accent)]"><Sparkles className="size-3.5" />为日常，留一个新的相遇</p>
            <h2 className="mt-4 text-2xl font-medium leading-relaxed tracking-tight text-[var(--companion-fg)] sm:text-3xl">此刻，想和怎样的人聊聊？</h2>
            <p className="mt-3 max-w-xl text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">从一个名字、一种性格，或共同的兴趣开始。<br className="sm:hidden" />先读读 TA 的故事，再决定要不要说声你好。</p>
          </section>

          {!q && !favorites && !searchParams.get("sort") ? <div className="mb-8"><GrowthSuggestions /></div> : null}

          <div className="space-y-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
              <form role="search" className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1.5 pl-4 transition-colors focus-within:border-[#806176]" onSubmit={(event) => { event.preventDefault(); setFilters({ q: searchInput }) }}>
                <Search className="size-4 shrink-0 text-[var(--companion-dim)]" /><label htmlFor="discover-search" className="sr-only">搜索伙伴名称、介绍或创作者</label>
                <input id="discover-search" type="search" autoComplete="off" maxLength={120} value={searchInput} onChange={(event) => setSearchInput(event.currentTarget.value)} placeholder="搜索名字、性格、兴趣或创作者" className="h-9 min-w-0 flex-1 bg-transparent text-sm text-[var(--companion-fg)] outline-none placeholder:text-[var(--companion-dim)] [&::-webkit-search-cancel-button]:appearance-none" />
                {searchInput ? <button type="button" aria-label="清空搜索" className="flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--companion-dim)] hover:bg-[var(--companion-hover)]" onClick={() => { setSearchInput(""); setFilters({ q: "" }) }}><X className="size-3.5" /></button> : null}
                <Button type="submit" className="h-9 shrink-0 rounded-xl bg-[var(--companion-accent)] px-4 text-xs text-[var(--companion-accent-strong)] hover:bg-[#efc9db]">搜索</Button>
              </form>
              <div className="flex items-center justify-between gap-3 xl:shrink-0">
                <div className="flex gap-1 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1" role="group" aria-label="伙伴范围">
                  {([false, true] as const).map((value) => <button key={String(value)} type="button" aria-pressed={favorites === value} onClick={() => setFilters({ favorites: value })} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[11px] transition-colors", favorites === value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-elevated)]")}>{value ? <Heart className="size-3" /> : <Compass className="size-3" />}{value ? "我的收藏" : "全部伙伴"}</button>)}
                </div>
                <label className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-2.5 text-[11px] text-[var(--companion-muted)]"><SlidersHorizontal className="size-3.5" /><span className="sr-only">排序方式</span><select value={sort} onChange={(event) => setFilters({ sort: event.currentTarget.value === "popular" ? "popular" : "newest" })} className="min-w-0 cursor-pointer bg-[var(--companion-panel)] py-1 pr-1 outline-none focus-visible:ring-1 focus-visible:ring-[var(--companion-accent)]"><option value="newest">最近发布</option><option value="popular">最多收藏</option></select></label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2"><span className="mr-1 text-[10px] text-[var(--companion-dim)]">试试这些关键词</span>{discoveryIdeas.map((idea) => <button type="button" key={idea} onClick={() => setFilters({ q: idea })} aria-pressed={q === idea} className={cn("rounded-full border px-3 py-1.5 text-[11px] transition-colors", q === idea ? "border-[#705363] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "border-[var(--companion-border)] text-[var(--companion-muted)] hover:border-[#705363] hover:text-[var(--companion-accent)]")}>{idea}</button>)}</div>
          </div>

          <div className="mb-5 mt-8 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-medium">{q ? `关于「${q}」` : favorites ? "留给下次相遇" : "等你认识的伙伴"}<span className="ml-2 text-[11px] font-normal text-[var(--companion-dim)]" aria-live="polite">{list.isPending ? "正在寻找…" : list.data ? `${total} 位` : ""}</span></h2>
            {hasFilters ? <button type="button" className="inline-flex items-center gap-1 text-[11px] text-[var(--companion-muted)] hover:text-[var(--companion-accent)]" onClick={() => { setSearchInput(""); setFilters({ q: "", sort: "newest", favorites: false }) }}><X className="size-3" />重置筛选</button> : <p className="text-[10px] text-[var(--companion-dim)]">公开创作 · 独立陪伴</p>}
          </div>
          {list.isError ? <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-4 text-xs leading-6 text-[var(--companion-danger)]"><p className="mr-auto">{list.data ? "最新列表读取失败，当前内容仍可浏览。" : "暂时无法读取伙伴列表，请稍后重试。"}</p><Button type="button" variant="ghost" disabled={list.isFetching} onClick={() => { void list.refetch() }} className="rounded-full text-xs"><RefreshCw className="size-3.5" />重新加载</Button></div> : null}

          {list.isPending ? <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" aria-label="正在加载伙伴" aria-busy="true">{Array.from({ length: 8 }, (_, index) => <DiscoverCardPlaceholder key={index} />)}</div> : agents.length ? <>
            <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {agents.map((agent) => <DiscoverCard key={agent.id} agent={agent} returnTo={returnTo} favoriteDisabled={actionPending} startingDisabled={actionPending} isFavoriting={actions.pendingFavoriteId === agent.id} isStarting={actions.startingId === agent.id} onFavorite={() => actions.toggleFavorite(agent)} onStart={() => actions.startChat(agent)} />)}
            </div>
            <div className="mt-8 flex flex-col items-center gap-3">
              <p className="text-[11px] text-[var(--companion-dim)]">已展示 {agents.length} / {total} 位伙伴</p>
              {list.hasNextPage ? <Button type="button" variant="outline" className="h-10 rounded-full border-[var(--companion-border)] px-7 text-xs" disabled={list.isFetching} onClick={() => { void list.fetchNextPage() }}>{list.isFetchingNextPage ? <LoaderCircle className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}{list.isFetchingNextPage ? "正在寻找更多…" : "认识更多伙伴"}</Button> : <span className="text-[10px] text-[var(--companion-dim)]">这次的相遇都在这里了</span>}
            </div>
          </> : !list.isError ? <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-16 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]">{favorites ? <Heart className="size-6" /> : <Compass className="size-6" />}</span>
            <h3 className="mt-5 text-base font-medium">{q ? "还没遇见匹配的伙伴" : favorites ? "把感兴趣的伙伴留在这里" : "第一份公开的陪伴，等你带来"}</h3>
            <p className="mx-auto mt-3 max-w-sm text-xs leading-7 text-[var(--companion-muted)]">{q ? "试试短一些的关键词，或清空搜索看看其他伙伴。" : favorites ? "点击角色卡片上的爱心，就能在这里再次找到 TA。" : "目前还没有公开且已发布的伙伴。创建一个角色，选择公开，让新的相遇从这里开始。"}</p>
            {q || favorites ? <Button type="button" variant="secondary" className="mt-6 h-10 rounded-full px-6 text-xs" onClick={() => { setSearchInput(""); setFilters({ q: "", favorites: false }) }}>浏览全部伙伴<ArrowRight className="size-3.5" /></Button> : <Link href="/create-agent-companion" className={cn(styles.primaryLink, "mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent)] px-6 text-xs font-medium hover:bg-[#efc9db]")}><Plus className="size-3.5" />创建伙伴</Link>}
          </div> : null}
          <div className="mt-10 flex flex-col gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><p className="text-sm font-medium">心里已经有了 TA 的样子？</p><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">从一句描述开始，创造自己的伙伴，也可以让更多人认识 TA。</p></div><Link href="/create-agent-companion" className={cn(styles.accentLink, "inline-flex shrink-0 items-center gap-2 text-xs")}><Sparkles className="size-3.5" />去创造一次相遇<ArrowRight className="size-3.5" /></Link></div>
        </div>
      </div>
      {actions.error ? <div role="alert" className="flex shrink-0 items-start gap-3 border-t border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-xs leading-6 text-[var(--companion-danger)] sm:px-7"><p className="min-w-0 flex-1 break-words">{actions.error}</p><button type="button" aria-label="关闭提示" onClick={actions.clearError} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3.5" /></button></div> : null}
    </DashboardShell>
  )
}
