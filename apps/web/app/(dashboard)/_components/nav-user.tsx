"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import {
  BadgeCheck,
  PlugZap,
  Puzzle,
  Share2,
  ChevronsUpDown,
  CreditCard,
  Sparkles,
} from "lucide-react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@repo/ui/sidebar"
import { UserAvatar } from "@/components/user-avatar"
import { cn } from "@/lib/utils"
import companionStyles from "./inbox/inbox-theme.module.css"

export function NavUser({
  user,
  appearance = "default",
}: {
  appearance?: "default" | "companion"
  user: {
    name: string
    email: string
    avatarKey: string | null
  }
}) {
  const { isMobile } = useSidebar()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  useEffect(() => { setOpen(false) }, [pathname])
  const isCompanion = appearance === "companion"
  const avatarUser = {
    name: user.name,
    email: user.email,
    avatarKey: user.avatarKey,
  }
  const avatar = isCompanion ? (
    <span className="flex shrink-0 overflow-hidden rounded-full [&>*]:rounded-full [&>*]:border-[var(--companion-border)] [&>span]:bg-[var(--companion-accent-soft)] [&>span]:text-[var(--companion-accent)]">
      <UserAvatar user={avatarUser} size="sm" />
    </span>
  ) : <UserAvatar user={avatarUser} size="sm" />

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={isCompanion ? `${user.name}的账户菜单` : undefined}
              className={cn("data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground md:h-8 md:p-0", isCompanion && "rounded-xl text-[var(--companion-muted)] hover:text-[var(--companion-fg)] group-data-[collapsible=icon]:p-0!")}
              tooltip={isCompanion ? {
                children: "账户菜单",
                className: cn(companionStyles.theme, "dark rounded-xl border border-[var(--companion-border)] bg-[var(--companion-panel)] text-[var(--companion-fg)] [&_svg]:bg-[var(--companion-panel)] [&_svg]:fill-[var(--companion-panel)]"),
              } : undefined}
            >
              {avatar}
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.name}</span>
                <span className={cn("truncate text-xs", isCompanion && "text-[var(--companion-dim)]")}>{user.email}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className={cn("w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg", isCompanion && [companionStyles.theme, "dark rounded-2xl border-[var(--companion-border)] bg-[var(--companion-panel)] p-2 text-[var(--companion-fg)] [&_[data-slot=dropdown-menu-item]]:rounded-lg"])}
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                {avatar}
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className={cn("truncate text-xs", isCompanion && "text-[var(--companion-dim)]")}>{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link href="/subscription-plans">
                  <Sparkles />
                  {isCompanion ? "升级订阅" : "Upgrade to Pro"}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <BadgeCheck />
                  {isCompanion ? "个人中心" : "Account"}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/credits">
                  <CreditCard />
                  {isCompanion ? "陪伴点与用量" : "Credits & Usage"}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/shares"><Share2 />我的分享</Link></DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">高级设置</DropdownMenuLabel>
            <DropdownMenuGroup>
              <DropdownMenuItem asChild><Link href="/llm-access"><PlugZap />模型连接</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/skills"><Puzzle />技能</Link></DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
