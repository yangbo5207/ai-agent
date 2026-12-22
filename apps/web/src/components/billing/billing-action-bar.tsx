"use client"

import Link from "next/link"
import { useState } from "react"
import { LoaderCircle, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { points } from "../../../app/(dashboard)/credits/_components/credit-format"
import type { BillingAction } from "./use-billing-action"

export function BillingActionBar({ billing, pending = false, className }: { billing: BillingAction; pending?: boolean; className?: string }) {
  const { data, error } = billing
  const reviewed = billing.consentQuote
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const image = billing.image
  const canAuthorize = !billing.directBilling && data?.priceVersionId && ["consent_required", "limit_exceeded"].includes(data.blockingReason)
  const unit = image ? "张" : data?.scene === "group_chat" ? "轮对话" : "次发送"
  const price = data?.credentialSource === "byok" ? "自带密钥 · 平台不扣点"
    : data?.mode === "shadow" ? "当前只记录用量，不扣点"
    : data?.pricingMode === "fixed" && data.fixedChargeUnits !== null ? `${points(data.fixedChargeUnits)} 点 / ${unit}`
    : data?.priceVersionId ? `按用量计费 · 最多预占 ${points(data.reserveUnits)} 点` : "暂未开放计费"
  const deliveryDescription = image ? "点击生成即按显示价格计费，无需额外确认；成功交付后扣点。"
    : data?.scene === "single_chat" ? data.pricingMode === "fixed" ? "收到有效回复后按显示价格扣一次，无需额外确认。" : "收到有效回复后按当前费率结算，无需额外确认。"
    : data?.scene === "group_chat" ? data.pricingMode === "fixed" ? "本轮收到有效回复后扣一次，不按伙伴回复条数叠加，无需额外确认。" : "本轮收到有效回复后按当前费率统一结算，无需额外确认。"
    : "成功交付后扣点。"

  async function authorize() {
    if (saving || !reviewed?.priceVersionId) return
    setSaving(true); setSaveError("")
    try { await billing.approve(reviewed.priceVersionId, Math.max(reviewed.reserveUnits, reviewed.account.maxOperationUnits)) }
    catch (cause) { setSaveError(cause instanceof Error ? cause.message : "确认失败，请重试。") }
    finally { setSaving(false) }
  }

  return <div className={cn("space-y-1.5 text-[11px] leading-5 text-muted-foreground", className)}>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {pending ? <LoaderCircle aria-hidden="true" className="size-3 animate-spin" /> : <Wallet aria-hidden="true" className="size-3" />}
      <span>{billing.loading ? "正在读取费用…" : error ? "费用信息读取失败" : price}</span>
      {data ? <Link href="/credits" className="tabular-nums underline-offset-4 hover:underline">可用 {points(data.account.availableUnits)} 点{data.account.reservedUnits > 0 ? ` · 预占 ${points(data.account.reservedUnits)} 点` : ""}</Link> : null}
      {canAuthorize ? <button type="button" disabled={pending} className="font-medium text-foreground underline underline-offset-4 disabled:opacity-50" onClick={() => { setSaveError(""); billing.setConsentOpen(true) }}>确认费用</button> : null}
      {error ? <button type="button" className="underline underline-offset-4" onClick={() => { void billing.refresh() }}>重新读取</button> : null}
    </div>
    {pending ? <p role="status">正在处理，余额与预占以服务端为准。停止等待不代表服务端任务已取消。</p> : error ? <p role="alert">{error instanceof Error ? error.message : "暂时无法读取余额，请重试。"}</p> : data && !data.canProceed ? <p role="status">{data.message}{data.blockingReason === "insufficient_balance" ? <> <Link href="/credits" className="underline underline-offset-4">查看账户</Link></> : data.blockingReason === "entitlement_required" ? <> <Link href="/subscription-plans" className="underline underline-offset-4">查看套餐权益</Link></> : null}</p> : null}
    {!pending && data?.mode === "enforce" && data.credentialSource === "platform" && data.priceVersionId ? <p>{deliveryDescription}未交付释放预占，状态不明时保留待核对。</p> : null}
    {data?.credentialSource === "byok" ? <p>供应商费用由你的 API 服务商收取。</p> : null}
    {!billing.directBilling ? <Dialog open={billing.consentOpen} onOpenChange={(open) => { if (!saving) billing.setConsentOpen(open) }}>
      <DialogContent className="rounded-xl sm:max-w-md" showCloseButton={!saving} onEscapeKeyDown={(event) => { if (saving) event.preventDefault() }} onInteractOutside={(event) => { if (saving) event.preventDefault() }}>
        <DialogHeader><DialogTitle>确认本项服务费用</DialogTitle><DialogDescription>确认价格版本后，后续请求会在你的单次上限内扣除陪伴点。调价后需要重新确认。</DialogDescription></DialogHeader>
        {reviewed ? <div className="space-y-3 text-sm">
          <p className="text-lg font-medium tabular-nums">{reviewed.pricingMode === "fixed" && reviewed.fixedChargeUnits !== null ? `${points(reviewed.fixedChargeUnits)} 点 / ${reviewed.scene === "image" || reviewed.scene === "image_generation" ? "张" : "次发送"}` : `按用量计费，最多预占 ${points(reviewed.reserveUnits)} 点`}</p>
          <dl className="space-y-2 rounded-lg border p-3 text-xs leading-6">
            <div className="flex justify-between gap-3"><dt>查阅时可用余额</dt><dd>{points(reviewed.account.availableUnits)} 点</dd></div>
            <div className="flex justify-between gap-3"><dt>本次预占</dt><dd>{points(reviewed.reserveUnits)} 点</dd></div>
            <div className="flex justify-between gap-3"><dt>确认后的单次消费上限</dt><dd>{points(Math.max(reviewed.account.maxOperationUnits, reviewed.reserveUnits))} 点</dd></div>
          </dl>
          <p className="text-xs leading-6 text-muted-foreground">此上限适用于资料生成、连接测试等需要授权的平台服务，不限制聊天和生图。此次只新增本项价格授权，保留已有授权；确认不扣点，也不会自动发起请求。</p>
          {reviewed.account.availableUnits < reviewed.reserveUnits ? <p className="text-xs text-destructive">当前余额不足。确认费用后仍需联系管理员入账，才能发起请求。</p> : null}
        </div> : null}
        {saveError ? <p role="alert" className="text-sm text-destructive">{saveError}</p> : null}
        <DialogFooter><Button type="button" variant="outline" disabled={saving} onClick={() => billing.setConsentOpen(false)}>取消</Button><Button type="button" disabled={saving || !reviewed?.priceVersionId} onClick={() => { void authorize() }}>{saving ? "保存中…" : "同意费用并保存"}</Button></DialogFooter>
      </DialogContent>
    </Dialog> : null}
  </div>
}
