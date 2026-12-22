"use client"

import { Check, Download, ImageOff } from "lucide-react"
import type { HeraHavenImageArtwork } from "@/auth/local-herahaven-image-history"
import { ImageAction } from "../image-action"
import type { ImageDimensions } from "../image-masonry"

export function GalleryCard({ image, dimensions, managing, selected, onOpen, onToggle }: {
  image: HeraHavenImageArtwork
  dimensions: ImageDimensions
  managing: boolean
  selected: boolean
  onOpen: () => void
  onToggle: () => void
}) {
  const date = new Date(image.createdAtMs).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" })
  return <article className="group relative overflow-hidden rounded-none bg-zinc-100 shadow-none sm:rounded-xs sm:shadow-xs sm:shadow-zinc-950/5">
    <button type="button" onClick={managing ? onToggle : onOpen} className={`block w-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring ${managing ? "cursor-pointer" : "cursor-zoom-in"}`} aria-label={`${managing ? selected ? "取消选择" : "选择" : "预览"}图片：${image.prompt.slice(0, 80)}`} aria-pressed={managing ? selected : undefined}>
      {dimensions.failed ? <span className="flex aspect-square items-center justify-center text-zinc-400"><ImageOff className="size-6" /></span> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.image} alt={image.prompt} width={dimensions.width} height={dimensions.height} loading="lazy" decoding="async" className="block h-auto w-full transition-[filter,transform] duration-200 group-hover:brightness-95 motion-safe:group-hover:scale-[1.04] motion-reduce:transition-none" />
      )}
    </button>
    {!dimensions.failed && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 min-h-40 text-white opacity-100 transition-opacity duration-200 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" style={{ backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.01) 18%, rgba(0,0,0,0.04) 32%, rgba(0,0,0,0.1) 46%, rgba(0,0,0,0.2) 60%, rgba(0,0,0,0.34) 73%, rgba(0,0,0,0.51) 86%, rgba(0,0,0,0.72) 100%)" }}>
      <span className="absolute inset-x-0 bottom-0 px-3 pb-2.5"><span className="block truncate text-xs leading-5">{image.prompt}</span><span className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-zinc-300"><span>{date}</span><span>HeraHaven</span><span>{dimensions.width} × {dimensions.height}</span></span></span>
    </span>}
    {selected && <span className="pointer-events-none absolute inset-0 z-10 ring-1 ring-inset ring-white/95" aria-hidden="true"><span className="absolute inset-0.5 ring-1 ring-inset ring-ring/80" /></span>}
    {managing ? <button type="button" onClick={onToggle} aria-label={selected ? "取消选择图片" : "选择图片"} aria-pressed={selected} className={`absolute right-2 top-2 z-20 flex h-8 cursor-pointer items-center justify-center overflow-hidden rounded-xs border shadow-sm backdrop-blur-md transition-[width,background-color] duration-200 ${selected ? "w-19 border-white/90 bg-white/95 text-zinc-950" : "w-8 border-white/70 bg-zinc-950/35 text-white hover:bg-zinc-950/55"}`}>
      {selected ? <span className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium"><span className="flex size-4 items-center justify-center rounded-xs bg-primary text-primary-foreground"><Check className="size-[11px]" strokeWidth={2.8} /></span>已选择</span> : <span className="size-3.5 rounded-xs border border-white/85 bg-white/5" />}
    </button> : <ImageAction label="下载图片"><a href={image.image} download={image.filename} aria-label="下载图片" className="absolute right-2 top-2 z-20 flex size-8 items-center justify-center rounded-xs bg-zinc-950/70 text-white opacity-100 shadow-sm backdrop-blur-sm transition-[opacity,background-color,transform] duration-200 hover:bg-zinc-950 sm:translate-y-1 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100 sm:group-focus-within:translate-y-0 sm:group-focus-within:opacity-100"><Download className="size-3.5" /></a></ImageAction>}
  </article>
}
