"use client"

import { ComposerPrimitive, unstable_useComposerInputHistory, useAuiState } from "@assistant-ui/react"
import { Plus, Send, SlidersHorizontal, Sparkles, Square } from "lucide-react"
import { BillingActionBar } from "@/components/billing/billing-action-bar"
import type { BillingAction } from "@/components/billing/use-billing-action"
import { ImageAction, imageIconButtonClass } from "./image-action"

export function ImageComposer({ billing, compact = false }: { billing: BillingAction; compact?: boolean }) {
  const running = useAuiState((s) => s.thread.isRunning)
  const history = unstable_useComposerInputHistory()

  return (
    <ComposerPrimitive.Root className="relative flex min-w-0 flex-col rounded-xs border border-neutral-200 bg-neutral-50/70">
      <div className="flex min-w-0 items-start gap-3 px-3 pb-2 pt-3 sm:gap-4 sm:px-4 sm:pt-4">
        <ImageAction label="HeraHaven 不支持参考图片">
          <button type="button" aria-label="上传参考图片（暂不支持）" aria-disabled="true" className="mt-1 flex h-[74px] w-14 shrink-0 rotate-[-7deg] items-center justify-center rounded-xs bg-neutral-200/70 text-neutral-400"><Plus className="size-5" /></button>
        </ImageAction>
        <ComposerPrimitive.Input
          {...history}
          aria-label="输入生图提示词"
          placeholder="描述你想生成的图片，包括主体、构图、光线与风格..."
          minRows={2}
          maxRows={compact ? 4 : 6}
          className={`block min-w-0 flex-1 resize-none bg-transparent px-0 pb-2 pt-1 text-base leading-6 text-neutral-800 outline-none placeholder:text-neutral-500 sm:text-sm ${compact ? "min-h-20 max-h-28 sm:min-h-22 sm:max-h-32" : "min-h-22 max-h-40 sm:min-h-26 sm:max-h-44"}`}
          maxLength={10000}
          submitMode="enter"
          unstable_insertNewlineOnTouchEnter
          addAttachmentOnPaste={false}
        />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-b-xs border-t border-neutral-200/70 bg-white/60 p-2 sm:gap-3 sm:p-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span className="inline-flex h-8 items-center gap-1.5 px-2 text-xs text-neutral-600">
          <Sparkles className="size-3.5" />HeraHaven
        </span>
        <ImageAction label="HeraHaven 不支持指定画面尺寸">
          <button type="button" aria-label="画面参数（暂不支持）" aria-disabled="true" className="inline-flex h-8 items-center gap-1.5 px-2 text-xs text-neutral-400"><SlidersHorizontal className="size-3.5" /><span>原始尺寸</span></button>
        </ImageAction>
        </div>
        <div className="flex size-11 shrink-0 items-center justify-center sm:size-9">
          {running ? (
            <ImageAction label="停止等待">
              <ComposerPrimitive.Cancel aria-label="停止等待" className={`${imageIconButtonClass} bg-neutral-100 text-neutral-800`}><Square className="size-3.5" /></ComposerPrimitive.Cancel>
            </ImageAction>
          ) : (
            <ImageAction label="生成图片">
              <ComposerPrimitive.Send aria-label="生成图片" disabled={billing.blocked} className={`${imageIconButtonClass} bg-neutral-100 text-neutral-700`}><Send /></ComposerPrimitive.Send>
            </ImageAction>
          )}
        </div>
      </div>
      <BillingActionBar billing={billing} pending={running} className="border-t border-neutral-200/70 px-3 py-2 text-neutral-600 sm:px-4" />
    </ComposerPrimitive.Root>
  )
}
