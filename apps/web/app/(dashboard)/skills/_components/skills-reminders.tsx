"use client"

import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { CompanionSkillBackgroundJob, CompanionSkillBackgroundJobListResponse, CreateCompanionSkillBackgroundJobRequest } from "@repo/contracts"
import { BellRing, CalendarClock, CircleAlert, Clock3, LoaderCircle, Plus, RefreshCw } from "lucide-react"
import { cancelCompanionSkillBackgroundJob, createCompanionSkillBackgroundJob, getCompanionSkillBackgroundJobs, getCompanionSkillCatalog, getCompanionSkillPermissionGrants } from "@/auth/api"
import { getCompanionLibrary } from "@/auth/companion-library"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { formatSkillTime as formatTime, isSkillPermissionGranted } from "./skill-model"
import { SkillEmpty, SkillSectionError } from "./skills-shared"

const reminderSkillId = "goal-check-in-reminder"
const oneYearMs = 365 * 24 * 60 * 60_000
const statusLabels: Record<CompanionSkillBackgroundJob["status"], string> = {
  scheduled: "等待执行", running: "正在执行", retrying: "等待重试", completed: "已完成", failed: "执行失败", cancelled: "已取消",
}
function localDateTime(value: number) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

function canCancel(job: CompanionSkillBackgroundJob) {
  return job.status === "scheduled" || job.status === "retrying"
}

function useReminderDependencies(userId: string, active: boolean) {
  const companions = useQuery({ queryKey: ["companion-library", userId], queryFn: ({ signal }) => getCompanionLibrary(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const permissions = useQuery({ queryKey: ["companion-skills", userId, "permissions"], queryFn: ({ signal }) => getCompanionSkillPermissionGrants(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const catalog = useQuery({ queryKey: ["companion-skills", userId, "catalog", "user:"], queryFn: ({ signal }) => getCompanionSkillCatalog({ scopeType: "user", scopeId: null }, signal), enabled: active, staleTime: 30_000, retry: 1 })
  return { companions, permissions, catalog }
}

type RemindersProps = { userId: string; active: boolean; onOpenPermissions: (agentId: string) => void; onOpenCatalog: () => void }

export function SkillsReminders({ userId, active, onOpenPermissions, onOpenCatalog }: RemindersProps) {
  const queryClient = useQueryClient()
  const [limit, setLimit] = useState(20)
  const [creating, setCreating] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<CompanionSkillBackgroundJob | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const newButton = useRef<HTMLButtonElement | null>(null)
  const cancelButton = useRef<HTMLButtonElement | null>(null)
  const cancelLock = useRef(false)
  const jobPrefix = ["companion-skills", userId, "background-jobs"] as const
  const jobs = useQuery({ queryKey: [...jobPrefix, limit], queryFn: ({ signal }) => getCompanionSkillBackgroundJobs(limit, signal), enabled: active, staleTime: 30_000, retry: 1 })
  const dependencies = useReminderDependencies(userId, active)

  async function applyJob(job: CompanionSkillBackgroundJob) {
    await queryClient.cancelQueries({ queryKey: jobPrefix })
    const cached = queryClient.getQueriesData<CompanionSkillBackgroundJobListResponse>({ queryKey: jobPrefix })
    for (const [key, data] of cached) {
      const count = typeof key[3] === "number" ? key[3] : 20
      const items = [job, ...(data?.items ?? []).filter((item) => item.id !== job.id)]
        .sort((left, right) => right.createdAtMs - left.createdAtMs || right.id.localeCompare(left.id))
        .slice(0, count)
      queryClient.setQueryData<CompanionSkillBackgroundJobListResponse>(key, { items })
    }
    void queryClient.invalidateQueries({ queryKey: jobPrefix })
  }

  const createMutation = useMutation({
    mutationFn: createCompanionSkillBackgroundJob,
    onSuccess: async ({ job }) => {
      await applyJob(job)
      setCreating(false)
      setNotice(`提醒已创建，当前状态：${statusLabels[job.status]}。安排时间为 ${formatTime(job.scheduledAtMs)}。`)
    },
  })
  const cancelMutation = useMutation({
    mutationFn: cancelCompanionSkillBackgroundJob,
    onSuccess: async ({ job }) => {
      await applyJob(job)
      setCancelTarget(null)
      setNotice(job.status === "cancelled" ? "这条提醒已取消。" : `提醒当前状态为「${statusLabels[job.status]}」，尚未取消。`)
    },
    onError: () => { void queryClient.invalidateQueries({ queryKey: jobPrefix }) },
  })
  const currentCancelTarget = cancelTarget ? jobs.data?.items.find((job) => job.id === cancelTarget.id) ?? cancelTarget : null

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:rounded-3xl sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><BellRing aria-hidden="true" className="size-4" /></span><div><h2 className="text-sm font-medium">在约定的时间，提醒你一下</h2><p className="mt-2 max-w-xl text-xs leading-6 text-[var(--companion-muted)]">让伙伴在站内对话里留下一条复盘提醒。每次安排只执行一次。</p></div></div>
          <Button ref={newButton} type="button" disabled={!active} onClick={() => { createMutation.reset(); setNotice(null); setCreating(true) }} className="h-10 rounded-full px-4 text-xs"><Plus aria-hidden="true" className="size-3.5" />安排提醒</Button>
        </div>
        <div className="mt-5 space-y-1 border-t border-[var(--companion-border)] pt-4 text-[11px] leading-6 text-[var(--companion-dim)]"><p>提醒会写入对应伙伴的站内对话，不会发送浏览器或系统推送。服务约每 5 分钟检查一次，实际到达可能晚于约定时间。</p><p>停用能力、撤销授权或归档伙伴，不会自动取消已有提醒。执行时会再次检查能力与授权，检查不通过会记为失败；不再需要的提醒请在这里取消。</p></div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl" aria-labelledby="skills-reminders-list">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--companion-border)] px-5 py-4 sm:px-6"><div><h2 id="skills-reminders-list" className="text-sm font-medium">提醒记录</h2><p className="mt-1 text-[11px] text-[var(--companion-dim)]">按创建时间查看最近 {limit} 条，不代表全部历史。</p></div><Button type="button" variant="ghost" disabled={jobs.isFetching || !active} onClick={() => { void jobs.refetch() }} className="h-9 rounded-full px-3 text-xs text-[var(--companion-muted)]"><RefreshCw aria-hidden="true" className={cn("size-3.5", jobs.isFetching && "animate-spin")} />刷新状态</Button></div>
        {notice ? <p role="status" className="border-b border-[var(--companion-border)] bg-[var(--companion-accent-soft)] px-5 py-3 text-xs leading-6 text-[var(--companion-accent)] sm:px-6">{notice}</p> : null}
        {jobs.isError ? <div className="p-5 sm:p-6"><SkillSectionError message="提醒记录暂时读取失败，已显示的记录可能不是最新状态。" onRetry={() => { void jobs.refetch() }} busy={jobs.isFetching} /></div> : null}
        {jobs.isPending ? <div role="status" className="flex items-center gap-2 px-5 py-10 text-xs text-[var(--companion-muted)]"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />正在读取提醒记录…</div> : jobs.data?.items.length === 0 && !jobs.isError ? <div className="p-5 sm:p-6"><SkillEmpty title="还没有安排提醒" description="为一个想继续跟进的目标，约定下次聊聊的时间。" /></div> : null}
        {jobs.data?.items.length ? <ul className="divide-y divide-[var(--companion-border)]">{jobs.data.items.map((job) => <li key={job.id} className="p-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1 basis-48"><p className="break-words text-sm font-medium [overflow-wrap:anywhere]">{job.agentName}</p><p className="mt-1 text-[11px] text-[var(--companion-dim)]">{job.skillName}</p></div><span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[10px]", job.status === "failed" ? "bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : job.status === "scheduled" || job.status === "retrying" ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}>{statusLabels[job.status]}</span></div>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--companion-muted)]"><CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />约定时间 · {formatTime(job.scheduledAtMs)}</p>
          {job.note ? <p className="mt-3 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{job.note}</p> : <p className="mt-3 text-xs text-[var(--companion-dim)]">未添加备注</p>}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] leading-6 text-[var(--companion-dim)]"><span>创建于 {formatTime(job.createdAtMs)}</span>{job.status === "retrying" ? <span>下次尝试 {formatTime(job.nextAttemptAtMs)} · 已尝试 {job.attempts}/{job.maxAttempts} 次</span> : null}{job.completedAtMs !== null ? <span>完成于 {formatTime(job.completedAtMs)}</span> : null}{job.cancelledAtMs !== null ? <span>取消于 {formatTime(job.cancelledAtMs)}</span> : null}</div>
          {job.lastError ? <p className="mt-3 rounded-xl bg-[var(--companion-danger-bg)] px-3 py-2 text-xs leading-6 text-[var(--companion-danger)] [overflow-wrap:anywhere]">最近一次错误：{job.lastError}</p> : null}
          {canCancel(job) ? <Button type="button" variant="ghost" disabled={cancelMutation.isPending} onClick={(event) => { cancelButton.current = event.currentTarget; cancelMutation.reset(); setCancelTarget(job) }} className="mt-3 h-8 rounded-full px-3 text-[11px] text-[var(--companion-muted)]">取消这条提醒</Button> : null}
        </li>)}</ul> : null}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--companion-border)] px-5 py-4 text-[11px] text-[var(--companion-dim)] sm:px-6"><span>最多可读取最近 100 条记录。</span><Button type="button" variant="ghost" disabled={!active || jobs.isFetching} onClick={() => setLimit((current) => current === 20 ? 100 : 20)} className="h-8 rounded-full px-3 text-[11px]">{limit === 20 ? "查看最近 100 条" : "收起为最近 20 条"}</Button></div>
      </section>

      {creating ? <ReminderDialog userId={userId} dependencies={dependencies} busy={createMutation.isPending} error={createMutation.error ? errorMessage(createMutation.error, "提醒创建失败，请稍后重试。") : null} onClose={() => setCreating(false)} onRestoreFocus={() => newButton.current?.focus()} onOpenCatalog={onOpenCatalog} onOpenPermissions={onOpenPermissions} onSave={async (input) => { try { await createMutation.mutateAsync(input); return true } catch { return false } }} /> : null}

      <Dialog open={currentCancelTarget !== null} onOpenChange={(open) => { if (!open && !cancelMutation.isPending && !cancelLock.current) setCancelTarget(null) }}>
        <DialogContent showCloseButton={!cancelMutation.isPending} className={cn(styles.theme, "dark max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")} onCloseAutoFocus={(event) => { event.preventDefault(); if (cancelButton.current?.isConnected) cancelButton.current.focus(); else newButton.current?.focus() }}>
          <DialogHeader><DialogTitle>取消这条提醒？</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">{currentCancelTarget ? `${currentCancelTarget.agentName} · ${formatTime(currentCancelTarget.scheduledAtMs)}` : ""}<br />只有等待执行或等待重试的提醒可以取消。已写入对话的消息不会被删除。</DialogDescription></DialogHeader>
          {currentCancelTarget && !canCancel(currentCancelTarget) ? <p role="status" className="text-xs leading-6 text-[var(--companion-muted)]">当前状态已变为「{statusLabels[currentCancelTarget.status]}」，不能再取消。</p> : null}
          {cancelMutation.isError ? <p role="alert" className="rounded-xl bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)]">{errorMessage(cancelMutation.error, "取消失败，请刷新状态后重试。")}</p> : null}
          <DialogFooter className="m-0 mt-2 gap-2 rounded-none border-0 bg-transparent p-0"><Button type="button" variant="ghost" disabled={cancelMutation.isPending} onClick={() => { if (!cancelLock.current) setCancelTarget(null) }} className="rounded-full">保留提醒</Button><Button type="button" disabled={cancelMutation.isPending || !currentCancelTarget || !canCancel(currentCancelTarget)} onClick={() => { if (currentCancelTarget && canCancel(currentCancelTarget) && !cancelMutation.isPending && !cancelLock.current) { cancelLock.current = true; cancelMutation.mutate(currentCancelTarget.id, { onSettled: () => { cancelLock.current = false } }) } }} className="rounded-full">{cancelMutation.isPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}{cancelMutation.isPending ? "正在取消…" : "确认取消"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

type ReminderDialogProps = {
  userId: string
  dependencies: ReturnType<typeof useReminderDependencies>
  busy: boolean
  error: string | null
  onClose: () => void
  onRestoreFocus: () => void
  onOpenPermissions: (agentId: string) => void
  onOpenCatalog: () => void
  onSave: (input: CreateCompanionSkillBackgroundJobRequest) => Promise<boolean>
}

function ReminderDialog({ userId, dependencies, busy, error, onClose, onRestoreFocus, onOpenCatalog, onOpenPermissions, onSave }: ReminderDialogProps) {
  const { companions, permissions, catalog } = dependencies
  const formId = useId()
  const [initial] = useState(() => ({ agentId: companions.data?.items.find((agent) => agent.status === "published" && !agent.archived)?.id ?? "", scheduledAt: localDateTime(Math.ceil((Date.now() + 5 * 60_000) / 60_000) * 60_000), note: "" }))
  const [draft, setDraft] = useState(initial)
  const [localError, setLocalError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [discard, setDiscard] = useState(false)
  const pendingAction = useRef<() => void>(onClose)
  const lock = useRef(false)
  const mounted = useRef(false)
  const continueButton = useRef<HTMLButtonElement | null>(null)
  const dateInput = useRef<HTMLInputElement | null>(null)
  const pending = busy || saving
  const dirty = draft.agentId !== initial.agentId || draft.scheduledAt !== initial.scheduledAt || draft.note.trim() !== initial.note
  const hasDependencyError = companions.isError || permissions.isError || catalog.isError
  const ready = Boolean(companions.data && permissions.data && catalog.data) && !hasDependencyError
  const fetching = companions.isFetching || permissions.isFetching || catalog.isFetching
  const eligible = companions.data?.items.filter((agent) => agent.status === "published" && !agent.archived) ?? []
  const chosen = eligible.find((agent) => agent.id === draft.agentId)
  const capability = catalog.data?.items.find((item) => item.manifest.id === reminderSkillId)
  const hasPermission = isSkillPermissionGranted(permissions.data?.items ?? [], userId, reminderSkillId, "proactive_message:write", draft.agentId)
  const canSchedule = ready && Boolean(chosen) && capability?.effectiveEnabled === true && hasPermission
  const timestamp = draft.scheduledAt ? new Date(draft.scheduledAt).getTime() : NaN
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "本地时区"

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (!dirty && !pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty, pending])
  useEffect(() => { if (discard) continueButton.current?.focus() }, [discard])

  function retryDependencies() {
    void Promise.allSettled([companions.refetch(), permissions.refetch(), catalog.refetch()])
  }

  function requestClose(action: () => void = onClose) {
    if (pending || lock.current) return
    pendingAction.current = action
    if (dirty) setDiscard(true)
    else action()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || lock.current) return
    setLocalError(null)
    if (!canSchedule) { setLocalError("请先确认伙伴、提醒能力与授权状态均已就绪。"); return }
    const now = Date.now()
    if (!Number.isFinite(timestamp) || timestamp < now + 60_000 || timestamp > now + oneYearMs) {
      setLocalError("请选择至少 1 分钟后、365 天以内的时间。建议预留 2 分钟以上。"); dateInput.current?.focus(); return
    }
    if (draft.note.trim().length > 500) { setLocalError("备注最多填写 500 个字符。"); return }
    lock.current = true
    setSaving(true)
    try {
      await onSave({ skillId: reminderSkillId, agentId: draft.agentId, scheduledAtMs: timestamp, ...(draft.note.trim() ? { note: draft.note.trim() } : {}) })
    } catch {
      if (mounted.current) setLocalError("提醒创建失败，填写的内容已保留，请重试。")
    } finally {
      lock.current = false
      if (mounted.current) setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) { if (discard && !pending) setDiscard(false); else requestClose() } }}>
      <DialogContent showCloseButton={!pending} className={cn(styles.theme, "dark flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-lg sm:rounded-3xl")} onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }} onEscapeKeyDown={(event) => { event.preventDefault(); if (discard && !pending) setDiscard(false); else requestClose() }} onPointerDownOutside={(event) => { event.preventDefault(); if (!discard) requestClose() }}>
        <DialogHeader className="shrink-0 border-b border-[var(--companion-border)] px-5 py-5 pr-12 sm:px-6 sm:pr-14"><DialogTitle className="flex items-center gap-2 text-lg"><CalendarClock aria-hidden="true" className="size-4 text-[var(--companion-accent)]" />{discard ? "放弃这次安排？" : "安排一次提醒"}</DialogTitle><DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">{discard ? "尚未提交的内容不会保留，已有提醒不受影响。" : "选择一位伙伴，约定下次回顾目标的时间。"}</DialogDescription></DialogHeader>
        {discard ? <p className="min-h-0 flex-1 overflow-y-auto px-5 py-5 text-sm leading-7 text-[var(--companion-muted)] sm:px-6">你可以继续填写，也可以放弃当前内容并离开。</p> : null}
        <form id={formId} hidden={discard} noValidate onSubmit={(event) => { void submit(event) }} className={cn("min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6", discard && "hidden")}>
          {!ready ? hasDependencyError ? <SkillSectionError message="暂时无法确认伙伴、能力或授权信息，当前不能安排提醒。" onRetry={retryDependencies} busy={fetching} /> : <p role="status" className="flex items-center gap-2 text-xs leading-6 text-[var(--companion-muted)]"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />正在确认伙伴与授权信息…</p> : null}
          <div className="space-y-2"><label htmlFor={`${formId}-agent`} className="text-xs font-medium">由哪位伙伴提醒你</label><select id={`${formId}-agent`} value={draft.agentId} onChange={(event) => { setDraft((current) => ({ ...current, agentId: event.target.value })); setLocalError(null) }} disabled={pending || !companions.data || companions.isError} className="h-11 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)] disabled:opacity-50"><option value="">请选择伙伴</option>{eligible.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select><p className="text-[11px] leading-6 text-[var(--companion-dim)]">仅可选择已启用、未归档的伙伴。需要恢复伙伴时，请先前往「我的伙伴」。</p>{ready && eligible.length === 0 ? <p className="text-xs leading-6 text-[var(--companion-muted)]">目前没有可安排提醒的伙伴。</p> : null}</div>
          {ready && !capability ? <SkillSectionError message="当前未找到提醒能力，请刷新能力信息后重试。" onRetry={retryDependencies} busy={fetching} /> : ready && !capability?.effectiveEnabled ? <div className="rounded-xl bg-[var(--companion-elevated)] p-3.5 text-xs leading-6 text-[var(--companion-muted)]"><p>全局提醒能力尚未开启。</p><Button type="button" variant="outline" disabled={pending} onClick={() => requestClose(() => { onClose(); onOpenCatalog() })} className="mt-2 h-8 rounded-full text-[11px]">前往能力设置</Button></div> : null}
          {ready && chosen && !hasPermission ? <div className="rounded-xl bg-[var(--companion-elevated)] p-3.5 text-xs leading-6 text-[var(--companion-muted)]"><p>这位伙伴还没有写入主动提醒的有效授权。</p><Button type="button" variant="outline" disabled={pending} onClick={() => requestClose(() => { onClose(); onOpenPermissions(draft.agentId) })} className="mt-2 h-8 rounded-full text-[11px]">前往授权设置</Button></div> : null}
          <div className="space-y-2"><label htmlFor={`${formId}-time`} className="text-xs font-medium">提醒时间</label><Input ref={dateInput} id={`${formId}-time`} type="datetime-local" value={draft.scheduledAt} min={localDateTime(Math.ceil((Date.now() + 120_000) / 60_000) * 60_000)} max={localDateTime(Date.now() + oneYearMs)} onChange={(event) => { setDraft((current) => ({ ...current, scheduledAt: event.target.value })); setLocalError(null) }} disabled={pending} required className="h-11 rounded-xl bg-[var(--companion-bg)] dark:bg-[var(--companion-bg)]" /><p className="text-[11px] leading-6 text-[var(--companion-dim)]">至少提前 1 分钟，最多安排到 365 天后；建议预留 2 分钟以上。</p><p className="flex items-start gap-2 rounded-xl bg-[var(--companion-bg)] p-3 text-xs leading-6 text-[var(--companion-muted)]"><Clock3 aria-hidden="true" className="mt-1 size-3.5 shrink-0" /><span>{Number.isFinite(timestamp) ? formatTime(timestamp) : "请选择有效时间"}<br /><span className="text-[11px] text-[var(--companion-dim)]">本地时区 · {timezone}</span></span></p></div>
          <div className="space-y-2"><div className="flex items-center justify-between gap-3"><label htmlFor={`${formId}-note`} className="text-xs font-medium">想提醒的事 <span className="font-normal text-[var(--companion-dim)]">（选填）</span></label><span className="text-[11px] tabular-nums text-[var(--companion-dim)]">{draft.note.length}/500</span></div><Textarea id={`${formId}-note`} value={draft.note} maxLength={500} onChange={(event) => { setDraft((current) => ({ ...current, note: event.target.value })); setLocalError(null) }} disabled={pending} placeholder="例如：回顾这周的阅读计划，聊聊最有收获的一页。" className="field-sizing-fixed min-h-28 rounded-xl bg-[var(--companion-bg)] p-3 text-sm leading-7 dark:bg-[var(--companion-bg)]" /></div>
          <p className="text-[11px] leading-6 text-[var(--companion-dim)]">这是站内对话提醒，不是系统推送。后台约每 5 分钟检查一次，可能存在调度延迟。</p>
        </form>
        <div className="shrink-0 border-t border-[var(--companion-border)] px-5 py-4 sm:px-6">{!discard && (localError || error) ? <p role="alert" className="mb-3 flex max-h-24 items-start gap-2 overflow-y-auto rounded-xl bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)]"><CircleAlert aria-hidden="true" className="mt-1 size-3.5 shrink-0" /><span className="min-w-0 break-words">{localError || error}</span></p> : null}<DialogFooter className="m-0 flex-row flex-wrap justify-end gap-2 rounded-none border-0 bg-transparent p-0">{discard ? <><Button ref={continueButton} type="button" variant="ghost" disabled={pending} onClick={() => setDiscard(false)} className="h-10 rounded-full px-4 text-xs">继续填写</Button><Button type="button" variant="destructive" disabled={pending} onClick={() => { if (!pending && !lock.current) pendingAction.current() }} className="h-10 rounded-full px-4 text-xs">放弃并离开</Button></> : <><Button type="button" variant="ghost" disabled={pending} onClick={() => requestClose()} className="h-10 rounded-full px-4 text-xs">取消</Button><Button type="submit" form={formId} disabled={pending || !canSchedule} className="h-10 rounded-full px-4 text-xs">{pending ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <BellRing aria-hidden="true" className="size-3.5" />}{pending ? "正在安排…" : "确认安排"}</Button></>}</DialogFooter></div>
      </DialogContent>
    </Dialog>
  )
}
