"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"

export function ProfileLeaveGuard({ dirty, busy, children, unsavedDescription = "离开此页会放弃未保存的名称或头像预览。已保存的资料不受影响。" }: { dirty: boolean; busy: boolean; children: ReactNode; unsavedDescription?: string }) {
  const router = useRouter()
  const [destination, setDestination] = useState<string | null>(null)
  const trigger = useRef<HTMLAnchorElement | null>(null)
  const leaving = useRef(false)

  useEffect(() => {
    if (!dirty && !busy) return
    function handleLinkClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
      if (!anchor || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return
      const url = new URL(anchor.href, window.location.href)
      // External navigations are covered by beforeunload. Capture at document
      // level so the persistent sidebar and its portalled menus are guarded too.
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return
      event.preventDefault()
      event.stopPropagation()
      trigger.current = anchor
      setDestination(`${url.pathname}${url.search}${url.hash}`)
    }
    document.addEventListener("click", handleLinkClick, true)
    return () => document.removeEventListener("click", handleLinkClick, true)
  }, [dirty, busy])

  return (
    <>
      {children}
      <Dialog open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null) }}>
        <DialogContent className={cn(styles.theme, "dark rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:max-w-md")} onCloseAutoFocus={(event) => { event.preventDefault(); if (!leaving.current && trigger.current?.isConnected) trigger.current.focus() }}>
          <DialogHeader>
            <DialogTitle>{busy ? "正在处理资料" : dirty ? "资料还没有保存" : "资料已保存"}</DialogTitle>
            <DialogDescription className="text-xs leading-7 text-[var(--companion-muted)]">{busy ? "正在处理资料，请稍等。完成后再选择是否离开。" : dirty ? unsavedDescription : "刚才的修改已保存，可以继续前往目标页面。"}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="m-0 mt-3 gap-2 rounded-none border-0 bg-transparent p-0">
            <DialogClose asChild><Button type="button" variant="ghost" className="rounded-full px-5">{dirty ? "继续编辑" : "留在这里"}</Button></DialogClose>
            <Button type="button" disabled={busy} className="rounded-full px-5" onClick={() => { if (!destination || busy) return; leaving.current = true; router.push(destination); setDestination(null) }}>{dirty ? "放弃并离开" : "继续前往"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
