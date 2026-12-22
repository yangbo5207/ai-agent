"use client"

import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { listGrowthShares, revokeGrowthShare } from "@/auth/growth"
import { publicSharePath } from "@/components/share-card-button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { Button } from "@/components/ui/button"
import { DashboardShell } from "../_components/dashboard-shell"

export default function SharesPage() {
  const { profile } = useWebDashboardContext()
  const client = useQueryClient()
  const key = ["growth-shares", profile.id]
  const shares = useQuery({ queryKey: key, queryFn: listGrowthShares })
  const revoke = useMutation({ mutationFn: revokeGrowthShare, onSuccess() { void client.invalidateQueries({ queryKey: key }) } })
  return <DashboardShell appearance="companion" title="我的分享">
    <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-8"><div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-medium">由你决定，哪些故事被看见</h1><p className="mt-3 text-sm leading-7 text-[var(--companion-muted)]">这里管理你主动公开的分享卡片。撤销后链接失效，别人已经保存的内容无法收回。</p>
      {shares.isPending ? <p role="status" className="mt-6">正在读取分享…</p> : null}
      {shares.isError ? <p role="alert" className="mt-6 text-sm text-[var(--companion-danger)]">分享列表读取失败。<button type="button" className="ml-2 underline" onClick={() => { void shares.refetch() }}>重试</button></p> : null}
      {revoke.isError ? <p role="alert" className="mt-4 text-sm text-[var(--companion-danger)]">撤销失败，请重试。</p> : null}
      <div className="mt-6 space-y-3">{shares.data?.items.map((share) => <article key={share.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5"><div className="min-w-0 flex-1"><h2 className="truncate text-sm font-medium">{share.title}</h2><p className="mt-2 text-xs text-[var(--companion-muted)]">{share.kind === "companion" ? "伙伴卡片" : "故事配图"} · {share.revokedAtMs ? "已撤销" : "链接有效"}</p></div>{!share.revokedAtMs ? <><Button asChild size="sm" variant="outline"><Link href={publicSharePath(share.id)} target="_blank" rel="noopener noreferrer">查看</Link></Button><Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(share.id)}>撤销链接</Button></> : null}</article>)}</div>
      {shares.data && !shares.data.items.length ? <p className="mt-10 text-sm leading-7 text-[var(--companion-muted)]">还没有公开的分享卡片。可以从公开伙伴资料，或已完成的图片作品中创建。</p> : null}
    </div></div>
  </DashboardShell>
}
