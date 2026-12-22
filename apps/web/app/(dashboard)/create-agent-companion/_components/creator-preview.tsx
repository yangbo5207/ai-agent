"use client"

import { useMemo } from "react"
import { AssistantRuntimeProvider, MessagePrimitive, ThreadPrimitive, useExternalStoreRuntime, useMessagePartText, type ThreadMessageLike } from "@assistant-ui/react"
import type { CreateMyAgentCompanionRequest } from "@repo/contracts"
import { ChevronDown, Globe2, LockKeyhole, Sparkles } from "lucide-react"
import { AgentAvatar } from "@/components/agent-avatar"
import { cn } from "@/lib/utils"
import { buildPreviewPrompt } from "./creator-model"

type CreatorPreviewProps = {
  form: CreateMyAgentCompanionRequest
  imagePreviewUrl: string
  compact?: boolean
}

function GreetingText() {
  const { text } = useMessagePartText()
  return <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{text}</p>
}

function GreetingMessage() {
  return (
    <MessagePrimitive.Root className="min-w-0 rounded-[18px] rounded-tl-sm border border-[var(--companion-border)] bg-[var(--companion-elevated)] px-4 py-3 text-sm leading-7 text-[var(--companion-fg)]">
      <MessagePrimitive.Parts components={{ Text: GreetingText }} />
    </MessagePrimitive.Root>
  )
}

export function CreatorPreview({ form, imagePreviewUrl, compact = false }: CreatorPreviewProps) {
  const name = form.name.trim() || "等待相遇的 TA"
  const openingMessage = form.openingMessage.trim()
  const messages = useMemo<ThreadMessageLike[]>(() => openingMessage ? [{
    id: "creator-opening-preview",
    role: "assistant",
    content: [{ type: "text", text: openingMessage }],
  }] : [], [openingMessage])
  const runtime = useExternalStoreRuntime({
    messages,
    convertMessage: (message: ThreadMessageLike) => message,
    isDisabled: true,
    onNew: async () => {},
  })
  const VisibilityIcon = form.visibility === "public" ? Globe2 : LockKeyhole

  return (
    <aside aria-label="伙伴实时预览" className="min-w-0 overflow-hidden rounded-[24px] border border-[var(--companion-border)] bg-[var(--companion-panel)]">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <p className="text-xs font-medium tracking-wide text-[var(--companion-muted)]">你们的初次见面</p>
        <span className="text-[10px] text-[var(--companion-dim)]">实时预览</span>
      </div>
      <div className={cn("relative isolate mx-3 aspect-[2/3] max-h-[280px] overflow-hidden rounded-[18px] bg-[var(--companion-elevated)]", compact && "max-h-[180px]")}>
        {imagePreviewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imagePreviewUrl} alt={`${name}的角色形象预览`} className="absolute inset-0 size-full object-cover object-top" />
        ) : form.imageKey ? (
          <AgentAvatar imageKey={form.imageKey} name={name} className="absolute inset-0 size-full border-0 text-3xl" imageClassName="object-top" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-hidden px-6 text-center">
            <div aria-hidden="true" className="absolute -top-12 left-0 size-64 rounded-full bg-[var(--companion-accent)] opacity-[0.09] blur-3xl" />
            <div aria-hidden="true" className="absolute -bottom-16 -right-8 size-56 rounded-full bg-[#aca0dd] opacity-[0.12] blur-3xl" />
            <span className="relative flex size-16 items-center justify-center rounded-full border border-[var(--companion-border)] bg-[var(--companion-panel)]/60 text-[var(--companion-accent)]"><Sparkles aria-hidden="true" className="size-6 stroke-[1.3]" /></span>
            <div className="relative space-y-1"><p className="text-sm text-[var(--companion-muted)]">让想象中的 TA 慢慢清晰</p><p className="text-xs leading-6 text-[var(--companion-dim)]">上传或生成形象后，会显示在这里</p></div>
          </div>
        )}
      </div>
      <div className="space-y-5 p-5">
        <div className="min-w-0 space-y-2">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-[var(--companion-fg)] [overflow-wrap:anywhere]">{name}</h2>
            <span className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--companion-elevated)] px-2 py-1 text-[10px] text-[var(--companion-muted)]"><VisibilityIcon aria-hidden="true" className="size-3" />{form.visibility === "public" ? "公开" : "仅自己"}</span>
          </div>
          <p className="break-words text-sm leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{form.headline.trim() || "一句话，勾勒你期待的陪伴。"}</p>
        </div>
        <AssistantRuntimeProvider runtime={runtime}>
          <ThreadPrimitive.Root aria-label="第一句问候预览" className="min-w-0 space-y-2.5 border-t border-[var(--companion-border)] pt-4">
            <p className="text-[11px] text-[var(--companion-dim)]">第一句问候</p>
            <ThreadPrimitive.Messages components={{ Message: GreetingMessage }} />
            {!openingMessage ? <p className="rounded-[18px] border border-dashed border-[var(--companion-border)] px-4 py-3 text-xs leading-6 text-[var(--companion-dim)]">在「开场与创建」中写下 TA 的第一句话，这里会同步展示。</p> : null}
          </ThreadPrimitive.Root>
        </AssistantRuntimeProvider>
        <details className="group border-t border-[var(--companion-border)] pt-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded text-xs text-[var(--companion-muted)] outline-offset-4 hover:text-[var(--companion-fg)] focus-visible:outline-2 focus-visible:outline-[var(--companion-accent)] [&::-webkit-details-marker]:hidden">
              查看完整角色设定<ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-open:rotate-180" />
            </summary>
            <pre className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-[var(--companion-bg)] p-3 font-sans text-xs leading-6 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{buildPreviewPrompt(form)}</pre>
        </details>
      </div>
    </aside>
  )
}
