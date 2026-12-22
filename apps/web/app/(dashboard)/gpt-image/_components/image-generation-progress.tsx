"use client"

import { useAuiState } from "@assistant-ui/react"
import { Sparkles } from "lucide-react"
import { ImageScanLoader } from "./image-scan-loader"
import { formatImageDuration } from "./types"

export function ImageGenerationProgress({ text }: { text: string }) {
  const elapsedMs = useAuiState((s) => s.message.metadata.custom.elapsedMs)
  return <div className="relative mx-auto w-full max-w-[1120px] overflow-hidden rounded-none bg-neutral-50 sm:rounded-xs" style={{ height: "max(12rem, min(30rem, calc(100cqh - var(--image-turn-chrome, 14rem))))" }}>
    <ImageScanLoader />
    <div className="relative z-10 flex h-full min-h-0 flex-col p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 text-xs text-neutral-500"><span className="inline-flex items-center gap-1.5"><Sparkles className="size-3 text-primary" />HeraHaven</span><span>原始尺寸</span></div>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 text-center">
        <div className="px-3 py-4"><p role="status" aria-live="polite" className="max-w-md text-sm font-medium leading-6 text-neutral-700">{text}</p><p className="mt-2 text-xs tabular-nums text-neutral-500">已用时 {formatImageDuration(elapsedMs)}</p></div>
      </div>
    </div>
  </div>
}
