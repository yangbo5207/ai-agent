"use client"

import Link from "next/link"
import { useId, useMemo, useState } from "react"
import type { CompanionLibraryItem } from "@repo/contracts"
import { ChevronDown, Heart, Search, X } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

function companionState(agent: CompanionLibraryItem) {
  return agent.archived || agent.status === "archived" ? "已归档 · 记忆仍保留" : agent.status === "draft" ? "草稿伙伴" : "陪伴中的伙伴"
}

export function MemoryCompanions({ agents, selectedId, onSelect }: { agents: CompanionLibraryItem[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const [q, setQ] = useState("")
  const [limit, setLimit] = useState(12)
  const mobileId = useId()
  const entries = useMemo(() => [...agents].sort((a, b) => Number(a.archived) - Number(b.archived) || Number(b.pinned) - Number(a.pinned) || b.updatedAtMs - a.updatedAtMs), [agents])
  const filtered = entries.filter((agent) => agent.name.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
  const displayed = filtered.slice(0, limit)
  const selected = !q ? entries.find((agent) => agent.id === selectedId && !displayed.some((item) => item.id === agent.id)) : undefined

  return (
    <aside className="min-w-0 lg:sticky lg:top-7">
      <div className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-4 lg:hidden">
        <label htmlFor={mobileId} className="mb-2 block text-[11px] text-[var(--companion-muted)]">与哪位伙伴的记忆</label>
        <select id={mobileId} value={selectedId ?? ""} onChange={(event) => onSelect(event.target.value)} className="h-10 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm outline-offset-4">
          <option value="" disabled>选择一位伙伴</option>
          {entries.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}{agent.archived ? " · 已归档" : agent.status === "draft" ? " · 草稿" : ""}</option>)}
        </select>
      </div>
      <div className="hidden overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] lg:block">
        <div className="border-b border-[var(--companion-border)] px-4 py-4">
          <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 text-xs font-medium"><Heart aria-hidden="true" className="size-3.5 text-[var(--companion-accent)]" />与谁的记忆</h2><span className="text-[10px] text-[var(--companion-dim)]">{agents.length} 位</span></div>
          <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--companion-dim)]" /><Input aria-label="搜索伙伴名称" placeholder="找一位熟悉的伙伴" value={q} maxLength={120} onChange={(event) => { setQ(event.target.value); setLimit(12) }} className="h-9 rounded-xl pl-8 pr-8 text-xs dark:bg-[var(--companion-bg)]" />{q ? <button type="button" aria-label="清空伙伴搜索" onClick={() => setQ("")} className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]"><X className="size-3" /></button> : null}</div>
        </div>
        <div className="max-h-[calc(100svh-24rem)] min-h-32 overflow-y-auto p-2 [scrollbar-width:thin]">
          {[...(selected ? [selected] : []), ...displayed].map((agent) => <button type="button" key={agent.id} onClick={() => onSelect(agent.id)} aria-pressed={agent.id === selectedId} className={cn("mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors", agent.id === selectedId ? "bg-[var(--companion-accent-soft)]" : "hover:bg-[var(--companion-hover)]")}>
            <AgentAvatar imageKey={agent.imageKey} name={agent.name} className="size-9 rounded-full border-[var(--companion-border)] text-[11px]" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" />
            <span className="min-w-0"><span className={cn("block truncate text-xs font-medium", agent.id === selectedId && "text-[var(--companion-accent)]")}>{agent.name}</span><span className="mt-1 block truncate text-[10px] text-[var(--companion-dim)]">{companionState(agent)}</span></span>
          </button>)}
          {!filtered.length ? <p className="px-3 py-8 text-center text-xs leading-6 text-[var(--companion-muted)]">没有找到这个名字，<br />试试更短的关键词。</p> : null}
          {filtered.length > limit ? <Button type="button" variant="ghost" className="mt-1 w-full rounded-xl text-[11px] text-[var(--companion-muted)]" onClick={() => setLimit((value) => value + 12)}><ChevronDown className="size-3.5" />显示更多伙伴</Button> : null}
        </div>
        <Link href="/companions" className={cn(styles.textLink, "block border-t border-[var(--companion-border)] px-4 py-3 text-center text-[11px]")}>管理我的伙伴</Link>
      </div>
      <p className="mt-4 hidden px-3 text-[11px] leading-6 text-[var(--companion-dim)] lg:block">记忆按伙伴分别保存。<br />已归档的伙伴，也可以在这里整理记忆。</p>
    </aside>
  )
}
