"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { CompanionSkillBindingSource, CompanionSkillRun, CompanionSkillRunStatus, CompanionSkillSession, CompanionSkillSessionListResponse, CompanionSkillSessionStatus } from "@repo/contracts"
import { Activity, ArrowUpRight, Clock3, LoaderCircle, MessageCircle, RefreshCw, Search, Square, X } from "lucide-react"
import { cancelCompanionSkillSession, getAgentGroupChats, getCompanionSkillRuns, getCompanionSkillSessions } from "@/auth/api"
import { getCompanionLibrary } from "@/auth/companion-library"
import { getConversationStates } from "@/auth/conversation-workspace"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { saveInboxSelection } from "../../_components/inbox/inbox-selection"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { formatSkillTime } from "./skill-model"
import { SkillEmpty, SkillSectionError } from "./skills-shared"

const activityLimit = 100
const sourceLabels: Record<CompanionSkillBindingSource, string> = {
  default: "系统默认", user: "全局设置", agent: "伙伴设置", group: "群聊设置", conversation: "会话设置",
}
const statusLabels: Record<CompanionSkillSessionStatus | CompanionSkillRunStatus, string> = {
  active: "进行中", waiting_user: "等待你回复", completed: "已完成", denied: "请求未获允许",
  cancelled: "已取消", expired: "已过期", failed: "执行失败",
}
const triggerLabels = { explicit: "明确请求", rule: "对话规则", session: "延续会话", schedule: "定时安排" } as const
const kindLabels = { prompt: "对话辅助", workflow: "多步引导", tool: "工具调用", background: "后台任务" } as const
const stepLabels: Record<string, string> = {
  collect_goal: "了解你的目标", collect_constraints: "了解现实条件", collect_horizon: "确认时间安排",
  collect_success_criteria: "确认期待的结果", build_plan: "整理行动计划",
}
const runStatuses: CompanionSkillRunStatus[] = ["waiting_user", "completed", "denied", "cancelled", "expired", "failed"]
type ConversationDestination = { id: string; archived: boolean }

function ongoing(session: CompanionSkillSession) {
  return session.status === "active" || session.status === "waiting_user"
}

function StatusBadge({ status }: { status: CompanionSkillSessionStatus | CompanionSkillRunStatus }) {
  return <span className={cn("inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[10px] font-medium", status === "failed" || status === "denied" ? "bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : status === "active" || status === "waiting_user" ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}>{statusLabels[status]}</span>
}

function ActivityLoading({ label }: { label: string }) {
  return <div role="status" className="flex min-h-40 items-center justify-center gap-2 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] text-xs text-[var(--companion-muted)]"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{label}</div>
}

function RunCard({ run, conversationName, destination, onContinue }: {
  run: CompanionSkillRun
  conversationName: string
  destination: ConversationDestination | null
  onContinue: (destination: ConversationDestination) => void
}) {
  return (
    <article className="min-w-0 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-2.5">
        <div className="min-w-0 flex-1 basis-40"><h3 className="break-words text-sm font-medium [overflow-wrap:anywhere]">{run.skillName}</h3><p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--companion-muted)]"><MessageCircle aria-hidden="true" className="size-3 shrink-0" /><span className="min-w-0 truncate" title={conversationName}>{conversationName}</span></p></div>
        <StatusBadge status={run.status} />
        <time dateTime={new Date(run.createdAtMs).toISOString()} className="w-full text-[10px] text-[var(--companion-dim)] sm:ml-1 sm:w-auto sm:pt-1">{formatSkillTime(run.createdAtMs)}</time>
      </div>
      <p className="mt-3 line-clamp-2 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{run.reason}</p>
      <details className="mt-3 border-t border-[var(--companion-border)] pt-3">
        <summary className="w-fit cursor-pointer rounded-sm text-[11px] leading-6 text-[var(--companion-accent)] outline-offset-4">查看完整运行详情</summary>
        <div className="mt-3 space-y-4">
          <div><p className="text-[10px] text-[var(--companion-dim)]">执行说明</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-fg)] [overflow-wrap:anywhere]">{run.reason}</p></div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[11px]">
            <div><dt className="text-[var(--companion-dim)]">设置来源</dt><dd className="mt-1 text-[var(--companion-muted)]">{sourceLabels[run.bindingSource]}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">触发方式</dt><dd className="mt-1 text-[var(--companion-muted)]">{triggerLabels[run.trigger]}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">技能类型</dt><dd className="mt-1 text-[var(--companion-muted)]">{kindLabels[run.skillKind]}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">技能版本</dt><dd className="mt-1 break-all text-[var(--companion-muted)]">{run.skillVersion}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">本次记录耗时</dt><dd className="mt-1 text-[var(--companion-muted)]">{run.latencyMs.toLocaleString("zh-CN")} 毫秒</dd></div>
            <div><dt className="text-[var(--companion-dim)]">记录完成时间</dt><dd className="mt-1 text-[var(--companion-muted)]">{run.completedAtMs === null ? "尚未记录" : formatSkillTime(run.completedAtMs)}</dd></div>
          </dl>
          {destination ? <Button type="button" variant="ghost" onClick={() => onContinue(destination)} className="h-8 rounded-full px-3 text-[11px] text-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)]">回到对应聊天<ArrowUpRight aria-hidden="true" className="size-3.5" /></Button> : null}
        </div>
      </details>
    </article>
  )
}

export function SkillsActivity({ userId, active }: { userId: string; active: boolean }) {
  return <SkillsActivitySession key={userId} userId={userId} active={active} />
}

function SkillsActivitySession({ userId, active }: { userId: string; active: boolean }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const sessionsKey = useMemo(() => ["companion-skills", userId, "sessions"] as const, [userId])
  const runsKey = useMemo(() => ["companion-skills", userId, "runs"] as const, [userId])
  const sessions = useQuery({ queryKey: sessionsKey, queryFn: ({ signal }) => getCompanionSkillSessions(true, activityLimit, signal), enabled: active, staleTime: 30_000, retry: 1 })
  const runs = useQuery({ queryKey: runsKey, queryFn: ({ signal }) => getCompanionSkillRuns(activityLimit, signal), enabled: active, staleTime: 30_000, retry: 1 })
  const library = useQuery({ queryKey: ["companion-library", userId], queryFn: ({ signal }) => getCompanionLibrary(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const groups = useQuery({ queryKey: ["agent-group-chats"], queryFn: getAgentGroupChats, enabled: active, staleTime: 30_000, retry: 1 })
  const conversationStates = useQuery({ queryKey: ["conversation-states", userId], queryFn: ({ signal }) => getConversationStates(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const agentsById = useMemo(() => new Map(library.data?.items.map((agent) => [agent.id, agent]) ?? []), [library.data])
  const groupsById = useMemo(() => new Map(groups.data?.items.map((group) => [group.id, group]) ?? []), [groups.data])
  const statesById = useMemo(() => new Map(conversationStates.data?.items.map((state) => [`${state.kind}:${state.targetId}`, state]) ?? []), [conversationStates.data])
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<CompanionSkillRunStatus | "all">("all")
  const [cancelTarget, setCancelTarget] = useState<CompanionSkillSession | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false } }, [])

  function destination(agentId: string | null, groupId: string | null): ConversationDestination | null {
    if (groupId) {
      const group = groupsById.get(groupId)
      const state = statesById.get(`group:${groupId}`)
      return group && state ? { id: `group:${groupId}`, archived: state.archived } : null
    }
    const agent = agentId ? agentsById.get(agentId) : undefined
    return agent ? { id: `agent:${agent.id}`, archived: statesById.get(`agent:${agent.id}`)?.archived ?? agent.archived } : null
  }

  function conversationName(agentId: string | null, groupId: string | null) {
    if (groupId) return groupsById.get(groupId)?.title ?? "原群聊"
    return agentId ? agentsById.get(agentId)?.name ?? "原会话" : "原会话"
  }

  function sessionContext(session: CompanionSkillSession) {
    const agentId = session.agentId ?? (session.scopeType === "agent" ? session.scopeId : null)
    const groupId = session.scopeType === "group" ? session.scopeId : null
    return { name: conversationName(agentId, groupId), destination: destination(agentId, groupId) }
  }

  function continueChat(target: ConversationDestination) {
    saveInboxSelection(userId, { conversationId: target.id, filter: "all", archived: target.archived })
    router.push("/")
  }

  const cancel = useMutation({
    mutationFn: cancelCompanionSkillSession,
    retry: false,
    onMutate: async () => {
      setCancelError(null)
      setNotice(null)
      await queryClient.cancelQueries({ queryKey: sessionsKey, exact: true })
    },
    onSuccess({ session }) {
      queryClient.setQueryData<CompanionSkillSessionListResponse>(sessionsKey, (current) => current ? {
        ...current, items: current.items.map((item) => item.id === session.id ? session : item),
      } : { items: [session] })
      if (!mountedRef.current) return
      if (ongoing(session)) {
        setCancelTarget(session)
        setCancelError(`当前状态为“${statusLabels[session.status]}”，请刷新后重试。`)
      } else {
        setCancelTarget(null)
        setNotice(session.status === "cancelled" ? `“${session.skillName}”已取消，聊天记录仍然保留。` : `“${session.skillName}”当前状态为“${statusLabels[session.status]}”。`)
      }
    },
    onError(error) {
      if (mountedRef.current) setCancelError(error instanceof Error ? error.message : "暂时无法取消，请稍后重试。")
    },
    onSettled() {
      void queryClient.invalidateQueries({ queryKey: sessionsKey, exact: true })
      void queryClient.invalidateQueries({ queryKey: runsKey, exact: true })
    },
  })

  const sessionItems = sessions.data?.items ?? []
  const runItems = runs.data?.items ?? []
  const ongoingCount = sessionItems.filter(ongoing).length
  const query = search.trim().toLocaleLowerCase()
  const filteredRuns = runItems.filter((run) => (status === "all" || run.status === status) && (
    !query || [run.skillName, run.reason, run.skillVersion, conversationName(run.agentId, run.groupChatId)].join(" ").toLocaleLowerCase().includes(query)
  ))
  const hasContextError = library.isError || groups.isError || conversationStates.isError

  if (!active) return null

  return (
    <div className={cn(styles.theme, "space-y-9")}>
      {hasContextError ? <SkillSectionError message="部分聊天名称或会话设置未能更新，已加载的执行记录仍可查看。" busy={library.isFetching || groups.isFetching || conversationStates.isFetching} onRetry={() => { if (library.isError) void library.refetch(); if (groups.isError) void groups.refetch(); if (conversationStates.isError) void conversationStates.refetch() }} /> : null}

      <section aria-labelledby="skills-active-heading">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0"><h2 ref={headingRef} tabIndex={-1} id="skills-active-heading" className="flex items-center gap-2 text-base font-medium outline-offset-4"><MessageCircle aria-hidden="true" className="size-4 text-[var(--companion-accent)]" />进行中的对话引导{sessions.data ? <span className="ml-1 text-xs font-normal text-[var(--companion-dim)]">{ongoingCount}</span> : null}</h2><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">最多显示最近 {activityLimit} 个进行中会话。停用技能不会自动结束已有引导，需要时可单独取消。</p></div>
          <Button type="button" variant="ghost" disabled={sessions.isFetching || cancel.isPending} onClick={() => { void sessions.refetch() }} className="h-8 rounded-full text-xs text-[var(--companion-muted)]"><RefreshCw aria-hidden="true" className={cn("size-3.5", sessions.isFetching && "animate-spin")} />刷新会话</Button>
        </div>
        {notice ? <div role="status" className="mb-4 flex items-start gap-3 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-accent-soft)] px-4 py-3 text-xs leading-6 text-[var(--companion-accent)]"><p className="min-w-0 flex-1 break-words">{notice}</p><button type="button" aria-label="关闭会话状态提示" onClick={() => setNotice(null)} className="flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3" /></button></div> : null}
        {sessions.isError ? <SkillSectionError message={sessions.data ? "会话状态更新失败，当前展示上次加载的内容。" : "暂时无法读取进行中的会话。"} busy={sessions.isFetching} onRetry={() => { void sessions.refetch() }} /> : null}
        {sessions.isPending ? <ActivityLoading label="正在读取进行中的会话…" /> : sessionItems.length ? <div className="grid gap-4 xl:grid-cols-2">{sessionItems.map((session) => {
          const context = sessionContext(session)
          return <article key={session.id} className="flex min-w-0 flex-col rounded-[22px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5">
            <div className="flex flex-wrap items-start gap-2"><div className="min-w-0 flex-1 basis-40"><h3 className="break-words text-sm font-medium [overflow-wrap:anywhere]">{session.skillName}</h3><p className="mt-2 truncate text-[11px] text-[var(--companion-muted)]" title={context.name}>{context.name}</p></div><StatusBadge status={session.status} /></div>
            <p className="mt-4 text-[11px] text-[var(--companion-accent)]">{stepLabels[session.currentStep] ?? "当前引导步骤"}</p>
            {session.pendingQuestion ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-fg)] [overflow-wrap:anywhere]">{session.pendingQuestion}</p> : <p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">此步骤没有待回答的问题，可回到原会话查看进展。</p>}
            <div className="mt-4 space-y-1.5 text-[10px] leading-5 text-[var(--companion-dim)]"><p className="flex items-center gap-1.5"><Clock3 aria-hidden="true" className="size-3" />最近更新 · {formatSkillTime(session.updatedAtMs)}</p><p>有效期至 {formatSkillTime(session.expiresAtMs)}</p></div>
            <details className="mt-3 text-[11px] leading-6 text-[var(--companion-dim)]"><summary className="w-fit cursor-pointer rounded-sm outline-offset-4">会话详情</summary><dl className="mt-2 grid grid-cols-2 gap-3"><div><dt>设置来源</dt><dd className="text-[var(--companion-muted)]">{sourceLabels[session.bindingSource]}</dd></div><div><dt>技能版本</dt><dd className="break-all text-[var(--companion-muted)]">{session.skillVersion}</dd></div><div className="col-span-2"><dt>步骤标识</dt><dd className="break-all text-[var(--companion-muted)]">{session.currentStep}</dd></div></dl></details>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
              {context.destination ? <Button type="button" variant="secondary" disabled={cancel.isPending} onClick={() => continueChat(context.destination!)} className="h-9 rounded-full px-4 text-xs">{ongoing(session) ? "继续聊天" : "查看对应聊天"}<ArrowUpRight aria-hidden="true" className="size-3.5" /></Button> : null}
              {ongoing(session) ? <Button id={`skill-session-cancel-${session.id}`} type="button" variant="ghost" disabled={cancel.isPending} onClick={(event) => { triggerRef.current = event.currentTarget; setCancelError(null); cancel.reset(); setCancelTarget(session) }} className="h-9 rounded-full px-3 text-xs text-[var(--companion-muted)] hover:bg-[var(--companion-danger-bg)] hover:text-[var(--companion-danger)]"><Square aria-hidden="true" className="size-3" />取消本次引导</Button> : null}
            </div>
          </article>
        })}</div> : !sessions.isError ? <SkillEmpty title="暂时没有等待继续的引导" description="在聊天中开启多步引导后，可以在这里查看进展，或回到对应聊天继续。" /> : null}
      </section>

      <section aria-labelledby="skills-runs-heading">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2 id="skills-runs-heading" className="flex items-center gap-2 text-base font-medium"><Activity aria-hidden="true" className="size-4 text-[var(--companion-accent)]" />最近的运行记录</h2><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">展示最近最多 {activityLimit} 条记录，筛选仅作用于这批内容，不代表全部历史。</p></div><Button type="button" variant="ghost" disabled={runs.isFetching || cancel.isPending} onClick={() => { void runs.refetch() }} className="h-8 rounded-full text-xs text-[var(--companion-muted)]"><RefreshCw aria-hidden="true" className={cn("size-3.5", runs.isFetching && "animate-spin")} />刷新记录</Button></div>
        <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--companion-dim)]" /><Input aria-label="搜索本批运行记录的技能、聊天或执行说明" type="search" maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索技能、聊天或执行说明" className="h-10 rounded-xl border-[var(--companion-border)] bg-[var(--companion-panel)] pl-10 text-xs placeholder:text-[var(--companion-dim)]" /></div>
          <select aria-label="筛选本批运行记录的状态" value={status} onChange={(event) => { const value = event.target.value; if (value === "all" || runStatuses.includes(value as CompanionSkillRunStatus)) setStatus(value as CompanionSkillRunStatus | "all") }} className="h-10 min-w-0 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-3 text-xs text-[var(--companion-fg)] outline-offset-4"><option value="all">全部状态</option>{runStatuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</select>
        </div>
        {runs.data ? <p aria-live="polite" className="mb-3 text-[11px] text-[var(--companion-dim)]">已加载 {runItems.length} 条 · 当前显示 {filteredRuns.length} 条</p> : null}
        {runs.isError ? <SkillSectionError message={runs.data ? "运行记录更新失败，当前展示上次加载的内容。" : "暂时无法读取运行记录。"} busy={runs.isFetching} onRetry={() => { void runs.refetch() }} /> : null}
        {runs.isPending ? <ActivityLoading label="正在读取最近运行记录…" /> : filteredRuns.length ? <div className="space-y-3">{filteredRuns.map((run) => <RunCard key={run.id} run={run} conversationName={conversationName(run.agentId, run.groupChatId)} destination={destination(run.agentId, run.groupChatId)} onContinue={continueChat} />)}</div> : !runs.isError ? <SkillEmpty title={query || status !== "all" ? "这批记录里没有匹配的结果" : "还没有运行记录"} description={query || status !== "all" ? "试试其他关键词或状态。这里只搜索最近加载的记录。" : "当技能在对话或后台任务中实际运行后，这里会展示对应的执行记录。"} /> : null}
      </section>

      {cancelTarget ? <Dialog open onOpenChange={(open) => { if (!open && !cancel.isPending) { setCancelTarget(null); setCancelError(null) } }}>
        <DialogContent showCloseButton={!cancel.isPending} onCloseAutoFocus={(event) => { event.preventDefault(); if (triggerRef.current?.isConnected) triggerRef.current.focus(); else headingRef.current?.focus() }} className={cn(styles.theme, "dark max-h-[calc(100svh-2rem)] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
          <DialogHeader><DialogTitle>取消这次引导？</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">将结束“{cancelTarget.skillName}”当前这次引导。已有聊天记录仍会保留，之后也可以在聊天中重新发起。</DialogDescription></DialogHeader>
          <div className="rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4 text-xs leading-6"><p className="font-medium">{sessionContext(cancelTarget).name}</p><p className="mt-1 text-[var(--companion-muted)]">当前记录：{statusLabels[cancelTarget.status]}</p></div>
          {cancelError ? <p role="alert" className="rounded-xl bg-[var(--companion-danger-bg)] px-3 py-2 text-xs leading-6 text-[var(--companion-danger)]">{cancelError}</p> : null}
          <DialogFooter className="m-0 mt-2 gap-2 rounded-none border-0 bg-transparent p-0"><DialogClose asChild><Button type="button" variant="ghost" disabled={cancel.isPending} className="rounded-full px-5">保留引导</Button></DialogClose><Button type="button" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate(cancelTarget.id)} className="rounded-full px-5">{cancel.isPending ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Square aria-hidden="true" className="size-3" />}{cancel.isPending ? "正在取消…" : cancelError ? "重试取消" : "确认取消"}</Button></DialogFooter>
        </DialogContent>
      </Dialog> : null}
    </div>
  )
}
