import { and, asc, count, desc, eq, sql, type SQL } from 'drizzle-orm'
import type { AgentMemory, MyAgentMemoriesQuery, MyAgentMemoriesResponse } from '@repo/contracts'
import type { ApiDb } from '@/db/client'
import { agentConversationMessages, agentMemories } from '@/db/schema'

export async function listAgentMemoryPage(params: {
  db: ApiDb
  userId: string
  agentId: string
  query: MyAgentMemoriesQuery
}): Promise<MyAgentMemoriesResponse> {
  const { db, query } = params
  const scope = and(
    eq(agentMemories.userId, params.userId),
    eq(agentMemories.agentId, params.agentId),
    sql`${agentMemories.status} != 'deleted'`,
  )
  const filters: SQL[] = []
  if (query.q) {
    const pattern = `%${query.q.replace(/[!%_]/g, '!$&')}%`
    filters.push(sql`(${agentMemories.content} LIKE ${pattern} ESCAPE '!' OR ${agentMemories.type} LIKE ${pattern} ESCAPE '!')`)
  }
  if (query.type) filters.push(eq(agentMemories.type, query.type))
  if (query.status !== 'all') filters.push(eq(agentMemories.status, query.status))
  const filteredScope = and(scope, ...filters)
  const order = query.sort === 'important'
    ? [desc(agentMemories.importance), desc(agentMemories.updatedAtMs), desc(agentMemories.id)]
    : query.sort === 'oldest'
      ? [asc(agentMemories.createdAtMs), asc(agentMemories.id)]
      : [desc(agentMemories.updatedAtMs), desc(agentMemories.id)]

  const [rows, totalRows, countRows, typeRows] = await db.batch([
    db.select({
      id: agentMemories.id,
      agentId: agentMemories.agentId,
      type: agentMemories.type,
      content: agentMemories.content,
      importance: agentMemories.importance,
      status: agentMemories.status,
      createdAtMs: agentMemories.createdAtMs,
      updatedAtMs: agentMemories.updatedAtMs,
      // D1 batch returns object rows; joined columns need unique SQL names.
      sourceId: sql<string | null>`${agentConversationMessages.id}`.as('source_id'),
      sourceRole: sql<string | null>`${agentConversationMessages.role}`.as('source_role'),
      sourceContent: sql<string | null>`${agentConversationMessages.content}`.as('source_content'),
      sourceCreatedAtMs: sql<number | null>`${agentConversationMessages.createdAtMs}`.as('source_created_at_ms'),
    }).from(agentMemories)
      .leftJoin(agentConversationMessages, and(
        eq(agentConversationMessages.id, agentMemories.sourceMessageId),
        eq(agentConversationMessages.userId, agentMemories.userId),
        eq(agentConversationMessages.agentId, agentMemories.agentId),
      ))
      .where(filteredScope)
      .orderBy(...order)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize),
    db.select({ total: count() }).from(agentMemories).where(filteredScope),
    db.select({
      all: count(),
      active: sql<number>`coalesce(sum(case when ${agentMemories.status} = 'active' then 1 else 0 end), 0)`.mapWith(Number),
      disabled: sql<number>`coalesce(sum(case when ${agentMemories.status} = 'disabled' then 1 else 0 end), 0)`.mapWith(Number),
    }).from(agentMemories).where(scope),
    db.select({ type: agentMemories.type, count: count() }).from(agentMemories)
      .where(scope).groupBy(agentMemories.type).orderBy(desc(count()), asc(agentMemories.type)),
  ])

  const items: AgentMemory[] = rows.map((row) => ({
    id: row.id,
    agentId: row.agentId,
    type: row.type,
    content: row.content,
    importance: row.importance,
    status: row.status as AgentMemory['status'],
    sourceMessageId: row.sourceId,
    sourceMessage: row.sourceId && (row.sourceRole === 'user' || row.sourceRole === 'assistant')
      && row.sourceContent !== null && row.sourceCreatedAtMs !== null
      ? { id: row.sourceId, role: row.sourceRole, content: row.sourceContent, createdAtMs: row.sourceCreatedAtMs }
      : null,
    createdAtMs: row.createdAtMs,
    updatedAtMs: row.updatedAtMs,
  }))

  return {
    items,
    page: query.page,
    pageSize: query.pageSize,
    total: totalRows[0]?.total ?? 0,
    counts: countRows[0] ?? { all: 0, active: 0, disabled: 0 },
    types: typeRows,
  }
}
