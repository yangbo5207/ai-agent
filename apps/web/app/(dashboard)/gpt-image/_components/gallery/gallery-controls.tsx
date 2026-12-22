"use client"

import Link from "next/link"
import { ArrowLeft, CheckCheck, HardDrive, ImagePlus, Images, ListChecks, LoaderCircle, Trash2, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { ImageAction } from "../image-action"

export const galleryIconClass = "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40"
export const galleryPrimaryClass = "flex h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xs bg-primary px-3 text-sm font-medium text-primary-foreground enabled:hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
export const gallerySecondaryClass = "flex h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xs bg-zinc-100 px-3 text-sm font-medium text-zinc-700 enabled:hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-40"
const headerActionClass = "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-xs px-2.5 text-xs text-zinc-600 hover:bg-zinc-100"

export function GalleryHeader({ managing, total, storageBytes, loading, onManage, onCancel }: { managing: boolean; total: number; storageBytes: number | null; loading: boolean; onManage: () => void; onCancel: () => void }) {
  return <header className="mb-4 border-b border-zinc-200/80 pb-4">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <Link href="/gpt-image" className="mb-3 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-950"><ArrowLeft className="size-3.5" />返回生图</Link>
        <div className="flex items-center gap-2"><Images className="size-[19px]" /><h1 className="text-xl font-semibold sm:text-2xl">图集</h1></div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500"><span>{total} 张图片</span><span>·</span><span className="inline-flex items-center gap-1 text-zinc-400" title="当前浏览器中本地图片记录的估算占用空间"><HardDrive className="size-3" />本地占用 {storageBytes === null ? loading ? "统计中" : "未统计" : `约 ${formatStorageSize(storageBytes)}`}</span></div>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {managing ? <ImageAction label="退出图集管理"><button type="button" onClick={onCancel} className={headerActionClass}><X className="size-[15px]" /><span>取消管理</span></button></ImageAction> : <>
          {total > 0 && <>
            <ImageAction label="HeraHaven 不支持参考图片"><button type="button" aria-disabled="true" aria-label="选择参考图（暂不支持）" className={`${headerActionClass} cursor-not-allowed opacity-40`}><ImagePlus className="size-[15px]" /><span className="hidden sm:inline">选择参考图</span></button></ImageAction>
            <span className="mx-1 h-4 w-px bg-zinc-200" />
            <ImageAction label="批量管理本地图集"><button type="button" onClick={onManage} className={headerActionClass} aria-label="管理图集"><ListChecks className="size-[15px]" /><span className="hidden sm:inline">管理</span></button></ImageAction>
            <span className="mx-1 h-4 w-px bg-zinc-200" />
          </>}
          <ImageAction label="返回生图工作台"><Link href="/gpt-image" className={headerActionClass} aria-label="生成图片"><ImagePlus className="size-[15px]" /><span className="hidden sm:inline">生成图片</span></Link></ImageAction>
        </>}
      </div>
    </div>
  </header>
}

function formatStorageSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(bytes < 10 * 1024 ** 2 ? 1 : 0)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}

export function GallerySelectionBar({ count, allSelected, onCancel, onToggleAll, onDelete }: { count: number; allSelected: boolean; onCancel: () => void; onToggleAll: () => void; onDelete: () => void }) {
  return <div className="fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
    <div className="flex min-h-12 w-full max-w-xl items-center gap-2 rounded-xs border border-zinc-200/80 bg-white/95 p-2 shadow-lg shadow-zinc-950/10 backdrop-blur-lg">
      <ImageAction label="退出选择"><button type="button" onClick={onCancel} className="flex size-9 shrink-0 items-center justify-center rounded-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950" aria-label="退出选择"><X className="size-4" /></button></ImageAction>
      <div className="min-w-0 flex-1 px-1"><p className="text-xs font-medium text-zinc-800">已选择 {count} 张</p><p className="mt-0.5 truncate text-[10px] text-zinc-400">删除操作无法撤销</p></div>
      <ImageAction label={allSelected ? "取消全选" : "全选已加载"}><button type="button" onClick={onToggleAll} aria-label={allSelected ? "取消全选" : "全选已加载"} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xs px-2.5 text-xs text-zinc-600 hover:bg-zinc-100"><CheckCheck className="size-3.5" /><span className="hidden sm:inline">{allSelected ? "取消全选" : "全选已加载"}</span></button></ImageAction>
      <button type="button" disabled={!count} onClick={onDelete} className="inline-flex h-9 items-center gap-1.5 rounded-xs bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-40"><Trash2 className="size-3.5" />删除</button>
    </div>
  </div>
}

export function GalleryDeleteDialog({ count, deleting, error, onCancel, onConfirm }: { count: number; deleting: boolean; error: string; onCancel: () => void; onConfirm: () => void }) {
  return <Dialog open={count > 0} onOpenChange={(open) => { if (!open && !deleting) onCancel() }}>
    <DialogContent showCloseButton={false} className="rounded-xs bg-white p-5 sm:max-w-md sm:p-6" onEscapeKeyDown={(event) => { if (deleting) event.preventDefault() }} onPointerDownOutside={(event) => { if (deleting) event.preventDefault() }}>
      <div className="flex size-9 items-center justify-center rounded-xs bg-red-50 text-red-600"><Trash2 className="size-[17px]" /></div>
      <DialogTitle className="text-base font-semibold">删除{count > 1 ? `这 ${count} 张图片` : "这张图片"}？</DialogTitle>
      <DialogDescription className="text-sm leading-6 text-zinc-500">图片将从当前浏览器的本地图集中永久删除，对话历史中的对应图片刷新后也无法恢复。</DialogDescription>
      {error && <p role="alert" className="text-xs leading-5 text-red-600">{error}</p>}
      <div className="mt-2 flex justify-end gap-2"><button type="button" autoFocus disabled={deleting} onClick={onCancel} className="h-9 rounded-xs border border-zinc-200 px-3 text-sm hover:bg-zinc-50 disabled:opacity-50">取消</button><button type="button" disabled={deleting} onClick={onConfirm} className="inline-flex h-9 items-center gap-2 rounded-xs bg-red-600 px-3 text-sm text-white hover:bg-red-500 disabled:opacity-50">{deleting && <LoaderCircle className="size-3.5 animate-spin" />}{deleting ? "正在删除" : "确认删除"}</button></div>
    </DialogContent>
  </Dialog>
}
