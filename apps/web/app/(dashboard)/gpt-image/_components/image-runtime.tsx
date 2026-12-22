"use client"

import { useEffect, useRef, useState } from "react"
import {
  AssistantRuntimeProvider,
  ThreadPrimitive,
  useAuiState,
  useLocalRuntime,
  type ChatModelAdapter,
} from "@assistant-ui/react"
import type { HeraHavenImageArtwork, HeraHavenImageConversation } from "@/auth/local-herahaven-image-history"
import { generateHeraHavenImage } from "@/auth/herahaven-image-generation"
import type { HeraHavenImageDraft } from "@/auth/herahaven-image-draft"
import { useBillingAction, type BillingAction } from "@/components/billing/use-billing-action"
import { ImageComposer } from "./image-composer"
import { ImageAssistantMessage, ImageUserEditComposer, ImageUserMessage } from "./image-message"
import { RecentImages } from "./image-library"
import type { ImagePreview } from "./types"
import { ImageThreadWorkspace } from "./image-thread-workspace"
import { ImageInspiration } from "./image-inspiration"

type Props = {
  conversation: HeraHavenImageConversation
  draft?: HeraHavenImageDraft
  artworks: HeraHavenImageArtwork[]
  onSaveConversation: (conversation: HeraHavenImageConversation) => void
  onBusyChange: (busy: boolean) => void
  onDraftChange: (hasDraft: boolean) => void
  onPreview: (preview: ImagePreview) => void
}

const createImageAdapter = (ensureReady: () => Promise<boolean>, restorePrompt: (prompt: string) => void): ChatModelAdapter => ({
  async *run({ messages, abortSignal }) {
    const userMessage = [...messages].reverse().find((message) => message.role === "user")
    const prompt = userMessage?.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim()
    if (!prompt) throw new Error("请输入生图提示词。")
    abortSignal.throwIfAborted()
    try {
      if (!await ensureReady()) throw new Error("暂时无法开始生图，请查看下方费用与余额提示。")
    } catch (error) {
      if (!abortSignal.aborted) restorePrompt(prompt)
      throw error
    }
    abortSignal.throwIfAborted()

    const startedAt = Date.now()
    const pending = generateHeraHavenImage({ prompt }, abortSignal).then(
      (result) => ({ type: "complete" as const, result }),
      (error: unknown) => ({ type: "error" as const, error }),
    )
    let result: Awaited<ReturnType<typeof generateHeraHavenImage>> | undefined
    while (!result) {
      abortSignal.throwIfAborted()
      yield { content: [{ type: "text", text: "正在等待图片生成结果" }], metadata: { custom: { prompt, elapsedMs: Date.now() - startedAt } } }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const outcome = await Promise.race([pending, new Promise<{ type: "tick" }>((resolve) => {
          timer = setTimeout(() => resolve({ type: "tick" }), 1000)
        })])
        if (outcome.type === "error") throw outcome.error
        if (outcome.type === "complete") result = outcome.result
      } finally {
        if (timer) clearTimeout(timer)
      }
    }
    abortSignal.throwIfAborted()
    const extension = result.mimeType === "image/jpeg" ? "jpg" : result.mimeType === "image/png" ? "png" : "webp"
    const image = `data:${result.mimeType};base64,${result.image}`
    const probe = new Image()
    probe.src = image
    await probe.decode().catch(() => undefined)
    abortSignal.throwIfAborted()
    yield {
      content: [{ type: "image", image, filename: `herahaven-${result.messageId}.${extension}` }],
      metadata: { custom: { prompt, durationMs: result.durationMs, mimeType: result.mimeType, messageId: result.messageId, operationId: result.operationId, imageWidth: probe.naturalWidth || undefined, imageHeight: probe.naturalHeight || undefined } },
    }
  },
})

export function ImageRuntime(props: Props) {
  const [initialConversation] = useState(props.conversation)
  const [initialDraft] = useState(props.draft)
  const [running, setRunning] = useState(false)
  const latestConversation = useRef(props.conversation)
  const billing = useBillingAction({ scene: "image_generation", credentialSource: "platform", pending: running })
  const adapter: ChatModelAdapter = createImageAdapter(billing.ensureReady, (prompt) => runtime.thread.composer.setText(prompt))
  const runtime = useLocalRuntime(adapter)
  const { onSaveConversation, onBusyChange } = props

  useEffect(() => { latestConversation.current = props.conversation }, [props.conversation])

  useEffect(() => {
    let restored = false
    let restoring = false
    let disposed = false
    let lastMessages = runtime.thread.getState().messages
    const sync = () => {
      const state = runtime.thread.getState()
      if (state.isLoading || restoring) return

      // LocalRuntime initially exposes a placeholder thread until its host mounts.
      if (!restored) {
        restoring = true
        runtime.thread.import(initialConversation.repository)
        lastMessages = runtime.thread.getState().messages
        restored = true
        restoring = false
        setRunning(false)
        onBusyChange(false)
        if (initialDraft) {
          runtime.thread.composer.setText(initialDraft.prompt)
          if (initialDraft.autoSubmit) queueMicrotask(() => {
            if (!disposed) runtime.thread.composer.send()
          })
        }
        return
      }
      setRunning(state.isRunning)
      onBusyChange(state.isRunning)
      if (state.isRunning || state.messages === lastMessages || !state.messages.length) return
      lastMessages = state.messages
      const firstPrompt = state.messages.find((message) => message.role === "user")?.content
        .flatMap((part) => part.type === "text" ? [part.text] : []).join(" ")
      onSaveConversation({
        ...latestConversation.current,
        title: latestConversation.current.titleEdited ? latestConversation.current.title : firstPrompt?.slice(0, 80) || "图片创作",
        updatedAtMs: Date.now(),
        repository: runtime.thread.export(),
      })
    }
    const unsubscribe = runtime.thread.subscribe(sync)
    sync()
    return () => {
      disposed = true
      unsubscribe()
      if (runtime.thread.getState().isRunning) runtime.thread.cancelRun()
      onBusyChange(false)
    }
  }, [runtime, initialConversation, initialDraft, onSaveConversation, onBusyChange])

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <ImageThreadWorkspace artworks={props.artworks} conversation={props.conversation}>
        <ImageThread {...props} billing={billing} />
      </ImageThreadWorkspace>
    </AssistantRuntimeProvider>
  )
}

function ImageThread(props: Props & { billing: BillingAction }) {
  const empty = useAuiState((s) => s.thread.isEmpty)
  const running = useAuiState((s) => s.thread.isRunning)
  const hasDraft = useAuiState((s) => Boolean(s.thread.composer.text.trim()) || s.thread.messages.some((message) => {
    const original = message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n")
    return message.composer.isEditing && message.composer.text !== original
  }))
  const { onDraftChange } = props
  useEffect(() => { onDraftChange(hasDraft) }, [hasDraft, onDraftChange])
  useEffect(() => () => onDraftChange(false), [onDraftChange])

  return (
    <ThreadPrimitive.Root className="flex h-full min-h-0 min-w-0 flex-col bg-white">
      <div className="min-h-0 flex-1 [container-type:size] [--image-turn-chrome:16rem] sm:[--image-turn-chrome:14rem]">
      <ThreadPrimitive.Viewport autoScroll={running} scrollToBottomOnRunStart scrollToBottomOnInitialize={Boolean(props.conversation.repository.messages.length)} scrollToBottomOnThreadSwitch={false} className={`h-full overflow-y-auto ${empty ? "" : "pt-5 sm:px-3 sm:pt-6"}`}>
        <div className={`mx-auto w-full max-w-[1120px] ${empty ? "px-4 pt-6 sm:px-3 sm:pt-8" : ""}`}>
          {empty ? <>
            <h2 className="mb-5 text-xl font-semibold text-neutral-900 sm:text-2xl">今天想创作什么？</h2>
            {props.conversation.companionName ? <p className="mb-3 text-xs text-neutral-500">为与 {props.conversation.companionName} 的故事配图，作品会关联到这位伙伴。</p> : null}
            <ImageInspiration />
            <ImageComposer billing={props.billing} />
            <RecentImages images={props.artworks} onPreview={props.onPreview} />
          </> : <ThreadPrimitive.Messages components={{ UserMessage: ImageUserMessage, UserEditComposer: ImageUserEditComposer, AssistantMessage: ImageAssistantMessage }} />}
        </div>
      </ThreadPrimitive.Viewport>
      </div>
      {!empty && <div className="shrink-0 border-t border-neutral-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-3"><div className="mx-auto w-full max-w-[1120px]"><ImageComposer billing={props.billing} compact /></div></div>}
    </ThreadPrimitive.Root>
  )
}
