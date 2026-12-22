"use client"

import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { SubscriptionsPage } from './_components/subscriptions-page'

export default function SubscriptionsPageRoute() {
  const { profile, session } = useAdminDashboardContext()
  return <SubscriptionsPage key={`${profile.id}:${session.sessionId}`} />
}
