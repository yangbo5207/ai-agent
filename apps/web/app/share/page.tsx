import { Suspense } from "react"
import { PublicShare } from "./public-share"

export const metadata = { title: "陪伴故事 | Companion", description: "认识一位伙伴，或者发现一幅新的故事配图。", robots: { index: false, follow: false } }

export default function SharePage() {
  return <Suspense fallback={<div className="p-8">正在打开分享…</div>}><PublicShare /></Suspense>
}
