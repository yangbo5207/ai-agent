"use client"

import Link from "next/link"
import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { ImagePlus } from "lucide-react"
import { listCompanionArtworks } from "@/auth/local-herahaven-image-history"
import { writeHeraHavenImageDraft } from "@/auth/herahaven-image-draft"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { ImagePreviewDialog } from "../../gpt-image/_components/image-preview"
import type { ImagePreview } from "../../gpt-image/_components/types"
import { useInboxChat } from "./inbox-context"

export function InboxStoryArtworks() {
  const { conversation } = useInboxChat()
  const { profile } = useWebDashboardContext()
  const router = useRouter()
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [error, setError] = useState("")
  const artworks = useQuery({ queryKey: ["companion-artworks", profile.id, conversation.id], queryFn: () => listCompanionArtworks(profile.id, conversation.id), staleTime: 0, retry: 1 })
  function create() {
    try {
      writeHeraHavenImageDraft(profile.id, `为一个关于「${conversation.topic}」的故事创作场景插画。柔和光线，有叙事感的环境，画面中不要文字。`, { autoSubmit: false, companionId: conversation.id, companionName: conversation.name })
      router.push("/gpt-image")
    } catch { setError("暂时无法保存配图草稿，请直接前往灵感画室。") }
  }
  return <section aria-label="故事配图">
    <h3 className="mb-3 text-xs text-[var(--companion-muted)]">你们的故事配图</h3>
    {artworks.data?.length ? <div className="mb-3 grid grid-cols-3 gap-1">{artworks.data.map((image) => <button key={image.id} type="button" onClick={() => setPreview(image)} aria-label="查看故事配图" className="aspect-square overflow-hidden rounded-lg bg-[var(--companion-elevated)]"><img src={image.image} alt="故事配图" width={100} height={100} className="size-full object-cover" loading="lazy" /></button>)}</div> : null}
    <button type="button" onClick={create} className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--companion-border)] px-3 py-3 text-xs text-[var(--companion-accent)] hover:bg-[var(--companion-hover)]"><ImagePlus className="size-3.5" />为故事配一张图</button>
    <p className="mt-2 text-[10px] leading-5 text-[var(--companion-dim)]">关联作品保存在这台设备。进入画室后可修改提示词，发送时按生图价格扣点。</p>
    {error || artworks.isError ? <p role="alert" className="mt-2 text-xs leading-5 text-[var(--companion-danger)]">{error || "本地作品暂时读取失败。"} <Link href="/gpt-image" className="underline">打开画室</Link></p> : null}
    <ImagePreviewDialog value={preview} onClose={() => setPreview(null)} />
  </section>
}
