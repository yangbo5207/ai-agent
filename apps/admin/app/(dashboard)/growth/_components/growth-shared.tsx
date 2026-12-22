import { Button } from '@repo/ui/button'

export function growthError(cause: unknown) { return cause instanceof Error ? cause.message : '操作未完成，请稍后重试。' }
export function GrowthError({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"><p>{growthError(error)}</p>{retry ? <Button type="button" variant="outline" className="mt-3" onClick={retry}>重新读取</Button> : null}</div>
}
export function GrowthEmpty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-8 text-center text-sm leading-6 text-muted-foreground">{children}</p>
}
export const requestStatusLabels = { pending: '待处理', needs_info: '待补充信息', approved: '已通过', rejected: '未通过' } as const
