import { Suspense } from "react"

import { DashboardShell } from "../../_components/dashboard-shell"
import { AgentDetailClient } from "./_components/agent-detail-client"

function AgentDetailFallback() {
  return (
    <DashboardShell appearance="companion" hideHeader title="编辑伙伴">
      <div role="status" className="flex flex-1 items-center justify-center text-sm text-[var(--companion-muted)]">正在加载伙伴资料…</div>
    </DashboardShell>
  )
}

export default function AgentDetailPage() {
  return (
    <Suspense fallback={<AgentDetailFallback />}>
      <AgentDetailClient />
    </Suspense>
  )
}
