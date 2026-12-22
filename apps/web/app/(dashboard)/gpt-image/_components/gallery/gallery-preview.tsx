"use client"

import { useRef, useState, type KeyboardEvent } from "react"
import { ArrowLeft, ChevronLeft, ChevronRight, Columns2, Download, ImagePlus, Maximize2, MessageSquareText, Minimize2, MoreHorizontal, Trash2, WandSparkles, X } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import type { HeraHavenImageArtwork } from "@/auth/local-herahaven-image-history"
import { ImageAction } from "../image-action"
import { ImageComparisonDialog } from "../image-comparison"
import { formatImageDuration } from "../types"
import { GalleryCreationComposer } from "./gallery-creation-composer"
import { galleryIconClass, galleryPrimaryClass, gallerySecondaryClass } from "./gallery-controls"
import { GalleryPrompt } from "./gallery-prompt"
import { ShareCardButton } from "@/components/share-card-button"

type Props = {
  image: HeraHavenImageArtwork
  images: HeraHavenImageArtwork[]
  position: number
  total: number
  onClose: () => void
  onDelete: () => void
  onPrevious: () => void
  onNext: () => void
  hasMore: boolean
  loadingMore: boolean
  loadError: string
  onLoadMore: () => Promise<void>
}

export function GalleryPreview(props: Props) {
  const { image, position, total, onClose, onDelete } = props
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState({ imageId: image.id, prompt: image.prompt })
  const [creation, setCreation] = useState<{ id: string; prompt: string } | null>(null)
  const [comparing, setComparing] = useState(false)
  const [loadedSize, setLoadedSize] = useState<{ imageId: string; width: number; height: number } | null>(null)
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const prompt = draft.imageId === image.id ? draft.prompt : image.prompt
  const size = loadedSize?.imageId === image.id ? loadedSize : image.width && image.height ? { width: image.width, height: image.height } : null
  function dismissCreation() {
    setCreation(null)
    requestAnimationFrame(() => previousFocus.current?.focus({ preventScroll: true }))
  }
  function create(value = prompt) {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setExpanded(false)
    setCreation({ id: crypto.randomUUID(), prompt: value })
  }
  function move(offset: -1 | 1) {
    setCreation(null)
    if (offset < 0) props.onPrevious()
    else props.onNext()
  }
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return
    const editing = event.target.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')
    if (!editing && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && total > 1) {
      if (event.key === "ArrowLeft") { event.preventDefault(); move(-1) }
      if (event.key === "ArrowRight") { event.preventDefault(); move(1) }
    }
  }
  return <>
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogPortal>
        <DialogOverlay className="bg-black/35" />
        <DialogPrimitive.Content onKeyDown={handleKeyDown} onEscapeKeyDown={(event) => {
          if (expanded) { event.preventDefault(); setExpanded(false) }
          else if (creation) { event.preventDefault(); dismissCreation() }
        }} className="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col bg-white text-zinc-950 outline-none">
          <DialogTitle className="sr-only">图片作品详情</DialogTitle><DialogDescription className="sr-only">{image.prompt}</DialogDescription>
          <header className="flex h-14 shrink-0 items-center justify-between gap-2 bg-white px-2 sm:h-16 sm:px-4">
            <ImageAction label="返回图集"><button type="button" onClick={onClose} className={`${galleryIconClass} gap-2 sm:w-auto sm:px-3`} aria-label="返回图集"><ArrowLeft className="size-[19px]" /><span className="hidden text-sm sm:inline">返回图集</span></button></ImageAction>
            <div className="flex items-center gap-1">
              {total > 1 && <ImageAction label="上一张"><button type="button" onClick={() => move(-1)} className={galleryIconClass} aria-label="上一张图片"><ChevronLeft className="size-[18px]" /></button></ImageAction>}
              <span aria-live="polite" aria-atomic="true" className="min-w-13 text-center text-xs tabular-nums text-zinc-500"><span className="font-medium text-zinc-900">{position}</span><span className="mx-1.5 text-zinc-400">/</span>{total}</span>
              {total > 1 && <ImageAction label="下一张"><button type="button" onClick={() => move(1)} className={galleryIconClass} aria-label="下一张图片"><ChevronRight className="size-[18px]" /></button></ImageAction>}
            </div>
            <div className="flex items-center gap-1"><ImageAction label={expanded ? "显示详情" : "展开图片"}><button type="button" onClick={() => setExpanded((value) => !value)} aria-pressed={expanded} className={galleryIconClass} aria-label={expanded ? "显示作品详情" : "展开查看图片"}>{expanded ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}</button></ImageAction><ImageAction label="关闭预览"><button type="button" onClick={onClose} className={`${galleryIconClass} hidden sm:flex`} aria-label="关闭预览"><X className="size-[18px]" /></button></ImageAction></div>
          </header>
          <div className={`grid min-h-0 flex-1 ${expanded ? "grid-cols-1 grid-rows-1" : `${creation ? "grid-rows-1" : "grid-rows-[minmax(0,1fr)_minmax(0,1fr)]"} md:grid-cols-[minmax(0,1fr)_22rem] md:grid-rows-1 xl:grid-cols-[minmax(0,1fr)_25rem] sm:landscape:grid-cols-[minmax(0,1fr)_20rem] sm:landscape:grid-rows-1 md:landscape:grid-cols-[minmax(0,1fr)_22rem] xl:landscape:grid-cols-[minmax(0,1fr)_25rem]`}`}>
            <div className="relative flex min-h-0 min-w-0 flex-col items-center justify-center overflow-hidden bg-zinc-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-5 lg:p-8">
              <div className="flex min-h-0 w-full flex-1 items-center justify-center" onTouchStart={(event) => {
                const touch = event.touches[0]
                touchStart.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null
              }} onTouchMove={(event) => { if (event.touches.length > 1) touchStart.current = null }} onTouchEnd={(event) => {
                const start = touchStart.current
                const end = event.changedTouches[0]
                touchStart.current = null
                if (!start || !end || total < 2) return
                const horizontal = end.clientX - start.x
                if (Math.abs(horizontal) > 64 && Math.abs(horizontal) > Math.abs(end.clientY - start.y) * 1.5) move(horizontal > 0 ? -1 : 1)
              }} onTouchCancel={() => { touchStart.current = null }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img key={image.id} src={image.image} alt={image.prompt} className={`max-h-full max-w-full object-contain ${failedImage === image.id ? "hidden" : ""}`} onLoad={(event) => { setLoadedSize({ imageId: image.id, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }); setFailedImage(null) }} onError={() => setFailedImage(image.id)} />
                {failedImage === image.id && <p role="alert" className="px-4 text-sm text-red-600">图片加载失败</p>}
              </div>
              {creation && <div hidden={expanded} inert={expanded} className="w-full max-w-4xl shrink-0 pt-3"><GalleryCreationComposer key={creation.id} ownerId={image.ownerId} prompt={creation.prompt} onClose={dismissCreation} onNavigate={onClose} /></div>}
            </div>
            <aside hidden={expanded} inert={expanded} className={`flex min-h-0 min-w-0 flex-col border-t border-zinc-200 bg-white md:border-l md:border-t-0 sm:landscape:border-l sm:landscape:border-t-0 ${creation ? "hidden md:flex sm:landscape:flex" : ""}`}>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6">
                <h2 className="text-lg font-semibold text-zinc-950">图片作品</h2>
                <p className="mt-2 text-xs leading-5 text-zinc-500"><time dateTime={new Date(image.createdAtMs).toISOString()}>{new Date(image.createdAtMs).toLocaleString("zh-CN", { hour12: false })}</time></p>
                <GalleryPrompt key={image.id} prompt={prompt} onChange={(value) => setDraft({ imageId: image.id, prompt: value })} onCreate={create} />
                <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-zinc-100 pt-5 text-xs">
                  {[["生图服务", "HeraHaven"], ["图片尺寸", size ? `${size.width} × ${size.height}` : "未记录"], ["生成用时", formatImageDuration(image.durationMs) || "未记录"], ["存储", "当前浏览器"]].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-zinc-500">{label}</dt><dd className="mt-1.5 wrap-anywhere font-medium leading-5 text-zinc-800">{value}</dd></div>)}
                </dl>
              </div>
              <footer className="flex shrink-0 flex-col gap-3 border-t border-zinc-100 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-5">
                <div className="flex items-center justify-end gap-1">
                  {image.operationId ? <ShareCardButton key={image.id} target={{ kind: "image", operationId: image.operationId, title: "我的故事配图", introduction: "" }} image={image.image} className="mr-auto inline-flex h-11 items-center gap-1.5 rounded-xs px-2 text-xs text-neutral-600 hover:bg-neutral-100" /> : null}
                  <ImageAction label="对比作品"><button type="button" onClick={() => setComparing(true)} className={galleryIconClass} aria-label="对比作品"><Columns2 className="size-[18px]" /></button></ImageAction>
                  <ImageAction label="下载图片"><a href={image.image} download={image.filename} className={galleryIconClass} aria-label="下载图片"><Download className="size-[18px]" /></a></ImageAction>
                  <ImageAction label="删除图片"><button type="button" onClick={onDelete} className={`${galleryIconClass} hover:bg-red-50 hover:text-red-600`} aria-label="删除图片"><Trash2 className="size-[18px]" /></button></ImageAction>
                  <DropdownMenu modal={false}><ImageAction label="更多创作方式"><DropdownMenuTrigger asChild><button type="button" className={galleryIconClass} aria-label="更多创作方式"><MoreHorizontal className="size-[18px]" /></button></DropdownMenuTrigger></ImageAction><DropdownMenuContent side="top" align="end" className="w-60 rounded-xs bg-white" onKeyDown={(event) => event.stopPropagation()}>
                    <DropdownMenuItem disabled className="min-h-11 rounded-xs" title="HeraHaven 不支持参考图片"><WandSparkles className="size-4" />提示词与当前图片</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => create()} className="min-h-11 rounded-xs"><MessageSquareText className="size-4" />仅使用提示词</DropdownMenuItem>
                  </DropdownMenuContent></DropdownMenu>
                </div>
                <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => create()} className={galleryPrimaryClass}><WandSparkles className="size-4 shrink-0" />再次创作</button><ImageAction label="HeraHaven 不支持参考图片"><button type="button" aria-disabled="true" className={`${gallerySecondaryClass} cursor-not-allowed opacity-40`}><ImagePlus className="size-4 shrink-0" />用作参考图</button></ImageAction></div>
              </footer>
            </aside>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
    {comparing && <ImageComparisonDialog artwork={image} artworks={props.images} hasMore={props.hasMore} loadingMore={props.loadingMore} loadError={props.loadError} onLoadMore={props.onLoadMore} onClose={() => setComparing(false)} />}
  </>
}
