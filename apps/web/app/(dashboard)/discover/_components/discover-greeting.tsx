"use client"

import { useMemo } from "react"
import { AssistantRuntimeProvider, MessagePrimitive, ThreadPrimitive, useExternalStoreRuntime, useMessagePartText, type ThreadMessageLike } from "@assistant-ui/react"

function GreetingText() {
  const { text } = useMessagePartText()
  return <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{text}</p>
}

function GreetingMessage() {
  return (
    <MessagePrimitive.Root className="min-w-0 rounded-[20px] rounded-tl-sm border border-[var(--companion-border)] bg-[var(--companion-elevated)] px-5 py-4 text-sm leading-7 text-[var(--companion-fg)]">
      <MessagePrimitive.Parts components={{ Text: GreetingText }} />
    </MessagePrimitive.Root>
  )
}

export function DiscoverGreeting({ name, openingMessage }: { name: string; openingMessage: string }) {
  const messages = useMemo<ThreadMessageLike[]>(() => [{
    id: "discover-opening-preview",
    role: "assistant",
    content: [{ type: "text", text: openingMessage }],
  }], [openingMessage])
  const runtime = useExternalStoreRuntime({
    messages,
    convertMessage: (message: ThreadMessageLike) => message,
    isDisabled: true,
    onNew: async () => {},
  })

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ThreadPrimitive.Root aria-label={`${name}的开场白预览`} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-sm font-medium text-[var(--companion-fg)]">初次见面，TA 会这样说</h2>
          <span className="text-[11px] text-[var(--companion-dim)]">创作者设置的开场白</span>
        </div>
        <ThreadPrimitive.Messages components={{ Message: GreetingMessage }} />
      </ThreadPrimitive.Root>
    </AssistantRuntimeProvider>
  )
}
