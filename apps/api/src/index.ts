import app from './app'
import type { ApiBindings } from './bindings'
import { processDueBackgroundSkillJobs } from './skills/background-processor'
import { markOverdueBillingOperations } from './billing/service'
import { syncUserSubscription } from './subscription/service'

export default {
  fetch: app.fetch,
  scheduled(_controller: ScheduledController, env: ApiBindings, context: ExecutionContext) {
    context.waitUntil(processDueBackgroundSkillJobs(env))
    context.waitUntil(markOverdueBillingOperations(env))
    context.waitUntil(syncUserSubscription(env))
  },
} satisfies ExportedHandler<ApiBindings>
