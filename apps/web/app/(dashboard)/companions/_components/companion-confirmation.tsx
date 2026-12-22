"use client"

import Link from "next/link"
import type { CompanionLibraryItem } from "@repo/contracts"
import { Archive, ArchiveRestore, Globe2, LoaderCircle, MessageCircle } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

export type CompanionConfirmation = { kind: "publish" | "archive" | "restore" | "start"; agent: CompanionLibraryItem }

export function CompanionConfirmationDialog({ confirmation, returnTo, busy, error, onClose, onConfirm, onRestoreFocus }: {
  confirmation: CompanionConfirmation
  returnTo: string
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: () => void
  onRestoreFocus: () => void
}) {
  const { agent, kind } = confirmation
  const description = kind === "publish"
    ? agent.status !== "published"
      ? "设为公开后，启用或恢复为可聊天时会将角色资料与形象展示到发现页。其他人可以添加独立副本，你的聊天和记忆不会公开。"
      : "角色资料与形象将展示到发现页，其他人可以添加独立副本。你的聊天记录和记忆不会公开。"
    : kind === "restore"
      ? "恢复后，TA 会重新加入首页聊天，并恢复之前的公开资料。角色形象和设定会重新出现在发现页，聊天与记忆仍只属于你。"
    : kind === "archive"
      ? "TA 会移到「已归档」，并从首页的常用对话中收起。资料、聊天和记忆都会保留，随时可以恢复。"
      : agent.visibility === "public"
        ? "启用后就可以开始聊天。这个伙伴已设为公开，角色资料与形象也会展示到发现页；聊天和记忆仍只属于你。"
        : "将伙伴状态设为「可聊天」，并打开你们的对话。角色设定和已有记录都会保留，之后仍可以继续编辑。"
  const title = kind === "publish" ? "让更多人认识 TA" : kind === "archive" ? "暂时收起这份陪伴" : kind === "restore" ? "恢复这份陪伴与公开资料" : "准备好开始聊天了吗"
  const Icon = kind === "publish" ? Globe2 : kind === "archive" ? Archive : kind === "restore" ? ArchiveRestore : MessageCircle

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent showCloseButton={!busy} onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }} className={cn(styles.theme, "dark gap-5 rounded-[24px] border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
        <DialogHeader className="pr-5">
          <span className="mb-2 flex size-10 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Icon className="size-4" /></span>
          <DialogTitle className="text-lg leading-7">{title}</DialogTitle>
          <DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">{description}</DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-3">
          <AgentAvatar name={agent.name} imageKey={agent.imageKey} className="size-12 rounded-xl border-0" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" />
          <div className="min-w-0"><p className="truncate text-sm font-medium">{agent.name}</p><p className="mt-1 truncate text-xs text-[var(--companion-dim)]">{agent.headline || "属于你的伙伴"}</p></div>
        </div>
        {kind === "archive" && agent.visibility === "public" && agent.status === "published" ? <p className="text-xs leading-6 text-[var(--companion-muted)]">归档不会让角色从发现页下架。若不希望继续公开，请在更多操作中选择「设为私密」。</p> : null}
        {(kind === "restore" || kind === "start") && agent.visibility === "public" && agent.status !== "published" ? <p className="text-xs leading-6 text-[var(--companion-muted)]">重新公开需要套餐包含「公开发布伙伴」权益。若只想继续自己的聊天，可先关闭此窗口，在伙伴更多操作中选择「设为私密」，再恢复。</p> : null}
        {error ? <p role="alert" className="rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)]">{error}</p> : null}
        {error && kind === "start" ? <Link href={`/agents/detail?${new URLSearchParams({ agentId: agent.id, returnTo })}`} className={cn(styles.accentLink, "text-xs underline underline-offset-4")}>去编辑并完善角色设定</Link> : null}
        <DialogFooter className="m-0 gap-2 rounded-none border-0 bg-transparent p-0">
          <Button variant="ghost" type="button" disabled={busy} className="rounded-full px-5" onClick={onClose}>再想想</Button>
          <Button type="button" disabled={busy} className="rounded-full px-5" onClick={onConfirm}>{busy ? <LoaderCircle className="size-4 animate-spin" /> : null}{busy ? "正在保存…" : kind === "publish" ? "确认公开" : kind === "archive" ? "归档伙伴" : kind === "restore" ? "恢复伙伴" : "启用并开始聊天"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
