"use client"

import { useRef, useState } from "react"
import { ThreadPrimitive } from "@assistant-ui/react"
import type { AgentGroupChat } from "@repo/contracts"
import { ArrowDown, ChevronUp, LoaderCircle, MessageCircle, PanelLeftOpen, Users } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@repo/ui/sheet"
import { AgentAvatar } from "@/components/agent-avatar"
import styles from "../inbox-theme.module.css"
import { GroupComposer } from "./group-composer"
import { useGroupChat } from "./group-context"
import { GroupMembersPanel } from "./group-management"
import { GroupMessage } from "./group-messages"
import { GroupRuntime } from "./group-runtime"
import { useSmoothConversationScroll } from "../use-smooth-conversation-scroll"

function GroupThreadHeader({ onOpenConversationList, onOpenMembers }: { onOpenConversationList: () => void; onOpenMembers: () => void }) {
  const { groupChat, isSending } = useGroupChat()
  return (
    <header className="z-10 flex min-h-20 shrink-0 items-center justify-between gap-3 border-b border-[var(--companion-border)] bg-[var(--companion-bg)] px-4 py-4 sm:px-7">
      <div className="flex min-w-0 items-center gap-3.5">
        <button aria-label="选择对话" title="选择对话" type="button" onClick={onOpenConversationList} className="flex size-9 shrink-0 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] focus-visible:outline-2 lg:hidden"><PanelLeftOpen className="size-[18px]" /></button>
        {groupChat.imageKey ? <AgentAvatar className="size-11 shrink-0 rounded-full border-[var(--companion-border)] text-sm" fallbackClassName="bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" imageKey={groupChat.imageKey} name={groupChat.title} /> : <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Users className="size-5" /></span>}
        <div className="min-w-0"><h2 className="truncate text-base font-semibold tracking-tight text-[var(--companion-fg)]">{groupChat.title}</h2><p className="mt-1 truncate text-xs text-[var(--companion-muted)]">{isSending ? "伙伴们正在组织回复…" : `${groupChat.members.length} 位伙伴 · ${groupChat.messageCount} 条消息`}</p></div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <div className="hidden -space-x-2 sm:flex" aria-hidden="true">{groupChat.members.slice(0, 4).map((member) => <AgentAvatar key={member.id} className="size-8 rounded-full border-2 border-[var(--companion-bg)] text-[10px]" fallbackClassName="bg-[var(--companion-elevated)] text-[var(--companion-accent)]" imageKey={member.imageKey} name={member.name} />)}</div>
        <button type="button" aria-label="管理群成员" title="管理群成员" onClick={onOpenMembers} className="flex size-9 items-center justify-center rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] hover:text-[var(--companion-fg)] focus-visible:outline-2 2xl:hidden"><Users className="size-[18px]" /></button>
      </div>
    </header>
  )
}

function GroupThreadHistory() {
  const { hasOlderMessages, isLoadingHistory, historyError, loadOlderMessages, isSending, isSyncing, messagesById } = useGroupChat()
  if (!messagesById.size) return null
  return (
    <div className="flex min-h-8 flex-col items-center justify-center gap-2 text-[11px] text-[var(--companion-dim)]" aria-live="polite">
      {hasOlderMessages ? <button type="button" disabled={isLoadingHistory || isSending || isSyncing} onClick={() => void loadOlderMessages()} className="inline-flex items-center gap-2 rounded-full border border-[var(--companion-border)] px-3.5 py-1.5 hover:bg-[var(--companion-hover)] disabled:cursor-not-allowed disabled:opacity-50">{isLoadingHistory ? <LoaderCircle className="size-3.5 animate-spin" /> : <ChevronUp className="size-3.5" />}{isLoadingHistory ? "正在读取更早消息" : historyError ? "重新加载历史消息" : "加载更早消息"}</button> : <span className="inline-flex items-center gap-3"><span className="h-px w-8 bg-[var(--companion-border)]" />大家的故事，从这里开始<span className="h-px w-8 bg-[var(--companion-border)]" /></span>}
      {historyError ? <span className="text-[var(--companion-danger)]">{historyError}</span> : null}
    </div>
  )
}

function GroupThreadErrors() {
  const { loadError, sendError, syncError, retryLoad, retrySync, isSyncing } = useGroupChat()
  const className = "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-sm text-[var(--companion-danger)]"
  const buttonClassName = "shrink-0 rounded-lg border border-[var(--companion-danger-border)] px-3 py-1.5 text-xs hover:bg-white/5 disabled:opacity-50"
  return <>
    {loadError ? <div role="alert" className={className}><span>群聊消息加载失败：{loadError}</span><button type="button" onClick={retryLoad} className={buttonClassName}>重新加载</button></div> : null}
    {sendError ? <div role="alert" className={className}>{sendError}</div> : null}
    {syncError ? <div role="alert" className={className}><span>{syncError}</span><button type="button" disabled={isSyncing} onClick={() => void retrySync()} className={buttonClassName}>{isSyncing ? "正在同步" : "重新同步记录"}</button></div> : null}
  </>
}

function GroupThread({ onOpenConversationList }: { onOpenConversationList: () => void }) {
  const { groupChat, viewportRef, isLoading, loadError, isSending, isSyncing, hasOlderMessages, isLoadingHistory, historyError, loadOlderMessages, messagesById, isRestoringReading, skipReadingRestore } = useGroupChat()
  const [membersOpen, setMembersOpen] = useState(false)
  const lastScrollTopRef = useRef(0)
  const upwardIntentRef = useRef(false)
  const touchYRef = useRef<number | null>(null)
  const smoothScroll = useSmoothConversationScroll(viewportRef, !isLoadingHistory && !isRestoringReading && !isLoading)
  function requestOlderMessages() {
    const viewport = viewportRef.current
    if (!viewport || viewport.scrollTop > 96 || !upwardIntentRef.current || !hasOlderMessages || isLoadingHistory || isRestoringReading || historyError || isSending || isSyncing || isLoading) return
    upwardIntentRef.current = false
    void loadOlderMessages()
  }
  return (
    <ThreadPrimitive.Root aria-label="群聊对话" className="flex min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--companion-bg)]">
      <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <GroupThreadHeader onOpenConversationList={onOpenConversationList} onOpenMembers={() => setMembersOpen(true)} />
        {isRestoringReading && !isLoading && !loadError ? <div role="status" className="absolute inset-x-0 top-20 z-20 flex flex-wrap items-center justify-center gap-3 bg-[var(--companion-panel)] px-4 py-2 text-xs text-[var(--companion-muted)]">{!historyError ? <LoaderCircle className="size-3.5 animate-spin" /> : null}<span>{historyError ? "阅读位置恢复中断" : "正在恢复阅读位置…"}</span>{historyError ? <button type="button" onClick={() => void loadOlderMessages()} className="text-[var(--companion-accent)] hover:underline">重试</button> : null}<button type="button" onClick={skipReadingRestore} className="text-[var(--companion-accent)] hover:underline">回到最新消息</button></div> : null}
        <ThreadPrimitive.Viewport ref={smoothScroll.setViewportRef} aria-busy={isRestoringReading} autoScroll={false} scrollToBottomOnRunStart={false} scrollToBottomOnInitialize={false} scrollToBottomOnThreadSwitch={false} tabIndex={0} className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain outline-none [overflow-anchor:none] [scrollbar-gutter:stable] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--companion-border)]"
          onScroll={(event) => { const top = event.currentTarget.scrollTop; if (top < lastScrollTopRef.current) requestOlderMessages(); lastScrollTopRef.current = top }}
          onWheel={(event) => { upwardIntentRef.current = event.deltaY < 0; if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() } }}
          onPointerDown={(event) => { if (event.target === event.currentTarget) { upwardIntentRef.current = true; smoothScroll.stopFollowing() } }}
          onTouchStart={(event) => { touchYRef.current = event.touches[0]?.clientY ?? null }}
          onTouchMove={(event) => { const y = event.touches[0]?.clientY; if (y === undefined || touchYRef.current === null) return; upwardIntentRef.current = y > touchYRef.current; touchYRef.current = y; if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() } }}
          onKeyDown={(event) => { if (event.target !== event.currentTarget) return; upwardIntentRef.current = ["ArrowUp", "PageUp", "Home"].includes(event.key) || (event.key === " " && event.shiftKey); if (upwardIntentRef.current) { smoothScroll.stopFollowing(); requestOlderMessages() } }}
        >
          <div ref={smoothScroll.setContentRef} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 px-4 py-8 sm:px-7" style={{ visibility: isRestoringReading && !isLoading && !loadError ? "hidden" : undefined }}>
            {isLoading ? <div role="status" className="flex min-h-64 flex-1 items-center justify-center gap-2 text-sm text-[var(--companion-muted)]"><LoaderCircle className="size-4 animate-spin" />正在打开群聊…</div> : <>
              <GroupThreadHistory />
              {!messagesById.size && !loadError ? <div className="flex min-h-64 flex-1 flex-col items-center justify-center text-center"><span className="flex size-12 items-center justify-center rounded-full bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><MessageCircle className="size-5" /></span><h3 className="mt-4 text-base font-medium text-[var(--companion-fg)]">开启大家的第一段对话</h3><p className="mt-2 max-w-sm text-sm leading-6 text-[var(--companion-muted)]">分享今天的心情，点名一位伙伴，或问问大家的想法。</p></div> : null}
              <ThreadPrimitive.Messages components={{ UserMessage: GroupMessage, AssistantMessage: GroupMessage }} />
            </>}
            {isSending ? <div role="status" className="flex items-center gap-2 text-xs text-[var(--companion-muted)]"><LoaderCircle className="size-3.5 animate-spin text-[var(--companion-accent)]" />伙伴们正在组织回复，请稍候…</div> : null}
            <GroupThreadErrors />
          </div>
          <ThreadPrimitive.ViewportFooter className="pointer-events-none sticky bottom-3 z-10 mx-auto h-0 w-full max-w-3xl"><button type="button" onClick={smoothScroll.followLatest} disabled={smoothScroll.isAtBottom || !smoothScroll.enabled} aria-label="回到最新消息" title="回到最新消息" className="pointer-events-auto absolute bottom-0 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--companion-border)] bg-[var(--companion-elevated)] text-[var(--companion-fg)] shadow-lg hover:bg-[var(--companion-hover)] disabled:pointer-events-none disabled:invisible"><ArrowDown className="size-4" /></button></ThreadPrimitive.ViewportFooter>
        </ThreadPrimitive.Viewport>
        <GroupComposer />
      </section>
      <GroupMembersPanel groupChat={groupChat} disabled={isSending || isSyncing || isLoading} className="hidden w-[264px] shrink-0 overflow-y-auto border-l border-[var(--companion-border)] [scrollbar-gutter:stable] 2xl:block" />
      <Sheet open={membersOpen} onOpenChange={setMembersOpen}>
        <SheetContent side="right" showCloseButton={false} className={`${styles.theme} dark !w-[min(22rem,92vw)] gap-0 overflow-y-auto border-[var(--companion-border)] bg-[var(--companion-panel)] p-0 text-[var(--companion-fg)]`}>
          <SheetHeader className="sr-only"><SheetTitle>群成员</SheetTitle><SheetDescription>查看群内伙伴，邀请或移除成员。</SheetDescription></SheetHeader>
          <GroupMembersPanel groupChat={groupChat} disabled={isSending || isSyncing || isLoading} onClose={() => setMembersOpen(false)} />
        </SheetContent>
      </Sheet>
    </ThreadPrimitive.Root>
  )
}

export function GroupThreadWorkspace({ groupChat, onOpenConversationList }: { groupChat: AgentGroupChat; onOpenConversationList: () => void }) {
  return <GroupRuntime groupChat={groupChat} key={groupChat.id}><GroupThread onOpenConversationList={onOpenConversationList} /></GroupRuntime>
}
