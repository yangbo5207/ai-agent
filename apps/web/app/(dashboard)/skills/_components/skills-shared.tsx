"use client"

import { Check, CircleAlert, Puzzle, RefreshCw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function SkillSectionError({ message, onRetry, busy = false }: { message: string; onRetry: () => void; busy?: boolean }) {
  return <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] px-4 py-3 text-xs leading-6 text-[var(--companion-danger)]"><CircleAlert aria-hidden="true" className="size-4 shrink-0" /><p className="min-w-0 flex-1 basis-48 break-words">{message}</p><Button type="button" variant="ghost" disabled={busy} onClick={onRetry} className="rounded-full px-3 text-xs"><RefreshCw className={cn("size-3.5", busy && "animate-spin")} />重新加载</Button></div>
}

export function SkillEmpty({ title, description }: { title: string; description: string }) {
  return <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-12 text-center"><span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Puzzle className="size-5" /></span><h3 className="mt-4 text-sm font-medium">{title}</h3><p className="mx-auto mt-3 max-w-md text-xs leading-7 text-[var(--companion-muted)]">{description}</p></div>
}

export function SkillNotice({ error, notice, onClose }: { error: string | null; notice: string | null; onClose: () => void }) {
  if (!error && !notice) return null
  return <div role={error ? "alert" : "status"} className={cn("mb-4 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs leading-6", error ? "border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] text-[var(--companion-danger)]" : "border-[var(--companion-border)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]")}>
    {error ? <CircleAlert className="mt-1 size-4 shrink-0" /> : <Check className="mt-1 size-4 shrink-0" />}<p className="min-w-0 flex-1 break-words">{error || notice}</p><button type="button" aria-label="关闭提示" onClick={onClose} className="flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-white/5"><X className="size-3.5" /></button>
  </div>
}
