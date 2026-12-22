"use client"

import { useEffect, useRef, useState } from "react"
import type { BillingOperation } from "@repo/contracts"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import theme from "../../_components/inbox/inbox-theme.module.css"
import { creditsApi } from "../api"
import { creditError, creditLabel, creditTime, points } from "./credit-format"

function imageStage(reference: string | null) {
  if (!reference) return null
  try {
    const value = JSON.parse(reference) as { kind?: unknown; stage?: unknown }
    return value.kind === "herahaven-image" && (value.stage === "stored" || value.stage === "purchased") ? value.stage : null
  } catch { return null }
}

export function CreditOperationList({ items, onChanged }: { items: BillingOperation[]; onChanged: () => void }) {
  const [busyId, setBusyId] = useState<string | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  const [feedback, setFeedback] = useState<{ id: string; error: boolean; text: string } | null>(null)
  const [preview, setPreview] = useState<{ url: string; id: string; extension: string } | null>(null)
  const recoveryKeys = useRef(new Map<string, string>())
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url) }, [preview])

  async function openImage(item: BillingOperation, recover: boolean) {
    if (busy.current) return
    busy.current = true
    setBusyId(item.id)
    setFeedback(null)
    try {
      if (recover) {
        const key = recoveryKeys.current.get(item.id) ?? crypto.randomUUID()
        recoveryKeys.current.set(item.id, key)
        await creditsApi.recoverImage(item.id, key)
        onChanged()
      }
      const blob = await creditsApi.image(item.id)
      if (!mounted.current) return
      const extension = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : blob.type === "image/gif" ? "gif" : "png"
      setPreview({ id: item.id, url: URL.createObjectURL(blob), extension })
      if (recover) setFeedback({ id: item.id, error: false, text: "图片已找回，可预览并下载。" })
    } catch (error) { setFeedback({ id: item.id, error: true, text: creditError(error) }) }
    finally { busy.current = false; setBusyId(null) }
  }

  if (items.length === 0) return <p className="py-10 text-center text-sm text-[var(--companion-muted)]">还没有生成任务或消费操作。</p>
  return <div className="space-y-3">
    {items.map((item) => {
      const stage = imageStage(item.resultReference)
      const billingDescription = item.mode === "shadow" ? "只计量，不扣点" : item.credentialSource === "byok" ? "自带密钥，不扣平台点数" : item.scene === "image" || item.scene === "image_generation" ? "按生成时价格自动扣点" : item.scene === "single_chat" || item.scene === "group_chat" ? "按发送时价格自动结算" : "按授权价格扣点"
      return <article key={item.id} className="rounded-2xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-sm font-medium">{creditLabel(item.scene)} <span className="ml-2 text-xs font-normal text-[var(--companion-muted)]">{item.model || "型号未记录"}</span></p><p className="mt-2 text-xs text-[var(--companion-dim)]">{creditTime(item.createdAtMs)}</p></div><div className="text-right"><p className="text-sm tabular-nums text-[var(--companion-accent)]">{points(item.chargedUnits)} 点</p><p className="mt-1 text-xs text-[var(--companion-muted)]">{creditLabel(item.status)}</p></div></div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs leading-6 text-[var(--companion-muted)]"><span>{creditLabel(item.credentialSource)}</span><span>{billingDescription}</span><span>{item.delivered ? "已交付" : "尚未确认交付"}</span>{item.reservedUnits > 0 ? <span>该任务预占记录 {points(item.reservedUnits)} 点</span> : null}{item.refundedUnits > 0 ? <span className="text-[var(--companion-accent)]">已退回 {points(item.refundedUnits)} 点</span> : null}</div>
        <details className="mt-3 text-xs"><summary className="w-fit cursor-pointer py-1 text-[var(--companion-muted)]">查看账单信息</summary><dl className="mt-3 grid gap-2 break-all leading-6 text-[var(--companion-dim)]"><div><dt className="inline">操作编号：</dt><dd className="inline">{item.id}</dd></div><div><dt className="inline">价格版本：</dt><dd className="inline">{item.priceVersionId ?? "未匹配价格版本"}</dd></div><div><dt className="inline">最近更新：</dt><dd className="inline">{creditTime(item.updatedAtMs)}</dd></div></dl></details>
        {item.status === "reconciling" ? <p className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">该任务正在核对用量或交付情况。请先找回已有结果，不要反复重新生成。</p> : null}
        {item.refundedUnits > 0 ? <p className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">退点保留原额度有效期，已过期的额度不会恢复可用。此记录不代表现金退款。</p> : null}
        {stage ? <div className="mt-4 flex flex-wrap items-center gap-3"><Button type="button" variant="outline" size="sm" disabled={busyId !== null} onClick={() => { void openImage(item, stage === "purchased") }} className="rounded-full">{busyId === item.id ? "读取中…" : stage === "stored" ? "查看与下载图片" : "找回图片"}</Button>{stage === "purchased" ? <p className="text-xs leading-6 text-[var(--companion-dim)]">取回原任务结果，不重新生成或重复购买。</p> : null}</div> : null}
        {feedback?.id === item.id ? <p role={feedback.error ? "alert" : "status"} className={`mt-3 text-xs leading-6 ${feedback.error ? "text-[var(--companion-danger)]" : "text-[var(--companion-accent)]"}`}>{feedback.text}</p> : null}
      </article>
    })}
    <Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null) }}>
      <DialogContent className={`${theme.theme} dark max-h-[90svh] overflow-y-auto border border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-fg)] sm:max-w-3xl`}>
        <DialogTitle>已保存的生成图片</DialogTitle><DialogDescription className="text-[var(--companion-muted)]">这是原生成任务的结果，查看和下载不会重新生图。</DialogDescription>
        {preview ? <><img src={preview.url} alt="本次生成任务的图片" className="max-h-[65svh] w-full object-contain" /><Button asChild className="w-fit rounded-full"><a href={preview.url} download={`companion-${preview.id}.${preview.extension}`}>下载图片</a></Button></> : null}
      </DialogContent>
    </Dialog>
  </div>
}
