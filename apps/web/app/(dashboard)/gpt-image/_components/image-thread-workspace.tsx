"use client"

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react"
import { useAui, useAuiState } from "@assistant-ui/react"
import { Check, Copy, X } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { getHeraHavenConversationArtworks, type HeraHavenImageArtwork, type HeraHavenImageConversation } from "@/auth/local-herahaven-image-history"
import { ImageAction } from "./image-action"
import { formatImageDuration } from "./types"

type ThreadActions = {
  selectedId: string | null
  openDetails: (id: string) => void
  getArtworks: () => HeraHavenImageArtwork[]
  artworkId: (messageId: string, index?: number) => string
}

const ThreadActionsContext = createContext<ThreadActions | null>(null)

export function useImageThreadActions() {
  const actions = useContext(ThreadActionsContext)
  if (!actions) throw new Error("图片操作必须位于生图工作区中。")
  return actions
}

export function ImageThreadWorkspace({ children, artworks, conversation }: {
  children: ReactNode
  artworks: HeraHavenImageArtwork[]
  conversation: HeraHavenImageConversation
}) {
  const aui = useAui()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [docked, setDocked] = useState(false)
  const previousFocus = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const query = matchMedia("(min-width: 1280px)")
    const sync = () => setDocked(query.matches)
    sync()
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])

  useEffect(() => {
    if (selectedId && docked) panelRef.current?.focus({ preventScroll: true })
  }, [selectedId, docked])

  const closeDetails = () => {
    setSelectedId(null)
    previousFocus.current?.focus({ preventScroll: true })
  }
  const actions: ThreadActions = {
    selectedId,
    openDetails: (id) => {
      if (selectedId === id) { closeDetails(); return }
      if (!selectedId) previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setSelectedId(id)
    },
    artworkId: (messageId, index = 0) => `${conversation.ownerId}:${messageId}:${index}`,
    getArtworks: () => {
      const versions = getHeraHavenConversationArtworks({ ...conversation, repository: aui.thread().export() })
      return [...new Map([...artworks, ...versions].map((artwork) => [artwork.id, artwork])).values()]
        .sort((a, b) => b.createdAtMs - a.createdAtMs || a.id.localeCompare(b.id))
    },
  }

  return <ThreadActionsContext.Provider value={actions}>
    <div className={`grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] ${selectedId && docked ? "xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-6" : ""}`}>
      {children}
      {selectedId && docked && <aside ref={panelRef} tabIndex={-1} aria-label="作品详情" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); closeDetails() } }} className="flex min-h-0 flex-col border-l border-neutral-200 outline-none">
        <DetailsHeader onClose={closeDetails} />
        <ImageResultDetails key={selectedId} messageId={selectedId} />
      </aside>}
    </div>
    <Dialog open={Boolean(selectedId && !docked)} onOpenChange={(open) => { if (!open) closeDetails() }}>
      <DialogPortal>
        <DialogOverlay className="bg-black/35" />
        <DialogPrimitive.Content aria-describedby={undefined} onCloseAutoFocus={(event) => { event.preventDefault(); previousFocus.current?.focus({ preventScroll: true }) }} className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] min-h-0 flex-col border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] outline-none sm:inset-x-auto sm:inset-y-0 sm:right-0 sm:h-dvh sm:w-[360px] sm:border-l sm:border-t-0">
          <DialogTitle className="sr-only">作品详情</DialogTitle>
          <DetailsHeader onClose={closeDetails} />
          {selectedId && <ImageResultDetails key={selectedId} messageId={selectedId} />}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  </ThreadActionsContext.Provider>
}

function DetailsHeader({ onClose }: { onClose: () => void }) {
  return <header className="flex min-h-16 shrink-0 items-center justify-between border-b border-neutral-200 px-4"><h2 className="text-sm font-semibold">作品详情</h2><ImageAction label="关闭作品详情"><button type="button" aria-label="关闭作品详情" onClick={onClose} className="flex size-11 items-center justify-center rounded-xs text-neutral-500 hover:bg-neutral-100"><X className="size-[18px]" /></button></ImageAction></header>
}

function ImageResultDetails({ messageId }: { messageId: string }) {
  const message = useAuiState((s) => s.thread.messages.find((item) => item.id === messageId))
  const round = useAuiState((s) => {
    const index = s.thread.messages.findIndex((item) => item.id === messageId)
    return s.thread.messages.slice(0, index + 1).filter((item) => item.role === "user").length
  })
  const sourcePrompt = useAuiState((s) => {
    const index = s.thread.messages.findIndex((item) => item.id === messageId)
    const user = s.thread.messages.slice(0, index).reverse().find((item) => item.role === "user")
    return user?.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n") ?? ""
  })
  const custom = message?.metadata.custom ?? {}
  const prompt = typeof custom.prompt === "string" ? custom.prompt : sourcePrompt
  const image = message?.content.find((part) => part.type === "image")?.image
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    let active = true
    if (image) {
      const probe = new Image()
      probe.onload = () => { if (active) setSize({ width: probe.naturalWidth, height: probe.naturalHeight }) }
      probe.src = image
    }
    return () => { active = false; if (timer.current) clearTimeout(timer.current) }
  }, [image])
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      setCopyError("")
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1600)
    } catch { setCopyError("复制失败，请选择提示词后手动复制") }
  }
  return <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-5">
    {message ? <>
      <h3 className="text-base font-semibold">创作 {String(round).padStart(2, "0")}</h3>
      <p className="mt-2 text-xs text-neutral-500"><time dateTime={message.createdAt.toISOString()}>{message.createdAt.toLocaleString("zh-CN", { hour12: false })}</time></p>
      <section className="mt-6">
        <div className="flex min-h-11 items-center justify-between gap-3"><h4 className="text-xs font-medium text-neutral-500">图片提示词</h4><ImageAction label={copied ? "已复制" : "复制提示词"}><button type="button" onClick={() => void copyPrompt()} aria-label={copied ? "提示词已复制" : "复制提示词"} className="flex size-11 items-center justify-center rounded-xs text-neutral-500 hover:bg-neutral-100">{copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}</button></ImageAction></div>
        <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-7 text-neutral-800">{prompt || "这条作品没有保存提示词。"}</p>
        {copyError && <p role="alert" className="mt-2 text-xs text-red-600">{copyError}</p>}
      </section>
      <dl className="mt-6 space-y-3 border-t border-neutral-100 pt-5 text-xs">
        {[
          ["生图服务", "HeraHaven"],
          ["画面比例", size ? `${size.width}:${size.height}` : "未记录"],
          ["图片尺寸", size ? `${size.width} × ${size.height}` : "未记录"],
          ["生成用时", formatImageDuration(custom.durationMs) || "未记录"],
        ].map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-neutral-500">{label}</dt><dd className="text-right text-neutral-800">{value}</dd></div>)}
      </dl>
    </> : <p role="status" className="text-sm leading-6 text-neutral-500">这条作品已不在当前对话中。</p>}
  </div>
}
