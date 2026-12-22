// Manual boundary checks; importing this module does not execute them.
import { SubscriptionPlanPriceSchema } from '../subscription-plan/create.contract'
import { AssignSubscriptionUserRequestSchema } from './assign.contract'
import { LookupSubscriptionUserQuerySchema } from './lookup.contract'
import { RenewSubscriptionUserRequestSchema, RevokeSubscriptionUserRequestSchema } from './lifecycle.contract'

export function runSubscriptionAssignmentChecks() {
  const check = (condition: boolean, label: string) => { if (!condition) throw new Error(`Subscription check failed: ${label}`) }
  const audit = { reason: 'Reviewed manual subscription', idempotencyKey: 'mutation-123', expectedBindingStatus: null }
  const id = AssignSubscriptionUserRequestSchema.safeParse({ ...audit, userId: ' user-1 ', planId: 'plan-1', expectedBindingId: null })
  check(id.success && id.data.userId === 'user-1' && id.data.expectedBindingId === null, 'exact ID and no-current CAS')
  const email = AssignSubscriptionUserRequestSchema.safeParse({ ...audit, email: ' Member@Example.com ', planId: 'plan-1', expectedBindingId: 'binding-1', expectedBindingStatus: 'active' })
  check(email.success && email.data.email === 'member@example.com' && email.data.expectedBindingId === 'binding-1', 'normalized exact email and current binding CAS')
  check(!AssignSubscriptionUserRequestSchema.safeParse({ userId: 'user-1', planId: 'plan-1' }).success, 'money mutations require explicit CAS and audit')
  check(!AssignSubscriptionUserRequestSchema.safeParse({ ...audit, userId: 'user-1', planId: 'plan-1', expectedBindingId: 'binding-1' }).success, 'binding ID and status must both be supplied')
  for (const schema of [RenewSubscriptionUserRequestSchema, RevokeSubscriptionUserRequestSchema]) {
    check(schema.safeParse({ ...audit, userId: 'user-1', expectedBindingId: 'binding-1', expectedBindingStatus: 'expired' }).success, 'explicit lifecycle action')
    check(!schema.safeParse({ ...audit, userId: 'user-1', expectedBindingId: null }).success, 'lifecycle action requires a current binding')
  }
  for (const target of [{}, { userId: '', email: 'member@example.com' }, { userId: 'user-1', email: 'member@example.com' }, { email: 'member' }]) {
    check(!LookupSubscriptionUserQuerySchema.safeParse(target).success, 'lookup rejects ambiguous or invalid target')
    check(!AssignSubscriptionUserRequestSchema.safeParse({ ...audit, expectedBindingId: null, ...target, planId: 'plan-1' }).success, 'assignment rejects ambiguous or invalid target')
  }
  check(!AssignSubscriptionUserRequestSchema.safeParse({ userId: 'user-1', planId: 'plan-1', expectedBindingId: '' }).success, 'empty binding is not an unconditional assignment')
  check(!AssignSubscriptionUserRequestSchema.safeParse({ userId: 'user-1', planId: 'plan-1', role: 'admin_owner' }).success, 'unknown privilege fields rejected')
  for (const value of ['0', '0.01', '99.90', ' 12.5 ']) check(SubscriptionPlanPriceSchema.safeParse(value).success, 'valid CNY price')
  for (const value of ['-1', '0.001', '1e2', '¥10', '', '9007199254740991']) check(!SubscriptionPlanPriceSchema.safeParse(value).success, 'invalid CNY price')
}
