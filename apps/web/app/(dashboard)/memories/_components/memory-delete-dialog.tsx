"use client"

import type { AgentMemory } from "@repo/contracts"
import { LoaderCircle, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

export function MemoryDeleteDialog({ memory, busy, error, onClose, onConfirm, onRestoreFocus }: {
  memory: AgentMemory; busy: boolean; error: string | null; onClose: () => void; onConfirm: () => void; onRestoreFocus: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent showCloseButton={!busy} onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }} className={cn(styles.theme, "dark max-h-[calc(100svh-2rem)] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
        <DialogHeader>
          <span className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]"><Trash2 aria-hidden="true" className="size-5" /></span>
          <DialogTitle>删除这条记忆？</DialogTitle>
          <DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">删除后将从记忆库移除，本页不提供恢复。只是暂时不想使用的话，可以先停用。</DialogDescription>
        </DialogHeader>
        <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--companion-border)] bg-[var(--companion-bg)] p-4 text-xs leading-7 [overflow-wrap:anywhere]">{memory.content}</p>
        <p className="text-[11px] leading-6 text-[var(--companion-dim)]">原始聊天和会话摘要仍会保留。之后的对话也可能形成新的相似记忆。</p>
        {error ? <p role="alert" className="rounded-xl bg-[var(--companion-danger-bg)] px-3 py-2 text-xs leading-6 text-[var(--companion-danger)]">{error}</p> : null}
        <DialogFooter className="m-0 mt-2 gap-2 rounded-none border-0 bg-transparent p-0"><DialogClose asChild><Button type="button" variant="ghost" disabled={busy} className="rounded-full px-5">保留记忆</Button></DialogClose><Button type="button" variant="destructive" disabled={busy} onClick={onConfirm} className="rounded-full px-5">{busy ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" /> : <Trash2 aria-hidden="true" className="size-3.5" />}{busy ? "正在删除…" : "确认删除"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
