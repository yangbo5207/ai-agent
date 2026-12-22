"use client"

import { useEffect, useState } from "react"
import { ComposerPrimitive, ThreadPrimitive, useAuiState } from "@assistant-ui/react"
import { ArrowUp, LoaderCircle, Square } from "lucide-react"
import {
  localLlmConfigChangedEventName,
  readLocalLlmConfigStore,
  selectLocalLlmConfig,
  type LocalLlmConfigStore,
} from "@/auth/local-llm-config"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BillingActionBar } from "@/components/billing/billing-action-bar"
import { BillingOperationReceipt } from "@/components/billing/billing-operation-receipt"
import { useInboxChat } from "./inbox-context"
import { InboxContinuityHints } from "./inbox-memory-preview"
import styles from "./inbox-theme.module.css"

const quickPrompts = [
  { label: "聊聊今天", prompt: "今天发生了些事，想和你聊聊。" },
  { label: "听个故事", prompt: "给我讲一个温柔一点的睡前故事吧。" },
  { label: "给我一点鼓励", prompt: "我有点累，可以给我一点鼓励吗？" },
  { label: "一起想象", prompt: "我们一起想象一次说走就走的旅行吧。" },
]

function InboxModelSelect({ disabled }: { disabled: boolean }) {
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

  const enabledConfigs = store.items.filter((item) => item.enabled)
  const selectedConfig = enabledConfigs.find((item) => item.id === store.selectedConfigId)

  return (
    <div className="flex min-w-0 items-center gap-1">
      <span className="shrink-0 text-[11px] text-[var(--companion-dim)]">对话模型</span>
      <Select
        disabled={disabled}
        value={selectedConfig?.id ?? "platform-default"}
        onValueChange={(value) => selectLocalLlmConfig(value === "platform-default" ? null : value)}
      >
        <SelectTrigger
          aria-label="选择对话模型"
          title={selectedConfig ? `${selectedConfig.name} · ${selectedConfig.model}` : "平台默认模型"}
          className="h-7 max-w-40 min-w-0 rounded-lg border-0 bg-transparent px-2 text-xs font-medium text-[var(--companion-muted)] shadow-none hover:bg-[var(--companion-hover)] focus-visible:ring-1 focus-visible:ring-[var(--companion-accent)] dark:bg-transparent dark:hover:bg-[var(--companion-hover)] [&_svg]:!size-3 [&_svg]:!text-[var(--companion-dim)] sm:max-w-56"
          size="sm"
        >
          <SelectValue placeholder="默认">{selectedConfig?.name ?? "默认"}</SelectValue>
        </SelectTrigger>
        <SelectContent className={`${styles.theme} dark min-w-56 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-elevated)] p-1 text-[var(--companion-fg)] shadow-lg ring-0`}>
          <SelectItem value="platform-default" className="rounded-lg px-3 py-2.5 text-sm focus:bg-[var(--companion-hover)] focus:text-[var(--companion-fg)]">平台默认</SelectItem>
          {enabledConfigs.map((item) => (
            <SelectItem key={item.id} value={item.id} className="rounded-lg px-3 py-2.5 focus:bg-[var(--companion-hover)] focus:text-[var(--companion-fg)]">
              <span className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="text-sm">{item.name}</span>
                <span className="text-[11px] text-[var(--companion-muted)]">{item.model}</span>
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function InboxComposer() {
  const { conversation, isTransitioning, isSyncing, isCheckingBilling, billing, billingOperationId } = useInboxChat()
  const isRunning = useAuiState((state) => state.thread.isRunning)
  const isDisabled = useAuiState((state) => state.thread.isDisabled)
  const toolsDisabled = isRunning || isDisabled || isTransitioning || isSyncing || isCheckingBilling
  const submitClassName = "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--companion-accent)] text-[var(--companion-accent-strong)] transition-colors hover:bg-[#edc9da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--companion-panel)] disabled:cursor-not-allowed disabled:bg-[var(--companion-elevated)] disabled:text-[var(--companion-dim)]"

  return (
    <div className="shrink-0 bg-[var(--companion-bg)] px-4 pb-5 pt-2 sm:px-6 sm:pb-6">
      <ComposerPrimitive.Root className="mx-auto flex w-full max-w-3xl flex-col gap-3">
        <InboxContinuityHints disabled={toolsDisabled} />
        <div className="flex min-w-0 gap-2 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {quickPrompts.map(({ label, prompt }) => (
            <ThreadPrimitive.Suggestion
              key={prompt}
              prompt={prompt}
              send={false}
              clearComposer
              disabled={toolsDisabled}
              className="h-8 shrink-0 rounded-full border border-[var(--companion-border)] px-3 text-xs text-[var(--companion-muted)] transition-colors hover:border-[var(--companion-accent)] hover:bg-[var(--companion-accent-soft)] hover:text-[var(--companion-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {label}
            </ThreadPrimitive.Suggestion>
          ))}
        </div>
        <div className="rounded-[22px] border border-[var(--companion-border)] bg-[var(--companion-panel)] transition-colors focus-within:border-[#756171]">
          <ComposerPrimitive.Input
            aria-label="聊天消息"
            disabled={isDisabled || isTransitioning || isCheckingBilling}
            placeholder={`和 ${conversation.name} 说点什么…`}
            minRows={3}
            maxRows={6}
            submitMode="enter"
            unstable_insertNewlineOnTouchEnter
            addAttachmentOnPaste={false}
            className="block min-h-28 w-full resize-none bg-transparent px-5 pb-2 pt-4 text-[15px] leading-7 text-[var(--companion-fg)] outline-none placeholder:text-[var(--companion-dim)] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-1">
            <InboxModelSelect disabled={toolsDisabled} />
            <div className="flex shrink-0 items-center gap-2">
              {(isSyncing || isCheckingBilling) && !isRunning ? <span className="inline-flex items-center gap-1 text-[11px] text-[var(--companion-dim)]" role="status"><LoaderCircle className="size-3 animate-spin" />{isCheckingBilling ? "核对余额" : "同步中"}</span> : null}
              {isRunning ? (
                <ComposerPrimitive.Cancel className={submitClassName} aria-label="停止回复" title="停止回复">
                  <Square className="size-3.5 fill-current" />
                </ComposerPrimitive.Cancel>
              ) : (
                <ComposerPrimitive.Send disabled={isCheckingBilling || billing.loading || Boolean(billing.blocked)} className={submitClassName} aria-label="发送消息" title="发送消息">
                  <ArrowUp className="size-5" />
                </ComposerPrimitive.Send>
              )}
            </div>
          </div>
        </div>
        <BillingActionBar billing={billing} pending={isRunning} className="px-1" />
        <BillingOperationReceipt operationId={billingOperationId} className="px-1" />
      </ComposerPrimitive.Root>
    </div>
  )
}
