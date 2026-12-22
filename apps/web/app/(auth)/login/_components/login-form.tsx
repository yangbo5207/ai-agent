"use client"

import { useEffect,useState } from 'react'
import Link from 'next/link'
import type { WebPasswordLoginRequest } from '@repo/contracts'
import { useForm } from 'react-hook-form'
import { GithubIcon } from '@/components/github-icon'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Field,FieldError,FieldGroup,FieldLabel,FieldSeparator } from '@repo/ui/field'
import { authEntryHref,readAuthNext,storeAuthNext } from '@/lib/companion-entry'
import { useWebLogin } from '../hooks/use-web-login'

export function LoginForm() {
  const [next,setNext]=useState('/')
  useEffect(()=>{const destination=readAuthNext();setNext(destination);storeAuthNext(destination)},[])
  const {error,isGithubSubmitting,isSubmitting,loginWithGithub,submit}=useWebLogin()
  const {register,handleSubmit,formState:{errors}}=useForm<WebPasswordLoginRequest>({defaultValues:{email:'',password:''}})
  const busy=isSubmitting||isGithubSubmitting
  return <form onSubmit={handleSubmit(submit)} className="space-y-6">
    <div><h1 className="text-2xl font-medium">欢迎回来</h1><p className="mt-2 text-xs leading-6 text-muted-foreground">登录，继续与你的伙伴相处。</p></div>
    <FieldGroup>
      <Field><FieldLabel htmlFor="email">邮箱</FieldLabel><Input id="email" type="email" autoComplete="email" maxLength={254} disabled={busy} {...register('email',{required:'请输入邮箱'})}/><FieldError errors={errors.email?[errors.email]:undefined}/></Field>
      <Field><div className="flex items-center justify-between gap-3"><FieldLabel htmlFor="password">密码</FieldLabel><Link href={authEntryHref('/recovery',next)} className="text-xs text-muted-foreground hover:underline">忘记密码</Link></div><Input id="password" type="password" autoComplete="current-password" disabled={busy} {...register('password',{required:'请输入密码'})}/><FieldError errors={errors.password?[errors.password]:undefined}/></Field>
      {error?<p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm leading-6 text-destructive">{error}</p>:null}
      <Button type="submit" disabled={busy} className="h-11 rounded-full">{isSubmitting?'正在登录…':'登录'}</Button>
      <FieldSeparator>或</FieldSeparator>
      <Button variant="outline" type="button" disabled={busy} onClick={loginWithGithub} className="h-11 rounded-full"><GithubIcon className="size-4"/>{isGithubSubmitting?'正在前往 GitHub…':'使用 GitHub 登录'}</Button>
    </FieldGroup>
    <p className="text-center text-xs leading-6 text-muted-foreground">第一次来？ <Link href={authEntryHref('/register',next)} className="font-medium underline underline-offset-4">创建账户</Link></p>
  </form>
}
