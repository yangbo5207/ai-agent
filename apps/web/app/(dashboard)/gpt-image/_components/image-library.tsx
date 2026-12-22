"use client"

import { useMemo } from "react"
import type { HeraHavenImageArtwork } from "@/auth/local-herahaven-image-history"
import type { ImagePreview } from "./types"
import { ImageMasonry } from "./image-masonry"

type LibraryProps = {
  images: HeraHavenImageArtwork[]
  onPreview: (value: ImagePreview) => void
}

export function RecentImages({ images: artworks, onPreview }: LibraryProps) {
  const images = useMemo(() => [...artworks]
    .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id)), [artworks])
  if (!images.length) return null

  return (
    <section aria-label="最近创作" className="-mx-2 mt-11 pb-8 sm:-mx-4">
      <ImageMasonry images={images} onPreview={onPreview} />
    </section>
  )
}
