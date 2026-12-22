"use client"

import { Sparkles } from "lucide-react"
import { getDiscoverImageUrl } from "@/lib/avatar-url"
import { useAuthenticatedImage } from "@/lib/use-authenticated-image"
import { cn } from "@/lib/utils"

const portraitTones = ["from-[#493747] via-[#292631] to-[#20212a]", "from-[#37444b] via-[#282e38] to-[#20212a]", "from-[#484034] via-[#302b32] to-[#20212a]", "from-[#403b52] via-[#2e293a] to-[#20212a]"]

export function DiscoverPortrait({ agentId, imageKey, name, className, imageClassName }: {
  agentId: string
  imageKey: string | null
  name: string
  className?: string
  imageClassName?: string
}) {
  const image = useAuthenticatedImage(getDiscoverImageUrl(agentId, imageKey))
  const tone = Array.from(agentId).reduce((sum, character) => sum + character.charCodeAt(0), 0) % portraitTones.length
  return (
    <div className={cn("relative isolate overflow-hidden bg-linear-to-br", portraitTones[tone], className)}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={`${name}的角色形象`} className={cn("absolute inset-0 size-full object-cover object-top", imageClassName)} />
      ) : <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-[var(--companion-accent)]/65" aria-label={`${name}的默认形象`}>
        <span aria-hidden="true" className="absolute size-40 rounded-full border border-white/5" />
        <span aria-hidden="true" className="absolute size-56 rounded-full border border-white/5" />
        <span className="relative flex size-20 items-center justify-center rounded-full border border-white/10 bg-white/5 font-serif text-3xl">{Array.from(name.trim()).slice(0, 1).join("") || <Sparkles className="size-6" />}</span>
        <span aria-hidden="true" className="absolute right-7 top-7 text-white/10"><Sparkles className="size-5 stroke-1" /></span>
      </div>}
    </div>
  )
}
