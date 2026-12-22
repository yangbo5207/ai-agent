import { DashboardShell } from "./dashboard-shell"

export function DashboardLoading({ title = "陪伴空间", message = "正在打开页面…" }: { title?: string; message?: string }) {
  return (
    <DashboardShell appearance="companion" hideHeader title={title}>
      <div role="status" className="flex min-h-0 flex-1 items-center justify-center px-6 text-sm text-[var(--companion-muted)]">
        {message}
      </div>
    </DashboardShell>
  )
}
