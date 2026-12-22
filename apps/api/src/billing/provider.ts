export function resolveBillingProvider(baseURL: string) {
  const hostname = new URL(baseURL).hostname.toLowerCase()
  if (hostname === 'api.deepseek.com') return 'deepseek'
  if (hostname === 'api.openai.com') return 'openai'
  if (hostname === 'api.moonshot.cn') return 'kimi'
  if (hostname === 'api.moonshot.ai') return 'kimi-international'
  return 'custom'
}
