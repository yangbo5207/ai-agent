"use client"

import { WebDashboardGuard } from '@/components/web-dashboard-guard'
import { DashboardFrame } from './_components/dashboard-frame'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <WebDashboardGuard><DashboardFrame>{children}</DashboardFrame></WebDashboardGuard>
}
