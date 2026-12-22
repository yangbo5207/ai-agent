"use client"

import Link from "next/link"
import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { getGrowthShare, growthImageUrl } from "@/auth/growth"
import { captureGrowthAttribution, trackGrowthEvent } from "@/lib/growth-events"
import styles from "../(dashboard)/_components/inbox/inbox-theme.module.css"

export function PublicShare() {
  const params = useSearchParams()
  const id = (params.get("id") ?? "").slice(0, 100)
  const share = useQuery({ queryKey: ["public-growth-share", id], queryFn: ({ signal }) => getGrowthShare(id, signal), enabled: Boolean(id), retry: false, staleTime: 0 })
  useEffect(() => { captureGrowthAttribution(); if (id && share.data) trackGrowthEvent("share_open", { targetId: id }) }, [id, share.data])
  const item = share.data
  const next = item?.kind === "companion" && item.companionId ? `/?agent=${encodeURIComponent(item.companionId)}` : "/gpt-image"
  return <main className={`${styles.theme} min-h-[100dvh] bg-[var(--companion-bg)] px-4 py-8 text-[var(--companion-fg)] sm:py-12`}>
    <div className="mx-auto max-w-xl"><Link href="/welcome" className="text-sm font-semibold text-[var(--companion-accent)]">Companion</Link>
      {!id || share.isError ? <div className="py-20"><h1 className="text-2xl">这张分享卡片暂不可用</h1><p className="mt-4 text-sm leading-7 text-[var(--companion-muted)]">链接可能已被撤销，或内容已不再公开。</p><Link href="/welcome" className="mt-6 inline-block text-sm text-[var(--companion-accent)]">去认识其他伙伴</Link></div> : !item ? <div role="status" className="mt-8 h-96 rounded-2xl bg-[var(--companion-panel)]" aria-label="正在读取分享卡片" /> : <>
        {item.imageUrl ? <img src={growthImageUrl(item.imageUrl)} alt={item.title} className="mt-7 max-h-[60dvh] w-full rounded-2xl bg-[var(--companion-panel)] object-contain" /> : null}
        <p className="mt-6 text-xs text-[var(--companion-muted)]">{item.kind === "image" ? "AI 创作 · 故事配图" : "AI 伙伴"}</p>
        <h1 className="mt-3 break-words text-2xl font-medium">{item.title}</h1>
        <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--companion-muted)]">{item.introduction}</p>
        <Link href={`/welcome?next=${encodeURIComponent(next)}`} className="mt-8 inline-flex min-h-11 items-center rounded-full bg-[var(--companion-accent)] px-6 text-sm font-medium !text-[var(--companion-accent-strong)]">{item.kind === "companion" ? "和 TA 聊聊" : "创作我的故事配图"}</Link>
      </>}
    </div>
  </main>
}
