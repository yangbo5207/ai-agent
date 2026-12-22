import { Suspense } from "react"
import { CompanionsWorkspace } from "./_components/companions-workspace"
import { DashboardLoading } from "../_components/dashboard-loading"

export default function CompanionsPage() {
  return <Suspense fallback={<DashboardLoading title="我的伙伴" message="正在打开我的伙伴…" />}><CompanionsWorkspace /></Suspense>
}
