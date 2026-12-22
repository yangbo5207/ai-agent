"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import type { CompanionLibraryItem } from "@repo/contracts"
import { Check, Compass, Heart, LoaderCircle, Plus, RefreshCw, Sparkles, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { getCompanionLibrary } from "@/auth/companion-library"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { CompanionCard, CompanionCardSkeleton } from "./companion-card"
import { CompanionConfirmationDialog, type CompanionConfirmation } from "./companion-confirmation"
import { LibraryEmpty, LibraryToolbar } from "./library-controls"
import { libraryUrl, libraryViews, matchesLibraryView, readLibraryFilters, sortLibraryAgents, type LibraryFilters, type LibraryView } from "./library-model"
import { useCompanionActions } from "./use-companion-actions"

export function CompanionsWorkspace() {
  const { profile } = useWebDashboardContext()
  return <CompanionsSession key={profile.id} userId={profile.id} />
}

function CompanionsSession({ userId }: { userId: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const filters = readLibraryFilters(searchParams)
  const { q, view, sort, visibility, layout } = filters
  const [visibleCount, setVisibleCount] = useState(24)
  const [confirmation, setConfirmation] = useState<CompanionConfirmation | null>(null)
  const actionTrigger = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const actions = useCompanionActions(userId)
  useEffect(() => { setVisibleCount(24) }, [q, view, sort, visibility])

  const library = useQuery({
    queryKey: ["companion-library", userId],
    queryFn: ({ signal }) => getCompanionLibrary(signal),
    staleTime: 0,
    retry: 1,
  })
  const items = library.data?.items
  const filtered = useMemo(() => {
    const term = q.toLocaleLowerCase()
    return (items ?? []).filter((agent) => matchesLibraryView(agent, view)
      && (visibility === "all" || agent.visibility === visibility)
      && (!term || [agent.name, agent.headline, agent.description, agent.lastMessage ?? ""].some((value) => value.toLocaleLowerCase().includes(term))))
      .sort((a, b) => sortLibraryAgents(a, b, sort))
  }, [items, q, view, visibility, sort])
  const counts = useMemo(() => Object.fromEntries(libraryViews.map((item) => [item.value, (items ?? []).filter((agent) => matchesLibraryView(agent, item.value)).length])) as Record<LibraryView, number>, [items])
  const hasFilters = Boolean(q || visibility !== "all")
  const resetAvailable = hasFilters || view !== "all" || sort !== "recent"
  const gridClassName = layout === "grid" ? "grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4" : "grid gap-3"
  const returnTo = libraryUrl(filters)

  function setFilters(patch: Partial<LibraryFilters>) {
    router.replace(libraryUrl({ ...filters, ...patch }), { scroll: false })
  }

  function resetFilters() {
    setFilters({ q: "", view: "all", sort: "recent", visibility: "all" })
  }

  function ask(kind: CompanionConfirmation["kind"], agent: CompanionLibraryItem) {
    actions.clearFeedback()
    actionTrigger.current = document.getElementById(`companion-${kind === "start" ? "start" : "menu"}-${agent.id}`)
    setConfirmation({ kind, agent })
  }

  async function confirmAction() {
    if (!confirmation) return
    const { agent, kind } = confirmation
    const done = kind === "start" ? await actions.start(agent)
      : kind === "restore" ? await actions.update(agent, { archived: false }, `${agent.name}已回到我的伙伴。`)
      : kind === "publish" ? await actions.update(agent, { visibility: "public" }, agent.status === "published" ? `${agent.name}已公开到发现页。` : `${agent.name}已设为公开，启用后会出现在发现页。`)
      : await actions.update(agent, { archived: true }, `${agent.name}已归档，聊天和记忆已保留。`)
    if (done) setConfirmation(null)
  }

  function restoreOrArchive(agent: CompanionLibraryItem) {
    if (!agent.archived) ask("archive", agent)
    else if (agent.status === "archived" && agent.visibility === "public") ask("restore", agent)
    else void actions.update(agent, { archived: false }, `${agent.name}已回到我的伙伴。`)
  }

  return (
    <DashboardShell appearance="companion" hideHeader title="我的伙伴">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <Heart className="size-4 text-[var(--companion-accent)]" /><h1 ref={heading} tabIndex={-1} className="text-sm font-semibold tracking-wide outline-offset-4">我的伙伴</h1>
        <Link href="/discover" className={cn(styles.textLink, "ml-auto hidden items-center gap-1.5 px-2 text-xs sm:inline-flex")}><Compass className="size-3.5" />发现伙伴</Link>
        <Link href="/create-agent-companion" className={cn(styles.primaryLink, "ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--companion-accent)] px-4 text-xs font-medium hover:bg-[#efc9db] sm:ml-1")}><Plus className="size-3.5" />创建伙伴</Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <section className="mb-7 flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Sparkles className="size-3.5" />每一份陪伴，都有自己的位置</p>
              <h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">熟悉的 TA，都在这里</h2>
              <p className="mt-3 text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">接着聊聊，打磨一个新角色，或把暂时不想打扰的陪伴收起来。</p>
            </div>
            <Link href="/discover" className={cn(styles.accentLink, "inline-flex items-center gap-2 rounded-full border border-[var(--companion-border)] px-4 py-2.5 text-xs sm:hidden")}><Compass className="size-3.5" />去发现新的伙伴</Link>
          </section>
          <LibraryToolbar filters={filters} counts={items ? counts : null} onChange={setFilters} />
          <div className="mb-4 mt-5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--companion-dim)]">
            <p aria-live="polite">{library.isPending ? "正在整理你的伙伴…" : items ? `${filtered.length} 位伙伴${view === "all" ? " · 已归档单独收纳" : ""}` : "暂时无法读取伙伴"}{q ? ` · 关于「${q}」` : ""}{library.isFetching && !library.isPending ? <LoaderCircle aria-label="正在更新" className="ml-2 inline size-3 animate-spin" /> : null}</p>
            {resetAvailable ? <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 hover:text-[var(--companion-accent)]"><X className="size-3" />重置筛选</button> : <span>置顶与归档同步到首页</span>}
          </div>
          {view === "archived" ? <p className="mb-5 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 py-3 text-xs leading-6 text-[var(--companion-muted)]">只是暂时收起，聊天和记忆都还在。恢复后，可以从熟悉的话题继续。</p> : null}
          {library.isError ? <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-4 text-xs leading-6 text-[var(--companion-danger)]">
            <p className="mr-auto">{items ? "最新内容读取失败，已加载的伙伴仍可查看。" : "暂时无法读取伙伴列表，请稍后重试。"}</p>
            <Button type="button" variant="ghost" className="rounded-full text-xs" disabled={library.isFetching} onClick={() => { void library.refetch() }}><RefreshCw className="size-3.5" />重新加载</Button>
          </div> : null}
          {library.isPending ? <div className={gridClassName} aria-label="正在加载伙伴" aria-busy="true">{Array.from({ length: layout === "grid" ? 8 : 5 }, (_, index) => <CompanionCardSkeleton key={index} layout={layout} />)}</div> : filtered.length ? <>
            <div className={gridClassName}>
              {filtered.slice(0, visibleCount).map((agent) => <CompanionCard key={agent.id} agent={agent} layout={layout} returnTo={returnTo} busy={actions.busy} pending={actions.pendingId === agent.id}
                onStart={() => { if (agent.status !== "published") ask("start", agent); else void actions.start(agent) }}
                onPin={() => { void actions.update(agent, { pinned: !agent.pinned }, agent.pinned ? `已取消${agent.name}的置顶。` : `${agent.name}已置顶，首页也会同步。`) }}
                onArchive={() => restoreOrArchive(agent)}
                onVisibility={() => { if (agent.visibility === "private") ask("publish", agent); else void actions.update(agent, { visibility: "private" }, `${agent.name}已设为仅自己可见。`) }}
              />)}
            </div>
            {visibleCount < filtered.length ? <div className="mt-7 text-center"><Button type="button" variant="outline" className="h-10 rounded-full px-6 text-xs" onClick={() => setVisibleCount((count) => count + 24)}><Plus className="size-3.5" />显示更多伙伴（{Math.min(visibleCount, filtered.length)} / {filtered.length}）</Button></div> : null}
          </> : !library.isError ? <LibraryEmpty isNew={items?.length === 0} view={view} hasFilters={hasFilters} onReset={resetFilters} /> : null}
        </div>
      </div>
      {actions.error || actions.notice ? <div role={actions.error ? "alert" : "status"} className={cn("flex shrink-0 items-start gap-3 border-t px-4 py-3 text-xs leading-6 sm:px-7", actions.error ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>
        {!actions.error ? <Check className="mt-1 size-4 shrink-0" /> : null}<p className="min-w-0 flex-1 break-words">{actions.error || actions.notice}</p><button type="button" aria-label="关闭提示" onClick={actions.clearFeedback} className="flex size-7 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3.5" /></button>
      </div> : null}
      {confirmation ? <CompanionConfirmationDialog confirmation={confirmation} returnTo={returnTo} busy={actions.busy} error={actions.error}
        onClose={() => { setConfirmation(null); actions.clearFeedback() }} onConfirm={() => { void confirmAction() }}
        onRestoreFocus={() => { if (actionTrigger.current?.isConnected) actionTrigger.current.focus(); else heading.current?.focus() }}
      /> : null}
    </DashboardShell>
  )
}
