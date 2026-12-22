import type { AgentMemory } from "@repo/contracts"

export type MemoryFilters = {
  q: string
  status: "all" | "active" | "disabled"
  type: string
  sort: "recent" | "important" | "oldest"
}

export const defaultMemoryFilters: MemoryFilters = { q: "", status: "all", type: "", sort: "recent" }

const typeLabels: Record<string, string> = {
  preference: "喜好与习惯", preferences: "喜好与习惯", boundary: "相处边界",
  goal: "愿望与目标", fact: "关于你的事", profile: "个人信息", relationship: "相处点滴",
  event: "重要经历", routine: "日常习惯", commitment: "约定", instruction: "交流偏好",
}

export function memoryTypeLabel(type: string) {
  return typeLabels[type.toLowerCase()] ?? type
}

const formatter = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric" })
export function formatMemoryDate(value: number) {
  return Number.isFinite(value) ? formatter.format(new Date(value)) : "暂无时间记录"
}

export function memoryMatches(memory: AgentMemory, filters: MemoryFilters) {
  const q = filters.q.trim().toLocaleLowerCase()
  return memory.status !== "deleted"
    && (filters.status === "all" || memory.status === filters.status)
    && (!filters.type || filters.type === memory.type)
    && (!q || `${memory.type}\n${memory.content}`.toLocaleLowerCase().includes(q))
}
