import type { CompanionSkillBindingSource, CompanionSkillKind, CompanionSkillPermissionCode, CompanionSkillPermissionGrant, CompanionSkillScope } from "@repo/contracts"
import { BellRing, Ear, ListChecks, Scale, Search, Target, UsersRound } from "lucide-react"

export const skillIcons = {
  "active-listening": Ear, "decision-clarifier": Scale, "goal-breakdown": ListChecks,
  "group-roundtable": UsersRound, "long-term-goal-planning": Target,
  "memory-recall": Search, "goal-check-in-reminder": BellRing,
}
export const kindLabels: Record<CompanionSkillKind, string> = { prompt: "对话陪伴", workflow: "多步规划", tool: "记忆工具", background: "定时关怀" }
export const scopeLabels: Record<CompanionSkillScope, string> = { single_chat: "单聊", group_chat: "群聊", background: "定时任务" }
export const sourceLabels: Record<CompanionSkillBindingSource, string> = { default: "系统默认", user: "账号默认", agent: "伙伴设置", group: "群聊设置", conversation: "会话设置" }

export const permissionDefinitions: { skillId: string; code: CompanionSkillPermissionCode; name: string; description: string; note: string; icon: typeof Search }[] = [
  { skillId: "memory-recall", code: "memory:read", name: "检索共同记忆", description: "允许「记忆检索」技能主动查找这位伙伴与你的长期记忆，用于回答相关问题。", note: "撤销此权限仅限制检索工具，不会关闭普通聊天对已启用记忆的使用。", icon: Search },
  { skillId: "goal-check-in-reminder", code: "proactive_message:write", name: "发送站内提醒", description: "允许你安排的复盘计划，向伙伴的单聊写入一条主动提醒。", note: "仅在站内对话发送，不是浏览器或邮件通知。撤销授权不会自动取消已有计划。", icon: BellRing },
]

export function isSkillPermissionGranted(grants: CompanionSkillPermissionGrant[], userId: string, skillId: string, code: CompanionSkillPermissionCode, agentId?: string | null) {
  return grants.some((grant) => grant.status === "active" && grant.skillId === skillId && grant.permissionCode === code
    && ((grant.scopeType === "user" && grant.scopeId === userId) || (agentId && grant.scopeType === "agent" && grant.scopeId === agentId)))
}

const formatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
export function formatSkillTime(value: number) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "暂无时间记录" : formatter.format(date)
}

export function skillError(error: unknown, fallback = "操作没有完成，请稍后重试。") {
  const code = (error as { code?: string } | null)?.code
  if (code === "COMMON.NOT_FOUND") return "这项内容已不存在，请刷新后重试。"
  if (code === "AUTH.FORBIDDEN") return "当前操作未获允许，请检查技能开关与授权。"
  return error instanceof Error && /[\u4e00-\u9fff]/.test(error.message) ? error.message : fallback
}
