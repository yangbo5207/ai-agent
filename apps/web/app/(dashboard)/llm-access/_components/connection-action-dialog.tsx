"use client"

import type { LocalLlmConfigItem, LocalLlmConfigStore } from "@/auth/local-llm-config"
import { Power, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

export type ConnectionAction = { kind: "delete" | "disable"; item: LocalLlmConfigItem } | { kind: "clear"; store: LocalLlmConfigStore }

export function ConnectionActionDialog({ action, selectedId, error, onConfirm, onClose, onRestoreFocus }: {
  action: ConnectionAction; selectedId: string | null; error: string | null; onConfirm: () => void; onClose: () => void; onRestoreFocus: () => void
}) {
  const disabling = action.kind === "disable"
  const isDefault = action.kind === "clear" || action.item.id === selectedId
  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }} className={cn(styles.theme, "dark max-h-[calc(100svh-2rem)] overflow-y-auto rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")}>
      <DialogHeader><span className="mb-2 flex size-11 items-center justify-center rounded-2xl bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]">{disabling ? <Power className="size-5" /> : <Trash2 className="size-5" />}</span><DialogTitle>{action.kind === "clear" ? "清空此浏览器的连接？" : disabling ? "停用当前默认连接？" : "删除这条连接？"}</DialogTitle><DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">{action.kind === "clear" ? `将移除当前保存的 ${action.store.items.length} 条自定义连接和密钥。` : `「${action.item.name}」${disabling ? "将被停用，配置和密钥仍会保留。" : "的配置和密钥将从此浏览器移除。"}`}</DialogDescription></DialogHeader>
      <div className="space-y-3 text-xs leading-7 text-[var(--companion-muted)]"><p>{isDefault ? "下一条聊天消息将使用平台默认。已开始的回复和原有聊天记录不受影响。" : "当前默认连接与已有聊天记录不会改变。"}</p>{!disabling ? <p>此操作不撤销服务商侧的 API Key。本页无法恢复被移除的配置，需要使用时请重新添加。</p> : null}{action.kind === "clear" ? <p className="rounded-xl bg-[var(--companion-bg)] p-3">同一浏览器中登录的其他账号也会受影响。</p> : null}</div>
      {error ? <p role="alert" className="rounded-xl bg-[var(--companion-danger-bg)] p-3 text-xs leading-6 text-[var(--companion-danger)]">{error}</p> : null}
      <DialogFooter className="m-0 mt-2 gap-2 rounded-none border-0 bg-transparent p-0"><Button type="button" variant="ghost" onClick={onClose} className="rounded-full px-5">{disabling ? "继续使用" : "保留连接"}</Button><Button type="button" variant="destructive" onClick={onConfirm} className="rounded-full px-5">{action.kind === "clear" ? "确认清空" : disabling ? "停用并回到平台默认" : "确认删除"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
