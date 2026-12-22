"use client"

import Link from "next/link"
import { useEffect, useId, useState } from "react"
import { Archive, ArrowRight, ChevronDown, Compass, Heart, LayoutGrid, List, MessageCircle, PencilLine, Pin, Plus, Search, X } from "lucide-react"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { libraryViews, type LibraryFilters, type LibrarySort, type LibraryView, type LibraryVisibility } from "./library-model"

type LibraryToolbarProps = {
  filters: LibraryFilters
  counts: Record<LibraryView, number> | null
  onChange: (patch: Partial<LibraryFilters>) => void
}

const selectClassName = "h-9 w-full appearance-none rounded-full border border-[var(--companion-border)] bg-[var(--companion-panel)] pl-3 pr-8 text-xs text-[var(--companion-fg)] outline-offset-2 focus-visible:outline-2"

export function LibraryToolbar({ filters, counts, onChange }: LibraryToolbarProps) {
  const [searchInput, setSearchInput] = useState(filters.q)
  const searchId = useId()
  const visibilityId = useId()
  const sortId = useId()

  useEffect(() => { setSearchInput(filters.q) }, [filters.q])

  return (
    <div className="space-y-5">
      <form role="search" aria-label="搜索我的伙伴" className="flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1.5 pl-4 focus-within:border-[#76586d]" onSubmit={(event) => { event.preventDefault(); onChange({ q: searchInput.trim() }) }}>
        <Search aria-hidden="true" className="size-4 shrink-0 text-[var(--companion-dim)]" />
        <label htmlFor={searchId} className="sr-only">搜索伙伴名称、简介或最近一句对话</label>
        <input id={searchId} type="search" autoComplete="off" value={searchInput} maxLength={120} onChange={(event) => setSearchInput(event.target.value)} placeholder="搜索名字、简介或最近一句对话" className="h-10 min-w-0 flex-1 border-0 bg-transparent text-xs text-[var(--companion-fg)] outline-none placeholder:text-[var(--companion-dim)] [&::-webkit-search-cancel-button]:appearance-none sm:text-sm" />
        {searchInput || filters.q ? <button type="button" aria-label="清空搜索" title="清空搜索" onClick={() => { setSearchInput(""); onChange({ q: "" }) }} className="flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] transition-colors hover:bg-[var(--companion-hover)] focus-visible:outline-2"><X className="size-3.5" /></button> : null}
        <button type="submit" className="h-10 shrink-0 rounded-xl bg-[var(--companion-accent-soft)] px-4 text-xs font-medium text-[var(--companion-accent)] transition-colors hover:bg-[#4a3545] focus-visible:outline-2 focus-visible:outline-offset-2">搜索</button>
      </form>

      <div className="flex flex-col gap-4 border-b border-[var(--companion-border)] pb-4 xl:flex-row xl:items-end xl:justify-between">
        <div role="group" aria-label="伙伴范围" className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1">
          {libraryViews.map((view) => (
            <button key={view.value} type="button" aria-pressed={filters.view === view.value} onClick={() => onChange({ view: view.value })} className={cn("inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2", filters.view === view.value ? "border-[#614958] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "border-transparent text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]")}>
              {view.label}<span className={cn("min-w-4 text-center text-[10px] tabular-nums", filters.view === view.value ? "text-[var(--companion-accent)]/75" : "text-[var(--companion-dim)]")}>{counts === null ? "—" : counts[view.value]}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 sm:gap-3">
          <div className="min-w-28 flex-1 sm:flex-none">
            <label htmlFor={visibilityId} className="mb-1.5 block pl-3 text-[10px] text-[var(--companion-dim)]">可见性</label>
            <div className="relative"><select id={visibilityId} value={filters.visibility} onChange={(event) => onChange({ visibility: event.target.value as LibraryVisibility })} className={selectClassName}><option value="all">全部可见性</option><option value="private">仅自己可见</option><option value="public">公开设定</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-3 size-3.5 text-[var(--companion-dim)]" /></div>
          </div>
          <div className="min-w-40 flex-1 sm:flex-none">
            <label htmlFor={sortId} className="mb-1.5 block pl-3 text-[10px] text-[var(--companion-dim)]">排序</label>
            <div className="relative"><select id={sortId} value={filters.sort} onChange={(event) => onChange({ sort: event.target.value as LibrarySort })} className={selectClassName}><option value="recent">最近互动 · 置顶优先</option><option value="created">最近创建</option><option value="name">名称排序</option></select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-3 size-3.5 text-[var(--companion-dim)]" /></div>
          </div>
          <div role="group" aria-label="显示方式" className="flex h-9 shrink-0 items-center rounded-full border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1">
            <button type="button" aria-label="网格显示" title="网格显示" aria-pressed={filters.layout === "grid"} onClick={() => onChange({ layout: "grid" })} className={cn("flex h-7 w-8 items-center justify-center rounded-full transition-colors focus-visible:outline-2", filters.layout === "grid" ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-dim)] hover:text-[var(--companion-fg)]")}><LayoutGrid className="size-3.5" /></button>
            <button type="button" aria-label="列表显示" title="列表显示" aria-pressed={filters.layout === "list"} onClick={() => onChange({ layout: "list" })} className={cn("flex h-7 w-8 items-center justify-center rounded-full transition-colors focus-visible:outline-2", filters.layout === "list" ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-dim)] hover:text-[var(--companion-fg)]")}><List className="size-3.5" /></button>
          </div>
        </div>
      </div>
    </div>
  )
}

const emptyViewContent = {
  all: { title: "这里暂时安静了下来", description: "归档的伙伴可以在「已归档」中找回，也可以创建一位新伙伴，开启新的日常。", icon: Heart },
  published: { title: "还没有可以聊天的伙伴", description: "完成草稿并启用伙伴后，就可以从这里开启对话。", icon: MessageCircle },
  pinned: { title: "把常聊的伙伴放在前面", description: "打开伙伴卡片上的管理菜单，选择「置顶伙伴」。TA 也会在首页对话列表中优先出现。", icon: Pin },
  draft: { title: "还没有待完成的草稿", description: "未启用的伙伴会留在这里。等你准备好了，再完善资料、开始聊天。", icon: PencilLine },
  archived: { title: "归档的伙伴会留在这里", description: "暂时不聊的伙伴可以先归档，对话记录会保留。想念时，随时恢复陪伴。", icon: Archive },
} satisfies Record<LibraryView, { title: string; description: string; icon: typeof Heart }>

export function LibraryEmpty({ isNew, view, hasFilters, onReset }: {
  isNew: boolean
  view: LibraryView
  hasFilters: boolean
  onReset: () => void
}) {
  const content = isNew
    ? { title: "让第一位伙伴，走进你的日常", description: "创造心中那个人，或去发现页认识一位伙伴。你们的对话与记忆，只属于你们。", icon: Heart }
    : hasFilters
      ? { title: "暂时没有匹配的伙伴", description: "换一个关键词，或清除筛选，再看看熟悉的面孔。", icon: Search }
      : emptyViewContent[view]
  const Icon = content.icon

  return (
    <section className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-5 py-14 text-center sm:py-20">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Icon className="size-6" /></span>
      <h2 className="mt-5 text-base font-medium text-[var(--companion-fg)] sm:text-lg">{content.title}</h2>
      <p className="mx-auto mt-3 max-w-sm text-xs leading-7 text-[var(--companion-muted)]">{content.description}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {isNew ? <>
          <Link href="/create-agent-companion" className={cn(styles.primaryLink, "inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent)] px-5 text-xs font-medium transition-colors hover:bg-[#efc9db]")}><Plus className="size-3.5" />创建我的伙伴</Link>
          <Link href="/discover" className={cn(styles.textLink, "inline-flex h-10 items-center gap-2 rounded-full border border-[var(--companion-border)] px-5 text-xs transition-colors hover:bg-[var(--companion-hover)]")}><Compass className="size-3.5" />去发现伙伴</Link>
        </> : hasFilters ? <button type="button" onClick={onReset} className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent-soft)] px-5 text-xs text-[var(--companion-accent)] transition-colors hover:bg-[#4a3545]">清除筛选<ArrowRight className="size-3.5" /></button> : view === "all" ? <Link href="/create-agent-companion" className={cn(styles.accentLink, "inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent-soft)] px-5 text-xs transition-colors hover:bg-[#4a3545]")}><Plus className="size-3.5" />创建新伙伴</Link> : <button type="button" onClick={onReset} className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--companion-accent-soft)] px-5 text-xs text-[var(--companion-accent)] transition-colors hover:bg-[#4a3545]">查看我的伙伴<ArrowRight className="size-3.5" /></button>}
      </div>
    </section>
  )
}
