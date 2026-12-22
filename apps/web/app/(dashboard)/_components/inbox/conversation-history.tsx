"use client"

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ActionBarPrimitive, AssistantRuntimeProvider, MessagePrimitive, ThreadPrimitive, useAuiState, useExternalStoreRuntime, useMessagePartText, type ThreadMessageLike } from "@assistant-ui/react"
import { useQuery } from "@tanstack/react-query"
import type { ChatHistoryMessage, ConversationContextResponse } from "@repo/contracts"
import { cjk } from "@streamdown/cjk"
import { code } from "@streamdown/code"
import { math } from "@streamdown/math"
import { mermaid } from "@streamdown/mermaid"
import { ArrowDown, ArrowLeft, Check, ChevronDown, ChevronUp, Copy, LoaderCircle, PanelLeftOpen } from "lucide-react"
import { Streamdown } from "streamdown"
import { getConversationMessageContext } from "@/auth/conversation-workspace"
import { AgentAvatar } from "@/components/agent-avatar"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import type { ConversationHistoryTarget } from "./conversation-search"
import styles from "./inbox-theme.module.css"

type HistoryViewContext = { messages: Map<string, ChatHistoryMessage>; highlightedId: string }
const HistoryContext = createContext<HistoryViewContext | null>(null)
const markdownPlugins = { cjk, code, math, mermaid }
const timeFormatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })

function HistoryText() {
  const { text } = useMessagePartText()
  const isUser = useAuiState((state) => state.message.role === "user")
  return isUser ? <div className="whitespace-pre-wrap break-words">{text}</div> : <Streamdown className={cn(styles.theme, styles.markdown, "dark min-w-0 break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0 [&_p]:leading-7")} plugins={markdownPlugins} isAnimating={false}>{text}</Streamdown>
}

function HistoryMessage() {
  const context = useContext(HistoryContext)
  const id = useAuiState((state) => state.message.id)
  const isCopied = useAuiState((state) => state.message.isCopied)
  const message = context?.messages.get(id)
  if (!message) return null
  const isUser = message.role === "user"
  const isHighlighted = context?.highlightedId === id

  return (
    <MessagePrimitive.Root data-history-message-id={id} className={cn("group flex w-full scroll-mt-8 items-start gap-3 rounded-2xl p-3", isUser && "justify-end", isHighlighted && "bg-[var(--companion-accent-soft)]/50 ring-1 ring-[var(--companion-accent)]/60")}>
      {!isUser && message.role !== "system" ? <AgentAvatar className="mt-6 size-8 shrink-0 rounded-full border-0 text-xs" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" imageKey={message.imageKey} name={message.senderName ?? "伙伴"} /> : null}
      <div className={cn("flex min-w-0 max-w-[min(42rem,90%)] flex-col gap-1", isUser ? "items-end" : "items-start", message.role === "system" && "mx-auto items-center")}>
        <div className="mb-0.5 flex flex-wrap items-center gap-2 px-1 text-[11px] text-[var(--companion-dim)]">
          <span className="font-medium text-[var(--companion-muted)]">{isUser ? "你" : message.senderName || (message.role === "system" ? "群消息" : "伙伴")}</span>
          <time dateTime={new Date(message.createdAtMs).toISOString()}>{timeFormatter.format(message.createdAtMs)}</time>
          {isHighlighted ? <span className="text-[var(--companion-accent)]">找到的消息</span> : null}
        </div>
        <div className={cn("min-w-0 max-w-full rounded-[18px] px-4 py-3 text-[15px] leading-7 text-[var(--companion-fg)]", isUser ? "bg-[#37303c]" : "bg-[var(--companion-panel)]", message.role === "system" && "text-xs text-[var(--companion-muted)]")}><MessagePrimitive.Parts components={{ Text: HistoryText }} /></div>
        <ActionBarPrimitive.Root className={cn(styles.messageActions, "flex items-center px-1")} data-persistent={isCopied ? "true" : undefined}>
          <ActionBarPrimitive.Copy aria-label={isCopied ? "已复制消息" : "复制消息"} title={isCopied ? "已复制" : "复制"} className="inline-flex size-7 items-center justify-center rounded-full text-[var(--companion-dim)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-2">{isCopied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}</ActionBarPrimitive.Copy>
        </ActionBarPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  )
}

function toRuntimeMessage(message: ChatHistoryMessage): ThreadMessageLike {
  return { id: message.id, role: message.role === "user" ? "user" : "assistant", createdAt: new Date(message.createdAtMs), content: [{ type: "text", text: message.content }] }
}

function findMessageElement(viewport: HTMLElement, id: string) {
  return [...viewport.querySelectorAll<HTMLElement>("[data-history-message-id]")].find((element) => element.dataset.historyMessageId === id)
}

type ConversationHistoryProps = { target: ConversationHistoryTarget; onBack: () => void; onOpenConversationList: () => void }

function HistorySession({ target, onBack, onOpenConversationList }: ConversationHistoryProps) {
  const { profile } = useWebDashboardContext()
  const query = useQuery({
    queryKey: ["conversation-context", profile.id, target.kind, target.targetId, target.messageId],
    queryFn: ({ signal }) => getConversationMessageContext(target.kind, target.targetId, { messageId: target.messageId }, signal),
    staleTime: Infinity,
    retry: false,
  })
  const [earlierPages, setEarlierPages] = useState<ConversationContextResponse[]>([])
  const [laterPages, setLaterPages] = useState<ConversationContextResponse[]>([])
  const [loadingDirection, setLoadingDirection] = useState<"before" | "after" | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const mountedRef = useRef(true)
  const loadingRef = useRef(false)
  const pageRequestRef = useRef<AbortController | null>(null)
  const positionedRef = useRef(false)
  const restoreRef = useRef<{ top: number; height: number; direction: "before" | "after"; anchorId?: string; anchorOffset?: number } | null>(null)
  const beforeCursor = earlierPages.length ? earlierPages[earlierPages.length - 1]!.beforeCursor : query.data?.beforeCursor
  const afterCursor = laterPages.length ? laterPages[laterPages.length - 1]!.afterCursor : query.data?.afterCursor
  const messages = useMemo(() => {
    const byId = new Map<string, ChatHistoryMessage>()
    for (const page of [query.data, ...earlierPages, ...laterPages]) for (const message of page?.messages ?? []) byId.set(message.id, message)
    return [...byId.values()].sort((left, right) => left.createdAtMs - right.createdAtMs || left.id.localeCompare(right.id))
  }, [earlierPages, laterPages, query.data])
  const context = useMemo(() => ({ highlightedId: target.messageId, messages: new Map(messages.map((message) => [message.id, message])) }), [messages, target.messageId])
  const runtime = useExternalStoreRuntime({ isDisabled: true, messages, convertMessage: toRuntimeMessage, onNew: async () => {} })

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; pageRequestRef.current?.abort() }
  }, [])

  useLayoutEffect(() => {
    if (!messages.length) return
    // Wait for the external assistant runtime to publish its message rows before
    // positioning; its update can follow the parent render by one frame.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const viewport = viewportRef.current
        if (!viewport) return
        const restore = restoreRef.current
        if (restore) {
          const anchor = restore.anchorId ? findMessageElement(viewport, restore.anchorId) : null
          if (anchor && restore.anchorOffset !== undefined) {
            viewport.scrollTop += anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top - restore.anchorOffset
          } else {
            viewport.scrollTop = restore.top + (restore.direction === "before" ? viewport.scrollHeight - restore.height : 0)
          }
          restoreRef.current = null
          loadingRef.current = false
          setLoadingDirection(null)
        } else if (!positionedRef.current) {
          const highlighted = findMessageElement(viewport, target.messageId)
          if (highlighted) {
            viewport.scrollTop += highlighted.getBoundingClientRect().top - viewport.getBoundingClientRect().top - Math.max(24, (viewport.clientHeight - highlighted.offsetHeight) / 2)
            positionedRef.current = true
          }
        }
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [messages, target.messageId])

  async function loadPage(direction: "before" | "after") {
    const cursor = direction === "before" ? beforeCursor : afterCursor
    if (!cursor || loadingRef.current) return
    loadingRef.current = true
    setLoadingDirection(direction)
    setPageError(null)
    const controller = new AbortController()
    pageRequestRef.current = controller
    let restoring = false
    try {
      const page = await getConversationMessageContext(target.kind, target.targetId, direction === "before" ? { before: cursor } : { after: cursor }, controller.signal)
      if (!mountedRef.current) return
      const viewport = viewportRef.current
      if (viewport) {
        const bounds = viewport.getBoundingClientRect()
        const anchor = [...viewport.querySelectorAll<HTMLElement>("[data-history-message-id]")].find((element) => element.getBoundingClientRect().bottom > bounds.top)
        restoreRef.current = { top: viewport.scrollTop, height: viewport.scrollHeight, direction, anchorId: anchor?.dataset.historyMessageId, anchorOffset: anchor ? anchor.getBoundingClientRect().top - bounds.top : undefined }
        restoring = true
      }
      if (direction === "before") setEarlierPages((current) => [...current, page])
      else setLaterPages((current) => [...current, page])
    } catch (error) {
      if (mountedRef.current) setPageError(error instanceof Error ? error.message : "聊天记录加载失败，请重试。")
    } finally {
      if (pageRequestRef.current === controller) pageRequestRef.current = null
      if (!restoring && mountedRef.current) { loadingRef.current = false; setLoadingDirection(null) }
    }
  }

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <HistoryContext.Provider value={context}>
        <ThreadPrimitive.Root aria-label="聊天记录上下文" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--companion-bg)]">
          <header className="flex min-h-20 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 py-4 sm:px-7">
            <button type="button" aria-label="选择对话" title="选择对话" onClick={onOpenConversationList} className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] focus-visible:outline-2 lg:hidden"><PanelLeftOpen className="size-[18px]" /></button>
            <button type="button" aria-label="返回聊天" title="返回聊天" onClick={onBack} className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] focus-visible:outline-2"><ArrowLeft className="size-4" /></button>
            <div className="min-w-0 flex-1"><h2 className="truncate text-base font-semibold text-[var(--companion-fg)]">{query.data?.conversationTitle ?? "聊天记录"}</h2><p className="mt-1 text-xs text-[var(--companion-muted)]">查看找到的消息及前后内容</p></div>
            <Button type="button" variant="secondary" className="shrink-0 rounded-full px-3 text-xs" onClick={onBack}><ArrowDown className="size-3.5" /><span className="hidden sm:inline">返回聊天</span><span className="sm:hidden">返回</span></Button>
          </header>
          <ThreadPrimitive.Viewport ref={viewportRef} autoScroll={false} tabIndex={0} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none [overflow-anchor:none]">
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-2 py-7 sm:px-5">
              {query.isPending ? <div role="status" className="flex min-h-64 items-center justify-center gap-2 text-sm text-[var(--companion-muted)]"><LoaderCircle className="size-4 animate-spin" />正在定位消息…</div> : query.isError ? <div role="alert" className="space-y-4 px-4 py-16 text-center"><p className="text-sm text-[var(--companion-danger)]">{query.error instanceof Error ? query.error.message : "消息记录加载失败"}</p><Button type="button" variant="secondary" className="rounded-full" onClick={() => void query.refetch()}>重新加载</Button></div> : <>
                <div className="min-h-8 text-center">{beforeCursor ? <Button type="button" variant="ghost" className="rounded-full text-xs text-[var(--companion-muted)]" disabled={Boolean(loadingDirection)} onClick={() => void loadPage("before")}>{loadingDirection === "before" ? <LoaderCircle className="size-3.5 animate-spin" /> : <ChevronUp className="size-3.5" />}加载更早消息</Button> : <span className="text-[11px] text-[var(--companion-dim)]">已经是最早的消息</span>}</div>
                <ThreadPrimitive.Messages components={{ UserMessage: HistoryMessage, AssistantMessage: HistoryMessage }} />
                {!messages.length ? <p className="py-16 text-center text-sm text-[var(--companion-muted)]">这段记录暂时没有可显示的消息。</p> : null}
                <div className="min-h-8 text-center">{afterCursor ? <Button type="button" variant="ghost" className="rounded-full text-xs text-[var(--companion-muted)]" disabled={Boolean(loadingDirection)} onClick={() => void loadPage("after")}>{loadingDirection === "after" ? <LoaderCircle className="size-3.5 animate-spin" /> : <ChevronDown className="size-3.5" />}加载后续消息</Button> : <span className="text-[11px] text-[var(--companion-dim)]">已读到此段记录的最新消息</span>}</div>
                {pageError ? <p role="alert" className="px-4 text-center text-xs leading-6 text-[var(--companion-danger)]">{pageError} 请点击上方对应方向再次加载。</p> : null}
              </>}
            </div>
          </ThreadPrimitive.Viewport>
          <footer className="shrink-0 border-t border-[var(--companion-border)] px-4 py-4 text-center text-xs text-[var(--companion-dim)]">正在浏览历史记录。返回聊天后，可以继续你们的故事。</footer>
        </ThreadPrimitive.Root>
      </HistoryContext.Provider>
    </AssistantRuntimeProvider>
  )
}

export function ConversationHistory(props: ConversationHistoryProps) {
  const { profile } = useWebDashboardContext()
  return <HistorySession {...props} key={`${profile.id}:${props.target.kind}:${props.target.targetId}:${props.target.messageId}`} />
}
