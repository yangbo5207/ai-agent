"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ThreadListItemPrimitive, ThreadListPrimitive } from "@assistant-ui/react"
import { Archive, ArrowUpRight, Compass, LoaderCircle, MessageCircle, Plus, Search, Star, Users, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { AgentAvatar } from "@/components/agent-avatar"
import { cn } from "@/lib/utils"
import type { InboxConversation, InboxFilter } from "./inbox-conversations"
import { ConversationActions } from "./conversation-actions"
import styles from "./inbox-theme.module.css"

type InboxListProps = {
  conversations: InboxConversation[]
  isLoading: boolean
  selectedConversationId: string
  filter: InboxFilter
  onFilterChange: (filter: InboxFilter) => void
  onCreateGroup: () => void
  onOpenSearch: () => void
  showArchived: boolean
  onShowArchivedChange: (archived: boolean) => void
  onArchived: (id: string) => void
  onSelectCurrentConversation: (id: string) => void
  onClose?: () => void
  className?: string
}

function InboxListItem({ conversation, selected, onSelectCurrent, onArchived }: {
  conversation: InboxConversation
  selected: boolean
  onSelectCurrent?: () => void
  onArchived: (id: string) => void
}) {
  return (
    <ThreadListItemPrimitive.Root className="relative">
      <ThreadListItemPrimitive.Trigger
        aria-current={selected ? "page" : undefined}
        onClick={onSelectCurrent}
        className={cn(
          "group relative flex w-full items-start gap-3 rounded-2xl border px-3 py-3.5 text-left transition-colors duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--companion-panel)]",
          selected
            ? "border-[#51404c] bg-[var(--companion-accent-soft)]"
            : "border-transparent hover:bg-[var(--companion-elevated)]",
        )}
      >
        <span className="relative shrink-0">
          {conversation.kind === "agent" ? <AgentAvatar
            className={cn(
              "size-11 rounded-full border-[var(--companion-border)] text-xs",
              selected ? "bg-[#4a3545] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]",
            )}
            fallbackClassName={selected ? "bg-[#4a3545] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]"}
            imageKey={conversation.agent.imageKey}
            name={conversation.name}
          /> : conversation.group.imageKey ? (
            <AgentAvatar className="size-11 rounded-xl border-[var(--companion-border)]" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" imageKey={conversation.group.imageKey} name={conversation.name} />
          ) : (
            <span className="grid size-11 grid-cols-2 content-center gap-0.5 overflow-hidden rounded-xl bg-[var(--companion-elevated)] p-1" aria-hidden="true">
              {conversation.group.members.length ? conversation.group.members.slice(0, 4).map((member) => (
                <AgentAvatar className="size-[17px] rounded-full text-[8px]" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" imageKey={member.imageKey} key={member.id} name={member.name} />
              )) : <Users className="col-span-2 mx-auto size-5 text-[var(--companion-accent)]" />}
            </span>
          )}
          {conversation.unreadCount > 0 ? (
            <span aria-label={`${conversation.unreadCount} 条未读消息`} className="absolute -right-1.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-[var(--companion-panel)] bg-[var(--companion-accent)] px-1 text-[9px] font-semibold text-[var(--companion-accent-strong)]">{conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}</span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold text-[var(--companion-fg)]">
              <ThreadListItemPrimitive.Title fallback={conversation.name} />
            </span>
            {conversation.pinned ? <Star aria-label="已置顶" className="size-2.5 shrink-0 fill-[var(--companion-accent)] text-[var(--companion-accent)]" /> : null}
            {conversation.kind === "group" ? <span className="shrink-0 rounded bg-[var(--companion-elevated)] px-1 py-0.5 text-[9px] font-normal text-[var(--companion-accent)]">群聊</span> : null}
            <span className="ml-auto max-w-14 shrink-0 truncate text-[10px] text-[var(--companion-dim)]">{conversation.kind === "agent" ? conversation.agent.lastActive : new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(conversation.updatedAtMs)}</span>
          </span>
          <span className="mt-1.5 line-clamp-2 pr-5 text-[11px] leading-[1.65] text-[var(--companion-muted)]">
            {conversation.preview}
          </span>
        </span>
      </ThreadListItemPrimitive.Trigger>
      <div className="absolute bottom-2 right-2"><ConversationActions conversation={conversation} onArchived={onArchived} /></div>
    </ThreadListItemPrimitive.Root>
  )
}

export function InboxList({
  conversations,
  isLoading,
  selectedConversationId,
  filter,
  onFilterChange,
  onCreateGroup,
  onOpenSearch,
  showArchived,
  onShowArchivedChange,
  onArchived,
  onSelectCurrentConversation,
  onClose,
  className,
}: InboxListProps) {
  const [search, setSearch] = useState("")
  const conversationById = useMemo(() => new Map(conversations.map((conversation) => [conversation.id, conversation])), [conversations])
  const matchingIds = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()

    return new Set(conversations.filter((conversation) => conversation.archived === showArchived && (
      filter === "all" || (filter === "groups" ? conversation.kind === "group" : conversation.kind === "agent")
    ) && conversation.searchText.includes(query)).map((conversation) => conversation.id))
  }, [conversations, filter, search, showArchived])
  const archivedCount = conversations.filter((conversation) => conversation.archived).length
  const archivedUnread = conversations.filter((conversation) => conversation.archived).reduce((total, conversation) => total + conversation.unreadCount, 0)

  return (
    <ThreadListPrimitive.Root asChild>
      <aside className={cn("flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-r border-[var(--companion-border)] bg-[var(--companion-panel)] lg:w-[260px]", className)}>
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-5 pt-6">
          <div className="flex min-w-0 items-center gap-2">
            <SidebarTrigger
              aria-label="收缩或展开导航"
              className="size-7 shrink-0 rounded-lg text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]"
              title="收缩或展开导航"
            />
            <h2 className="text-lg font-semibold tracking-wide text-[var(--companion-fg)]">陪伴</h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              aria-label="新建群聊"
              className="flex size-8 items-center justify-center rounded-full text-[var(--companion-accent)] transition-colors hover:bg-[var(--companion-accent-soft)]"
              onClick={() => { setSearch(""); onCreateGroup() }}
              title="新建群聊"
              type="button"
            >
              <Users className="size-4" />
            </button>
            <Link
              aria-label="创建新伴侣"
              className={cn(styles.accentLink, "flex size-8 items-center justify-center rounded-full border border-[var(--companion-border)] bg-[var(--companion-elevated)] transition-colors hover:border-[#655061] hover:bg-[var(--companion-accent-soft)]")}
              href="/create-agent-companion"
              title="创建新伴侣"
            >
              <Plus className="size-4" />
            </Link>
            {onClose ? (
              <button
                aria-label="关闭对话列表"
                className="flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]"
                onClick={onClose}
                type="button"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 px-4">
          <label className="flex h-10 items-center gap-2.5 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-[var(--companion-dim)] transition-colors focus-within:border-[#806176]">
            <Search aria-hidden="true" className="size-3.5 shrink-0" />
            <input
              aria-label="搜索伙伴、群聊或最近消息"
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--companion-fg)] outline-none placeholder:text-[var(--companion-dim)]"
              onChange={(event) => setSearch(event.currentTarget.value)}
              placeholder="筛选伙伴、群聊或最近消息"
              type="search"
              value={search}
            />
          </label>
          <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-[11px] text-[var(--companion-muted)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-accent)]" onClick={onOpenSearch} type="button"><Search className="size-3.5" />搜索全部聊天记录</button>
          <div aria-label="筛选对话" className="mt-4 flex gap-1 rounded-xl bg-[var(--companion-bg)] p-1" role="group">
            {([ ["all", "全部"], ["agents", "单聊"], ["groups", "群聊"] ] as const).map(([value, label]) => (
              <button aria-pressed={filter === value} className={cn("flex-1 rounded-lg px-2 py-1.5 text-[11px] transition-colors", filter === value ? "bg-[var(--companion-elevated)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:text-[var(--companion-fg)]")} key={value} onClick={() => onFilterChange(value)} type="button">{label}</button>
            ))}
          </div>
          <div className="flex items-center justify-between pb-2.5 pt-4 text-[10px] tracking-wider text-[var(--companion-dim)]">
            <span>{search.trim() ? "筛选结果" : showArchived ? "已归档的对话" : "最近的对话"}</span>
            <span aria-live="polite">{matchingIds.size}</span>
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-2.5 pb-4 [scrollbar-gutter:stable] [scrollbar-width:thin]">
          {matchingIds.size === 0 && isLoading ? (
            <div className="flex min-h-48 items-center justify-center gap-2 text-xs text-[var(--companion-muted)]" role="status"><LoaderCircle className="size-3.5 animate-spin" />正在读取对话…</div>
          ) : matchingIds.size === 0 ? (
            <div className="flex min-h-48 items-center justify-center px-5 text-center">
              <div>
                <MessageCircle className="mx-auto size-6 text-[var(--companion-dim)]" />
                <p className="mt-4 text-xs font-medium text-[var(--companion-muted)]">{search.trim() ? "没有找到匹配的对话" : showArchived ? "这里还没有归档会话" : filter === "groups" ? "还没有群聊" : "还没有对话"}</p>
                <p className="mt-2 text-[11px] leading-5 text-[var(--companion-dim)]">{search.trim() ? "换一个名字或关键词试试。" : showArchived ? "归档后保留完整记录，随时可以恢复。" : filter === "groups" ? "邀请几位伙伴，一起开启一个话题。" : "认识一位伙伴，从一句你好开始。"}</p>
                {filter === "groups" && !search.trim() && !showArchived ? <button className="mt-4 rounded-full bg-[var(--companion-accent-soft)] px-4 py-2 text-xs text-[var(--companion-accent)]" onClick={onCreateGroup} type="button">新建群聊</button> : null}
              </div>
            </div>
          ) : (
            <ThreadListPrimitive.Items>
              {({ threadListItem }) => {
                const conversation = conversationById.get(threadListItem.id)

                return conversation && matchingIds.has(conversation.id) ? (
                  <InboxListItem
                    conversation={conversation}
                    onArchived={onArchived}
                    onSelectCurrent={conversation.id === selectedConversationId ? () => onSelectCurrentConversation(conversation.id) : undefined}
                    selected={conversation.id === selectedConversationId}
                  />
                ) : null
              }}
            </ThreadListPrimitive.Items>
          )}
        </div>
        <div className="shrink-0 border-t border-[var(--companion-border)] p-3">
          <button aria-pressed={showArchived} className={cn("flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs transition-colors hover:bg-[var(--companion-hover)]", showArchived ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)]")} onClick={() => onShowArchivedChange(!showArchived)} type="button"><Archive className="size-4" /><span>{showArchived ? "返回最近对话" : `归档会话${archivedCount ? ` · ${archivedCount}` : ""}`}</span>{archivedUnread > 0 ? <span className="ml-auto rounded-full bg-[var(--companion-accent-soft)] px-2 py-0.5 text-[10px] text-[var(--companion-accent)]">{archivedUnread > 99 ? "99+" : archivedUnread}</span> : null}</button>
          <Link className={cn(styles.textLink, "flex items-center gap-2.5 rounded-xl px-3 py-3 text-xs transition-colors hover:bg-[var(--companion-hover)]")} href="/discover">
            <Compass className="size-4 text-[var(--companion-accent)]" />
            <span>发现更多伙伴</span>
            <ArrowUpRight className="ml-auto size-3.5 text-[var(--companion-dim)]" />
          </Link>
        </div>
      </aside>
    </ThreadListPrimitive.Root>
  )
}
