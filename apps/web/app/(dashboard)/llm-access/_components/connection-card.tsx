"use client"

import type { LocalLlmConfigItem } from "@/auth/local-llm-config"
import { Check, ChevronDown, CircleAlert, CircleCheck, Clock3, LoaderCircle, Pencil, Plug, Radio, Trash2 } from "lucide-react"
import { Switch } from "@repo/ui/switch"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { connectionRequestKey, formatConnectionTime, protocolLabel, summarizeAddress, type ConnectionTestResult } from "./connection-model"

type ConnectionCardProps = {
  item: LocalLlmConfigItem
  selected: boolean
  busy: boolean
  testing: boolean
  testResult: ConnectionTestResult | null
  onSelect: () => void
  onEdit: () => void
  onToggle: () => void
  onDelete: () => void
  onTest: () => void
}

const effortLabels = { minimal: "最少", low: "较低", medium: "适中", high: "较高" } as const

function safeTestMessage(message: string, item: LocalLlmConfigItem) {
  // Upstream errors may repeat request URLs or credentials. Keep this text
  // informational without exposing the secret-bearing request configuration.
  let safe = message.replaceAll(item.baseURL, summarizeAddress(item.baseURL))
    .replace(/https?:\/\/[^\s<>"']+/gi, (url) => summarizeAddress(url))
  if (item.apiKey) safe = safe.replaceAll(item.apiKey, "[密钥已隐藏]")
  return safe
}

export function ConnectionCard({ item, selected, busy, testing, testResult, onSelect, onEdit, onToggle, onDelete, onTest }: ConnectionCardProps) {
  const current = selected && item.enabled
  const locked = busy || testing
  const result = testResult?.requestKey === connectionRequestKey(item) ? testResult : null
  const address = safeTestMessage(summarizeAddress(item.baseURL), item)
  const testLabel = testing ? "正在测试" : result?.status === "success" ? "当次 HTTP 可达" : result?.status === "error" ? "当次测试失败" : "尚未测试"
  const testTone = !testing && result?.status === "error" ? "text-[var(--companion-danger)]" : !testing && result?.status === "success" ? "text-[var(--companion-accent)]" : "text-[var(--companion-muted)]"

  return (
    <article aria-labelledby={`connection-name-${item.id}`} aria-busy={testing} className={cn(styles.theme, "flex min-w-0 flex-col rounded-3xl border bg-[var(--companion-panel)] p-5 transition-colors sm:p-6", current ? "border-[#6b4e60]" : "border-[var(--companion-border)] hover:border-[#594451]")}>
      <div className="flex items-start gap-3">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl", current ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}><Plug aria-hidden="true" className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 break-words text-[10px] leading-5 text-[var(--companion-dim)] [overflow-wrap:anywhere]">{item.providerName?.trim() || "自定义服务"}</p>
          <h3 id={`connection-name-${item.id}`} className="break-words text-sm font-medium leading-6 text-[var(--companion-fg)] [overflow-wrap:anywhere]">{item.name}</h3>
        </div>
        <div className="shrink-0 pt-2">
          <Switch id={`connection-toggle-${item.id}`} checked={item.enabled} disabled={locked} onCheckedChange={() => onToggle()} aria-label={`${item.enabled ? "停用" : "启用"}连接：${item.name}`} />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[10px]">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1", current ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}>
          {current ? <Check aria-hidden="true" className="size-3" /> : <span aria-hidden="true" className={cn("size-1.5 rounded-full", item.enabled ? "bg-[var(--companion-muted)]" : "bg-[var(--companion-dim)]")} />}
          {current ? "当前默认" : item.enabled ? "可选" : "已停用"}
        </span>
        <span className="rounded-lg bg-[var(--companion-bg)] px-2.5 py-1 text-[var(--companion-muted)]">{protocolLabel(item.wireApi ?? "chat_completions")}</span>
      </div>

      <div className="mt-5 min-w-0">
        <p className="text-[10px] text-[var(--companion-dim)]">模型</p>
        <p className="mt-1.5 break-words text-sm leading-6 text-[var(--companion-fg)] [overflow-wrap:anywhere]">{item.model}</p>
        <p className="mt-2 break-words text-[11px] leading-6 text-[var(--companion-dim)] [overflow-wrap:anywhere]">{address}</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" role="status" aria-live="polite">
        <span className={cn("inline-flex items-center gap-1.5", testTone)}>
          {testing ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : result?.status === "success" ? <CircleCheck aria-hidden="true" className="size-3.5" /> : result?.status === "error" ? <CircleAlert aria-hidden="true" className="size-3.5" /> : <Radio aria-hidden="true" className="size-3.5" />}
          {testLabel}
        </span>
        {!testing && result ? <time dateTime={new Date(result.checkedAtMs).toISOString()} className="text-[10px] text-[var(--companion-dim)]">{formatConnectionTime(result.checkedAtMs)}</time> : null}
        {!testing && result && typeof result.latencyMs === "number" && Number.isFinite(result.latencyMs) ? <span className="text-[10px] tabular-nums text-[var(--companion-dim)]">{result.latencyMs.toLocaleString("zh-CN")} 毫秒</span> : null}
      </div>

      <details className="mt-4 border-t border-[var(--companion-border)] pt-3">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm py-1 text-[11px] leading-6 text-[var(--companion-muted)] outline-offset-4 [&::-webkit-details-marker]:hidden"><ChevronDown aria-hidden="true" className="size-3.5" />连接与测试详情</summary>
        <div className="mt-3 space-y-4 text-xs">
          <dl className="grid min-w-0 gap-3 text-[11px] sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2"><dt className="text-[var(--companion-dim)]">服务地址</dt><dd className="mt-1.5 break-words leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{address}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">请求协议</dt><dd className="mt-1.5 text-[var(--companion-muted)]">{protocolLabel(item.wireApi ?? "chat_completions")}</dd></div>
            <div><dt className="text-[var(--companion-dim)]">推理强度</dt><dd className="mt-1.5 text-[var(--companion-muted)]">{item.wireApi === "responses" && item.reasoningEffort ? effortLabels[item.reasoningEffort] : "不指定"}</dd></div>
            <div className="sm:col-span-2"><dt className="flex items-center gap-1.5 text-[var(--companion-dim)]"><Clock3 aria-hidden="true" className="size-3" />最近修改</dt><dd className="mt-1.5 text-[var(--companion-muted)]">{formatConnectionTime(item.updatedAtMs)}</dd></div>
          </dl>
          <div className={cn("rounded-xl p-3.5 text-[11px] leading-6", result?.status === "error" && !testing ? "bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "bg-[var(--companion-bg)] text-[var(--companion-muted)]")}>
            {testing ? <p>正在检查本次请求的 HTTP 响应…</p> : result ? <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{safeTestMessage(result.message, item) || (result.status === "success" ? "本次请求已收到成功的 HTTP 响应。" : "本次测试未能收到成功的 HTTP 响应，请检查设置后重试。")}</p> : <p>这组请求参数尚未测试，可以点击下方的「测试连接」。</p>}
            <p className="mt-2 text-[var(--companion-dim)]">启用表示允许选用这条连接，不代表已连通。测试仅检查当次 HTTP 响应，实际聊天输出需在对话中确认。</p>
          </div>
        </div>
      </details>

      <div className="mt-auto flex flex-col gap-3 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
        <Button id={`connection-select-${item.id}`} type="button" variant={current ? "secondary" : "outline"} disabled={locked || !item.enabled || current} onClick={onSelect} className="h-9 rounded-full px-4 text-xs sm:mr-auto">{current ? <Check aria-hidden="true" className="size-3.5" /> : null}{current ? "已设为默认" : "设为默认"}</Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button id={`connection-edit-${item.id}`} type="button" variant="ghost" disabled={locked} onClick={onEdit} className="h-9 flex-1 rounded-full px-3 text-xs text-[var(--companion-muted)] sm:flex-none"><Pencil aria-hidden="true" className="size-3.5" />编辑</Button>
          <Button id={`connection-test-${item.id}`} type="button" variant="ghost" disabled={locked} onClick={onTest} className="h-9 flex-1 rounded-full px-3 text-xs text-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)] sm:flex-none">{testing ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Radio aria-hidden="true" className="size-3.5" />}{testing ? "测试中…" : "测试连接"}</Button>
          <Button id={`connection-delete-${item.id}`} type="button" variant="ghost" size="icon" disabled={locked} onClick={onDelete} aria-label={`删除连接：${item.name}`} title="删除连接" className="size-9 rounded-full text-[var(--companion-dim)] hover:bg-[var(--companion-danger-bg)] hover:text-[var(--companion-danger)]"><Trash2 aria-hidden="true" className="size-3.5" /></Button>
        </div>
      </div>
    </article>
  )
}
