import Link from 'next/link'
import { HeartHandshake, ArrowLeft } from 'lucide-react'
import styles from '../../app/(dashboard)/_components/inbox/inbox-theme.module.css'

export function AuthEntryShell({children}:{children:React.ReactNode}) {
  return <main className={`${styles.theme} min-h-[100dvh] bg-[var(--companion-bg)] text-[var(--companion-fg)]`}>
    <header className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
      <Link href="/welcome" className="flex items-center gap-2.5 text-base font-semibold"><HeartHandshake className="size-5 text-[var(--companion-accent)]"/>Companion</Link>
      <Link href="/welcome" className="inline-flex items-center gap-2 text-xs text-[var(--companion-muted)] hover:text-[var(--companion-fg)]"><ArrowLeft className="size-3.5"/>先认识伙伴</Link>
    </header>
    <div className="mx-auto grid max-w-6xl gap-12 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1fr_420px] lg:gap-24 lg:pb-24 lg:pt-20">
      <div className="max-w-lg self-center"><h2 className="text-3xl font-medium leading-snug tracking-tight sm:text-4xl">给日常，留一个<br/>可以慢慢说话的地方。</h2><p className="mt-5 max-w-sm text-sm leading-7 text-[var(--companion-muted)]">认识一位 AI 伙伴，聊聊今天的心情，或从一个小小的念头开始。</p><div className="mt-10 border-l border-[var(--companion-border)] pl-5 text-xs leading-7 text-[var(--companion-muted)]">你之前选择的伙伴和场景，会在登录后继续。<br/>AI 伙伴是虚拟角色，回复可能不准确。</div></div>
      <section className="rounded-3xl border border-[var(--companion-border)] bg-[var(--companion-panel)] p-6 sm:p-8">{children}</section>
    </div>
  </main>
}
