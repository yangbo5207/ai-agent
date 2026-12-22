"use client"

import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from '@repo/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'

export function BillingConfirmation({ open, title, description, children, busy, error, confirmLabel, onConfirm, onClose }: { open: boolean; title: string; description: string; children: ReactNode; busy: boolean; error?: string | null; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  const restore = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!busy) return
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [busy])
  return <Sheet open={open} onOpenChange={(value) => { if (!value && !busy) onClose() }}><SheetContent className="w-full sm:max-w-lg" showCloseButton={!busy} onOpenAutoFocus={() => { if (document.activeElement instanceof HTMLElement) restore.current = document.activeElement }} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => { if (busy) event.preventDefault() }} onCloseAutoFocus={(event) => { event.preventDefault(); if (restore.current?.isConnected) restore.current.focus({ preventScroll: true }) }}><SheetHeader className="shrink-0 pr-10"><SheetTitle>{title}</SheetTitle><SheetDescription className="leading-6">{description}</SheetDescription></SheetHeader><div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">{children}{error ? <p role="alert" className="break-words text-sm leading-6 text-destructive">{error}</p> : null}</div><SheetFooter className="shrink-0 border-t"><Button type="button" disabled={busy} onClick={onConfirm}>{busy ? '正在提交，请勿重复操作…' : confirmLabel}</Button><Button type="button" variant="outline" disabled={busy} onClick={onClose}>返回</Button></SheetFooter></SheetContent></Sheet>
}
