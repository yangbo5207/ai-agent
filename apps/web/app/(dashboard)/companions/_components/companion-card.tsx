"use client"

import Link from "next/link"
import { useRef } from "react"
import type { CompanionLibraryItem } from "@repo/contracts"
import { Archive, ArchiveRestore, Earth, ExternalLink, LoaderCircle, LockKeyhole, MessageCircle, MoreHorizontal, Pencil, Pin, PinOff } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { CompanionPortrait } from "./companion-portrait"

type CompanionCardProps = {
  agent: CompanionLibraryItem
  returnTo: string
  layout: "grid" | "list"
  busy: boolean
  pending: boolean
  onStart: () => void
  onPin: () => void
  onArchive: () => void
  onVisibility: () => void
}

const messageDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
const fullDate = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })

function CompanionActions({ agent, busy, pending, onPin, onArchive, onVisibility }: Pick<CompanionCardProps, "agent" | "busy" | "pending" | "onPin" | "onArchive" | "onVisibility">) {
  const opensConfirmation = useRef(false)

  return (
    <DropdownMenu onOpenChange={(open) => { if (open) opensConfirmation.current = false }}>
      <DropdownMenuTrigger asChild>
        <button id={`companion-menu-${agent.id}`} type="button" disabled={busy} aria-label={`管理${agent.name}`} title="管理伙伴" className="flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-50">
          {pending ? <LoaderCircle className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={(event) => { if (opensConfirmation.current) event.preventDefault(); opensConfirmation.current = false }} className={cn(styles.theme, "dark w-48 rounded-xl border border-[var(--companion-border)] p-1.5 shadow-xl")}>
        <DropdownMenuLabel className="truncate px-2 py-1.5">{agent.name}</DropdownMenuLabel>
        <DropdownMenuItem disabled={busy} onSelect={onPin} className="gap-2 px-2 py-2">
          {agent.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}{agent.pinned ? "取消置顶" : "置顶伙伴"}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={busy} onSelect={() => { opensConfirmation.current = agent.visibility === "private"; onVisibility() }} className="gap-2 px-2 py-2">
          {agent.visibility === "public" ? <LockKeyhole className="size-3.5" /> : <Earth className="size-3.5" />}{agent.visibility === "public" ? "设为私密" : "设为公开"}
        </DropdownMenuItem>
        {agent.visibility === "public" && agent.status === "published" ? (
          <DropdownMenuItem asChild disabled={busy} className="gap-2 px-2 py-2">
            <Link href={`/discover/detail?${new URLSearchParams({ agentId: agent.id, returnTo: "/discover" })}`}><ExternalLink className="size-3.5" />查看公开资料</Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={busy} onSelect={() => { opensConfirmation.current = !agent.archived || (agent.status === "archived" && agent.visibility === "public"); onArchive() }} className="gap-2 px-2 py-2">
          {agent.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}{agent.archived ? "恢复伙伴" : "归档伙伴"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CompanionCard({ agent, returnTo, layout, busy, pending, onStart, onPin, onArchive, onVisibility }: CompanionCardProps) {
  const isList = layout === "list"
  const editHref = `/agents/detail?${new URLSearchParams({ agentId: agent.id, returnTo })}`
  const statusLabel = agent.archived ? "已归档" : agent.status === "draft" ? "草稿" : "可聊天"
  const startLabel = agent.archived ? "恢复并聊天" : agent.status === "draft" ? "启用并聊天" : agent.messageCount > 0 ? "继续聊天" : "开始聊天"
  const lastMessageDate = agent.lastMessageAtMs ? new Date(agent.lastMessageAtMs) : null

  return (
    <article aria-busy={pending} className={cn("group flex min-w-0 overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] transition-colors hover:border-[#655061]", isList ? "flex-row" : "flex-col sm:rounded-3xl")}>
      <div className={cn("relative shrink-0 overflow-hidden", isList ? "w-24 sm:w-36" : "aspect-[4/3] w-full")}>
        <Link href={editHref} aria-label={`查看${agent.name}的资料`} className="absolute inset-0 block outline-offset-[-3px]">
          <CompanionPortrait agentId={agent.id} imageKey={agent.imageKey} name={agent.name} className="size-full" imageClassName="transition-transform duration-500 motion-safe:group-hover:scale-[1.035]" />
        </Link>
        {agent.pinned ? <span title="已置顶" className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/45 px-2 py-1 text-[10px] text-white backdrop-blur-sm"><Pin className="size-3 fill-current" /><span className={cn(isList && "hidden sm:inline")}>置顶</span></span> : null}
      </div>

      <div className={cn("flex min-w-0 flex-1 flex-col p-3 sm:p-4", isList && "sm:px-5")}>
        <div className="flex min-w-0 items-start gap-2">
          <Link href={editHref} className="min-w-0 flex-1 outline-offset-4"><h2 className="line-clamp-2 break-words text-sm font-semibold leading-7 text-[var(--companion-fg)] [overflow-wrap:anywhere] sm:text-base">{agent.name}</h2></Link>
          <CompanionActions agent={agent} busy={busy} pending={pending} onPin={onPin} onArchive={onArchive} onVisibility={onVisibility} />
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[10px] leading-4">
          <span className={cn("inline-flex items-center gap-1.5", agent.archived ? "text-[var(--companion-dim)]" : agent.status === "draft" ? "text-[#d4c09c]" : "text-[#afcbbd]")}><span className="size-1.5 rounded-full bg-current" />{statusLabel}</span>
          <span className="text-[var(--companion-border)]" aria-hidden="true">/</span>
          <span className="inline-flex items-center gap-1 text-[var(--companion-muted)]" title={agent.visibility === "public" ? agent.status === "published" ? "资料公开展示在发现页，对话和记忆仍为私密" : "启用后，公开资料将展示在发现页" : "资料、对话和记忆仅自己可见"}>
            {agent.visibility === "public" ? <Earth className="size-3" /> : <LockKeyhole className="size-3" />}{agent.visibility === "public" ? "公开" : "私密"}
          </span>
          {agent.sourceAgentId ? <span className="text-[var(--companion-dim)]">· 发现页加入</span> : null}
        </div>

        <p className={cn("mt-2 break-words text-xs leading-5 text-[var(--companion-muted)] [overflow-wrap:anywhere]", isList ? "line-clamp-1" : "line-clamp-2 min-h-10")}>{agent.headline || agent.description || "在资料中，为你们的相遇添一点细节。"}</p>

        <div className="mt-3 min-w-0 rounded-xl border border-[var(--companion-border)]/70 bg-[var(--companion-bg)]/45 px-3 py-2.5">
          <div className="flex min-w-0 items-center justify-between gap-2 text-[10px] text-[var(--companion-dim)]">
            <span className="shrink-0">{agent.messageCount > 0 ? "最近的对话" : "还未开始聊天"}</span>
            {lastMessageDate ? <time className="truncate" dateTime={lastMessageDate.toISOString()} title={fullDate.format(lastMessageDate)}>{messageDate.format(lastMessageDate)}</time> : null}
          </div>
          <p className="mt-1 line-clamp-2 min-h-5 break-words text-xs leading-5 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{agent.lastMessage || (agent.messageCount > 0 ? "打开对话，继续你们的故事。" : agent.status === "draft" ? "启用伙伴后，就可以说出第一句问候。" : "从一句问候，开启你们的日常。")}</p>
        </div>

        <div className={cn("mt-auto flex flex-wrap items-center gap-2 pt-3", isList && "sm:max-w-sm")}>
          <button id={`companion-start-${agent.id}`} type="button" disabled={busy} onClick={onStart} className="inline-flex h-9 min-w-[8rem] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--companion-accent-soft)] px-3 text-[11px] font-medium text-[var(--companion-accent)] transition-colors hover:bg-[#4a3545] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-wait disabled:opacity-60 sm:text-xs">
            {pending ? <LoaderCircle className="size-3.5 shrink-0 animate-spin" /> : <MessageCircle className="size-3.5 shrink-0" />}<span>{pending ? "正在处理…" : startLabel}</span>
          </button>
          <Link href={editHref} className={cn(styles.textLink, "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--companion-border)] px-3 text-[11px] transition-colors hover:bg-[var(--companion-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-xs")}><Pencil className="size-3.5" />编辑</Link>
        </div>
      </div>
    </article>
  )
}

export function CompanionCardSkeleton({ layout }: { layout: "grid" | "list" }) {
  const isList = layout === "list"
  return (
    <div aria-hidden="true" className={cn("flex overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)]", isList ? "flex-row" : "flex-col sm:rounded-3xl")}>
      <div className={cn("shrink-0 bg-[var(--companion-elevated)] motion-safe:animate-pulse", isList ? "w-24 sm:w-36" : "aspect-[4/3] w-full")} />
      <div className="flex-1 space-y-3 p-4"><div className="h-4 w-2/3 rounded bg-[var(--companion-elevated)]" /><div className="h-3 w-1/3 rounded bg-[var(--companion-elevated)]" /><div className="h-3 rounded bg-[var(--companion-elevated)]" /><div className="h-16 rounded-xl bg-[var(--companion-elevated)]" /><div className="h-9 rounded-full bg-[var(--companion-elevated)]" /></div>
    </div>
  )
}
