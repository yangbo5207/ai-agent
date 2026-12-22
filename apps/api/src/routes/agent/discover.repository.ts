import { z } from 'zod'
import {
  BizCode,
  DiscoverSortSchema,
  type DiscoverAgent,
  type DiscoverAgentDetail,
  type DiscoverFavoriteResponse,
  type DiscoverListQuery,
  type DiscoverListResponse,
} from '@repo/contracts'
import { AppError } from '@/lib/app-error'

type DiscoverRow = {
  id: string
  name: string
  headline: string | null
  description: string | null
  storyBackground: string | null
  openingMessage: string | null
  imageKey: string | null
  creatorName: string
  isOwn: number
  isFavorite: number
  favoriteCount: number
  adoptionCount: number
  ownedAgentId: string | null
  publishedAtMs: number
}

export type DiscoverSource = {
  id: string
  userId: string
  imageKey: string | null
}

const pageSize = 24
const publicCondition = "a.visibility = 'public' AND a.status = 'published' AND u.status = 'active'"
const sourceJoins = 'FROM user_agent_companions a INNER JOIN users u ON u.id = a.user_id'

const cursorSchema = z.object({
  version: z.literal(1),
  userId: z.string().min(1).max(200),
  q: z.string().max(120),
  sort: DiscoverSortSchema,
  favorites: z.boolean(),
  id: z.string().min(1).max(200),
  publishedAtMs: z.number().int().nonnegative(),
  favoriteCount: z.number().int().nonnegative(),
})

function parseCursor(value: string, userId: string, query: DiscoverListQuery) {
  try {
    const cursor = cursorSchema.parse(JSON.parse(decodeURIComponent(value)))
    if (cursor.userId !== userId || cursor.q !== (query.q ?? '') || cursor.sort !== query.sort
      || cursor.favorites !== query.favorites) throw new Error('Different discovery filters')
    return cursor
  } catch {
    throw new AppError(BizCode.COMMON_INVALID_REQUEST, '发现页翻页信息已失效，请重新加载', 400)
  }
}

// Public responses deliberately omit internal prompts, the author's account
// identifiers, conversations, last replies, memories, and email addresses.
function publicSelect() {
  const creatorName = "TRIM(COALESCE(u.display_name, ''), CHAR(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279))"
  return `SELECT a.id, a.name, a.headline, a.description,
      a.story_background AS storyBackground, a.opening_message AS openingMessage,
      a.image_key AS imageKey,
      CASE WHEN ${creatorName} = '' OR INSTR(${creatorName}, '@') > 0
        THEN '社区创作者' ELSE SUBSTR(${creatorName}, 1, 120) END AS creatorName,
      CASE WHEN a.user_id = ? THEN 1 ELSE 0 END AS isOwn,
      CASE WHEN mine.agent_id IS NOT NULL THEN 1 ELSE 0 END AS isFavorite,
      COALESCE(f.favoriteCount, 0) AS favoriteCount,
      COALESCE(c.adoptionCount, 0) AS adoptionCount,
      CASE WHEN a.user_id = ? THEN a.id ELSE owned.id END AS ownedAgentId,
      COALESCE(a.published_at_ms, a.created_at_ms) AS publishedAtMs
    ${sourceJoins}
    LEFT JOIN (SELECT agent_id, COUNT(*) AS favoriteCount FROM discover_agent_favorites GROUP BY agent_id) f
      ON f.agent_id = a.id
    LEFT JOIN (SELECT source_agent_id, COUNT(*) AS adoptionCount FROM user_agent_companions
      WHERE source_agent_id IS NOT NULL GROUP BY source_agent_id) c ON c.source_agent_id = a.id
    LEFT JOIN discover_agent_favorites mine ON mine.agent_id = a.id AND mine.user_id = ?
    LEFT JOIN user_agent_companions owned ON owned.source_agent_id = a.id AND owned.user_id = ?
    WHERE ${publicCondition}`
}

function toAgent(row: DiscoverRow): DiscoverAgent {
  return {
    id: row.id,
    name: row.name,
    headline: row.headline ?? '',
    description: row.description ?? '',
    imageKey: row.imageKey,
    creatorName: row.creatorName,
    isOwn: Boolean(row.isOwn),
    isFavorite: Boolean(row.isFavorite),
    favoriteCount: Number(row.favoriteCount),
    adoptionCount: Number(row.adoptionCount),
    ownedAgentId: row.ownedAgentId,
    publishedAtMs: row.publishedAtMs,
  }
}

export async function requireDiscoverUser(db: D1Database, userId: string) {
  const user = await db.prepare("SELECT id FROM users WHERE id = ? AND status = 'active'")
    .bind(userId).first<{ id: string }>()
  if (!user) throw new AppError(BizCode.AUTH_FORBIDDEN, '当前账号无法访问发现页', 403)
}

export async function listDiscoverAgents(db: D1Database, userId: string, query: DiscoverListQuery): Promise<DiscoverListResponse> {
  const cursor = query.cursor ? parseCursor(query.cursor, userId, query) : null
  const filterParts = ['1 = 1']
  const filterBindings: Array<string | number> = []
  if (query.q) {
    const pattern = `%${query.q.replace(/[!%_]/g, (value) => `!${value}`)}%`
    filterParts.push("(name LIKE ? ESCAPE '!' OR headline LIKE ? ESCAPE '!' OR description LIKE ? ESCAPE '!' OR creatorName LIKE ? ESCAPE '!' OR storyBackground LIKE ? ESCAPE '!')")
    filterBindings.push(pattern, pattern, pattern, pattern, pattern)
  }
  if (query.favorites) filterParts.push('isFavorite = 1')
  const filter = filterParts.join(' AND ')
  const cursorBindings: Array<string | number> = []
  let cursorCondition = ''
  if (cursor) {
    if (query.sort === 'popular') {
      cursorCondition = ' AND (favoriteCount < ? OR (favoriteCount = ? AND (publishedAtMs < ? OR (publishedAtMs = ? AND id < ?))))'
      cursorBindings.push(cursor.favoriteCount, cursor.favoriteCount, cursor.publishedAtMs, cursor.publishedAtMs, cursor.id)
    } else {
      cursorCondition = ' AND (publishedAtMs < ? OR (publishedAtMs = ? AND id < ?))'
      cursorBindings.push(cursor.publishedAtMs, cursor.publishedAtMs, cursor.id)
    }
  }
  const order = query.sort === 'popular' ? 'favoriteCount DESC, publishedAtMs DESC, id DESC' : 'publishedAtMs DESC, id DESC'
  const base = `WITH visible AS (${publicSelect()})`
  const bindings = [userId, userId, userId, userId, ...filterBindings]
  const [rows, count] = await Promise.all([
    db.prepare(`${base} SELECT * FROM visible WHERE ${filter}${cursorCondition} ORDER BY ${order} LIMIT ?`)
      .bind(...bindings, ...cursorBindings, pageSize + 1).all<DiscoverRow>(),
    db.prepare(`${base} SELECT COUNT(*) AS total FROM visible WHERE ${filter}`)
      .bind(...bindings).first<{ total: number }>(),
  ])
  const page = rows.results.slice(0, pageSize)
  const last = page.at(-1)
  return {
    items: page.map(toAgent),
    total: Number(count?.total ?? 0),
    nextCursor: rows.results.length > pageSize && last
      ? encodeURIComponent(JSON.stringify({
          version: 1, userId, q: query.q ?? '', sort: query.sort, favorites: query.favorites,
          id: last.id, publishedAtMs: last.publishedAtMs, favoriteCount: last.favoriteCount,
        }))
      : null,
  }
}

export async function getDiscoverAgent(db: D1Database, userId: string, agentId: string): Promise<DiscoverAgentDetail> {
  const row = await db.prepare(`${publicSelect()} AND a.id = ?`)
    .bind(userId, userId, userId, userId, agentId).first<DiscoverRow>()
  if (!row) throw new AppError(BizCode.COMMON_NOT_FOUND, '这个伙伴暂未公开或已下架', 404)
  return { ...toAgent(row), storyBackground: row.storyBackground ?? '', openingMessage: row.openingMessage ?? '' }
}

export async function requireDiscoverSource(db: D1Database, agentId: string): Promise<DiscoverSource> {
  const row = await db.prepare(`SELECT a.id, a.user_id AS userId, a.image_key AS imageKey
    ${sourceJoins} WHERE ${publicCondition} AND a.id = ?`).bind(agentId).first<DiscoverSource>()
  if (!row) throw new AppError(BizCode.COMMON_NOT_FOUND, '这个伙伴暂未公开或已下架', 404)
  return row
}

export async function setDiscoverFavorite(
  db: D1Database, userId: string, agentId: string, favorite: boolean,
): Promise<DiscoverFavoriteResponse> {
  await requireDiscoverSource(db, agentId)
  if (favorite) {
    await db.prepare(`INSERT INTO discover_agent_favorites (user_id, agent_id, created_at_ms)
      SELECT ?, a.id, ? ${sourceJoins} WHERE ${publicCondition} AND a.id = ?
      ON CONFLICT(user_id, agent_id) DO NOTHING`).bind(userId, Date.now(), agentId).run()
  } else {
    await db.prepare(`DELETE FROM discover_agent_favorites WHERE user_id = ? AND agent_id = ?
      AND EXISTS (SELECT 1 ${sourceJoins} WHERE ${publicCondition} AND a.id = ?)`)
      .bind(userId, agentId, agentId).run()
  }
  const agent = await getDiscoverAgent(db, userId, agentId)
  return { agentId, isFavorite: agent.isFavorite, favoriteCount: agent.favoriteCount }
}

export async function findAdoptedAgent(db: D1Database, userId: string, sourceAgentId: string) {
  return db.prepare('SELECT id FROM user_agent_companions WHERE user_id = ? AND source_agent_id = ?')
    .bind(userId, sourceAgentId).first<{ id: string }>()
}

function restoreConversation(db: D1Database, userId: string, sourceAgentId: string, agentId: string, now: number) {
  return db.prepare(`INSERT INTO conversation_preferences
      (user_id, kind, target_id, pinned, archived, updated_at_ms)
    SELECT ?, 'agent', own.id, 0, 0, ? FROM user_agent_companions own
    WHERE own.id = ? AND own.user_id = ? AND EXISTS (
      SELECT 1 ${sourceJoins} WHERE ${publicCondition} AND a.id = ?)
    ON CONFLICT(user_id, kind, target_id) DO UPDATE SET archived = 0, updated_at_ms = excluded.updated_at_ms`)
    .bind(userId, now, agentId, userId, sourceAgentId)
}

function restoreCompanion(
  db: D1Database,
  userId: string,
  sourceAgentId: string,
  target: { column: 'id' | 'source_agent_id'; value: string },
  now: number,
) {
  // Only lifecycle fields change; an adopted companion's edited personality,
  // portrait, preferences, and private conversation history remain its own.
  return db.prepare(`UPDATE user_agent_companions
    SET status = 'published', archived_at_ms = NULL,
      published_at_ms = COALESCE(published_at_ms, ?), updated_at_ms = ?
    WHERE user_id = ? AND ${target.column} = ?
      AND (status IN ('draft', 'archived') OR archived_at_ms IS NOT NULL)
      AND EXISTS (SELECT 1 ${sourceJoins} WHERE ${publicCondition} AND a.id = ?)`)
    .bind(now, now, userId, target.value, sourceAgentId)
}

export async function restoreDiscoverConversation(db: D1Database, userId: string, sourceAgentId: string, agentId: string) {
  const now = Date.now()
  await db.batch([
    restoreCompanion(db, userId, sourceAgentId, { column: 'id', value: agentId }, now),
    restoreConversation(db, userId, sourceAgentId, agentId, now),
  ])
  await requireDiscoverSource(db, sourceAgentId)
}

export async function createDiscoverCopy(params: {
  db: D1Database
  userId: string
  source: DiscoverSource
  agentId: string
  imageKey: string | null
}) {
  const { db, userId, source, agentId, imageKey } = params
  const now = Date.now()
  // INSERT ... SELECT checks publication again at the write itself. The unique
  // user/source index makes retried or concurrent starts return the same copy.
  const insert = db.prepare(`INSERT INTO user_agent_companions (
      id, user_id, source_agent_id, name, headline, description, story_background,
      personality_prompt, tone_prompt, guardrails_prompt, opening_message, default_prompt,
      visibility, image_key, status, created_at_ms, updated_at_ms, published_at_ms, archived_at_ms
    ) SELECT ?, ?, a.id, a.name, a.headline, a.description, a.story_background,
      a.personality_prompt, a.tone_prompt, a.guardrails_prompt, a.opening_message, a.default_prompt,
      'private', ?, 'published', ?, ?, ?, NULL
    ${sourceJoins} WHERE ${publicCondition} AND a.id = ? AND a.image_key IS ?
    ON CONFLICT(user_id, source_agent_id) DO NOTHING`)
    .bind(agentId, userId, imageKey, now, now, now, source.id, source.imageKey)
  const restore = db.prepare(`INSERT INTO conversation_preferences
      (user_id, kind, target_id, pinned, archived, updated_at_ms)
    SELECT ?, 'agent', own.id, 0, 0, ? FROM user_agent_companions own
    WHERE own.user_id = ? AND own.source_agent_id = ? AND EXISTS (
      SELECT 1 ${sourceJoins} WHERE ${publicCondition} AND a.id = ?)
    ON CONFLICT(user_id, kind, target_id) DO UPDATE SET archived = 0, updated_at_ms = excluded.updated_at_ms`)
    .bind(userId, now, userId, source.id, source.id)
  await db.batch([
    insert,
    restoreCompanion(db, userId, source.id, { column: 'source_agent_id', value: source.id }, now),
    restore,
  ])
  const owned = await findAdoptedAgent(db, userId, source.id)
  if (!owned) throw new AppError(BizCode.COMMON_NOT_FOUND, '伙伴信息已更新或下架，请刷新后重试', 404)
  return { agentId: owned.id, created: owned.id === agentId }
}
