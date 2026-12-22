"use client"

import Link from "next/link"
import { ArrowUpRight, Heart, MessageCircle, Sparkles } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { useInboxChat } from "./inbox-context"
import { InboxMemoryPreview } from "./inbox-memory-preview"
import { InboxStoryArtworks } from "./inbox-story-artworks"
import styles from "./inbox-theme.module.css"

export function InboxCompanionProfile() {
  const { conversation } = useInboxChat()

  return (
    <div className="flex flex-col gap-6 p-5">
      <div className="relative isolate aspect-[4/5] shrink-0 overflow-hidden rounded-[20px] bg-[var(--companion-elevated)]">
        <AgentAvatar
          className="absolute inset-0 size-full border-0 text-5xl text-[var(--companion-accent)]"
          fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"
          imageClassName="object-top"
          imageKey={conversation.imageKey}
          name={conversation.name}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm">
          <Sparkles className="size-3" />AI 伴侣
        </span>
        <div className="absolute inset-x-0 bottom-0 p-4 text-white">
          <h2 className="break-words text-2xl font-semibold tracking-tight">{conversation.name}</h2>
          <p className="mt-1 truncate text-xs text-white/70">{conversation.handle}</p>
        </div>
      </div>
      <div>
        <p className="mb-2 text-[10px] font-medium tracking-[0.16em] text-[var(--companion-dim)]">关于 TA</p>
        <p className="text-sm leading-6 text-[var(--companion-fg)]">{conversation.headline}</p>
        {conversation.profileNote !== conversation.headline ? (
          <p className="mt-3 whitespace-pre-line break-words text-xs leading-6 text-[var(--companion-muted)]">{conversation.profileNote}</p>
        ) : null}
      </div>
      <dl className="space-y-4 border-y border-[var(--companion-border)] py-5">
        <div>
          <dt className="flex items-center gap-2 text-[11px] text-[var(--companion-muted)]"><Heart className="size-3.5 text-[var(--companion-accent)]" />对话阶段</dt>
          <dd className="mt-1.5 pl-5.5 text-sm leading-6 text-[var(--companion-fg)]">{conversation.relationship}</dd>
        </div>
        <div>
          <dt className="flex items-center gap-2 text-[11px] text-[var(--companion-muted)]"><MessageCircle className="size-3.5 text-[var(--companion-accent)]" />互动节奏</dt>
          <dd className="mt-1.5 pl-5.5 text-sm leading-6 text-[var(--companion-fg)]">{conversation.rhythm}</dd>
        </div>
      </dl>
      <div>
        <p className="mb-2.5 text-[11px] text-[var(--companion-muted)]">可以聊聊</p>
        <p className="inline-block rounded-xl bg-[var(--companion-elevated)] px-3 py-2 text-xs leading-5 text-[var(--companion-fg)]">{conversation.topic}</p>
      </div>
      <InboxMemoryPreview />
      <InboxStoryArtworks />
      <Link
        className={`${styles.textLink} flex items-center justify-between gap-2 rounded-xl border border-[var(--companion-border)] px-3.5 py-3 text-xs font-medium transition-colors hover:bg-[var(--companion-hover)] focus-visible:outline-2 focus-visible:outline-offset-2`}
        href={`/agents/detail?agentId=${encodeURIComponent(conversation.id)}`}
      >
        查看伙伴资料<ArrowUpRight className="size-3.5" />
      </Link>
    </div>
  )
}
