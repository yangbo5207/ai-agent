"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react"
import type { AssistantRuntime } from "@assistant-ui/react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { ConversationKind } from "@repo/contracts"
import { markConversationRead } from "@/auth/conversation-workspace"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"

type ReadingPosition = { anchorId: string | null; offset: number; scrollTop: number; atBottom: boolean }
const memoryStorage = new Map<string, string>()

function storageKey(userId: string, kind: ConversationKind, targetId: string, field: "draft" | "reading") {
  return `web:conversation:${encodeURIComponent(userId)}:${kind}:${encodeURIComponent(targetId)}:${field}:v1`
}

function readStoredValue(key: string) {
  if (typeof window === "undefined") return null
  if (memoryStorage.has(key)) return memoryStorage.get(key) ?? null
  try { return window.localStorage.getItem(key) } catch { return null }
}

function writeStoredValue(key: string, value: string) {
  memoryStorage.set(key, value)
  try { window.localStorage.setItem(key, value) } catch { /* Private mode or a full disk must never block chat input. */ }
}

// Entry suggestions only fill an empty draft; returning users keep unsent text.
export function seedConversationDraft(userId: string, targetId: string, prompt: string) {
  const key = storageKey(userId, "agent", targetId, "draft")
  const existing = readStoredValue(key) ?? ""
  if (existing.trim()) return existing
  writeStoredValue(key, prompt)
  return prompt
}

function readPosition(key: string): ReadingPosition | null {
  try {
    const raw = readStoredValue(key)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<ReadingPosition>
    if ((typeof value.anchorId !== "string" && value.anchorId !== null) || typeof value.atBottom !== "boolean" || !Number.isFinite(value.offset) || !Number.isFinite(value.scrollTop)) return null
    return value as ReadingPosition
  } catch { return null }
}

export function useConversationDraft(runtime: AssistantRuntime, kind: ConversationKind, targetId: string) {
  const { profile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const key = storageKey(profile.id, kind, targetId, "draft")
  const queryKey = useMemo(() => ["conversation-draft", profile.id, kind, targetId] as const, [kind, profile.id, targetId])
  const draft = useQuery({ queryKey, queryFn: () => "", enabled: false, initialData: () => readStoredValue(key) ?? "" }).data
  const rememberedText = useRef(draft)

  useLayoutEffect(() => {
    // Set the remembered value before publishing composer changes. The runtime
    // also notifies subscribers when enabled/running state changes.
    rememberedText.current = draft
    if (runtime.thread.composer.getState().text !== draft) runtime.thread.composer.setText(draft)
  }, [draft, runtime])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const persist = () => {
      clearTimeout(timer)
      writeStoredValue(key, rememberedText.current)
    }
    const unsubscribe = runtime.thread.composer.subscribe(() => {
      const text = runtime.thread.composer.getState().text
      if (rememberedText.current === text) return
      rememberedText.current = text
      queryClient.setQueryData(queryKey, text)
      clearTimeout(timer)
      timer = setTimeout(persist, 250)
    })
    const onVisibility = () => { if (document.visibilityState === "hidden") persist() }
    window.addEventListener("pagehide", persist)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      unsubscribe()
      persist()
      window.removeEventListener("pagehide", persist)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [key, queryClient, queryKey, runtime])

  return useCallback((text: string, { onlyIfEmpty = true }: { onlyIfEmpty?: boolean } = {}) => {
    // A group request may fail after its view unmounts. Keep the recovered text
    // available after reopening, but never overwrite a newer draft. Read inside
    // the cache updater rather than from this possibly unmounted view's ref.
    let restored = false
    queryClient.setQueryData<string>(queryKey, (current) => {
      const existing = current ?? readStoredValue(key) ?? ""
      if (onlyIfEmpty && existing !== "") return existing
      restored = true
      writeStoredValue(key, text)
      return text
    })
    return restored
  }, [key, queryClient, queryKey])
}

type ReadingOptions = {
  kind: ConversationKind
  targetId: string
  viewportRef: RefObject<HTMLDivElement | null>
  messageIds: readonly string[]
  incomingIds: ReadonlySet<string>
  isReady: boolean
  isBusy: boolean
  isLoadingHistory: boolean
  hasOlderMessages: boolean
  historyError: string | null
  loadOlderMessages: () => Promise<void>
}

export function useConversationReading(options: ReadingOptions) {
  const { profile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const key = storageKey(profile.id, options.kind, options.targetId, "reading")
  const [savedPosition] = useState(() => readPosition(key))
  const [isRestoringReading, setIsRestoringReading] = useState(true)
  const restoringRef = useRef(true)
  const propsRef = useRef(options)
  propsRef.current = options
  const scheduleRef = useRef<() => void>(() => {})
  const readRequestRef = useRef<{ pending: boolean; lastId: string | null; retryAt: number }>({ pending: false, lastId: null, retryAt: 0 })

  useEffect(() => {
    if (!restoringRef.current || !options.isReady || options.isBusy || options.isLoadingHistory) return
    if (savedPosition && !savedPosition.atBottom && savedPosition.anchorId && !options.messageIds.includes(savedPosition.anchorId) && options.hasOlderMessages) {
      // Keep the original anchor on a network failure. The user can retry the
      // existing history request or explicitly choose the latest messages.
      if (!options.historyError) void options.loadOlderMessages()
    }
  }, [options.hasOlderMessages, options.historyError, options.isBusy, options.isLoadingHistory, options.isReady, options.loadOlderMessages, options.messageIds, savedPosition])

  useLayoutEffect(() => {
    if (!restoringRef.current || !options.isReady || options.isLoadingHistory) return
    if (savedPosition && !savedPosition.atBottom && savedPosition.anchorId && !options.messageIds.includes(savedPosition.anchorId) && options.hasOlderMessages) return
    const viewport = options.viewportRef.current
    if (!viewport) return
    let observer: MutationObserver | undefined
    let resizeObserver: ResizeObserver | undefined

    const restore = () => {
      if (!restoringRef.current || !viewport.clientHeight) return
      const elements = Array.from(viewport.querySelectorAll<HTMLElement>("[data-message-id]"))
      const renderedIds = new Set(elements.map((element) => element.dataset.messageId))
      // Cached messages can be positioned before the first paint. An external
      // store publishes later; wait for its DOM instead of painting at the top.
      if (!options.messageIds.every((id) => renderedIds.has(id))) return
      const anchor = savedPosition?.anchorId ? elements.find((element) => element.dataset.messageId === savedPosition.anchorId) : undefined
      if (savedPosition && !savedPosition.atBottom && savedPosition.anchorId && options.messageIds.includes(savedPosition.anchorId) && !anchor) return
      if (!savedPosition || savedPosition.atBottom) viewport.scrollTop = viewport.scrollHeight
      else if (anchor) viewport.scrollTop += anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top - savedPosition.offset
      else viewport.scrollTop = savedPosition.scrollTop
      restoringRef.current = false
      observer?.disconnect()
      resizeObserver?.disconnect()
      setIsRestoringReading(false)
      scheduleRef.current()
    }

    restore()
    if (!restoringRef.current) return
    observer = new MutationObserver(restore)
    observer.observe(viewport, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-message-id"] })
    resizeObserver = new ResizeObserver(restore)
    resizeObserver.observe(viewport)
    return () => {
      observer?.disconnect()
      resizeObserver?.disconnect()
    }
  }, [options.hasOlderMessages, options.isBusy, options.isLoadingHistory, options.isReady, options.messageIds, options.viewportRef, savedPosition])

  useLayoutEffect(() => {
    const viewport = options.viewportRef.current
    if (!viewport) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let disposed = false

    const visibleElements = () => {
      const bounds = viewport.getBoundingClientRect()
      const validIds = new Set(propsRef.current.messageIds)
      return Array.from(viewport.querySelectorAll<HTMLElement>("[data-message-id]"))
        .filter((element) => validIds.has(element.dataset.messageId ?? ""))
        .filter((element) => {
          const rect = element.getBoundingClientRect()
          return rect.height > 0 && rect.bottom > bounds.top && rect.top < bounds.bottom
        })
    }

    const persistPosition = () => {
      if (restoringRef.current || !propsRef.current.isReady || propsRef.current.isLoadingHistory || !viewport.clientHeight) return
      const anchor = visibleElements()[0]
      const position: ReadingPosition = {
        anchorId: anchor?.dataset.messageId ?? null,
        offset: anchor ? anchor.getBoundingClientRect().top - viewport.getBoundingClientRect().top : 0,
        scrollTop: viewport.scrollTop,
        atBottom: viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 48,
      }
      writeStoredValue(key, JSON.stringify(position))
    }

    const markVisibleRead = () => {
      const current = propsRef.current
      const request = readRequestRef.current
      if (disposed || restoringRef.current || !current.isReady || current.isBusy || current.isLoadingHistory || document.visibilityState !== "visible" || viewport.closest('[aria-hidden="true"], [inert]') || !viewport.clientHeight || request.pending || Date.now() < request.retryAt) return
      const bounds = viewport.getBoundingClientRect()
      const atBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 48
      const visibleIds = new Set(visibleElements().filter((element) => {
        const rect = element.getBoundingClientRect()
        return Math.min(bounds.bottom, rect.bottom) - Math.max(bounds.top, rect.top) >= Math.min(48, rect.height / 2)
      }).map((element) => element.dataset.messageId))
      const candidate = [...current.messageIds].reverse().find((id) => current.incomingIds.has(id) && (atBottom || visibleIds.has(id)))
      if (!candidate || (request.lastId && current.messageIds.indexOf(candidate) <= current.messageIds.indexOf(request.lastId))) return
      request.pending = true
      void markConversationRead(current.kind, current.targetId, candidate).then(() => {
        request.lastId = candidate
        request.retryAt = 0
        void queryClient.invalidateQueries({ queryKey: ["conversation-states", profile.id] })
      }).catch(() => {
        // Read receipts are best-effort. A failed endpoint must not turn each
        // scroll or streaming token into another request.
        request.retryAt = Date.now() + 30_000
      }).finally(() => {
        request.pending = false
        if (!disposed) schedule()
      })
    }

    const schedule = () => {
      if (disposed || timer) return
      timer = setTimeout(() => {
        timer = undefined
        persistPosition()
        markVisibleRead()
      }, 350)
    }
    scheduleRef.current = schedule
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearTimeout(timer)
        timer = undefined
        persistPosition()
      } else schedule()
    }
    const observer = new MutationObserver(schedule)
    observer.observe(viewport, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-message-id"] })
    const resizeObserver = new ResizeObserver(schedule)
    resizeObserver.observe(viewport)
    viewport.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("pagehide", persistPosition)
    document.addEventListener("visibilitychange", onVisibility)
    document.addEventListener("focusin", schedule)
    return () => {
      disposed = true
      clearTimeout(timer)
      persistPosition()
      observer.disconnect()
      resizeObserver.disconnect()
      viewport.removeEventListener("scroll", schedule)
      window.removeEventListener("pagehide", persistPosition)
      document.removeEventListener("visibilitychange", onVisibility)
      document.removeEventListener("focusin", schedule)
      scheduleRef.current = () => {}
    }
  }, [key, options.viewportRef, profile.id, queryClient])

  useEffect(() => { scheduleRef.current() }, [isRestoringReading, options.incomingIds, options.isBusy, options.isLoadingHistory, options.isReady, options.messageIds])

  const skipReadingRestore = useCallback(() => {
    restoringRef.current = false
    const viewport = options.viewportRef.current
    if (viewport) viewport.scrollTop = viewport.scrollHeight
    setIsRestoringReading(false)
    scheduleRef.current()
  }, [options.viewportRef])

  return { isRestoringReading, skipReadingRestore }
}
