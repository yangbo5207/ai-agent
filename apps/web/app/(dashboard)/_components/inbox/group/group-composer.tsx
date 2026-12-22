"use client"

import { useEffect, useId, useRef, useState } from "react"
import { ComposerPrimitive, ThreadPrimitive, useAui, useAuiState } from "@assistant-ui/react"
import type { AgentGroupChatMember } from "@repo/contracts"
import { ArrowUp, AtSign, LoaderCircle } from "lucide-react"
import { localLlmConfigChangedEventName, readLocalLlmConfigStore, selectLocalLlmConfig, type LocalLlmConfigStore } from "@/auth/local-llm-config"
import { AgentAvatar } from "@/components/agent-avatar"
import { BillingActionBar } from "@/components/billing/billing-action-bar"
import { BillingOperationReceipt } from "@/components/billing/billing-operation-receipt"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import styles from "../inbox-theme.module.css"
import { useGroupChat } from "./group-context"

const quickPrompts = ["汇总一下大家的意见", "请给出不同的视角", "一起制定下一步计划"]
type MentionContext = { start: number; end: number; query: string }

function mentionAt(value: string, cursor: number): MentionContext | null {
  const match = value.slice(0, cursor).match(/(^|\s)@([^\s@]*)$/)
  if (!match) return null
  const query = match[2] ?? ""
  return { start: cursor - query.length - 1, end: cursor, query }
}

function GroupModelSelect({ disabled }: { disabled: boolean }) {
  const [store, setStore] = useState<LocalLlmConfigStore>({ selectedConfigId: null, items: [] })
  useEffect(() => {
    const reload = () => setStore(readLocalLlmConfigStore())
    reload()
    window.addEventListener(localLlmConfigChangedEventName, reload)
    window.addEventListener("storage", reload)
    return () => {
      window.removeEventListener(localLlmConfigChangedEventName, reload)
      window.removeEventListener("storage", reload)
    }
  }, [])
  const enabled = store.items.filter((item) => item.enabled)
  const selected = enabled.find((item) => item.id === store.selectedConfigId)
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="shrink-0 text-[11px] text-[var(--companion-dim)]">对话模型</span>
      <Select disabled={disabled} value={selected?.id ?? "platform-default"} onValueChange={(value) => selectLocalLlmConfig(value === "platform-default" ? null : value)}>
        <SelectTrigger aria-label="选择群聊模型" size="sm" className="h-7 min-w-0 max-w-40 rounded-lg border-0 bg-transparent px-2 text-xs text-[var(--companion-muted)] shadow-none hover:bg-[var(--companion-hover)] dark:bg-transparent dark:hover:bg-[var(--companion-hover)] sm:max-w-56"><SelectValue>{selected?.name ?? "默认"}</SelectValue></SelectTrigger>
        <SelectContent className={`${styles.theme} dark min-w-56 rounded-xl border-[var(--companion-border)] bg-[var(--companion-elevated)] text-[var(--companion-fg)]`}>
          <SelectItem value="platform-default" className="rounded-lg focus:bg-[var(--companion-hover)] focus:text-[var(--companion-fg)]">平台默认</SelectItem>
          {enabled.map((item) => <SelectItem key={item.id} value={item.id} className="rounded-lg focus:bg-[var(--companion-hover)] focus:text-[var(--companion-fg)]"><span className="flex flex-col gap-0.5"><span>{item.name}</span><span className="text-[11px] text-[var(--companion-muted)]">{item.model}</span></span></SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

export function GroupComposer() {
  const aui = useAui()
  const { groupChat, isSending, isSyncing, isCheckingBilling, billing, billingOperationId, isLoadingHistory, isRestoringReading, syncError } = useGroupChat()
  const isDisabled = useAuiState((state) => state.thread.isDisabled)
  const text = useAuiState((state) => state.composer.text)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const listboxId = useId()
  const [mention, setMention] = useState<MentionContext | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const disabled = isDisabled || isSending || isSyncing || isCheckingBilling || isLoadingHistory || isRestoringReading || Boolean(syncError)
  const candidates = mention ? groupChat.members.filter((member) => [member.name, member.headline ?? ""].some((value) => value.toLowerCase().includes(mention.query.toLowerCase()))) : []
  const activeIndex = Math.min(mentionIndex, Math.max(0, candidates.length - 1))

  useEffect(() => { if (!text) setMention(null) }, [text])

  function updateMention(value: string, cursor: number) {
    setMention(mentionAt(value, cursor))
    setMentionIndex(0)
  }

  function insertMention(member: AgentGroupChatMember) {
    if (!mention) return
    const draft = aui.composer.getState().text
    const prefix = `${draft.slice(0, mention.start)}@${member.name} `
    aui.composer.setText(prefix + draft.slice(mention.end))
    setMention(null)
    setMentionIndex(0)
    requestAnimationFrame(() => {
      textareaRef.current?.focus()
      textareaRef.current?.setSelectionRange(prefix.length, prefix.length)
    })
  }

  return (
    <footer className="shrink-0 bg-[var(--companion-bg)] px-4 pb-5 pt-2 sm:px-6 sm:pb-6">
      <ComposerPrimitive.Root className="mx-auto flex w-full max-w-3xl flex-col gap-3">
        <div className="flex min-w-0 gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {quickPrompts.map((prompt) => <ThreadPrimitive.Suggestion key={prompt} prompt={prompt} send={false} clearComposer disabled={disabled} onClick={() => setMention(null)} className="h-8 shrink-0 rounded-full border border-[var(--companion-border)] px-3 text-xs text-[var(--companion-muted)] transition-colors hover:border-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)] disabled:opacity-40">{prompt}</ThreadPrimitive.Suggestion>)}
        </div>
        <div className="relative rounded-[22px] border border-[var(--companion-border)] bg-[var(--companion-panel)] transition-colors focus-within:border-[#756171]">
          {mention && !disabled ? (
            <div className="absolute bottom-full left-3 z-20 mb-2 w-[min(22rem,calc(100%-1.5rem))] overflow-hidden rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)] shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--companion-border)] px-3 py-2 text-[11px] text-[var(--companion-muted)]"><span>提及群成员</span><span>↑↓ 选择 · Enter 确认</span></div>
              <div id={listboxId} role="listbox" aria-label="群成员" className="max-h-56 overflow-y-auto p-1">
                {candidates.length ? candidates.map((member, index) => <button key={member.id} id={`${listboxId}-${index}`} type="button" role="option" aria-selected={index === activeIndex} className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left", index === activeIndex ? "bg-[var(--companion-accent-soft)]" : "hover:bg-[var(--companion-hover)]")} onMouseDown={(event) => event.preventDefault()} onClick={() => insertMention(member)}>
                  <AgentAvatar className="size-8 rounded-full border-0" fallbackClassName="bg-[var(--companion-panel)] text-[var(--companion-accent)]" imageKey={member.imageKey} name={member.name} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-[var(--companion-fg)]">{member.name}</span><span className="mt-0.5 block truncate text-[11px] text-[var(--companion-muted)]">{member.headline || "AI 伙伴"}</span></span>
                </button>) : <p className="px-3 py-4 text-xs text-[var(--companion-muted)]">没有匹配的群成员</p>}
              </div>
            </div>
          ) : null}
          <ComposerPrimitive.Input
            ref={textareaRef}
            aria-label="群聊消息"
            aria-controls={mention && !disabled ? listboxId : undefined}
            aria-expanded={Boolean(mention && !disabled)}
            aria-activedescendant={mention && candidates.length && !disabled ? `${listboxId}-${activeIndex}` : undefined}
            placeholder={groupChat.members.length ? "说点什么，输入 @ 点名群内伙伴…" : "邀请伙伴加入后，即可开始聊天"}
            disabled={disabled}
            maxLength={4000}
            minRows={3}
            maxRows={6}
            submitMode="enter"
            cancelOnEscape={false}
            unstable_insertNewlineOnTouchEnter
            addAttachmentOnPaste={false}
            className="block min-h-28 w-full resize-none bg-transparent px-5 pb-2 pt-4 text-[15px] leading-7 text-[var(--companion-fg)] outline-none placeholder:text-[var(--companion-dim)] disabled:cursor-not-allowed disabled:opacity-50"
            onChange={(event) => updateMention(event.currentTarget.value, event.currentTarget.selectionStart)}
            onSelect={(event) => updateMention(event.currentTarget.value, event.currentTarget.selectionStart)}
            onKeyDown={(event) => {
              if (!mention || event.nativeEvent.isComposing) return
              if (event.key === "Escape") { event.preventDefault(); setMention(null); return }
              if (!candidates.length) return
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault()
                setMentionIndex((activeIndex + (event.key === "ArrowDown" ? 1 : -1) + candidates.length) % candidates.length)
              } else if (event.key === "Enter" || event.key === "Tab") {
                event.preventDefault()
                insertMention(candidates[activeIndex]!)
              }
            }}
          />
          <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-1">
            <GroupModelSelect disabled={disabled} />
            <div className="flex shrink-0 items-center gap-2">
              {isSyncing || isCheckingBilling ? <span role="status" className="text-[11px] text-[var(--companion-dim)]">{isCheckingBilling ? "核对余额" : "同步记录中"}</span> : null}
              <ComposerPrimitive.Send disabled={disabled || billing.loading || Boolean(billing.blocked)} aria-label="发送群聊消息" title="发送群聊消息" className="inline-flex size-11 items-center justify-center rounded-full bg-[var(--companion-accent)] text-[var(--companion-accent-strong)] transition-colors hover:bg-[#edc9da] disabled:cursor-not-allowed disabled:bg-[var(--companion-elevated)] disabled:text-[var(--companion-dim)]">
                {isSending || isCheckingBilling ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-5" />}
              </ComposerPrimitive.Send>
            </div>
          </div>
        </div>
        <BillingActionBar billing={billing} pending={isSending} className="px-1" />
        <BillingOperationReceipt operationId={billingOperationId} className="px-1" />
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-[var(--companion-dim)]"><AtSign className="size-3" />点名伙伴，或让大家一起参与话题</p>
      </ComposerPrimitive.Root>
    </footer>
  )
}
