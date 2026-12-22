"use client"

import { Button } from "@repo/ui/button"
import { DashboardShell } from "./_components/dashboard-shell"

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <DashboardShell appearance="companion" hideHeader title="页面暂时不可用">
      <div role="alert" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-[var(--companion-muted)]">这个页面暂时无法打开，可以重试或从左侧前往其他页面。</p>
        <Button type="button" onClick={reset} className="rounded-full px-5">重新加载</Button>
      </div>
    </DashboardShell>
  )
}
