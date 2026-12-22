"use client"

import { useEffect,useState,type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { WebRegisterRequestSchema,type WebRegisterResponse } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Field,FieldLabel } from '@repo/ui/field'
import { AuthEntryShell } from '@/components/auth-entry-shell'
import { saveClientSession } from '@/auth/client-session'
import { http } from '@/lib/http'
import { authEntryHref,consumeAuthNext,readAuthNext,storeAuthNext } from '@/lib/companion-entry'
import { captureGrowthAttribution,readGrowthAttribution,trackGrowthEvent } from '@/lib/growth-events'

export default function RegisterPage() {
  const router=useRouter(),[next,setNext]=useState('/'),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null)
  useEffect(()=>{const destination=readAuthNext();setNext(destination);storeAuthNext(destination);captureGrowthAttribution();void trackGrowthEvent('signup_open')},[])
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return
    const data=new FormData(event.currentTarget)
    const payload=WebRegisterRequestSchema.safeParse({name:data.get('name'),email:data.get('email'),password:data.get('password'),attribution:readGrowthAttribution()??undefined})
    if(!payload.success){setError('请输入称呼、有效邮箱，以及至少10位且不超过72字节的密码。');return}
    if(data.get('password')!==data.get('confirm')){setError('两次输入的密码不一致。');return}
    setBusy(true);setError(null)
    try{const result=await http.post<WebRegisterResponse>('/auth/web/register',payload.data,{headers:{Authorization:''}});saveClientSession(result);router.replace(consumeAuthNext())}
    catch(cause){setError(cause instanceof Error?cause.message:'暂时无法创建账户，请稍后重试。');setBusy(false)}
  }
  return <AuthEntryShell><form onSubmit={submit} className="space-y-5">
    <div><h1 className="text-2xl font-medium">从认识你开始</h1><p className="mt-2 text-xs leading-6 text-muted-foreground">创建账户，保存你的伙伴与对话。</p></div>
    <Field><FieldLabel htmlFor="name">怎么称呼你</FieldLabel><Input id="name" name="name" autoComplete="nickname" maxLength={120} required disabled={busy}/></Field>
    <Field><FieldLabel htmlFor="email">邮箱</FieldLabel><Input id="email" name="email" type="email" autoComplete="email" maxLength={254} required disabled={busy}/></Field>
    <Field><FieldLabel htmlFor="password">设置密码</FieldLabel><Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={72} required disabled={busy}/><p className="text-xs leading-6 text-muted-foreground">至少10位。建议使用不同于其他网站的密码。</p></Field>
    <Field><FieldLabel htmlFor="confirm">再次输入密码</FieldLabel><Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={10} maxLength={72} required disabled={busy}/></Field>
    {error?<p role="alert" className="text-sm leading-6 text-destructive">{error}</p>:null}
    <Button className="h-11 w-full rounded-full" type="submit" disabled={busy}>{busy?'正在创建…':'创建账户'}</Button>
    <p className="text-center text-xs text-muted-foreground">已有账户？ <Link href={authEntryHref('/login',next)} className="underline underline-offset-4">登录</Link></p>
  </form></AuthEntryShell>
}
