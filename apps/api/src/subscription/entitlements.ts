import { BizCode, SubscriptionPlanOverviewItemSchema, type BillingOperation } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { getUserSubscriptionState } from './service'

export type SubscriptionEntitlements = {
  maxAgents: number
  supportsGroupChat: boolean
  supportsDiscoverSquare: boolean
  supportsMultiAgentLinkage: boolean
  supportsAgentTimeEvolution: boolean
  allowedModels: Array<{ provider: string; model: string }>
}

const basicEntitlements: SubscriptionEntitlements = {
  maxAgents: 1,
  supportsGroupChat: false,
  supportsDiscoverSquare: false,
  supportsMultiAgentLinkage: false,
  supportsAgentTimeEvolution: false,
  allowedModels: [],
}
const featureNames = {
  supportsGroupChat: '群聊',
  supportsDiscoverSquare: '公开发布伙伴',
  supportsMultiAgentLinkage: '多伙伴联动',
  supportsAgentTimeEvolution: '伙伴时间演化',
} as const

export async function getUserEntitlements(env: ApiBindings, userId: string): Promise<SubscriptionEntitlements> {
  return (await getUserSubscriptionState(env, userId)).effective?.plan ?? basicEntitlements
}

/** In-flight work retains the immutable entitlement snapshot accepted at reservation. */
export async function getOperationEntitlements(env: ApiBindings, operation: Pick<BillingOperation, 'userId' | 'subscriptionBindingId'>): Promise<SubscriptionEntitlements> {
  if (!operation.subscriptionBindingId) return basicEntitlements
  const binding = await env.DB.prepare('SELECT plan_snapshot_json FROM user_subscription_bindings WHERE id = ? AND user_id = ?')
    .bind(operation.subscriptionBindingId, operation.userId).first<{ plan_snapshot_json: string }>()
  if (!binding) throw new AppError(BizCode.BIZ_CONFLICT, '本次任务的套餐授权记录不可用，请稍后重试。', 409)
  return SubscriptionPlanOverviewItemSchema.parse(JSON.parse(binding.plan_snapshot_json))
}

export async function assertSubscriptionFeature(env: ApiBindings, userId: string, feature: keyof typeof featureNames) {
  const entitlements = await getUserEntitlements(env, userId)
  if (!entitlements[feature]) {
    throw new AppError(BizCode.BIZ_RULE_VIOLATION, `当前套餐不包含${featureNames[feature]}，请查看套餐权益。已有伙伴和聊天记录会保留。`, 403)
  }
  return entitlements
}

export async function assertCanCreateCompanion(env: ApiBindings, userId: string) {
  const entitlements = await getUserEntitlements(env, userId)
  const row = await env.DB.prepare('SELECT COUNT(*) AS total FROM user_agent_companions WHERE user_id = ?')
    .bind(userId).first<{ total: number }>()
  // This is an early, helpful error. The INSERT trigger enforces the same limit atomically.
  if (Number(row?.total ?? 0) >= entitlements.maxAgents) {
    throw new AppError(BizCode.BIZ_RULE_VIOLATION, `已达到当前套餐的 ${entitlements.maxAgents} 个伙伴上限。草稿和归档伙伴也计入数量，已有伙伴仍可使用。`, 403)
  }
  return entitlements
}

export async function assertPlatformModelEntitlement(env: ApiBindings, input: {
  userId: string; provider: string; model: string; credentialSource: 'platform' | 'byok'
}) {
  if (input.credentialSource === 'byok') return
  const { allowedModels } = await getUserEntitlements(env, input.userId)
  if (allowedModels.length && !allowedModels.some((item) => item.provider === input.provider && item.model === input.model)) {
    throw new AppError(BizCode.BIZ_RULE_VIOLATION, '当前套餐不包含这个平台模型，请选择套餐支持的模型。', 403)
  }
}

/** D1/Drizzle wrap trigger errors; expose only these fixed messages, never SQL or bindings. */
export function subscriptionConstraintError(error: unknown): AppError | null {
  const messages = {
    subscription_agent_limit: '已达到当前套餐的伙伴数量上限，已有伙伴仍可使用。',
    subscription_discover_required: '当前套餐不包含公开发布伙伴，已有伙伴和聊天记录会保留。',
    subscription_group_required: '当前套餐不包含群聊，已有群聊记录会保留。',
  }
  let cause: unknown = error
  for (let depth = 0; depth < 6 && cause instanceof Error; depth++, cause = cause.cause) {
    for (const [marker, message] of Object.entries(messages)) {
      if (cause.message.includes(marker)) return new AppError(BizCode.BIZ_RULE_VIOLATION, message, 403)
    }
  }
  return null
}
