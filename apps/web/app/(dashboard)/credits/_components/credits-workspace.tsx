"use client"

import { useState, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { RefreshCw, Wallet } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { Button } from "@/components/ui/button"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { notifyBillingChanged } from "@/components/billing/billing-events"
import { DashboardShell } from "../../_components/dashboard-shell"
import { creditsApi } from "../api"
import { CreditRates } from "./credit-rates"
import { CreditOperationList } from "./credit-operations"
import { creditError, creditLabel, creditTime, points } from "./credit-format"

const tabs = [{ id: "overview", label: "我的陪伴点" }, { id: "ledger", label: "点数流水" }, { id: "usage", label: "模型用量" }, { id: "operations", label: "任务与结果" }, { id: "rates", label: "费率与授权" }] as const
type CreditTab = typeof tabs[number]["id"]

export function CreditsWorkspace() {
  const { profile } = useWebDashboardContext()
  return <CreditsSession key={profile.id} userId={profile.id} />
}

function CreditsSession({ userId }: { userId: string }) {
  const client = useQueryClient()
  const [tab, setTab] = useState<CreditTab>("overview")
  const [page, setPage] = useState(1)
  const key = ["credits", userId] as const
  const overview = useQuery({ queryKey: [...key, "overview"], queryFn: ({ signal }) => creditsApi.overview(signal), staleTime: 30_000 })
  const ledger = useQuery({ queryKey: [...key, "ledger", page], queryFn: ({ signal }) => creditsApi.ledger(page, signal), enabled: tab === "ledger", staleTime: 30_000 })
  const usage = useQuery({ queryKey: [...key, "usage", page], queryFn: ({ signal }) => creditsApi.usage(page, signal), enabled: tab === "usage", staleTime: 30_000 })
  const operations = useQuery({ queryKey: [...key, "operations", page], queryFn: ({ signal }) => creditsApi.operations(page, signal), enabled: tab === "operations", staleTime: 30_000 })
  const refresh = () => { notifyBillingChanged(); void client.invalidateQueries({ queryKey: key }) }
  const data = overview.data

  return <DashboardShell appearance="companion" hideHeader title="陪伴点与用量">
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7"><SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] lg:flex" /><Wallet aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold">陪伴点与用量</h1><Button type="button" variant="ghost" className="ml-auto rounded-full text-xs" disabled={overview.isFetching} onClick={refresh}><RefreshCw aria-hidden="true" className="size-3.5" />刷新</Button></header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto w-full max-w-[1100px] space-y-7 px-4 py-7 sm:px-7 sm:py-9">
      <div><h2 className="text-2xl font-medium tracking-tight">每一份陪伴，清楚记录</h2><p className="mt-3 text-sm leading-7 text-[var(--companion-muted)]">了解剩余额度、每次使用和保存下来的生成结果。这里不提供在线充值或支付。</p></div>
      {data ? <div className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-accent-soft)] p-4 text-sm leading-7"><p className="font-medium text-[var(--companion-accent)]">{data.mode === "shadow" ? "当前只记录用量，不扣陪伴点" : "聊天与生图按当前价格自动扣点"}</p><p className="text-xs leading-6 text-[var(--companion-muted)]">{data.mode === "shadow" ? "聊天和生图在观察阶段也不会扣点，历史记录不追溯扣费。自带密钥的供应商费用仍由你与对应服务商结算。" : data.account.maxOperationUnits === 0 ? "单聊、群聊与生图无需费用确认，收到有效回复或图片交付后按请求时价格结算。资料生成、连接测试等服务尚未授权，可在费率页另行设置。" : `单聊、群聊与生图自动计费，不受消费授权上限限制。当前 ${points(data.account.maxOperationUnits)} 点的单次上限仅适用于资料生成、连接测试等需要授权的服务。`}</p></div> : null}
      <nav aria-label="陪伴点页面分区" className="flex gap-1 overflow-x-auto border-b border-[var(--companion-border)] pb-2">{tabs.map((item) => <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setPage(1) }} className={`shrink-0 rounded-full px-4 py-2.5 text-xs transition-colors ${tab === item.id ? "bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-hover)]"}`}>{item.label}</button>)}</nav>
      {overview.isError ? <CreditError error={overview.error} retry={() => { void overview.refetch() }} /> : null}
      {overview.isPending ? <CreditLoading /> : null}
      {data && tab === "overview" ? <section className="space-y-7">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">{[["可用陪伴点", data.account.availableUnits], ["任务预占", data.account.reservedUnits], ["资料生成等服务单次上限", data.account.maxOperationUnits]].map(([label, value]) => <div key={String(label)} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5"><dt className="text-xs text-[var(--companion-muted)]">{label}</dt><dd className="mt-3 text-3xl font-medium tabular-nums">{points(Number(value))}<span className="ml-2 text-xs text-[var(--companion-dim)]">点</span></dd></div>)}</dl>
        <p className="text-xs leading-6 text-[var(--companion-dim)]">预占点数用于尚未完成的任务，不等于已消费。任务结算或释放后余额会更新。账户状态：{creditLabel(data.account.status)}。</p>
        <dl className="grid gap-3 sm:grid-cols-3">{[["充值余额", data.balances.paidAvailableUnits], ["套餐剩余", data.balances.subscriptionAvailableUnits], ["其他赠送", data.balances.manualPromoAvailableUnits]].map(([label, value]) => <div key={String(label)} className="rounded-2xl bg-[var(--companion-panel)] p-4"><dt className="text-xs text-[var(--companion-muted)]">{label}</dt><dd className="mt-2 text-lg font-medium tabular-nums">{points(Number(value))}<span className="ml-1 text-xs text-[var(--companion-dim)]">点</span></dd></div>)}</dl>
        <p className="text-xs leading-6 text-[var(--companion-dim)]">以上按全部有效额度统计。套餐额度到期不结转，切换、立即续期或撤销套餐会使旧套餐未用额度失效；充值余额不会因此被清空。</p>
        <section><h3 className="mb-4 text-base font-medium">额度来源与有效期（最近 100 个批次）</h3>{data.grants.length === 0 ? <Empty>还没有额度记录。已开通的套餐若包含点数，会自动显示在这里。</Empty> : <div className="space-y-3">{data.grants.map((grant) => <div key={grant.id} className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--companion-border)] p-4"><div><p className="text-sm">{grant.source === "subscription" ? "套餐内含额度" : creditLabel(grant.kind)}</p><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">{grant.source === "subscription" ? "点数随套餐自动可用，消费后从本期余额中扣减。" : grant.reason}</p>{grant.periodStartAtMs !== null ? <p className="text-xs leading-6 text-[var(--companion-dim)]">本期开始于 {creditTime(grant.periodStartAtMs)}</p> : null}<p className="text-xs leading-6 text-[var(--companion-dim)]">{grant.expiresAtMs === null ? "未设置到期日" : `${grant.expiresAtMs <= Date.now() ? "已失效于" : "有效期至"} ${creditTime(grant.expiresAtMs)}`}</p></div><div className="text-right text-xs leading-6"><p>可用 {points(grant.availableUnits)} 点</p><p className="text-[var(--companion-muted)]">预占 {points(grant.reservedUnits)} / 已用 {points(grant.consumedUnits)} 点</p></div></div>)}</div>}</section>
        <section><h3 className="mb-4 text-base font-medium">最近任务</h3><CreditOperationList items={data.recentOperations} onChanged={refresh} /></section>
      </section> : null}
      {tab === "ledger" ? <section className="space-y-4"><h2 className="text-lg font-medium">点数流水</h2><p className="text-xs leading-6 text-[var(--companion-muted)]">每笔预占、消费、释放和发放分别记录。可用点数变化不一定表示消费，请结合流水类型查看。</p>{ledger.isPending ? <CreditLoading /> : ledger.isError ? <CreditError error={ledger.error} retry={() => { void ledger.refetch() }} /> : ledger.data ? <>{ledger.data.items.length === 0 ? <Empty>暂无点数流水。</Empty> : ledger.data.items.map((entry) => <article key={entry.id} className="rounded-2xl border border-[var(--companion-border)] p-4"><div className="flex flex-wrap justify-between gap-3"><p className="text-sm font-medium">{creditLabel(entry.kind)}</p><p className="text-xs tabular-nums">可用 {entry.availableDelta > 0 ? "+" : ""}{points(entry.availableDelta)} 点 / 预占 {entry.reservedDelta > 0 ? "+" : ""}{points(entry.reservedDelta)} 点</p></div><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">{entry.reason}</p><p className="mt-2 text-xs text-[var(--companion-dim)]">{creditTime(entry.createdAtMs)}</p>{entry.operationId ? <p className="mt-2 break-all text-[10px] text-[var(--companion-dim)]">操作编号 {entry.operationId}</p> : null}</article>)}<CreditPagination page={page} total={ledger.data.total} onPage={setPage} /></> : null}</section> : null}
      {tab === "usage" ? <section className="space-y-4"><h2 className="text-lg font-medium">模型用量</h2><p className="text-xs leading-6 text-[var(--companion-muted)]">一次对话可能包含主回复和内部分析等多次调用。供应商缺失的用量显示“未返回”，不按零计算。内部调用和重试不是额外扣费项目。</p>{usage.isPending ? <CreditLoading /> : usage.isError ? <CreditError error={usage.error} retry={() => { void usage.refetch() }} /> : usage.data ? <>{usage.data.items.length === 0 ? <Empty>暂无模型调用记录。</Empty> : usage.data.items.map((item) => <article key={item.callId} className="rounded-2xl border border-[var(--companion-border)] p-4"><div className="flex flex-wrap justify-between gap-3"><p className="break-words text-sm font-medium">{item.model || "型号未返回"}</p><span className="text-xs text-[var(--companion-muted)]">{creditLabel(item.credentialSource)} / {item.status === "completed" ? item.success ? "请求成功" : "请求失败" : creditLabel(item.status)}</span></div><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">{item.provider} · {item.phase} / 返回型号：{item.reportedModel ?? "未返回"}</p><dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">{[["输入 token", item.inputTokens], ["输出 token", item.outputTokens], ["缓存读取 token", item.cacheReadTokens], ["图片张数", item.imageCount]].map(([label, value]) => <div key={String(label)}><dt className="text-[var(--companion-dim)]">{label}</dt><dd className="mt-1 tabular-nums">{value == null ? "未返回" : Number(value).toLocaleString("zh-CN")}</dd></div>)}</dl><p className="mt-3 text-[10px] leading-6 text-[var(--companion-dim)]">{creditTime(item.createdAtMs)} / 用量来源：{creditLabel(item.usageSource)} / 尝试 {item.attemptNo}</p></article>)}<CreditPagination page={page} total={usage.data.total} onPage={setPage} /></> : null}</section> : null}
      {tab === "operations" ? <section className="space-y-4"><h2 className="text-lg font-medium">任务与结果</h2><p className="text-xs leading-6 text-[var(--companion-muted)]">断开浏览器后，可以在这里找回服务端已保存的图片。生成中的任务请稍后手动刷新。</p>{operations.isPending ? <CreditLoading /> : operations.isError ? <CreditError error={operations.error} retry={() => { void operations.refetch() }} /> : operations.data ? <><CreditOperationList items={operations.data.items} onChanged={refresh} /><CreditPagination page={page} total={operations.data.total} onPage={setPage} /></> : null}</section> : null}
      {data ? <section hidden={tab !== "rates"}><CreditRates data={data} unavailable={overview.isError} onSaved={(value) => { client.setQueryData([...key, "overview"], value); refresh() }} /></section> : null}
    </div></div>
  </DashboardShell>
}

function Empty({ children }: { children: ReactNode }) { return <p className="py-8 text-center text-sm text-[var(--companion-muted)]">{children}</p> }
function CreditLoading() { return <div role="status" className="space-y-3"><span className="sr-only">正在读取</span>{[1, 2, 3].map((value) => <div key={value} className="h-24 rounded-2xl bg-[var(--companion-panel)]" />)}</div> }
function CreditError({ error, retry }: { error: unknown; retry: () => void }) { return <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--companion-danger-border)] p-4 text-sm text-[var(--companion-danger)]"><p className="min-w-0 flex-1 break-words">{creditError(error)}</p><Button type="button" variant="outline" size="sm" onClick={retry}>重试</Button></div> }
function CreditPagination({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) { return <div className="flex flex-wrap items-center justify-end gap-3 pt-3 text-xs text-[var(--companion-muted)]"><span>共 {total} 条，第 {page} / {Math.max(1, Math.ceil(total / 24))} 页</span><Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</Button><Button type="button" variant="outline" size="sm" disabled={page * 24 >= total} onClick={() => onPage(page + 1)}>下一页</Button></div> }
