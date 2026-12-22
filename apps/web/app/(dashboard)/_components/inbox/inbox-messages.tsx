"use client"

import {
  ActionBarPrimitive,
  MessagePrimitive,
  useAuiState,
  useMessagePartText,
} from "@assistant-ui/react"
import { cjk } from "@streamdown/cjk"
import { code } from "@streamdown/code"
import { math } from "@streamdown/math"
import { mermaid } from "@streamdown/mermaid"
import { Check, Copy, ThumbsDown, ThumbsUp } from "lucide-react"
import { Streamdown } from "streamdown"
import { AgentAvatar } from "@/components/agent-avatar"
import { UserAvatar } from "@/components/user-avatar"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { useInboxChat } from "./inbox-context"
import styles from "./inbox-theme.module.css"

const markdownPlugins = { cjk, code, math, mermaid }
const actionClassName = "inline-flex size-8 items-center justify-center rounded-full text-[var(--companion-dim)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--companion-accent)] disabled:cursor-not-allowed disabled:opacity-40"

function InboxMessageText() {
  const isUser = useAuiState((state) => state.message.role === "user")
  // The transport paces live text before completion/history synchronization.
  const { text, status } = useMessagePartText()

  return (
    <Streamdown
      className={cn(
        styles.theme,
        styles.markdown,
        "dark min-w-0 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_a]:text-[var(--companion-accent)] [&_p]:leading-7",
        isUser && "[&_code]:text-[var(--companion-fg)]",
      )}
      plugins={markdownPlugins}
      isAnimating={status.type === "running"}
    >
      {text}
    </Streamdown>
  )
}

function InboxMessageActions({ assistant = false }: { assistant?: boolean }) {
  const { isTransitioning, isSyncing, isFeedbackPending, persistedAssistantIds } = useInboxChat()
  const id = useAuiState((state) => state.message.id)
  const isCopied = useAuiState((state) => state.message.isCopied)
  const feedback = useAuiState((state) => state.message.metadata.submittedFeedback?.type)
  const isRunning = useAuiState((state) => state.thread.isRunning)
  const canGiveFeedback = assistant && persistedAssistantIds.has(id)
  const feedbackDisabled = isRunning || isTransitioning || isSyncing || isFeedbackPending

  return (
    <ActionBarPrimitive.Root
      className={cn(styles.messageActions, "flex min-h-8 items-center gap-0.5 px-1")}
      data-persistent={Boolean(feedback) || isCopied ? "true" : undefined}
    >
      <ActionBarPrimitive.Copy
        aria-label={isCopied ? "已复制消息" : "复制消息"}
        title={isCopied ? "已复制" : "复制"}
        className={actionClassName}
      >
        {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </ActionBarPrimitive.Copy>
      {canGiveFeedback ? (
        <>
          <ActionBarPrimitive.FeedbackPositive
            aria-label="这条回复有帮助"
            title="有帮助"
            disabled={feedbackDisabled}
            className={cn(actionClassName, "data-[submitted=true]:bg-[var(--companion-accent-soft)] data-[submitted=true]:text-[var(--companion-accent)]")}
          >
            <ThumbsUp className="size-3.5" />
          </ActionBarPrimitive.FeedbackPositive>
          <ActionBarPrimitive.FeedbackNegative
            aria-label="这条回复不合适"
            title="不合适"
            disabled={feedbackDisabled}
            className={cn(actionClassName, "data-[submitted=true]:bg-[var(--companion-accent-soft)] data-[submitted=true]:text-[var(--companion-accent)]")}
          >
            <ThumbsDown className="size-3.5" />
          </ActionBarPrimitive.FeedbackNegative>
          {feedback ? <span className="ml-1 text-[11px] text-[var(--companion-dim)]">已记录偏好</span> : null}
        </>
      ) : null}
    </ActionBarPrimitive.Root>
  )
}

function InboxAgentAvatar() {
  const { conversation } = useInboxChat()

  return (
    <AgentAvatar
      className="mt-6 size-8 shrink-0 rounded-full border-0 bg-[var(--companion-elevated)] text-xs text-[var(--companion-accent)] sm:size-9"
      fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]"
      imageKey={conversation.imageKey}
      name={conversation.name}
    />
  )
}

function TypingContent() {
  return (
    <div className="flex items-center gap-3 text-sm text-[var(--companion-muted)]" role="status">
      <span>正在回复</span>
      <span className="flex items-center gap-1" aria-hidden="true">
        {["[animation-delay:-0.2s]", "[animation-delay:-0.1s]", ""].map((delay) => (
          <span key={delay} className={cn("size-1 rounded-full bg-[var(--companion-accent)] motion-safe:animate-bounce", delay)} />
        ))}
      </span>
    </div>
  )
}

const assistantBubbleClassName = "min-w-0 max-w-full rounded-[18px] bg-[var(--companion-panel)] px-4 py-3 text-[15px] leading-7 text-[var(--companion-fg)] sm:px-5 sm:py-3.5"

export function InboxUserMessage() {
  const { profile } = useWebDashboardContext()
  const id = useAuiState((state) => state.message.id)

  return (
    <MessagePrimitive.Root data-message-id={id} className="group flex w-full items-start justify-end gap-2.5 sm:gap-3">
      <div className="flex min-w-0 max-w-[min(38rem,84%)] flex-col items-end gap-1">
        <div className="min-w-0 max-w-full rounded-[18px] bg-[#37303c] px-4 py-3 text-[15px] leading-7 text-[var(--companion-fg)] sm:px-5 sm:py-3.5">
          <MessagePrimitive.Parts components={{ Text: InboxMessageText }} />
        </div>
        <InboxMessageActions />
      </div>
      <span className="mt-1 shrink-0 [&>img]:!rounded-full [&>img]:!border-0 [&>span]:!rounded-full [&>span]:!border-0 [&>span]:!bg-[var(--companion-elevated)] [&>span]:!text-[var(--companion-muted)]">
        <UserAvatar user={profile} size="sm" />
      </span>
    </MessagePrimitive.Root>
  )
}

export function InboxAssistantMessage() {
  const { conversation } = useInboxChat()
  const id = useAuiState((state) => state.message.id)
  const hasText = useAuiState((state) => state.message.content.some((part) => part.type === "text" && part.text.trim()))
  const isRunning = useAuiState((state) => state.message.role === "assistant" && state.message.status.type === "running")
  const incompleteReason = useAuiState((state) => state.message.role === "assistant" && state.message.status.type === "incomplete" ? state.message.status.reason : null)

  if (!hasText && !isRunning) return null

  return (
    <MessagePrimitive.Root data-message-id={id} className="group flex w-full items-start gap-2.5 sm:gap-3">
      <InboxAgentAvatar />
      <div className="flex min-w-0 max-w-[min(42rem,86%)] flex-col items-start gap-1">
        <span className="mb-0.5 px-1 text-xs font-medium tracking-wide text-[var(--companion-muted)]">{conversation.name}</span>
        <div className={assistantBubbleClassName}>
          {hasText ? <MessagePrimitive.Parts components={{ Text: InboxMessageText }} /> : <TypingContent />}
        </div>
        {incompleteReason ? (
          <span role="status" className="px-1 text-[11px] text-[var(--companion-dim)]">
            {incompleteReason === "cancelled" ? "已停止回复" : incompleteReason === "error" ? "回复中断" : "回复未完成"}
          </span>
        ) : null}
        {hasText ? <InboxMessageActions assistant /> : null}
      </div>
    </MessagePrimitive.Root>
  )
}
