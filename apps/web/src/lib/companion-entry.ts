const nextKey='companion:auth-next'
const lifetime=30*60_000

/** Only an on-site page can become an authentication destination. */
export function safeEntryNext(value:unknown):string {
  if(typeof value!=='string'||value.length>2000||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u0020]/.test(value)) return '/'
  try {
    const url=new URL(value,'https://companion.invalid')
    const decoded=decodeURIComponent(url.pathname)
    if(url.origin!=='https://companion.invalid'||decoded.startsWith('//')||/[\\\u0000-\u0020]/.test(decoded)||/^\/(login|register|recovery|welcome|auth|api)(\/|$)/.test(decoded)) return '/'
    return `${url.pathname}${url.search}${url.hash}`
  } catch { return '/' }
}
export function buildCompanionEntry(input:{agentId?:string|null;scenarioId?:string|null}) {
  const params=new URLSearchParams()
  if(input.agentId) params.set('agent',input.agentId)
  if(input.scenarioId) params.set('scenario',input.scenarioId)
  return params.size?`/?${params}`:'/'
}
export function storeAuthNext(next:string) {
  if(typeof window==='undefined') return
  try { window.sessionStorage.setItem(nextKey,JSON.stringify({next:safeEntryNext(next),expiresAt:Date.now()+lifetime})) } catch { /* URL navigation still retains the destination. */ }
}
export function readAuthNext() {
  if(typeof window==='undefined') return '/'
  const query=new URLSearchParams(window.location.search).get('next')
  if(query!==null) return safeEntryNext(query)
  try {
    const stored=JSON.parse(window.sessionStorage.getItem(nextKey)??'null') as {next?:string;expiresAt?:number}|null
    return stored?.expiresAt&&stored.expiresAt>Date.now()?safeEntryNext(stored.next):'/'
  } catch { return '/' }
}
export function consumeAuthNext() {
  const next=readAuthNext()
  try { window.sessionStorage.removeItem(nextKey) } catch { /* No persistent fallback is required. */ }
  return next
}
export function authEntryHref(path:'/login'|'/register'|'/recovery'|'/welcome',next=readAuthNext()) {
  return `${path}?${new URLSearchParams({next:safeEntryNext(next)})}`
}
