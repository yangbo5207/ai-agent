"use client"

import Link from "next/link"
import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { Bot, Brain, Command, Compass, Heart, ImageIcon, Inbox, MessageCircle, PlugZap, Puzzle, Sparkles, UserRound, Wallet } from "lucide-react"

import { useWebDashboardContext } from "@/components/web-dashboard-guard"
import { BillingBalance } from "@/components/billing/billing-balance"
import { cn } from "@/lib/utils"
import { NavUser } from "./nav-user"
import companionStyles from "./inbox/inbox-theme.module.css"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@repo/ui/sidebar"

const data = {
  navMain: [
    {
      title: "Chat",
      companionTitle: "陪伴",
      url: "/",
      icon: Inbox,
    },
    {
      title: "Inspiration Studio",
      companionTitle: "灵感画室",
      url: "/gpt-image",
      icon: ImageIcon,
    },
    {
      title: "Discover",
      companionTitle: "发现伙伴",
      url: "/discover",
      icon: Compass,
    },
    {
      title: "Create Companion",
      companionTitle: "创建伙伴",
      url: "/create-agent-companion",
      icon: Bot,
    },
    {
      title: "My Companions",
      companionTitle: "我的伙伴",
      url: "/companions",
      icon: Heart,
    },
    {
      title: "Memory",
      companionTitle: "共同记忆",
      url: "/memories",
      icon: Brain,
    },
    {
      title: "Skills",
      companionTitle: "技能",
      url: "/skills",
      icon: Puzzle,
    },
    {
      title: "Credits & Usage",
      companionTitle: "陪伴点与用量",
      url: "/credits",
      icon: Wallet,
    },
    {
      title: "Plans",
      companionTitle: "订阅",
      url: "/subscription-plans",
      icon: Sparkles,
    },
    {
      title: "LLM Access",
      companionTitle: "模型连接",
      url: "/llm-access",
      icon: PlugZap,
    },
    {
      title: "Profile",
      companionTitle: "个人中心",
      url: "/profile",
      icon: UserRound,
    },
  ],
}

export function AppSidebar({
  appearance = "default",
  className,
  mobileContentClassName,
  ...props
}: React.ComponentProps<typeof Sidebar> & { appearance?: "default" | "companion" }) {
  const pathname = usePathname()
  const { setOpenMobile } = useSidebar()
  useEffect(() => { setOpenMobile(false) }, [pathname, setOpenMobile])
  const { profile } = useWebDashboardContext()
  const isCompanion = appearance === "companion"
  const tooltipClassName = cn(
    companionStyles.theme,
    "dark rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-fg)] [&_svg]:bg-[var(--companion-panel)] [&_svg]:fill-[var(--companion-panel)]",
  )

  return (
    <Sidebar
      className={cn(isCompanion
        ? "border-[var(--companion-border)] bg-[var(--companion-panel)] [&_[data-sidebar=sidebar]]:bg-[var(--companion-panel)]"
        : "!bg-[#eef0f1] [&_[data-sidebar=sidebar]]:!bg-[#eef0f1]", className)}
      mobileContentClassName={cn(isCompanion && [companionStyles.theme, "dark border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-fg)]"], mobileContentClassName)}
      collapsible="icon"
      variant="sidebar"
      {...props}
    >
      <SidebarHeader className={isCompanion ? "px-2 py-4" : undefined}>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              className={isCompanion
                ? "h-10 rounded-xl group-data-[collapsible=icon]:h-10! group-data-[collapsible=icon]:w-8! group-data-[collapsible=icon]:p-0!"
                : "group-data-[collapsible=icon]:h-12! group-data-[collapsible=icon]:w-8!"}
              tooltip={isCompanion ? { children: "Companion · 陪伴空间", className: tooltipClassName } : undefined}
            >
              <Link href="/" aria-label={isCompanion ? "Companion · 陪伴空间" : undefined}>
                <div className={cn("flex aspect-square size-8 shrink-0 items-center justify-center", isCompanion
                  ? "rounded-xl bg-[var(--companion-accent-soft)] text-[var(--companion-accent)]"
                  : "rounded-lg bg-[#27353a] text-[#d7bb89]")}>
                  {isCompanion ? <Heart className="size-4" /> : <Command className="size-4" />}
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className={cn("truncate text-[13px] font-semibold", isCompanion ? "text-[var(--companion-fg)]" : "text-[#27353a]")}>Companion</span>
                  <span className={cn("truncate text-[9px] uppercase tracking-[0.16em]", isCompanion ? "text-[var(--companion-dim)]" : "text-[#9a8d7e]")}>{isCompanion ? "陪伴空间" : "Companion Space"}</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className={isCompanion ? "overflow-x-hidden overflow-y-auto group-data-[collapsible=icon]:overflow-y-auto! [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : undefined}>
        <SidebarGroup className={isCompanion ? "px-2 py-0" : undefined}>
          <SidebarGroupContent>
            <SidebarMenu className={isCompanion ? "gap-1.5" : undefined}>
              {["/", "/discover", "/companions", "/gpt-image", "/create-agent-companion", "/memories"].flatMap((url) => data.navMain.filter((item) => item.url === url)).map((item) => {
                const isActive =
                  item.url === "/" ? pathname === "/" : pathname.startsWith(item.url)
                const title = isCompanion ? item.companionTitle : item.title
                const Icon = isCompanion && item.url === "/" ? MessageCircle : item.icon

                return (
                  <SidebarMenuItem key={item.title} className={item.url === "/create-agent-companion" ? "mt-4 border-t border-[var(--companion-border)] pt-4" : undefined}>
                    <SidebarMenuButton
                      asChild
                      className={isCompanion
                        ? cn(companionStyles.navigationLink, "h-9 rounded-xl text-[12px] transition-colors hover:bg-[var(--companion-hover)] data-[active=true]:bg-[var(--companion-accent-soft)]")
                        : "text-[13px]"}
                      tooltip={isCompanion
                        ? { children: title, className: tooltipClassName }
                        : { children: item.title, hidden: false }}
                      isActive={isActive}
                    >
                      <Link href={item.url} aria-label={isCompanion ? title : undefined}>
                        <Icon />
                        <span>{title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className={isCompanion ? "border-t border-[var(--companion-border)] px-2 py-3" : undefined}>
        <BillingBalance />
        <NavUser
          appearance={appearance}
          user={{
            name: profile.name,
            email: profile.email,
            avatarKey: profile.avatarKey,
          }}
        />
      </SidebarFooter>
    </Sidebar>
  )
}
