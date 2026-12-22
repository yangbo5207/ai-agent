"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ActionBarPrimitive, ComposerPrimitive, ErrorPrimitive, MessagePrimitive, useAuiState, useMessagePartText } from "@assistant-ui/react"
import { AlertCircle, Check, ChevronDown, Copy, Pencil, RotateCcw, Send, X } from "lucide-react"
import { ImageAction } from "./image-action"
import { ImageGenerationProgress } from "./image-generation-progress"
import { ImageResult } from "./image-result"
import { ImageMessageTime } from "./image-message-time"

const messageActionClass = "flex size-11 cursor-pointer items-center justify-center rounded-xs text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-950 disabled:hidden sm:size-7 [&_svg]:size-[13px]"

export function ImageTurnHeading() {
  const round = useAuiState((s) => s.thread.messages.slice(0, s.message.index + 1).filter((message) => message.role === "user").length)
  return <h3 className="flex flex-1 items-center gap-2 text-sm font-semibold text-neutral-900">创作 {String(round).padStart(2, "0")}</h3>
}

export function ImageUserMessage() {
  const copied = useAuiState((s) => s.message.isCopied)
  return <MessagePrimitive.Root className="mb-4 min-w-0 border-t border-neutral-100 px-4 pt-5 first:border-t-0 first:pt-0 sm:px-0">
    <div className="flex min-h-11 items-center gap-2 sm:min-h-7">
      <ImageTurnHeading />
      <ImageMessageTime />
      <ActionBarPrimitive.Root autohide="never" className="flex items-center gap-0.5">
        <ImageAction label={copied ? "已复制" : "复制消息"}><ActionBarPrimitive.Copy copiedDuration={1800} aria-label={copied ? "已复制" : "复制消息"} className={messageActionClass}>{copied ? <Check className="text-emerald-600" /> : <Copy />}</ActionBarPrimitive.Copy></ImageAction>
        <ImageAction label="编辑消息"><ActionBarPrimitive.Edit aria-label="编辑消息" className={messageActionClass}><Pencil /></ActionBarPrimitive.Edit></ImageAction>
      </ActionBarPrimitive.Root>
    </div>
    <MessagePrimitive.Parts components={{ Text: ImageUserPrompt }} />
  </MessagePrimitive.Root>
}

function ImageUserPrompt() {
  const { text } = useMessagePartText()
  const textRef = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [canExpand, setCanExpand] = useState(false)
  useEffect(() => {
    const element = textRef.current
    if (!element) return
    const measure = () => setCanExpand(element.scrollHeight > 2 * parseFloat(getComputedStyle(element).lineHeight) + 1)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [text])
  return <div>
    <p ref={textRef} className={`whitespace-pre-wrap wrap-anywhere text-sm leading-6 text-neutral-600 ${expanded ? "" : "line-clamp-2"}`}>{text}</p>
    {canExpand && <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-xs text-xs text-neutral-500 hover:text-neutral-950 sm:min-h-7"><ChevronDown className={`size-[13px] ${expanded ? "rotate-180" : ""}`} />{expanded ? "收起提示词" : "展开提示词"}</button>}
  </div>
}

export function ImageUserEditComposer() {
  return <MessagePrimitive.Root className="mb-4 min-w-0 border-t border-neutral-100 px-4 pt-5 first:border-t-0 first:pt-0 sm:px-0">
    <div className="mb-2 flex min-h-7 items-center gap-2"><ImageTurnHeading /><span className="text-xs text-neutral-500">编辑提示词</span></div>
    <ComposerPrimitive.Root className="flex w-full min-w-0 flex-col rounded-xs border border-neutral-200 bg-neutral-50/70 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/10">
      <ComposerPrimitive.Input autoFocus aria-label="编辑图片描述" minRows={2} maxRows={8} maxLength={10000} addAttachmentOnPaste={false} className="block min-h-20 max-h-40 w-full min-w-0 resize-none bg-transparent px-3 py-3 text-base leading-6 text-neutral-800 outline-none sm:max-h-48 sm:px-4 sm:text-sm" />
      <div className="flex items-center justify-end gap-2 rounded-b-xs border-t border-neutral-200/70 bg-white/60 px-2 py-2 sm:px-3">
        <ComposerPrimitive.Cancel className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xs px-2.5 text-sm font-medium text-neutral-600 hover:bg-neutral-100 disabled:hidden sm:text-xs"><X className="size-[13px]" />取消</ComposerPrimitive.Cancel>
        <ComposerPrimitive.Send className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-xs bg-primary px-3 text-sm font-medium text-primary-foreground enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:text-xs"><Send className="size-[13px]" />确认并重新生成</ComposerPrimitive.Send>
      </div>
    </ComposerPrimitive.Root>
  </MessagePrimitive.Root>
}

export function ImageAssistantMessage() {
  const status = useAuiState((s) => s.message.status)
  const hasImage = useAuiState((s) => s.message.content.some((part) => part.type === "image"))
  const cancelled = status?.type === "incomplete" && status.reason === "cancelled"
  return <MessagePrimitive.Root className="min-w-0 pb-5">
    <MessagePrimitive.Parts components={{ Text: AssistantText, Image: ImageResult }} />
    <MessagePrimitive.Error>
      <ErrorPrimitive.Root className="mx-4 rounded-xs border border-red-200 bg-red-50/60 px-4 py-3 sm:mx-0">
        <div role="alert" className="flex items-start gap-2 text-sm text-red-700"><AlertCircle className="mt-0.5 size-4 shrink-0" /><div className="min-w-0 flex-1"><p className="font-medium">图片生成失败</p><ErrorPrimitive.Message className="mt-1 block wrap-anywhere text-xs leading-5" /></div></div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><Link href="/credits" className="text-xs text-red-700 underline underline-offset-4">查看余额与任务记录</Link><ActionBarPrimitive.Root hideWhenRunning autohide="never"><ActionBarPrimitive.Reload className="inline-flex min-h-11 items-center gap-1.5 rounded-xs px-2 text-xs text-red-700 hover:bg-red-100"><RotateCcw className="size-[13px]" />重新生成</ActionBarPrimitive.Reload></ActionBarPrimitive.Root></div>
      </ErrorPrimitive.Root>
    </MessagePrimitive.Error>
    {cancelled && !hasImage && <div className="space-y-2 px-4 text-xs leading-6 text-neutral-500 sm:px-0"><p>本次等待已停止，已提交的任务可能继续生成并结算。请先查看任务结果，再决定是否重新生成。</p><div className="flex flex-wrap items-center gap-3"><Link href="/credits" className="underline underline-offset-4">查看任务与扣费记录</Link><ActionBarPrimitive.Root hideWhenRunning autohide="never"><ActionBarPrimitive.Reload className="min-h-11 cursor-pointer rounded-xs px-2 hover:bg-neutral-100">重新生成</ActionBarPrimitive.Reload></ActionBarPrimitive.Root></div></div>}
    {status?.type !== "running" && !hasImage && <div className="mt-1 flex min-h-5 items-center px-4 sm:px-0"><ImageMessageTime /></div>}
  </MessagePrimitive.Root>
}

function AssistantText() {
  const { text } = useMessagePartText()
  const status = useAuiState((s) => s.message.status)
  const hasImage = useAuiState((s) => s.message.content.some((part) => part.type === "image"))
  if (status?.type === "running") return <ImageGenerationProgress text={text} />
  if (hasImage || status?.type === "incomplete") return null
  return <p className="whitespace-pre-wrap px-4 text-sm leading-6 text-neutral-700 sm:px-0">{text}</p>
}
