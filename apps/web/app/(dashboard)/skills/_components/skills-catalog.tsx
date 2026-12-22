"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { CompanionSkillBindingTarget, CompanionSkillCatalogResponse, CompanionSkillKind } from "@repo/contracts"
import { LoaderCircle, RefreshCw, Search, X } from "lucide-react"
import { getAgentGroupChats, getCompanionSkillCatalog, getCompanionSkillPermissionGrants, updateCompanionSkillBinding } from "@/auth/api"
import { getCompanionLibrary } from "@/auth/companion-library"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { SkillCard } from "./skill-card"
import { isSkillPermissionGranted, kindLabels, skillError } from "./skill-model"
import { SkillEmpty, SkillNotice, SkillSectionError } from "./skills-shared"

export function SkillsCatalog({ userId, active, resetVersion, onOpenPermissions, onSchedule }: {
  userId: string; active: boolean; resetVersion: number; onOpenPermissions: (agentId?: string) => void; onSchedule: () => void
}) {
  const queryClient = useQueryClient()
  const [targetValue, setTargetValue] = useState("user:")
  const [q, setQ] = useState("")
  const [kind, setKind] = useState<CompanionSkillKind | "all">("all")
  const [view, setView] = useState<"all" | "enabled" | "custom">("all")
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const locked = useRef(false)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { setTargetValue("user:"); setQ(""); setKind("all"); setView("all") }, [resetVersion])
  const agents = useQuery({ queryKey: ["companion-library", userId], queryFn: ({ signal }) => getCompanionLibrary(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const groups = useQuery({ queryKey: ["agent-group-chats"], queryFn: getAgentGroupChats, enabled: active, staleTime: 30_000, retry: 1 })
  const permissions = useQuery({ queryKey: ["companion-skills", userId, "permissions"], queryFn: ({ signal }) => getCompanionSkillPermissionGrants(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const target = useMemo<CompanionSkillBindingTarget>(() => targetValue.startsWith("agent:") ? { scopeType: "agent", scopeId: targetValue.slice(6) } : targetValue.startsWith("group:") ? { scopeType: "group", scopeId: targetValue.slice(6) } : { scopeType: "user", scopeId: null }, [targetValue])
  const currentAgent = agents.data?.items.find((agent) => agent.id === target.scopeId)
  const currentGroup = groups.data?.items.find((group) => group.id === target.scopeId)
  const validTarget = target.scopeType === "user" || (target.scopeType === "agent" ? Boolean(currentAgent) : Boolean(currentGroup))
  const targetLoading = target.scopeType === "agent" ? agents.isPending : target.scopeType === "group" ? groups.isPending : false
  const targetLabel = target.scopeType === "user" ? "账号默认" : target.scopeType === "agent" ? currentAgent?.name ?? "所选伙伴" : currentGroup?.title ?? "所选群聊"
  const catalogKey = ["companion-skills", userId, "catalog", targetValue]
  const catalog = useQuery({ queryKey: catalogKey, queryFn: ({ signal }) => getCompanionSkillCatalog(target, signal), enabled: active && validTarget, staleTime: 30_000, retry: 1 })
  const items = catalog.data?.items ?? []
  const enabledCount = items.filter((item) => item.effectiveEnabled).length
  const customCount = items.filter((item) => item.overrideEnabled !== null).length
  const term = q.trim().toLocaleLowerCase()
  const filtered = items.filter((item) => (kind === "all" || item.manifest.kind === kind)
    && (view === "all" || (view === "enabled" ? item.effectiveEnabled : item.overrideEnabled !== null))
    && (!term || [item.manifest.name, item.manifest.description, ...item.manifest.triggerExamples].some((text) => text.toLocaleLowerCase().includes(term))))
  const busy = pendingId !== null

  async function saveBinding(skillId: string, enabled: boolean | null) {
    if (locked.current || !validTarget) return
    locked.current = true
    setPendingId(skillId); setError(null); setNotice(null)
    const savedTarget = target
    const savedKey = catalogKey
    try {
      await queryClient.cancelQueries({ queryKey: ["companion-skills", userId, "catalog"] })
      const item = await updateCompanionSkillBinding({ target: savedTarget, skillId, enabled })
      await queryClient.cancelQueries({ queryKey: ["companion-skills", userId, "catalog"] })
      queryClient.setQueryData<CompanionSkillCatalogResponse>(savedKey, (current) => current ? { ...current, items: current.items.map((entry) => entry.manifest.id === item.manifest.id ? item : entry) } : current)
      await queryClient.invalidateQueries({ queryKey: ["companion-skills", userId, "catalog"] })
      if (mounted.current) setNotice(enabled === null ? `「${item.manifest.name}」已恢复${savedTarget.scopeType === "user" ? "系统默认" : "继承设置"}。` : `「${item.manifest.name}」已${item.effectiveEnabled ? "启用" : "停用"}，设置已保存到「${targetLabel}」。`)
    } catch (cause) { if (mounted.current) setError(skillError(cause, "技能设置未能保存，请重试。")) }
    finally { locked.current = false; if (mounted.current) setPendingId(null) }
  }

  return <div>
    <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><h2 className="text-sm font-medium">先选择，想为谁调整</h2><p className="mt-2 max-w-xl text-xs leading-6 text-[var(--companion-muted)]">{target.scopeType === "user" ? "账号默认适用于未单独设置的伙伴和群聊；已有的单独设置会保留。" : target.scopeType === "agent" ? "这里只调整这位伙伴的单聊。群聊和其他伙伴不受影响，会话自身的设置仍可优先生效。" : "这里只调整当前群聊，不改变各位伙伴的单聊设置。"}</p></div>
      <label className="block shrink-0 text-[11px] text-[var(--companion-dim)] sm:w-64"><span className="mb-2 block">技能生效范围</span><select value={targetValue} disabled={busy} onChange={(event) => { setTargetValue(event.target.value); setError(null); setNotice(null) }} className="h-11 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm text-[var(--companion-fg)] outline-offset-4 disabled:opacity-50"><option value="user:">账号默认 · 伙伴与群聊</option>{!validTarget ? <option value={targetValue}>所选范围暂不可用</option> : null}<optgroup label="伙伴的单聊">{agents.data?.items.map((agent) => <option key={agent.id} value={`agent:${agent.id}`}>{agent.name}{agent.archived ? " · 已归档" : agent.status === "draft" ? " · 草稿" : ""}</option>)}</optgroup><optgroup label="群聊">{groups.data?.items.map((group) => <option key={group.id} value={`group:${group.id}`}>{group.title}</option>)}</optgroup></select></label>
    </div>
    {agents.isError ? <SkillSectionError message="伙伴范围列表未能更新，已加载的选项仍会保留。" onRetry={() => { void agents.refetch() }} busy={agents.isFetching} /> : null}
    {groups.isError ? <SkillSectionError message="群聊范围列表未能更新，已加载的选项仍会保留。" onRetry={() => { void groups.refetch() }} busy={groups.isFetching} /> : null}
    <SkillNotice error={error} notice={notice} onClose={() => { setError(null); setNotice(null) }} />
    {!validTarget ? targetLoading ? <p role="status" className="py-10 text-center text-xs text-[var(--companion-muted)]">正在读取所选范围…</p> : <SkillEmpty title="这个范围暂时不可用" description="请重新加载伙伴或群聊列表，或选择其他范围。页面不会自动改写账号默认设置。" /> : <>
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--companion-dim)]" /><Input aria-label="搜索技能名称、用途或示例" placeholder="想让 TA 帮你做什么？" value={q} maxLength={120} onChange={(event) => setQ(event.target.value)} className="h-10 rounded-xl pl-10 pr-10 dark:bg-[var(--companion-panel)]" />{q ? <button type="button" aria-label="清空技能搜索" onClick={() => setQ("")} className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--companion-dim)]"><X className="size-3.5" /></button> : null}</div>
        <div className="flex flex-wrap items-center gap-3"><div role="group" aria-label="技能状态" className="inline-flex gap-1 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1">{([{ value: "all", label: "全部", count: items.length }, { value: "enabled", label: "已启用", count: enabledCount }, { value: "custom", label: "单独设置", count: customCount }] as const).map((entry) => <button key={entry.value} type="button" aria-pressed={view === entry.value} onClick={() => setView(entry.value)} className={cn("rounded-lg px-3 py-2 text-[11px]", view === entry.value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]")}>{entry.label}<span className="ml-1.5 text-[10px] opacity-75">{catalog.data ? entry.count : "—"}</span></button>)}</div><label className="min-w-32 flex-1"><span className="sr-only">技能分类</span><select value={kind} onChange={(event) => setKind(event.target.value as CompanionSkillKind | "all")} className="h-10 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-3 text-xs outline-offset-4"><option value="all">所有类型</option>{Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
      </div>
      <div className="mb-4 flex items-center justify-between gap-3 text-[11px] text-[var(--companion-dim)]"><p aria-live="polite">{catalog.isPending ? "正在整理可用技能…" : catalog.data ? `${filtered.length} 项技能 · ${targetLabel}` : "技能暂时无法读取"}{catalog.isFetching && !catalog.isPending ? <LoaderCircle className="ml-2 inline size-3 animate-spin" aria-label="正在更新" /> : null}</p><Button type="button" variant="ghost" disabled={catalog.isFetching || busy} onClick={() => { void catalog.refetch() }} className="h-8 rounded-full px-2 text-[11px] text-[var(--companion-muted)]"><RefreshCw className="size-3" />刷新</Button></div>
      {catalog.isError ? <SkillSectionError message={catalog.data ? "技能列表更新失败，当前为已加载的设置。" : "暂时无法读取技能设置。"} busy={catalog.isFetching} onRetry={() => { void catalog.refetch() }} /> : null}
      {permissions.isError ? <SkillSectionError message="执行权限暂时无法确认，技能开关仍可查看；使用受控技能前请重新读取权限。" busy={permissions.isFetching} onRetry={() => { void permissions.refetch() }} /> : null}
      {catalog.isPending ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="正在加载技能" aria-busy="true">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-64 animate-pulse rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)]" />)}</div> : filtered.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filtered.map((item) => {
        const granted = (item.manifest.permissions ?? []).every((permission) => permission.approvalMode === "none" || isSkillPermissionGranted(permissions.data?.items ?? [], userId, item.manifest.id, permission.code, target.scopeType === "agent" ? target.scopeId : null))
        return <SkillCard key={`${targetValue}:${item.manifest.id}`} item={item} targetLabel={targetLabel} global={target.scopeType === "user"} busy={busy || catalog.isError} pending={pendingId === item.manifest.id} permissionState={!permissions.data || permissions.isError ? "unknown" : granted ? "granted" : "missing"} onToggle={(enabled) => { void saveBinding(item.manifest.id, enabled) }} onReset={() => { void saveBinding(item.manifest.id, null) }} onOpenPermissions={() => onOpenPermissions(target.scopeType === "agent" ? target.scopeId ?? undefined : undefined)} onSchedule={onSchedule} />
      })}</div> : !catalog.isError ? <><SkillEmpty title="没有找到匹配的技能" description="试试其他关键词，或清空筛选，看看这个范围支持哪些陪伴方式。" /><div className="mt-4 text-center"><Button type="button" variant="secondary" onClick={() => { setQ(""); setKind("all"); setView("all") }} className="rounded-full px-5 text-xs">清空筛选</Button></div></> : null}
      <p className="mt-6 text-[11px] leading-7 text-[var(--companion-dim)]">停用技能只影响后续启动。已开始的多步规划请到「活动记录」取消；已安排的提醒请到「提醒计划」单独取消。</p>
    </>}
  </div>
}
