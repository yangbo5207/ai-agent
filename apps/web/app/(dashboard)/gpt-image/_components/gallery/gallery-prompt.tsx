"use client"

import { useEffect, useId, useRef, useState } from "react"
import { ArrowLeft, Check, ChevronDown, Copy, Lock, MoreHorizontal, Pencil, RotateCcw, Sparkles, Unlock } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { ImageAction } from "../image-action"
import { galleryIconClass, galleryPrimaryClass, gallerySecondaryClass } from "./gallery-controls"
import { composePrompt, getPromptSectionList, splitPrompt, type PromptSectionKey, type PromptSections } from "./prompt-sections"

export function GalleryPrompt({ prompt, onChange, onCreate }: { prompt: string; onChange: (prompt: string) => void; onCreate: (prompt: string) => void }) {
  const originalPrompt = useRef(prompt)
  const [sections, setSections] = useState<PromptSections>(() => splitPrompt(prompt))
  const [selectedKey, setSelectedKey] = useState<PromptSectionKey | null>(null)
  const [editorValue, setEditorValue] = useState("")
  const [locked, setLocked] = useState<PromptSectionKey[]>([])
  const [changed, setChanged] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [copied, setCopied] = useState<"all" | PromptSectionKey | null>(null)
  const [error, setError] = useState("")
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const mounted = useRef(false)
  const editorId = useId()
  const items = getPromptSectionList(sections)
  const selected = items.find((item) => item.key === selectedKey)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current) } }, [])
  async function copy(value: string, key: "all" | PromptSectionKey) {
    try {
      await navigator.clipboard.writeText(value)
      if (!mounted.current) return
      setCopied(key)
      setError("")
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(null), 1600)
    } catch { if (mounted.current) setError("复制失败，请选择提示词后手动复制。") }
  }
  function openEditor(key: PromptSectionKey) {
    const item = items.find((entry) => entry.key === key)
    if (item) { setSelectedKey(key); setEditorValue(item.value) }
  }
  function save(generate = false) {
    if (!selected || !editorValue.trim()) return
    const next = { ...sections, [selected.key]: editorValue.trim() }
    const nextPrompt = composePrompt(next)
    setSections(next)
    setChanged(true)
    setSelectedKey(null)
    onChange(nextPrompt)
    if (generate) {
      const protectedParts = items.filter((item) => item.key !== selected.key && locked.includes(item.key)).map((item) => `${item.label}：${item.value}`)
      onCreate(protectedParts.length ? `${nextPrompt}\n严格保持以下内容不变：${protectedParts.join("；")}。` : nextPrompt)
    }
  }
  function reset() {
    setSections(splitPrompt(originalPrompt.current))
    setChanged(false)
    setLocked([])
    setSelectedKey(null)
    onChange(originalPrompt.current)
  }

  return <section className="mt-6">
    {selected ? <>
      <div className="flex min-h-11 items-center gap-2"><ImageAction label="返回提示词"><button type="button" onClick={() => setSelectedKey(null)} className={galleryIconClass} aria-label="返回提示词"><ArrowLeft className="size-[17px]" /></button></ImageAction><h3 className="text-sm font-medium text-zinc-800">编辑创作要素</h3></div>
      <div role="group" aria-label="创作要素" className="mt-3 flex gap-1.5 overflow-x-auto pb-1">{items.map((item) => <button key={item.key} type="button" onClick={() => openEditor(item.key)} aria-pressed={item.key === selectedKey} className={`shrink-0 rounded-xs border px-2.5 py-2 text-xs ${item.key === selectedKey ? "border-primary bg-accent text-primary" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"}`}>{item.label}{locked.includes(item.key) ? " · 已锁定" : ""}</button>)}</div>
      <div className="mt-4"><label htmlFor={editorId} className="text-xs font-medium text-zinc-500">{selected.label}</label><textarea id={editorId} value={editorValue} maxLength={10000} onChange={(event) => setEditorValue(event.target.value)} className="mt-2 min-h-32 w-full resize-y rounded-xs border border-primary/40 bg-accent/40 px-3 py-3 text-sm leading-6 text-zinc-800 outline-none focus:border-ring" /></div>
      <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => setSelectedKey(null)} className={cn(gallerySecondaryClass, "min-w-[68px] flex-1")}>取消</button><button type="button" onClick={() => save()} disabled={!editorValue.trim()} className={cn(gallerySecondaryClass, "min-w-[68px] flex-1")}>保存</button><button type="button" onClick={() => save(true)} disabled={!editorValue.trim()} className={cn(galleryPrimaryClass, "min-w-[120px] flex-1 whitespace-nowrap")}><Sparkles className="size-[15px] shrink-0" />生成新版本</button></div>
    </> : <>
      <div className="flex min-h-11 items-center justify-between gap-3"><div><h3 className="text-xs font-medium text-zinc-500">创作提示词</h3><p className="mt-1 text-[11px] text-zinc-400">{items.length} 个创作要素</p></div><div className="flex items-center gap-1">{changed && <ImageAction label="恢复原始提示词"><button type="button" onClick={reset} className={galleryIconClass} aria-label="恢复原始提示词"><RotateCcw className="size-[15px]" /></button></ImageAction>}<ImageAction label={copied === "all" ? "已复制" : "复制完整提示词"}><button type="button" onClick={() => void copy(prompt, "all")} className={galleryIconClass} aria-label="复制完整提示词">{copied === "all" ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}</button></ImageAction></div></div>
      <p className="mt-3 max-h-40 overflow-y-auto whitespace-pre-wrap wrap-anywhere rounded-xs border border-zinc-200 bg-zinc-50/70 px-3 py-3 text-xs leading-6 text-zinc-700">{prompt}</p>
      <div className="mt-4 flex items-center justify-between gap-3"><h4 className="text-xs font-medium text-zinc-500">创作要素</h4><span className="text-[11px] text-zinc-400">{items.length} 项</span></div>
      <div className="mt-2 grid gap-1.5">{(showAll ? items : items.slice(0, 5)).map((item) => <div key={item.key} className="flex min-w-0 items-center gap-1 rounded-xs border border-zinc-200/80 bg-white px-2">
        <button type="button" onClick={() => openEditor(item.key)} className="min-w-0 flex-1 cursor-pointer py-2 text-left"><span className="block text-xs font-medium text-zinc-500">{item.label}{locked.includes(item.key) ? " · 已锁定" : ""}</span><span className="mt-0.5 block truncate text-sm text-zinc-700">{item.value}</span></button>
        <DropdownMenu modal={false}><ImageAction label={`${item.label}更多操作`}><DropdownMenuTrigger asChild><button type="button" className={galleryIconClass} aria-label={`${item.label}更多操作`}><MoreHorizontal className="size-4" /></button></DropdownMenuTrigger></ImageAction><DropdownMenuContent side="top" align="end" className="w-44 rounded-xs bg-white" onKeyDown={(event) => event.stopPropagation()}>
          <DropdownMenuItem onSelect={() => openEditor(item.key)} className="min-h-11 rounded-xs"><Pencil className="size-3.5" />编辑</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copy(item.value, item.key)} className="min-h-11 rounded-xs">{copied === item.key ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}复制此项</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setLocked((current) => current.includes(item.key) ? current.filter((key) => key !== item.key) : [...current, item.key])} className="min-h-11 rounded-xs">{locked.includes(item.key) ? <Unlock className="size-3.5" /> : <Lock className="size-3.5" />}{locked.includes(item.key) ? "解除锁定" : "锁定此项"}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
      </div>)}</div>
      {items.length > 5 && <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-1 flex min-h-9 w-full items-center justify-center gap-1 text-xs text-zinc-500 hover:text-zinc-950">{showAll ? "收起要素" : `展开全部 ${items.length} 项`}<ChevronDown className={`size-3.5 ${showAll ? "rotate-180" : ""}`} /></button>}
      <button type="button" disabled={!items.length} onClick={() => items[0] && openEditor(items[0].key)} className={`mt-3 w-full ${gallerySecondaryClass}`}><Pencil className="size-[15px]" />编辑创作要素</button>
    </>}
    {error && <p role="alert" className="mt-2 text-xs leading-5 text-red-600">{error}</p>}
  </section>
}
