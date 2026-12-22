"use client"

import Link from "next/link"
import { useEffect, useRef, useState, type RefObject } from "react"
import { AlertCircle, ImagePlus, Images, LoaderCircle, RefreshCw } from "lucide-react"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { DashboardShell } from "../../../_components/dashboard-shell"
import { ImageMasonry } from "../image-masonry"
import { GalleryCard } from "./gallery-card"
import { GalleryDeleteDialog, GalleryHeader, GallerySelectionBar } from "./gallery-controls"
import { GalleryPreview } from "./gallery-preview"
import { useImageGallery } from "./use-image-gallery"

export function ImageGalleryWorkspace() {
  const { profile } = useWebDashboardContext()
  return <DashboardShell title="图集" hideHeader appearance="companion" preserveContentTheme><TooltipProvider delayDuration={150}><GalleryWorkspace key={profile.id} ownerId={profile.id} /></TooltipProvider></DashboardShell>
}

function GalleryWorkspace({ ownerId }: { ownerId: string }) {
  const gallery = useImageGallery(ownerId)
  const [managing, setManaging] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null)
  const [deleteIds, setDeleteIds] = useState<string[]>([])
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState("")
  const deletePending = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const selectedSet = new Set(selectedIds)
  const allSelected = gallery.images.length > 0 && gallery.images.every((image) => selectedSet.has(image.id))
  const selectedImageIndex = gallery.images.findIndex((image) => image.id === selectedImageId)
  const selectedImage = gallery.images[selectedImageIndex]
  const cancelMode = () => { setSelectedIds([]); setManaging(false) }
  const toggleSelection = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const requestDelete = (ids: string[]) => { setDeleteError(""); setDeleteIds([...ids]) }
  async function confirmDelete() {
    if (deletePending.current || !deleteIds.length) return
    deletePending.current = true
    setDeleting(true)
    setDeleteError("")
    try {
      await gallery.removeImages(deleteIds)
      if (selectedImageId && deleteIds.includes(selectedImageId)) setSelectedImageId(null)
      setDeleteIds([])
      cancelMode()
    } catch (reason) { setDeleteError(reason instanceof Error ? reason.message : "本地图片删除失败。") }
    finally { deletePending.current = false; setDeleting(false) }
  }
  function movePreview(offset: number) {
    if (selectedImageIndex < 0 || gallery.images.length < 2) return
    const index = (selectedImageIndex + offset + gallery.images.length) % gallery.images.length
    setSelectedImageId(gallery.images[index]?.id ?? null)
  }
  return <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto bg-white text-zinc-950">
    <div className={`w-full px-0 py-4 sm:px-6 sm:py-6 lg:px-10 ${managing ? "pb-24 sm:pb-24" : ""}`}>
      <div className="px-4 sm:px-0"><GalleryHeader managing={managing} total={gallery.total} storageBytes={gallery.storageBytes} loading={gallery.status === "loading"} onManage={() => { setSelectedIds([]); setManaging(true) }} onCancel={cancelMode} /></div>
      {gallery.status === "loading" && <GallerySkeleton />}
      {gallery.status === "error" && <section className="flex min-h-96 flex-col items-center justify-center bg-red-50/35 px-6 text-center"><AlertCircle className="size-7 text-red-500" /><h2 className="mt-4 text-sm font-semibold">无法读取本地图集</h2><p className="mt-1.5 max-w-md text-xs leading-5 text-zinc-500">{gallery.error}</p><button type="button" onClick={() => void gallery.reload()} className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xs border border-zinc-200 bg-white px-3 text-sm hover:bg-zinc-50"><RefreshCw className="size-3.5" />重新读取</button></section>}
      {gallery.status === "ready" && !gallery.images.length && <section className="flex min-h-96 flex-col items-center justify-center bg-zinc-50/45 px-6 text-center"><Images className="size-7 text-zinc-400" /><h2 className="mt-4 text-sm font-semibold">图集还是空的</h2><Link href="/gpt-image" className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xs bg-primary px-3 text-sm text-primary-foreground"><ImagePlus className="size-[15px]" />生成第一张图片</Link></section>}
      {gallery.status === "ready" && gallery.images.length > 0 && <>
        <section aria-label="历史生成图片"><ImageMasonry images={gallery.images} variant="gallery" onPreview={(value) => { const image = gallery.images.find((item) => item.image === value.image); if (image) setSelectedImageId(image.id) }} renderItem={(image, dimensions) => <GalleryCard image={image} dimensions={dimensions} managing={managing} selected={selectedSet.has(image.id)} onOpen={() => setSelectedImageId(image.id)} onToggle={() => toggleSelection(image.id)} />} /></section>
        {gallery.error ? <button type="button" onClick={() => void gallery.loadMore()} className="mx-auto mt-6 flex h-9 items-center rounded-xs border border-zinc-200 px-3 text-xs text-red-600 hover:bg-zinc-50">继续读取失败，点击重试</button> : gallery.hasMore && <GalleryLoadMore loading={gallery.loadingMore} scrollRef={scrollRef} onLoadMore={gallery.loadMore} />}
      </>}
    </div>
    {managing && <GallerySelectionBar count={selectedIds.length} allSelected={allSelected} onCancel={cancelMode} onToggleAll={() => setSelectedIds(allSelected ? [] : gallery.images.map((image) => image.id))} onDelete={() => requestDelete(selectedIds)} />}
    {selectedImage && <GalleryPreview image={selectedImage} images={gallery.images} position={selectedImageIndex + 1} total={gallery.images.length} hasMore={gallery.hasMore} loadingMore={gallery.loadingMore} loadError={gallery.error} onLoadMore={gallery.loadMore} onClose={() => setSelectedImageId(null)} onDelete={() => requestDelete([selectedImage.id])} onPrevious={() => movePreview(-1)} onNext={() => movePreview(1)} />}
    <GalleryDeleteDialog count={deleteIds.length} deleting={deleting} error={deleteError} onCancel={() => { if (!deleting) { setDeleteIds([]); setDeleteError("") } }} onConfirm={() => void confirmDelete()} />
  </div>
}

function GallerySkeleton() {
  const ratios = ["aspect-square", "aspect-[3/4]", "aspect-[4/3]", "aspect-[9/16]", "aspect-square", "aspect-[4/3]", "aspect-[3/4]", "aspect-square", "aspect-[9/16]", "aspect-[4/3]"]
  return <div role="status" className="columns-2 gap-0.5 sm:columns-3 lg:columns-4 xl:columns-5"><span className="sr-only">正在读取图集</span>{ratios.map((ratio, index) => <div key={index} className={`mb-0.5 break-inside-avoid rounded-none bg-zinc-100 motion-safe:animate-pulse sm:rounded-xs ${ratio}`} />)}</div>
}

function GalleryLoadMore({ loading, scrollRef, onLoadMore }: { loading: boolean; scrollRef: RefObject<HTMLDivElement | null>; onLoadMore: () => Promise<void> }) {
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = sentinel.current
    if (!element || loading) return
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) void onLoadMore() }, { root: scrollRef.current, rootMargin: "320px" })
    observer.observe(element)
    return () => observer.disconnect()
  }, [loading, scrollRef, onLoadMore])
  return <div ref={sentinel} className="flex min-h-20 items-center justify-center"><button type="button" disabled={loading} onClick={() => void onLoadMore()} className="inline-flex h-9 items-center gap-2 rounded-xs px-3 text-xs text-zinc-500 hover:bg-zinc-50 disabled:opacity-50">{loading && <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" />}{loading ? "正在读取" : "加载更多"}</button></div>
}
