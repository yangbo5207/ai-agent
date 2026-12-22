"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { GalleryHorizontal, History, ImagePlus, LoaderCircle, MessageSquarePlus, X } from "lucide-react"
import {
  createHeraHavenImageConversation,
  deleteHeraHavenImageConversation,
  listHeraHavenImageConversations,
  listHeraHavenImageArtworks,
  saveHeraHavenImageConversation,
  type HeraHavenImageArtwork,
  type HeraHavenImageConversation,
} from "@/auth/local-herahaven-image-history"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { takeHeraHavenImageDraft, type HeraHavenImageDraft } from "@/auth/herahaven-image-draft"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { DashboardShell } from "../../_components/dashboard-shell"
import { ImageAction, imageIconButtonClass } from "./image-action"
import { ImageHistoryDrawer } from "./image-history"
import { ImagePreviewDialog } from "./image-preview"
import { ImageRuntime } from "./image-runtime"
import { getConversationImages, type ImagePreview } from "./types"

export function ImageWorkspace() {
  const { profile } = useWebDashboardContext()
  const router = useRouter()
  const [current, setCurrent] = useState<HeraHavenImageConversation | null>(null)
  const [conversations, setConversations] = useState<HeraHavenImageConversation[]>([])
  const [artworks, setArtworks] = useState<HeraHavenImageArtwork[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [hasDraft, setHasDraft] = useState(false)
  const [initialDraft, setInitialDraft] = useState<HeraHavenImageDraft | null>(null)
  const [pending, setPending] = useState<{ run: () => void; cancel?: () => void; deleting?: boolean } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [notice, setNotice] = useState("")
  const writes = useRef<Promise<void>>(Promise.resolve())
  const activeStorageKey = `herahaven-image-active:${profile.id}`

  useEffect(() => {
    let active = true
    setLoading(true)
    async function load() {
      try {
        const history = await listHeraHavenImageConversations(profile.id)
        const gallery = await listHeraHavenImageArtworks(profile.id)
        if (!active) return
        setConversations(history)
        setArtworks(gallery)
        let activeId: string | null = null
        try { activeId = localStorage.getItem(activeStorageKey) } catch { /* History still works when browser storage is restricted. */ }
        const draft = takeHeraHavenImageDraft(profile.id)
        setInitialDraft(draft)
        setCurrent(draft ? { ...createHeraHavenImageConversation(profile.id), companionId: draft.companionId, companionName: draft.companionName } : history.find((item) => item.id === activeId) ?? createHeraHavenImageConversation(profile.id))
      } catch {
        if (active) {
          setNotice("本地创作历史读取失败。")
          setConversations([])
          setArtworks([])
          setCurrent(createHeraHavenImageConversation(profile.id))
          setInitialDraft(null)
        }
      }
      if (!active) return
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [profile.id, activeStorageKey])

  useEffect(() => {
    if (!current || current.ownerId !== profile.id || loading) return
    try { localStorage.setItem(activeStorageKey, current.id) } catch { /* Do not block creation if active-thread persistence is unavailable. */ }
  }, [current, profile.id, activeStorageKey, loading])

  const onSaveConversation = useCallback((conversation: HeraHavenImageConversation) => {
    if (conversation.ownerId !== profile.id) return
    setConversations((items) => [conversation, ...items.filter((item) => item.id !== conversation.id)])
    setCurrent((value) => value?.id === conversation.id ? conversation : value)
    setArtworks((items) => [...new Map([...items, ...getConversationImages(conversation)].map((item) => [item.id, item])).values()])
    writes.current = writes.current.catch(() => undefined).then(() => saveHeraHavenImageConversation(conversation))
    void writes.current.catch(() => {
      setNotice("本地历史保存失败，请先下载生成的图片。")
    })
  }, [profile.id])

  function newConversation() {
    if (busy) return
    const run = () => {
      setInitialDraft(null)
      setCurrent(createHeraHavenImageConversation(profile.id))
      setHasDraft(false)
      setPreview(null)
      setHistoryOpen(false)
    }
    if (hasDraft) setPending({ run })
    else run()
  }

  function openConversation(conversation: HeraHavenImageConversation) {
    if (busy) return
    if (current?.id === conversation.id) { setHistoryOpen(false); return }
    const run = () => {
      setInitialDraft(null)
      setCurrent(conversation)
      setHasDraft(false)
      setPreview(null)
      setHistoryOpen(false)
    }
    if (hasDraft) setPending({ run })
    else run()
  }

  async function performDelete(id: string) {
    await writes.current.catch(() => undefined)
    const conversation = conversations.find((item) => item.id === id)
    if (conversation) await saveHeraHavenImageConversation(conversation)
    await deleteHeraHavenImageConversation(id)
    setConversations((items) => items.filter((item) => item.id !== id))
    if (current?.id === id) {
      setInitialDraft(null)
      setCurrent(createHeraHavenImageConversation(profile.id))
      setHasDraft(false)
      setPreview(null)
    }
    return true
  }

  async function deleteConversation(id: string): Promise<boolean> {
    if (busy) return false
    if (current?.id === id && hasDraft) {
      return new Promise<boolean>((resolve, reject) => setPending({
        run: () => { void performDelete(id).then(resolve, reject) },
        cancel: () => resolve(false),
        deleting: true,
      }))
    }
    return performDelete(id)
  }

  async function renameConversation(id: string, title: string) {
    const conversation = conversations.find((item) => item.id === id)
    if (!conversation || busy) return
    const renamed = { ...conversation, title: title.trim().slice(0, 60), titleEdited: true }
    await writes.current.catch(() => undefined)
    await saveHeraHavenImageConversation(renamed)
    setConversations((items) => items.map((item) => item.id === id ? renamed : item))
    setCurrent((value) => value?.id === id ? renamed : value)
  }

  function cancelPending() {
    pending?.cancel?.()
    setPending(null)
  }

  function openGallery() {
    if (busy || loading) return
    const run = () => {
      void writes.current.then(() => router.push("/gpt-image/gallery")).catch(() => {
        setNotice("本地历史保存失败，请先下载生成的图片。")
      })
    }
    if (hasDraft) setPending({ run })
    else run()
  }

  return (
    <DashboardShell title="灵感画室" hideHeader appearance="companion" preserveContentTheme>
      <TooltipProvider delayDuration={150}>
        <div className="flex min-h-0 flex-1 flex-col bg-white text-neutral-900">
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-7">
            <h1 className="flex items-center gap-2.5 text-base font-semibold"><ImagePlus className="size-4" />灵感画室</h1>
            <div className="flex items-center gap-1 text-xs text-neutral-600">
              <ImageAction label="打开图集">
                <Link href="/gpt-image/gallery" aria-label="打开图集" aria-disabled={busy || loading} className={`inline-flex h-8 items-center gap-1.5 rounded-xs px-2.5 hover:bg-neutral-100 ${busy || loading ? "cursor-not-allowed opacity-40" : ""}`} onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                  event.preventDefault()
                  openGallery()
                }}><GalleryHorizontal className="size-3.5" /><span className="hidden sm:inline">图集</span></Link>
              </ImageAction>
              <ImageAction label="打开创作历史">
                <button type="button" aria-label="打开创作历史" className="inline-flex h-8 items-center gap-1.5 rounded-xs px-2.5 hover:bg-neutral-100" onClick={() => setHistoryOpen(true)}><History className="size-3.5" /><span className="hidden sm:inline">历史</span></button>
              </ImageAction>
              <span className="mx-1 h-4 w-px bg-neutral-200" />
              <ImageAction label="新建对话">
                <button type="button" aria-label="新建对话" disabled={busy || (!current?.repository.messages.length && !hasDraft)} className="inline-flex h-8 items-center gap-1.5 rounded-xs px-2.5 hover:bg-neutral-100 disabled:opacity-35" onClick={newConversation}><MessageSquarePlus className="size-3.5" /><span className="hidden sm:inline">新建对话</span></button>
              </ImageAction>
            </div>
          </header>
          {notice && <div role="alert" className="mx-5 mb-2 flex items-center gap-2 rounded-xs border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:mx-10">
            <span className="min-w-0 flex-1 break-words">{notice}</span>
            <ImageAction label="关闭提示"><button type="button" className={imageIconButtonClass} aria-label="关闭提示" onClick={() => setNotice("")}><X /></button></ImageAction>
          </div>}
          {loading || !current ? (
            <div role="status" className="flex flex-1 items-center justify-center gap-2 text-sm text-neutral-400"><LoaderCircle className="size-4 animate-spin" />正在读取</div>
          ) : <ImageRuntime
            key={current.id}
            conversation={current}
            draft={initialDraft ?? undefined}
            artworks={artworks}
            onSaveConversation={onSaveConversation}
            onBusyChange={setBusy}
            onDraftChange={setHasDraft}
            onPreview={setPreview}
          />}
          <ImageHistoryDrawer
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            conversations={conversations}
            activeId={current?.id}
            busy={busy}
            onSelect={openConversation}
            onDelete={deleteConversation}
            onRename={renameConversation}
          />
          <Dialog open={Boolean(pending)} onOpenChange={(open) => { if (!open) cancelPending() }}>
            <DialogContent showCloseButton={false} className="rounded-xs bg-white p-5 sm:max-w-md sm:p-6">
              <div className="flex size-9 items-center justify-center rounded-xs bg-accent text-primary"><MessageSquarePlus className="size-[17px]" /></div>
              <DialogTitle className="text-base font-semibold">放弃未发送的内容？</DialogTitle>
              <DialogDescription className="text-sm leading-6 text-neutral-500">{pending?.deleting ? "未发送的提示词将被清除，当前对话会删除，图片仍保留在图集。" : "未发送的提示词将从工作区清除，已发送的对话会保留在创作历史中，图片仍保留在图集。"}</DialogDescription>
              <div className="mt-2 flex justify-end gap-2"><button type="button" autoFocus onClick={cancelPending} className="h-11 rounded-xs border border-neutral-200 px-3 text-sm hover:bg-neutral-50">取消</button><button type="button" onClick={() => { const action = pending; setPending(null); action?.run() }} className="h-11 rounded-xs bg-primary px-3 text-sm text-primary-foreground hover:opacity-90">放弃并继续</button></div>
            </DialogContent>
          </Dialog>
          <ImagePreviewDialog value={preview} onClose={() => setPreview(null)} />
        </div>
      </TooltipProvider>
    </DashboardShell>
  )
}
