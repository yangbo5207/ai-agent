"use client"

import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { IssueRecoveryTokenResponse, RecoveryRequestItem } from '@repo/contracts'
import { Button } from '@repo/ui/button'
import { Input } from '@repo/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@repo/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@repo/ui/table'
import { useAdminDashboardContext } from '@/components/admin-dashboard-guard'
import { formatAdminDateTime } from '@/lib/admin-ui'
import { growthApi } from '../api'
import { GrowthEmpty, GrowthError, growthError } from './growth-shared'

const labels = { pending: '等待核验', issued: '已签发重置码', completed: '已完成重置', rejected: '已拒绝' } as const

export function RecoveryRequests({ active }: { active: boolean }) {
  const { profile, session } = useAdminDashboardContext()
  const client = useQueryClient()
  const [page, setPage] = useState(1)
  const [item, setItem] = useState<RecoveryRequestItem | null>(null)
  const [notice, setNotice] = useState('')
  const key = ['growth-admin', profile.id, session.sessionId, 'recovery'] as const
  const query = useQuery({ queryKey: [...key, page], queryFn: ({ signal }) => growthApi.recoveryRequests(page, signal), enabled: active, staleTime: 15_000 })
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1
  const refresh = () => client.invalidateQueries({ queryKey: key })
  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">账户找回申请</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">先通过可信渠道核实账户归属，再签发短期一次性重置码。用户填写的联系方式和说明本身不能证明身份。</p></div><Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch() }}>刷新记录</Button></div>
    {notice ? <p role="status" className="rounded-md bg-muted/50 p-3 text-sm">{notice}</p> : null}
    {query.isError ? <GrowthError error={query.error} retry={() => { void query.refetch() }} /> : query.isPending ? <p role="status" className="text-sm text-muted-foreground">正在读取账户找回申请…</p> : query.data?.items.length ? <Table><TableHeader><TableRow><TableHead>申请邮箱</TableHead><TableHead>状态</TableHead><TableHead>申请时间</TableHead><TableHead>操作</TableHead></TableRow></TableHeader><TableBody>{query.data.items.map((entry) => <TableRow key={entry.id}><TableCell><p className="break-all">{entry.email}</p><p className="mt-1 text-xs text-muted-foreground">{entry.userId ? `账户 ${entry.userId}` : '未匹配账户，仅可拒绝'}</p></TableCell><TableCell>{labels[entry.status]}{entry.status === 'issued' && entry.expiresAtMs !== null ? <p className="mt-1 text-xs text-muted-foreground">到期 {formatAdminDateTime(entry.expiresAtMs)}</p> : null}</TableCell><TableCell>{formatAdminDateTime(entry.createdAtMs)}</TableCell><TableCell><Button variant="outline" size="sm" onClick={() => { setItem(entry); setNotice('') }}>{entry.status === 'pending' || entry.status === 'issued' ? '核验处理' : '查看记录'}</Button></TableCell></TableRow>)}</TableBody></Table> : <GrowthEmpty>当前没有账户找回申请。</GrowthEmpty>}
    {query.data ? <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"><p>共 {query.data.total} 条 · 第 {page} / {pages} 页</p><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage((value) => value - 1)}>上一页</Button><Button size="sm" variant="outline" disabled={page >= pages || query.isFetching} onClick={() => setPage((value) => value + 1)}>下一页</Button></div></div> : null}
    {item ? <RecoveryReview key={item.id} item={item} onClose={() => setItem(null)} onChanged={refresh} onRejected={() => { setItem(null); setNotice('申请已拒绝，关联的未使用重置码已作废。') }} /> : null}
  </div>
}

function RecoveryReview({ item, onClose, onChanged, onRejected }: { item: RecoveryRequestItem; onClose: () => void; onChanged: () => Promise<unknown>; onRejected: () => void }) {
  const [action, setAction] = useState<'issue' | 'reject'>(item.userId ? 'issue' : 'reject')
  const [verified, setVerified] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [token, setToken] = useState<IssueRecoveryTokenResponse | null>(null)
  const [copyNotice, setCopyNotice] = useState('')
  const running = useRef(false)
  const actionable = item.status === 'pending' || item.status === 'issued'
  async function submit() {
    if (running.current || !actionable || !reason.trim() || action === 'issue' && (!item.userId || !verified || reason.trim().length < 10)) return
    running.current = true; setBusy(true); setError('')
    try {
      if (action === 'issue') { setToken(await growthApi.issueRecovery(item.id, { identityVerified: true, reason: reason.trim() })); await onChanged() }
      else { await growthApi.rejectRecovery(item.id, { reason: reason.trim() }); await onChanged(); onRejected() }
    } catch (cause) { setError(growthError(cause)) }
    finally { running.current = false; setBusy(false) }
  }
  async function copyToken() {
    if (!token) return
    try { await navigator.clipboard.writeText(token.token); setCopyNotice('已复制。请通过核验过的可信渠道交给账户本人。') }
    catch { setCopyNotice('无法自动复制，请从下方文本框中手动选择复制。') }
  }
  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose() }}><SheetContent className="w-full sm:max-w-xl" showCloseButton={!busy} onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }} onInteractOutside={(event) => { if (busy || token) event.preventDefault() }}>
    <SheetHeader><SheetTitle>{token ? '一次性重置码' : '核验账户找回'}</SheetTitle><SheetDescription>此操作不直接设置用户密码。签发的重置码仅显示在本次窗口，不会自动发送给任何人。</SheetDescription></SheetHeader>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
      <dl className="space-y-3 rounded-lg border p-4 text-sm"><div><dt className="text-muted-foreground">申请邮箱</dt><dd className="mt-1 break-all">{item.email}</dd></div><div><dt className="text-muted-foreground">用户提供的联系方式</dt><dd className="mt-1 whitespace-pre-wrap break-words">{item.contact}</dd></div><div><dt className="text-muted-foreground">找回说明</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-6">{item.details}</dd></div><div><dt className="text-muted-foreground">真实账户 ID</dt><dd className="mt-1 break-all font-mono text-xs">{item.userId ?? '未匹配到可找回的账户'}</dd></div>{item.reviewReason ? <div><dt className="text-muted-foreground">上次处理记录</dt><dd className="mt-1 whitespace-pre-wrap break-words leading-6">{item.reviewReason}</dd></div> : null}</dl>
      {token ? <div className="space-y-3 rounded-lg border p-4"><p className="text-sm font-medium">重置码已签发，有效至 {formatAdminDateTime(token.expiresAtMs)}</p><label className="grid gap-2 text-xs">仅本次显示的重置码<Input readOnly value={token.token} className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} /></label><Button type="button" variant="outline" onClick={() => { void copyToken() }}>复制重置码</Button>{copyNotice ? <p role="status" className="text-xs leading-6">{copyNotice}</p> : null}<p className="text-xs leading-6 text-muted-foreground">关闭后无法再次查看明文。重置码只能使用一次，重新签发会立即作废旧码；请只交给已核验的账户本人。</p></div> : actionable ? <fieldset disabled={busy} className="space-y-4">
        {item.status === 'issued' ? <p className="rounded-md bg-amber-500/10 p-3 text-sm leading-6">此申请已签发过重置码。重新签发会立即作废旧码；拒绝申请也会作废未使用的重置码。</p> : null}
        <label className="grid gap-2 text-sm">处理方式<select className="h-10 rounded-md border bg-background px-3" value={action} onChange={(event) => { setAction(event.target.value as 'issue' | 'reject'); setVerified(false) }}><option value="issue" disabled={!item.userId}>核验通过，签发重置码</option><option value="reject">拒绝申请 / 作废重置码</option></select></label>
        <label className="grid gap-2 text-sm">{action === 'issue' ? '身份核验依据与处理原因（至少 10 字）' : '拒绝原因'}<textarea rows={4} required minLength={action === 'issue' ? 10 : 1} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} className="rounded-md border bg-background px-3 py-2" placeholder="记录通过哪些已有可信信息确认账户归属，不要写入密码或完整身份凭证。" /></label>
        {action === 'issue' ? <label className="flex items-start gap-2 rounded-md border p-3 text-sm leading-6"><input type="checkbox" className="mt-1.5" checked={verified} onChange={(event) => setVerified(event.target.checked)} /><span>已独立核实此申请人就是账户本人；不是仅根据本申请的联系方式或描述作判断。确认签发短期一次性重置码。</span></label> : null}
      </fieldset> : <p className="text-sm">{labels[item.status]}，此记录不再接受处理。</p>}
      {error ? <p role="alert" className="text-sm leading-6 text-destructive">{error}</p> : null}
    </div><SheetFooter className="border-t sm:flex-row sm:justify-end"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>{token ? '关闭并清除本次显示' : '关闭'}</Button>{actionable && !token ? <Button type="button" variant={action === 'reject' ? 'destructive' : 'default'} disabled={busy || !reason.trim() || action === 'issue' && (!verified || !item.userId || reason.trim().length < 10)} onClick={() => { void submit() }}>{busy ? '处理中…' : action === 'issue' ? '确认签发重置码' : '确认拒绝申请'}</Button> : null}</SheetFooter>
  </SheetContent></Sheet>
}
