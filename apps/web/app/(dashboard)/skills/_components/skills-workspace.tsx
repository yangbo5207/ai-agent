"use client"

import Link from "next/link"
import { useRef, useState } from "react"
import { Activity, ArrowUpRight, CalendarClock, Heart, Puzzle, ShieldCheck, Sparkles } from "lucide-react"
import { SidebarTrigger } from "@repo/ui/sidebar"
import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { cn } from "@/lib/utils"
import { DashboardShell } from "../../_components/dashboard-shell"
import styles from "../../_components/inbox/inbox-theme.module.css"
import { SkillsActivity } from "./skills-activity"
import { SkillsCatalog } from "./skills-catalog"
import { SkillsPermissions } from "./skills-permissions"
import { SkillsReminders } from "./skills-reminders"

const sections = [
  { id: "catalog", label: "技能库", icon: Puzzle },
  { id: "permissions", label: "权限管理", icon: ShieldCheck },
  { id: "reminders", label: "提醒计划", icon: CalendarClock },
  { id: "activity", label: "活动记录", icon: Activity },
] as const
type SkillSection = (typeof sections)[number]["id"]

export function SkillsWorkspace() {
  const { profile } = useWebDashboardContext()
  return <SkillsSession key={profile.id} userId={profile.id} />
}

function SkillsSession({ userId }: { userId: string }) {
  const [section, setSection] = useState<SkillSection>("catalog")
  const [visited, setVisited] = useState<SkillSection[]>(["catalog"])
  const [permissionTarget, setPermissionTarget] = useState("user:")
  const [catalogReset, setCatalogReset] = useState(0)
  const buttons = useRef<Partial<Record<SkillSection, HTMLButtonElement | null>>>({})

  function openSection(next: SkillSection, moveFocus = false) {
    setVisited((current) => current.includes(next) ? current : [...current, next])
    setSection(next)
    if (moveFocus) requestAnimationFrame(() => buttons.current[next]?.focus())
  }
  function openPermissions(agentId?: string) {
    setPermissionTarget(agentId ? `agent:${agentId}` : "user:")
    openSection("permissions", true)
  }
  function openCatalog() {
    setCatalogReset((value) => value + 1)
    openSection("catalog", true)
  }

  return <DashboardShell appearance="companion" hideHeader title="陪伴技能">
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--companion-border)] px-4 sm:px-7">
      <SidebarTrigger aria-label="收缩或展开导航" className="hidden size-8 rounded-full text-[var(--companion-muted)] hover:bg-[var(--companion-hover)] lg:flex" />
      <Puzzle aria-hidden="true" className="size-4 text-[var(--companion-accent)]" /><h1 className="text-sm font-semibold tracking-wide">陪伴技能</h1>
      <Link href="/companions" className={cn(styles.textLink, "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs")}><Heart aria-hidden="true" className="size-3.5" />我的伙伴</Link>
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <section className="mb-7 flex flex-col gap-6 sm:mb-9 lg:flex-row lg:items-end lg:justify-between">
          <div><p className="flex items-center gap-2 text-[10px] tracking-[0.18em] text-[var(--companion-accent)]"><Sparkles aria-hidden="true" className="size-3.5" />从认真倾听，到一起向前</p><h2 className="mt-3 text-2xl font-medium tracking-tight sm:text-3xl">让陪伴，多一点恰好的帮助</h2><p className="mt-3 max-w-2xl text-xs leading-7 text-[var(--companion-muted)] sm:text-sm">理清心绪、拆解目标，或在约定的时间提醒你。为你的伙伴选择合适的能力，也留下舒服的边界。</p></div>
          <Link href="/" className={cn(styles.accentLink, "inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-[var(--companion-border)] px-4 py-2.5 text-xs transition-colors hover:bg-[var(--companion-hover)]")}>回到聊天<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>
        </section>
        <nav aria-label="陪伴技能管理" className="mb-6 flex gap-1 overflow-x-auto border-b border-[var(--companion-border)] [scrollbar-width:none] sm:gap-4">
          {sections.map((entry) => { const Icon = entry.icon; const selected = section === entry.id; return <button key={entry.id} ref={(node) => { buttons.current[entry.id] = node }} id={`skills-nav-${entry.id}`} type="button" aria-pressed={selected} aria-controls={`skills-panel-${entry.id}`} onClick={() => openSection(entry.id)} className={cn("relative flex shrink-0 items-center gap-2 rounded-t-lg px-3 py-4 text-xs outline-offset-[-4px] transition-colors sm:px-4", selected ? "text-[var(--companion-accent)] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[var(--companion-accent)]" : "text-[var(--companion-muted)] hover:bg-[var(--companion-panel)] hover:text-[var(--companion-fg)]")}><Icon aria-hidden="true" className="size-3.5" />{entry.label}</button> })}
        </nav>
        <section id="skills-panel-catalog" aria-labelledby="skills-nav-catalog" hidden={section !== "catalog"}>
          <SkillsCatalog userId={userId} active={section === "catalog"} resetVersion={catalogReset} onOpenPermissions={openPermissions} onSchedule={() => openSection("reminders", true)} />
        </section>
        <section id="skills-panel-permissions" aria-labelledby="skills-nav-permissions" hidden={section !== "permissions"}>
          {visited.includes("permissions") ? <SkillsPermissions userId={userId} active={section === "permissions"} targetValue={permissionTarget} onTargetChange={setPermissionTarget} onOpenReminders={() => openSection("reminders", true)} /> : null}
        </section>
        <section id="skills-panel-reminders" aria-labelledby="skills-nav-reminders" hidden={section !== "reminders"}>
          {visited.includes("reminders") ? <SkillsReminders userId={userId} active={section === "reminders"} onOpenPermissions={openPermissions} onOpenCatalog={openCatalog} /> : null}
        </section>
        <section id="skills-panel-activity" aria-labelledby="skills-nav-activity" hidden={section !== "activity"}>
          {visited.includes("activity") ? <SkillsActivity userId={userId} active={section === "activity"} /> : null}
        </section>
      </div>
    </div>
  </DashboardShell>
}
