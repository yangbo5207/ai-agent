"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { ArrowUpRight, MessageCircle } from "lucide-react"
import { getGrowthHome, growthImageUrl } from "@/auth/growth"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { trackGrowthEvent } from "@/lib/growth-events"

export function GrowthSuggestions({ compact = false }: { compact?: boolean }) {
  const { profile } = useWebDashboardContext()
  const catalog = useQuery({ queryKey: ["growth", "home", profile.id], queryFn: ({ signal }) => getGrowthHome(signal), staleTime: 60_000, retry: 1 })
  if (catalog.isPending) return <div className="h-40 rounded-2xl bg-[var(--companion-panel)]" role="status" aria-label="正在寻找适合此刻的伙伴" />
  if (!catalog.data) return <p role="alert" className="py-4 text-sm leading-6 text-[var(--companion-muted)]">推荐暂时没有加载成功。<button type="button" onClick={() => { void catalog.refetch() }} className="ml-2 text-[var(--companion-accent)] underline underline-offset-4">重试</button></p>
  const { scenarios, companions, campaigns } = catalog.data
  return <div className="space-y-7 text-left">
    {campaigns.length ? <section aria-label="主题活动" className="space-y-2">
      {campaigns.slice(0, 3).map((campaign) => <Link key={campaign.id} href={campaign.scenarioId ? `/?scenario=${encodeURIComponent(campaign.scenarioId)}` : "/discover"} onClick={() => trackGrowthEvent("scenario_open", { targetId: campaign.scenarioId ?? campaign.id })} className="flex items-center gap-4 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-accent-soft)] px-5 py-4 hover:border-[var(--companion-accent)]">
        <div className="min-w-0 flex-1"><h3 className="text-sm font-medium text-[var(--companion-accent)]">{campaign.title}</h3><p className="mt-1 text-xs leading-6 text-[var(--companion-muted)]">{campaign.description}</p></div><ArrowUpRight className="size-4 shrink-0 text-[var(--companion-accent)]" />
      </Link>)}
    </section> : null}
    {scenarios.length ? <section aria-label="按心情选择话题" className="flex flex-wrap gap-2">
      {scenarios.map((scenario) => <Link key={scenario.id} href={`/?scenario=${encodeURIComponent(scenario.id)}`} onClick={() => trackGrowthEvent("scenario_open", { targetId: scenario.id })} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-4 py-3 hover:border-[var(--companion-accent)]">
        <h3 className="text-sm font-medium text-[var(--companion-fg)]">{scenario.title}</h3><p className="mt-1 max-w-xs text-xs leading-6 text-[var(--companion-muted)]">{scenario.description}</p>
      </Link>)}
    </section> : null}
    {companions.length ? <section aria-label="精选伙伴">
      <h3 className="mb-4 text-sm font-medium text-[var(--companion-fg)]">从一句问候，认识 TA</h3>
      <div className={`grid gap-3 ${compact ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
        {companions.slice(0, compact ? 3 : 6).map((companion) => <Link key={companion.id} href={`/?agent=${encodeURIComponent(companion.id)}`} onClick={() => trackGrowthEvent("companion_open", { targetId: companion.id })} className="flex min-w-0 gap-3 rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-3 hover:border-[var(--companion-accent)]">
          <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-[var(--companion-accent-soft)]">
            {companion.imageUrl ? <img src={growthImageUrl(companion.imageUrl)} alt={companion.name} width={64} height={64} loading="lazy" className="size-full object-cover" /> : <span aria-hidden="true" className="flex size-full items-center justify-center text-xl text-[var(--companion-accent)]">{companion.name.slice(0, 1)}</span>}
          </div>
          <div className="min-w-0"><h4 className="truncate text-sm font-medium text-[var(--companion-fg)]">{companion.name}</h4><p className="mt-1 line-clamp-2 text-xs leading-6 text-[var(--companion-muted)]">{companion.openingMessage || companion.description}</p><span className="mt-2 flex items-center gap-1 text-xs text-[var(--companion-accent)]"><MessageCircle className="size-3" />开始聊天</span></div>
        </Link>)}
      </div>
    </section> : <p className="text-xs leading-6 text-[var(--companion-muted)]">精选伙伴正在准备中，可以先快捷创建自己的伙伴。</p>}
  </div>
}
