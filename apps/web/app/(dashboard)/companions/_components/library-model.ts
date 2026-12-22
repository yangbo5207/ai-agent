import type { CompanionLibraryItem } from "@repo/contracts"

export type LibraryView = "all" | "published" | "pinned" | "draft" | "archived"
export type LibrarySort = "recent" | "created" | "name"
export type LibraryVisibility = "all" | "public" | "private"
export type LibraryLayout = "grid" | "list"
export type LibraryFilters = { q: string; view: LibraryView; sort: LibrarySort; visibility: LibraryVisibility; layout: LibraryLayout }

export const libraryViews: { value: LibraryView; label: string }[] = [
  { value: "all", label: "我的伙伴" },
  { value: "published", label: "可聊天" },
  { value: "pinned", label: "已置顶" },
  { value: "draft", label: "草稿" },
  { value: "archived", label: "已归档" },
]

export function readLibraryFilters(params: { get: (key: string) => string | null }): LibraryFilters {
  return {
    q: (params.get("q") ?? "").trim().slice(0, 120),
    view: libraryViews.find((item) => item.value === params.get("view"))?.value ?? "all",
    sort: params.get("sort") === "name" ? "name" : params.get("sort") === "created" ? "created" : "recent",
    visibility: params.get("visibility") === "public" ? "public" : params.get("visibility") === "private" ? "private" : "all",
    layout: params.get("layout") === "list" ? "list" : "grid",
  }
}

export function libraryUrl(filters: LibraryFilters) {
  const params = new URLSearchParams()
  if (filters.q.trim()) params.set("q", filters.q.trim().slice(0, 120))
  if (filters.view !== "all") params.set("view", filters.view)
  if (filters.sort !== "recent") params.set("sort", filters.sort)
  if (filters.visibility !== "all") params.set("visibility", filters.visibility)
  if (filters.layout !== "grid") params.set("layout", filters.layout)
  return params.size ? `/companions?${params}` : "/companions"
}

export function matchesLibraryView(agent: CompanionLibraryItem, view: LibraryView) {
  if (view === "archived") return agent.archived
  if (agent.archived) return false
  if (view === "published" || view === "draft") return agent.status === view
  if (view === "pinned") return agent.pinned
  return true
}

const byName = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" })

export function sortLibraryAgents(a: CompanionLibraryItem, b: CompanionLibraryItem, sort: LibrarySort) {
  if (sort === "name") return byName.compare(a.name, b.name) || a.id.localeCompare(b.id)
  if (sort === "created") return b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id)
  return Number(b.pinned) - Number(a.pinned)
    || (b.lastMessageAtMs ?? b.createdAtMs) - (a.lastMessageAtMs ?? a.createdAtMs)
    || b.id.localeCompare(a.id)
}
