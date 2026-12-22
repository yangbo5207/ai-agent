"use client"

import { useEffect,useRef,useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight,HeartHandshake,MessageCircle,RefreshCw } from 'lucide-react'
import { Button } from '@repo/ui/button'
import { getGrowthCatalog,growthImageUrl } from '@/auth/growth'
import { readClientSession } from '@/auth/client-session'
import { authEntryHref,buildCompanionEntry,readAuthNext,storeAuthNext } from '@/lib/companion-entry'
import { captureGrowthAttribution,trackGrowthEvent } from '@/lib/growth-events'
import styles from '../(dashboard)/_components/inbox/inbox-theme.module.css'

export function WelcomePage() {
  const router=useRouter(),[next,setNext]=useState('/'),[selectedId,setSelectedId]=useState<string|null>(null),[scenarioId,setScenarioId]=useState<string|null>(null),tracked=useRef(false)
  const catalog=useQuery({queryKey:['public-growth-catalog'],queryFn:({signal})=>getGrowthCatalog(signal),staleTime:60_000,retry:1})
  useEffect(()=>{setNext(readAuthNext());captureGrowthAttribution();if(!tracked.current){tracked.current=true;void trackGrowthEvent('landing_view')}},[])
  const data=catalog.data,companions=data?.companions??[]
  const scenario=data?.scenarios.find(item=>item.id===scenarioId)
  const intendedAgentId=selectedId??scenario?.agentId??null
  // The first portrait is only a preview. It must not replace a selected scene's
  // companion (or turn a scene-only creation intent into an arbitrary adoption).
  const selected=intendedAgentId?companions.find(item=>item.id===intendedAgentId):companions[0]
  function enter(destination=next) {
    storeAuthNext(destination)
    router.push(readClientSession()?destination:authEntryHref('/register',destination))
  }
  function selectCompanion(id:string){setSelectedId(id);void trackGrowthEvent('companion_open',{targetId:id})}
  function selectScenario(id:string){setScenarioId(id);setSelectedId(null);void trackGrowthEvent('scenario_open',{targetId:id})}
  const startDestination=selectedId||scenarioId?buildCompanionEntry({agentId:intendedAgentId,scenarioId}):next
  return <main className={`${styles.theme} min-h-[100dvh] bg-[var(--companion-bg)] text-[var(--companion-fg)]`}>
    <header className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-5 px-5 sm:px-9"><Link href="/welcome" className="inline-flex items-center gap-2.5 font-semibold"><HeartHandshake className="size-5 text-[var(--companion-accent)]"/>Companion</Link><nav className="flex items-center gap-5 text-xs sm:gap-8"><a href="#companions" className="hidden text-[var(--companion-muted)] hover:text-[var(--companion-fg)] sm:inline">认识伙伴</a><Link href={authEntryHref('/login',startDestination)} className="rounded-full border border-[var(--companion-border)] px-5 py-2.5 hover:bg-[var(--companion-hover)]">登录</Link></nav></header>
    <div className="mx-auto max-w-7xl px-5 pb-16 sm:px-9">
      <section className="grid items-center gap-10 pb-16 pt-8 md:grid-cols-[1.05fr_1fr] md:gap-14 md:pb-24 md:pt-12">
        <div><h1 className="max-w-xl text-4xl font-medium leading-tight tracking-tight sm:text-5xl">{data?.landingTitle||'从一次相遇，聊到日常。'}</h1><p className="mt-6 max-w-md text-sm leading-8 text-[var(--companion-muted)]">{data?.landingDescription||'找到与你合拍的 AI 伙伴。分享心情，交换故事，让对话自然发生。'}</p><Button type="button" onClick={()=>enter(startDestination)} className="mt-8 h-12 rounded-full px-7 text-sm">开始相遇<ArrowRight className="ml-2 size-4"/></Button></div>
        {catalog.isPending?<div className="aspect-[5/4] rounded-3xl bg-[var(--companion-panel)]" role="status" aria-label="正在读取伙伴形象"/>:selected?.imageUrl?<div className="grid grid-cols-[1fr_.65fr] items-end gap-3 sm:gap-5"><img src={growthImageUrl(selected.imageUrl)} alt={`${selected.name}的角色形象`} width={560} height={700} fetchPriority="high" className="aspect-[4/5] w-full rounded-3xl object-cover"/>{companions.find(item=>item.id!==selected.id&&item.imageUrl)?<img src={growthImageUrl(companions.find(item=>item.id!==selected.id&&item.imageUrl)!.imageUrl!)} alt="另一位可认识的 AI 伙伴" width={360} height={500} className="mb-7 aspect-[3/4] w-full rounded-3xl object-cover"/>:<div className="mb-7 border-l border-[var(--companion-border)] pl-4 text-xs leading-7 text-[var(--companion-muted)]">先认识 TA，<br/>再慢慢熟悉。</div>}</div>:<div className="flex aspect-[5/4] items-center rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-8"><div><MessageCircle className="size-8 text-[var(--companion-accent)]"/><p className="mt-5 text-xl leading-relaxed">一句「你好」，<br/>也可以是一个开始。</p><p className="mt-3 text-xs leading-6 text-[var(--companion-muted)]">{catalog.isError?'伙伴暂时无法显示，仍可创建账户。':'公开伙伴会在发布后出现在这里。'}</p></div></div>}
      </section>
      {catalog.isError?<div role="alert" className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--companion-border)] p-4 text-sm"><p className="text-[var(--companion-muted)]">暂时无法读取最新内容。</p><Button type="button" variant="outline" onClick={()=>{void catalog.refetch()}} disabled={catalog.isFetching} className="rounded-full"><RefreshCw className="size-3.5"/>重新加载</Button></div>:null}
      {data?.trial?<aside className="mb-14 flex flex-col gap-4 rounded-2xl border border-[#51404c] bg-[var(--companion-accent-soft)] px-6 py-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium text-[var(--companion-accent)]">新账户可获得「{data.trial.name}」</p><p className="mt-2 text-xs leading-6 text-[var(--companion-muted)]">{data.trial.durationDays} 天体验，包含 {data.trial.includedCreditUnits/1000} 陪伴点，可创建 {data.trial.maxAgents} 位伙伴，最多 {data.trial.messageLimit} 次聊天、{data.trial.imageLimit} 次生图。符合条件的新账户自动开通一次，具体权益以账户内展示为准。</p></div></aside>:null}
      {data?.scenarios.length?<section className="mb-16"><h2 className="text-2xl font-medium">今天，想聊些什么？</h2><p className="mt-3 text-sm text-[var(--companion-muted)]">选一个起点，登录后可以修改，也可以自由发挥。</p><div className="mt-6 flex flex-wrap gap-3">{data.scenarios.map(item=><button key={item.id} type="button" aria-pressed={scenarioId===item.id} onClick={()=>selectScenario(item.id)} className={`max-w-full rounded-2xl border px-5 py-4 text-left transition-colors ${scenarioId===item.id?'border-[#806176] bg-[var(--companion-accent-soft)]':'border-[var(--companion-border)] bg-[var(--companion-panel)] hover:bg-[var(--companion-hover)]'}`}><span className="text-sm">{item.title}</span>{item.description?<span className="mt-1 block max-w-xs text-xs leading-6 text-[var(--companion-muted)]">{item.description}</span>:null}</button>)}</div></section>:null}
      <section id="companions" className="scroll-mt-6"><h2 className="text-2xl font-medium">先认识一位伙伴</h2><p className="mt-3 text-sm text-[var(--companion-muted)]">公开的角色创作，各自有故事，也各自有性格。</p>
        <div className="mt-7 grid gap-8 lg:grid-cols-[1fr_360px]"><div className="grid content-start grid-cols-2 gap-4 sm:grid-cols-3">{companions.map(item=><button type="button" key={item.id} onClick={()=>selectCompanion(item.id)} aria-pressed={selected?.id===item.id} className={`min-w-0 overflow-hidden rounded-2xl border text-left outline-offset-4 ${selected?.id===item.id?'border-[#806176] bg-[var(--companion-accent-soft)]':'border-[var(--companion-border)] bg-[var(--companion-panel)] hover:border-[#62515e]'}`}>{item.imageUrl?<img src={growthImageUrl(item.imageUrl)} alt={`${item.name}的角色形象`} width={300} height={360} loading="lazy" className="aspect-[5/6] w-full object-cover"/>:<div className="flex aspect-[5/6] items-center justify-center bg-[var(--companion-elevated)] text-4xl text-[var(--companion-accent)]" aria-hidden="true">{item.name.slice(0,1)}</div>}<div className="p-4"><h3 className="truncate text-sm font-medium">{item.name}</h3><p className="mt-2 line-clamp-2 text-xs leading-6 text-[var(--companion-muted)]">{item.description||'从一声问候开始了解 TA。'}</p></div></button>)}</div>
          <div className="self-start rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6">{selected?<><p className="text-xs text-[var(--companion-muted)]">示例对话 · 非实时回复</p><h3 className="mt-4 text-xl font-medium">与 {selected.name} 的第一句话</h3><div className="mt-6 space-y-4 text-sm leading-7"><p className="ml-5 rounded-2xl bg-[var(--companion-accent-soft)] px-4 py-3">{scenario?.prompt||'你好，今天想找个人聊聊天。'}</p><p className="mr-5 whitespace-pre-wrap rounded-2xl bg-[var(--companion-elevated)] px-4 py-3">{selected.openingMessage||'你好，很高兴认识你。想从哪里聊起？'}</p></div><Button type="button" onClick={()=>enter(buildCompanionEntry({agentId:selected.id,scenarioId}))} className="mt-7 h-11 w-full rounded-full">与 {selected.name} 开始聊天<ArrowRight className="size-4"/></Button><p className="mt-4 text-xs leading-6 text-[var(--companion-muted)]">{scenario?'登录后，场景内容会放入输入框，由你确认发送。':'登录后即可开始自己的对话。'}</p></>:<><h3 className="text-lg font-medium">还没有公开伙伴</h3><p className="mt-3 text-sm leading-7 text-[var(--companion-muted)]">可以先创建账户，再创作属于自己的 AI 伙伴。</p><Button type="button" onClick={()=>enter(startDestination)} className="mt-6 rounded-full">开始相遇<ArrowRight className="size-4"/></Button></>}</div>
        </div>
      </section>
      {data?.campaigns.length?<section className="mt-16"><h2 className="text-2xl font-medium">正在发生的活动</h2><div className="mt-6 space-y-4">{data.campaigns.map(item=><article key={item.id} className="flex flex-col gap-4 rounded-2xl border border-[var(--companion-border)] p-6 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-medium">{item.title}</h3><p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--companion-muted)]">{item.description}</p></div>{item.scenarioId?<Button type="button" variant="outline" className="shrink-0 rounded-full" onClick={()=>{selectScenario(item.scenarioId!);document.getElementById('companions')?.scrollIntoView({behavior:'auto',block:'start'})}}>选择活动场景<ArrowRight className="size-4"/></Button>:null}</article>)}</div></section>:null}
      <footer className="mt-16 border-t border-[var(--companion-border)] pt-7 text-xs leading-7 text-[var(--companion-muted)]">Companion 是 AI 虚拟伙伴服务。示例仅用于介绍角色，实际回复由模型生成。<br/>你可以在账户内查看用量与授权；这里不会发起付款。</footer>
    </div>
  </main>
}
