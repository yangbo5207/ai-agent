// Manual only. No test runner or server is required; do not run automatically.
import assert from 'node:assert/strict'
import { CreateGrowthShareRequestSchema, GrowthEventRequestSchema, GrowthShareSchema, ReviewGrowthPlanRequestSchema } from './growth.contract'

const attribution = { anonymousId: 'anonymous_123', source: 'direct' }
const event = { eventId: 'd58a90fa-0cf8-46c2-8cef-eb3613246290', name: 'landing_view', attribution }
assert(GrowthEventRequestSchema.safeParse(event).success)
assert(!GrowthEventRequestSchema.safeParse({ ...event, name: 'first_chat' }).success)
assert(!GrowthEventRequestSchema.safeParse({ ...event, prompt: 'private conversation' }).success)
assert(!GrowthEventRequestSchema.safeParse({ ...event, attribution: { ...attribution, source: 'https://example.com/private' } }).success)
assert(CreateGrowthShareRequestSchema.safeParse({ kind: 'image', operationId: 'owned-op', title: 'My image', introduction: '' }).success)
assert(!CreateGrowthShareRequestSchema.safeParse({ kind: 'image', imageUrl: 'https://example.com/image', title: 'Image', introduction: '' }).success)
assert(!CreateGrowthShareRequestSchema.safeParse({ kind: 'image', operationId: 'owned-op', companionId: 'other', title: 'Image', introduction: '' }).success)
assert(!ReviewGrowthPlanRequestSchema.safeParse({ status: 'approved', note: 'Reviewed' }).success)
const safe = GrowthShareSchema.parse({ id: 'opaque', kind: 'image', title: 'Image', introduction: '', imageUrl: '/public/image', companionId: null, createdAtMs: 0, revokedAtMs: null, imageKey: 'private-storage-key', userId: 'owner', prompt: 'private prompt' })
assert(!('imageKey' in safe) && !('userId' in safe) && !('prompt' in safe))
