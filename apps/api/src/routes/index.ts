import { Hono } from 'hono'
import type { ApiBindings } from '@/bindings'
import adminAuthRoute from './auth/admin.route'
import webAuthRoute from './auth/web.route'
import billingRoute from './billing/management.route'
import myAgentRoute from './agent/my.route'
import discoverRoute from './agent/discover.route'
import companionLibraryRoute from './agent/companion-library.route'
import catalogRoute from './catalog/list.route'
import groupChatRoute from './chat/group.route'
import conversationsRoute from './chat/conversations.route'
import inboxChatRoute from './chat/inbox.route'
import financialBillRoute from './financial/bill.route'
import imageGenerationProxyRoute from './image-generation/proxy.route'
import heraHavenImageRoute from './image-generation/herahaven.route'
import llmTestConnectionRoute from './llm/test-connection.route'
import orderRoute from './order/detail.route'
import roleRoute from './role/management.route'
import skillManagementRoute from './skill/management.route'
import subscriptionOverviewRoute from './subscription/overview.route'
import subscriptionPlanRoute from './subscription/plan.route'
import subscriptionUserRoute from './subscription/user.route'
import subscriptionReportRoute from './subscription/report.route'
import healthRoute from './system/health.route'
import pingRoute from './system/ping.route'
import userRoute from './user/profile.route'
import growthPublicRoute from './growth/public.route'
import growthWebRoute from './growth/web.route'
import growthAdminRoute from './growth/admin.route'

const routes = new Hono<{ Bindings: ApiBindings }>()

const appRoutes = routes
  .route('/health', healthRoute)
  .route('/auth/admin', adminAuthRoute)
  .route('/auth/web', webAuthRoute)
  .route('/public/growth', growthPublicRoute)
  .route('/rpc/growth/admin', growthAdminRoute)
  .route('/rpc/growth', growthWebRoute)
  .route('/rpc/billing', billingRoute)
  .route('/rpc/agent/my', myAgentRoute)
  .route('/rpc/agent/discover', discoverRoute)
  .route('/rpc/agent/library', companionLibraryRoute)
  .route('/rpc/system/ping', pingRoute)
  .route('/rpc/catalog', catalogRoute)
  .route('/rpc/chat/group', groupChatRoute)
  .route('/rpc/chat/conversations', conversationsRoute)
  .route('/rpc/chat/inbox', inboxChatRoute)
  .route('/rpc/financial/bill', financialBillRoute)
  .route('/rpc/image-generation', imageGenerationProxyRoute)
  .route('/rpc/image-generation/herahaven', heraHavenImageRoute)
  .route('/rpc/llm/test-connection', llmTestConnectionRoute)
  .route('/rpc/user', userRoute)
  .route('/rpc/role', roleRoute)
  .route('/rpc/skills', skillManagementRoute)
  .route('/rpc/subscription/overview', subscriptionOverviewRoute)
  .route('/rpc/subscription/plan', subscriptionPlanRoute)
  .route('/rpc/subscription/user', subscriptionUserRoute)
  .route('/rpc/subscription/report', subscriptionReportRoute)
  .route('/rpc/order', orderRoute)

export type RoutesType = typeof appRoutes

export default appRoutes
