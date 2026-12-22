import { Suspense } from "react"
import { DiscoverWorkspace } from "./_components/discover-workspace"
import { DashboardLoading } from "../_components/dashboard-loading"

export default function DiscoverPage() {
  return <Suspense fallback={<DashboardLoading title="发现伙伴" message="正在打开伙伴广场…" />}><DiscoverWorkspace /></Suspense>
}
