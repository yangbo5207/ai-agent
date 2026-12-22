"use client"

import { useEffect,useState,type FormEvent } from 'react'
import Link from 'next/link'
import { WebRecoveryRequestSchema,WebResetPasswordRequestSchema,type WebRecoveryResponse } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Field,FieldLabel } from '@repo/ui/field'
import { AuthEntryShell } from '@/components/auth-entry-shell'
import { clearClientSession } from '@/auth/client-session'
import { http } from '@/lib/http'
import { authEntryHref,readAuthNext,storeAuthNext } from '@/lib/companion-entry'

export default function RecoveryPage() {
  const [next,setNext]=useState('/'),[mode,setMode]=useState<'request'|'reset'>('request'),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[message,setMessage]=useState<string|null>(null)
  useEffect(()=>{const destination=readAuthNext();setNext(destination);storeAuthNext(destination)},[])
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if(busy)return
    const data=new FormData(event.currentTarget)
    setError(null);setMessage(null)
    const input=mode==='request'?WebRecoveryRequestSchema.safeParse({email:data.get('email'),contact:data.get('contact'),details:data.get('details')}):WebResetPasswordRequestSchema.safeParse({token:String(data.get('token')??'').trim(),password:data.get('password')})
    if(!input.success){setError(mode==='request'?'请填写邮箱、有效联系方式和至少10字的核验说明。':'请输入完整恢复码和至少10位的新密码。');return}
    if(mode==='reset'&&data.get('password')!==data.get('confirm')){setError('两次输入的密码不一致。');return}
    setBusy(true)
    try{
      if(mode==='request'){const result=await http.post<WebRecoveryResponse>('/auth/web/password/recovery/request',input.data,{headers:{Authorization:''}});setMessage(`${result.message}\n申请编号：${result.requestId}`)}
      else{await http.post('/auth/web/password/recovery/reset',input.data,{headers:{Authorization:''}});clearClientSession();setMessage('密码已更新，旧登录会话已退出。请使用新密码登录。')}
    }catch(cause){setError(cause instanceof Error?cause.message:'暂时无法处理，请稍后再试。')}finally{setBusy(false)}
  }
  return <AuthEntryShell><div className="space-y-5">
    <div><h1 className="text-2xl font-medium">找回你的账户</h1><p className="mt-2 text-xs leading-6 text-muted-foreground">目前使用人工身份核验，不会自动发送邮件。仅邮箱不能证明账户所有权。</p></div>
    <div className="grid grid-cols-2 rounded-xl bg-muted p-1" role="group" aria-label="恢复方式">{(['request','reset'] as const).map(value=><button type="button" key={value} disabled={busy} aria-pressed={mode===value} onClick={()=>{setMode(value);setError(null);setMessage(null)}} className={`rounded-lg px-2 py-2 text-xs ${mode===value?'bg-background text-foreground':'text-muted-foreground'}`}>{value==='request'?'申请人工核验':'我已有恢复码'}</button>)}</div>
    <form key={mode} onSubmit={submit} className="space-y-4">
      {mode==='request'?<>
        <Field><FieldLabel htmlFor="email">账户邮箱</FieldLabel><Input id="email" name="email" type="email" autoComplete="email" required maxLength={254} disabled={busy}/></Field>
        <Field><FieldLabel htmlFor="contact">可联系到你的方式</FieldLabel><Input id="contact" name="contact" autoComplete="off" required minLength={3} maxLength={300} disabled={busy}/></Field>
        <Field><FieldLabel htmlFor="details">帮助核验身份的说明</FieldLabel><textarea id="details" name="details" required minLength={10} maxLength={1500} rows={4} disabled={busy} className="w-full rounded-md border border-input bg-transparent p-3 text-sm outline-offset-4"/><p className="text-xs leading-6 text-muted-foreground">说明曾使用的伙伴、近期使用情况等。不要填写密码、密钥或证件号码。</p></Field>
      </>:<>
        <Field><FieldLabel htmlFor="token">一次性恢复码</FieldLabel><Input id="token" name="token" autoComplete="off" required minLength={64} maxLength={64} disabled={busy}/><p className="text-xs leading-6 text-muted-foreground">管理员核验后交付，30分钟内有效，仅可使用一次。</p></Field>
        <Field><FieldLabel htmlFor="password">新密码</FieldLabel><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} disabled={busy}/></Field>
        <Field><FieldLabel htmlFor="confirm">再次输入新密码</FieldLabel><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={72} disabled={busy}/></Field>
      </>}
      {error?<p role="alert" className="text-sm leading-6 text-destructive">{error}</p>:null}
      {message?<p role="status" className="whitespace-pre-wrap break-words rounded-xl bg-primary/10 p-3 text-xs leading-7 text-foreground">{message}</p>:null}
      <Button type="submit" className="h-11 w-full rounded-full" disabled={busy||!!message}>{busy?'正在处理…':mode==='request'?'提交申请':'更新密码'}</Button>
    </form>
    <p className="text-center text-xs text-muted-foreground"><Link href={authEntryHref('/login',next)} className="underline underline-offset-4">返回登录</Link></p>
  </div></AuthEntryShell>
}
