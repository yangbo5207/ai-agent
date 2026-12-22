import { z } from 'zod'
import {
  BizCode,
  ConversationKindSchema,
  type ChatHistoryMessage,
  type ConversationContextResponse,
  type ConversationKind,
  type ConversationSearchResponse,
  type ConversationSearchResult,
  type ConversationState,
  type UpdateConversationRequest,
} from '@repo/contracts'
import { AppError } from '@/lib/app-error'

type Target = { userId: string; kind: ConversationKind; targetId: string }
type MessageCursor = { createdAtMs: number; id: string }
type StateRow = Omit<ConversationState, 'pinned' | 'archived'> & { pinned: number; archived: number }

const CursorSchema = z.object({
  version: z.literal(1),
  createdAtMs: z.number().int().nonnegative(),
  id: z.string().min(1).max(200),
  kind: ConversationKindSchema,
  targetId: z.string().min(1).max(200),
  query: z.string().max(200).optional(),
  filterKind: ConversationKindSchema.optional(),
  filterTargetId: z.string().max(200).optional(),
})

function encodeCursor(value: Omit<z.infer<typeof CursorSchema>, 'version'>) {
  return encodeURIComponent(JSON.stringify({ version: 1, ...value }))
}

function decodeCursor(value: string) {
  try {
    return CursorSchema.parse(JSON.parse(decodeURIComponent(value)))
  } catch {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '消息游标无效，请重新搜索', 400)
  }
}

// All identifiers below are selected from these fixed definitions. User input is
// always bound as a SQL parameter, including LIKE patterns and composite cursors.
function source(kind: ConversationKind) {
  return kind === 'agent'
    ? {
      table: 'agent_conversation_messages',
      targetColumn: 'agent_id',
      incoming: "m.role = 'assistant'",
      role: 'm.role',
      title: 'a.name',
      sender: "CASE m.role WHEN 'user' THEN '我' WHEN 'system' THEN '系统' ELSE a.name END",
      image: "CASE WHEN m.role = 'assistant' THEN a.image_key ELSE NULL END",
      joins: 'INNER JOIN user_agent_companions a ON a.id = m.agent_id AND a.user_id = m.user_id',
    }
    : {
      table: 'agent_group_chat_messages',
      targetColumn: 'group_chat_id',
      incoming: "m.sender_type = 'agent'",
      role: "CASE m.sender_type WHEN 'agent' THEN 'assistant' ELSE m.sender_type END",
      title: 'g.title',
      sender: "CASE m.sender_type WHEN 'user' THEN '我' WHEN 'system' THEN '系统' ELSE COALESCE(a.name, '群成员') END",
      image: "CASE WHEN m.sender_type = 'agent' THEN a.image_key ELSE NULL END",
      joins: 'INNER JOIN agent_group_chats g ON g.id = m.group_chat_id AND g.user_id = m.user_id LEFT JOIN user_agent_companions a ON a.id = m.agent_id AND a.user_id = m.user_id',
    }
}

export async function requireOwnedConversation(db: D1Database, target: Target) {
  const table = target.kind === 'agent' ? 'user_agent_companions' : 'agent_group_chats'
  const title = target.kind === 'agent' ? 'name' : 'title'
  const row = await db.prepare(`SELECT ${title} AS title FROM ${table} WHERE user_id = ? AND id = ?`)
    .bind(target.userId, target.targetId).first<{ title: string }>()
  if (!row) throw new AppError(BizCode.COMMON_NOT_FOUND, '会话不存在或无权访问', 404)
  return row
}

function stateSelect(kind: ConversationKind, targetId?: string) {
  const table = kind === 'agent' ? 'user_agent_companions' : 'agent_group_chats'
  const definition = source(kind)
  const archived = kind === 'agent'
    ? "CASE WHEN t.status = 'archived' OR COALESCE(p.archived, 0) = 1 THEN 1 ELSE 0 END"
    : 'COALESCE(p.archived, 0)'
  return `SELECT '${kind}' AS kind, t.id AS targetId,
    COALESCE(p.pinned, 0) AS pinned, ${archived} AS archived,
    (SELECT COUNT(*) FROM ${definition.table} m
      WHERE m.user_id = t.user_id AND m.${definition.targetColumn} = t.id
        AND ${definition.incoming} AND m.status = 'completed'
        AND (p.read_created_at_ms IS NULL OR m.created_at_ms > p.read_created_at_ms
          OR (m.created_at_ms = p.read_created_at_ms AND m.id > COALESCE(p.read_message_id, '')))
    ) AS unreadCount
    FROM ${table} t LEFT JOIN conversation_preferences p
      ON p.user_id = t.user_id AND p.kind = '${kind}' AND p.target_id = t.id
    WHERE t.user_id = ?${targetId === undefined ? '' : ' AND t.id = ?'}`
}

function toState(row: StateRow): ConversationState {
  return { ...row, pinned: Boolean(row.pinned), archived: Boolean(row.archived) }
}

export async function listConversationStates(db: D1Database, userId: string) {
  const result = await db.prepare(`${stateSelect('agent')} UNION ALL ${stateSelect('group')}`)
    .bind(userId, userId).all<StateRow>()
  return result.results.map(toState)
}

export async function getConversationState(db: D1Database, target: Target) {
  const row = await db.prepare(stateSelect(target.kind, target.targetId))
    .bind(target.userId, target.targetId).first<StateRow>()
  if (!row) throw new AppError(BizCode.COMMON_NOT_FOUND, '会话不存在或无权访问', 404)
  return toState(row)
}

export async function updateConversation(db: D1Database, target: Target, payload: UpdateConversationRequest) {
  const now = Date.now()
  const updates = ['updated_at_ms = excluded.updated_at_ms']
  if (payload.pinned !== undefined) updates.push('pinned = excluded.pinned')
  if (payload.archived !== undefined) updates.push('archived = excluded.archived')
  const statements = [db.prepare(`INSERT INTO conversation_preferences
    (user_id, kind, target_id, pinned, archived, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, kind, target_id) DO UPDATE SET ${updates.join(', ')}`)
    .bind(target.userId, target.kind, target.targetId, Number(payload.pinned ?? false), Number(payload.archived ?? false), now)]

  if (target.kind === 'agent' && payload.archived === false) {
    // Legacy companions stored archive state on the role itself. Restore both
    // representations together, preserving the original publication time.
    statements.push(db.prepare(`UPDATE user_agent_companions
      SET status = 'published', archived_at_ms = NULL,
        published_at_ms = COALESCE(published_at_ms, ?), updated_at_ms = ?
      WHERE user_id = ? AND id = ? AND status = 'archived'`)
      .bind(now, now, target.userId, target.targetId))
  }

  if (target.kind === 'group' && (payload.title !== undefined || payload.imageKey !== undefined)) {
    const assignments = ['updated_at_ms = ?']
    const values: (string | number | null)[] = [now]
    if (payload.title !== undefined) { assignments.push('title = ?'); values.push(payload.title) }
    if (payload.imageKey !== undefined) { assignments.push('image_key = ?'); values.push(payload.imageKey) }
    statements.push(db.prepare(`UPDATE agent_group_chats SET ${assignments.join(', ')} WHERE user_id = ? AND id = ?`)
      .bind(...values, target.userId, target.targetId))
  }
  // D1 batches keep preferences and any companion/group state changes atomic.
  await db.batch(statements)
}

export async function markConversationRead(db: D1Database, target: Target, messageId: string) {
  const definition = source(target.kind)
  const message = await db.prepare(`SELECT m.id, m.created_at_ms AS createdAtMs
    FROM ${definition.table} m WHERE m.user_id = ? AND m.${definition.targetColumn} = ?
    AND m.id = ? AND ${definition.incoming} AND m.status = 'completed'`)
    .bind(target.userId, target.targetId, messageId).first<MessageCursor>()
  if (!message) throw new AppError(BizCode.COMMON_NOT_FOUND, '要标记的回复不存在或尚未保存', 404)

  // Move only to the actual persisted reply the client observed. The conditional
  // UPSERT is atomic: delayed requests from another tab can never rewind it.
  await db.prepare(`INSERT INTO conversation_preferences
    (user_id, kind, target_id, read_created_at_ms, read_message_id, updated_at_ms)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, kind, target_id) DO UPDATE SET
      read_created_at_ms = excluded.read_created_at_ms,
      read_message_id = excluded.read_message_id,
      updated_at_ms = excluded.updated_at_ms
    WHERE conversation_preferences.read_created_at_ms IS NULL
      OR excluded.read_created_at_ms > conversation_preferences.read_created_at_ms
      OR (excluded.read_created_at_ms = conversation_preferences.read_created_at_ms
        AND excluded.read_message_id > COALESCE(conversation_preferences.read_message_id, ''))`)
    .bind(target.userId, target.kind, target.targetId, message.createdAtMs, message.id, Date.now()).run()
}

export async function searchConversationMessages(db: D1Database, params: {
  userId: string
  query: string
  kind?: ConversationKind
  targetId?: string
  cursor?: string
}): Promise<ConversationSearchResponse> {
  const cursor = params.cursor ? decodeCursor(params.cursor) : null
  if (cursor && (cursor.query !== params.query || cursor.filterKind !== params.kind || cursor.filterTargetId !== params.targetId)) {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '搜索条件已改变，请重新搜索', 400)
  }
  const pattern = `%${params.query.replace(/[!%_]/g, (value) => `!${value}`)}%`
  const values: (string | number)[] = []
  const kinds: ConversationKind[] = params.kind ? [params.kind] : ['agent', 'group']
  const selects = kinds.map((kind) => {
    const definition = source(kind)
    values.push(params.userId, pattern)
    if (params.targetId) values.push(params.targetId)
    return `SELECT '${kind}' AS kind, m.${definition.targetColumn} AS targetId,
      ${definition.title} AS conversationTitle, m.id AS messageId,
      ${definition.sender} AS senderName, m.content, m.created_at_ms AS createdAtMs
      FROM ${definition.table} m ${definition.joins}
      WHERE m.user_id = ? AND m.content LIKE ? ESCAPE '!'
      ${params.targetId ? `AND m.${definition.targetColumn} = ?` : ''}`
  })
  const cursorWhere = cursor
    ? 'WHERE createdAtMs < ? OR (createdAtMs = ? AND messageId < ?) OR (createdAtMs = ? AND messageId = ? AND kind < ?)'
    : ''
  if (cursor) values.push(cursor.createdAtMs, cursor.createdAtMs, cursor.id, cursor.createdAtMs, cursor.id, cursor.kind)
  const result = await db.prepare(`SELECT * FROM (${selects.join(' UNION ALL ')}) ${cursorWhere}
    ORDER BY createdAtMs DESC, messageId DESC, kind DESC LIMIT 41`)
    .bind(...values).all<ConversationSearchResult>()
  const items = result.results.slice(0, 40)
  const last = items.at(-1)
  return {
    items,
    nextCursor: result.results.length > 40 && last ? encodeCursor({
      createdAtMs: last.createdAtMs, id: last.messageId, kind: last.kind, targetId: last.targetId,
      query: params.query, filterKind: params.kind, filterTargetId: params.targetId,
    }) : null,
  }
}

async function historyPage(db: D1Database, target: Target, options: {
  pivot?: MessageCursor
  direction: 'before' | 'after'
  limit: number
}) {
  const definition = source(target.kind)
  const operator = options.direction === 'before' ? '<' : '>'
  const order = options.direction === 'before' ? 'DESC' : 'ASC'
  const values: (string | number)[] = [target.userId, target.targetId]
  if (options.pivot) values.push(options.pivot.createdAtMs, options.pivot.createdAtMs, options.pivot.id)
  values.push(options.limit)
  const result = await db.prepare(`SELECT m.id, ${definition.role} AS role, m.content,
    m.created_at_ms AS createdAtMs, ${definition.sender} AS senderName, ${definition.image} AS imageKey
    FROM ${definition.table} m ${definition.joins}
    WHERE m.user_id = ? AND m.${definition.targetColumn} = ?
    ${options.pivot ? `AND (m.created_at_ms ${operator} ? OR (m.created_at_ms = ? AND m.id ${operator} ?))` : ''}
    ORDER BY m.created_at_ms ${order}, m.id ${order} LIMIT ?`)
    .bind(...values).all<ChatHistoryMessage>()
  return options.direction === 'before' ? result.results.reverse() : result.results
}

export async function getConversationContext(db: D1Database, target: Target, params: {
  messageId?: string
  before?: string
  after?: string
}): Promise<ConversationContextResponse> {
  const conversation = await requireOwnedConversation(db, target)
  let messages: ChatHistoryMessage[]
  if (params.messageId) {
    const definition = source(target.kind)
    const pivot = await db.prepare(`SELECT m.id, ${definition.role} AS role, m.content,
      m.created_at_ms AS createdAtMs, ${definition.sender} AS senderName, ${definition.image} AS imageKey
      FROM ${definition.table} m ${definition.joins}
      WHERE m.user_id = ? AND m.${definition.targetColumn} = ? AND m.id = ?`)
      .bind(target.userId, target.targetId, params.messageId).first<ChatHistoryMessage>()
    if (!pivot) throw new AppError(BizCode.COMMON_NOT_FOUND, '消息不存在或无权访问', 404)
    const [before, after] = await Promise.all([
      historyPage(db, target, { pivot, direction: 'before', limit: 20 }),
      historyPage(db, target, { pivot, direction: 'after', limit: 20 }),
    ])
    messages = [...before, pivot, ...after]
  } else {
    const value = params.before ?? params.after
    const cursor = value ? decodeCursor(value) : undefined
    if (cursor && (cursor.kind !== target.kind || cursor.targetId !== target.targetId || cursor.query !== undefined)) {
      throw new AppError(BizCode.COMMON_INVALID_REQUEST, '游标不属于当前会话', 400)
    }
    messages = await historyPage(db, target, { pivot: cursor, direction: params.after ? 'after' : 'before', limit: 40 })
  }

  const first = messages[0]
  const last = messages.at(-1)
  const [older, newer] = first && last ? await Promise.all([
    historyPage(db, target, { pivot: first, direction: 'before', limit: 1 }),
    historyPage(db, target, { pivot: last, direction: 'after', limit: 1 }),
  ]) : [[], []]
  const cursorFor = (message: ChatHistoryMessage) => encodeCursor({
    id: message.id, createdAtMs: message.createdAtMs, kind: target.kind, targetId: target.targetId,
  })
  return {
    kind: target.kind,
    targetId: target.targetId,
    conversationTitle: conversation.title,
    messages,
    beforeCursor: first && older.length ? cursorFor(first) : null,
    afterCursor: last && newer.length ? cursorFor(last) : null,
  }
}
