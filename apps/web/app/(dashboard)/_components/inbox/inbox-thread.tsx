"use client"

import { useRef, useState } from "react"
import { ThreadPrimitive, useAuiState } from "@assistant-ui/react"
import { ArrowDown, ChevronUp, Info, LoaderCircle, PanelLeftOpen, Sparkles } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@repo/ui/sheet"
import { AgentAvatar } from "@/components/agent-avatar"
import { InboxCompanionProfile } from "./inbox-companion-profile"
import { InboxComposer } from "./inbox-composer"
import { useInboxChat } from "./inbox-context"
import { InboxAssistantMessage, InboxUserMessage } from "./inbox-messages"
import { useSmoothConversationScroll } from "./use-smooth-conversation-scroll"
import styles from "./inbox-theme.module.css"

function InboxThreadHeader({ onOpenConversationList, onOpenProfile }: {
  onOpenConversationList?: () => void
  onOpenProfile: () => void
}) {
  const { conversation, isTransitioning } = useInboxChat()
  const isRunning = useAuiState((state) => state.thread.isRunning)

  return (
    <header className="z-10 flex min-h-20 shrink-0 items-center justify-between gap-3 border-b border-[var(--companion-border)] bg-[var(--companion-bg)] px-4 py-4 sm:px-7">
      <div className="flex min-w-0 items-center gap-3.5">
        {onOpenConversationList ? (
          <button aria-label="选择对话" className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] focus-visible:outline-2 lg:hidden" onClick={onOpenConversationList} title="选择对话" type="button">
            <PanelLeftOpen className="size-[18px]" />
          </button>
        ) : null}
        <AgentAvatar className="size-11 rounded-full border-[var(--companion-border)] text-sm" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" imageKey={conversation.imageKey} name={conversation.name} />
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold tracking-tight text-[var(--companion-fg)]">{conversation.name}</h2>
          <p className="mt-1 truncate text-xs text-[var(--companion-muted)]">{isTransitioning ? "正在打开另一段对话…" : isRunning ? "正在回复你…" : conversation.headline}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden items-center gap-1.5 text-[11px] text-[var(--companion-dim)] sm:inline-flex"><Sparkles className="size-3.5 text-[var(--companion-accent)]" />AI 伴侣</span>
        <button type="button" onClick={onOpenProfile} aria-label={`了解 ${conversation.name}`} title="伙伴资料" className="flex size-9 items-center justify-center rounded-full text-[var(--companion-muted)] transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-2 2xl:hidden">
          <Info className="size-[18px]" />
        </button>
      </div>
    </header>
  )
}

function InboxHistoryControl() {
  const { hasOlderMessages, isLoadingHistory, historyError, loadOlderMessages, isTransitioning, isSyncing } = useInboxChat()
  const isRunning = useAuiState((state) => state.thread.isRunning)

  return (
    <div className="flex min-h-8 flex-col items-center justify-center gap-1 text-[11px] text-[var(--companion-dim)]" aria-live="polite">
      {hasOlderMessages ? (
        <button type="button" className="inline-flex items-center gap-2 rounded-full border border-[var(--companion-border)] px-3.5 py-1.5 transition-colors hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] disabled:cursor-not-allowed disabled:opacity-60" disabled={isLoadingHistory || isRunning || isTransitioning || isSyncing} onClick={() => void loadOlderMessages()}>
          {isLoadingHistory ? <LoaderCircle className="size-3.5 animate-spin" /> : <ChevronUp className="size-3.5" />}
          {isLoadingHistory ? "正在读取更早消息" : historyError ? "重新加载历史消息" : "加载更早消息"}
        </button>
      ) : (
        <span className="inline-flex items-center gap-3"><span className="h-px w-8 bg-[var(--companion-border)]" />你们的对话，从这里开始<span className="h-px w-8 bg-[var(--companion-border)]" /></span>
      )}
      {historyError ? <span className="text-[var(--companion-danger)]">{historyError}</span> : null}
    </div>
  )
}

function InboxThreadErrors() {
  const { error, feedbackError, syncError, retrySync, isSyncing } = useInboxChat()
  const alertClassName = "rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-sm text-[var(--companion-danger)]"

  return (
    <>
      {error ? <div role="alert" className={alertClassName}>{error}</div> : null}
      {feedbackError ? <div role="alert" className={alertClassName}>{feedbackError}</div> : null}
      {syncError ? (
        <div role="alert" className={`${alertClassName} flex flex-wrap items-center justify-between gap-3`}>
          <span>{syncError}</span>
          <button type="button" disabled={isSyncing} onClick={() => void retrySync()} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--companion-danger-border)] px-3 py-1.5 text-xs font-medium transition-colors hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50">
            {isSyncing ? <LoaderCircle className="size-3 animate-spin" /> : null}
            {isSyncing ? "正在同步" : "重新同步"}
          </button>
        </div>
      ) : null}
    </>
  )
}

export function InboxThread({ onOpenConversationList }: { onOpenConversationList?: () => void }) {
  const { isTransitioning, isSyncing, viewportRef, hasOlderMessages, isLoadingHistory, historyError, loadOlderMessages, isRestoringReading, skipReadingRestore } = useInboxChat()
  const isRunning = useAuiState((state) => state.thread.isRunning)
  const lastScrollTopRef = useRef(0)
  const upwardIntentRef = useRef(false)
  const touchYRef = useRef<number | null>(null)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const smoothScroll = useSmoothConversationScroll(viewportRef, !isLoadingHistory && !isRestoringReading && !isTransitioning)

  function requestOlderMessages() {
    const viewport = viewportRef.current
    if (!viewport || viewport.scrollTop > 96 || !upwardIntentRef.current || !hasOlderMessages || isLoadingHistory || isRestoringReading || historyError || isRunning || isTransitioning || isSyncing) return
    upwardIntentRef.current = false
    void loadOlderMessages()
  }

  return (
    <ThreadPrimitive.Root aria-label="聊天对话" aria-busy={isTransitioning} className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--companion-bg)]">
      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <InboxThreadHeader onOpenConversationList={onOpenConversationList} onOpenProfile={() => setIsProfileOpen(true)} />
        {isRestoringReading ? <div role="status" className="absolute inset-x-0 top-20 z-20 flex flex-wrap items-center justify-center gap-3 bg-[var(--companion-panel)] px-4 py-2 text-xs text-[var(--companion-muted)]">{!historyError ? <LoaderCircle className="size-3.5 animate-spin" /> : null}<span>{historyError ? "阅读位置恢复中断" : "正在恢复阅读位置…"}</span>{historyError ? <button type="button" onClick={() => void loadOlderMessages()} className="text-[var(--companion-accent)] hover:underline">重试</button> : null}<button type="button" onClick={skipReadingRestore} className="text-[var(--companion-accent)] hover:underline">回到最新消息</button></div> : null}
        <ThreadPrimitive.Viewport
          ref={smoothScroll.setViewportRef}
          aria-busy={isRestoringReading}
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] [scrollbar-gutter:stable] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--companion-border)]"
          autoScroll={false}
          scrollToBottomOnRunStart={false}
          scrollToBottomOnInitialize={false}
          scrollToBottomOnThreadSwitch={false}
          onScroll={(event) => {
            const scrollTop = event.currentTarget.scrollTop
            if (scrollTop < lastScrollTopRef.current) requestOlderMessages()
            lastScrollTopRef.current = scrollTop
          }}
          onWheel={(event) => {
            upwardIntentRef.current = event.deltaY < 0
            if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() }
          }}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) { upwardIntentRef.current = true; smoothScroll.stopFollowing() }
          }}
          onTouchStart={(event) => { touchYRef.current = event.touches[0]?.clientY ?? null }}
          onTouchMove={(event) => {
            const nextY = event.touches[0]?.clientY
            if (nextY === undefined || touchYRef.current === null) return
            upwardIntentRef.current = nextY > touchYRef.current
            touchYRef.current = nextY
            if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() }
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return
            upwardIntentRef.current = ["ArrowUp", "PageUp", "Home"].includes(event.key) || (event.key === " " && event.shiftKey)
            if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() }
          }}
          tabIndex={0}
        >
          <div ref={smoothScroll.setContentRef} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 px-4 py-8 sm:px-7" style={{ visibility: isRestoringReading ? "hidden" : undefined }}>
            <InboxHistoryControl />
            <ThreadPrimitive.Messages>
              {({ message }) => message.role === "user" ? <InboxUserMessage /> : message.role === "assistant" ? <InboxAssistantMessage /> : null}
            </ThreadPrimitive.Messages>
            <InboxThreadErrors />
          </div>
          <ThreadPrimitive.ViewportFooter className="pointer-events-none sticky bottom-3 z-10 mx-auto h-0 w-full max-w-3xl">
            <button type="button" onClick={smoothScroll.followLatest} disabled={smoothScroll.isAtBottom || !smoothScroll.enabled} aria-label="回到最新消息" title="回到最新消息" className="pointer-events-auto absolute bottom-0 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--companion-border)] bg-[var(--companion-elevated)] text-[var(--companion-fg)] shadow-lg transition-colors hover:bg-[var(--companion-hover)] disabled:pointer-events-none disabled:invisible">
              <ArrowDown className="size-4" />
            </button>
          </ThreadPrimitive.ViewportFooter>
        </ThreadPrimitive.Viewport>
        <InboxComposer />
      </section>
      <aside aria-label="伙伴资料" className="hidden w-[264px] shrink-0 overflow-y-auto border-l border-[var(--companion-border)] bg-[var(--companion-panel)] [scrollbar-gutter:stable] 2xl:block">
        <InboxCompanionProfile />
      </aside>
      <Sheet open={isProfileOpen} onOpenChange={setIsProfileOpen}>
        <SheetContent side="right" className={`${styles.theme} dark !w-[min(22rem,92vw)] gap-0 overflow-y-auto border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 text-[var(--companion-fg)]`}>
          <SheetHeader className="px-5 pb-0 pt-6">
            <SheetTitle className="text-sm text-[var(--companion-fg)]">伙伴资料</SheetTitle>
            <SheetDescription className="sr-only">了解当前 AI 伙伴的设定与互动信息。</SheetDescription>
          </SheetHeader>
          <InboxCompanionProfile />
        </SheetContent>
      </Sheet>
    </ThreadPrimitive.Root>
  )
}
