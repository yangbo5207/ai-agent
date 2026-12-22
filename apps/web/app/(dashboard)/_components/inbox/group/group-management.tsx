"use client"

import { useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { AgentGroupChat, AgentGroupChatDetailResponse, AgentGroupChatListResponse, MyAgentInboxItem } from "@repo/contracts"
import { Check, CirclePlus, Loader2, Search, Users, X } from "lucide-react"
import { addAgentGroupChatMembers, createAgentGroupChat, getMyAgentInbox, removeAgentGroupChatMember } from "@/auth/api"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import styles from "../inbox-theme.module.css"

const avatarClassName = "size-10 rounded-full border-0 bg-[var(--companion-elevated)] text-[var(--companion-accent)]"
const avatarFallbackClassName = "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"
const inputClassName = "h-10 rounded-xl border-[var(--companion-border)] bg-[var(--companion-elevated)] text-sm text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-1 focus-visible:ring-[var(--companion-accent)]"

function matchesAgent(agent: MyAgentInboxItem, search: string) {
  return `${agent.name} ${agent.headline}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
}

function ErrorNotice({ error, fallback }: { error: unknown; fallback: string }) {
  return (
    <p className="rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-3 py-2.5 text-xs leading-5 text-[var(--companion-danger)]" role="alert">
      {error instanceof Error ? error.message : fallback}
    </p>
  )
}

type GroupCreateDialogProps = {
  agents: MyAgentInboxItem[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (id: string) => void
  isLoadingAgents?: boolean
  agentsError?: boolean
  onRetryAgents?: () => void
}

export function GroupCreateDialog({ agents, open, onOpenChange, onCreated, isLoadingAgents, agentsError, onRetryAgents }: GroupCreateDialogProps) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState("")
  const [search, setSearch] = useState("")
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>([])
  const availableSelectedIds = useMemo(() => selectedAgentIds.filter((id) => agents.some((agent) => agent.id === id)), [agents, selectedAgentIds])
  const filteredAgents = useMemo(() => agents.filter((agent) => matchesAgent(agent, search)), [agents, search])
  const createMutation = useMutation({
    mutationFn: () => createAgentGroupChat({ title: title.trim(), agentIds: availableSelectedIds }),
    retry: false,
    async onSuccess({ groupChat }) {
      await queryClient.cancelQueries({ queryKey: ["agent-group-chats"] })
      queryClient.setQueryData<AgentGroupChatListResponse>(["agent-group-chats"], (current) => ({
        items: [groupChat, ...(current?.items ?? []).filter((item) => item.id !== groupChat.id)],
      }))
      onCreated(groupChat.id)
      onOpenChange(false)
      setTitle("")
      setSearch("")
      setSelectedAgentIds([])
      void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"] })
    },
    onError() {
      // A lost response can still mean the server created the group. Refresh
      // the list for reconciliation while leaving the draft available to retry.
      void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"] })
    },
  })
  const canCreate = Boolean(title.trim()) && availableSelectedIds.length > 0 && availableSelectedIds.length <= 6 && !createMutation.isPending && !isLoadingAgents

  function changeOpen(nextOpen: boolean) {
    if (createMutation.isPending) return
    if (!nextOpen) createMutation.reset()
    onOpenChange(nextOpen)
  }

  function toggleAgent(agentId: string) {
    setSelectedAgentIds((current) => {
      const available = current.filter((id) => agents.some((agent) => agent.id === id))
      if (available.includes(agentId)) return available.filter((id) => id !== agentId)
      return available.length < 6 ? [...available, agentId] : available
    })
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className={cn(styles.theme, "flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-[24px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-lg")}>
        <DialogHeader className="shrink-0 px-6 pb-5 pt-6 pr-12">
          <span className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Users className="size-5" /></span>
          <DialogTitle className="text-lg font-semibold text-[var(--companion-fg)]">让伙伴们聚在一起</DialogTitle>
          <DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">邀请 1–6 位 AI 伙伴，开启属于你们的群聊。</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(event) => { event.preventDefault(); if (canCreate) createMutation.mutate() }}>
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-6 pb-5">
            <label className="grid gap-2">
              <span className="text-xs font-medium text-[var(--companion-muted)]">群聊名称</span>
              <Input className={inputClassName} disabled={createMutation.isPending} maxLength={120} onChange={(event) => setTitle(event.currentTarget.value)} placeholder="例如：深夜陪伴小队" value={title} />
            </label>
            <div className="grid gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--companion-muted)]">邀请伙伴</span>
                <span className="text-[var(--companion-dim)]">已选 {availableSelectedIds.length} / 6</span>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--companion-dim)]" />
                <Input aria-label="搜索可邀请的伙伴" className={cn(inputClassName, "pl-9")} onChange={(event) => setSearch(event.currentTarget.value)} placeholder="搜索伙伴" value={search} />
              </div>
              <div className="max-h-[32dvh] space-y-1 overflow-y-auto">
                {isLoadingAgents ? (
                  <p className="py-10 text-center text-xs text-[var(--companion-muted)]">正在加载伙伴…</p>
                ) : agentsError ? (
                  <div className="py-7 text-center text-xs text-[var(--companion-danger)]">
                    <p>伙伴列表加载失败</p>
                    {onRetryAgents ? <Button className="mt-3 rounded-full" onClick={onRetryAgents} type="button" variant="secondary">重新加载</Button> : null}
                  </div>
                ) : filteredAgents.length === 0 ? (
                  <p className="px-3 py-10 text-center text-xs leading-6 text-[var(--companion-muted)]">{search.trim() ? "没有找到匹配的伙伴" : "还没有可邀请的伙伴，先添加一位伙伴吧。"}</p>
                ) : filteredAgents.map((agent) => {
                  const selected = availableSelectedIds.includes(agent.id)
                  return (
                    <button
                      aria-pressed={selected}
                      className={cn("flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40", selected ? "bg-[var(--companion-accent-soft)]" : "hover:bg-[var(--companion-hover)]")}
                      disabled={createMutation.isPending || (!selected && availableSelectedIds.length >= 6)}
                      key={agent.id}
                      onClick={() => toggleAgent(agent.id)}
                      type="button"
                    >
                      <AgentAvatar className={avatarClassName} fallbackClassName={avatarFallbackClassName} imageKey={agent.imageKey} name={agent.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-[var(--companion-fg)]">{agent.name}</span>
                        <span className="mt-1 block truncate text-xs text-[var(--companion-muted)]">{agent.headline}</span>
                      </span>
                      <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", selected ? "border-[var(--companion-accent)] bg-[var(--companion-accent)] text-[var(--companion-accent-strong)]" : "border-[var(--companion-dim)] text-transparent")}><Check className="size-3" /></span>
                    </button>
                  )
                })}
              </div>
            </div>
            {createMutation.isError ? <ErrorNotice error={createMutation.error} fallback="创建群聊失败，请重试。" /> : null}
          </div>
          <DialogFooter className="mx-0 mb-0 shrink-0 rounded-b-[24px] border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-4">
            <Button className="h-10 rounded-full px-5 text-[var(--companion-muted)]" disabled={createMutation.isPending} onClick={() => changeOpen(false)} type="button" variant="ghost">取消</Button>
            <Button className="h-10 rounded-full bg-[var(--companion-accent)] px-5 text-[var(--companion-accent-strong)] hover:bg-[var(--companion-accent)]/90" disabled={!canCreate} type="submit">
              {createMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <CirclePlus className="size-4" />}创建群聊
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type GroupMembersPanelProps = {
  groupChat: AgentGroupChat
  disabled?: boolean
  onClose?: () => void
  className?: string
}

export function GroupMembersPanel({ groupChat, disabled, onClose, className }: GroupMembersPanelProps) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState("")
  const agentsQuery = useQuery({ queryKey: ["dashboard", "my-agent-inbox"], queryFn: getMyAgentInbox, staleTime: 30_000 })
  const members = groupChat.members.filter((member) => member.status === "active")
  const memberAgentIds = new Set(members.map((member) => member.agentId))
  const availableAgents = (agentsQuery.data?.items ?? []).filter((agent) => !memberAgentIds.has(agent.id) && matchesAgent(agent, search))

  function updateCachedGroup(groupId: string, update: (current: AgentGroupChat) => AgentGroupChat) {
    queryClient.setQueryData<AgentGroupChatDetailResponse>(["agent-group-chat", groupId], (current) => current ? { ...current, groupChat: update(current.groupChat) } : current)
    queryClient.setQueryData<AgentGroupChatListResponse>(["agent-group-chats"], (current) => current ? { items: current.items.map((item) => item.id === groupId ? update(item) : item) } : current)
  }

  async function cancelGroupReads(groupId: string) {
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ["agent-group-chats"] }),
      queryClient.cancelQueries({ queryKey: ["agent-group-chat", groupId] }),
    ])
  }

  function refreshGroup(groupId: string) {
    void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"] })
    void queryClient.invalidateQueries({ queryKey: ["agent-group-chat", groupId] })
  }

  const addMutation = useMutation({
    mutationFn: ({ groupId, agentId }: { groupId: string; agentId: string }) => addAgentGroupChatMembers(groupId, { agentIds: [agentId] }),
    retry: false,
    onMutate: ({ groupId }) => cancelGroupReads(groupId),
    onSuccess({ groupChat: updatedGroup }, { groupId }) {
      updateCachedGroup(groupId, () => updatedGroup)
      refreshGroup(groupId)
    },
    onError(_, { groupId }) {
      refreshGroup(groupId)
    },
  })
  const removeMutation = useMutation({
    mutationFn: ({ groupId, memberId }: { groupId: string; memberId: string }) => removeAgentGroupChatMember(groupId, memberId),
    retry: false,
    onMutate: ({ groupId }) => cancelGroupReads(groupId),
    onSuccess(_, { groupId, memberId }) {
      updateCachedGroup(groupId, (current) => ({ ...current, members: current.members.filter((member) => member.id !== memberId) }))
      refreshGroup(groupId)
    },
    onError(_, { groupId }) {
      refreshGroup(groupId)
    },
  })
  const isBusy = Boolean(disabled || addMutation.isPending || removeMutation.isPending)
  const currentError = addMutation.variables?.groupId === groupChat.id && addMutation.isError
    ? addMutation.error
    : removeMutation.variables?.groupId === groupChat.id && removeMutation.isError ? removeMutation.error : null

  return (
    <aside className={cn("flex min-h-0 flex-col overflow-hidden bg-[var(--companion-panel)]", className)}>
      <div className="flex h-[73px] shrink-0 items-center gap-2 border-b border-[var(--companion-border)] px-5">
        <Users className="size-4 text-[var(--companion-accent)]" />
        <h2 className="flex-1 text-sm font-medium text-[var(--companion-fg)]">群聊伙伴 <span className="ml-1 text-xs font-normal text-[var(--companion-dim)]">{members.length} / 6</span></h2>
        {onClose ? <Button aria-label="关闭群成员" className="rounded-full text-[var(--companion-muted)]" onClick={onClose} size="icon" type="button" variant="ghost"><X className="size-4" /></Button> : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">
        <div className="space-y-1 py-3">
          {members.map((member) => (
            <div className="flex items-center gap-3 rounded-2xl px-1 py-2.5" key={member.id}>
              <AgentAvatar className={avatarClassName} fallbackClassName={avatarFallbackClassName} imageKey={member.imageKey} name={member.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--companion-fg)]">{member.name}</p>
                {member.headline ? <p className="mt-1 truncate text-xs text-[var(--companion-dim)]">{member.headline}</p> : null}
              </div>
              <Button
                aria-label={`移除 ${member.name}`}
                className="rounded-full text-[var(--companion-dim)] hover:text-[var(--companion-danger)]"
                disabled={isBusy || members.length <= 1}
                onClick={() => { addMutation.reset(); removeMutation.mutate({ groupId: groupChat.id, memberId: member.id }) }}
                size="icon-sm"
                title={members.length <= 1 ? "群聊至少需要一位 AI 伙伴" : `移除 ${member.name}`}
                type="button"
                variant="ghost"
              >
                {removeMutation.isPending && removeMutation.variables?.memberId === member.id ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
              </Button>
            </div>
          ))}
        </div>
        {currentError ? <div className="mb-4"><ErrorNotice error={currentError} fallback="更新群成员失败，请重试。" /></div> : null}
        <section className="border-t border-[var(--companion-border)] pt-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-medium text-[var(--companion-muted)]">邀请伙伴</h3>
            <span className="text-[11px] text-[var(--companion-dim)]">{members.length >= 6 ? "成员已满" : `还可邀请 ${6 - members.length} 位`}</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--companion-dim)]" />
            <Input aria-label="搜索可添加的群聊伙伴" className={cn(inputClassName, "h-9 pl-9 text-xs")} onChange={(event) => setSearch(event.currentTarget.value)} placeholder="搜索伙伴" value={search} />
          </div>
          <div className="mt-3 space-y-1">
            {agentsQuery.isPending ? (
              <p className="py-6 text-center text-xs text-[var(--companion-muted)]">正在加载伙伴…</p>
            ) : agentsQuery.isError ? (
              <div className="py-5 text-center text-xs text-[var(--companion-danger)]">
                <p>伙伴列表加载失败</p>
                <Button className="mt-3 rounded-full" onClick={() => { void agentsQuery.refetch() }} type="button" variant="secondary">重新加载</Button>
              </div>
            ) : availableAgents.length === 0 ? (
              <p className="py-6 text-center text-xs leading-5 text-[var(--companion-dim)]">{search.trim() ? "没有找到匹配的伙伴" : "暂时没有其他可邀请的伙伴"}</p>
            ) : availableAgents.map((agent) => (
              <button
                aria-label={`邀请 ${agent.name} 加入群聊`}
                className="flex w-full items-center gap-3 rounded-2xl px-1 py-2.5 text-left transition-colors hover:bg-[var(--companion-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                disabled={isBusy || members.length >= 6}
                key={agent.id}
                onClick={() => { removeMutation.reset(); addMutation.mutate({ groupId: groupChat.id, agentId: agent.id }) }}
                type="button"
              >
                <AgentAvatar className={avatarClassName} fallbackClassName={avatarFallbackClassName} imageKey={agent.imageKey} name={agent.name} />
                <span className="min-w-0 flex-1 truncate text-sm text-[var(--companion-fg)]">{agent.name}</span>
                {addMutation.isPending && addMutation.variables?.agentId === agent.id ? <Loader2 className="mr-1 size-4 shrink-0 animate-spin text-[var(--companion-accent)]" /> : <CirclePlus className="mr-1 size-4 shrink-0 text-[var(--companion-accent)]" />}
              </button>
            ))}
          </div>
        </section>
      </div>
    </aside>
  )
}
