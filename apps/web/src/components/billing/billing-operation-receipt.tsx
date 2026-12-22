"use client"

import Link from "next/link"
import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import type { BillingOperation } from "@repo/contracts"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { http } from "@/lib/http"
import { cn } from "@/lib/utils"
import { points } from "../../../app/(dashboard)/credits/_components/credit-format"
import { notifyBillingChanged } from "./billing-events"

export function BillingOperationReceipt({ operationId, className }: { operationId?: string | null; className?: string }) {
  const { profile } = useWebDashboardContext()
  const query = useQuery({
    queryKey: ["credits", profile.id, "receipt", operationId],
    queryFn: ({ signal }) => http.get<BillingOperation>(`/rpc/billing/operations/${encodeURIComponent(operationId!)}`, { signal }),
    enabled: Boolean(operationId), staleTime: 30_000, retry: false,
    refetchInterval: (state) => state.state.data?.status === "reconciling" ? 15_000 : state.state.data && ["reserved", "running"].includes(state.state.data.status) ? 2_000 : false,
  })
  const operation = query.data
  useEffect(() => {
    if (operation?.status === "settled" || operation?.status === "released") notifyBillingChanged()
  }, [operation?.id, operation?.status, operation?.chargedUnits, operation?.refundedUnits])
  if (!operationId) return null
  const label = !operation ? query.isError ? "本次费用暂未读取" : "正在读取本次费用…"
    : operation.credentialSource === "byok" ? "本次未扣平台点 · 自带密钥"
    : operation.mode === "shadow" ? "本次未扣点 · 只记录用量"
    : operation.status === "settled" ? `本次已扣 ${points(operation.chargedUnits)} 点${operation.refundedUnits ? ` · 已退回 ${points(operation.refundedUnits)} 点` : ""}`
    : operation.status === "released" ? "本次未扣点 · 预占已释放"
    : operation.status === "reconciling" ? `费用待核对 · 预占 ${points(operation.reservedUnits)} 点`
    : `本次预占 ${points(operation.reservedUnits)} 点 · 等待结算`
  return <p role="status" className={cn("flex flex-wrap items-center gap-x-3 text-[11px] leading-5 text-muted-foreground", className)}><span className="tabular-nums">{label}</span><Link href="/credits" className="underline underline-offset-4">消费记录</Link>{query.isError ? <button type="button" className="underline underline-offset-4" onClick={() => { void query.refetch() }}>刷新费用</button> : null}</p>
}
