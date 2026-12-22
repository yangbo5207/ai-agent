import {
  BizCode,
  CreateMyAgentCompanionRequestSchema,
  type CompanionLibraryItem,
  type UpdateCompanionLibraryRequest,
} from '@repo/contracts'
import { AppError } from '@/lib/app-error'

type CompanionTarget = { userId: string; agentId: string }
type LibraryRow = Omit<CompanionLibraryItem, 'pinned' | 'archived'> & { pinned: number; archived: number }
type StartProfile = {
  name: string
  headline: string | null
  description: string | null
  storyBackground: string | null
  personalityPrompt: string | null
  tonePrompt: string | null
  guardrailsPrompt: string | null
  openingMessage: string | null
  imageKey: string | null
  visibility: string | null
  status: CompanionLibraryItem['status']
}

const librarySelect = `SELECT a.id, a.name, COALESCE(a.headline, '') AS headline,
    COALESCE(a.description, '') AS description, a.image_key AS imageKey,
    CASE WHEN a.visibility = 'public' THEN 'public' ELSE 'private' END AS visibility,
    a.status, a.source_agent_id AS sourceAgentId,
    a.created_at_ms AS createdAtMs, a.updated_at_ms AS updatedAtMs,
    (SELECT m.content FROM agent_conversation_messages m
      WHERE m.user_id = a.user_id AND m.agent_id = a.id
      ORDER BY m.created_at_ms DESC, m.id DESC LIMIT 1) AS lastMessage,
    (SELECT m.created_at_ms FROM agent_conversation_messages m
      WHERE m.user_id = a.user_id AND m.agent_id = a.id
      ORDER BY m.created_at_ms DESC, m.id DESC LIMIT 1) AS lastMessageAtMs,
    (SELECT COUNT(*) FROM agent_conversation_messages m
      WHERE m.user_id = a.user_id AND m.agent_id = a.id) AS messageCount,
    COALESCE(p.pinned, 0) AS pinned,
    CASE WHEN a.status = 'archived' OR COALESCE(p.archived, 0) = 1 THEN 1 ELSE 0 END AS archived
  FROM user_agent_companions a
  LEFT JOIN conversation_preferences p ON p.user_id = a.user_id AND p.kind = 'agent' AND p.target_id = a.id
  WHERE a.user_id = ?`

function toLibraryItem(row: LibraryRow): CompanionLibraryItem {
  return { ...row, pinned: Boolean(row.pinned), archived: Boolean(row.archived) }
}

export async function listCompanionLibrary(db: D1Database, userId: string) {
  const rows = await db.prepare(`${librarySelect} ORDER BY a.updated_at_ms DESC, a.id DESC`)
    .bind(userId).all<LibraryRow>()
  return rows.results.map(toLibraryItem)
}

export async function requireLibraryCompanion(db: D1Database, target: CompanionTarget) {
  const row = await db.prepare(`${librarySelect} AND a.id = ?`)
    .bind(target.userId, target.agentId).first<LibraryRow>()
  if (!row) throw new AppError(BizCode.COMMON_NOT_FOUND, '伙伴不存在或无权访问', 404)
  return toLibraryItem(row)
}

function preferencesStatement(
  db: D1Database,
  target: CompanionTarget,
  payload: Pick<UpdateCompanionLibraryRequest, 'pinned' | 'archived'>,
  now: number,
  publishedOnly = false,
) {
  const assignments = ['updated_at_ms = excluded.updated_at_ms']
  if (payload.pinned !== undefined) assignments.push('pinned = excluded.pinned')
  if (payload.archived !== undefined) assignments.push('archived = excluded.archived')
  // INSERT ... SELECT repeats ownership inside the transaction and leaves the
  // other preference fields, including the read cursor, untouched on conflict.
  return db.prepare(`INSERT INTO conversation_preferences
    (user_id, kind, target_id, pinned, archived, updated_at_ms)
    SELECT user_id, 'agent', id, ?, ?, ? FROM user_agent_companions
    WHERE user_id = ? AND id = ?${publishedOnly ? " AND status = 'published'" : ''}
    ON CONFLICT(user_id, kind, target_id) DO UPDATE SET ${assignments.join(', ')}`)
    .bind(Number(payload.pinned ?? false), Number(payload.archived ?? false), now, target.userId, target.agentId)
}

export async function updateCompanionLibrary(
  db: D1Database,
  target: CompanionTarget,
  payload: UpdateCompanionLibraryRequest,
) {
  await requireLibraryCompanion(db, target)
  const now = Date.now()
  const statements: D1PreparedStatement[] = []
  if (payload.archived === false) {
    // Older companions used the role status for archiving. Modern archiving is
    // only a conversation preference, so restoring also repairs that old state.
    statements.push(db.prepare(`UPDATE user_agent_companions
      SET status = 'published', archived_at_ms = NULL,
        published_at_ms = COALESCE(published_at_ms, ?), updated_at_ms = ?
      WHERE user_id = ? AND id = ? AND status = 'archived'`)
      .bind(now, now, target.userId, target.agentId))
  }
  if (payload.visibility !== undefined) {
    statements.push(db.prepare(`UPDATE user_agent_companions
      SET visibility = ?, updated_at_ms = ? WHERE user_id = ? AND id = ?
        AND (visibility IS NULL OR visibility != ?)`)
      .bind(payload.visibility, now, target.userId, target.agentId, payload.visibility))
  }
  if (payload.pinned !== undefined || payload.archived !== undefined) {
    statements.push(preferencesStatement(db, target, payload, now))
  }
  await db.batch(statements)
  return requireLibraryCompanion(db, target)
}

export async function startLibraryCompanion(db: D1Database, target: CompanionTarget) {
  const profile = await db.prepare(`SELECT name, headline, description, story_background AS storyBackground,
    personality_prompt AS personalityPrompt, tone_prompt AS tonePrompt, guardrails_prompt AS guardrailsPrompt,
    opening_message AS openingMessage, image_key AS imageKey, visibility, status
    FROM user_agent_companions WHERE user_id = ? AND id = ?`)
    .bind(target.userId, target.agentId).first<StartProfile>()
  if (!profile) throw new AppError(BizCode.COMMON_NOT_FOUND, '伙伴不存在或无权访问', 404)

  const now = Date.now()
  const statements: D1PreparedStatement[] = []
  if (profile.status !== 'published') {
    const parsed = CreateMyAgentCompanionRequestSchema.safeParse({
      ...profile,
      visibility: profile.visibility ?? 'private',
      status: 'published',
    })
    if (!parsed.success) {
      throw new AppError(BizCode.COMMON_INVALID_REQUEST, '伙伴设定尚未完整，请先编辑并补全人设后再开始聊天', 400)
    }
    // Compare the validated fields again inside D1's transaction. A concurrent
    // edit must not cause us to publish a different, possibly incomplete draft.
    statements.push(db.prepare(`UPDATE user_agent_companions
      SET status = 'published', archived_at_ms = NULL,
        published_at_ms = COALESCE(published_at_ms, ?), updated_at_ms = ?
      WHERE user_id = ? AND id = ? AND status = ?
        AND name IS ? AND headline IS ? AND description IS ? AND story_background IS ?
        AND personality_prompt IS ? AND tone_prompt IS ? AND guardrails_prompt IS ?
        AND opening_message IS ? AND image_key IS ? AND visibility IS ?`)
      .bind(now, now, target.userId, target.agentId, profile.status,
        profile.name, profile.headline, profile.description, profile.storyBackground,
        profile.personalityPrompt, profile.tonePrompt, profile.guardrailsPrompt,
        profile.openingMessage, profile.imageKey, profile.visibility))
  }
  statements.push(preferencesStatement(db, target, { archived: false }, now, true))
  await db.batch(statements)
  const updated = await requireLibraryCompanion(db, target)
  if (updated.status !== 'published') {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '伙伴设定刚刚发生变化，请刷新后重试', 409)
  }
  return { agentId: updated.id }
}
