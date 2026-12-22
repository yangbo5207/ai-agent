import { Hono, type Context } from 'hono'
import type { ZodType } from 'zod'
import {
  BizCode, BillingOverviewResponseSchema, BillingAdminOverviewResponseSchema, BillingPageQuerySchema,
  BillingLedgerResponseSchema, BillingUsageResponseSchema, BillingOperationsResponseSchema,
  BillingQuoteQuerySchema, BillingQuoteResponseSchema, BillingOperationSchema,
  BillingConsentRequestSchema, CreateBillingGrantRequestSchema, CreateBillingPriceRequestSchema,
  UpdateBillingSettingsRequestSchema, RefundBillingOperationRequestSchema, ReconcileBillingOperationRequestSchema, buildSuccess,
} from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { requireBillingIdentity } from '@/billing/access'
import { createApiMeta } from '@/lib/api-meta'
import { AppError } from '@/lib/app-error'
import {
  createBillingGrant, getBillingAdminOverview, getBillingOverview, getBillingQuote, getOwnedBillingOperation, listBillingEntries,
  publishBillingPrice, updateBillingConsent, updateBillingSettings, reconcileBillingOperation,
} from '@/billing/service'
import { refundBillingOperation } from '@/billing/refund'

const billingRoute = new Hono<{ Bindings: ApiBindings }>()
function validate<T>(schema:ZodType<T>,value:unknown):T {
  const result=schema.safeParse(value)
  if(!result.success) throw new AppError(BizCode.COMMON_INVALID_REQUEST,'参数无效，请检查金额、版本、分页和审计理由。',400)
  return result.data
}
async function readBody(c:Context<{Bindings:ApiBindings}>):Promise<unknown> {
  try { return await c.req.json() } catch { throw new AppError(BizCode.COMMON_INVALID_REQUEST,'请求必须包含有效 JSON。',400) }
}

billingRoute.get('/overview',async(c)=>{
  const claims=await requireBillingIdentity(c,'web')
  return c.json(buildSuccess(BillingOverviewResponseSchema.parse(await getBillingOverview(c.env,claims.sub)),createApiMeta()))
})
billingRoute.get('/quote',async(c)=>{
  const claims=await requireBillingIdentity(c,'web')
  const input=validate(BillingQuoteQuerySchema,c.req.query())
  return c.json(buildSuccess(BillingQuoteResponseSchema.parse(await getBillingQuote(c.env,claims.sub,input)),createApiMeta()))
})
billingRoute.get('/operations/:id',async(c)=>{
  const claims=await requireBillingIdentity(c,'web')
  const operation=await getOwnedBillingOperation(c.env,claims.sub,c.req.param('id'))
  if(!operation) throw new AppError(BizCode.COMMON_NOT_FOUND,'计费操作不存在。',404)
  return c.json(buildSuccess(BillingOperationSchema.parse(operation),createApiMeta()))
})
billingRoute.patch('/consent',async(c)=>{
  const claims=await requireBillingIdentity(c,'web')
  const input=validate(BillingConsentRequestSchema,await readBody(c))
  return c.json(buildSuccess(BillingOverviewResponseSchema.parse(await updateBillingConsent(c.env,claims.sub,input)),createApiMeta()))
})
for(const kind of ['ledger','usage','operations'] as const) {
  const schema={ledger:BillingLedgerResponseSchema,usage:BillingUsageResponseSchema,operations:BillingOperationsResponseSchema}[kind]
  billingRoute.get(`/${kind}`,async(c)=>{
    const claims=await requireBillingIdentity(c,'web')
    const {page,pageSize}=validate(BillingPageQuerySchema,c.req.query())
    return c.json(buildSuccess(schema.parse(await listBillingEntries(c.env,claims.sub,kind,page,pageSize)),createApiMeta()))
  })
  billingRoute.get(`/admin/users/:userId/${kind}`,async(c)=>{
    await requireBillingIdentity(c,'admin')
    const {page,pageSize}=validate(BillingPageQuerySchema,c.req.query())
    return c.json(buildSuccess(schema.parse(await listBillingEntries(c.env,c.req.param('userId'),kind,page,pageSize)),createApiMeta()))
  })
}
billingRoute.get('/admin/overview',async(c)=>{
  await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(BillingAdminOverviewResponseSchema.parse(await getBillingAdminOverview(c.env)),createApiMeta()))
})
billingRoute.get('/admin/users/:userId/overview',async(c)=>{
  await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(BillingOverviewResponseSchema.parse(await getBillingOverview(c.env,c.req.param('userId'))),createApiMeta()))
})
billingRoute.patch('/admin/settings',async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await updateBillingSettings(c.env,claims.sub,validate(UpdateBillingSettingsRequestSchema,await readBody(c))),createApiMeta()))
})
billingRoute.post('/admin/grants',async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await createBillingGrant(c.env,claims.sub,validate(CreateBillingGrantRequestSchema,await readBody(c))),createApiMeta()))
})
billingRoute.post('/admin/prices',async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await publishBillingPrice(c.env,claims.sub,validate(CreateBillingPriceRequestSchema,await readBody(c))),createApiMeta()))
})
billingRoute.post('/admin/operations/:id/refund',async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await refundBillingOperation(c.env,claims.sub,c.req.param('id'),validate(RefundBillingOperationRequestSchema,await readBody(c))),createApiMeta()))
})
billingRoute.post('/admin/operations/:id/reconcile',async(c)=>{
  const claims=await requireBillingIdentity(c,'admin')
  return c.json(buildSuccess(await reconcileBillingOperation(c.env,claims.sub,c.req.param('id'),validate(ReconcileBillingOperationRequestSchema,await readBody(c))),createApiMeta()))
})
export default billingRoute
