"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { CompanionSkillPermissionGrantListResponse, CompanionSkillPermissionTarget } from "@repo/contracts"
import { ArrowUpRight, LoaderCircle, RefreshCw, ShieldCheck } from "lucide-react"
import { Switch } from "@repo/ui/switch"
import { getCompanionSkillPermissionGrants, updateCompanionSkillPermissionGrant } from "@/auth/api"
import { getCompanionLibrary } from "@/auth/companion-library"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { formatSkillTime, permissionDefinitions, skillError } from "./skill-model"
import { SkillEmpty, SkillNotice, SkillSectionError } from "./skills-shared"

type PermissionAction = {
  definition: (typeof permissionDefinitions)[number]
  target: CompanionSkillPermissionTarget
  targetLabel: string
  granted: boolean
  inherits: boolean
}

export function SkillsPermissions({ userId, active, targetValue, onTargetChange, onOpenReminders }: {
  userId: string; active: boolean; targetValue: string; onTargetChange: (value: string) => void; onOpenReminders: () => void
}) {
  const queryClient = useQueryClient()
  const queryKey = ["companion-skills", userId, "permissions"]
  const permissions = useQuery({ queryKey, queryFn: ({ signal }) => getCompanionSkillPermissionGrants(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const library = useQuery({ queryKey: ["companion-library", userId], queryFn: ({ signal }) => getCompanionLibrary(signal), enabled: active, staleTime: 30_000, retry: 1 })
  const [action, setAction] = useState<PermissionAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const locked = useRef(false)
  const mounted = useRef(true)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const isGlobal = targetValue === "user:"
  const agent = library.data?.items.find((item) => `agent:${item.id}` === targetValue)
  const validTarget = isGlobal || Boolean(agent)
  const target: CompanionSkillPermissionTarget = isGlobal ? { scopeType: "user", scopeId: null } : { scopeType: "agent", scopeId: agent?.id ?? targetValue.slice(6) }
  const targetLabel = isGlobal ? "账号默认" : agent?.name ?? "所选伙伴"
  const grants = permissions.data?.items ?? []

  async function confirm() {
    if (!action || locked.current) return
    locked.current = true
    setBusy(true); setError(null)
    const selected = action
    try {
      await queryClient.cancelQueries({ queryKey, exact: true })
      const { grant } = await updateCompanionSkillPermissionGrant({ target: selected.target, skillId: selected.definition.skillId, permissionCode: selected.definition.code, granted: selected.granted })
      await queryClient.cancelQueries({ queryKey, exact: true })
      queryClient.setQueryData<CompanionSkillPermissionGrantListResponse>(queryKey, (current) => ({ items: [grant, ...(current?.items ?? []).filter((item) => item.id !== grant.id)] }))
      await queryClient.invalidateQueries({ queryKey, exact: true })
      if (mounted.current) {
        setAction(null)
        setNotice(`「${selected.targetLabel}」的「${selected.definition.name}」${grant.status === "active" ? "已授权" : "已撤销此范围的授权"}。${grant.status === "revoked" ? selected.target.scopeType === "user" ? "伙伴已有的单独授权仍然保留。" : "若账号已授权，该伙伴仍可继承使用。" : ""}`)
      }
    } catch (cause) { if (mounted.current) setError(skillError(cause, "权限设置未能保存，请重试。")) }
    finally { locked.current = false; if (mounted.current) setBusy(false) }
  }

  return <div>
    <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><h2 ref={heading} tabIndex={-1} className="flex items-center gap-2 text-sm font-medium outline-offset-4"><ShieldCheck className="size-4 text-[var(--companion-accent)]" />由你决定，伙伴可以做什么</h2><p className="mt-2 max-w-xl text-xs leading-6 text-[var(--companion-muted)]">启用技能与授予权限是两件事。可以统一授权，也可以仅为一位伙伴授权；这里的权限用于伙伴单聊。</p></div>
      <label className="block shrink-0 text-[11px] text-[var(--companion-dim)] sm:w-64"><span className="mb-2 block">授权范围</span><select value={targetValue} disabled={busy || action !== null} onChange={(event) => { onTargetChange(event.target.value); setNotice(null) }} className="h-11 w-full rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] px-3 text-sm text-[var(--companion-fg)] outline-offset-4 disabled:opacity-50"><option value="user:">账号默认 · 所有伙伴</option>{!validTarget ? <option value={targetValue}>所选伙伴暂不可用</option> : null}{library.data?.items.map((item) => <option key={item.id} value={`agent:${item.id}`}>{item.name}{item.archived ? " · 已归档" : item.status === "draft" ? " · 草稿" : ""}</option>)}</select></label>
    </div>
    {library.isError ? <SkillSectionError message="伙伴列表未能更新，已加载的选项仍会保留。" onRetry={() => { void library.refetch() }} busy={library.isFetching} /> : null}
    {permissions.isError ? <SkillSectionError message="权限信息未能更新，请重新加载后再修改授权。" onRetry={() => { void permissions.refetch() }} busy={permissions.isFetching} /> : null}
    <SkillNotice error={null} notice={notice} onClose={() => setNotice(null)} />
    {!validTarget ? library.isPending ? <p role="status" className="py-10 text-center text-xs text-[var(--companion-muted)]">正在读取所选伙伴…</p> : <SkillEmpty title="暂时找不到这位伙伴" description="请重新加载伙伴列表，或选择其他范围。已有授权不会被自动修改。" /> : <>
      <div className="mb-4 flex items-center justify-between gap-3 text-[11px] text-[var(--companion-dim)]"><p>{isGlobal ? "账号授权会被所有伙伴继承" : `正在管理 ${targetLabel} 的单独授权`}</p><Button type="button" variant="ghost" disabled={permissions.isFetching || busy} onClick={() => { void permissions.refetch() }} className="h-8 rounded-full text-[11px]"><RefreshCw className={cn("size-3", permissions.isFetching && "animate-spin")} />刷新</Button></div>
      {permissions.isPending ? <div role="status" className="rounded-2xl bg-[var(--companion-panel)] p-10 text-center text-xs text-[var(--companion-muted)]">正在读取授权信息…</div> : permissions.data ? <div className="grid gap-4 lg:grid-cols-2">{permissionDefinitions.map((definition) => {
        const Icon = definition.icon
        const matches = grants.filter((grant) => grant.skillId === definition.skillId && grant.permissionCode === definition.code)
        const globalGrant = matches.some((grant) => grant.scopeType === "user" && grant.scopeId === userId && grant.status === "active")
        const direct = matches.find((grant) => grant.scopeType === target.scopeType && grant.scopeId === (isGlobal ? userId : target.scopeId))
        const directEnabled = direct?.status === "active"
        const effective = globalGrant || directEnabled
        const inherited = !isGlobal && globalGrant
        const partnerCount = matches.filter((grant) => grant.scopeType === "agent" && grant.status === "active").length
        const status = permissions.isError ? "状态待确认" : inherited && !directEnabled ? "继承账号授权" : effective ? "已授权使用" : "尚未授权"
        const switchId = `skill-permission-${definition.code.replace(":", "-")}`
        return <article key={definition.code} className="flex min-w-0 flex-col rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6">
          <div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Icon className="size-5" /></span><div className="min-w-0"><h3 className="text-sm font-medium">{definition.name}</h3><p className={cn("mt-2 text-[11px]", effective && !permissions.isError ? "text-[var(--companion-accent)]" : "text-[var(--companion-dim)]")}>{status}</p></div></div>
          <p className="mt-4 text-xs leading-7 text-[var(--companion-muted)]">{definition.description}</p>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-[var(--companion-bg)] p-3.5"><label htmlFor={switchId} className="text-xs">{isGlobal ? "账号授权" : "此伙伴单独授权"}</label><Switch id={switchId} checked={directEnabled} disabled={busy || permissions.isError} aria-label={`${directEnabled ? "撤销" : "授予"}${targetLabel}的${definition.name}权限`} onCheckedChange={(granted) => { trigger.current = document.getElementById(switchId); setError(null); setNotice(null); setAction({ definition, target, targetLabel, granted, inherits: inherited }) }} /></div>
          <p className="mt-3 text-[11px] leading-6 text-[var(--companion-dim)]">{isGlobal ? `${partnerCount} 位伙伴另有单独授权，撤销账号授权不会撤销这些设置。` : inherited ? "账号已授权。关闭单独授权仍会继承账号权限；如需仅让部分伙伴使用，请撤销账号授权，再逐个授权。" : "开启后仅此伙伴可用，其他伙伴的授权不受影响。"}</p>
          <p className="mt-3 text-[11px] leading-6 text-[var(--companion-dim)]">{definition.note}</p>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[var(--companion-border)] pt-4 text-[10px] text-[var(--companion-dim)]"><span className="mt-4">{direct ? `此范围更新于 ${formatSkillTime(direct.updatedAtMs)}` : "此范围尚无单独授权记录"}</span>{definition.code === "memory:read" ? <Link href={agent ? `/memories?agent=${encodeURIComponent(agent.id)}` : "/memories"} className={cn(styles.accentLink, "mt-4 inline-flex items-center gap-1 rounded-sm text-[11px]")}>管理记忆<ArrowUpRight className="size-3" /></Link> : <Button type="button" variant="ghost" onClick={onOpenReminders} className="mt-3 h-8 rounded-full px-2 text-[11px] text-[var(--companion-accent)]">查看提醒计划<ArrowUpRight className="size-3" /></Button>}</div>
        </article>
      })}</div> : null}
    </>}
    <Dialog open={action !== null} onOpenChange={(open) => { if (!open && !busy && !locked.current) setAction(null) }}>
      <DialogContent showCloseButton={!busy} onCloseAutoFocus={(event) => { event.preventDefault(); if (trigger.current?.isConnected) trigger.current.focus(); else heading.current?.focus() }} className={cn(styles.theme, "dark max-h-[calc(100svh-2rem)] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
        <DialogHeader><DialogTitle>{action?.granted ? "确认授予这项权限？" : "撤销此范围的授权？"}</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">{action ? `「${action.targetLabel}」· ${action.definition.name}` : "确认权限设置"}</DialogDescription></DialogHeader>
        {action ? <div className="space-y-3 text-xs leading-7 text-[var(--companion-muted)]"><p>{action.granted ? action.target.scopeType === "user" ? "此授权允许所有伙伴使用这项能力。若只希望一位伙伴使用，请返回后选择该伙伴再授权。" : "此授权仅适用于所选伙伴。技能本身也需要启用，才会按相应场景执行。" : action.target.scopeType === "user" ? "账号默认授权将被撤销，伙伴已有的单独授权仍然有效。" : action.inherits ? "撤销单独授权后，这位伙伴仍会继承账号授权，并可继续使用此能力。" : "此伙伴的单独授权将被撤销。之后如有账号授权，仍会继承使用。"}</p><p className="rounded-xl bg-[var(--companion-bg)] p-3">{action.definition.note}</p></div> : null}
        {error ? <p role="alert" className="rounded-xl bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)]">{error}</p> : null}
        <DialogFooter className="m-0 mt-2 gap-2 rounded-none border-0 bg-transparent p-0"><Button type="button" variant="ghost" disabled={busy} onClick={() => { if (!locked.current) setAction(null) }} className="rounded-full px-5">返回</Button><Button type="button" variant={action?.granted ? "default" : "destructive"} disabled={busy} onClick={() => { void confirm() }} className="rounded-full px-5">{busy ? <LoaderCircle className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}{busy ? "正在保存…" : action?.granted ? "确认授权" : "确认撤销"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
