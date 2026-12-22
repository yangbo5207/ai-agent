"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, Check, CircleAlert, Globe2, Laptop, LoaderCircle, PlugZap, Plus, RefreshCw, Search, Sparkles, Trash2, X } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import type { LocalLlmConfigItem } from "@/auth/local-llm-config"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { ConnectionActionDialog, type ConnectionAction } from "./connection-action-dialog"
import { ConnectionCard } from "./connection-card"
import { ConnectionEditorDialog } from "./connection-editor-dialog"
import { connectionRequestKey, protocolLabel, summarizeAddress, type ConnectionTestResult } from "./connection-model"
import { useConnections } from "./use-connections"
import { useConnectionTest } from "./use-connection-test"

export function ConnectionsWorkspace() {
  const { profile } = useWebDashboardContext()
  return <ConnectionsSession key={profile.id} />
}

function ConnectionsSession() {
  const connections = useConnections()
  const tester = useConnectionTest()
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<"all" | "enabled" | "disabled">("all")
  const [editor, setEditor] = useState<{ item: LocalLlmConfigItem | null } | null>(null)
  const [action, setAction] = useState<ConnectionAction | null>(null)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [testResults, setTestResults] = useState<Record<string, ConnectionTestResult>>({})
  const [saving, setSaving] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const mounted = useRef(true)
  const testGeneration = useRef(0)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; testGeneration.current++ } }, [])
  const store = connections.store
  const items = store?.items ?? []
  const selected = items.find((item) => item.enabled && item.id === store?.selectedConfigId) ?? null
  const enabledCount = items.filter((item) => item.enabled).length
  const term = search.trim().toLocaleLowerCase()
  const filtered = items.filter((item) => (filter === "all" || (filter === "enabled" ? item.enabled : !item.enabled)) && (!term || [item.name, item.providerName ?? "", item.model, summarizeAddress(item.baseURL)].some((value) => value.toLocaleLowerCase().includes(term))))

  function stopTest() { testGeneration.current++; tester.cancel(); setTestingId(null) }
  function openEditor(item: LocalLlmConfigItem | null, element: HTMLElement | null) {
    stopTest(); connections.clearFeedback(); trigger.current = element; setEditor({ item })
  }
  function openAction(next: ConnectionAction, element: HTMLElement | null) {
    stopTest(); connections.clearFeedback(); trigger.current = element; setAction(next)
  }
  function restoreFocus() {
    if (trigger.current?.isConnected) trigger.current.focus()
    else heading.current?.focus()
  }
  async function testConnection(item: LocalLlmConfigItem) {
    if (tester.busy || !connections.ready) return
    const current = ++testGeneration.current
    setTestingId(item.id)
    const result = await tester.test(item)
    if (mounted.current && current === testGeneration.current) {
      if (result) setTestResults((previous) => ({ ...previous, [item.id]: result }))
      setTestingId(null)
    }
  }
  function confirmAction() {
    if (!action) return
    const changed = action.kind === "clear" ? connections.clear(action.store) : action.kind === "delete" ? connections.remove(action.item) : connections.toggle(action.item)
    if (changed) { setAction(null); if (action.kind === "clear") setTestResults({}) }
  }

  return <DashboardShell appearance="companion" hideHeader title="模型连接">
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7"><SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" /><PlugZap aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">模型连接</h1><Link href="/profile" className={cn(styles.textLink, "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs")}>个人中心<ArrowUpRight className="size-3.5" /></Link></header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <section className="mb-7 flex flex-col gap-5 sm:mb-9 sm:flex-row sm:items-end sm:justify-between"><div><p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Sparkles aria-hidden="true" className="size-3.5" />为每次回应，选一份合适的支持</p><h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">让对话，按你的选择继续</h2><p className="mt-3 max-w-2xl text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">使用平台默认，或连接你熟悉的模型服务。伙伴与共同记忆都在，改变的只是生成回应的模型。</p></div><Button id="connection-new" type="button" disabled={!connections.ready} onClick={(event) => openEditor(null, event.currentTarget)} className="h-10 w-fit rounded-full px-5 text-xs"><Plus className="size-4" />添加连接</Button></section>

        {connections.storageError ? <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-4 text-xs leading-6 text-[var(--companion-danger)]"><CircleAlert className="size-4 shrink-0" /><p className="min-w-0 flex-1 basis-48">{connections.storageError}</p><Button type="button" variant="ghost" onClick={connections.reload} className="rounded-full text-xs"><RefreshCw className="size-3.5" />重新读取</Button></div> : null}
        {connections.error && !editor && !action ? <div role="alert" className="mb-5 rounded-xl bg-[var(--companion-danger-bg)] p-4 text-xs leading-6 text-[var(--companion-danger)]">{connections.error}</div> : null}
        {connections.notice ? <div role="status" className="mb-5 flex items-start gap-3 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-accent-soft)] px-4 py-3 text-xs leading-6 text-[var(--companion-accent)]"><Check className="mt-1 size-4 shrink-0" /><p className="min-w-0 flex-1 break-words">{connections.notice}</p><button type="button" aria-label="关闭提示" onClick={connections.clearFeedback} className="flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3.5" /></button></div> : null}

        {!connections.ready ? <div role="status" className="rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-12 text-center text-xs text-[var(--companion-muted)]">{connections.storageError ? "连接状态暂时无法确认。恢复读取后，即可管理已有配置。" : <span className="inline-flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" />正在读取此浏览器的连接…</span>}</div> : <>
          <div className="mb-8 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section className="min-w-0 rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:p-6" aria-labelledby="connection-default-title"><div className="flex items-center gap-2 text-[11px] text-[var(--companion-accent)]"><span className="size-1.5 rounded-full bg-current" /><h2 id="connection-default-title">当前默认聊天连接</h2></div><div className="mt-4 flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]">{selected ? <PlugZap className="size-5" /> : <Globe2 className="size-5" />}</span><div className="min-w-0 flex-1"><h3 className="break-words text-base font-medium [overflow-wrap:anywhere]">{selected?.name ?? "平台默认"}</h3><p className="mt-2 break-words text-xs leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{selected ? `${selected.model} · ${protocolLabel(selected.wireApi)}` : "无需添加自己的密钥，由平台提供聊天模型。"}</p></div></div><p className="mt-4 text-[11px] leading-6 text-[var(--companion-dim)]">切换将在下一条单聊或群聊消息生效，不会中断已开始的回复，也不会清除聊天和记忆。</p><div className="mt-4 flex flex-wrap items-center gap-2">{selected ? <><Button type="button" variant="secondary" disabled={saving} onClick={(event) => openEditor(selected, event.currentTarget)} className="h-9 rounded-full px-4 text-xs">编辑当前连接</Button><Button type="button" variant="ghost" disabled={saving} onClick={() => connections.choose(null)} className="h-9 rounded-full px-4 text-xs text-[var(--companion-muted)]">改用平台默认</Button></> : <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--companion-elevated)] px-3 py-2 text-[11px] text-[var(--companion-muted)]"><Check className="size-3" />正在使用平台默认</span>}<Link href="/" className={cn(styles.accentLink, "ml-auto inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs")}>回到聊天<ArrowUpRight className="size-3.5" /></Link></div></section>
            <aside className="min-w-0 rounded-3xl border border-[var(--companion-border)] p-5 sm:p-6"><h2 className="flex items-center gap-2 text-sm font-medium"><Laptop className="size-4 text-[var(--companion-accent)]" />保存在此浏览器</h2><p className="mt-3 text-xs leading-7 text-[var(--companion-muted)]">自定义连接和密钥不随账号同步到其他设备，同一浏览器中的账号共用这份设置。</p><p className="mt-2 text-[11px] leading-6 text-[var(--companion-dim)]">使用时，密钥与必要的对话上下文会经本项目 API 转发到你选择的模型服务。测试只发送一条简短请求，可能产生少量服务商用量。</p><p className="mt-3 border-t border-[var(--companion-border)] pt-3 text-[11px] leading-6 text-[var(--companion-dim)]">已启用表示可被选用；测试结果只反映当次请求，不代表持续在线或所有聊天能力可用。</p></aside>
          </div>

          <section aria-labelledby="connection-list-title"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="connection-list-title" ref={heading} tabIndex={-1} className="text-base font-medium outline-offset-4">我的连接<span className="ml-2 text-xs font-normal text-[var(--companion-dim)]">{items.length}</span></h2><p className="text-[11px] text-[var(--companion-dim)]">已启用 {enabledCount} 条 · {items.length - enabledCount} 条已停用</p></div>
            {items.length ? <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center"><div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--companion-dim)]" /><Input type="search" aria-label="搜索连接名称、服务商、模型或地址" maxLength={120} placeholder="搜索连接、服务商或模型" value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 rounded-xl pl-10 dark:bg-[var(--companion-panel)]" /></div><div role="group" aria-label="连接状态筛选" className="inline-flex w-fit gap-1 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1">{([{ value: "all", label: "全部" }, { value: "enabled", label: "已启用" }, { value: "disabled", label: "已停用" }] as const).map((entry) => <button key={entry.value} type="button" aria-pressed={filter === entry.value} onClick={() => setFilter(entry.value)} className={cn("rounded-lg px-3 py-2 text-[11px]", filter === entry.value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]")}>{entry.label}</button>)}</div></div> : null}
            {tester.busy ? <div role="status" className="mb-4 flex items-center gap-3 rounded-xl bg-[var(--companion-accent-soft)] px-4 py-3 text-xs text-[var(--companion-accent)]"><LoaderCircle className="size-3.5 shrink-0 animate-spin" /><p className="min-w-0 flex-1 break-words">正在等待测试响应…</p><Button type="button" variant="ghost" onClick={stopTest} className="rounded-full text-xs">取消测试</Button></div> : null}
            {filtered.length ? <div className="grid gap-4 xl:grid-cols-2">{filtered.map((item) => <ConnectionCard key={item.id} item={item} selected={item.id === selected?.id} busy={saving || tester.busy && item.id !== testingId} testing={tester.busy && testingId === item.id} testResult={testResults[item.id]?.requestKey === connectionRequestKey(item) ? testResults[item.id]! : null} onSelect={() => connections.choose(item.id)} onEdit={() => openEditor(item, document.getElementById(`connection-edit-${item.id}`))} onToggle={() => { if (item.enabled && item.id === selected?.id) openAction({ kind: "disable", item }, document.getElementById(`connection-toggle-${item.id}`)); else connections.toggle(item) }} onDelete={() => openAction({ kind: "delete", item }, document.getElementById(`connection-delete-${item.id}`))} onTest={() => { void testConnection(item) }} />)}</div> : <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-12 text-center"><span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><PlugZap className="size-5" /></span><h3 className="mt-4 text-sm font-medium">{items.length ? "没有找到匹配的连接" : "先用默认，也可以有自己的选择"}</h3><p className="mx-auto mt-3 max-w-md text-xs leading-7 text-[var(--companion-muted)]">{items.length ? "试试其他关键词，或清空筛选查看全部连接。" : "无需添加自定义连接，也可以选择平台默认聊天模型。若有自己的模型服务，添加地址、模型与密钥即可保存为自定义连接。"}</p><Button type="button" variant="secondary" onClick={(event) => { if (items.length) { setSearch(""); setFilter("all") } else openEditor(null, event.currentTarget) }} className="mt-5 h-9 rounded-full px-5 text-xs">{items.length ? "清空筛选" : "添加第一条连接"}</Button></div>}
          </section>

          {items.length ? <details className="mt-7 rounded-2xl border border-[var(--companion-border)] px-4 py-3 text-[11px] text-[var(--companion-dim)]"><summary className="w-fit cursor-pointer rounded-sm leading-6 outline-offset-4">管理此浏览器的连接数据</summary><div className="mt-3 flex flex-wrap items-center gap-4 border-t border-[var(--companion-border)] pt-4"><p className="min-w-0 flex-1 basis-64 leading-7">清空会移除此浏览器保存的全部连接与密钥，并回到平台默认。聊天记录与服务商侧的密钥不受影响。</p><Button type="button" variant="destructive" disabled={saving || tester.busy} onClick={(event) => { if (store) openAction({ kind: "clear", store }, event.currentTarget) }} className="h-9 rounded-full px-4 text-xs"><Trash2 className="size-3.5" />清空连接</Button></div></details> : null}
        </>}
      </div>
    </div>
    {editor ? <ConnectionEditorDialog key={editor.item?.id ?? "new"} item={editor.item} busy={saving} error={connections.error} onClose={() => { setEditor(null); connections.clearFeedback() }} onRestoreFocus={restoreFocus} onTestResult={(item, result) => setTestResults((previous) => ({ ...previous, [item.id]: result }))} onSave={async (draft, activate) => { setSaving(true); try { const saved = connections.saveDraft(draft, editor.item, activate); if (saved) setEditor(null); return saved } finally { setSaving(false) } }} /> : null}
    {action ? <ConnectionActionDialog action={action} selectedId={selected?.id ?? null} error={connections.error} onConfirm={confirmAction} onClose={() => { setAction(null); connections.clearFeedback() }} onRestoreFocus={restoreFocus} /> : null}
  </DashboardShell>
}
