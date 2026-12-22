"use client"

import Link from "next/link"
import { Heart, LoaderCircle, MessageCircle, UserRound } from "lucide-react"
import type { DiscoverAgent } from "@repo/contracts"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { DiscoverPortrait } from "./discover-portrait"

const compactNumber = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 1 })

export function DiscoverCard({ agent, returnTo, favoriteDisabled, startingDisabled, isFavoriting, isStarting, onFavorite, onStart }: {
  agent: DiscoverAgent
  returnTo: string
  favoriteDisabled: boolean
  startingDisabled: boolean
  isFavoriting: boolean
  isStarting: boolean
  onFavorite: () => void
  onStart: () => void
}) {
  const href = `/discover/detail?${new URLSearchParams({ agentId: agent.id, returnTo })}`
  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] transition-colors hover:border-[#655061] sm:rounded-3xl">
      <div className="relative">
        <Link href={href} aria-label={`了解${agent.name}`} className="block overflow-hidden outline-offset-[-3px]">
          <DiscoverPortrait agentId={agent.id} imageKey={agent.imageKey} name={agent.name} className="aspect-[4/5] w-full" imageClassName="transition-transform duration-500 motion-safe:group-hover:scale-[1.035]" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-black/35 to-transparent" />
        </Link>
        {agent.isOwn || agent.ownedAgentId ? <span className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[9px] text-white backdrop-blur-sm">{agent.isOwn ? "你创建的" : "已加入陪伴"}</span> : null}
        <button type="button" aria-label={`${agent.isFavorite ? "取消收藏" : "收藏"}${agent.name}`} aria-pressed={agent.isFavorite} disabled={favoriteDisabled} onClick={onFavorite} title={agent.isFavorite ? "取消收藏" : "收藏伙伴"} className={cn("absolute right-2.5 top-2.5 flex size-8 items-center justify-center rounded-full border border-white/10 bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)] disabled:cursor-wait", agent.isFavorite && "bg-[#332832]/90 text-[var(--companion-accent)]")}>
          {isFavoriting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Heart className={cn("size-3.5", agent.isFavorite && "fill-current")} />}
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
        <Link href={href} className="min-w-0 outline-offset-4"><h2 className="line-clamp-2 break-words text-sm font-semibold leading-6 text-[var(--companion-fg)] [overflow-wrap:anywhere] sm:text-base">{agent.name}</h2></Link>
        <p className="mt-1.5 line-clamp-2 min-h-10 break-words text-[11px] leading-5 text-[var(--companion-muted)] [overflow-wrap:anywhere] sm:text-xs">{agent.headline || agent.description || "打开资料，认识这位伙伴。"}</p>
        <div className="mt-3 flex min-w-0 items-center gap-1.5 text-[10px] text-[var(--companion-dim)]"><UserRound className="size-3 shrink-0" /><span className="truncate">{agent.isOwn ? "由你创作" : agent.creatorName || "社区创作者"}</span></div>
        <div className="mb-3 mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--companion-dim)]"><span className="inline-flex items-center gap-1" title={`${agent.favoriteCount} 人收藏`}><Heart className="size-3" />{compactNumber.format(agent.favoriteCount)} 收藏</span><span title={`${agent.adoptionCount} 人加入陪伴`}>{compactNumber.format(agent.adoptionCount)} 人加入</span></div>
        <button type="button" disabled={startingDisabled} onClick={onStart} className={cn(styles.primaryLink, "mt-auto flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--companion-accent-soft)] px-2 text-[11px] font-medium !text-[var(--companion-accent)] transition-colors hover:bg-[#4a3545] disabled:cursor-wait disabled:opacity-60 sm:text-xs")}>
          {isStarting ? <LoaderCircle className="size-3.5 animate-spin" /> : <MessageCircle className="size-3.5" />}{isStarting ? "正在准备…" : agent.ownedAgentId ? "继续聊天" : "开始聊天"}
        </button>
      </div>
    </article>
  )
}

export function DiscoverCardPlaceholder() {
  return <div aria-hidden="true" className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl"><div className="aspect-[4/5] bg-[var(--companion-elevated)] motion-safe:animate-pulse" /><div className="space-y-3 p-4"><div className="h-4 w-2/3 rounded bg-[var(--companion-elevated)]" /><div className="h-3 rounded bg-[var(--companion-elevated)]" /><div className="h-3 w-4/5 rounded bg-[var(--companion-elevated)]" /><div className="h-9 rounded-full bg-[var(--companion-elevated)]" /></div></div>
}
