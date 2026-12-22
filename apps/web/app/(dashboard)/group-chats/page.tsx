"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { DashboardShell } from "../_components/dashboard-shell"

export default function GroupChatsPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace("/?view=groups")
  }, [router])

  return (
    <DashboardShell appearance="companion" hideHeader title="群聊">
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-sm">
      <p role="status">正在进入首页群聊…</p>
      <Link className="underline underline-offset-4" href="/?view=groups" replace>立即进入</Link>
    </div>
    </DashboardShell>
  )
}
