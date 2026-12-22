"use client"

import { useSearchParams } from "next/navigation"
import { InboxWorkspace } from "./inbox-workspace"
import { InboxEntry } from "./inbox-entry"

export function InboxRoute() {
  const searchParams = useSearchParams()
  const agentId = searchParams.get("agent") || undefined
  const companionId = searchParams.get("companion") || undefined
  const scenarioId = searchParams.get("scenario") || undefined
  if (agentId || companionId || scenarioId) return <InboxEntry key={`${agentId}:${companionId}:${scenarioId}`} agentId={agentId} companionId={companionId} scenarioId={scenarioId} />

  return <InboxWorkspace initialFilter={searchParams.get("view") === "groups" ? "groups" : "all"} />
}
