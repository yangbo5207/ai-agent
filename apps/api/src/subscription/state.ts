import { SubscriptionBindingSchema, SubscriptionPlanOverviewItemSchema, type SubscriptionBinding } from '@repo/contracts'

export type SubscriptionBindingRow = {
  bindingId: string; planSnapshotJson: string; status: string; assignedAtMs: number;
  expiresAtMs: number | null; creditStartAtMs: number | null
  catalogCreditUnits?: number | null; latestAllowanceUnits?: number | null; latestAllowancePeriodStartAtMs?: number | null
}

export function subscriptionBinding(row: SubscriptionBindingRow, nowMs = Date.now()): SubscriptionBinding {
  const plan = SubscriptionPlanOverviewItemSchema.parse(JSON.parse(row.planSnapshotJson))
  const status = row.status === 'revoked' ? 'revoked' : row.expiresAtMs !== null && row.expiresAtMs <= nowMs ? 'expired' : 'active'
  const interval = plan.grantIntervalDays === null ? null : plan.grantIntervalDays * 86_400_000
  const catalogUnits = row.catalogCreditUnits ?? plan.includedCreditUnits
  const periodStart = row.creditStartAtMs === null ? null : row.creditStartAtMs
    + (interval === null ? 0 : Math.floor(Math.max(0, nowMs - row.creditStartAtMs) / interval) * interval)
  // This is the period's total entitlement, not its remaining wallet balance.
  // Past subscriptions retain their last actual allowance instead of today's catalog.
  plan.includedCreditUnits = status === 'active'
    ? periodStart !== null && row.latestAllowancePeriodStartAtMs === periodStart
      ? row.latestAllowanceUnits ?? 0
      : row.latestAllowanceUnits === undefined ? catalogUnits : 0
    : row.latestAllowanceUnits ?? plan.includedCreditUnits
  const next = status === 'active' && row.creditStartAtMs !== null && interval !== null && catalogUnits > 0
    ? row.creditStartAtMs + (Math.floor(Math.max(0, nowMs - row.creditStartAtMs) / interval) + 1) * interval : null
  return SubscriptionBindingSchema.parse({ ...row, plan, status,
    nextGrantAtMs: next !== null && (row.expiresAtMs === null || next < row.expiresAtMs) ? next : null,
  })
}
