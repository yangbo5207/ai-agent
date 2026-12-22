"use client"

import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { getSubscriptionOverview } from "@/auth/subscription"
import { creditsApi } from "../../../app/(dashboard)/credits/api"
import { creditTime, points } from "../../../app/(dashboard)/credits/_components/credit-format"

export function SubscriptionAccount({ compact = false }: { compact?: boolean }) {
  const { profile } = useWebDashboardContext()
  const client = useQueryClient()
  const subscription = useQuery({ queryKey: ["subscription-overview", profile.id], queryFn: ({ signal }) => getSubscriptionOverview(signal), staleTime: 15_000, refetchOnWindowFocus: "always", refetchInterval: 30_000 })
  const wallet = useQuery({ queryKey: ["credits", profile.id, "overview"], queryFn: ({ signal }) => creditsApi.overview(signal), staleTime: 10_000, refetchOnWindowFocus: "always", refetchInterval: 30_000 })
  const current = subscription.data?.current
  const effective = subscription.data?.effective
  const maxAgents = effective?.plan.maxAgents ?? 1
  const used = subscription.data?.agentCount ?? 0
  const stale = subscription.isError || wallet.isError
  const loading = subscription.isPending || wallet.isPending
  const refreshing = subscription.isFetching || wallet.isFetching
  function refresh() {
    void client.invalidateQueries({ queryKey: ["subscription-overview", profile.id] })
    void client.invalidateQueries({ queryKey: ["credits", profile.id] })
  }
  return <section className="overflow-hidden rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] sm:rounded-3xl" aria-label="我的套餐与额度">
    <div className="flex items-start justify-between gap-3 border-b border-[var(--companion-border)] px-5 py-5 sm:px-6">
      <div><h2 className="text-sm font-medium">我的套餐与额度</h2><p className="mt-1.5 text-xs leading-6 text-[var(--companion-muted)]">管理员开通套餐后，套餐内含点数自动可用，无需另外领取。</p></div>
      <Button type="button" variant="ghost" className="h-8 shrink-0 rounded-full px-3 text-xs" disabled={refreshing} onClick={refresh}><RefreshCw aria-hidden="true" className={refreshing ? "size-3 animate-spin" : "size-3"} />刷新</Button>
    </div>
    <div className="space-y-5 p-5 sm:p-6">
      {stale ? <p role="alert" className="text-xs leading-6 text-[var(--companion-danger)]">暂时无法同步最新套餐或余额。下方已有数据仅供参考，请刷新后再确认额度。</p> : null}
      {loading ? <p role="status" className="text-sm text-[var(--companion-muted)]">正在读取套餐和余额…</p> : subscription.data ? <>
        <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-lg font-medium">{current?.plan.name ?? "基础账户"}</p><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">{current?.status === "expired" ? "套餐已到期，已有伙伴和聊天记录保留；高级功能需管理员续期。" : current?.status === "revoked" ? "套餐授权已撤销，已有数据保留。" : current ? "套餐额度提高后自动补齐本期差额，其他权益按开通时的配置生效。" : "可继续与已有伙伴单聊，充值余额仍可用于已授权的平台服务。"}</p></div><span className="rounded-full bg-[var(--companion-accent-soft)] px-3 py-1.5 text-[10px] text-[var(--companion-accent)]">{current?.status === "active" ? "生效中" : current?.status === "expired" ? "已到期" : current?.status === "revoked" ? "已撤销" : "未开通套餐"}</span></div>
        {current ? <dl className="grid gap-4 text-xs sm:grid-cols-3"><div><dt className="text-[var(--companion-dim)]">有效期至</dt><dd className="mt-2 leading-6">{current.expiresAtMs === null ? "无固定到期日" : creditTime(current.expiresAtMs)}</dd></div><div><dt className="text-[var(--companion-dim)]">{current.status === "active" ? "本期套餐额度" : "最近一期套餐额度"}</dt><dd className="mt-2 leading-6">{points(current.plan.includedCreditUnits)} 点{current.plan.grantIntervalDays ? ` / 每 ${current.plan.grantIntervalDays} 天` : " / 整个授权期"}</dd></div><div><dt className="text-[var(--companion-dim)]">下次额度更新</dt><dd className="mt-2 leading-6">{current.status !== "active" ? "授权已结束" : current.nextGrantAtMs !== null ? creditTime(current.nextGrantAtMs) : !current.plan.includedCreditUnits ? "暂无套餐点数" : current.plan.grantIntervalDays ? "暂无后续额度更新" : "授权期内共用上述额度"}</dd></div></dl> : null}
        {current?.status === "active" ? <p className="text-[11px] leading-6 text-[var(--companion-dim)]">本期套餐额度包含自动补齐的差额，剩余点数见下方。调整额度保留已消费、已预占、原到期日与原额度周期，不补历史周期；降低额度不追回本期点数，后续周期按最新额度更新，无需另行领取。</p> : null}
        <div className="rounded-xl border border-[var(--companion-border)] p-4 text-xs"><div className="flex justify-between gap-3"><span className="text-[var(--companion-muted)]">伙伴数量（含草稿与归档）</span><span className="tabular-nums">{used} / {maxAgents}</span></div><p className="mt-2 leading-6 text-[var(--companion-dim)]">{used >= maxAgents ? "已达到当前创建上限，已有伙伴与记录不会删除。" : `还可新增 ${maxAgents - used} 位伙伴。`}</p></div>
        {!compact ? <div className="space-y-3 text-xs"><p className="font-medium">当前可用权益</p><div className="flex flex-wrap gap-2">{[["单人聊天", true], ["群聊", effective?.plan.supportsGroupChat], ["伙伴联动", effective?.plan.supportsMultiAgentLinkage], ["公开发布伙伴", effective?.plan.supportsDiscoverSquare]].map(([label, available]) => <span key={String(label)} className="rounded-full border border-[var(--companion-border)] px-3 py-1.5 text-[var(--companion-muted)]">{label} · {available ? "可用" : "未包含"}</span>)}</div><p className="leading-6 text-[var(--companion-muted)]">基础账户可免费浏览和领养公开伙伴，领养与创建共享伙伴数量上限；公开发布自己创建的伙伴需要对应套餐权益。</p><p className="leading-6 text-[var(--companion-muted)]">平台模型：{effective?.plan.allowedModels.length ? effective.plan.allowedModels.map((entry) => `${entry.provider} / ${entry.model}`).join("、") : "平台已开放并发布价格的模型"}。自带密钥不扣平台点，群聊等功能仍遵循套餐权益。</p></div> : null}
      </> : null}
      {wallet.data ? <>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
          ["充值可用", wallet.data.balances.paidAvailableUnits],
          ["套餐剩余", wallet.data.balances.subscriptionAvailableUnits],
          ["其他赠送", wallet.data.balances.manualPromoAvailableUnits],
          ["任务预占", wallet.data.account.reservedUnits],
        ].map(([label, value]) => <div key={String(label)} className="rounded-xl bg-[var(--companion-bg)] p-3"><dt className="text-[10px] text-[var(--companion-dim)]">{label}</dt><dd className="mt-2 text-base font-medium tabular-nums">{points(Number(value))}<span className="ml-1 text-[10px] font-normal text-[var(--companion-muted)]">点</span></dd></div>)}</dl>
        <p className="text-[11px] leading-6 text-[var(--companion-dim)]">充值余额不随套餐到期。套餐额度在当前周期或套餐结束时到期，不跨期累计；任务预占按原请求结算，余额变化以消费流水为准。</p>
      </> : null}
      <div className="flex flex-wrap items-center gap-3 border-t border-[var(--companion-border)] pt-4 text-xs"><Link href="/subscription-plans" className="rounded-full border border-[var(--companion-border)] px-4 py-2 text-[var(--companion-accent)] hover:bg-[var(--companion-hover)]">了解套餐</Link><Link href="/credits" className="rounded-full border border-[var(--companion-border)] px-4 py-2 text-[var(--companion-accent)] hover:bg-[var(--companion-hover)]">余额与消费明细</Link><p className="basis-full break-words text-[11px] leading-6 text-[var(--companion-muted)]">开通、续期或更换套餐，请联系管理员并提供用户 ID：<span className="select-all break-all font-mono">{profile.id}</span></p></div>
    </div>
  </section>
}
