import { Suspense } from "react"
import { DashboardShell } from "../../_components/dashboard-shell"
import { DiscoverDetail, DiscoverDetailLoading } from "../_components/discover-detail"

export default function DiscoverDetailPage() {
  return (
    <DashboardShell appearance="companion" hideHeader title="认识伙伴">
      <Suspense fallback={<DiscoverDetailLoading />}>
        <DiscoverDetail />
      </Suspense>
    </DashboardShell>
  )
}
