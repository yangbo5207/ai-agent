"use client"

import Link from "next/link"
import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { CreateGrowthShareRequest } from "@repo/contracts"
import { Copy, Share2 } from "lucide-react"
import { createGrowthShare } from "@/auth/growth"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import styles from "../../app/(dashboard)/_components/inbox/inbox-theme.module.css"

export function publicSharePath(id: string) {
  return `/share?${new URLSearchParams({ id, utm_source: "share", utm_medium: "card", ref: id })}`
}

export function ShareCardButton({ target, image, className }: { target: CreateGrowthShareRequest; image?: string; className?: string }) {
  const { profile } = useWebDashboardContext()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState(target.title)
  const [introduction, setIntroduction] = useState(target.introduction)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState("")
  const create = useMutation({
    mutationFn: () => createGrowthShare({ ...target, title: title.trim(), introduction: introduction.trim() }),
    onSuccess() { void queryClient.invalidateQueries({ queryKey: ["growth-shares", profile.id] }) },
  })
  const path = create.data ? publicSharePath(create.data.id) : ""
  const url = path && typeof window !== "undefined" ? new URL(path, window.location.origin).href : ""
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setCopyError("") } catch { setCopyError("复制失败，请选择下方链接手动复制。") }
  }
  return <>
    <button type="button" className={className ?? "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs hover:bg-black/5"} onClick={() => setOpen(true)}><Share2 className="size-4" /><span>分享卡片</span></button>
    <Dialog open={open} onOpenChange={(value) => { if (!create.isPending) setOpen(value) }}>
      <DialogContent className={`${styles.theme} dark max-h-[90dvh] overflow-y-auto rounded-2xl border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-fg)] sm:max-w-md`}>
        <DialogHeader><DialogTitle>{create.data ? "分享卡片已创建" : "预览你的分享卡片"}</DialogTitle><DialogDescription className="text-[var(--companion-muted)]">只公开下面的图片、标题和介绍。任何拿到链接的人都能查看，聊天记录和生图提示词不会公开。</DialogDescription></DialogHeader>
        {image ? <img src={image} alt="待分享的卡片图片" className="mx-auto max-h-64 max-w-full rounded-xl object-contain" /> : null}
        {create.data ? <>
          <h3 className="text-base font-medium">{create.data.title}</h3><p className="whitespace-pre-wrap text-sm leading-6 text-[var(--companion-muted)]">{create.data.introduction}</p>
          <label htmlFor={`share-link-${create.data.id}`} className="text-xs">公开链接</label><Input id={`share-link-${create.data.id}`} value={url} readOnly onFocus={(event) => event.currentTarget.select()} />
          <div className="flex flex-wrap gap-2"><Button onClick={() => void copy()}><Copy className="size-4" />{copied ? "已复制" : "复制链接"}</Button><Button asChild variant="outline"><Link href={path} target="_blank" rel="noopener noreferrer">查看卡片</Link></Button></div>
          {copyError ? <p role="alert" className="text-xs text-[var(--companion-danger)]">{copyError}</p> : null}
          <p className="text-xs leading-6 text-[var(--companion-muted)]">可在<Link href="/shares" className="text-[var(--companion-accent)] underline">我的分享</Link>撤销链接。撤销无法收回别人已经下载的图片。</p>
        </> : <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); if (!create.isPending) create.mutate() }}>
          <div className="space-y-2"><label htmlFor="share-card-title" className="text-xs">标题</label><Input id="share-card-title" required maxLength={120} value={title} disabled={create.isPending} onChange={(event) => setTitle(event.target.value)} /></div>
          <div className="space-y-2"><label htmlFor="share-card-intro" className="text-xs">公开介绍（可选）</label><Textarea id="share-card-intro" maxLength={600} rows={3} value={introduction} disabled={create.isPending} onChange={(event) => setIntroduction(event.target.value)} /></div>
          {create.isError ? <p role="alert" className="text-xs leading-6 text-[var(--companion-danger)]">{create.error instanceof Error ? create.error.message : "分享创建失败，请稍后重试。"}</p> : null}
          <Button type="submit" disabled={!title.trim() || create.isPending} className="w-full">{create.isPending ? "正在创建" : "确认公开并生成链接"}</Button>
        </form>}
      </DialogContent>
    </Dialog>
  </>
}
