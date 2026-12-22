export type PromptSectionKey = "subject" | "details" | "composition" | "camera" | "style" | "lighting" | "background" | "typography" | "constraints"
export type PromptSections = Partial<Record<PromptSectionKey, string>>

const definitions: readonly { key: PromptSectionKey; label: string }[] = [
  { key: "subject", label: "主体" }, { key: "details", label: "主体细节" },
  { key: "composition", label: "构图" }, { key: "camera", label: "视角与镜头" },
  { key: "style", label: "风格" }, { key: "lighting", label: "光线与色彩" },
  { key: "background", label: "背景与环境" }, { key: "typography", label: "文字与版式" },
  { key: "constraints", label: "约束条件" },
]

const terms: Record<PromptSectionKey, readonly string[]> = {
  subject: ["主体", "对象", "产品", "人物", "机械表", "腕表", "手表", "一张", "一个", "一只", "subject", "product", "person", "watch"],
  details: ["材质", "结构", "细节", "表壳", "表带", "表盘", "皮革", "金属", "纹理", "质地", "material", "detail", "texture"],
  composition: ["构图", "布局", "居中", "网格", "留白", "层级", "画面安排", "composition", "layout", "centered", "framing"],
  camera: ["视角", "镜头", "俯视", "正面", "侧面", "近景", "远景", "景深", "焦距", "camera", "view", "angle", "lens", "depth of field"],
  style: ["风格", "质感", "写实", "插画", "摄影", "设计", "商业", "电影", "印刷", "style", "photoreal", "illustration", "render"],
  lighting: ["光线", "光影", "色调", "色彩", "颜色", "暖色", "冷色", "lighting", "light", "color", "palette"],
  background: ["背景", "环境", "氛围", "场景", "空间", "background", "environment", "scene", "atmosphere"],
  typography: ["文字", "标题", "字体", "排版", "信息", "字样", "typography", "text", "title", "typeface"],
  constraints: ["保持", "不要", "避免", "禁止", "不可", "不出现", "约束", "constraints", "without", "avoid", "do not", "no "],
}

export function splitPrompt(prompt: string): PromptSections {
  const sections: PromptSections = {}
  const fragments = prompt.split(/[\n。！？；;]+/).flatMap((fragment) => {
    const trimmed = fragment.trim()
    return trimmed.length < 36 ? [trimmed] : trimmed.split(/[，,]+/).map((part) => part.trim()).filter(Boolean)
  }).filter(Boolean)
  for (const fragment of fragments) {
    const normalized = fragment.toLocaleLowerCase()
    let key: PromptSectionKey = "subject"
    let score = 0
    for (const definition of definitions) {
      const next = terms[definition.key].reduce((total, term) => total + (normalized.includes(term.toLocaleLowerCase()) ? 1 : 0), 0)
      if (next > score) { key = definition.key; score = next }
    }
    sections[key] = [sections[key], fragment].filter(Boolean).join("，")
  }
  if (!Object.keys(sections).length && prompt.trim()) sections.subject = prompt.trim()
  return sections
}

export function getPromptSectionList(sections: PromptSections) {
  return definitions.flatMap(({ key, label }) => sections[key]?.trim() ? [{ key, label, value: sections[key]!.trim() }] : [])
}

export function composePrompt(sections: PromptSections) {
  return getPromptSectionList(sections).map(({ label, value }) => `【${label}】${value}`).join("\n")
}
