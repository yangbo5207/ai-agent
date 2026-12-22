"use client"

import { Download, X } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog"
import { ImageAction } from "./image-action"
import type { ImagePreview } from "./types"
import { ShareCardButton } from "@/components/share-card-button"

export function ImagePreviewDialog({ value, onClose }: { value: ImagePreview | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(value)} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogPortal>
        <DialogOverlay className="bg-black/95" />
        <DialogPrimitive.Content className="fixed inset-0 z-50 flex h-dvh min-h-0 flex-col bg-transparent text-white outline-none">
          <DialogDescription className="sr-only">生成图片的原图预览</DialogDescription>
          <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-white/10 px-3 py-1 sm:px-5">
            <div className="min-w-0 flex-1"><DialogTitle className="truncate text-sm font-medium" title={value?.prompt}>{value?.prompt ?? "图片预览"}</DialogTitle>{value?.metadata && <p className="mt-1 truncate text-[10px] text-white/50">{value.metadata}</p>}</div>
            <div className="flex shrink-0 items-center gap-1">
              {value?.operationId ? <ShareCardButton key={value.operationId} target={{ kind: "image", operationId: value.operationId, title: "我的故事配图", introduction: "" }} image={value.image} className="inline-flex h-9 items-center gap-1.5 rounded-xs px-2 text-xs text-white/80 hover:bg-white/10" /> : null}
              {value && <ImageAction label="下载图片"><a href={value.image} download={value.filename} aria-label="下载图片" className="flex size-11 items-center justify-center rounded-xs text-white/70 hover:bg-white/10 hover:text-white sm:size-9"><Download className="size-4" /></a></ImageAction>}
              <ImageAction label="关闭预览"><button type="button" onClick={onClose} aria-label="关闭预览" className="flex size-11 items-center justify-center rounded-xs text-white/70 hover:bg-white/10 hover:text-white sm:size-9"><X className="size-[18px]" /></button></ImageAction>
            </div>
          </header>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {value && <img src={value.image} alt={value.prompt} className="max-h-full max-w-full object-contain" />}
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  )
}
