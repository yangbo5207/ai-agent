import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import {
  WebGithubTicketLoginRequestSchema,
  WebLogoutRequestSchema,
  WebPasswordLoginRequestSchema,
  WebTokenRefreshRequestSchema,
  WebRegisterRequestSchema, WebRecoveryRequestSchema, WebResetPasswordRequestSchema,
  RecoveryRequestsResponseSchema, IssueRecoveryTokenRequestSchema, RejectRecoveryRequestSchema, BillingPageQuerySchema,
  buildSuccess,
} from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { buildValidationErrorHandler } from '@/auth/http'
import {
  buildWebGithubAuthUrl,
  handleWebGithubCallback,
  handleWebGithubTicketLogin,
} from '@/auth/services/web-github-oauth'
import { handleWebLogout } from '@/auth/services/web-logout'
import { handleWebPasswordLogin } from '@/auth/services/web-password-login'
import { handleWebTokenRefresh } from '@/auth/services/web-token-refresh'
import { createApiMeta } from '@/lib/api-meta'
import { requireBillingIdentity } from '@/billing/access'
import { handleWebRegistration,requestPasswordRecovery,resetWebPassword,listPasswordRecoveryRequests,issuePasswordRecoveryToken,rejectPasswordRecovery } from '@/auth/services/web-onboarding'

const webAuthRoute = new Hono<{ Bindings: ApiBindings }>()
webAuthRoute.use('*',bodyLimit({maxSize:16*1024}))
webAuthRoute.use('*',async(c,next)=>{c.header('Cache-Control','private, no-store');await next()})

webAuthRoute.post('/register',zValidator('json',WebRegisterRequestSchema,buildValidationErrorHandler('请填写有效邮箱、称呼和10位以上密码。')),async(c)=>c.json(buildSuccess(await handleWebRegistration(c,c.req.valid('json')),createApiMeta())))
webAuthRoute.post('/password/recovery/request',zValidator('json',WebRecoveryRequestSchema,buildValidationErrorHandler('请填写邮箱、联系方式及身份核验说明。')),async(c)=>c.json(buildSuccess(await requestPasswordRecovery(c,c.req.valid('json')),createApiMeta())))
webAuthRoute.post('/password/recovery/reset',zValidator('json',WebResetPasswordRequestSchema,buildValidationErrorHandler('请填写有效恢复码和10位以上的新密码。')),async(c)=>c.json(buildSuccess(await resetWebPassword(c,c.req.valid('json')),createApiMeta())))
webAuthRoute.get('/recovery/admin/requests',zValidator('query',BillingPageQuerySchema,buildValidationErrorHandler('分页参数无效。')),async(c)=>{
  await requireBillingIdentity(c,'admin')
  const query=c.req.valid('query')
  return c.json(buildSuccess(RecoveryRequestsResponseSchema.parse(await listPasswordRecoveryRequests(c,query.page,query.pageSize)),createApiMeta()))
})
webAuthRoute.post('/recovery/admin/requests/:id/issue',zValidator('json',IssueRecoveryTokenRequestSchema,buildValidationErrorHandler('请先确认已核实身份，并填写核验依据。')),async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await issuePasswordRecoveryToken(c,claims.sub,c.req.param('id'),c.req.valid('json')),createApiMeta()))
})
webAuthRoute.post('/recovery/admin/requests/:id/reject',zValidator('json',RejectRecoveryRequestSchema,buildValidationErrorHandler('请填写处理理由。')),async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await rejectPasswordRecovery(c,claims.sub,c.req.param('id'),c.req.valid('json').reason),createApiMeta()))
})

webAuthRoute.get('/github/authorize', async (c) => {
  const res = await buildWebGithubAuthUrl(c)

  return c.json(buildSuccess(res, createApiMeta()))
})

webAuthRoute.get('/github/callback', async (c) => {
  return handleWebGithubCallback(c)
})

webAuthRoute.post(
  '/github/ticket/login',
  zValidator(
    'json',
    WebGithubTicketLoginRequestSchema,
    buildValidationErrorHandler('Invalid GitHub login payload'),
  ),
  async (c) => {
    const payload = c.req.valid('json')
    const res = await handleWebGithubTicketLogin({
      c,
      ticket: payload.ticket,
      attribution: payload.attribution,
    })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

webAuthRoute.post(
  '/password/login',
  zValidator(
    'json',
    WebPasswordLoginRequestSchema,
    buildValidationErrorHandler('Invalid web login payload'),
  ),
  async (c) => {
    const payload = c.req.valid('json')
    const res = await handleWebPasswordLogin({ c, payload })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

webAuthRoute.post(
  '/token/refresh',
  zValidator(
    'json',
    WebTokenRefreshRequestSchema,
    buildValidationErrorHandler('Invalid web refresh payload'),
  ),
  async (c) => {
    const payload = c.req.valid('json')
    const res = await handleWebTokenRefresh({ c, payload })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

webAuthRoute.post(
  '/logout',
  zValidator(
    'json',
    WebLogoutRequestSchema,
    buildValidationErrorHandler('Invalid web logout payload'),
  ),
  async (c) => {
    const payload = c.req.valid('json')
    const res = await handleWebLogout({ c, payload })

    return c.json(buildSuccess(res, createApiMeta()))
  },
)

export default webAuthRoute
