"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { AssistantRuntimeProvider, ThreadPrimitive, useLocalRuntime, type ChatModelAdapter } from "@assistant-ui/react"
import { X } from "lucide-react"
import { writeHeraHavenImageDraft } from "@/auth/herahaven-image-draft"
import { useBillingAction } from "@/components/billing/use-billing-action"
import { ImageComposer } from "../image-composer"
import { ImageAction } from "../image-action"
import { galleryIconClass } from "./gallery-controls"

export function GalleryCreationComposer({ ownerId, prompt, onClose, onNavigate }: { ownerId: string; prompt: string; onClose: () => void; onNavigate: () => void }) {
  const router = useRouter()
  const billing = useBillingAction({ scene: "image_generation", credentialSource: "platform" })
  const [error, setError] = useState("")
  const container = useRef<HTMLDivElement>(null)
  const mounted = useRef(false)
  const adapter: ChatModelAdapter = {
    async run({ messages, abortSignal }) {
      const latest = [...messages].reverse().find((message) => message.role === "user")
      const draft = latest?.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim() ?? ""
      try {
        abortSignal.throwIfAborted()
        if (!mounted.current) return { content: [] }
        setError("")
        if (!await billing.ensureReady()) throw new Error("暂时无法开始创作，请查看下方费用与余额提示。")
        abortSignal.throwIfAborted()
        if (!mounted.current) return { content: [] }
        writeHeraHavenImageDraft(ownerId, draft)
        router.push("/gpt-image")
        onNavigate()
        return { content: [] }
      } catch (reason) {
        if (mounted.current && !abortSignal.aborted) {
          setError(reason instanceof Error ? reason.message : "无法开始创作，请稍后重试。")
          runtime.thread.composer.setText(draft)
        }
        throw reason
      }
    },
  }
  const runtime = useLocalRuntime(adapter)
  useEffect(() => {
    mounted.current = true
    let initialized = false
    let frame: number | undefined
    const initialize = () => {
      if (initialized || runtime.thread.getState().isLoading) return
      initialized = true
      runtime.thread.composer.setText(prompt)
      if (!matchMedia("(pointer: coarse)").matches) frame = requestAnimationFrame(() => container.current?.querySelector("textarea")?.focus({ preventScroll: true }))
    }
    const unsubscribe = runtime.thread.subscribe(initialize)
    initialize()
    return () => { mounted.current = false; unsubscribe(); if (frame !== undefined) cancelAnimationFrame(frame) }
  }, [runtime, prompt])
  return <AssistantRuntimeProvider runtime={runtime}>
    <ThreadPrimitive.Root ref={container} className="min-w-0">
      <div className="mb-2 flex h-11 items-center justify-between gap-3"><h2 className="text-sm font-medium text-zinc-700">再次创作</h2><ImageAction label="收起创作输入框"><button type="button" onClick={onClose} className={galleryIconClass} aria-label="收起创作输入框"><X className="size-[17px]" /></button></ImageAction></div>
      {error && <p role="alert" className="mb-2 text-xs leading-5 text-red-600">{error}</p>}
      <ImageComposer billing={billing} compact />
    </ThreadPrimitive.Root>
  </AssistantRuntimeProvider>
}
