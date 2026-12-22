"use client"

import { Suspense,useEffect,useRef,useState } from 'react'
import Link from 'next/link'
import { useRouter,useSearchParams } from 'next/navigation'
import { GithubIcon } from '@/components/github-icon'
import { Button } from '@repo/ui/button'
import { AuthEntryShell } from '@/components/auth-entry-shell'
import { consumeStoredGithubOAuthState,loginByGithubTicket } from '@/auth/login-client'
import { authEntryHref,consumeAuthNext,readAuthNext } from '@/lib/companion-entry'

function GithubCallback() {
  const router=useRouter(),params=useSearchParams(),started=useRef(false)
  const [error,setError]=useState<string|null>(null),[next,setNext]=useState('/')
  useEffect(()=>{
    if(started.current)return
    started.current=true;setNext(readAuthNext())
    const ticket=params.get('ticket'),state=params.get('state'),expected=consumeStoredGithubOAuthState()
    // Remove short-lived authorization material from the address bar/history.
    window.history.replaceState(null,'','/login/github/callback')
    if(params.get('error')){setError('GitHub 登录未完成，请返回后重新尝试。');return}
    if(!ticket||!state||!expected||state!==expected){setError('登录确认已失效，请重新发起 GitHub 登录。');return}
    void loginByGithubTicket({ticket}).then(()=>router.replace(consumeAuthNext())).catch(cause=>setError(cause instanceof Error?cause.message:'GitHub 登录未完成，请稍后再试。'))
  },[params,router])
  return <div className="text-center"><GithubIcon className="mx-auto size-8 text-primary"/><h1 className="mt-5 text-xl font-medium">{error?'还没能完成登录':'正在进入你的陪伴空间'}</h1><p className="mt-3 text-sm leading-7 text-muted-foreground" role={error?'alert':'status'}>{error??'请稍候，你选择的伙伴和场景会继续保留。'}</p>{error?<Button asChild className="mt-6 h-11 w-full rounded-full"><Link href={authEntryHref('/login',next)}>返回登录</Link></Button>:null}</div>
}
export default function GithubLoginCallbackPage(){return <AuthEntryShell><Suspense fallback={<p role="status" className="text-sm text-muted-foreground">正在进入你的陪伴空间…</p>}><GithubCallback/></Suspense></AuthEntryShell>}
