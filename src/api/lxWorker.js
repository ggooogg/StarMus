// LX 自定义源独立 Web Worker：脚本里的 debugger / 死循环不会卡住主页面，超时可直接 terminate 整个 Worker
import CryptoJS from 'crypto-js'
import { JSEncrypt } from 'jsencrypt'
import { md5 } from '../common/md5.js'
import { base64ToBytes, bytesToBase64, bytesToUtf8, utf8ToBytes } from '../common/bytes.js'
import { sanitizeLxScript } from '../common/scriptSanitize.js'
import { buildProxyUrl } from '../lib/proxy.js'

const EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' }
const SCRIPT_HTTP_TIMEOUT = 8000

let handler = null
let lxInstance = null
const activeRequests = new Set()

function toByteArray(input, encoding) {
  if (typeof input === 'string') {
    if (encoding === 'base64') return base64ToBytes(input)
    if (encoding === 'hex') {
      const clean = input.replace(/[^0-9a-fA-F]/g, '')
      const bytes = new Uint8Array(Math.floor(clean.length / 2))
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16) || 0
      return bytes
    }
    return utf8ToBytes(input)
  }
  if (Array.isArray(input)) return new Uint8Array(input)
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  if (input && typeof input.length === 'number') return new Uint8Array(input)
  throw new Error('Unsupported buffer input')
}

function createUtils() {
  return {
    crypto: {
      md5(value) {
        if (typeof value !== 'string') throw new Error('md5 param required a string')
        return md5(value)
      },
      randomBytes(size) {
        const bytes = new Uint8Array(Number(size) || 0)
        crypto.getRandomValues(bytes)
        return bytes
      },
      aesEncrypt(data, key, iv) {
        const toWA = (value) => typeof value === 'string'
          ? CryptoJS.enc.Utf8.parse(value)
          : CryptoJS.lib.WordArray.create(value instanceof ArrayBuffer ? new Uint8Array(value) : value)
        const options = { mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
        if (iv) options.iv = toWA(iv)
        const encrypted = CryptoJS.AES.encrypt(typeof data === 'string' ? data : toWA(data), toWA(key), options)
        return CryptoJS.enc.Base64.stringify(encrypted.ciphertext)
      },
      rsaEncrypt(data, publicKey) {
        const encryptor = new JSEncrypt()
        const pem = String(publicKey || '').includes('BEGIN')
          ? publicKey
          : '-----BEGIN PUBLIC KEY-----\n' + String(publicKey || '').replace(/\s+/g, '') + '\n-----END PUBLIC KEY-----'
        encryptor.setPublicKey(pem)
        const result = encryptor.encrypt(String(data || ''))
        if (!result) throw new Error('RSA 加密失败')
        return result
      },
    },
    buffer: {
      from: toByteArray,
      bufToString(buffer, format) {
        const bytes = toByteArray(buffer)
        if (format === 'hex') {
          let text = ''
          for (let i = 0; i < bytes.length; i++) text += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16)
          return text
        }
        if (format === 'base64') return bytesToBase64(bytes)
        return bytesToUtf8(Array.prototype.slice.call(bytes))
      },
    },
  }
}

function lxRequest(url, options, callback) {
  const opts = options || {}
  const method = String(opts.method || 'GET').toUpperCase()
  const headers = {}
  const rawHeaders = opts.headers || {}
  Object.keys(rawHeaders).forEach((k) => { headers[k] = rawHeaders[k] })
  let body = opts.body != null ? opts.body : opts.form
  if (opts.form && !opts.body) {
    const params = []
    Object.keys(opts.form).forEach((k) => params.push(encodeURIComponent(k) + '=' + encodeURIComponent(opts.form[k])))
    body = params.join('&')
    if (!headers['Content-Type'] && !headers['content-type']) headers['Content-Type'] = 'application/x-www-form-urlencoded'
  }

  const timeoutMs = Math.min(Number(opts.timeout) || SCRIPT_HTTP_TIMEOUT, SCRIPT_HTTP_TIMEOUT)
  const controller = new AbortController()
  let settled = false

  function cleanup() {
    clearTimeout(timer)
    activeRequests.delete(entry)
  }
  function finish(err, response, responseBody) {
    if (settled) return
    settled = true
    cleanup()
    if (err) callback(err, response || null, responseBody != null ? responseBody : null)
    else callback(null, response, responseBody)
  }
  const entry = {
    cancel() {
      try { controller.abort() } catch {}
      finish(new Error('请求已取消'), null, null)
    },
  }
  activeRequests.add(entry)

  const timer = setTimeout(() => {
    entry.cancel()
    finish(new Error('脚本网络请求超时'), null, null)
  }, timeoutMs)

  fetch(buildProxyUrl(url), {
    method,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'x-starmus-wrap-status': '1',
      'x-starmus-headers': encodeURIComponent(JSON.stringify(headers)),
    },
    body: method === 'GET' || method === 'HEAD' ? undefined : body,
    signal: controller.signal,
  }).then(async (res) => {
    if (settled) return
    const upstreamStatus = Number(res.headers.get('x-starmus-upstream-status')) || res.status
    const raw = opts.binary ? new Uint8Array(await res.arrayBuffer()) : await res.text()
    let bodyValue = raw
    if (!opts.binary && typeof raw === 'string') {
      try { bodyValue = JSON.parse(raw) } catch {}
    }
    const headerObj = {}
    res.headers.forEach((value, key) => { headerObj[key.toLowerCase()] = value })
    finish(null, { statusCode: upstreamStatus, statusMessage: '', headers: headerObj, body: bodyValue }, bodyValue)
  }).catch((error) => {
    const isAbort = error && error.name === 'AbortError'
    finish(new Error(isAbort ? '请求已取消或超时' : (error && error.message) || '网络请求失败'), null, null)
  })

  return function abort() { entry.cancel() }
}

self.onmessage = function (event) {
  const msg = event.data || {}
  if (msg.type === 'init') {
    const script = sanitizeLxScript(msg.script)
    const meta = msg.meta || {}
    const lx = {
      EVENT_NAMES,
      env: 'mobile',
      version: '2.0.0',
      currentScriptInfo: {
        name: meta.name || '',
        description: meta.description || '',
        version: meta.version || '',
        author: meta.author || '',
        homepage: meta.homepage || '',
        rawScript: script,
      },
      on(name, fn) {
        if (name === EVENT_NAMES.request) handler = fn
        return Promise.resolve()
      },
      send(name, data) {
        if (name === EVENT_NAMES.inited) self.postMessage({ type: 'ready', data })
        return Promise.resolve()
      },
      request: lxRequest,
      utils: createUtils(),
    }
    lxInstance = lx
    try {
      globalThis.lx = lx
      new Function(script)()
    } catch (error) {
      self.postMessage({ type: 'initError', error: (error && error.message) || String(error) })
    }
    return
  }
  if (msg.type === 'call') {
    if (typeof handler !== 'function') {
      self.postMessage({ type: 'result', id: msg.id, ok: false, error: '自定义源未注册取流处理' })
      return
    }
    try {
      Promise.resolve(handler.call(lxInstance, msg.payload)).then((value) => {
        self.postMessage({ type: 'result', id: msg.id, ok: true, value })
      }, (error) => {
        const message = typeof error === 'string' ? error : (error && error.message) || '自定义源取流失败'
        self.postMessage({ type: 'result', id: msg.id, ok: false, error: message })
      })
    } catch (error) {
      self.postMessage({ type: 'result', id: msg.id, ok: false, error: (error && error.message) || String(error) })
    }
    return
  }
  if (msg.type === 'abortAll') {
    const entries = Array.from(activeRequests)
    entries.forEach((entry) => entry.cancel())
  }
}
