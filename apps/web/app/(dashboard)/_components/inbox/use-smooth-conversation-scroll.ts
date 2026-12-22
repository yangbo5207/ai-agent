"use client"

import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from "react"
import { useAuiEvent } from "@assistant-ui/react"
import { useStickToBottom } from "use-stick-to-bottom"

const motionQuery = "(prefers-reduced-motion: reduce)"
function subscribeMotion(listener: () => void) {
  const query = window.matchMedia(motionQuery)
  query.addEventListener("change", listener)
  return () => query.removeEventListener("change", listener)
}
const prefersReducedMotion = () => window.matchMedia(motionQuery).matches
const serverReducedMotion = () => true

export function useSmoothConversationScroll(viewportRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  const reducedMotion = useSyncExternalStore(subscribeMotion, prefersReducedMotion, serverReducedMotion)
  const animation = reducedMotion ? "instant" : "smooth"
  const animationRef = useRef<"instant" | "smooth">(animation)
  animationRef.current = animation
  const { scrollRef, contentRef, scrollToBottom, stopScroll, isAtBottom, state } = useStickToBottom({
    initial: false,
    resize: animation,
  })

  const setViewportRef = useCallback((node: HTMLDivElement | null) => {
    viewportRef.current = node
    scrollRef(node)
  }, [scrollRef, viewportRef])

  // History insertion and reading-position restoration own the scroll position
  // while paused. Disconnect resize following so it cannot undo their anchors.
  const setContentRef = useCallback((node: HTMLDivElement | null) => {
    contentRef(enabled ? node : null)
  }, [contentRef, enabled])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!enabled || !viewport) { stopScroll(); return }
    if (viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 4) {
      void scrollToBottom({ animation: "instant" })
    } else stopScroll()

    // A growing composer or mobile keyboard resizes the viewport without
    // necessarily resizing a long message list. Preserve the same follow intent.
    const observer = new ResizeObserver(() => {
      if (state.isAtBottom) void scrollToBottom({ animation: animationRef.current, preserveScrollPosition: true, wait: true })
    })
    observer.observe(viewport)
    return () => { observer.disconnect(); stopScroll() }
  }, [enabled, scrollToBottom, state, stopScroll, viewportRef])

  const followLatest = useCallback(() => {
    if (enabled) void scrollToBottom({ animation: animationRef.current })
  }, [enabled, scrollToBottom])

  const stopFollowing = useCallback(() => {
    const viewport = viewportRef.current
    // Streaming resizes can mask a scroll event, so user intent must cancel
    // following immediately, including touch and keyboard navigation.
    if (viewport && viewport.scrollHeight > viewport.clientHeight) stopScroll()
  }, [stopScroll, viewportRef])

  // Explicitly sending starts a new follow session; later streamed content is
  // handled by the library's resize animation, which pauses when the user scrolls up.
  useAuiEvent("thread.runStart", followLatest)

  return { setViewportRef, setContentRef, followLatest, stopFollowing, isAtBottom, enabled }
}
