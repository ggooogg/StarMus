// StarMus 业务模块原依赖 uni API；这里提供浏览器端最小完整适配
import { buildProxyUrl, audioUrl } from './proxy.js'
import { toast, showModal, feedback } from './feedback.js'

function serializeBody(data, headers) {
  if (data == null || typeof data === 'string' || data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return data
  const entries = Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  const type = entries.find(([k]) => k === 'content-type')?.[1] || ''
  if (type.includes('application/json')) return JSON.stringify(data)
  if (type.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams()
    Object.entries(data).forEach(([k, v]) => params.append(k, v == null ? '' : String(v)))
    return params.toString()
  }
  return JSON.stringify(data)
}

function appendQuery(url, data) {
  if (!data || typeof data !== 'object') return url
  const target = new URL(url)
  Object.entries(data).forEach(([k, v]) => {
    if (v != null) target.searchParams.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  })
  return target.href
}

function createInnerAudioContext() {
  const el = new Audio()
  el.preload = 'auto'
  const listeners = {}
  let rawSrc = ''
  let proxyAttempted = false
  const emit = (name, payload) => (listeners[name] || []).forEach((fn) => fn(payload))
  const bind = (name) => (fn) => { (listeners[name] ||= []).push(fn) }

  el.addEventListener('play', () => emit('play'))
  el.addEventListener('pause', () => emit('pause'))
  el.addEventListener('ended', () => emit('ended'))
  el.addEventListener('canplay', () => emit('canplay'))
  el.addEventListener('waiting', () => emit('waiting'))
  el.addEventListener('timeupdate', () => emit('timeupdate'))
  el.addEventListener('error', () => {
    if (rawSrc && !proxyAttempted) {
      proxyAttempted = true
      el.src = audioUrl(rawSrc, true)
      el.play().catch(() => {})
      return
    }
    if (rawSrc) emit('error', { errMsg: '音频资源加载失败' })
  })

  return {
    get src() { return rawSrc },
    set src(value) {
      rawSrc = String(value || '')
      proxyAttempted = false
      el.src = audioUrl(rawSrc)
    },
    get currentTime() { return el.currentTime || 0 },
    set currentTime(value) { try { el.currentTime = Number(value) || 0 } catch {} },
    get duration() { return Number.isFinite(el.duration) ? el.duration : 0 },
    get paused() { return el.paused },
    get volume() { return el.volume },
    set volume(value) { el.volume = Math.max(0, Math.min(1, Number(value))) },
    autoplay: false,
    set loop(value) { el.loop = !!value },
    get loop() { return el.loop },
    play() { return el.play().catch(() => {}) },
    pause() { el.pause() },
    stop() {
      el.pause()
      try { el.currentTime = 0 } catch {}
      emit('stop')
    },
    seek(value) {
      try { el.currentTime = Math.max(0, Number(value) || 0) } catch {}
    },
    onPlay: bind('play'),
    onPause: bind('pause'),
    onStop: bind('stop'),
    onEnded: bind('ended'),
    onError: bind('error'),
    onWaiting: bind('waiting'),
    onCanplay: bind('canplay'),
    onTimeUpdate: bind('timeupdate'),
  }
}

function request(options = {}) {
  const controller = new AbortController()
  let manualAbort = false
  const method = String(options.method || 'GET').toUpperCase()
  const headers = { ...(options.header || options.headers || {}) }
  let target = options.url || ''
  let body = null
  if (method === 'GET' || method === 'HEAD') {
    target = appendQuery(target, options.data)
  } else {
    body = serializeBody(options.data, headers)
  }
  const timeout = Number(options.timeout) || 15000
  const timer = setTimeout(() => {
    if (!manualAbort) controller.abort()
  }, timeout)

  fetch(buildProxyUrl(target), {
    method,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'x-starmus-wrap-status': '1',
      'x-starmus-headers': encodeURIComponent(JSON.stringify(headers)),
    },
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
    signal: controller.signal,
  }).then(async (res) => {
    clearTimeout(timer)
    if (manualAbort) return
    const data = options.responseType === 'arraybuffer' ? await res.arrayBuffer() : await res.text()
    const responseHeaders = Object.fromEntries(res.headers.entries())
    const upstreamStatus = Number(res.headers.get('x-starmus-upstream-status')) || res.status
    options.success?.({ statusCode: upstreamStatus, data, header: responseHeaders, errMsg: 'request:ok' })
  }).catch((err) => {
    clearTimeout(timer)
    if (manualAbort) return
    const isTimeout = err?.name === 'AbortError'
    options.fail?.({ errMsg: isTimeout ? 'request:fail timeout' : 'request:fail ' + (err?.message || '网络请求失败') })
  })

  return {
    abort() {
      manualAbort = true
      clearTimeout(timer)
      controller.abort()
    },
  }
}

const uni = {
  env: { USER_DATA_PATH: '' },
  getStorageSync(key) {
    try { return window.localStorage.getItem(key) ?? '' } catch { return '' }
  },
  setStorageSync(key, value) {
    window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
  },
  removeStorageSync(key) {
    try { window.localStorage.removeItem(key) } catch {}
  },
  request,
  createInnerAudioContext,
  showToast(options = {}) { toast(options.title || '', options.icon === 'error' ? 'error' : 'info', Number(options.duration) || 2600) },
  showLoading(options = {}) { feedback.loadingText = options.title || '加载中…' },
  hideLoading() { feedback.loadingText = '' },
  showModal,
  setNavigationBarColor() {},
  navigateTo(options = {}) {
    const url = String(options.url || '')
    if (url.startsWith('/pages/player')) window.__starmusRouter?.push('/player')
    else if (url.startsWith('/pages/comment')) window.__starmusRouter?.push('/comment')
    else window.__starmusRouter?.push('/search')
  },
  navigateBack() { window.history.back() },
  getWindowInfo() { return { windowWidth: window.innerWidth, windowHeight: window.innerHeight, statusBarHeight: 0 } },
  getSystemInfoSync() { return { windowWidth: window.innerWidth, windowHeight: window.innerHeight, statusBarHeight: 0 } },
}

if (typeof globalThis.uni === 'undefined') globalThis.uni = uni

export default uni
