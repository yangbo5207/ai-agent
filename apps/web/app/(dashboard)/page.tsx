import { Suspense } from "react"
import { DashboardShell } from "./_components/dashboard-shell"
import { InboxRoute } from "./_components/inbox/inbox-route"

export default function Page() {
  return (
    <DashboardShell appearance="companion" hideHeader title="聊天">
      <Suspense fallback={<div className="flex min-h-0 flex-1 items-center justify-center text-sm text-[var(--companion-muted)]" role="status">正在加载对话…</div>}>
        <InboxRoute />
      </Suspense>
    </DashboardShell>
  )
}
