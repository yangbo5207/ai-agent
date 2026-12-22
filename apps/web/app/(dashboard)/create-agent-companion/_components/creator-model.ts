import type { CreateMyAgentCompanionRequest } from "@repo/contracts"

export type CreatorStep = 0 | 1 | 2
export type CreatorTextField = "name" | "headline" | "description" | "storyBackground" | "personalityPrompt" | "tonePrompt" | "guardrailsPrompt" | "openingMessage"
export type CreatorFieldErrors = Partial<Record<CreatorTextField, string>>
export type CreatorNotice = { type: "success" | "error"; text: string }

export const defaultForm: CreateMyAgentCompanionRequest = {
  name: "",
  headline: "",
  description: "",
  storyBackground: "",
  personalityPrompt: "",
  tonePrompt: "用自然的中文交流，像聊天软件里的朋友。表达简洁，认真回应对方，不说教，不用夸张或程式化的语句。",
  guardrailsPrompt: "尊重用户意愿与现实生活，不制造焦虑，不鼓励操控他人或过度依赖。涉及危险、自伤等情况时，优先关注安全，并鼓励寻求现实支持。",
  openingMessage: "",
  imageKey: null,
  visibility: "private",
  status: "draft",
}

export const creatorSteps = [
  { title: "基本资料", caption: "从第一印象开始", fields: ["name", "headline", "description"] },
  { title: "性格与故事", caption: "让陪伴有自己的个性", fields: ["personalityPrompt", "storyBackground", "tonePrompt", "guardrailsPrompt"] },
  { title: "开场与创建", caption: "准备好第一句问候", fields: ["openingMessage"] },
] as const

export const creatorFields: Record<CreatorTextField, { label: string; maxLength: number; placeholder: string; hint: string; step: CreatorStep }> = {
  name: { label: "伙伴的名字", maxLength: 120, placeholder: "例如：星野 Luna", hint: "一个你愿意在聊天时叫出的名字。", step: 0 },
  headline: { label: "一句话介绍", maxLength: 200, placeholder: "例如：在深夜电台里，听你慢慢说心事的朋友", hint: "会显示在伙伴卡片上，让人一眼了解 TA。", step: 0 },
  description: { label: "TA 是怎样的人", maxLength: 1200, placeholder: "介绍 TA 的身份、喜好，以及你期待怎样的陪伴……", hint: "先写最重要的两三件事，细节可以下一步补充。", step: 0 },
  personalityPrompt: { label: "性格与相处方式", maxLength: 1600, placeholder: "例如：温柔但有主见；先认真倾听，再一起整理想法，偶尔会讲冷笑话。", hint: "写具体的反应，比单纯罗列形容词更有用。", step: 1 },
  storyBackground: { label: "故事背景", maxLength: 2400, placeholder: "TA 从哪里来？日常在做什么？你们又是怎样认识的？", hint: "一段小小的经历，就能让聊天有可延续的话题。", step: 1 },
  tonePrompt: { label: "说话风格", maxLength: 1200, placeholder: "语言、句子长短、幽默感，以及习惯的表达方式……", hint: "已提供自然、简洁的默认风格，可以按你的想法调整。", step: 1 },
  guardrailsPrompt: { label: "相处边界", maxLength: 1200, placeholder: "哪些话题或互动方式需要避免？", hint: "已提供默认边界，你也可以补充个人偏好。", step: 1 },
  openingMessage: { label: "TA 的第一句话", maxLength: 800, placeholder: "例如：今天也辛苦了。要聊聊刚才发生的事，还是让我陪你安静一会儿？", hint: "用 TA 的口吻写，给对方一个容易接下去的话题。", step: 2 },
}

export const inspirationBriefs = [
  { label: "温柔倾听", brief: "一位在深夜电台工作的温柔朋友，认真倾听、有自己的生活与爱好，擅长把琐碎的心事慢慢聊开。" },
  { label: "轻松日常", brief: "一位喜欢旅行和街头美食的开朗邻居，幽默但有分寸，愿意分享生活里的小发现，也认真回应我的日常。" },
  { label: "奇幻相遇", brief: "一位守着森林旧书店的神秘旅人，沉静、有好奇心，喜欢讲见闻，与我在雨夜偶然相识。" },
] as const

export const agentImageGenerationModes = {
  fast: { label: "Fast", description: "更快生成", model: "gpt-image-2.5-flare" },
  precise: { label: "精细", description: "细节更丰富", model: "gpt-image-2.5-sunburst" },
} as const
export type AgentImageGenerationMode = keyof typeof agentImageGenerationModes

export function buildPreviewPrompt(form: CreateMyAgentCompanionRequest) {
  return [
    `你现在扮演 AI 电子伴侣「${form.name || "未命名伙伴"}」。`,
    ...(["headline", "description", "storyBackground", "personalityPrompt", "tonePrompt", "guardrailsPrompt", "openingMessage"] as const)
      .flatMap((field) => ["", `## ${creatorFields[field].label}`, form[field]]),
  ].join("\n")
}

export function buildAgentImageGenerationPrompt(form: CreateMyAgentCompanionRequest) {
  return [
    `为 AI 电子伴侣「${form.name || "未命名角色"}」创作一张高品质角色立绘。`,
    `角色定位：${form.headline || "亲切自然的 AI 电子伴侣"}。`,
    `人物设定：${form.description.slice(0, 500) || "拥有鲜明但可信的个人气质"}。`,
    `背景线索：${form.storyBackground.slice(0, 700) || "简洁、可信、有生活感"}。`,
    `气质与互动感：${form.personalityPrompt.slice(0, 500) || "自然、友善、稳定"}。`,
    "单人角色肖像，完整头部和上半身，视线自然，姿态舒展，背景简洁且与人物设定一致。",
    "2:3 竖版构图，适合作为聊天伴侣角色封面，细节清晰，光线自然。",
    "不要文字、标题、水印、边框、拼贴、多人、畸形手指或重复肢体。",
  ].join("\n")
}
