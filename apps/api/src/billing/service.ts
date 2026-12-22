import { uuidv7 } from 'uuidv7'
import {
  BizCode, BillingAccountSchema, BillingGrantSchema, BillingOperationSchema, BillingPriceVersionSchema,
  BillingSettingsSchema, BillingLedgerEntrySchema, BillingUsageEventSchema,
  type BillingOperation, type BillingScene, type BillingPriceVersion, type BillingConsentRequest,
  type CreateBillingGrantRequest, type CreateBillingPriceRequest, type UpdateBillingSettingsRequest, type ReconcileBillingOperationRequest,
  type BillingQuoteQuery, type BillingQuoteResponse,
} from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { getApiEnv } from '@/env'
import { getHeraHavenModelId } from '@/image-generation/herahaven'
import { getTrialAllowanceBlock } from '@/growth/service'
import { AppError } from '@/lib/app-error'
import { getUserSubscriptionState, syncUserSubscription } from '@/subscription/service'
import { assertPlatformModelEntitlement, assertSubscriptionFeature } from '@/subscription/entitlements'
import { calculateOperationCharge, calculateOperationReservation, calculateUsage, costRate, isZeroFixedProcurement, priceDisplayRates, roundChargeUnits, safeBillingInteger, type TokenUsage } from './pricing'
import { resolveBillingProvider } from './provider'
export type { BillingOperation } from '@repo/contracts'

type Row = Record<string, unknown>
const camel = (row: Row) => Object.fromEntries(Object.entries(row).map(([key,value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),value]))
const fail = (message: string, status: 402 | 409 | 422 | 429 = 422): never => { throw new AppError(BizCode.BIZ_RULE_VIOLATION,message,status) }
const rows = async (env: ApiBindings, query: string, args: unknown[] = []) => (await env.DB.prepare(query).bind(...args).all<Row>()).results
const first = async (env: ApiBindings, query: string, args: unknown[] = []) => env.DB.prepare(query).bind(...args).first<Row>()
function operation(row: Row, replay = false): BillingOperation { return BillingOperationSchema.parse({ ...camel(row), delivered: !!row.delivered, replay }) }
function price(row: Row): BillingPriceVersion { return BillingPriceVersionSchema.parse({ ...JSON.parse(String(row.payload_json)),id:row.id,createdAtMs:row.created_at_ms,createdByUserId:row.created_by_user_id }) }
function account(row: Row) { return BillingAccountSchema.parse({ ...camel(row), priceVersionIds:JSON.parse(String(row.price_version_ids_json)) }) }
function grant(row: Row) { return BillingGrantSchema.parse(camel(row)) }
function usage(row: Row) { return BillingUsageEventSchema.parse({ ...camel(row), success:!!row.success, delivered:!!row.delivered,billable:!!row.billable }) }
export async function getBillingSettings(env: ApiBindings) {
  return BillingSettingsSchema.parse(camel((await first(env,"SELECT * FROM billing_settings WHERE id='global'"))!))
}
async function ensureAccount(env: ApiBindings,userId: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO credit_accounts(user_id) SELECT id FROM users WHERE id=? AND status='active'").bind(userId).run()
}
async function expireGrants(env: ApiBindings,userId?: string) {
  const now=Date.now()
  await env.DB.prepare("INSERT INTO credit_ledger(id,user_id,grant_id,operation_id,kind,available_delta,reserved_delta,revenue_micros,reason,created_at_ms) SELECT lower(hex(randomblob(16))),user_id,id,NULL,'expire',-available_units,0,0,'Grant expired',? FROM credit_grants WHERE (? IS NULL OR user_id=?) AND available_units>0 AND expires_at_ms IS NOT NULL AND expires_at_ms<=?").bind(now,userId??null,userId??null,now).run()
}
async function readOperation(env: ApiBindings,id: string) {
  const row=await first(env,'SELECT * FROM billing_operations WHERE id=?',[id])
  if (!row) return fail('计费操作不存在。',409)
  return operation(row)
}
async function readPrice(env: ApiBindings,id: string | null) {
  if (!id) return null
  const row=await first(env,'SELECT * FROM billing_price_versions WHERE id=?',[id])
  return row ? price(row) : null
}
async function choosePrice(env: ApiBindings,provider:string,model:string,scene:BillingScene) {
  const row=await first(env,"SELECT * FROM billing_price_versions WHERE provider=? AND model=? AND scene=? AND status='published' AND confirmed=1 AND effective_at_ms<=? ORDER BY effective_at_ms DESC,id DESC LIMIT 1",[provider,model,scene,Date.now()])
  return row ? price(row) : null
}
async function databaseConflict<T>(work: () => Promise<T>): Promise<T> {
  try { return await work() } catch (error) {
    if (error instanceof AppError) throw error
    // Never expose upstream inputs, SQL bindings or credentials through D1 exceptions.
    throw new AppError(BizCode.BIZ_CONFLICT,'计费状态已变化、授权不足或预算已用尽，请刷新账本后重试。',409)
  }
}
function assertMargin(price:CreateBillingPriceRequest,settings:{minimumMarginBps:number;feeBps:number}) {
  // Fixed retail prices are an explicit operator choice; procurement budgets remain enforced separately.
  if(price.pricingMode==='fixed') return
  if(settings.minimumMarginBps+settings.feeBps>=10_000) return fail('毛利与费用设置无效。')
  try {
    for(const raw of [price.inputMicrosPerMillion,price.cacheReadMicrosPerMillion,price.cacheWriteMicrosPerMillion,price.outputMicrosPerMillion,price.imageCostMicros??0]) {
      const sale=priceDisplayRates({...price,inputMicrosPerMillion:raw}).inputUnitsPerMillion
      if(BigInt(sale)*10n*BigInt(10_000-settings.minimumMarginBps-settings.feeBps)<BigInt(costRate(price,raw))*10_000n) return fail('此售价未达到当前最低毛利和费用要求，请更新价格版本。')
    }
  } catch(error) { if(error instanceof AppError) throw error;return fail('费率或倍率超出安全整数金额范围。') }
}
export async function getBillingQuote(env:ApiBindings,userId:string,input:BillingQuoteQuery):Promise<BillingQuoteResponse> {
  await syncUserSubscription(env,userId)
  const now=Date.now(),day=new Date(now).toISOString().slice(0,10)
  const [settings,wallet,spendable,pending,budgets]=await Promise.all([
    getBillingSettings(env),first(env,'SELECT * FROM credit_accounts WHERE user_id=?',[userId]),
    first(env,'SELECT COALESCE(SUM(available_units),0) AS units FROM credit_grants WHERE user_id=? AND (expires_at_ms IS NULL OR expires_at_ms>?)',[userId,now]),
    first(env,"SELECT COUNT(*) AS count FROM billing_operations WHERE user_id=? AND status IN ('reserved','running','reconciling')",[userId]),
    rows(env,"SELECT bucket,reserved_micros,spent_micros FROM billing_cost_budgets WHERE bucket IN ('global',?)",[day]),
  ])
  const walletView=wallet ? account({...wallet,available_units:Number(spendable!.units)}) : {
    userId,availableUnits:0,reservedUnits:0,status:'active' as const,maxOperationUnits:0,priceVersionIds:[],
  }
  const apiEnv=getApiEnv(env)
  const image=['image','image_generation'].includes(input.scene)
  const directBilling=image||input.scene==='single_chat'||input.scene==='group_chat'
  const platform=input.credentialSource==='platform'
  const provider=platform ? image ? 'herahaven' : resolveBillingProvider(apiEnv.DEEPSEEK_BASE_URL??'https://api.deepseek.com/v1') : null
  const model=platform ? image ? getHeraHavenModelId() : apiEnv.DEEPSEEK_MODEL??'deepseek-chat' : null
  const selected=provider&&model ? await choosePrice(env,provider,model,input.scene) : null
  const quote=calculateOperationReservation(selected,input.scene)
  const enforce=settings.mode==='enforce'&&platform
  const result:BillingQuoteResponse={...input,mode:settings.mode,account:walletView,provider,model,
    priceVersionId:selected?.id??null,pricingMode:selected?.pricingMode??null,procurementStatus:selected?.procurementStatus??null,
    fixedChargeUnits:selected?.pricingMode==='fixed'?selected.fixedChargeUnits:null,reserveUnits:enforce?quote.reserveUnits:0,
    canProceed:true,blockingReason:'none',message:'',pendingOperations:Number(pending!.count)}
  const block=(reason:BillingQuoteResponse['blockingReason'],message:string)=>({...result,canProceed:false,blockingReason:reason,message})
  try {
    if(input.scene==='group_chat') await assertSubscriptionFeature(env,userId,'supportsGroupChat')
    if(provider&&model) await assertPlatformModelEntitlement(env,{userId,provider,model,credentialSource:input.credentialSource})
  } catch(error) {
    if(error instanceof AppError) return block('entitlement_required',error.message)
    throw error
  }
  if(platform&&!image&&!apiEnv.DEEPSEEK_API_KEY) return block('platform_unavailable','平台聊天模型尚未配置，请联系管理员。')
  if(platform) {
    const trialBlock=await getTrialAllowanceBlock(env,userId,input.scene)
    if(trialBlock) return block('limit_exceeded',trialBlock)
  }
  if(!platform) return {...result,message:'使用自带模型连接，不扣除平台陪伴点。'}
  if(!enforce) return {...result,message:'当前为观察模式，只记录用量，不扣除陪伴点。'}
  if(!selected) return block('price_unavailable','管理员尚未为当前模型发布可用价格，暂不能消费。')
  try { assertMargin(selected,settings) } catch { return block('price_unavailable','当前价格版本与平台计价规则不一致，请联系管理员。') }
  const zeroFixed=quote.costKnown&&isZeroFixedProcurement(selected)
  if(!quote.costKnown||(!quote.maxCostMicros&&!zeroFixed)||quote.maxCostMicros>settings.maxOperationCostMicros) return block('budget_unavailable','当前操作超过平台采购预算，请联系管理员。')
  for(const [bucket,limit] of [['global',settings.totalCostBudgetMicros],[day,settings.dailyCostBudgetMicros]] as const) {
    const used=budgets.find((entry)=>entry.bucket===bucket)
    if(BigInt(quote.maxCostMicros)+BigInt(Number(used?.reserved_micros??0))+BigInt(Number(used?.spent_micros??0))>BigInt(limit)) return block('budget_unavailable','平台当前采购预算不足，请稍后再试或联系管理员。')
  }
  if(walletView.status!=='active') return block('account_frozen','点数账户已冻结，请联系管理员。')
  // Chat and image requests charge their current price without separate account-wide consent.
  if(!directBilling&&(!walletView.priceVersionIds.includes(selected.id)||walletView.maxOperationUnits===0)) return block('consent_required','请先确认本次价格及单次消费上限。')
  if(!directBilling&&walletView.maxOperationUnits<quote.reserveUnits) return block('limit_exceeded','本次预占超过你的单次消费上限，请确认后调整上限。')
  if(walletView.availableUnits<quote.reserveUnits) return block('insufficient_balance',walletView.reservedUnits>0?'可用陪伴点不足，部分点数正在预占，请等待任务结算或补充点数。':'可用陪伴点不足，请先补充点数。')
  return {...result,message:selected.pricingMode==='fixed'?'成功交付后按固定价格扣点，失败不重复扣费。':'先预占单次上限，成功交付后按实际用量结算并退回余量。'}
}
export async function beginBillingOperation(env: ApiBindings,input: {
  userId:string;sessionId?:string;scene:BillingScene;provider:string;model:string;credentialSource:'platform'|'byok';idempotencyKey:string;requestHash:string;
  maxCostMicros?:number;maxChargeUnits?:number;priceVersionId?:string;parentOperationId?:string
}):Promise<BillingOperation> {
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length>200 || !/^[a-f0-9]{64}$/.test(input.requestHash)) return fail('操作标识无效。')
  if (!input.provider || input.provider.length>80 || !input.model || input.model.length>160) return fail('模型标识无效。')
  if(input.scene!=='internal') {
    const session=input.sessionId ? await first(env,"SELECT s.id FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN applications a ON a.id=s.application_id WHERE s.id=? AND s.user_id=? AND s.revoked_at_ms IS NULL AND s.expires_at_ms>? AND u.status='active' AND a.code='web' AND a.status='active'",[input.sessionId,input.userId,Date.now()]) : null
    if(!session) throw new AppError(BizCode.AUTH_UNAUTHORIZED,'登录会话已失效，请重新登录。',401)
  }
  const existing=await first(env,'SELECT * FROM billing_operations WHERE user_id=? AND idempotency_key=?',[input.userId,input.idempotencyKey])
  if(existing) {
    if(existing.request_hash!==input.requestHash || existing.scene!==input.scene || existing.provider!==input.provider || existing.model!==input.model || existing.credential_source!==input.credentialSource) return fail('同一操作标识不能用于不同请求。',409)
    return operation(existing,true)
  }
  await ensureAccount(env,input.userId)
  await syncUserSubscription(env,input.userId)
  if(input.scene!=='internal') {
    if(input.scene==='group_chat') await assertSubscriptionFeature(env,input.userId,'supportsGroupChat')
    await assertPlatformModelEntitlement(env,input)
  }
  const settings=await getBillingSettings(env)
  const parent=input.parentOperationId ? await getOwnedBillingOperation(env,input.userId,input.parentOperationId) : null
  const subscriptionBindingId=input.scene==='internal' ? parent?.subscriptionBindingId??null : (await getUserSubscriptionState(env,input.userId)).effective?.bindingId??null
  let selected=input.credentialSource==='platform' ? await choosePrice(env,input.provider,input.model,input.scene) : null
  if(!selected&&input.scene==='internal'&&parent?.provider===input.provider&&parent.model===input.model&&parent.credentialSource===input.credentialSource) selected=await readPrice(env,parent.priceVersionId)
  const enforce=settings.mode==='enforce' && input.credentialSource==='platform'
  if(enforce && !selected) return fail('此平台模型尚未发布已确认的计费版本，暂不能发起请求。',402)
  if(enforce&&selected) assertMargin(selected,settings)
  if(input.priceVersionId && selected?.id!==input.priceVersionId) return fail('报价版本已变化，请重新确认。',409)
  const limits=calculateOperationReservation(selected,input.scene)
  const maxCost=limits.maxCostMicros,quotedUnits=limits.reserveUnits
  let costLimit=input.maxCostMicros===undefined ? maxCost : Math.min(maxCost,input.maxCostMicros)
  let internalBudget=selected?.pricingMode==='fixed' ? costLimit : selected ? safeBillingInteger(BigInt(selected.serviceFeeUnits)*10n*1_000_000_000_000n/(BigInt(selected.saleMultiplierPpm)*BigInt(selected.bufferPpm))) : 0
  if(enforce&&input.scene==='internal') {
    if(!parent||parent.status!=='settled'||!parent.delivered||parent.mode!=='enforce'||parent.chargedUnits===0||parent.refundedUnits>0) return fail('内部任务需要已交付、具有内部成本预算且未冲正的付费主操作。',402)
    const allocated=await first(env,'SELECT COALESCE((SELECT SUM(COALESCE(cost_micros,reserved_cost_micros)) FROM model_usage_events WHERE operation_id=? AND billable=0),0)+COALESCE((SELECT SUM(max_cost_micros) FROM billing_operations WHERE parent_operation_id=?),0) AS cost',[parent.id,parent.id])
    costLimit=Math.min(costLimit,Math.max(0,parent.internalCostBudgetMicros-Number(allocated!.cost)))
    internalBudget=costLimit
  }
  const zeroFixed=!!selected&&limits.costKnown&&isZeroFixedProcurement(selected)
  if(!Number.isSafeInteger(costLimit)||costLimit<0 || (enforce && ((!costLimit&&!zeroFixed) || costLimit>settings.maxOperationCostMicros))) return fail('本次操作超出平台单次成本预算。',429)
  const charge=enforce && input.scene!=='internal' ? quotedUnits : 0
  if(input.maxChargeUnits!==undefined && charge>input.maxChargeUnits) return fail('本次报价超过授权额度。',402)
  const now=Date.now(),id=uuidv7(),day=new Date(now).toISOString().slice(0,10)
  const statements=[
    env.DB.prepare('INSERT OR IGNORE INTO billing_cost_budgets(bucket) VALUES(?)').bind(day),
    env.DB.prepare("INSERT INTO billing_operations(id,user_id,scene,provider,model,credential_source,mode,status,idempotency_key,request_hash,price_version_id,parent_operation_id,reserved_units,max_cost_micros,internal_cost_budget_micros,max_input_tokens,max_output_tokens,max_calls,budget_day,created_at_ms,updated_at_ms,reconcile_at_ms,subscription_binding_id) VALUES(?,?,?,?,?,?,?,'reserved',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,input.userId,input.scene,input.provider,input.model,input.credentialSource,settings.mode,input.idempotencyKey,input.requestHash,selected?.id??null,input.parentOperationId??null,charge,costLimit,internalBudget,limits.maxInputTokens,limits.maxOutputTokens,limits.maxCalls,day,now,now,now+15*60_000,subscriptionBindingId),
  ]
  try { await env.DB.batch(statements) } catch(error) {
    const raced=await first(env,'SELECT * FROM billing_operations WHERE user_id=? AND idempotency_key=?',[input.userId,input.idempotencyKey])
    if(raced && raced.request_hash===input.requestHash && raced.scene===input.scene && raced.provider===input.provider && raced.model===input.model && raced.credential_source===input.credentialSource) return operation(raced,true)
    let cause:unknown=error
    for(let depth=0;depth<6&&cause instanceof Error;depth++,cause=cause.cause) {
      if(cause.message.includes('growth_trial_message_limit')) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'体验套餐的聊天次数已用完，请申请开通正式套餐后继续。',403)
      if(cause.message.includes('growth_trial_image_limit')) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'体验套餐的生图次数已用完，请申请开通正式套餐后继续。',403)
      if(cause.message.includes('subscription_changed_before_reservation')) throw new AppError(BizCode.BIZ_CONFLICT,'套餐已发生变化，请刷新报价后重试。',409)
      if(cause.message.includes('subscription_model_required')||cause.message.includes('subscription_group_required')) throw new AppError(BizCode.BIZ_RULE_VIOLATION,'当前套餐不支持此模型或群聊，请刷新套餐权益后重试。',403)
      if(cause.message.includes('Insufficient credits')) return fail('可用陪伴点不足，请补充点数后再试。',402)
      if(cause.message.includes('Credit account is frozen or unavailable')) return fail('点数账户已冻结或不可用，请联系管理员。',402)
      if(cause.message.includes('Platform cost budget exceeded')) return fail('平台当前采购预算不足，请稍后再试或联系管理员。',429)
      if(cause.message.includes('Spending authorization required')) return fail(['image','image_generation','single_chat','group_chat'].includes(input.scene)
        ? '自动计费配置尚未就绪，请联系管理员。'
        : '请先确认本项服务的价格和单次消费上限。',402)
    }
    return fail(['image','image_generation','single_chat','group_chat'].includes(input.scene)
      ? '暂时无法锁定本次费用，请刷新余额后重试。'
      : '余额、消费授权或平台成本预算不足，请查看点数账户。',402)
  }
  return readOperation(env,id)
}
export async function claimBillingCall(env:ApiBindings,input:{operationId:string;callId:string;phase:string;provider?:string;model?:string;credentialSource?:'platform'|'byok';estimatedInputTokens:number;maxOutputTokens:number;billable:boolean;attemptNo?:number;imageCount?:number}):Promise<void> {
  const op=await readOperation(env,input.operationId)
  if(input.provider && input.provider!==op.provider || input.model && input.model!==op.model || input.credentialSource && input.credentialSource!==op.credentialSource) return fail('调用与已锁定报价不一致。')
  if(op.scene==='internal'&&input.billable) return fail('内部任务不能向用户计费。')
  for(const n of [input.estimatedInputTokens,input.maxOutputTokens,input.imageCount??0]) if(!Number.isSafeInteger(n)||n<0) return fail('调用用量预算无效。')
  if(input.estimatedInputTokens>op.maxInputTokens || input.maxOutputTokens>op.maxOutputTokens || (input.imageCount??0)>1) return fail('调用超过已授权的上下文或输出限制。',429)
  const locked=await readPrice(env,op.priceVersionId)
  const estimate=op.credentialSource==='byok' ? {costMicros:0} : locked ? calculateUsage(locked,{inputTokens:input.estimatedInputTokens,outputTokens:input.maxOutputTokens,...(input.imageCount!==undefined?{imageCount:input.imageCount}:{})},true) : null
  if(op.mode==='enforce'&&op.credentialSource==='platform'&&!input.billable&&!op.internalCostBudgetMicros&&!(locked&&isZeroFixedProcurement(locked)&&estimate?.costMicros===0)) return fail('本次操作没有可用的内部处理成本预算。',402)
  if(op.mode==='enforce' && op.credentialSource==='platform' && !estimate) return fail('此次调用没有可验证的成本上限。',402)
  await databaseConflict(()=>env.DB.batch([
    env.DB.prepare("INSERT INTO model_usage_events(call_id,operation_id,user_id,phase,provider,model,credential_source,attempt_no,status,usage_source,reserved_cost_micros,billable,created_at_ms) VALUES(?,?,?,?,?,?,?,?,'pending','unknown',?,?,?)").bind(input.callId,op.id,op.userId,input.phase.slice(0,80),op.provider,op.model,op.credentialSource,input.attemptNo??1,estimate?.costMicros??0,input.billable?1:0,Date.now()),
    env.DB.prepare("UPDATE billing_operations SET status='running',updated_at_ms=? WHERE id=? AND status='reserved'").bind(Date.now(),op.id),
  ]))
}
export async function recordUsageEvent(env:ApiBindings,input:TokenUsage & {operationId:string;callId:string;phase:string;provider:string;model:string;credentialSource:'platform'|'byok';attemptNo?:number;durationMs?:number;success:boolean;delivered?:boolean;billable?:boolean;providerRequestId?:string;usageSource?:'provider'|'estimated'|'unknown';costMicros?:number|null}):Promise<void> {
  const op=await readOperation(env,input.operationId)
  const current=await first(env,'SELECT * FROM model_usage_events WHERE call_id=? AND operation_id=?',[input.callId,op.id])
  if(!current) return fail('调用必须先预留预算。',409)
  if(current.status==='completed') return
  if(['settled','released'].includes(op.status)) return fail('已结束操作不能自动覆盖待核对用量。',409)
  const normalized:TokenUsage={}
  for(const key of ['inputTokens','outputTokens','cacheReadTokens','cacheWriteTokens','reasoningTokens','imageCount'] as const) {
    const value=input[key]
    normalized[key]=typeof value==='number'&&Number.isSafeInteger(value)&&value>=0 ? value : null
  }
  const locked=await readPrice(env,op.priceVersionId)
  const amounts=op.credentialSource==='byok'?{costMicros:0,chargeUnits:0}:locked ? calculateUsage(locked,normalized) : null
  const mappedModel=input.model===op.model||!!locked?.reportedModelAliases?.includes(input.model)
  const consistent=(normalized.inputTokens==null||(normalized.cacheReadTokens??0)+(normalized.cacheWriteTokens??0)<=normalized.inputTokens)
    &&(normalized.outputTokens==null||(normalized.reasoningTokens??0)<=normalized.outputTokens)
  const known=input.usageSource!=='unknown'&&input.usageSource!=='estimated' && amounts!==null && mappedModel&&consistent
  // The administrator may explicitly use a zero procurement estimate while retail remains fixed.
  // Missing token fields stay unknown; the price version marks this zero as an estimate, not a reconciled bill.
  const zeroFixed=!!locked&&locked.procurementStatus==='estimated'&&isZeroFixedProcurement(locked)&&mappedModel
  const cost=op.credentialSource==='byok'||zeroFixed?0:known?amounts!.costMicros:null
  const sale=op.credentialSource==='byok'?0:known?amounts!.chargeUnits:null
  const updated=await env.DB.prepare("UPDATE model_usage_events SET status=?,usage_source=?,input_tokens=?,cache_read_tokens=?,cache_write_tokens=?,output_tokens=?,reasoning_tokens=?,image_count=?,cost_micros=?,charge_units=?,duration_ms=?,success=?,delivered=?,provider_request_id=?,reported_model=? WHERE call_id=? AND operation_id=? AND status IN ('pending','unknown') AND EXISTS(SELECT 1 FROM billing_operations WHERE id=? AND status IN ('reserved','running','reconciling'))").bind(
    cost===null?'unknown':'completed',input.usageSource??(known?'provider':'unknown'),normalized.inputTokens??null,normalized.cacheReadTokens??null,normalized.cacheWriteTokens??null,normalized.outputTokens??null,normalized.reasoningTokens??null,normalized.imageCount??null,cost,sale,Math.max(0,Math.floor(input.durationMs??0)),input.success?1:0,input.success&&input.delivered?1:0,input.providerRequestId?.slice(0,200)??null,input.model.slice(0,160),input.callId,op.id,op.id,
  ).run()
  if(!updated.meta.changes) {
    const latest=await first(env,'SELECT status FROM model_usage_events WHERE call_id=? AND operation_id=?',[input.callId,op.id])
    if(latest?.status!=='completed') return fail('操作已结束，不能自动修改用量。',409)
  }
}
export async function markBillingCallsDelivered(env:ApiBindings,{operationId,callIds}:{operationId:string;callIds:string[]}):Promise<void> {
  if(!callIds.length) return
  if(callIds.length>64) return fail('交付调用数量无效。')
  await env.DB.prepare(`UPDATE model_usage_events SET delivered=1 WHERE operation_id=? AND success=1 AND call_id IN (${callIds.map(()=>'?').join(',')}) AND EXISTS(SELECT 1 FROM billing_operations WHERE id=? AND status IN ('reserved','running','reconciling'))`).bind(operationId,...callIds,operationId).run()
}
export async function finishBillingOperation(env:ApiBindings,operationOrId:BillingOperation|string,input:{success:boolean;delivered:boolean;resultReference?:string;uncertain?:boolean}):Promise<BillingOperation> {
  const op=await readOperation(env,typeof operationOrId==='string'?operationOrId:operationOrId.id)
  if(['settled','released'].includes(op.status)) return op
  if(input.resultReference!==undefined) await updateBillingOperationResult(env,op.id,input.resultReference)
  const revision=await first(env,'SELECT usage_revision FROM billing_operations WHERE id=?',[op.id])
  const aggregate=await first(env,"SELECT COALESCE(SUM(cost_micros),0) AS cost,COALESCE(SUM(CASE WHEN status='pending' OR cost_micros IS NULL THEN 1 ELSE 0 END),0) AS unknown_count,COALESCE(SUM(CASE WHEN billable=1 THEN cost_micros ELSE 0 END),0) AS billable_cost FROM model_usage_events WHERE operation_id=?",[op.id])
  const locked=await readPrice(env,op.priceVersionId)
  const uncertain=!!input.uncertain||Number(aggregate!.unknown_count)>0
  const delivered=input.success&&input.delivered
  const deliveredCalls=await rows(env,"SELECT * FROM model_usage_events WHERE operation_id=? AND success=1 AND delivered=1 AND billable=1 AND status='completed'",[op.id])
  const wanted=op.mode==='enforce'&&op.credentialSource==='platform'&&op.scene!=='internal'&&delivered&&locked ? calculateOperationCharge(locked,deliveredCalls.map(row=>camel(row) as TokenUsage)) : 0
  const charged=Math.min(op.reservedUnits,wanted)
  const status=uncertain?'reconciling':delivered?'settled':'released'
  // The existing child-task constraint subtracts internal calls. Remove billable costs once at settlement
  // so a fixed-price task and its later memory work share the original procurement allowance.
  const internalBudget=status==='settled'&&locked?.pricingMode==='fixed'&&op.scene!=='internal'
    ? Math.max(0,op.internalCostBudgetMicros-Number(aggregate!.billable_cost)) : op.internalCostBudgetMicros
  const updated=await databaseConflict(()=>env.DB.prepare("UPDATE billing_operations SET status=?,charged_units=?,known_cost_micros=?,cost_unknown=?,delivered=?,internal_cost_budget_micros=?,updated_at_ms=? WHERE id=? AND usage_revision=? AND status IN ('reserved','running','reconciling')").bind(status,uncertain?0:charged,Number(aggregate!.cost),uncertain?1:0,delivered?1:0,internalBudget,Date.now(),op.id,revision!.usage_revision).run())
  if(!updated.meta.changes) {
    const latest=await readOperation(env,op.id)
    if(!['settled','released'].includes(latest.status)) return fail('用量刚刚更新，请从任务记录重新获取结算状态。',409)
    return latest
  }
  return readOperation(env,op.id)
}
export async function updateBillingOperationResult(env:ApiBindings,operationId:string,resultReference:string):Promise<void> {
  if(resultReference.length>16_000) return fail('生成结果引用过长。')
  await env.DB.prepare("UPDATE billing_operations SET result_reference=?,updated_at_ms=? WHERE id=? AND status IN ('reserved','running','reconciling')").bind(resultReference,Date.now(),operationId).run()
}
export async function getOwnedBillingOperation(env:ApiBindings,userId:string,operationId:string):Promise<BillingOperation|null> {
  const row=await first(env,'SELECT * FROM billing_operations WHERE id=? AND user_id=?',[operationId,userId])
  return row?operation(row):null
}
export async function markOverdueBillingOperations(env:ApiBindings):Promise<void> {
  await expireGrants(env)
  await env.DB.prepare("UPDATE billing_operations SET status='reconciling',cost_unknown=1,updated_at_ms=? WHERE status IN ('reserved','running') AND reconcile_at_ms<=?").bind(Date.now(),Date.now()).run()
}
export async function reconcileBillingOperation(env:ApiBindings,actorUserId:string,operationId:string,input:ReconcileBillingOperationRequest) {
  const replay=async()=>{
    const row=await first(env,'SELECT * FROM billing_reconciliations WHERE operation_id=? OR idempotency_key=?',[operationId,input.idempotencyKey])
    if(!row) return null
    if(row.operation_id!==operationId||row.idempotency_key!==input.idempotencyKey||row.reason!==input.reason||row.actor_user_id!==actorUserId) return fail('核对记录已存在，不能用同一标识提交不同操作。',409)
    return readOperation(env,operationId)
  }
  const prior=await replay()
  if(prior) return prior
  const op=await readOperation(env,operationId)
  if(op.status!=='reconciling') return fail('只有待核对操作可以退回预占。',409)
  const now=Date.now()
  try { await databaseConflict(()=>env.DB.batch([
    env.DB.prepare("INSERT INTO billing_reconciliations(id,operation_id,idempotency_key,actor_user_id,reason,created_at_ms) SELECT ?,id,?,?,?,? FROM billing_operations WHERE id=? AND status='reconciling'").bind(uuidv7(),input.idempotencyKey,actorUserId,input.reason,now,operationId),
    env.DB.prepare("UPDATE model_usage_events SET status='unknown' WHERE operation_id=? AND status='pending' AND EXISTS(SELECT 1 FROM billing_operations WHERE id=? AND status='reconciling')").bind(operationId,operationId),
    env.DB.prepare("UPDATE billing_operations SET status='released',charged_units=0,cost_unknown=1,known_cost_micros=COALESCE((SELECT SUM(cost_micros) FROM model_usage_events WHERE operation_id=?),0),updated_at_ms=? WHERE id=? AND status='reconciling' AND EXISTS(SELECT 1 FROM billing_reconciliations WHERE operation_id=?)").bind(operationId,now,operationId,operationId),
  ])) } catch(error) { const raced=await replay();if(raced) return raced;throw error }
  const completed=await replay()
  if(!completed) return fail('操作已完成结算，请刷新后查看。',409)
  return completed
}
export async function listBillingPrices(env:ApiBindings,admin=false) {
  return (await rows(env,admin?'SELECT * FROM billing_price_versions ORDER BY created_at_ms DESC,id DESC LIMIT 200':"SELECT p.* FROM billing_price_versions p WHERE p.status='published' AND p.confirmed=1 AND p.effective_at_ms<=? AND NOT EXISTS(SELECT 1 FROM billing_price_versions n WHERE n.provider=p.provider AND n.model=p.model AND n.scene=p.scene AND n.status='published' AND n.confirmed=1 AND n.effective_at_ms<=? AND (n.effective_at_ms>p.effective_at_ms OR (n.effective_at_ms=p.effective_at_ms AND n.id>p.id))) ORDER BY p.provider,p.model,p.scene",admin?[]:[Date.now(),Date.now()])).map(price)
}
export async function getBillingOverview(env:ApiBindings,userId:string) {
  await ensureAccount(env,userId)
  await syncUserSubscription(env,userId)
  const [settings,wallet,grants,prices,recent,balances]=await Promise.all([getBillingSettings(env),first(env,'SELECT * FROM credit_accounts WHERE user_id=?',[userId]),rows(env,'SELECT * FROM credit_grants WHERE user_id=? ORDER BY created_at_ms DESC,id DESC LIMIT 100',[userId]),listBillingPrices(env),rows(env,'SELECT * FROM billing_operations WHERE user_id=? ORDER BY created_at_ms DESC,id DESC LIMIT 12',[userId]),first(env,`SELECT
    COALESCE(SUM(CASE WHEN kind='paid' THEN available_units ELSE 0 END),0) AS paidAvailableUnits,
    COALESCE(SUM(CASE WHEN kind='promo' AND source='manual' THEN available_units ELSE 0 END),0) AS manualPromoAvailableUnits,
    COALESCE(SUM(CASE WHEN source='subscription' THEN available_units ELSE 0 END),0) AS subscriptionAvailableUnits
    FROM credit_grants WHERE user_id=? AND (expires_at_ms IS NULL OR expires_at_ms>?)`,[userId,Date.now()])])
  if(!wallet) throw new AppError(BizCode.COMMON_NOT_FOUND,'账户不存在。',404)
  return {mode:settings.mode,account:account(wallet),grants:grants.map(grant),prices,recentOperations:recent.map((row)=>operation(row)),balances}
}
export async function updateBillingConsent(env:ApiBindings,userId:string,input:BillingConsentRequest) {
  const available=await listBillingPrices(env)
  const ids=[...new Set(input.priceVersionIds)]
  if(ids.some((id)=>!available.some((item)=>item.id===id))) return fail('报价版本已更新，请刷新后重新确认。',409)
  if(input.maxOperationUnits>0&&!ids.length) return fail('请明确选择接受的价格版本。')
  await ensureAccount(env,userId)
  await env.DB.prepare('UPDATE credit_accounts SET max_operation_units=?,price_version_ids_json=? WHERE user_id=?').bind(input.maxOperationUnits,JSON.stringify(input.maxOperationUnits?ids:[]),userId).run()
  return getBillingOverview(env,userId)
}
export async function listBillingEntries(env:ApiBindings,userId:string,kind:'ledger'|'usage'|'operations',page:number,pageSize:number) {
  const table={ledger:'credit_ledger',usage:'model_usage_events',operations:'billing_operations'}[kind]
  const key=kind==='usage'?'call_id':'id'
  const query=kind==='usage' ? `SELECT u.*,CASE WHEN p.id IS NULL THEN NULL ELSE COALESCE(json_extract(p.payload_json,'$.procurementStatus'),'confirmed') END AS procurement_status FROM model_usage_events u JOIN billing_operations o ON o.id=u.operation_id LEFT JOIN billing_price_versions p ON p.id=o.price_version_id WHERE u.user_id=? ORDER BY u.created_at_ms DESC,u.call_id DESC LIMIT ? OFFSET ?` : `SELECT * FROM ${table} WHERE user_id=? ORDER BY created_at_ms DESC,${key} DESC LIMIT ? OFFSET ?`
  const [items,total]=await Promise.all([rows(env,query,[userId,pageSize,(page-1)*pageSize]),first(env,`SELECT COUNT(*) AS total FROM ${table} WHERE user_id=?`,[userId])])
  return {items:items.map((row)=>kind==='ledger'?BillingLedgerEntrySchema.parse(camel(row)):kind==='usage'?usage(row):operation(row)),page,pageSize,total:Number(total!.total)}
}
export async function createBillingGrant(env:ApiBindings,actorUserId:string,input:CreateBillingGrantRequest) {
  if(input.kind==='paid'&&input.expiresAtMs!==null) return fail('充值点数不设置有效期。')
  if(input.expiresAtMs!==null&&input.expiresAtMs<=Date.now()) return fail('批次到期时间必须晚于现在。')
  const requestHash=JSON.stringify({kind:input.kind,units:input.units,cashAmountMicros:input.cashAmountMicros,expiresAtMs:input.expiresAtMs,reason:input.reason})
  const previous=await first(env,'SELECT * FROM credit_grants WHERE user_id=? AND idempotency_key=?',[input.userId,input.idempotencyKey])
  if(previous) { if(previous.request_hash!==requestHash) return fail('入账标识已用于不同的金额或理由。',409);return grant(previous) }
  await ensureAccount(env,input.userId)
  const id=uuidv7(),now=Date.now()
  try { await databaseConflict(()=>env.DB.batch([
    env.DB.prepare('INSERT INTO credit_grants(id,user_id,kind,units,cash_amount_micros,expires_at_ms,idempotency_key,request_hash,reason,actor_user_id,created_at_ms) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,input.userId,input.kind,input.units,input.cashAmountMicros,input.expiresAtMs,input.idempotencyKey,requestHash,input.reason,actorUserId,now),
    env.DB.prepare("INSERT INTO credit_ledger(id,user_id,grant_id,kind,available_delta,reserved_delta,revenue_micros,reason,actor_user_id,created_at_ms) VALUES(?,?,?,'grant',?,0,0,?,?,?)").bind(uuidv7(),input.userId,id,input.units,input.reason,actorUserId,now),
  ])) } catch(error) {
    const raced=await first(env,'SELECT * FROM credit_grants WHERE user_id=? AND idempotency_key=?',[input.userId,input.idempotencyKey])
    if(raced?.request_hash===requestHash) return grant(raced)
    throw error
  }
  return grant((await first(env,'SELECT * FROM credit_grants WHERE id=?',[id]))!)
}
export async function publishBillingPrice(env:ApiBindings,actorUserId:string,input:CreateBillingPriceRequest) {
  const settings=await getBillingSettings(env)
  if(input.pricingMode==='fixed'&&!['single_chat','group_chat','image','image_generation'].includes(input.scene)) return fail('固定计次仅适用于单聊、群聊和生图。')
  if(input.currency==='CNY'&&input.fxPpm!==1_000_000) return fail('人民币费率的汇率必须为 1。')
  if(input.status==='published') {
    if(!input.confirmed) return fail('发布前必须确认采购价格或暂估值、计价方式和适用模型。')
    if(input.pricingMode==='fixed'&&input.fixedChargeUnits===0) return fail('固定扣费必须至少为 1 个记账单位。')
    if(['image','image_generation'].includes(input.scene) && input.imageCostMicros===null) return fail('图片服务必须设置单张采购价格或暂估值。')
    if(input.pricingMode!=='fixed'&&!['image','image_generation'].includes(input.scene) && (!input.inputMicrosPerMillion||!input.outputMicrosPerMillion)) return fail('按量文本模型必须具有明确输入和输出价格。')
    assertMargin(input,settings)
  }
  let display:ReturnType<typeof priceDisplayRates>
  try {
    display=priceDisplayRates(input)
    const bound=calculateUsage(input,['image','image_generation'].includes(input.scene)&&input.imageCostMicros!==null?{imageCount:1}:{inputTokens:input.maxInputTokens,outputTokens:input.maxOutputTokens},true)
    if(bound) {
      safeBillingInteger(BigInt(bound.costMicros)*BigInt(input.maxCalls))
      if(input.pricingMode!=='fixed') roundChargeUnits(safeBillingInteger(BigInt(bound.chargeUnits!)*BigInt(input.maxCalls)+BigInt(input.serviceFeeUnits)))
    }
    if(input.pricingMode==='fixed') safeBillingInteger(BigInt(input.fixedChargeUnits))
    else safeBillingInteger(BigInt(input.serviceFeeUnits)*10n*1_000_000_000_000n/(BigInt(input.saleMultiplierPpm)*BigInt(input.bufferPpm)))
  } catch { return fail('费率或倍率超出安全整数金额范围。') }
  const id=uuidv7(),now=Date.now(),payload={...input,...display}
  await env.DB.prepare('INSERT INTO billing_price_versions(id,provider,model,scene,status,confirmed,effective_at_ms,payload_json,created_by_user_id,created_at_ms) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,input.provider,input.model,input.scene,input.status,input.confirmed?1:0,input.effectiveAtMs,JSON.stringify(payload),actorUserId,now).run()
  return BillingPriceVersionSchema.parse({...payload,id,createdAtMs:now,createdByUserId:actorUserId})
}
export async function updateBillingSettings(env:ApiBindings,actorUserId:string,input:UpdateBillingSettingsRequest) {
  if(input.minimumMarginBps+input.feeBps>=10_000) return fail('毛利和费用比率之和必须小于100%。')
  // Zero budgets permit only explicitly priced zero-cost fixed operations; positive costs still fail reservation checks.
  const now=Date.now()
  await env.DB.batch([
    env.DB.prepare("UPDATE billing_settings SET mode=?,max_operation_cost_micros=?,daily_cost_budget_micros=?,total_cost_budget_micros=?,minimum_margin_bps=?,fee_bps=?,updated_at_ms=? WHERE id='global'").bind(input.mode,input.maxOperationCostMicros,input.dailyCostBudgetMicros,input.totalCostBudgetMicros,input.minimumMarginBps,input.feeBps,now),
    env.DB.prepare('INSERT INTO billing_settings_audit(id,actor_user_id,payload_json,reason,created_at_ms) VALUES(?,?,?,?,?)').bind(uuidv7(),actorUserId,JSON.stringify(input),input.reason,now),
  ])
  return getBillingSettings(env)
}
export async function getBillingAdminOverview(env:ApiBindings) {
  await syncUserSubscription(env)
  const [settings,accounts,prices,modelRows,recent,summary]=await Promise.all([
    getBillingSettings(env),rows(env,'SELECT * FROM credit_accounts ORDER BY user_id LIMIT 200'),listBillingPrices(env,true),
    rows(env,"SELECT provider,model,credential_source,COUNT(*) AS calls,COALESCE(SUM(input_tokens),0) AS input_tokens,COALESCE(SUM(output_tokens),0) AS output_tokens,COALESCE(SUM(cache_read_tokens),0) AS cache_read_tokens,COALESCE(SUM(cost_micros),0) AS known_cost_micros,SUM(CASE WHEN cost_micros IS NULL THEN 1 ELSE 0 END) AS unknown_cost_calls FROM model_usage_events GROUP BY provider,model,credential_source ORDER BY calls DESC LIMIT 200"),
    rows(env,'SELECT * FROM billing_operations ORDER BY created_at_ms DESC,id DESC LIMIT 100'),
    first(env,"SELECT (SELECT COUNT(*) FROM credit_accounts) AS total_accounts,(SELECT COALESCE(SUM(available_units),0) FROM credit_accounts) AS available_units,(SELECT COALESCE(SUM(reserved_units),0) FROM credit_accounts) AS reserved_units,(SELECT COALESCE(SUM(charged_units-refunded_units),0) FROM billing_operations) AS charged_units,(SELECT COALESCE(SUM(cash_amount_micros),0) FROM credit_grants WHERE kind='paid') AS paid_cash_micros,(SELECT COALESCE(SUM(revenue_micros),0) FROM credit_ledger) AS recognized_revenue_micros,(SELECT COALESCE(SUM(cost_micros),0) FROM model_usage_events) AS known_cost_micros,(SELECT COUNT(*) FROM model_usage_events WHERE cost_micros IS NULL) AS unknown_cost_calls,(SELECT COUNT(*) FROM model_usage_events WHERE credential_source='byok') AS byok_calls,(SELECT COUNT(*) FROM billing_operations) AS operations,(SELECT COUNT(*) FROM billing_operations WHERE status='reconciling') AS reconciling"),
  ])
  return {settings,accounts:accounts.map(account),prices,models:modelRows.map(camel),recentOperations:recent.map((row)=>operation(row)),summary:camel(summary!)}
}
