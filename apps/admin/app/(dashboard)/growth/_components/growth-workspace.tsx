"use client"

import { useEffect, useState } from 'react'
import { Button } from '@repo/ui/button'
import { GrowthConfig } from './growth-config'
import { GrowthAnalytics } from './growth-analytics'
import { PlanRequests } from './plan-requests'
import { RecoveryRequests } from './recovery-requests'

const tabs = [{ id: 'config', label: '运营内容' }, { id: 'requests', label: '套餐申请' }, { id: 'analytics', label: '增长数据' }, { id: 'recovery', label: '账户找回' }] as const

export function GrowthWorkspace() {
  const [tab, setTab] = useState<typeof tabs[number]['id']>('config')
  useEffect(() => {
    const readTab = () => { const selected = tabs.find((item) => `#${item.id}` === window.location.hash); if (selected) setTab(selected.id) }
    readTab()
    window.addEventListener('hashchange', readTab)
    return () => window.removeEventListener('hashchange', readTab)
  }, [])
  return <main className="mx-auto w-full max-w-[1500px] space-y-6 p-4 md:p-6">
    <header><h1 className="text-2xl font-semibold tracking-tight">运营中心</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">管理精选内容与体验套餐，跟进开通申请，查看真实使用数据。套餐由管理员确认分配，此处不处理在线支付。</p></header>
    <nav aria-label="运营管理分区" className="flex flex-wrap gap-2 border-b pb-4">{tabs.map((item) => <Button key={item.id} variant={tab === item.id ? 'default' : 'outline'} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</Button>)}</nav>
    <section hidden={tab !== 'config'}><GrowthConfig active={tab === 'config'} /></section>
    <section hidden={tab !== 'requests'}><PlanRequests active={tab === 'requests'} /></section>
    <section hidden={tab !== 'analytics'}><GrowthAnalytics active={tab === 'analytics'} /></section>
    <section hidden={tab !== 'recovery'}><RecoveryRequests active={tab === 'recovery'} /></section>
  </main>
}
