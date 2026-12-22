"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { deleteHeraHavenGalleryImages, loadHeraHavenGalleryPage, loadHeraHavenGalleryStorageBytes, type HeraHavenGalleryCursor, type HeraHavenImageArtwork } from "@/auth/local-herahaven-image-history"

export function useImageGallery(ownerId: string) {
  const [images, setImages] = useState<HeraHavenImageArtwork[]>([])
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading")
  const [error, setError] = useState("")
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [storageBytes, setStorageBytes] = useState<number | null>(null)
  const [total, setTotal] = useState(0)
  const active = useRef(false)
  const requestId = useRef(0)
  const cursor = useRef<HeraHavenGalleryCursor | undefined>(undefined)
  const moreRequest = useRef<number | null>(null)

  const reload = useCallback(async () => {
    const ticket = ++requestId.current
    moreRequest.current = null
    setStatus("loading")
    setError("")
    setLoadingMore(false)
    setStorageBytes(null)
    setImages([])
    setHasMore(false)
    try {
      const [page, bytes] = await Promise.all([loadHeraHavenGalleryPage(ownerId), loadHeraHavenGalleryStorageBytes(ownerId).catch(() => null)])
      if (!active.current || ticket !== requestId.current) return
      cursor.current = page.cursor
      setImages(page.images)
      setHasMore(page.hasMore)
      setStorageBytes(bytes)
      setTotal(page.total)
      setStatus("ready")
    } catch (reason) {
      if (!active.current || ticket !== requestId.current) return
      setError(reason instanceof Error ? reason.message : "无法读取本地图集。")
      setStatus("error")
    }
  }, [ownerId])

  const loadMore = useCallback(async () => {
    if (!active.current || moreRequest.current !== null || !hasMore || !cursor.current) return
    const ticket = requestId.current
    moreRequest.current = ticket
    setLoadingMore(true)
    setError("")
    try {
      const page = await loadHeraHavenGalleryPage(ownerId, cursor.current)
      if (!active.current || ticket !== requestId.current) return
      cursor.current = page.cursor
      setImages((current) => [...new Map([...current, ...page.images].map((image) => [image.id, image])).values()])
      setHasMore(page.hasMore)
      setTotal(page.total)
    } catch (reason) {
      if (active.current && ticket === requestId.current) setError(reason instanceof Error ? reason.message : "无法继续读取图集。")
    } finally {
      if (moreRequest.current === ticket) {
        moreRequest.current = null
        if (active.current && ticket === requestId.current) setLoadingMore(false)
      }
    }
  }, [ownerId, hasMore])

  const removeImages = useCallback(async (ids: readonly string[]) => {
    await deleteHeraHavenGalleryImages(ownerId, ids)
    if (active.current) await reload()
  }, [ownerId, reload])

  useEffect(() => {
    active.current = true
    void reload()
    return () => { active.current = false; requestId.current++; moreRequest.current = null }
  }, [reload])

  return { images, status, error, hasMore, loadingMore, storageBytes, total, reload, loadMore, removeImages }
}
