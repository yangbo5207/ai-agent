"use client"

import { useRef, useState } from "react"
import { Check, History, LoaderCircle, MoreHorizontal, Pencil, Search, SearchX, Trash2, X } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { HeraHavenImageConversation } from "@/auth/local-herahaven-image-history"
import { ImageAction } from "./image-action"
import { formatImageTime, getConversationImages } from "./types"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversations: HeraHavenImageConversation[]
  activeId?: string
  busy: boolean
  onSelect: (conversation: HeraHavenImageConversation) => void
  onDelete: (id: string) => Promise<boolean>
  onRename: (id: string, title: string) => Promise<void>
}

const toolClass = "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xs text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40"

export function ImageHistoryDrawer(props: Props) {
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    {props.open && <ImageHistoryContent {...props} />}
  </Dialog>
}

function ImageHistoryContent(props: Props) {
  const [search, setSearch] = useState("")
  const [deleting, setDeleting] = useState<HeraHavenImageConversation | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const query = search.trim().toLocaleLowerCase()
  const visible = props.conversations.filter((item) => item.title.toLocaleLowerCase().includes(query))
  const clearSearch = () => { setSearch(""); searchRef.current?.focus({ preventScroll: true }) }
  const cancelDelete = () => {
    if (removing) return
    const button = deleting ? dialogRef.current?.querySelector<HTMLButtonElement>(`[data-conversation-id="${CSS.escape(deleting.id)}"]`) : null
    setDeleting(null)
    setError("")
    if (button && !button.disabled) button.focus({ preventScroll: true })
    else dialogRef.current?.focus({ preventScroll: true })
  }
  async function deleteSelected() {
    if (!deleting || removing || props.busy) return
    setRemoving(true)
    setError("")
    try {
      if (await props.onDelete(deleting.id)) { setDeleting(null); dialogRef.current?.focus({ preventScroll: true }) }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "创作记录删除失败。") }
    finally { setRemoving(false) }
  }
  return <DialogPortal>
    <DialogOverlay className="bg-black/35" />
    <DialogPrimitive.Content ref={dialogRef} tabIndex={-1} aria-describedby={undefined} onEscapeKeyDown={(event) => { if (removing) event.preventDefault() }} onPointerDownOutside={(event) => { if (removing) event.preventDefault() }} className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] max-w-full flex-col overflow-hidden border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl outline-none sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:h-dvh sm:w-96 sm:border-l sm:border-t-0">
      <header className="flex min-h-20 shrink-0 items-center justify-between gap-3 px-5 py-4">
        <div className="flex min-w-0 items-baseline gap-3"><DialogTitle className="text-lg font-semibold">创作历史</DialogTitle><span className="text-xs tabular-nums text-neutral-500">{props.conversations.length} 条</span></div>
        <ImageAction label="关闭创作历史"><button type="button" disabled={removing} aria-label="关闭创作历史" onClick={() => props.onOpenChange(false)} className={toolClass}><X className="size-[18px]" /></button></ImageAction>
      </header>
      <div className="shrink-0 px-5 pb-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-neutral-500" />
          <input ref={searchRef} type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="搜索对话名称" placeholder="搜索创作" className="block h-12 w-full min-w-0 appearance-none rounded-xs border border-neutral-200 bg-neutral-50 pl-11 pr-12 text-base text-neutral-900 outline-none placeholder:text-neutral-500 hover:border-neutral-300 focus:border-ring focus:bg-white focus:ring-2 focus:ring-ring/10 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none" />
          <button type="button" disabled={!search} tabIndex={search ? 0 : -1} onClick={clearSearch} aria-label="清空搜索" className="absolute inset-y-0 right-0.5 my-auto flex size-11 items-center justify-center rounded-xs text-neutral-500 hover:bg-neutral-200/50 disabled:invisible"><X className="size-4" /></button>
        </div>
        <p role="status" className="sr-only">{query ? `找到 ${visible.length} 条创作` : `共 ${props.conversations.length} 条创作`}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-3">
        {visible.length ? <div className="flex flex-col gap-4 pb-3">{groupConversations(visible).map((group) => <section key={group.label} aria-label={group.label}>
          <h3 className="flex items-center justify-between px-3 pb-2 pt-2 text-xs font-medium text-neutral-500"><span>{group.label}</span><span className="tabular-nums">{group.conversations.length}</span></h3>
          <ul className="flex flex-col gap-0.5">{group.conversations.map((conversation) => <ImageHistoryRow key={conversation.id} conversation={conversation} selected={props.activeId === conversation.id} disabled={props.busy || removing} onOpen={() => props.onSelect(conversation)} onRename={props.onRename} onDelete={() => { setDeleting(conversation); setError("") }} />)}</ul>
        </section>)}</div> : <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-5 py-10 text-center">
          {query ? <SearchX className="size-7 text-neutral-300" /> : <History className="size-7 text-neutral-300" />}<p className="text-sm font-medium text-neutral-600">{query ? "没有匹配的创作" : "还没有创作历史"}</p>{query && <button type="button" onClick={clearSearch} className="h-11 rounded-xs px-3 text-sm font-medium text-primary hover:bg-accent">清空搜索</button>}
        </div>}
      </div>
      {deleting && <div className="shrink-0 border-t border-neutral-200 bg-neutral-50 px-5 py-4">
        <div className="flex items-start gap-3"><Trash2 className="mt-0.5 size-[18px] shrink-0 text-red-500" /><div className="min-w-0 flex-1"><p className="text-sm font-semibold">删除这条创作？</p><p title={deleting.title} className="mt-1 truncate text-sm text-neutral-600">{deleting.title}</p><p className="mt-1.5 text-xs leading-5 text-neutral-500">图集中的图片会保留。</p></div></div>
        {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2"><button type="button" autoFocus disabled={removing} onClick={cancelDelete} className="h-11 rounded-xs px-4 text-sm font-medium text-neutral-600 hover:bg-neutral-200/60 disabled:opacity-40">取消</button><button type="button" disabled={removing || props.busy} onClick={() => void deleteSelected()} className="flex h-11 items-center justify-center gap-2 rounded-xs bg-red-600 px-4 text-sm font-medium text-white enabled:hover:bg-red-700 disabled:opacity-40">{removing ? <LoaderCircle className="size-[15px] animate-spin motion-reduce:animate-none" /> : <Trash2 className="size-[15px]" />}{removing ? "正在删除" : "删除对话"}</button></div>
      </div>}
    </DialogPrimitive.Content>
  </DialogPortal>
}

function ImageHistoryRow({ conversation, selected, disabled, onOpen, onDelete, onRename }: {
  conversation: HeraHavenImageConversation
  selected: boolean
  disabled: boolean
  onOpen: () => void
  onDelete: () => void
  onRename: Props["onRename"]
}) {
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(conversation.title)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const restoreFocus = useRef(false)
  const startRenaming = () => { setTitle(conversation.title); setError(""); setRenaming(true) }
  const finishRenaming = () => { restoreFocus.current = true; setRenaming(false); setError("") }
  async function saveTitle() {
    if (!title.trim() || saving || disabled) return
    setSaving(true)
    setError("")
    try { await onRename(conversation.id, title.trim()); finishRenaming() }
    catch (reason) { setError(reason instanceof Error ? reason.message : "重命名失败") }
    finally { setSaving(false) }
  }
  return <li className={`relative rounded-xs transition-colors ${selected ? "bg-accent/70 before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-xs before:bg-primary" : "hover:bg-neutral-50 focus-within:bg-neutral-50"}`}>
    {renaming ? <div className="flex min-h-20 items-center gap-1 px-3 py-3">
      <input autoFocus aria-label="对话名称" maxLength={60} value={title} disabled={saving || disabled} onChange={(event) => setTitle(event.target.value)} onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (event.key === "Enter") { event.preventDefault(); void saveTitle() }
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); if (!saving) finishRenaming() }
      }} className="h-11 min-w-0 flex-1 rounded-xs border border-neutral-200 bg-white px-3 text-base outline-none focus:border-ring focus:ring-2 focus:ring-ring/10 disabled:opacity-50" />
      <ImageAction label="保存名称"><button type="button" disabled={saving || disabled || !title.trim()} onClick={() => void saveTitle()} className={`${toolClass} text-primary`} aria-label={saving ? "正在保存名称" : "保存名称"}>{saving ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" /> : <Check className="size-4" />}</button></ImageAction>
      <ImageAction label="取消重命名"><button type="button" disabled={saving} onClick={finishRenaming} className={toolClass} aria-label="取消重命名"><X className="size-4" /></button></ImageAction>
    </div> : <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] items-center pr-1">
      <button ref={(button) => { if (button && !button.disabled && restoreFocus.current) { button.focus({ preventScroll: true }); restoreFocus.current = false } }} type="button" data-conversation-id={conversation.id} disabled={disabled} onClick={onOpen} aria-current={selected ? "true" : undefined} title={conversation.title} className="flex min-h-20 min-w-0 cursor-pointer flex-col justify-center rounded-xs py-3 pl-4 pr-2 text-left disabled:cursor-not-allowed disabled:opacity-40">
        <span className="line-clamp-2 w-full wrap-anywhere text-sm font-medium leading-5 text-neutral-800">{conversation.title}</span>
        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 tabular-nums text-neutral-500">{selected && <span className="font-medium text-primary">当前</span>}<time dateTime={new Date(conversation.updatedAtMs).toISOString()}>{formatImageTime(conversation.updatedAtMs)}</time><span className="text-neutral-300">·</span><span>{countVisibleRounds(conversation)} 轮</span><span className="text-neutral-300">·</span><span>{getConversationImages(conversation).length} 张</span></span>
      </button>
      <DropdownMenu modal={false}>
        <ImageAction label="更多对话操作"><DropdownMenuTrigger asChild><button type="button" disabled={disabled} className={toolClass} aria-label={`更多对话操作：${conversation.title}`}><MoreHorizontal className="size-[18px]" /></button></DropdownMenuTrigger></ImageAction>
        <DropdownMenuContent align="end" className="w-40 rounded-xs bg-white" onCloseAutoFocus={(event) => { if (renaming) event.preventDefault() }}>
          <DropdownMenuItem onSelect={startRenaming} className="min-h-11 cursor-pointer text-xs"><Pencil className="size-[15px]" />重命名</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onDelete} className="min-h-11 cursor-pointer text-xs text-red-600"><Trash2 className="size-[15px]" />删除对话</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
    {error && <p role="alert" className="px-4 pb-3 text-xs text-red-600">{error}</p>}
  </li>
}

function countVisibleRounds(conversation: HeraHavenImageConversation) {
  const repository = conversation.repository
  const entries = new Map(repository.messages.map((item) => [item.message.id, item]))
  let item = entries.get(repository.headId ?? repository.messages.at(-1)?.message.id ?? "")
  let count = 0
  const visited = new Set<string>()
  while (item && !visited.has(item.message.id)) {
    visited.add(item.message.id)
    if (item.message.role === "user") count++
    item = item.parentId ? entries.get(item.parentId) : undefined
  }
  return count
}

function groupConversations(conversations: HeraHavenImageConversation[]) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const weekStart = new Date(today)
  weekStart.setDate(weekStart.getDate() - 6)
  const groups = ["今天", "昨天", "近 7 天", "更早"].map((label) => ({ label, conversations: [] as HeraHavenImageConversation[] }))
  for (const conversation of [...conversations].sort((a, b) => b.updatedAtMs - a.updatedAtMs)) {
    const index = conversation.updatedAtMs >= today.getTime() ? 0 : conversation.updatedAtMs >= yesterday.getTime() ? 1 : conversation.updatedAtMs >= weekStart.getTime() ? 2 : 3
    groups[index]!.conversations.push(conversation)
  }
  return groups.filter((group) => group.conversations.length > 0)
}
