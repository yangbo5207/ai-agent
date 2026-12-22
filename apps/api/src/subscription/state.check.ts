// Manual check only: importing this file does not run the checks.
import { subscriptionBinding, type SubscriptionBindingRow } from './state'

export function runSubscriptionStateChecks() {
  const day = 86_400_000
  const row: SubscriptionBindingRow = {
    bindingId: 'binding', assignedAtMs: day, creditStartAtMs: day, expiresAtMs: day * 11, status: 'active',
    planSnapshotJson: JSON.stringify({ id: 'plan', code: 'plan', name: 'Plan', description: null, price: '0', billingPeriod: 'month', maxAgents: 1,
      supportsGroupChat: false, supportsMultiAgentLinkage: false, supportsDiscoverSquare: false, supportsAgentTimeEvolution: false,
      includedCreditUnits: 20_000, durationDays: 10, grantIntervalDays: 3, allowedModels: [], status: 'active' }),
  }
  const check = (condition: boolean) => { if (!condition) throw new Error('Subscription period/state assertion failed') }
  check(subscriptionBinding(row, day * 2).nextGrantAtMs === day * 4)
  check(subscriptionBinding(row, day * 8).nextGrantAtMs === day * 10)
  check(subscriptionBinding(row, day * 10).nextGrantAtMs === null)
  check(subscriptionBinding(row, day * 11).status === 'expired')
  check(subscriptionBinding({ ...row, status: 'revoked' }, day * 12).status === 'revoked')
  check(subscriptionBinding({ ...row, creditStartAtMs: null }, day * 2).nextGrantAtMs === null)
  const adjusted = { ...row, catalogCreditUnits: 50_000, latestAllowanceUnits: 50_000, latestAllowancePeriodStartAtMs: day }
  check(subscriptionBinding(adjusted, day * 2).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding(adjusted, day * 2).plan.grantIntervalDays === 3)
  check(subscriptionBinding(adjusted, day * 2).expiresAtMs === row.expiresAtMs)
  const lowered = { ...adjusted, catalogCreditUnits: 10_000 }
  check(subscriptionBinding(lowered, day * 2).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding(lowered, day * 4).plan.includedCreditUnits === 0)
  check(subscriptionBinding({ ...lowered, latestAllowancePeriodStartAtMs: day * 4, latestAllowanceUnits: 10_000 }, day * 4).plan.includedCreditUnits === 10_000)
  check(subscriptionBinding({ ...adjusted, catalogCreditUnits: 90_000 }, day * 2).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding({ ...row, catalogCreditUnits: 90_000, latestAllowanceUnits: null, latestAllowancePeriodStartAtMs: null }, day * 2).plan.includedCreditUnits === 0)
  check(subscriptionBinding({ ...adjusted, catalogCreditUnits: 0 }, day * 2).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding({ ...adjusted, catalogCreditUnits: 0 }, day * 2).nextGrantAtMs === null)
  check(subscriptionBinding({ ...adjusted, catalogCreditUnits: 0 }, day * 4).plan.includedCreditUnits === 0)
  check(subscriptionBinding({ ...adjusted, status: 'revoked', catalogCreditUnits: 90_000 }, day * 2).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding({ ...adjusted, catalogCreditUnits: 90_000 }, day * 11).plan.includedCreditUnits === 50_000)
  check(subscriptionBinding({ ...row, catalogCreditUnits: 90_000 }, day * 11).plan.includedCreditUnits === 20_000)
}
