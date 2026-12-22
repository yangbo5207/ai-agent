"use client"

import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { SubscriptionPlansPage } from './_components/subscription-plans-page'

export default function SubscriptionPlansPageRoute() {
  const { profile, session } = useAdminDashboardContext()
  return <SubscriptionPlansPage key={`${profile.id}:${session.sessionId}`} />
}
