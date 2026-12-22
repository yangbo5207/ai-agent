"use client"

import { useEffect, useRef, useState, type PointerEvent } from "react"
import { ArrowLeftRight, Check, Columns2, GripVertical, LoaderCircle, SquareSplitHorizontal, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { ImageAction } from "./image-action"
import type { ConversationImage } from "./types"

type Mode = "side-by-side" | "split"
const toolClass = "inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-xs px-2 text-xs text-neutral-500 transition-colors hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"

type ComparisonProps = {
  artwork: ConversationImage
  artworks: ConversationImage[]
  onClose: () => void
  hasMore?: boolean
  loadingMore?: boolean
  loadError?: string
  onLoadMore?: () => Promise<void>
}

export function ImageComparisonDialog({ artwork, artworks, onClose, hasMore = false, loadingMore = false, loadError = "", onLoadMore }: ComparisonProps) {
  const [mode, setMode] = useState<Mode>("side-by-side")
  const [swapped, setSwapped] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const candidates = artworks.filter((item) => item.id !== artwork.id && item.image !== artwork.image)
  const selected = candidates.find((item) => item.id === selectedId) ?? candidates[0]
  const left = swapped && selected ? selected : artwork
  const right = swapped ? artwork : selected

  return <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
    <DialogContent showCloseButton={false} className="top-5 flex h-[calc(100dvh-2.5rem)] max-h-[calc(100dvh-2.5rem)] w-[calc(100%-2rem)] max-w-[1280px] translate-y-0 flex-col gap-0 overflow-hidden rounded-xs border border-neutral-200 bg-white p-0 sm:top-10 sm:h-[calc(100dvh-5rem)] sm:max-h-[calc(100dvh-5rem)] sm:max-w-[1280px]">
      <DialogDescription className="sr-only">比较两张作品的构图与细节</DialogDescription>
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-3 py-1">
        <DialogTitle className="text-sm font-semibold">作品对比</DialogTitle>
        <div className="flex shrink-0 items-center gap-1">
          <div role="group" aria-label="对比模式" className="flex gap-0.5">
            {([{ mode: "side-by-side", label: "并排", Icon: Columns2 }, { mode: "split", label: "分割线", Icon: SquareSplitHorizontal }] as const).map((option) => <button key={option.mode} type="button" onClick={() => setMode(option.mode)} aria-pressed={mode === option.mode} className={`${toolClass} ${mode === option.mode ? "bg-neutral-100 text-neutral-950" : ""}`}><option.Icon className="size-4" /><span>{option.label}</span></button>)}
          </div>
          <ImageAction label="交换 A / B"><button type="button" disabled={!selected} onClick={() => setSwapped((value) => !value)} className={toolClass} aria-label="交换 A / B"><ArrowLeftRight className="size-4" /></button></ImageAction>
          <ImageAction label="关闭对比"><button type="button" onClick={onClose} className={toolClass} aria-label="关闭对比"><X className="size-[18px]" /></button></ImageAction>
        </div>
      </header>
      <div className="min-h-0 flex-1">
        {right ? <ImageComparisonCanvas left={left} right={right} mode={mode} /> : <div role="status" className="flex h-full items-center justify-center px-5 text-center text-sm text-neutral-500">至少需要两张作品才能对比</div>}
      </div>
      {selected && <div className="grid shrink-0 grid-cols-2 gap-3 border-t border-neutral-200 px-4 py-2">
        {[left, right!].map((item, index) => <div key={index} className="min-w-0"><p className="truncate text-xs text-neutral-700" title={item.prompt}>{index === 0 ? "A" : "B"} · {item.prompt}</p><p className="mt-1 truncate text-[10px] text-neutral-500">HeraHaven · {item.width && item.height ? `${item.width} × ${item.height}` : "原始尺寸"}</p></div>)}
      </div>}
      <div className="shrink-0 border-t border-neutral-200 pb-[env(safe-area-inset-bottom)]">
        <div className="flex min-h-9 items-center justify-between px-4"><h3 className="text-xs font-medium text-neutral-500">选择对比作品</h3><span className="text-[10px] tabular-nums text-neutral-400">{candidates.length} 张</span></div>
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          {candidates.map((item) => <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setSwapped(false) }} aria-pressed={selected?.id === item.id} aria-label={`选择对比作品：${item.prompt}`} title={item.prompt} className={`relative h-[72px] w-[120px] shrink-0 overflow-hidden rounded-xs border-2 ${selected?.id === item.id ? "border-primary" : "border-transparent hover:border-neutral-300"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.image} alt="" className="size-full object-cover" loading="lazy" />
            {selected?.id === item.id && <span className="absolute bottom-1 right-1 rounded-xs bg-primary p-0.5 text-primary-foreground"><Check className="size-3" /></span>}
          </button>)}
          {hasMore && onLoadMore && <button type="button" disabled={loadingMore} onClick={() => void onLoadMore()} className="flex h-[72px] w-[120px] shrink-0 items-center justify-center gap-2 rounded-xs border border-neutral-200 px-2 text-xs text-neutral-500 hover:bg-neutral-50 disabled:opacity-40">{loadingMore && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" />}{loadingMore ? "正在读取" : loadError ? "重新读取" : "加载更多"}</button>}
        </div>
        {loadError && <p role="alert" className="px-4 pb-2 text-xs text-red-600">{loadError}</p>}
      </div>
    </DialogContent>
  </Dialog>
}

function ImageComparisonCanvas({ left, right, mode }: { left: ConversationImage; right: ConversationImage; mode: Mode }) {
  const [position, setPosition] = useState(50)
  const frameRef = useRef<HTMLDivElement>(null)
  const moveDivider = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = frameRef.current?.getBoundingClientRect()
    if (rect && rect.width > 0) setPosition(Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100)))
  }
  const releasePointer = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  if (mode === "side-by-side") return <div className="grid size-full min-h-0 grid-rows-2 gap-0.5 bg-neutral-200 sm:grid-cols-2 sm:grid-rows-1 landscape:grid-cols-2 landscape:grid-rows-1">
    {[left, right].map((item, index) => <div key={index} className="relative min-h-0 min-w-0 bg-neutral-50 p-3 sm:p-6"><ImageComparisonImage artwork={item} /><span className="pointer-events-none absolute left-3 top-3 rounded-xs bg-white/90 px-2 py-1 text-xs font-medium text-neutral-700">{index === 0 ? "A" : "B"}</span></div>)}
  </div>
  return <div ref={frameRef} className="relative size-full min-h-0 overflow-hidden bg-neutral-50">
    <div className="absolute inset-0 p-3 sm:p-6"><ImageComparisonImage artwork={right} /></div>
    <div className="absolute inset-0 bg-neutral-50 p-3 sm:p-6" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}><ImageComparisonImage artwork={left} /></div>
    <div className="pointer-events-none absolute inset-x-3 top-3 flex justify-between text-xs font-medium text-neutral-700"><span className="rounded-xs bg-white/90 px-2 py-1">A</span><span className="rounded-xs bg-white/90 px-2 py-1">B</span></div>
    <div className="pointer-events-none absolute inset-y-0 w-px bg-primary" style={{ left: `${position}%` }} />
    <button type="button" role="slider" aria-label="图片对比分割线" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(position)} aria-valuetext={`A ${Math.round(position)}%，B ${Math.round(100 - position)}%`}
      onPointerDown={(event) => { if (!event.isPrimary || event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); moveDivider(event) }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) moveDivider(event) }} onPointerUp={releasePointer} onPointerCancel={releasePointer}
      onKeyDown={(event) => {
        const changes: Record<string, number> = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -10, PageUp: 10 }
        if (event.key in changes) { event.preventDefault(); setPosition((value) => Math.max(0, Math.min(100, value + changes[event.key]!))) }
        if (event.key === "Home" || event.key === "End") { event.preventDefault(); setPosition(event.key === "Home" ? 0 : 100) }
      }} className="absolute top-1/2 z-10 flex h-14 w-11 -translate-y-1/2 touch-none cursor-ew-resize items-center justify-center rounded-xs border border-border bg-white text-primary shadow-sm focus-visible:outline-2 focus-visible:outline-ring" style={{ left: `clamp(0px, calc(${position}% - 22px), calc(100% - 44px))` }}><GripVertical className="size-5" /></button>
  </div>
}

function ImageComparisonImage({ artwork }: { artwork: ConversationImage }) {
  const [loaded, setLoaded] = useState<{ image: string; prompt: string } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    const probe = new Image()
    probe.onload = () => { void probe.decode().catch(() => undefined).then(() => { if (active) { setLoaded({ image: artwork.image, prompt: artwork.prompt }); setFailed(null) } }) }
    probe.onerror = () => { if (active) setFailed(artwork.image) }
    probe.src = artwork.image
    return () => { active = false; probe.onload = null; probe.onerror = null }
  }, [artwork.image, artwork.prompt])
  const loading = loaded?.image !== artwork.image && failed !== artwork.image
  return <div className="relative flex size-full min-h-0 items-center justify-center" aria-busy={loading}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {loaded && <img src={loaded.image} alt={loaded.prompt} className="max-h-full max-w-full object-contain" />}
    {loading && <span role="status" className="absolute inset-0 flex items-center justify-center"><LoaderCircle className="size-5 animate-spin text-neutral-400 motion-reduce:animate-none" /><span className="sr-only">正在加载图片</span></span>}
    {failed === artwork.image && <p role="alert" className="absolute inset-0 flex items-center justify-center bg-neutral-50 p-4 text-sm text-red-600">图片加载失败</p>}
  </div>
}
