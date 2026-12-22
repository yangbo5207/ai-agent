// A manual pure check with no Node-only imports or application startup side effects.
import { BillingPriceVersionSchema, CreateBillingPriceRequestSchema, type CreateBillingPriceRequest } from '@repo/contracts'
import { calculateOperationCharge, calculateOperationReservation, calculateUsage, isZeroFixedProcurement, priceDisplayRates } from './pricing'

const price:CreateBillingPriceRequest={provider:'example',model:'priced-model',scene:'single_chat',status:'draft',pricingMode:'usage',fixedChargeUnits:0,procurementStatus:'confirmed',currency:'CNY',inputMicrosPerMillion:2_000_000,cacheReadMicrosPerMillion:40_000,cacheWriteMicrosPerMillion:2_000_000,outputMicrosPerMillion:8_000_000,imageCostMicros:null,fxPpm:1_000_000,purchaseMultiplierPpm:1_000_000,saleMultiplierPpm:3_000_000,bufferPpm:1_200_000,serviceFeeUnits:0,maxInputTokens:16000,maxOutputTokens:2048,maxCalls:8,confirmed:false,effectiveAtMs:0,reason:'Test fixture'}
function equal(actual:unknown,expected:unknown,label:string) {
  if(JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error(`Billing pricing check failed: ${label}`)
}
export function runBillingPricingChecks() {
  const legacy = { ...price, pricingMode: undefined, fixedChargeUnits: undefined }
  equal(CreateBillingPriceRequestSchema.parse(legacy).pricingMode,'fixed','new chat price defaults to fixed')
  equal(CreateBillingPriceRequestSchema.parse(legacy).fixedChargeUnits,1,'new message defaults to one unit')
  equal(CreateBillingPriceRequestSchema.parse({...legacy,scene:'image_generation'}).fixedChargeUnits,20_000,'new image defaults to twenty points')
  equal(CreateBillingPriceRequestSchema.safeParse({...legacy,fixedChargeUnits:0.5}).success,false,'fixed charges use integer ledger units')
  const oldVersion=BillingPriceVersionSchema.parse({...legacy,...priceDisplayRates(price),id:'old-price',createdAtMs:0,createdByUserId:null})
  equal(oldVersion.pricingMode,'usage','stored legacy versions retain usage pricing')
  equal(calculateOperationCharge(oldVersion,[{inputTokens:1000,outputTokens:100}]),1010,'legacy price remains unchanged')
  equal(calculateUsage(price,{inputTokens:1000,cacheReadTokens:500,outputTokens:100,reasoningTokens:90}),{costMicros:1820,chargeUnits:656},'cached input')
  equal(calculateUsage(price,{inputTokens:1000,cacheReadTokens:500,outputTokens:100}),calculateUsage(price,{inputTokens:1000,cacheReadTokens:500,outputTokens:100,reasoningTokens:90}),'reasoning subset')
  const events=Array.from({length:64},()=>({inputTokens:1,outputTokens:0}))
  equal(calculateOperationCharge(price,events),50,'single operation rounding')
  equal(calculateOperationCharge({...price,serviceFeeUnits:1000},[]),0,'no delivered call, no service fee')
  equal(priceDisplayRates(price).inputUnitsPerMillion,720000,'published sale rate')
  equal(priceDisplayRates({...price,purchaseMultiplierPpm:2_000_000}).inputUnitsPerMillion,1440000,'procurement multiplier')
  equal(calculateUsage(price,{inputTokens:10}),null,'missing output usage')
  equal(calculateUsage(price,{imageCount:1}),null,'unknown image procurement')
  const fixed:CreateBillingPriceRequest={...price,pricingMode:'fixed',fixedChargeUnits:1,serviceFeeUnits:1000}
  equal(calculateOperationCharge(fixed,events),1,'one message costs one unit without rounding or service fee')
  equal(calculateOperationCharge({...fixed,scene:'group_chat'},events),1,'multiple group replies cost one message')
  equal(calculateOperationCharge(fixed,[]),1,'a delivered local reply still costs one message')
  equal(calculateUsage(fixed,{inputTokens:1000,cacheReadTokens:500,outputTokens:100}),{costMicros:1820,chargeUnits:null},'fixed mode still records procurement cost without per-call retail charges')
  const image:CreateBillingPriceRequest={...fixed,scene:'image_generation',fixedChargeUnits:20_000,imageCostMicros:50_000}
  equal(calculateOperationCharge(image,[]),0,'no delivered image is free')
  equal(calculateOperationCharge(image,[{imageCount:1}]),20_000,'one image costs twenty points')
  equal(calculateOperationCharge(image,[{imageCount:1},{imageCount:2}]),60_000,'only delivered image counts determine image charge')
  equal(calculateOperationCharge({...image,purchaseMultiplierPpm:2_000_000,saleMultiplierPpm:9_000_000},[{imageCount:1}]),20_000,'procurement and markups do not change a fixed retail charge')
  equal(calculateUsage({...image,purchaseMultiplierPpm:2_000_000},{imageCount:1}),{costMicros:100_000,chargeUnits:null},'procurement multiplier still changes tracked cost')
  equal(priceDisplayRates(image).imageUnits,20_000,'published fixed image price')
  equal(calculateOperationCharge({...fixed,fixedChargeUnits:0},events),0,'zero fixed retail charge')
  const zeroEstimate:CreateBillingPriceRequest={...fixed,procurementStatus:'estimated',inputMicrosPerMillion:0,cacheReadMicrosPerMillion:0,cacheWriteMicrosPerMillion:0,outputMicrosPerMillion:0}
  const reservation=calculateOperationReservation(zeroEstimate,'single_chat')
  equal([reservation.reserveUnits,reservation.maxCostMicros,reservation.costKnown],[1,0,true],'zero procurement estimate keeps one unit retail reservation')
  equal(isZeroFixedProcurement(zeroEstimate),true,'zero fixed estimate is explicit')
  equal(isZeroFixedProcurement({...zeroEstimate,procurementStatus:'confirmed'}),true,'confirmed free procurement permits a zero cost reservation')
  equal(isZeroFixedProcurement({...zeroEstimate,pricingMode:'usage'}),false,'usage pricing cannot use zero-estimate fixed bypass')
  equal(calculateOperationReservation({...image,procurementStatus:'estimated',imageCostMicros:0,maxCalls:64},'image_generation').reserveUnits,20_000,'one image reservation remains twenty points')
  equal(calculateOperationReservation({...image,procurementStatus:'estimated',imageCostMicros:0,maxCalls:64},'image_generation').maxCalls,1,'image reservation follows the route single-image cap')
}
