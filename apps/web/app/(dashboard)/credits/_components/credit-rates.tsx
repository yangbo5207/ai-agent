"use client"

import { useEffect, useState } from "react"
import type { BillingOverviewResponse } from "@repo/contracts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { creditsApi } from "../api"
import { creditError, creditLabel, creditTime, points } from "./credit-format"

const directBillingScenes = new Set(["single_chat", "group_chat", "image", "image_generation"])

export function CreditRates({ data, onSaved, unavailable = false }: { data: BillingOverviewResponse; onSaved: (value: BillingOverviewResponse) => void; unavailable?: boolean }) {
  const prices = data.prices.filter((price) => price.status === "published")
  const authorizationPrices = prices.filter((price) => !directBillingScenes.has(price.scene))
  const [cap, setCap] = useState(() => String(data.account.maxOperationUnits / 1000))
  const [accepted, setAccepted] = useState(() => data.account.priceVersionIds.filter((id) => authorizationPrices.some((price) => price.id === id)))
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const savedAuthorizationIds = data.account.priceVersionIds.filter((id) => authorizationPrices.some((price) => price.id === id))
  const dirty = cap !== String(data.account.maxOperationUnits / 1000) || [...accepted].sort().join(',') !== [...savedAuthorizationIds].sort().join(',')
  useEffect(() => {
    if (!dirty && !busy) return
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", protect)
    return () => window.removeEventListener("beforeunload", protect)
  }, [dirty, busy])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || unavailable) return
    const value = Number(cap)
    const units = Math.round(value * 1000)
    if (!cap.trim() || !Number.isFinite(value) || value < 0 || units > 1_000_000_000 || Math.abs(value * 1000 - units) > 0.00001) {
      setFeedback({ error: true, text: "请输入 0 至 1,000,000 点的上限，最多保留三位小数。" })
      return
    }
    const versions = accepted.filter((id) => authorizationPrices.some((price) => price.id === id))
    if (units > 0 && versions.length === 0) {
      setFeedback({ error: true, text: "请先勾选你同意用于资料生成、连接测试等服务的价格版本。" })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const result = await creditsApi.consent({ maxOperationUnits: units, priceVersionIds: units === 0 ? [] : versions })
      setCap(String(result.account.maxOperationUnits / 1000))
      setAccepted(result.account.priceVersionIds.filter((id) => result.prices.some((price) => price.id === id && !directBillingScenes.has(price.scene))))
      onSaved(result)
      setFeedback({ error: false, text: units === 0 ? "已停止资料生成、连接测试等服务的新扣点授权，不影响聊天和生图。已开始的任务仍按原规则核对。" : "已保存资料生成、连接测试等服务的价格版本与单次消费上限，不影响聊天和生图计费。" })
    } catch (error) { setFeedback({ error: true, text: creditError(error) }) }
    finally { setBusy(false) }
  }

  return <div className="space-y-6">
    <div><h2 className="text-lg font-medium">费率与消费授权</h2><p className="mt-2 text-sm leading-7 text-[var(--companion-muted)]">平台单聊、群聊和生图按当前费率自动预占，收到有效回复或图片交付后结算，无需勾选授权，也不受下方上限限制。资料生成、连接测试等服务仍需选择价格版本并保存单次上限，调价后需重新授权。</p><p className="mt-2 text-xs leading-6 text-[var(--companion-dim)]">固定计次聊天每次发送收到有效回复后扣一次，群聊不按伙伴回复条数叠加；生图按成功图片张数扣费。不叠加 token 费与处理费。按用量版本依下方对应费率计费，内部分析与记忆不会另行追扣。</p></div>
    <form onSubmit={(event) => { void save(event) }} className="space-y-5">
      <fieldset disabled={busy || unavailable} className="space-y-4">
        <legend className="mb-3 text-sm font-medium">当前费率与可授权版本</legend>
        {prices.length === 0 ? <p className="rounded-2xl border border-[var(--companion-border)] p-5 text-sm text-[var(--companion-muted)]">平台尚未公布费率，暂时不能授权资料生成或连接测试等服务。</p> : prices.map((price) => <div key={price.id} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-5">
          <div className="flex items-start gap-3">{!directBillingScenes.has(price.scene) ? <input type="checkbox" aria-label={`接受 ${creditLabel(price.scene)} ${price.model} 的价格版本 ${price.id}`} className="mt-1 size-4 accent-[var(--companion-accent)]" checked={accepted.includes(price.id)} onChange={(event) => setAccepted((current) => event.target.checked ? [...current, price.id] : current.filter((id) => id !== price.id))} /> : null}<div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{creditLabel(price.scene)} · {price.model}</p><p className="mt-1 break-all text-xs leading-6 text-[var(--companion-muted)]">{price.provider} / 版本 {price.id}</p><p className="text-xs leading-6 text-[var(--companion-dim)]">生效时间：{creditTime(price.effectiveAtMs)}</p>{directBillingScenes.has(price.scene) ? <p className="mt-2 text-xs leading-6 text-[var(--companion-accent)]">{data.mode === "shadow" ? "当前只计量，不扣点。正式扣点后按请求时价格自动结算，无需勾选授权。" : "按请求时的当前价格自动结算，无需勾选授权。"}</p> : null}</div></div>
          {price.pricingMode === "fixed" ? <div className="mt-4 text-sm"><p className="font-medium tabular-nums">{price.scene === "image" || price.scene === "image_generation" ? `${points(price.fixedChargeUnits)} 点 / 张成功图片` : `${price.fixedChargeUnits.toLocaleString("zh-CN")} 记账单位 / ${price.scene === "group_chat" ? "轮对话" : "次发送"}（${points(price.fixedChargeUnits)} 点）`}</p><p className="mt-2 text-xs leading-6 text-[var(--companion-dim)]">固定计次，不叠加 token 费或处理费。{price.scene === "image" || price.scene === "image_generation" ? "按成功交付的图片张数累计。" : "收到有效回复后扣一次；群聊每轮统一计费，不按伙伴回复条数叠加。"}</p></div> : <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            {[["普通输入 / 百万 token", price.inputUnitsPerMillion], ["缓存读取 / 百万 token", price.cacheReadUnitsPerMillion], ["缓存写入 / 百万 token", price.cacheWriteUnitsPerMillion], ["输出 / 百万 token", price.outputUnitsPerMillion], ["固定处理费 / 次", price.serviceFeeUnits]].map(([label, value]) => <div key={String(label)}><dt className="leading-5 text-[var(--companion-dim)]">{label}</dt><dd className="mt-1 tabular-nums">{points(Number(value))} 点</dd></div>)}
            {price.imageUnits !== null ? <div><dt className="leading-5 text-[var(--companion-dim)]">成功图片 / 张</dt><dd className="mt-1 tabular-nums">{points(price.imageUnits)} 点</dd></div> : null}
          </dl>}
        </div>)}
        <div className="rounded-2xl border border-[var(--companion-border)] p-5"><label htmlFor="credit-operation-cap" className="block text-sm font-medium">资料生成、连接测试等服务的单次上限</label><div className="mt-3 flex max-w-sm items-center gap-3"><Input id="credit-operation-cap" type="number" min="0" max="1000000" step="0.001" inputMode="decimal" value={cap} onChange={(event) => setCap(event.target.value)} aria-describedby="credit-cap-help" /><span className="shrink-0 text-sm text-[var(--companion-muted)]">点 / 次</span></div><p id="credit-cap-help" className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">仅限制需要授权的资料生成、连接测试等服务，实际扣点不超过授权上限。填写 0 只停止这些服务的新扣点授权，不会关闭单聊、群聊或生图。BYOK 供应商费用由你的服务商另行收取。</p></div>
      </fieldset>
      {feedback ? <p role={feedback.error ? "alert" : "status"} className={`text-sm leading-6 ${feedback.error ? "text-[var(--companion-danger)]" : "text-[var(--companion-accent)]"}`}>{feedback.text}</p> : null}
      <Button disabled={busy || unavailable} type="submit" className="rounded-full px-6">{busy ? "保存中…" : "保存资料生成等服务授权"}</Button>
      <p className="text-xs leading-6 text-[var(--companion-dim)]">1 点 = 1,000 记账单位。此处仅设置资料生成、连接测试等服务的授权，不是充值或支付。{data.mode === "shadow" ? "当前仍在计量观察阶段，聊天和生图也不扣陪伴点；进入正式扣点模式后，平台聊天和生图按请求时价格自动结算。" : "服务器会在调用前核对余额、费率和预算；平台聊天和生图无需另行授权，按请求时价格自动结算。"}</p>
    </form>
  </div>
}
