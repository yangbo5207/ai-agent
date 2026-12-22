"use client"

import { useQuery } from '@tanstack/react-query'
import { Button } from '@repo/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { formatAdminDateTime } from '@/lib/admin-ui'
import { growthApi } from '../api'
import { GrowthEmpty, GrowthError } from './growth-shared'

const stages = [['visitors', '访问访客'], ['registrations', '注册用户'], ['trialEnrollments', '体验套餐开通'], ['firstChats', '完成首聊'], ['threeRoundChats', '完成三轮聊天'], ['firstImages', '完成首次生图'], ['planRequests', '套餐申请'], ['approvals', '申请通过']] as const
function percent(returned: number, eligible: number) { return eligible ? `${(returned / eligible * 100).toFixed(1)}%` : '—' }

export function GrowthAnalytics({ active }: { active: boolean }) {
  const { profile, session } = useAdminDashboardContext()
  const query = useQuery({ queryKey: ['growth-admin', profile.id, session.sessionId, 'analytics'], queryFn: ({ signal }) => growthApi.analytics(signal), enabled: active, staleTime: 30_000 })
  const data = query.data
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">访问、激活与开通</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">仅展示已记录数据。各阶段按服务端口径独立统计，不将申请通过当作付款，不补造接入前的访问记录。</p></div><Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch() }}>刷新数据</Button></div>
    {query.isPending ? <p role="status" className="text-sm text-muted-foreground">正在读取运营数据…</p> : null}
    {query.isError ? <GrowthError error={query.error} retry={() => { void query.refetch() }} /> : null}
    {data ? <>
      <p className="text-xs leading-6 text-muted-foreground">统计更新时间：{formatAdminDateTime(data.generatedAtMs)}。注册及后续业务阶段以最近 30 天注册用户为观察范围；访客按已记录首页访问的匿名标识去重，两者不是同一分母。完成三轮聊天指至少完成 3 次实际交付的聊天发送。</p>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stages.map(([field, label]) => <div key={field} className="rounded-lg border bg-card p-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{data.funnel[field].toLocaleString('zh-CN')}</dd></div>)}<div className="rounded-lg border bg-card p-4"><dt className="text-xs text-muted-foreground">平均审核通过时长</dt><dd className="mt-2 text-2xl font-semibold tabular-nums">{data.averageApprovalMs === null ? '—' : `${(data.averageApprovalMs / 3_600_000).toFixed(1)} 小时`}</dd><p className="mt-2 text-xs text-muted-foreground">没有已通过样本时不估算。</p></div></dl>
      <section className="space-y-3"><h3 className="font-medium">用户留存</h3><p className="text-xs leading-6 text-muted-foreground">次日观察注册后 24–48 小时，第 7 天观察 168–192 小时；完整窗口结束才纳入分母。返回指窗口内有成功交付的用户调用，不是仅打开页面。</p><div className="grid gap-3 sm:grid-cols-2">{([1, 7] as const).map((day) => { const eligible = day === 1 ? data.retention.day1Eligible : data.retention.day7Eligible; const returned = day === 1 ? data.retention.day1Returned : data.retention.day7Returned; return <div key={day} className="rounded-lg border p-4"><p className="text-sm">第 {day} 天返回比例</p><p className="mt-2 text-2xl font-semibold tabular-nums">{percent(returned, eligible)}</p><p className="mt-2 text-xs leading-6 text-muted-foreground">{returned} 位返回 / {eligible} 位达到观察时长的用户。样本尚未成熟时显示「—」。</p></div> })}</div></section>
      <section className="space-y-3"><h3 className="font-medium">渠道表现</h3><p className="text-xs leading-6 text-muted-foreground">来源标签来自已记录的访问归因，未识别流量保留原分类；各阶段数量不等于付费人数。</p>{data.channels.length ? <Table><TableHeader><TableRow><TableHead>来源 / 媒介</TableHead><TableHead>活动</TableHead><TableHead>访客</TableHead><TableHead>注册</TableHead><TableHead>完成首聊</TableHead><TableHead>申请通过</TableHead></TableRow></TableHeader><TableBody>{data.channels.map((channel, index) => <TableRow key={`${channel.source}:${channel.medium}:${channel.campaign}:${index}`}><TableCell><p>{channel.source || '未标记'}</p><p className="mt-1 text-xs text-muted-foreground">{channel.medium || '—'}</p></TableCell><TableCell>{channel.campaign || '—'}</TableCell><TableCell>{channel.visitors}</TableCell><TableCell>{channel.registrations}</TableCell><TableCell>{channel.firstChats}</TableCell><TableCell>{channel.approvals}</TableCell></TableRow>)}</TableBody></Table> : <GrowthEmpty>暂无渠道记录。发布入口并产生真实访问后，这里才会出现数据。</GrowthEmpty>}</section>
    </> : null}
  </div>
}
