"use client"

import type { CSSProperties, ReactNode } from "react"
import { SidebarProvider } from "@repo/ui/sidebar"
import { AppSidebar } from "./app-sidebar"
import companionStyles from "./inbox/inbox-theme.module.css"

export function DashboardFrame({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider
      className={`${companionStyles.palette} !bg-[var(--companion-bg)]`}
      defaultOpen={false}
      style={{ "--sidebar-width": "14rem", height: "100svh", minHeight: 0, overflow: "hidden" } as CSSProperties}
    >
      <AppSidebar appearance="companion" variant="sidebar" className={`${companionStyles.theme} dark`} />
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {children}
      </div>
    </SidebarProvider>
  )
}
