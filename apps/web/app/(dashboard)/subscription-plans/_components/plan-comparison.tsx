"use client"

import { useId, useState } from "react"
import type { SubscriptionPlanOverviewItem } from "@repo/contracts"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { points } from "../../credits/_components/credit-format"

const periods = { month: "按月", year: "按年", one_time: "一次性" } as const
const fields = [
  ["price", "标价"], ["billingPeriod", "标价周期"], ["durationDays", "有效期"], ["includedCreditUnits", "套餐内含额度"], ["grantIntervalDays", "额度周期"], ["maxAgents", "伙伴数量"], ["allowedModels", "平台模型"],
  ["supportsGroupChat", "群聊"], ["supportsMultiAgentLinkage", "多伙伴联动"],
  ["supportsDiscoverSquare", "公开发布伙伴"],
] as const

function displayValue(plan: SubscriptionPlanOverviewItem, field: typeof fields[number][0]) {
  if (field === "includedCreditUnits") return `${points(plan.includedCreditUnits)} 点`
  if (field === "durationDays") return plan.durationDays === null ? "无固定到期日" : `${plan.durationDays} 天`
  if (field === "grantIntervalDays") return plan.grantIntervalDays === null ? "整个授权期共用额度" : `每 ${plan.grantIntervalDays} 天自动更新`
  if (field === "allowedModels") return plan.allowedModels.length ? plan.allowedModels.map((entry) => `${entry.provider} / ${entry.model}`).sort().join("\n") : "平台已开放的模型"
  if (field === "billingPeriod") return periods[plan.billingPeriod]
  const value = plan[field]
  return typeof value === "boolean" ? value ? "包含" : "未包含" : String(value)
}

export function PlanComparison({ plans, onRemove, onClear }: {
  plans: SubscriptionPlanOverviewItem[]
  onRemove: (id: string) => void
  onClear: () => void
}) {
  const headingId = useId()
  const [differencesOnly, setDifferencesOnly] = useState(false)
  const showDifferences = plans.length >= 2 && differencesOnly
  const rows = fields.filter(([field]) => !showDifferences || plans.some((plan) => displayValue(plan, field) !== displayValue(plans[0]!, field)))

  return (
    <section aria-labelledby={headingId} className={cn(styles.theme, "overflow-hidden rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)]")}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6">
        <div><h2 id={headingId} className="text-sm font-medium">套餐配置对比</h2>{plans.length === 1 ? <p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">再选一项套餐，即可并排查看配置差异。</p> : null}</div>
        {plans.length > 0 ? <div className="flex flex-wrap items-center gap-4">
          <label className={cn("inline-flex items-center gap-2 text-xs text-[var(--companion-muted)]", plans.length < 2 && "opacity-50")}><input type="checkbox" checked={showDifferences} disabled={plans.length < 2} onChange={(event) => setDifferencesOnly(event.target.checked)} className="size-4 rounded accent-[var(--companion-accent)] outline-offset-4" />只看差异</label>
          <Button type="button" variant="ghost" onClick={onClear} className="h-8 rounded-full px-3 text-xs text-[var(--companion-muted)]">清除选择</Button>
        </div> : null}
      </div>
      {plans.length === 0 ? <p className="px-5 pb-6 text-xs leading-7 text-[var(--companion-muted)] sm:px-6">从套餐列表选择最多 3 项，在这里查看配置对比。</p> : (
        <div role="region" aria-label="套餐配置对比表，可横向滚动" tabIndex={0} className="overflow-x-auto overscroll-x-contain border-t border-[var(--companion-border)] outline-offset-[-2px] [scrollbar-width:thin]">
          <table className="w-full table-fixed border-collapse text-left text-xs" style={{ minWidth: 144 + plans.length * 200 }}>
            <caption className="sr-only">所选套餐的价格、周期、伙伴数量与功能配置</caption>
            <thead><tr className="bg-[var(--companion-elevated)]/50">
              <th scope="col" className="w-36 px-5 py-4 align-top font-medium text-[var(--companion-muted)]">配置项目</th>
              {plans.map((plan) => <th scope="col" key={plan.id} className="border-l border-[var(--companion-border)] px-4 py-4 align-top font-medium">
                <span className="block whitespace-normal break-words text-sm leading-6 text-[var(--companion-fg)] [overflow-wrap:anywhere]">{plan.name}</span>
                <Button type="button" variant="ghost" onClick={() => onRemove(plan.id)} aria-label={`将 ${plan.name} 移出对比`} className="mt-2 h-7 rounded-full px-2 text-[11px] font-normal text-[var(--companion-muted)]">移除</Button>
              </th>)}
            </tr></thead>
            <tbody>{rows.length ? rows.map(([field, label]) => <tr key={field} className="border-t border-[var(--companion-border)]">
              <th scope="row" className="px-5 py-4 align-top font-normal leading-6 text-[var(--companion-muted)]">{label}</th>
              {plans.map((plan) => {
                const value = plan[field]
                return <td key={plan.id} className={cn("whitespace-pre-wrap break-words border-l border-[var(--companion-border)] px-4 py-4 align-top leading-6 [overflow-wrap:anywhere]", value === true ? "text-[var(--companion-accent)]" : "text-[var(--companion-fg)]")}>{displayValue(plan, field)}</td>
              })}
            </tr>) : <tr className="border-t border-[var(--companion-border)]"><td colSpan={plans.length + 1} className="px-5 py-8 text-center text-xs leading-7 text-[var(--companion-muted)]">所选套餐的这些配置相同。关闭「只看差异」可查看全部项目。</td></tr>}</tbody>
          </table>
        </div>
      )}
    </section>
  )
}
