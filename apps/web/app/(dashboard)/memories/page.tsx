import { Suspense } from "react"
import { MemoriesWorkspace } from "./_components/memories-workspace"
import { DashboardLoading } from "../_components/dashboard-loading"

export default function MemoriesPage() {
  return <Suspense fallback={<DashboardLoading title="共同记忆" message="正在打开共同记忆…" />}><MemoriesWorkspace /></Suspense>
}
