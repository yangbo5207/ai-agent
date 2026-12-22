"use client"

import { useState } from "react"
import type { CompanionSkillCatalogItem } from "@repo/contracts"
import { ChevronDown, Copy, LoaderCircle, LockKeyhole, Puzzle, RotateCcw } from "lucide-react"
import { Switch } from "@repo/ui/switch"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { kindLabels, scopeLabels, skillIcons, sourceLabels } from "./skill-model"

export function SkillCard({ item, targetLabel, global, busy, pending, permissionState, onToggle, onReset, onOpenPermissions, onSchedule }: {
  item: CompanionSkillCatalogItem; targetLabel: string; global: boolean; busy: boolean; pending: boolean;
  permissionState: "granted" | "missing" | "unknown"; onToggle: (enabled: boolean) => void; onReset: () => void; onOpenPermissions: () => void; onSchedule: () => void
}) {
  const [copyStatus, setCopyStatus] = useState<string | null>(null)
  const Icon = skillIcons[item.manifest.id as keyof typeof skillIcons] ?? Puzzle
  const requiresPermission = item.manifest.permissions?.some((permission) => permission.approvalMode !== "none") ?? false
  async function copyExample(value: string) {
    try { await navigator.clipboard.writeText(value); setCopyStatus("示例已复制，可以粘贴到对话中。") }
    catch { setCopyStatus("暂时无法复制，可以选中示例文字手动复制。") }
  }

  return <article className="flex min-w-0 flex-col rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 transition-colors hover:border-[#594451] sm:p-6" aria-busy={pending}>
    <div className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Icon aria-hidden="true" className="size-5" /></span><div className="min-w-0 flex-1"><p className="mb-1 text-[10px] text-[var(--companion-dim)]">{kindLabels[item.manifest.kind]}</p><h3 className="break-words text-sm font-medium">{item.manifest.name}</h3></div><div className="flex shrink-0 items-center gap-2 pt-1">{pending ? <LoaderCircle aria-label="正在保存" className="size-3.5 animate-spin text-[var(--companion-accent)]" /> : null}<Switch aria-label={`${item.effectiveEnabled ? "停用" : "启用"}${targetLabel}的${item.manifest.name}`} checked={item.effectiveEnabled} disabled={busy} onCheckedChange={onToggle} /></div></div>
    <p className="mt-4 text-xs leading-7 text-[var(--companion-muted)]">{item.manifest.description}</p>
    <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px]"><span className={cn("inline-flex items-center gap-1.5", item.effectiveEnabled ? "text-[var(--companion-accent)]" : "text-[var(--companion-dim)]")}><span className="size-1.5 rounded-full bg-current" />{item.effectiveEnabled ? "已启用" : "已停用"}</span>{item.manifest.scopes.map((scope) => <span key={scope} className="rounded-md bg-[var(--companion-elevated)] px-2 py-1 text-[var(--companion-muted)]">{scopeLabels[scope]}</span>)}</div>
    {requiresPermission ? <button type="button" onClick={onOpenPermissions} className="mt-4 flex w-fit items-center gap-1.5 rounded-lg text-left text-[11px] leading-6 text-[var(--companion-accent)]"><LockKeyhole className="size-3.5 shrink-0" />{permissionState === "granted" ? "所需权限已授权 · 管理" : permissionState === "unknown" ? "权限状态待确认 · 查看" : global ? "账号默认未授权 · 管理权限" : "需要授权才能执行 · 去设置"}</button> : null}
    <details className="mt-4 border-t border-[var(--companion-border)] pt-3 text-xs"><summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm py-1 text-[var(--companion-muted)] outline-offset-4 [&::-webkit-details-marker]:hidden"><ChevronDown className="size-3.5" />怎样使用</summary><div className="mt-2 space-y-2">{item.manifest.triggerExamples.length ? item.manifest.triggerExamples.map((example) => <div key={example} className="flex items-start gap-2 rounded-xl bg-[var(--companion-bg)] p-3"><p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-xs leading-6 text-[var(--companion-muted)]">{example}</p><Button type="button" variant="ghost" size="icon-sm" aria-label={`复制示例：${example}`} className="rounded-full text-[var(--companion-dim)]" onClick={() => { void copyExample(example) }}><Copy className="size-3.5" /></Button></div>) : <p className="text-[11px] leading-6 text-[var(--companion-dim)]">启用后，伙伴会根据对话内容判断是否使用。</p>}{copyStatus ? <p role="status" className="text-[11px] leading-6 text-[var(--companion-accent)]">{copyStatus}</p> : null}<p className="pt-1 text-[10px] leading-6 text-[var(--companion-dim)]">{item.manifest.kind === "background" ? "需要在提醒计划中安排时间，示例文字不会自动创建计划。" : "启用只是允许使用，仍会根据对话需要触发。"} · v{item.manifest.version}</p></div></details>
    <div className="mt-auto flex flex-wrap items-center gap-2 pt-5 text-[11px] text-[var(--companion-dim)]"><span className="mr-auto">{item.overrideEnabled !== null ? global ? "已设为账号默认" : "已为此处单独设置" : `继承${sourceLabels[item.bindingSource]}`}</span>{item.overrideEnabled !== null ? <Button type="button" variant="ghost" disabled={busy} onClick={onReset} className="h-8 rounded-full px-2 text-[11px] text-[var(--companion-muted)]"><RotateCcw className="size-3" />{global ? "恢复系统默认" : "恢复继承"}</Button> : null}{item.manifest.kind === "background" ? <Button type="button" variant="secondary" onClick={onSchedule} className="h-8 rounded-full px-3 text-[11px]">安排提醒</Button> : null}</div>
  </article>
}
