"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import type { GrowthHomeResponse, SubscriptionPlanOverviewItem } from "@repo/contracts"
import { ArrowDown, ArrowUpRight, Check, ChevronDown, CircleAlert, Heart, Layers3, Minus, PlugZap, RefreshCw, Sparkles } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { getSubscriptionOverview } from "@/auth/subscription"
import { getGrowthHome } from '@/auth/growth'
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { PlanComparison } from "./plan-comparison"
import { SubscriptionAccount } from "@/components/billing/subscription-account"
import { points } from "../../credits/_components/credit-format"
import { PlanApplicationDialog, PlanApplicationHistory } from './plan-application'
import { trackGrowthEvent } from '@/lib/growth-events'

const periods = { month: "按月", year: "按年", one_time: "一次性" } as const
const capabilities = [
  ["supportsGroupChat", "伙伴群聊"],
  ["supportsMultiAgentLinkage", "多伙伴联动"],
  ["supportsDiscoverSquare", "公开发布伙伴"],
] as const
const faqs = [
  { question: "如何开通或调整套餐？", answer: "选择套餐后点击「申请开通」，填写需求即可提交给管理员。你可以在「我的开通申请」查看进度，按反馈补充信息。提交不会付款或立即改变套餐；管理员批准后才分配套餐，包含点数随授权自动可用。当前套餐的续期仍由管理员核对处理。" },
  { question: "没有套餐或套餐到期后还能使用吗？", answer: "已有伙伴和聊天记录保留，可继续基础单聊。基础账户可以免费浏览和领养公开伙伴；创建与领养共享 1 位伙伴上限，草稿和归档也计入数量，达到上限只会限制新增。群聊和公开发布自己创建的伙伴等功能按当前有效套餐开放，充值余额不会随套餐到期。聊天和生图仍按显示的价格计费。" },
  { question: "套餐内含额度如何使用？", answer: "管理员分配套餐后，内含点数就会自动计入可用余额，无需另行领取。聊天和生图按费用提示扣减余额。设置了额度周期的套餐会自动进入下一期；未使用额度在周期结束或套餐到期时失效，不跨期累计，也不补足过去的周期。" },
  { question: "套餐额度调整后，我的余额会变化吗？", answer: "套餐额度提高时，有效订阅会自动补齐本期差额，无需重新申请或领取。已经消费和预占的点数不会重置，原到期日与额度周期保留，不补过去的周期。额度降低不追回本期点数，后续周期按最新额度更新；其他权益仍按开通时的配置生效。" },
  { question: "月付、年付和一次性有什么区别？", answer: "周期表示套餐公布的计费方式。只有已发布的周期才会显示在列表中；一次性并不自动代表永久有效。实际有效期、续费方式和开通条件，需要在开通前向平台管理员确认。" },
  { question: "如何续期或撤销授权？", answer: "联系管理员进行手动处理。“立即续期”会从操作时刻按最新套餐配置重新开通，旧的未用套餐额度失效；它不是把剩余天数自动顺延。套餐内已有的额度无需通过续期获取。开通后可在个人中心查看到期日、下次额度更新时间与权益，消费在陪伴点账户中查看。" },
  { question: "自定义模型服务的费用怎么算？", answer: "套餐标价不代表第三方模型服务的余额。使用自己的 API Key 时，请同时查看对应服务商的计费规则；这里的套餐选择不会更改你在服务商侧的账户或余额。" },
]

function PlanCard({ plan, current, selected, selectionFull, onSelect, onShowOpening, onApply, trial }: {
  plan: SubscriptionPlanOverviewItem; current: boolean; selected: boolean; selectionFull: boolean; onSelect: () => void; onShowOpening: () => void; onApply: () => void; trial: GrowthHomeResponse['trial']
}) {
  return (
    <article className={cn("flex min-w-0 flex-col rounded-3xl border bg-[var(--companion-panel)] p-5 sm:p-6", current ? "border-[#6b4e60]" : "border-[var(--companion-border)]")}>
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"><Heart aria-hidden="true" className="size-5" /></span>
        <span className={cn("rounded-full px-3 py-1.5 text-[10px]", current ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "bg-[var(--companion-elevated)] text-[var(--companion-muted)]")}>{current ? "当前分配" : periods[plan.billingPeriod]}</span>
      </div>
      <h3 className="mt-5 break-words text-lg font-medium [overflow-wrap:anywhere]">{plan.name}</h3>
      <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-7 text-[var(--companion-muted)] [overflow-wrap:anywhere]">{plan.description || "查看下方套餐配置，选择适合自己的陪伴方式。"}</p>
      <div className="my-5 border-b border-[var(--companion-border)] pb-5">
        <p className="text-[10px] text-[var(--companion-dim)]">套餐标价</p>
        <p className="mt-2 break-words text-3xl font-medium tracking-tight [overflow-wrap:anywhere]">{plan.price}</p>
        <p className="mt-2 text-[11px] text-[var(--companion-muted)]">{periods[plan.billingPeriod]}方案</p>
      </div>
      <p className="mb-3 text-[10px] text-[var(--companion-dim)]">这个方案包含</p>
      <ul className="space-y-3 text-xs">
        <li className="leading-6">套餐内含 · {points(plan.includedCreditUnits)} 点{plan.grantIntervalDays ? ` / 每 ${plan.grantIntervalDays} 天` : " / 整个授权期"}</li>
        <li className="leading-6">授权有效期 · {plan.durationDays === null ? "无固定到期日" : `${plan.durationDays} 天`}</li>
        <li className="flex items-center gap-2.5"><Heart aria-hidden="true" className="size-3.5 shrink-0 text-[var(--companion-accent)]" /><span>伙伴数量 · {plan.maxAgents} 位</span></li>
        {capabilities.map(([field, label]) => <li key={field} className={cn("flex items-center gap-2.5", plan[field] ? "text-[var(--companion-muted)]" : "text-[var(--companion-dim)]")}>
          {plan[field] ? <Check aria-hidden="true" className="size-3.5 shrink-0 text-[var(--companion-accent)]" /> : <Minus aria-hidden="true" className="size-3.5 shrink-0" />}<span>{label}</span>{!plan[field] ? <span className="ml-auto text-[10px]">未列入</span> : <span className="sr-only">已列入套餐</span>}
        </li>)}
      </ul>
      <p className="mt-4 break-words text-[11px] leading-6 text-[var(--companion-dim)]">平台模型：{plan.allowedModels.length ? plan.allowedModels.map((entry) => `${entry.provider} / ${entry.model}`).join("、") : "平台已开放的模型"}</p>
      {trial ? <p className="mt-3 text-[11px] leading-6 text-[var(--companion-muted)]">新用户自动体验 · 最多 {trial.messageLimit} 轮平台聊天、{trial.imageLimit} 张图片，次数与可用点数同时生效。此套餐不接受重复开通申请。</p> : null}
      <div className="mt-auto space-y-3 pt-6">
        <label className={cn("flex items-center gap-2.5 rounded-xl border px-3 py-3 text-xs", selected ? "border-[var(--companion-accent)] bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "border-[var(--companion-border)] text-[var(--companion-muted)]", !selected && selectionFull ? "cursor-not-allowed opacity-50" : "cursor-pointer")}>
          <input type="checkbox" checked={selected} disabled={!selected && selectionFull} onChange={onSelect} aria-label={`${selected ? "移出" : "加入"}对比：${plan.name}`} className="size-3.5 accent-[var(--companion-accent)]" />{selected ? "已加入对比" : "加入对比"}
        </label>
        <Button type="button" disabled={Boolean(trial)} variant={current ? "secondary" : "default"} onClick={current ? onShowOpening : onApply} className="h-10 w-full rounded-full text-xs">{trial ? '新用户自动体验' : current ? "查看套餐管理说明" : "申请开通"}<ArrowUpRight aria-hidden="true" className="size-3.5" /></Button>
      </div>
    </article>
  )
}

export function SubscriptionWorkspace() {
  const { profile, session } = useWebDashboardContext()
  return <SubscriptionSession key={`${profile.id}:${session.sessionId}`} userId={profile.id} />
}

function SubscriptionSession({ userId }: { userId: string }) {
  const overview = useQuery({ queryKey: ["subscription-overview", userId], queryFn: ({ signal }) => getSubscriptionOverview(signal), staleTime: 30_000, retry: 1 })
  const growth = useQuery({ queryKey: ['growth', 'home', userId], queryFn: ({ signal }) => getGrowthHome(signal), staleTime: 60_000, retry: 1 })
  const [period, setPeriod] = useState<keyof typeof periods | "all">("all")
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [applicationPlan, setApplicationPlan] = useState<SubscriptionPlanOverviewItem | null>(null)
  const comparison = useRef<HTMLElement | null>(null)
  const openingHelp = useRef<HTMLDetailsElement | null>(null)
  const plans = overview.data?.plans ?? []
  const currentPlan = overview.data?.effective?.plan
  const visiblePlans = plans.filter((plan) => period === "all" || plan.billingPeriod === period)
  const selectedPlans = selectedIds.flatMap((id) => { const plan = plans.find((item) => item.id === id); return plan ? [plan] : [] })
  useEffect(() => { trackGrowthEvent('pricing_view') }, [])

  function toggleComparison(id: string) {
    setSelectedIds((previous) => {
      const valid = previous.filter((selected) => plans.some((plan) => plan.id === selected))
      return valid.includes(id) ? valid.filter((selected) => selected !== id) : valid.length < 3 ? [...valid, id] : valid
    })
  }
  function showComparison() {
    comparison.current?.scrollIntoView({ block: "start" })
    comparison.current?.focus({ preventScroll: true })
  }
  function showOpeningHelp() {
    if (!openingHelp.current) return
    openingHelp.current.open = true
    openingHelp.current.scrollIntoView({ block: "start" })
    openingHelp.current.querySelector("summary")?.focus({ preventScroll: true })
  }

  return (
    <DashboardShell appearance="companion" hideHeader title="订阅套餐">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
        <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
        <Sparkles aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">订阅套餐</h1>
        <Link href="/profile" className={cn(styles.textLink, "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs")}>个人中心<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
          <section className="mb-7 flex flex-col gap-5 sm:mb-9 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Heart aria-hidden="true" className="size-3.5" />让陪伴，贴合你的节奏</p><h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">选择适合自己的陪伴方式</h2><p className="mt-3 max-w-2xl text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">看看当前的套餐安排，再慢慢比较。价格、周期与配置放在一起，选择可以更从容。</p></div>
            <Button type="button" variant="outline" disabled={overview.isFetching} onClick={() => { void overview.refetch() }} className="h-10 w-fit shrink-0 rounded-full px-4 text-xs"><RefreshCw aria-hidden="true" className={cn("size-3.5", overview.isFetching && "animate-spin")} />{overview.isFetching ? "正在更新…" : "刷新套餐"}</Button>
          </section>

          {overview.isError ? <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-[var(--companion-danger-border)] bg-[var(--companion-danger-bg)] p-4 text-xs leading-7 text-[var(--companion-danger)]"><CircleAlert aria-hidden="true" className="mt-1 size-4 shrink-0" /><p>{overview.data ? "套餐信息更新失败，以下保留上次读取的内容。请点击「刷新套餐」重试。" : "暂时无法读取套餐与账号记录，请点击「刷新套餐」重试。当前订阅状态尚未确认。"}</p></div> : null}

          {overview.isPending ? <div role="status" aria-busy="true" className="space-y-5"><span className="sr-only">正在读取套餐信息</span><div className="h-44 animate-pulse rounded-3xl bg-[var(--companion-panel)]" /><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-80 animate-pulse rounded-3xl bg-[var(--companion-panel)]" />)}</div></div> : overview.data ? <>
            <div className="mb-8"><SubscriptionAccount compact /></div>
            <PlanApplicationHistory plans={plans} trialPlanId={growth.data?.trial?.planId} onContinue={setApplicationPlan} />

            <section aria-labelledby="subscription-options-title">
              <div className="mb-5 flex flex-wrap items-end justify-between gap-4"><div><h2 id="subscription-options-title" className="text-base font-medium">找到适合你的陪伴方案</h2><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">选择套餐提交开通申请，由管理员确认。还在犹豫时，可选最多 3 款比较额度、期限和伙伴数量。</p></div><Button type="button" variant="ghost" onClick={showComparison} className="h-9 rounded-full px-3 text-xs text-[var(--companion-accent)]"><Layers3 aria-hidden="true" className="size-3.5" />查看对比{selectedPlans.length ? ` · ${selectedPlans.length}` : ""}<ArrowDown aria-hidden="true" className="size-3" /></Button></div>
              {plans.length ? <div role="group" aria-label="按套餐周期筛选" className="mb-5 flex w-fit max-w-full flex-wrap gap-1 rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-1">{(["all", ...Object.keys(periods).filter((value) => plans.some((plan) => plan.billingPeriod === value))] as (keyof typeof periods | "all")[]).map((value) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)} className={cn("rounded-lg px-4 py-2 text-[11px]", period === value ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]")}>{value === "all" ? "全部周期" : periods[value]}</button>)}</div> : null}
              {visiblePlans.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visiblePlans.map((plan) => <PlanCard key={plan.id} plan={plan} current={currentPlan?.id === plan.id} selected={selectedPlans.some((item) => item.id === plan.id)} selectionFull={selectedPlans.length >= 3} onSelect={() => toggleComparison(plan.id)} onShowOpening={showOpeningHelp} onApply={() => setApplicationPlan(plan)} trial={growth.data?.trial?.planId === plan.id ? growth.data.trial : null} />)}</div> : <div className="rounded-3xl border border-dashed border-[var(--companion-border)] bg-[var(--companion-panel)] px-6 py-12 text-center"><Sparkles aria-hidden="true" className="mx-auto size-7 text-[var(--companion-accent)]" /><h3 className="mt-4 text-sm font-medium">{plans.length ? "这个周期暂时没有套餐" : "暂时没有公布可选套餐"}</h3><p className="mx-auto mt-3 max-w-md text-xs leading-7 text-[var(--companion-muted)]">{plans.length ? "可以查看其他周期。已选择的对比项会继续保留。" : "已有套餐分配记录会继续在上方显示。你可以稍后刷新，或先回到伙伴身边。"}</p>{plans.length ? <Button type="button" variant="secondary" onClick={() => setPeriod("all")} className="mt-5 rounded-full px-5 text-xs">查看全部周期</Button> : <Link href="/companions" className={cn(styles.accentLink, "mt-5 inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs")}>我的伙伴<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>}</div>}
              <p className="mt-4 text-[11px] leading-7 text-[var(--companion-dim)]">这里展示最新可开通的配置。有效订阅自动补齐提高后的本期额度，后续周期按最新额度更新；原到期日、额度周期与其他开通权益保留。标价周期不替代授权有效期，开通和续期均由管理员手动确认。</p>
              {selectedPlans.length ? <div role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--companion-accent-soft)] px-4 py-3 text-xs text-[var(--companion-accent)]"><span className="mr-auto">已选 {selectedPlans.length}/3 款{selectedPlans.length === 3 ? " · 取消一项后可选择其他套餐" : " · 可跨周期对比"}</span><Button type="button" variant="ghost" onClick={showComparison} className="h-8 rounded-full px-3 text-xs">查看所选对比<ArrowDown aria-hidden="true" className="size-3" /></Button></div> : null}
            </section>

            <section ref={comparison} tabIndex={-1} aria-label="套餐配置对比" className="mt-9 scroll-mt-5 rounded-3xl outline-offset-4">
              <PlanComparison plans={selectedPlans} onRemove={(id) => { setSelectedIds((previous) => previous.filter((selected) => selected !== id)); requestAnimationFrame(() => comparison.current?.focus({ preventScroll: true })) }} onClear={() => { setSelectedIds([]); requestAnimationFrame(() => comparison.current?.focus({ preventScroll: true })) }} />
            </section>
          </> : null}

          <aside className="mt-9 flex flex-col gap-4 rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5 sm:flex-row sm:items-center sm:p-6"><div className="flex min-w-0 items-start gap-3"><PlugZap aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--companion-accent)]" /><div><h2 className="text-sm font-medium">使用自己的模型服务？</h2><p className="mt-2 text-xs leading-7 text-[var(--companion-muted)]">模型连接与订阅套餐分开管理。自带密钥产生的用量，请同时查看服务商的计费规则。</p></div></div><Link href="/llm-access" className={cn(styles.accentLink, "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border border-[var(--companion-border)] px-4 py-2.5 text-xs sm:ml-auto")}>管理模型连接<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link></aside>

          <section className="mt-9" aria-labelledby="subscription-faq-title"><h2 id="subscription-faq-title" className="mb-4 text-base font-medium">选择之前，你可能想知道</h2><div className="divide-y divide-[var(--companion-border)] overflow-hidden rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] px-5 sm:px-6">{faqs.map((faq, index) => <details key={faq.question} ref={index === 0 ? openingHelp : undefined} className="group scroll-mt-5 py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-1 text-xs font-medium leading-6 outline-offset-4 [&::-webkit-details-marker]:hidden">{faq.question}<ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-[var(--companion-dim)] transition-transform group-open:rotate-180 motion-reduce:transition-none" /></summary><p className="max-w-3xl pt-3 text-xs leading-7 text-[var(--companion-muted)]">{faq.answer}</p></details>)}</div></section>
        </div>
      </div>
      {applicationPlan ? <PlanApplicationDialog key={applicationPlan.id} plan={applicationPlan} trial={growth.data?.trial?.planId === applicationPlan.id} onClose={() => setApplicationPlan(null)} /> : null}
    </DashboardShell>
  )
}
