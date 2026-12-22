export function points(units: number) {
  return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 3 }).format(units / 1000)
}

export function creditTime(value: number | null | undefined) {
  return value == null ? "未记录" : new Date(value).toLocaleString("zh-CN", { hour12: false })
}

export function creditLabel(value: string) {
  const labels: Record<string, string> = {
    shadow: "计量观察中", enforce: "按授权价格扣点", reserved: "已预占", running: "处理中",
    reconciling: "待核对", settled: "已结算", released: "已释放", completed: "已完成",
    succeeded: "成功", success: "成功", failed: "失败", cancelled: "已取消", pending: "待确认",
    delivered: "已交付", stored: "结果已保存", purchased: "已购图，待取回", none: "尚未交付",
    platform: "平台连接", byok: "自带密钥", paid: "人工确认充值", promo: "赠送额度",
    grant: "额度入账", reserve: "预占", settle: "消费结算", release: "释放预占", refund: "退回陪伴点",
    adjustment: "调整", expire: "额度到期", inbox: "单聊", chat: "单聊", group: "群聊",
    "chat.inbox": "单聊", "chat.group": "群聊", "image.herahaven": "HeraHaven 生图",
    herahaven: "HeraHaven 生图", "image.proxy": "图片生成", "companion.draft": "伙伴资料生成",
    "companion.avatar": "伙伴头像生成", "llm.test": "连接测试", active: "可用", frozen: "已冻结",
    single_chat: "单聊", group_chat: "群聊", companion_draft: "伙伴资料生成", image_generation: "图片生成",
    image: "HeraHaven 生图", connection_test: "连接测试", internal: "内部处理", unknown: "待核对",
    provider: "供应商返回", estimated: "估算",
  }
  return labels[value] ?? value
}

export function creditError(error: unknown) {
  return error instanceof Error ? error.message : "请求未完成，请重试。"
}
