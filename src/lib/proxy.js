// 浏览器端统一代理地址：开发走 Vite 中间件 /proxy/，生产走边缘函数 /e/
export function buildProxyUrl(targetUrl) {
  const raw = String(targetUrl || '').trim()
  if (!raw) return ''
  const cdnProxy = String(import.meta.env.VITE_CDN_PROXY_URL || '').trim()
  if (cdnProxy) return cdnProxy.replace(/\/$/, '') + '/' + encodeURIComponent(raw)
  const base = import.meta.env.DEV
    ? (import.meta.env.VITE_PROXY_URL || '/proxy/')
    : (import.meta.env.VITE_FUNC_URL || '/e/')
  const masked = raw.replace(/^https:\/\//i, 'ht-tps://').replace(/^http:\/\//i, 'ht-tp://')
  return base.replace(/\/$/, '') + '/' + encodeURIComponent(masked)
}

// 音频优先直连（不占代理流量）；http 地址在 https 页面下必须走代理，避免混合内容拦截
export function audioUrl(rawUrl, forceProxy = false) {
  if (!rawUrl) return ''
  if (forceProxy) return buildProxyUrl(rawUrl)
  if (window.location.protocol === 'https:' && rawUrl.startsWith('http://')) return buildProxyUrl(rawUrl)
  return rawUrl
}

export function imageProxyUrl(url) {
  return buildProxyUrl(url)
}
