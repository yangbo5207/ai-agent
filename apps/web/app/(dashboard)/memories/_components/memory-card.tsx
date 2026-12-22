"use client"

import type { AgentMemory } from "@repo/contracts"
import { Clock3, Link2, Pause, Play, SquarePen, Star, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { formatMemoryDate, memoryTypeLabel } from "./memory-model"

type MemoryCardProps = {
  memory: AgentMemory
  busy: boolean
  onEdit: () => void
  onToggle: () => void
  onDelete: () => void
}

export function MemoryCard({ memory, busy, onEdit, onToggle, onDelete }: MemoryCardProps) {
  const active = memory.status === "active"
  const deleted = memory.status === "deleted"
  const sourceLabel = memory.sourceMessage
    ? "关联了对话中的消息"
    : memory.sourceMessageId ? "来源消息暂不可用" : "未关联来源消息"

  return (
    <article
      aria-busy={busy}
      aria-label={`${memoryTypeLabel(memory.type)}记忆`}
      className={cn(styles.theme, "flex min-w-0 flex-col rounded-[22px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 transition-colors", active && "hover:border-[#594451]")}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="max-w-full truncate rounded-lg bg-[var(--companion-accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--companion-accent)]" title={memoryTypeLabel(memory.type)}>{memoryTypeLabel(memory.type)}</span>
        <span className={cn("ml-auto inline-flex shrink-0 items-center gap-1.5 text-[11px]", active ? "text-[var(--companion-muted)]" : "text-[var(--companion-dim)]")}>
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", active ? "bg-[var(--companion-accent)]" : "bg-[var(--companion-dim)]")} />
          {deleted ? "已删除" : active ? "已启用" : "已停用"}
        </span>
      </div>

      <p className="mb-5 mt-4 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-fg)]">{memory.content}</p>

      <div className="mt-auto space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-[11px] text-[var(--companion-dim)]">
          <span className="inline-flex items-center gap-2" aria-label={`重要度 ${memory.importance}，满分 5`}>
            <span>重要度</span>
            <span className="inline-flex gap-0.5" aria-hidden="true">{[1, 2, 3, 4, 5].map((level) => <Star key={level} className={cn("size-3", level <= memory.importance ? "fill-[var(--companion-accent)] text-[var(--companion-accent)]" : "text-[var(--companion-border)]")} />)}</span>
            <span className="tabular-nums">{memory.importance}/5</span>
          </span>
          <span className="inline-flex items-center gap-1.5"><Clock3 aria-hidden="true" className="size-3" /><time dateTime={new Date(memory.updatedAtMs).toISOString()} title={`更新时间：${formatMemoryDate(memory.updatedAtMs)}`}>{formatMemoryDate(memory.updatedAtMs)} 更新</time></span>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] leading-5 text-[var(--companion-dim)]"><Link2 aria-hidden="true" className="size-3 shrink-0" />{sourceLabel}</p>
        <div className="flex flex-wrap items-center gap-1 border-t border-[var(--companion-border)] pt-3">
          <Button
            id={`memory-edit-${memory.id}`}
            type="button"
            variant="ghost"
            className="mr-auto h-9 rounded-full px-3 text-xs text-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)]"
            disabled={busy || deleted}
            onClick={onEdit}
          ><SquarePen aria-hidden="true" className="size-3.5" />查看与编辑</Button>
          <Button
            type="button"
            variant="ghost"
            className="h-9 rounded-full px-3 text-xs text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]"
            disabled={busy || deleted}
            onClick={onToggle}
            aria-label={active ? "停用这条记忆" : "恢复这条记忆"}
          >{active ? <Pause aria-hidden="true" className="size-3.5" /> : <Play aria-hidden="true" className="size-3.5" />}{active ? "停用" : "恢复"}</Button>
          <Button
            id={`memory-delete-${memory.id}`}
            type="button"
            variant="ghost"
            className="h-9 rounded-full px-3 text-xs text-[var(--companion-danger)] hover:bg-[var(--companion-danger-bg)] hover:text-[var(--companion-danger)]"
            disabled={busy || deleted}
            onClick={onDelete}
            aria-label="删除这条记忆"
          ><Trash2 aria-hidden="true" className="size-3.5" />删除</Button>
        </div>
      </div>
    </article>
  )
}

export function MemoryCardSkeleton() {
  return (
    <div aria-hidden="true" className={cn(styles.theme, "rounded-[22px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 motion-safe:animate-pulse")}>
      <div className="flex justify-between gap-4"><div className="h-6 w-16 rounded-lg bg-[var(--companion-elevated)]" /><div className="h-5 w-12 rounded bg-[var(--companion-elevated)]" /></div>
      <div className="mb-6 mt-5 space-y-3"><div className="h-3.5 rounded bg-[var(--companion-elevated)]" /><div className="h-3.5 rounded bg-[var(--companion-elevated)]" /><div className="h-3.5 w-2/3 rounded bg-[var(--companion-elevated)]" /></div>
      <div className="mb-3 h-3 w-2/3 rounded bg-[var(--companion-elevated)]" /><div className="mb-4 h-3 w-1/2 rounded bg-[var(--companion-elevated)]" />
      <div className="flex justify-between gap-4 border-t border-[var(--companion-border)] pt-4"><div className="h-8 w-24 rounded-full bg-[var(--companion-elevated)]" /><div className="h-8 w-28 rounded-full bg-[var(--companion-elevated)]" /></div>
    </div>
  )
}
