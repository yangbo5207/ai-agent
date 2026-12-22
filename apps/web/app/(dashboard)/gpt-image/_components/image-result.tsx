"use client"

import { useState, type CSSProperties } from "react"
import { ActionBarPrimitive, MessagePartPrimitive, useAuiState, type ImageMessagePartProps } from "@assistant-ui/react"
import { ChevronDown, Columns2, Download, GitBranch, ImagePlus, MoreHorizontal, PanelRightOpen, RefreshCw } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { BillingOperationReceipt } from "@/components/billing/billing-operation-receipt"
import { ShareCardButton } from "@/components/share-card-button"
import { ImageAction } from "./image-action"
import { ImageComparisonDialog } from "./image-comparison"
import { ImagePreviewDialog } from "./image-preview"
import { ImageMessageTime } from "./image-message-time"
import { useImageThreadActions } from "./image-thread-workspace"
import { formatImageDuration, type ConversationImage } from "./types"

const actionClass = "inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xs px-2 text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 [&_svg]:size-[15px]"

export function ImageResult({ image, filename }: ImageMessagePartProps) {
  const custom = useAuiState((s) => s.message.metadata.custom)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | undefined>(() =>
    typeof custom.imageWidth === "number" && typeof custom.imageHeight === "number" && custom.imageWidth > 0 && custom.imageHeight > 0
      ? { width: custom.imageWidth, height: custom.imageHeight } : undefined,
  )
  const [loadFailed, setLoadFailed] = useState(false)
  const [comparison, setComparison] = useState<{ artwork: ConversationImage; artworks: ConversationImage[] } | null>(null)
  const isLatest = useAuiState((s) => s.message.isLast)
  const messageId = useAuiState((s) => s.message.id)
  const running = useAuiState((s) => s.thread.isRunning)
  const actions = useImageThreadActions()
  const prompt = typeof custom.prompt === "string" ? custom.prompt : "生成的图片"
  const downloadName = filename ?? `herahaven-${messageId}.webp`
  const ratio = naturalSize ? naturalSize.width / naturalSize.height : 1
  const frameStyle: CSSProperties = {
    aspectRatio: String(ratio),
    width: `min(100%, 1120px, calc(max(8rem, min(42.5rem, calc(100cqh - var(--image-turn-chrome, 14rem)))) * ${ratio}))`,
  }
  const actionWidth = `min(100%, max(28rem, ${frameStyle.width}))`
  const duration = formatImageDuration(custom.durationMs)
  const metadata = ["HeraHaven", naturalSize ? `${naturalSize.width} × ${naturalSize.height}` : "原始尺寸", duration].filter(Boolean).join(" · ")
  function compare() {
    const artworks = actions.getArtworks()
    const artwork = artworks.find((item) => item.id === actions.artworkId(messageId) && item.image === image)
      ?? artworks.find((item) => item.image === image)
    if (artwork) setComparison({ artwork, artworks })
  }

  return <>
    <figure className="mx-auto w-full max-w-[1120px]">
      {!isLatest && <div className="mx-auto mb-1 flex justify-end" style={{ width: actionWidth }}><button type="button" onClick={() => setCollapsed((value) => !value)} aria-expanded={!collapsed} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xs px-2 text-xs text-neutral-500 hover:bg-neutral-100 sm:min-h-7"><ChevronDown className={`size-[13px] ${collapsed ? "" : "rotate-180"}`} />{collapsed ? "展开作品" : "收起作品"}</button></div>}
      {collapsed ? <button type="button" onClick={() => setCollapsed(false)} className="mx-auto flex min-h-20 w-full max-w-xl cursor-pointer items-center gap-3 px-4 text-left sm:px-0" aria-label="展开这张作品">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image} alt="" className="size-16 rounded-xs object-cover" /><span className="min-w-0 truncate text-sm text-neutral-600">{prompt}</span>
      </button> : <div className="relative mx-auto overflow-hidden rounded-none sm:rounded-xs" style={frameStyle}>
        <button type="button" onClick={() => setPreviewOpen(true)} className="absolute inset-0 block size-full cursor-zoom-in focus-visible:outline-2 focus-visible:outline-ring" aria-label="放大预览生成图片">
          <MessagePartPrimitive.Image alt={prompt} className="absolute inset-0 size-full object-contain" onLoad={(event) => { setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }); setLoadFailed(false) }} onError={() => setLoadFailed(true)} />
        </button>
      </div>}
      <figcaption className="@container/result mx-auto max-w-full px-4 pt-1 sm:px-0" style={{ width: actionWidth }}>
        <div className="flex min-h-12 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[11px] text-neutral-500"><ImageMessageTime compact />{duration && <span className="hidden items-center gap-1.5 tabular-nums @xl/result:inline-flex"><span>·</span>{duration}</span>}</div>
          <div className="relative ml-auto flex shrink-0 items-center gap-0.5">
            <ImageAction label="HeraHaven 不支持参考图修改"><button type="button" aria-label="继续修改这张图片（暂不支持）" aria-disabled="true" className={`${actionClass} cursor-not-allowed text-primary opacity-40`}><ImagePlus /><span className="hidden @xl/result:inline">继续修改</span></button></ImageAction>
            <ImageAction label="对比作品"><button type="button" onClick={compare} className={actionClass} aria-label="对比作品"><Columns2 /><span className="hidden @xl/result:inline">对比</span></button></ImageAction>
            <ImageAction label="下载图片"><a href={image} download={downloadName} className={actionClass} aria-label="下载图片"><Download /><span className="hidden @xl/result:inline">下载</span></a></ImageAction>
            <ImageAction label="作品详情"><button type="button" onClick={() => actions.openDetails(messageId)} aria-expanded={actions.selectedId === messageId} className={`${actionClass} ${actions.selectedId === messageId ? "bg-neutral-100 text-neutral-950" : ""}`} aria-label="查看作品详情"><PanelRightOpen /></button></ImageAction>
            <DropdownMenu modal={false}>
              <ImageAction label="更多操作"><DropdownMenuTrigger asChild><button type="button" className={actionClass} aria-label="更多作品操作"><MoreHorizontal /></button></DropdownMenuTrigger></ImageAction>
              <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-44 rounded-xs bg-white text-neutral-700">
                <ActionBarPrimitive.Root hideWhenRunning autohide="never"><DropdownMenuItem asChild><ActionBarPrimitive.Reload disabled={running} className="min-h-11 w-full cursor-pointer rounded-xs px-3 text-xs"><RefreshCw className="size-[15px]" />重新生成</ActionBarPrimitive.Reload></DropdownMenuItem></ActionBarPrimitive.Root>
                <DropdownMenuItem disabled className="min-h-11 rounded-xs px-3 text-xs" title="HeraHaven 不支持参考图分支修改"><GitBranch className="size-[15px]" />分支修改</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2"><p className="text-[11px] text-neutral-500">HeraHaven · {naturalSize ? `${naturalSize.width} × ${naturalSize.height}` : "原始尺寸"}</p>{typeof custom.operationId === "string" && custom.operationId ? <ShareCardButton key={custom.operationId} target={{ kind: "image", operationId: custom.operationId, title: "我的故事配图", introduction: "" }} image={image} className={actionClass} /> : null}</div>
        {typeof custom.operationId === "string" && custom.operationId ? <BillingOperationReceipt operationId={custom.operationId} className="pb-2 text-neutral-500" /> : null}
        {loadFailed && <p role="alert" className="pb-2 text-xs text-red-600">图片加载失败，请重新打开创作记录。</p>}
      </figcaption>
    </figure>
    <ImagePreviewDialog value={previewOpen ? { image, prompt, filename: downloadName, metadata, operationId: typeof custom.operationId === "string" ? custom.operationId : undefined } : null} onClose={() => setPreviewOpen(false)} />
    {comparison && <ImageComparisonDialog {...comparison} onClose={() => setComparison(null)} />}
  </>
}
