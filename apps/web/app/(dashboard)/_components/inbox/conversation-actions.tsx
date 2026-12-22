"use client"

import { useRef, useState } from "react"
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { AgentGroupChatDetailResponse, AgentGroupChatListResponse, ConversationListResponse, UpdateConversationResponse } from "@repo/contracts"
import { Archive, ArchiveRestore, ImagePlus, LoaderCircle, MoreHorizontal, Pin, PinOff, Settings2, Trash2 } from "lucide-react"
import { updateConversation, uploadConversationImage } from "@/auth/conversation-workspace"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import type { InboxConversation } from "./inbox-conversations"
import styles from "./inbox-theme.module.css"

function applyConversationUpdate(queryClient: QueryClient, userId: string, response: UpdateConversationResponse) {
  queryClient.setQueryData<ConversationListResponse>(["conversation-states", userId], (current) => ({
    items: [response.state, ...(current?.items ?? []).filter((state) => state.kind !== response.state.kind || state.targetId !== response.state.targetId)],
  }))
  if (response.groupChat) {
    const groupChat = response.groupChat
    queryClient.setQueryData<AgentGroupChatListResponse>(["agent-group-chats"], (current) => current ? { ...current, items: current.items.map((item) => item.id === groupChat.id ? groupChat : item) } : current)
    queryClient.setQueryData<AgentGroupChatDetailResponse>(["agent-group-chat", groupChat.id], (current) => current ? { ...current, groupChat } : current)
    void queryClient.invalidateQueries({ queryKey: ["agent-group-chats"] })
    void queryClient.invalidateQueries({ queryKey: ["agent-group-chat", groupChat.id] })
    void queryClient.invalidateQueries({ queryKey: ["conversation-context", userId, "group", groupChat.id] })
  }
  void queryClient.invalidateQueries({ queryKey: ["conversation-states", userId] })
  void queryClient.invalidateQueries({ queryKey: ["companion-library", userId] })
  if (response.state.kind === "agent") void queryClient.invalidateQueries({ queryKey: ["dashboard", "my-agent-inbox"] })
  void queryClient.invalidateQueries({ queryKey: ["conversation-search", userId] })
}

function ActionError({ error }: { error: unknown }) {
  return <p role="alert" className="rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-3 py-2 text-xs leading-5 text-[var(--companion-danger)]">{error instanceof Error ? error.message : "更新失败，请稍后重试。"}</p>
}

function GroupSettingsDialog({ conversation, onClose }: { conversation: Extract<InboxConversation, { kind: "group" }>; onClose: () => void }) {
  const { profile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(conversation.group.title)
  const [imageKey, setImageKey] = useState<string | null>(conversation.group.imageKey ?? null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const uploadMutation = useMutation({
    mutationFn: uploadConversationImage,
    retry: false,
    onSuccess(response) { setImageKey(response.key) },
  })
  const saveMutation = useMutation({
    mutationFn: () => updateConversation("group", conversation.group.id, { title: title.trim(), imageKey }),
    retry: false,
    onMutate: () => Promise.all([
      queryClient.cancelQueries({ queryKey: ["conversation-states", profile.id] }),
      queryClient.cancelQueries({ queryKey: ["agent-group-chats"] }),
      queryClient.cancelQueries({ queryKey: ["agent-group-chat", conversation.group.id] }),
    ]),
    onSuccess(response) { applyConversationUpdate(queryClient, profile.id, response); onClose() },
  })
  const isBusy = uploadMutation.isPending || saveMutation.isPending
  const hasChanges = title.trim() !== conversation.group.title || imageKey !== (conversation.group.imageKey ?? null)
  const canSave = Boolean(title.trim()) && hasChanges && !isBusy

  function uploadFile(file: File | undefined) {
    setFileError(null)
    uploadMutation.reset()
    if (!file) return
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setFileError("头像仅支持 JPG、PNG 或 WebP 图片。"); return }
    if (!file.size || file.size > 2 * 1024 * 1024) { setFileError("请选择不超过 2MB 的有效图片。"); return }
    uploadMutation.mutate(file)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isBusy) onClose() }}>
      <DialogContent className={cn(styles.theme, "flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-[24px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 sm:max-w-md")}>
        <DialogHeader className="shrink-0 px-6 pb-5 pt-6 pr-12">
          <DialogTitle className="text-base text-[var(--companion-fg)]">群聊设置</DialogTitle>
          <DialogDescription className="text-xs leading-6 text-[var(--companion-muted)]">给你们的共同空间换一个名字和头像。</DialogDescription>
        </DialogHeader>
        <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(event) => { event.preventDefault(); if (canSave) saveMutation.mutate() }}>
          <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto px-6 pb-6">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <AgentAvatar className="size-20 rounded-full border-0 text-xl" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" imageKey={imageKey} name={title.trim() || "群聊"} />
                {uploadMutation.isPending ? <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50"><LoaderCircle className="size-5 animate-spin text-white" /></span> : null}
              </div>
              <div className="min-w-0 space-y-2">
                <input ref={fileInputRef} aria-label="上传群头像" type="file" accept="image/jpeg,image/png,image/webp" disabled={isBusy} className="sr-only" tabIndex={-1} onChange={(event) => { uploadFile(event.currentTarget.files?.[0]); event.currentTarget.value = "" }} />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" className="h-8 rounded-full px-3 text-xs" disabled={isBusy} onClick={() => fileInputRef.current?.click()}><ImagePlus className="size-3.5" />{uploadMutation.isPending ? "正在上传" : "更换头像"}</Button>
                  {imageKey ? <Button type="button" variant="ghost" aria-label="移除群头像" title="移除群头像" className="size-8 rounded-full text-[var(--companion-dim)]" disabled={isBusy} onClick={() => { setImageKey(null); uploadMutation.reset(); setFileError(null) }}><Trash2 className="size-3.5" /></Button> : null}
                </div>
                <p className="text-[11px] leading-5 text-[var(--companion-dim)]">JPG、PNG 或 WebP，最大 2MB</p>
              </div>
            </div>
            <label className="grid gap-2"><span className="text-xs font-medium text-[var(--companion-muted)]">群聊名称</span><Input autoFocus value={title} maxLength={120} disabled={isBusy} onChange={(event) => setTitle(event.currentTarget.value)} placeholder="给你们的群聊起个名字" className="h-11 rounded-xl border-[var(--companion-border)] bg-[var(--companion-elevated)] text-sm text-[var(--companion-fg)] placeholder:text-[var(--companion-dim)] focus-visible:ring-[var(--companion-accent)]" /></label>
            {fileError ? <ActionError error={new Error(fileError)} /> : uploadMutation.isError ? <ActionError error={uploadMutation.error} /> : null}
            {saveMutation.isError ? <ActionError error={saveMutation.error} /> : null}
          </div>
          <DialogFooter className="mx-0 mb-0 shrink-0 rounded-b-[24px] border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-4">
            <Button type="button" variant="ghost" className="rounded-full px-5 text-[var(--companion-muted)]" disabled={isBusy} onClick={onClose}>取消</Button>
            <Button type="submit" disabled={!canSave} className="rounded-full bg-[var(--companion-accent)] px-5 text-[var(--companion-accent-strong)] hover:bg-[var(--companion-accent)]/90">{saveMutation.isPending ? <LoaderCircle className="size-4 animate-spin" /> : null}{saveMutation.isPending ? "正在保存" : "保存设置"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ConversationActions({ conversation, onArchived }: { conversation: InboxConversation; onArchived?: (id: string) => void }) {
  const { profile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const targetId = conversation.kind === "agent" ? conversation.agent.id : conversation.group.id
  const mutation = useMutation({
    mutationFn: (changes: { pinned?: boolean; archived?: boolean }) => updateConversation(conversation.kind, targetId, changes),
    retry: false,
    onMutate: () => queryClient.cancelQueries({ queryKey: ["conversation-states", profile.id] }),
    onSuccess(response, changes) {
      applyConversationUpdate(queryClient, profile.id, response)
      setOpen(false)
      if (changes.archived) onArchived?.(conversation.id)
    },
  })

  return <>
    <DropdownMenu open={open} onOpenChange={(nextOpen) => { if (mutation.isPending) return; setOpen(nextOpen); if (nextOpen) mutation.reset() }}>
      <DropdownMenuTrigger asChild><button type="button" aria-label={`${conversation.name}的会话操作`} title="会话操作" className="flex size-7 shrink-0 items-center justify-center rounded-full text-[var(--companion-dim)] transition-colors hover:bg-[var(--companion-elevated)] hover:text-[var(--companion-fg)] focus-visible:outline-2" onClick={(event) => event.stopPropagation()}>{mutation.isPending ? <LoaderCircle className="size-3.5 animate-spin" /> : <MoreHorizontal className="size-4" />}</button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn(styles.theme, "w-44 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)] p-1.5 text-[var(--companion-fg)]")} onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem className="gap-2 rounded-lg px-2 py-2 text-xs" disabled={mutation.isPending} onSelect={(event) => { event.preventDefault(); mutation.mutate({ pinned: !conversation.pinned }) }}>{conversation.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}{conversation.pinned ? "取消置顶" : "置顶对话"}</DropdownMenuItem>
        {conversation.kind === "group" ? <DropdownMenuItem className="gap-2 rounded-lg px-2 py-2 text-xs" disabled={mutation.isPending} onSelect={() => { setOpen(false); setSettingsOpen(true) }}><Settings2 className="size-3.5" />群聊设置</DropdownMenuItem> : null}
        <DropdownMenuSeparator className="bg-[var(--companion-border)]" />
        <DropdownMenuItem className="gap-2 rounded-lg px-2 py-2 text-xs" disabled={mutation.isPending} onSelect={(event) => { event.preventDefault(); mutation.mutate({ archived: !conversation.archived }) }}>{conversation.archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}{conversation.archived ? "移回对话列表" : "归档对话"}</DropdownMenuItem>
        {mutation.isError ? <div className="mt-1"><ActionError error={mutation.error} /></div> : null}
      </DropdownMenuContent>
    </DropdownMenu>
    {settingsOpen && conversation.kind === "group" ? <GroupSettingsDialog conversation={conversation} onClose={() => setSettingsOpen(false)} /> : null}
  </>
}
