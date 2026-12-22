import type { Context } from 'hono'
import { BizCode } from '@repo/contracts'
import type { ApiBindings } from '@/bindings'
import { AppError } from '@/lib/app-error'
import { hashTokenJti } from './token-hash'

export async function limitWebAuth(c:Context<{Bindings:ApiBindings}>,action:string,identity?:string) {
  const now=Date.now(),windowMs=action==='login'||action==='reset'?15*60_000:60*60_000
  // Only trust Cloudflare's connecting IP, never a caller-controlled forwarding chain.
  const ip=c.req.header('cf-connecting-ip')??'local-unidentified'
  const limits=[{kind:'ip',value:ip,max:action==='login'?30:action==='reset'?15:8},...(identity?[{kind:'identity',value:identity,max:action==='login'?10:4}]:[])]
  for(const item of limits) {
    const bucket=await hashTokenJti(`${action}:${item.kind}:${item.value}:${Math.floor(now/windowMs)}`)
    const row=await c.env.DB.prepare('INSERT INTO web_auth_rate_limits(bucket_key,attempts,expires_at_ms) VALUES(?,1,?) ON CONFLICT(bucket_key) DO UPDATE SET attempts=attempts+1 RETURNING attempts').bind(bucket,now+windowMs).first<{attempts:number}>()
    if(!row||row.attempts>item.max) {
      c.header('Retry-After',String(Math.ceil(windowMs/1000)))
      throw new AppError(BizCode.BIZ_RULE_VIOLATION,'操作较频繁，请稍后再试。',429)
    }
  }
  c.executionCtx.waitUntil(c.env.DB.prepare('DELETE FROM web_auth_rate_limits WHERE expires_at_ms<?').bind(now-windowMs).run().then(()=>undefined))
}
