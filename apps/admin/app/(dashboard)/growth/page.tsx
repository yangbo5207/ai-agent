"use client"

import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { GrowthWorkspace } from './_components/growth-workspace'

export default function GrowthPage() {
  const { profile, session } = useAdminDashboardContext()
  return <GrowthWorkspace key={`${profile.id}:${session.sessionId}`} />
}
