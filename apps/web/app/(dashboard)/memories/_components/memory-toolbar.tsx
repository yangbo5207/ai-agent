"use client"

import { Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { memoryTypeLabel, type MemoryFilters } from "./memory-model"

type MemoryToolbarProps = {
  filters: MemoryFilters
  counts: { all: number; active: number; disabled: number } | null
  types: Array<{ type: string; count: number }>
  onChange: (patch: Partial<MemoryFilters>) => void
}

const selectClassName = "data-[size=default]:h-10 w-full min-w-0 rounded-xl border-[var(--companion-border)] bg-[var(--companion-panel)] text-xs text-[var(--companion-fg)] focus-visible:ring-[var(--companion-accent)]"
const popupClassName = "rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)] text-[var(--companion-fg)]"
const statuses = [
  { value: "all", label: "全部" },
  { value: "active", label: "已启用" },
  { value: "disabled", label: "已停用" },
] as const

export function MemoryToolbar({ filters, counts, types, onChange }: MemoryToolbarProps) {
  const hasCustomType = Boolean(filters.type) && !types.some((item) => item.type === filters.type)

  return (
    <div className={cn(styles.theme, "space-y-4")}>
      <div aria-label="筛选记忆状态" role="group" className="inline-flex max-w-full gap-1 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1">
        {statuses.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            aria-pressed={filters.status === value}
            onClick={() => onChange({ status: value })}
            className={cn("h-9 gap-2 rounded-xl px-3 text-xs sm:px-4", filters.status === value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]")}
          >{label}<span className="text-[10px] tabular-nums opacity-75">{counts ? counts[value] : "—"}</span></Button>
        ))}
      </div>

      <div className="grid min-w-0 grid-cols-2 gap-3 xl:grid-cols-[minmax(12rem,1fr)_minmax(9rem,12rem)_minmax(9rem,11rem)]">
        <div className="relative col-span-2 min-w-0 xl:col-span-1">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--companion-dim)]" />
          <Input
            aria-label="搜索记忆内容或分类"
            type="search"
            maxLength={120}
            value={filters.q}
            onChange={(event) => onChange({ q: event.currentTarget.value })}
            placeholder="搜索记忆内容或分类"
            className="h-10 rounded-xl border-[var(--companion-border)] bg-[var(--companion-panel)] pl-10 pr-10 text-sm text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-[var(--companion-accent)] [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.q ? <Button type="button" variant="ghost" size="icon-xs" aria-label="清空记忆搜索" onClick={() => onChange({ q: "" })} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full text-[var(--companion-dim)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]"><X aria-hidden="true" className="size-3.5" /></Button> : null}
        </div>

        <Select value={filters.type ? `type:${filters.type}` : "all"} onValueChange={(value) => onChange({ type: value === "all" ? "" : value.slice(5) })}>
          <SelectTrigger aria-label="按记忆分类筛选" className={selectClassName}><SelectValue placeholder="全部分类" /></SelectTrigger>
          <SelectContent className={cn(styles.theme, popupClassName)} position="popper">
            <SelectItem value="all" className="text-xs">全部分类</SelectItem>
            {hasCustomType ? <SelectItem value={`type:${filters.type}`} className="text-xs">{memoryTypeLabel(filters.type)}</SelectItem> : null}
            {types.map((item) => <SelectItem key={item.type} value={`type:${item.type}`} className="text-xs"><span className="truncate">{memoryTypeLabel(item.type)}</span><span className="ml-1 text-[var(--companion-dim)]">{item.count}</span></SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filters.sort} onValueChange={(value) => { if (value === "recent" || value === "important" || value === "oldest") onChange({ sort: value }) }}>
          <SelectTrigger aria-label="记忆排序方式" className={selectClassName}><SelectValue /></SelectTrigger>
          <SelectContent className={cn(styles.theme, popupClassName)} position="popper">
            <SelectItem value="recent" className="text-xs">最近更新</SelectItem>
            <SelectItem value="important" className="text-xs">重要度优先</SelectItem>
            <SelectItem value="oldest" className="text-xs">最早记录</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}
