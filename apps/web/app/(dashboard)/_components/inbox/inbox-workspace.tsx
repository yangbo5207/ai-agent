"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { AgentConversationResponse, AgentGroupChat, ConversationState, MyAgentInboxItem } from "@repo/contracts"
import { Compass, LoaderCircle, PanelLeftOpen, Plus, RefreshCw, Users } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@repo/ui/sheet"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { getAgentConversation, getAgentGroupChats, getMyAgentInbox } from "@/auth/api"
import { getConversationStates } from "@/auth/conversation-workspace"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { GrowthSuggestions } from "@/components/growth-suggestions"
import { cn } from "@/lib/utils"
import { InboxList } from "./inbox-list"
import { InboxNavigationRuntime } from "./inbox-navigation-runtime"
import { InboxRuntime } from "./inbox-runtime"
import { InboxThread } from "./inbox-thread"
import { agentConversationId, collectInboxConversations, groupConversationId, type InboxConversation, type InboxFilter } from "./inbox-conversations"
import { GroupCreateDialog } from "./group/group-management"
import { GroupThreadWorkspace } from "./group/group-thread"
import { ConversationSearch } from "./conversation-search"
import { ConversationHistory } from "./conversation-history"
import { readInboxSelection, saveInboxSelection } from "./inbox-selection"
import styles from "./inbox-theme.module.css"

type DisplayedChat = {
  conversation: MyAgentInboxItem
  serverConversation: AgentConversationResponse
}

const emptyConversations: MyAgentInboxItem[] = []
const emptyGroups: AgentGroupChat[] = []
const emptyStates: ConversationState[] = []
type HistoryTarget = { kind: "agent" | "group"; targetId: string; messageId: string }

function InboxState({ title, description, loading = false, onRetry, onOpenConversationList }: {
  title: string
  description: string
  loading?: boolean
  onRetry?: () => void
  onOpenConversationList?: () => void
}) {
  return (
    <section aria-busy={loading} className={cn(styles.theme, "relative flex min-h-0 flex-1 items-center justify-center bg-[var(--companion-bg)] px-6 py-10")}>
      {onOpenConversationList ? (
        <Button aria-label="选择对话" className="absolute left-4 top-4 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] lg:hidden" onClick={onOpenConversationList} size="icon" variant="ghost">
          <PanelLeftOpen className="size-4" />
        </Button>
      ) : (
        <SidebarTrigger aria-label="收缩或展开导航" className="absolute left-4 top-4 hidden rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] lg:flex" />
      )}
      <div className={cn("w-full max-w-sm rounded-3xl border px-7 py-10 text-center", onRetry ? "border-[#52333e] bg-[#241d23]" : "border-[var(--companion-border)] bg-[var(--companion-panel)]")}>
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]">
          {loading ? <LoaderCircle className="size-5 animate-spin" /> : <Compass className="size-5" />}
        </span>
        <h2 className="mt-6 text-lg font-medium text-[var(--companion-fg)]">{title}</h2>
        <p className="mt-3 text-sm leading-6 text-[var(--companion-muted)]">{description}</p>
        {onRetry ? (
          <Button className="mt-6 h-10 rounded-full bg-[var(--companion-accent)] px-5 text-[var(--companion-accent-strong)] hover:bg-[#efc9db]" onClick={onRetry}>
            <RefreshCw className="size-4" />重新加载
          </Button>
        ) : null}
      </div>
    </section>
  )
}

function EmptyInbox({ onCreateGroup, onOpenConversationList }: { onCreateGroup: () => void; onOpenConversationList: () => void }) {
  return (
    <section className={cn(styles.theme, "relative min-h-0 flex-1 overflow-y-auto bg-[var(--companion-bg)] px-6 py-14 sm:px-10")}>
      <SidebarTrigger aria-label="收缩或展开导航" className="absolute left-4 top-4 hidden rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] lg:flex" />
      <Button aria-label="选择对话" className="absolute left-4 top-4 rounded-full text-[var(--companion-muted)] lg:hidden" onClick={onOpenConversationList} size="icon" variant="ghost"><PanelLeftOpen className="size-4" /></Button>
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="text-2xl font-medium leading-relaxed tracking-tight text-[var(--companion-fg)] sm:text-3xl">今天，想从哪里聊起？</h1>
        <p className="mb-7 mt-3 text-sm leading-7 text-[var(--companion-muted)]">放松一下，听一个故事，或一起创造新的世界。</p>
        <GrowthSuggestions compact />
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild className={cn(styles.primaryLink, "h-11 rounded-full bg-[var(--companion-accent)] px-6 text-sm hover:bg-[#efc9db]")}>
            <Link href="/create-agent-companion"><Plus className="size-4" />快捷创建伙伴</Link>
          </Button>
          <Button asChild className={cn(styles.textLink, "h-11 rounded-full border-[var(--companion-border)] bg-transparent px-6 text-sm hover:bg-[var(--companion-elevated)]")} variant="outline">
            <Link href="/discover">发现更多伙伴</Link>
          </Button>
        </div>
        <button className="mt-5 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)]" onClick={onCreateGroup} type="button"><Users className="size-4" />邀请伙伴加入群聊</button>
      </div>
    </section>
  )
}

type InboxLayoutProps = {
  conversations: InboxConversation[]
  isLoadingList: boolean
  selectedConversationId: string
  filter: InboxFilter
  onFilterChange: (filter: InboxFilter) => void
  onCreateGroup: () => void
  onOpenSearch: () => void
  showArchived: boolean
  onShowArchivedChange: (archived: boolean) => void
  onArchived: (id: string) => void
  onSelectConversation: (id: string) => void
  isMobileInboxOpen: boolean
  onMobileInboxOpenChange: (open: boolean) => void
  children: ReactNode
}

function InboxLayout({
  conversations,
  isLoadingList,
  selectedConversationId,
  filter,
  onFilterChange,
  onCreateGroup,
  onOpenSearch,
  showArchived,
  onShowArchivedChange,
  onArchived,
  onSelectConversation,
  isMobileInboxOpen,
  onMobileInboxOpenChange,
  children,
}: InboxLayoutProps) {
  return (
    <div className={cn(styles.theme, "flex min-h-0 flex-1 overflow-hidden bg-[var(--companion-bg)] text-[var(--companion-fg)]")}>
      <div className="hidden min-h-0 shrink-0 lg:flex">
        <InboxList
          conversations={conversations}
          isLoading={isLoadingList}
          filter={filter}
          onFilterChange={onFilterChange}
          onCreateGroup={onCreateGroup}
          onOpenSearch={onOpenSearch}
          showArchived={showArchived}
          onShowArchivedChange={onShowArchivedChange}
          onArchived={onArchived}
          onSelectCurrentConversation={onSelectConversation}
          selectedConversationId={selectedConversationId}
        />
      </div>
      <Sheet onOpenChange={onMobileInboxOpenChange} open={isMobileInboxOpen}>
        <SheetContent className={cn(styles.theme, "!w-[min(20rem,88vw)] gap-0 border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 text-[var(--companion-fg)] sm:!max-w-none")} showCloseButton={false} side="left">
          <SheetHeader className="sr-only">
            <SheetTitle>选择对话</SheetTitle>
            <SheetDescription>在单聊与群聊之间切换，或邀请伙伴创建群聊。</SheetDescription>
          </SheetHeader>
          <InboxList
            className="h-full border-0 lg:w-full"
            conversations={conversations}
            isLoading={isLoadingList}
            filter={filter}
            onFilterChange={onFilterChange}
            onCreateGroup={onCreateGroup}
            onOpenSearch={onOpenSearch}
            showArchived={showArchived}
            onShowArchivedChange={onShowArchivedChange}
            onArchived={onArchived}
            onClose={() => onMobileInboxOpenChange(false)}
            onSelectCurrentConversation={onSelectConversation}
            selectedConversationId={selectedConversationId}
          />
        </SheetContent>
      </Sheet>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

function InboxAgentWorkspace({ conversation, onOpenConversationList, onSelectConversation }: {
  conversation: MyAgentInboxItem
  onOpenConversationList: () => void
  onSelectConversation: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const [displayedChat, setDisplayedChat] = useState<DisplayedChat | null>(null)
  const conversationQuery = useQuery({
    queryKey: ["agent-conversation", conversation.id],
    queryFn: () => getAgentConversation(conversation.id),
  })
  const currentConversationData = conversationQuery.data?.agentId === conversation.id ? conversationQuery.data : null

  useEffect(() => {
    if (currentConversationData) setDisplayedChat({ conversation, serverConversation: currentConversationData })
  }, [conversation, currentConversationData])

  const chat = currentConversationData ? { conversation, serverConversation: currentConversationData } : displayedChat
  if (!chat) {
    return <InboxState
      description={conversationQuery.isError ? "暂时无法读取聊天历史，请重试或选择其他伙伴。" : `正在读取与 ${conversation.name} 的聊天历史。`}
      loading={!conversationQuery.isError}
      onOpenConversationList={onOpenConversationList}
      onRetry={conversationQuery.isError ? () => { void conversationQuery.refetch() } : undefined}
      title={conversationQuery.isError ? "聊天历史加载失败" : "正在打开对话"}
    />
  }

  const isTransitioning = chat.conversation.id !== conversation.id
  return (
    <InboxRuntime
      conversation={chat.conversation}
      isTransitioning={isTransitioning}
      key={chat.serverConversation.conversationId}
      onConversationUpdated={() => { void queryClient.invalidateQueries({ queryKey: ["dashboard", "my-agent-inbox"] }) }}
      selectedConversationId={conversation.id}
      serverConversation={chat.serverConversation}
    >
      {isTransitioning && conversationQuery.isError ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-5 py-3 text-xs text-[var(--companion-danger)]" role="alert">
          <span className="mr-auto">无法打开 {conversation.name} 的聊天历史。</span>
          <button className="rounded-full px-3 py-1.5 font-medium hover:bg-white/5" onClick={() => { void conversationQuery.refetch() }} type="button">重试</button>
          <button className="rounded-full px-3 py-1.5 font-medium hover:bg-white/5" onClick={() => onSelectConversation(agentConversationId(chat.conversation.id))} type="button">返回原对话</button>
        </div>
      ) : null}
      <InboxThread onOpenConversationList={onOpenConversationList} />
    </InboxRuntime>
  )
}

export function InboxWorkspace({ initialFilter = "all" }: { initialFilter?: InboxFilter }) {
  const { profile } = useWebDashboardContext()
  return <InboxWorkspaceSession initialFilter={initialFilter} key={profile.id} userId={profile.id} />
}

function InboxWorkspaceSession({ initialFilter, userId }: { initialFilter: InboxFilter; userId: string }) {
  const queryClient = useQueryClient()
  const [savedSelection] = useState(() => readInboxSelection(userId))
  const previousInitialFilterRef = useRef(initialFilter)
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(() => initialFilter === "groups" && !savedSelection?.conversationId?.startsWith("group:") ? null : savedSelection?.conversationId ?? null)
  const [filter, setFilter] = useState<InboxFilter>(initialFilter === "groups" ? "groups" : savedSelection?.filter ?? "all")
  const [showArchived, setShowArchived] = useState(savedSelection?.archived ?? false)
  const [isMobileInboxOpen, setIsMobileInboxOpen] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [historyTarget, setHistoryTarget] = useState<HistoryTarget | null>(null)
  const inboxQuery = useQuery({ queryKey: ["dashboard", "my-agent-inbox"], queryFn: getMyAgentInbox, refetchInterval: 30_000 })
  const groupsQuery = useQuery({ queryKey: ["agent-group-chats"], queryFn: getAgentGroupChats, refetchInterval: 30_000 })
  const statesQuery = useQuery({ queryKey: ["conversation-states", userId], queryFn: ({ signal }) => getConversationStates(signal), refetchInterval: 10_000 })
  const agents = inboxQuery.data?.items ?? emptyConversations
  const groups = groupsQuery.data?.items ?? emptyGroups
  const states = statesQuery.data?.items ?? emptyStates
  const conversations = useMemo(() => collectInboxConversations(agents, groups, states), [agents, groups, states])
  const scopedConversations = conversations.filter((conversation) => conversation.archived === showArchived)
  const isLoading = inboxQuery.isPending || groupsQuery.isPending || statesQuery.isPending
  const selectedConversation = scopedConversations.find((conversation) => conversation.id === selectedConversationId)
    ?? (isLoading ? null : filter === "all"
      ? scopedConversations[0] ?? null
      : scopedConversations.find((conversation) => conversation.kind === (filter === "groups" ? "group" : "agent")) ?? null)

  useEffect(() => {
    if (previousInitialFilterRef.current === initialFilter) return
    previousInitialFilterRef.current = initialFilter
    setFilter(initialFilter)
    setShowArchived(false)
    setHistoryTarget(null)
    setSelectedConversationId(null)
  }, [initialFilter])

  useEffect(() => {
    if (selectedConversation && selectedConversationId !== selectedConversation.id && !historyTarget) {
      setSelectedConversationId(selectedConversation.id)
    }
  }, [historyTarget, selectedConversation, selectedConversationId])

  useEffect(() => {
    if (isLoading || (!inboxQuery.data && inboxQuery.isError) || (!groupsQuery.data && groupsQuery.isError) || (!statesQuery.data && statesQuery.isError)) return
    saveInboxSelection(userId, { conversationId: selectedConversation?.id ?? null, filter, archived: showArchived })
  }, [filter, groupsQuery.data, groupsQuery.isError, inboxQuery.data, inboxQuery.isError, isLoading, selectedConversation?.id, showArchived, statesQuery.data, statesQuery.isError, userId])

  const selectConversation = useCallback((id: string) => {
    setSelectedConversationId(id)
    setHistoryTarget(null)
    setIsMobileInboxOpen(false)
  }, [])
  const openCreateGroup = () => {
    setIsMobileInboxOpen(false)
    setCreateDialogOpen(true)
  }
  const openConversationList = () => setIsMobileInboxOpen(true)
  const retryLists = () => {
    void inboxQuery.refetch()
    void groupsQuery.refetch()
    void statesQuery.refetch()
  }

  function openHistory(target: HistoryTarget) {
    const id = `${target.kind}:${target.targetId}`
    const conversation = conversations.find((item) => item.id === id)
    setShowArchived(conversation?.archived ?? false)
    setFilter("all")
    setSelectedConversationId(id)
    setHistoryTarget(target)
    setSearchOpen(false)
    setIsMobileInboxOpen(false)
  }

  function changeArchiveView(archived: boolean) {
    setShowArchived(archived)
    setSelectedConversationId(null)
    setHistoryTarget(null)
  }

  function onArchived(id: string) {
    if (id === selectedConversationId) {
      setSelectedConversationId(null)
      setHistoryTarget(null)
    }
  }

  return (
    <InboxNavigationRuntime
      conversations={conversations}
      onSelectConversation={selectConversation}
      selectedConversationId={selectedConversation?.id ?? "empty-inbox"}
    >
      <InboxLayout
        conversations={conversations}
        isLoadingList={statesQuery.isPending || (filter === "agents" ? inboxQuery.isPending : filter === "groups" ? groupsQuery.isPending : isLoading)}
        filter={filter}
        onFilterChange={setFilter}
        onCreateGroup={openCreateGroup}
        onOpenSearch={() => { setIsMobileInboxOpen(false); setSearchOpen(true) }}
        showArchived={showArchived}
        onShowArchivedChange={changeArchiveView}
        onArchived={onArchived}
        isMobileInboxOpen={isMobileInboxOpen}
        onMobileInboxOpenChange={setIsMobileInboxOpen}
        onSelectConversation={selectConversation}
        selectedConversationId={selectedConversation?.id ?? ""}
      >
        {inboxQuery.isError || groupsQuery.isError || statesQuery.isError ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-5 py-2.5 text-xs text-[var(--companion-danger)]" role="alert">
            <span>{[inboxQuery.isError ? "伙伴列表" : "", groupsQuery.isError ? "群聊列表" : "", statesQuery.isError ? "会话状态" : ""].filter(Boolean).join("、")}暂时无法更新。</span>
            <button className="shrink-0 rounded-full px-3 py-1.5 hover:bg-white/5" onClick={retryLists} type="button">重新加载</button>
          </div>
        ) : null}
        {historyTarget ? (
          <ConversationHistory target={historyTarget} key={`${historyTarget.kind}:${historyTarget.targetId}:${historyTarget.messageId}`} onBack={() => setHistoryTarget(null)} onOpenConversationList={openConversationList} />
        ) : selectedConversation?.kind === "group" ? (
          <GroupThreadWorkspace groupChat={selectedConversation.group} key={selectedConversation.id} onOpenConversationList={openConversationList} />
        ) : selectedConversation?.kind === "agent" ? (
          <InboxAgentWorkspace conversation={selectedConversation.agent} onOpenConversationList={openConversationList} onSelectConversation={selectConversation} />
        ) : isLoading ? (
          <InboxState description="正在读取你的伙伴与群聊。" loading onOpenConversationList={openConversationList} title="正在加载对话" />
        ) : inboxQuery.isError || groupsQuery.isError || statesQuery.isError ? (
          <InboxState description="请重新加载，或从对话列表中选择已经加载的会话。" onOpenConversationList={openConversationList} onRetry={retryLists} title="对话列表加载失败" />
        ) : conversations.length > 0 ? (
          <InboxState description={showArchived ? "归档的对话会保留完整记录，也可以随时恢复到最近对话。" : scopedConversations.length ? "从列表切换筛选，或邀请伙伴新建一个群聊。" : "从左侧归档会话中恢复一段对话，继续你们的故事。"} onOpenConversationList={openConversationList} title={showArchived ? "没有符合筛选的归档会话" : scopedConversations.length ? "还没有这类对话" : "所有对话都已归档"} />
        ) : (
          <EmptyInbox onCreateGroup={openCreateGroup} onOpenConversationList={openConversationList} />
        )}
      </InboxLayout>
      <GroupCreateDialog
        agents={agents}
        agentsError={inboxQuery.isError}
        isLoadingAgents={inboxQuery.isPending}
        onCreated={(id) => { setFilter("all"); setShowArchived(false); selectConversation(groupConversationId(id)); void queryClient.invalidateQueries({ queryKey: ["conversation-states", userId] }) }}
        onOpenChange={setCreateDialogOpen}
        onRetryAgents={() => { void inboxQuery.refetch() }}
        open={createDialogOpen}
      />
      <ConversationSearch open={searchOpen} onOpenChange={setSearchOpen} onSelect={openHistory} />
    </InboxNavigationRuntime>
  )
}
