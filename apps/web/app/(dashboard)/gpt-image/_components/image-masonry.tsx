"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ImageOff } from "lucide-react"
import type { ConversationImage, ImagePreview } from "./types"

const gap = 2

export type ImageDimensions = {
  source: string
  width: number
  height: number
  failed: boolean
}

type MasonryItem = {
  value: ConversationImage
  dimensions: ImageDimensions
}

type Props = {
  images: ConversationImage[]
  onPreview: (value: ImagePreview) => void
  variant?: "recent" | "gallery"
  renderItem?: (image: ConversationImage, dimensions: ImageDimensions) => ReactNode
}

function distributeImages(images: ConversationImage[], dimensions: ReadonlyMap<string, ImageDimensions>, columnCount: number, columnWidth: number) {
  const columns = Array.from({ length: columnCount }, () => [] as MasonryItem[])
  const heights = Array.from({ length: columnCount }, () => 0)
  if (columnWidth <= 0) return columns

  for (const value of images) {
    const size = dimensions.get(value.id)
    // Keep a loaded prefix so late image loads cannot shift earlier placements.
    if (!size || size.source !== value.image) break

    let shortest = 0
    for (let index = 1; index < columnCount; index += 1) {
      if (heights[index]! < heights[shortest]!) shortest = index
    }
    columns[shortest]!.push({ value, dimensions: size })
    heights[shortest] = heights[shortest]! + columnWidth * size.height / size.width + gap
  }

  return columns
}

export function ImageMasonry({ images, onPreview, variant = "recent", renderItem }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const dimensionsCache = useRef(new Map<string, ImageDimensions>())
  const [dimensions, setDimensions] = useState<ReadonlyMap<string, ImageDimensions>>(() => new Map())
  const [layout, setLayout] = useState({ width: 0, columnCount: 5 })

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return
    const medium = window.matchMedia("(min-width: 40rem)")
    const large = window.matchMedia("(min-width: 64rem)")
    const extraLarge = window.matchMedia("(min-width: 80rem)")
    const measure = () => {
      const width = container.getBoundingClientRect().width
      const columnCount = extraLarge.matches ? 5 : large.matches ? (variant === "gallery" ? 4 : 5) : medium.matches ? 3 : 2
      setLayout((current) => current.width === width && current.columnCount === columnCount ? current : { width, columnCount })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    medium.addEventListener("change", measure)
    large.addEventListener("change", measure)
    extraLarge.addEventListener("change", measure)
    measure()

    return () => {
      observer.disconnect()
      medium.removeEventListener("change", measure)
      large.removeEventListener("change", measure)
      extraLarge.removeEventListener("change", measure)
    }
  }, [variant])

  useEffect(() => {
    let active = true
    const loaders: HTMLImageElement[] = []
    const currentIds = new Set(images.map((item) => item.id))
    let pruned = false
    for (const id of dimensionsCache.current.keys()) {
      if (!currentIds.has(id)) {
        dimensionsCache.current.delete(id)
        pruned = true
      }
    }
    if (pruned) setDimensions(new Map(dimensionsCache.current))

    for (const item of images) {
      if (dimensionsCache.current.get(item.id)?.source === item.image) continue
      const loader = new window.Image()
      const finish = (failed: boolean) => {
        if (!active) return
        const valid = !failed && loader.naturalWidth > 0 && loader.naturalHeight > 0
        dimensionsCache.current.set(item.id, {
          source: item.image,
          width: valid ? loader.naturalWidth : 1,
          height: valid ? loader.naturalHeight : 1,
          failed: !valid,
        })
        setDimensions(new Map(dimensionsCache.current))
      }
      loader.onload = () => finish(false)
      loader.onerror = () => finish(true)
      loaders.push(loader)
      loader.src = item.image
    }

    return () => {
      active = false
      for (const loader of loaders) {
        loader.onload = null
        loader.onerror = null
      }
    }
  }, [images])

  const columnWidth = Math.max(0, (layout.width - gap * (layout.columnCount - 1)) / layout.columnCount)
  const columns = useMemo(() => distributeImages(images, dimensions, layout.columnCount, columnWidth), [images, dimensions, layout.columnCount, columnWidth])

  return (
    <div ref={containerRef} className="grid items-start gap-[2px]" style={{ gridTemplateColumns: `repeat(${layout.columnCount}, minmax(0, 1fr))` }}>
      {columns.map((items, index) => (
        <div key={index} className="flex min-w-0 flex-col gap-[2px]">
          {items.map(({ value, dimensions: size }) => (
            renderItem ? <div key={value.id} className="min-w-0">{renderItem(value, size)}</div> : <button key={value.id} type="button" disabled={size.failed} onClick={() => onPreview(value)} aria-label={size.failed ? "图片加载失败" : `预览：${value.prompt}`} className="group block w-full overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-neutral-900">
              {size.failed ? <span className="flex aspect-square items-center justify-center bg-neutral-100 text-neutral-400"><ImageOff className="size-5" /></span> : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={value.image} alt={value.prompt} width={size.width} height={size.height} className="block h-auto w-full object-contain motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out motion-safe:group-hover:scale-[1.04] motion-safe:group-focus-visible:scale-[1.04]" loading="lazy" />
              )}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
