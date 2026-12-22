"use client"

import { ActionBarPrimitive, MessagePrimitive, useAuiState, useMessagePartText } from "@assistant-ui/react"
import { cjk } from "@streamdown/cjk"
import { code } from "@streamdown/code"
import { math } from "@streamdown/math"
import { mermaid } from "@streamdown/mermaid"
import { Check, Copy } from "lucide-react"
import { Streamdown } from "streamdown"
import { AgentAvatar } from "@/components/agent-avatar"
import { UserAvatar } from "@/components/user-avatar"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import styles from "../inbox-theme.module.css"
import { useGroupChat } from "./group-context"

const markdownPlugins = { cjk, code, math, mermaid }
const timeFormatter = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })

function GroupMessageText() {
  const { text } = useMessagePartText()
  const isUser = useAuiState((state) => state.message.role === "user")
  if (isUser) return <div className="whitespace-pre-wrap break-words">{text}</div>
  return <Streamdown className={cn(styles.theme, styles.markdown, "dark min-w-0 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_p]:leading-7")} plugins={markdownPlugins} isAnimating={false}>{text}</Streamdown>
}

function GroupMessageActions() {
  const isCopied = useAuiState((state) => state.message.isCopied)
  return (
    <ActionBarPrimitive.Root className={cn(styles.messageActions, "flex min-h-8 items-center px-1")} data-persistent={isCopied ? "true" : undefined}>
      <ActionBarPrimitive.Copy aria-label={isCopied ? "已复制消息" : "复制消息"} title={isCopied ? "已复制" : "复制"} className="inline-flex size-8 items-center justify-center rounded-full text-[var(--companion-dim)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-2">
        {isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </ActionBarPrimitive.Copy>
    </ActionBarPrimitive.Root>
  )
}

export function GroupMessage() {
  const { profile } = useWebDashboardContext()
  const { messagesById } = useGroupChat()
  const id = useAuiState((state) => state.message.id)
  const message = messagesById.get(id)
  if (!message) return null
  const isUser = message.senderType === "user"

  if (message.senderType === "system") {
    return <MessagePrimitive.Root data-message-id={id} className="mx-auto max-w-xl rounded-xl bg-[var(--companion-panel)] px-4 py-2 text-center text-xs leading-6 text-[var(--companion-muted)]"><MessagePrimitive.Parts components={{ Text: GroupMessageText }} /></MessagePrimitive.Root>
  }

  return (
    <MessagePrimitive.Root data-message-id={id} className={cn("group flex w-full items-start gap-2.5 sm:gap-3", isUser && "justify-end")}>
      {!isUser ? <AgentAvatar className="mt-6 size-8 shrink-0 rounded-full border-0 text-xs sm:size-9" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" imageKey={message.agentImageKey} name={message.agentName ?? "Agent"} /> : null}
      <div className={cn("flex min-w-0 max-w-[min(42rem,84%)] flex-col gap-1", isUser ? "items-end" : "items-start")}>
        <div className="mb-0.5 flex flex-wrap items-center gap-2 px-1 text-[11px] text-[var(--companion-dim)]">
          {!isUser ? <span className="text-xs font-medium text-[var(--companion-muted)]">{message.agentName ?? "Agent"}</span> : null}
          <time dateTime={new Date(message.createdAtMs).toISOString()}>{timeFormatter.format(new Date(message.createdAtMs))}</time>
        </div>
        <div className={cn("min-w-0 max-w-full rounded-[18px] px-4 py-3 text-[15px] leading-7 text-[var(--companion-fg)] sm:px-5 sm:py-3.5", isUser ? "bg-[#37303c]" : "bg-[var(--companion-panel)]")}>
          <MessagePrimitive.Parts components={{ Text: GroupMessageText }} />
        </div>
        {message.status === "failed" ? <span className="px-1 text-[11px] text-[var(--companion-danger)]">这条回复未能完成</span> : null}
        <GroupMessageActions />
      </div>
      {isUser ? <span className="mt-6 shrink-0 [&>img]:!rounded-full [&>img]:!border-0 [&>span]:!rounded-full [&>span]:!border-0 [&>span]:!bg-[var(--companion-elevated)] [&>span]:!text-[var(--companion-muted)]"><UserAvatar user={profile} size="sm" /></span> : null}
    </MessagePrimitive.Root>
  )
}
