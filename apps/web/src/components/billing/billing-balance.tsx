"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Wallet } from "lucide-react"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { creditsApi } from "../../../app/(dashboard)/credits/api"
import { points } from "../../../app/(dashboard)/credits/_components/credit-format"

export function BillingBalance() {
  const { profile } = useWebDashboardContext()
  const query = useQuery({ queryKey: ["credits", profile.id, "overview"], queryFn: ({ signal }) => creditsApi.overview(signal), staleTime: 10_000, retry: false, refetchOnWindowFocus: "always", refetchInterval: (state) => state.state.data?.account.reservedUnits ? 5_000 : 30_000 })
  const account = query.data?.account
  return <Link href="/credits" title="陪伴点余额与消费记录" aria-label={query.isError ? "余额读取失败，打开陪伴点账户" : account ? `可用余额 ${points(account.availableUnits)} 点，查看消费记录` : "查看陪伴点账户"} className="flex min-w-0 items-center gap-2 rounded-xl px-2 py-2 text-xs hover:bg-accent group-data-[collapsible=icon]:justify-center">
    <Wallet aria-hidden="true" className="size-4 shrink-0" />
    <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden"><span className="flex justify-between gap-2"><span className="text-muted-foreground">可用陪伴点</span><span className="font-medium tabular-nums">{query.isError ? "读取失败" : account ? points(account.availableUnits) : "…"}</span></span>{account && account.reservedUnits > 0 ? <span className="mt-1 block text-[10px] text-muted-foreground">预占 {points(account.reservedUnits)} 点</span> : null}</span>
  </Link>
}
