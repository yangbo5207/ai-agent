import type { AgentGroupChat, ConversationState, MyAgentInboxItem } from "@repo/contracts"

export type InboxFilter = "all" | "agents" | "groups"

type ConversationSummary = {
  id: string
  name: string
  preview: string
  searchText: string
  updatedAtMs: number
  pinned: boolean
  archived: boolean
  unreadCount: number
}

export type InboxConversation = ConversationSummary & (
  | { kind: "agent"; agent: MyAgentInboxItem }
  | { kind: "group"; group: AgentGroupChat }
)

export function agentConversationId(id: string) {
  return `agent:${id}`
}

export function groupConversationId(id: string) {
  return `group:${id}`
}

export function collectInboxConversations(agents: MyAgentInboxItem[], groups: AgentGroupChat[], states: ConversationState[] = []): InboxConversation[] {
  const stateById = new Map(states.map((state) => [`${state.kind}:${state.targetId}`, state]))
  function stateFor(id: string) {
    const state = stateById.get(id)
    return { pinned: state?.pinned ?? false, archived: state?.archived ?? false, unreadCount: state?.unreadCount ?? 0 }
  }
  const conversations: InboxConversation[] = agents.map((agent) => ({
    id: agentConversationId(agent.id),
    kind: "agent",
    agent,
    name: agent.name,
    preview: agent.lastAssistantMessage || agent.profileNote,
    searchText: [agent.name, agent.headline, agent.profileNote, agent.lastAssistantMessage].join(" ").toLocaleLowerCase(),
    updatedAtMs: agent.updatedAtMs,
    ...stateFor(agentConversationId(agent.id)),
  }))

  for (const group of groups) {
    const latest = group.latestMessage
    const preview = latest
      ? `${latest.senderType === "user" ? "你" : latest.senderType === "agent" ? latest.agentName ?? "伙伴" : "群消息"}：${latest.content}`
      : `${group.members.length} 位伙伴，一起开启新的话题。`
    conversations.push({
      id: groupConversationId(group.id),
      kind: "group",
      group,
      name: group.title,
      preview,
      searchText: [group.title, group.summary, preview, ...group.members.map((member) => member.name)].join(" ").toLocaleLowerCase(),
      updatedAtMs: group.lastMessageAtMs ?? group.updatedAtMs,
      ...stateFor(groupConversationId(group.id)),
    })
  }

  return conversations.sort((left, right) => Number(right.pinned) - Number(left.pinned) || right.updatedAtMs - left.updatedAtMs || left.id.localeCompare(right.id))
}
