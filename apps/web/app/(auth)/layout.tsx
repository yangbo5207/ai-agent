import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Companion · 账户",
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children
}
