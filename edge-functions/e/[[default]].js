// 通用 HTTP 代理：支持 LX 脚本请求头透传、POST 请求体与音频 Range 流式转发
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36'

function restoreProtocol(rawUrl) {
  return String(rawUrl || '').replace(/^ht-tps:\/\//i, 'https://').replace(/^ht-tp:\/\//i, 'http://')
}

function jsonError(message, status, wrapStatus = false) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
  if (wrapStatus) {
    headers['x-starmus-upstream-status'] = String(status)
    headers['Access-Control-Expose-Headers'] = 'x-starmus-upstream-status'
  }
  return new Response(JSON.stringify({ error: message }), {
    status: wrapStatus ? 200 : status,
    headers,
  })
}

function getHeader(headers, name) {
  if (!headers) return ''
  if (typeof headers.get === 'function') return headers.get(name) || ''
  const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase())
  return key ? String(headers[key] || '') : ''
}

export async function handleProxyRequest({ targetRaw, method = 'GET', headers = {}, body = null, incomingUrl = '' }) {
  const wrapStatus = getHeader(headers, 'x-starmus-wrap-status') === '1'
  let targetUrl = restoreProtocol(targetRaw)
  if (!targetUrl) return jsonError('缺少目标 URL', 400, wrapStatus)

  try {
    if (incomingUrl) {
      const extra = new URL(incomingUrl).search
      if (extra) {
        const base = new URL(targetUrl)
        base.search += (base.search ? '&' : '') + extra.slice(1)
        targetUrl = base.href
      }
    }
  } catch {}

  if (!/^https?:\/\//i.test(targetUrl)) targetUrl = 'https://' + targetUrl
  let urlObj
  try {
    urlObj = new URL(targetUrl)
    if (!/^https?:$/.test(urlObj.protocol)) return jsonError('仅支持 HTTP/HTTPS 地址', 400, wrapStatus)
  } catch {
    return jsonError('无效的 URL 格式', 400, wrapStatus)
  }

  const outHeaders = {
    'User-Agent': UA,
    Accept: '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    Referer: urlObj.origin + '/',
  }

  try {
    const encodedCustom = getHeader(headers, 'x-starmus-headers')
    const custom = encodedCustom ? JSON.parse(decodeURIComponent(encodedCustom)) : {}
    for (const [key, value] of Object.entries(custom || {})) {
      if (value == null) continue
      const lower = key.toLowerCase()
      if (['host', 'connection', 'content-length', 'accept-encoding', 'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-dest'].includes(lower)) continue
      outHeaders[key] = String(value)
    }
  } catch {}

  const range = getHeader(headers, 'range')
  if (range && !Object.keys(outHeaders).some((k) => k.toLowerCase() === 'range')) outHeaders.Range = range

  const controller = new AbortController()
  // 连接与响应体整体限制 12 秒，避免早于线上边缘平台硬超时前被网关直接切断成 504
  const timer = setTimeout(() => controller.abort(), 12000)
  let upstream
  try {
    const upperMethod = String(method || 'GET').toUpperCase()
    upstream = await fetch(targetUrl, {
      method: upperMethod,
      headers: outHeaders,
      body: upperMethod === 'GET' || upperMethod === 'HEAD' ? undefined : body,
      redirect: 'follow',
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timer)
    return jsonError('上游请求失败：' + (error?.message || '网络错误'), 502, wrapStatus)
  }

  const responseHeaders = new Headers()
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (['content-security-policy', 'x-frame-options', 'strict-transport-security', 'set-cookie', 'connection', 'transfer-encoding', 'content-encoding', 'access-control-allow-origin'].includes(lower)) return
    responseHeaders.set(key, value)
  })
  responseHeaders.set('Access-Control-Allow-Origin', '*')
  responseHeaders.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges, Content-Type, x-starmus-upstream-status')
  responseHeaders.set('Cache-Control', responseHeaders.get('Cache-Control') || 'no-cache')

  // 脚本接口的非 2xx 响应用 HTTP 200 + 原状态码头回传，避免浏览器控制台刷屏报 Failed to load resource
  const outStatus = wrapStatus && upstream.status >= 400 ? 200 : upstream.status
  if (outStatus !== upstream.status) responseHeaders.set('x-starmus-upstream-status', String(upstream.status))

  const contentType = upstream.headers.get('Content-Type') || ''
  if (/json|text|xml|html|javascript|x-www-form-urlencoded|svg/i.test(contentType)) {
    let text
    try {
      text = await upstream.text()
    } catch (error) {
      clearTimeout(timer)
      return jsonError('上游响应读取超时或失败', 502, wrapStatus)
    }
    clearTimeout(timer)
    responseHeaders.delete('Content-Length')
    return new Response(text, { status: outStatus, statusText: upstream.statusText, headers: responseHeaders })
  }
  clearTimeout(timer)

  return new Response(upstream.body, {
    status: outStatus,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}

function parsePathTarget(paramsDefault, requestUrl) {
  const raw = Array.isArray(paramsDefault) ? paramsDefault.join('/') : String(paramsDefault ?? '')
  if (raw) {
    try { return decodeURIComponent(raw) } catch { return raw }
  }
  const path = new URL(requestUrl).pathname.replace(/^\/?(e|proxy)\//, '')
  try { return decodeURIComponent(path) } catch { return path }
}

export async function onRequest(context) {
  const request = context.request
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': '*',
      },
    })
  }
  const targetRaw = parsePathTarget(context.params?.default, request.url)
  const body = !['GET', 'HEAD'].includes(request.method) ? await request.arrayBuffer() : null
  return handleProxyRequest({ targetRaw, method: request.method, headers: request.headers, body, incomingUrl: request.url })
}
