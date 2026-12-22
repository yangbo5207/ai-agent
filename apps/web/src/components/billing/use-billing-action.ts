"use client"

import { useCallback, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { BillingQuoteQuery, BillingQuoteResponse } from "@repo/contracts"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { readClientSession } from "@/auth/client-session"
import { http } from "@/lib/http"
import { creditsApi } from "../../../app/(dashboard)/credits/api"
import { notifyBillingChanged } from "./billing-events"

export function useBillingAction({ pending = false, ...input }: BillingQuoteQuery & { pending?: boolean }) {
  const { profile, session } = useWebDashboardContext()
  const client = useQueryClient()
  const image = input.scene === "image" || input.scene === "image_generation"
  const directBilling = image || input.scene === "single_chat" || input.scene === "group_chat"
  const [consentOpen, setConsentOpen] = useState(false)
  const [consentQuote, setConsentQuote] = useState<BillingQuoteResponse | null>(null)
  const query = useQuery({
    queryKey: ["credits", profile.id, "quote", input.scene, input.credentialSource],
    queryFn: ({ signal }) => http.get<BillingQuoteResponse>("/rpc/billing/quote", { params: input, signal }),
    staleTime: 10_000, retry: false, refetchOnWindowFocus: "always",
    refetchInterval: (state) => pending ? 2_000 : state.state.data?.pendingOperations ? 15_000 : 30_000,
  })
  const refresh = useCallback(async () => {
    await client.invalidateQueries({ queryKey: ["credits", profile.id] })
  }, [client, profile.id])
  const sameSession = () => {
    const current = readClientSession()?.session
    return current?.userId === profile.id && current.sessionId === session.sessionId
  }
  const ensureReady = async () => {
    const current = await query.refetch()
    if (!sameSession()) {
      if (directBilling) throw new Error("当前账户已变化，请重新打开页面后再试。")
      return false
    }
    if (current.error || !current.data) {
      if (directBilling) throw current.error ?? new Error("暂时无法读取费用与余额，请稍后重试。")
      return false
    }
    if (directBilling) {
      if (!current.data.canProceed) throw new Error(current.data.message || "暂时无法发起请求，请查看费用与余额提示。")
      return true
    }
    if (["consent_required", "limit_exceeded"].includes(current.data.blockingReason)) {
      setConsentQuote(current.data)
      setConsentOpen(true)
    }
    return current.data.canProceed
  }
  const approve = async (priceVersionId: string, maxOperationUnits: number) => {
    if (directBilling) throw new Error("聊天和生图按当前价格自动计费，无需单独授权。")
    const current = await query.refetch()
    if (!sameSession() || current.error || !current.data) throw new Error("无法核对当前账户，请刷新后重试。")
    if (current.data.priceVersionId !== priceVersionId || current.data.reserveUnits > maxOperationUnits) throw new Error("费用已更新，请关闭窗口并重新确认。")
    if (!Number.isSafeInteger(maxOperationUnits) || maxOperationUnits < 1 || maxOperationUnits > 1_000_000_000) throw new Error("消费上限无效。")
    const account = current.data.account
    const result = await creditsApi.consent({
      maxOperationUnits: Math.max(account.maxOperationUnits, maxOperationUnits),
      priceVersionIds: [...new Set([...account.priceVersionIds, priceVersionId])],
    })
    client.setQueryData(["credits", profile.id, "overview"], result)
    notifyBillingChanged()
    await refresh()
    setConsentOpen(false)
  }
  return {
    data: query.data, error: query.error, loading: query.isPending, refreshing: query.isFetching,
    blocked: query.isError || !query.data?.canProceed,
    refresh, ensureReady, approve, image, directBilling, consentOpen: !directBilling && consentOpen, consentQuote: directBilling ? null : consentQuote,
    setConsentOpen: (open: boolean) => { if (directBilling) return; if (open && query.data) setConsentQuote(query.data); setConsentOpen(open) },
  }
}

export type BillingAction = ReturnType<typeof useBillingAction>
