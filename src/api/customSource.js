import CryptoJS from 'crypto-js'
import { JSEncrypt } from 'jsencrypt'
import { md5 } from '../common/md5.js'
import { base64ToBytes, bytesToBase64, bytesToUtf8, utf8ToBytes } from '../common/bytes.js'
import { urlHost } from '../common/format.js'
import { SOURCE_IDS, sourceName } from '../common/sources.js'
import { sanitizeLxScript, prepareMusicInfoForLx } from '../common/scriptSanitize.js'
import { isCancelTokenCancelled, onCancelToken } from '../common/cancelToken.js'
import {
  store,
  addCustomSource,
  getSourceMeta,
  getCustomSourceScript,
  saveSourceScript,
  updateSourceMeta
} from '../store/index.js'

const EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' }
const REQUEST_TIMEOUT = 20000
// 单次取流上限：超时直接 terminate 对应 Worker，避免无限 debugger/死循环拖垮页面
const PLAY_URL_TIMEOUT = 8000
const INIT_TIMEOUT = 10000
const CAN_USE_WORKER = typeof Worker !== 'undefined'

const runtimes = {}
const loading = {}
const scriptByteSizes = {}
let mainThreadInitLock = Promise.resolve()

export function getScriptByteSize(id) {
  return Number(scriptByteSizes[id]) || 0
}

function makeCancelledError() {
  const error = new Error('取流已取消')
  error.cancelled = true
  return error
}

function hasResourcePath(url) {
  const match = /^https?:\/\/[^\/?#]+([^#]*)/i.exec(String(url || ''))
  if (!match) return false
  const rest = match[1] || ''
  return rest.length > 1 && rest !== '/'
}

function readField(head, key) {
  const reg = new RegExp('@' + key + '\\s+([^\\r\\n]*)')
  const match = head.match(reg)
  if (!match) return ''
  return String(match[1]).replace(/\*\/\s*$/, '').trim()
}

function parseScriptMeta(script) {
  const head = String(script || '').slice(0, 4000)
  return {
    name: readField(head, 'name'),
    description: readField(head, 'description'),
    version: readField(head, 'version'),
    author: readField(head, 'author'),
    homepage: readField(head, 'homepage') || readField(head, 'repository')
  }
}

export function importCustomSource(script, url) {
  const text = String(script || '').trim()
  if (!text) throw new Error('脚本内容为空')
  if (text.length > 9 * 1024 * 1024) throw new Error('脚本内容过大')
  if (!looksLikeLxScript(text)) throw new Error('不是有效的 LX 音乐源脚本')
  const meta = parseScriptMeta(text)
  if (!meta.name) meta.name = '自定义源 ' + (store.sources.length + 1)
  meta.url = url || ''
  return addCustomSource(meta, text)
}

function looksLikeLxScript(text) {
  if (typeof text !== 'string' || !text) return false
  return text.indexOf('globalThis.lx') > -1 || text.indexOf('lx.') > -1 || text.indexOf('EVENT_NAMES') > -1
}

export function fetchScriptText(url) {
  return new Promise((resolve, reject) => {
    uni.request({
      url,
      method: 'GET',
      responseType: 'text',
      timeout: REQUEST_TIMEOUT,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 400 && typeof res.data === 'string' && res.data) {
          resolve(res.data)
        } else {
          reject(new Error('下载脚本失败（' + res.statusCode + '）'))
        }
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '下载脚本失败'))
      }
    })
  })
}

async function downloadScript(url) {
  if (!url) throw new Error('该音源没有配置在线地址')
  const script = await fetchScriptText(url)
  if (!looksLikeLxScript(script)) throw new Error('下载的内容不是有效的音源脚本')
  return script
}

async function downloadAndSave(id) {
  const meta = getSourceMeta(id)
  if (!meta || !meta.url) throw new Error('该音源没有配置在线地址')
  if (id === store.apiSource) store.customSourceStatus = '正在下载音源脚本…'
  const script = await downloadScript(meta.url)
  scriptByteSizes[id] = script.length
  saveSourceScript(id, script)
  updateSourceMeta(id, parseScriptMeta(script))
  return script
}

async function ensureScript(id) {
  const cached = getCustomSourceScript(id)
  if (cached) return cached
  return downloadAndSave(id)
}

function rejectAllPending(state, message) {
  const keys = Object.keys(state.pending)
  for (let i = 0; i < keys.length; i++) {
    const item = state.pending[keys[i]]
    if (!item) continue
    clearTimeout(item.timer)
    item.reject(new Error(message || '音源 Worker 已停止'))
  }
  state.pending = {}
}

function terminateWorkerState(id, state, reason) {
  try { if (state.worker) state.worker.terminate() } catch (e) {}
  if (runtimes[id] === state) delete runtimes[id]
  rejectAllPending(state, reason || '音源响应超时，已终止该音源运行环境')
}

function createWorkerState(id, script, meta) {
  const state = { id, isWorker: true, worker: null, inited: null, pending: {}, rpcSeq: 0, onReady: null, onError: null }
  const worker = new Worker(new URL('./lxWorker.js', import.meta.url), { type: 'module' })
  state.worker = worker

  worker.onmessage = (event) => {
    const msg = event.data || {}
    if (msg.type === 'ready') {
      if (!state.inited) state.inited = msg.data || {}
      if (state.onReady) { const cb = state.onReady; state.onReady = null; cb(state.inited) }
      return
    }
    if (msg.type === 'initError') {
      if (state.onError) { const cb = state.onError; state.onError = null; cb(new Error(msg.error || '脚本执行出错')) }
      return
    }
    if (msg.type === 'result') {
      const item = state.pending[msg.id]
      if (!item) return
      clearTimeout(item.timer)
      delete state.pending[msg.id]
      if (msg.ok) item.resolve(msg.value)
      else item.reject(new Error(msg.error || '自定义源取流失败'))
    }
  }

  worker.onerror = (event) => {
    const message = (event && event.message) || '音源运行环境异常'
    if (event && typeof event.preventDefault === 'function') event.preventDefault()
    if (state.onError) { const cb = state.onError; state.onError = null; cb(new Error(message)) }
    terminateWorkerState(id, state, message)
  }

  // meta 同样来自响应式 store，展开为纯对象避免 structured clone 失败
  const plainMeta = {
    name: meta.name || '', description: meta.description || '', version: meta.version || '',
    author: meta.author || '', homepage: meta.homepage || ''
  }
  try {
    worker.postMessage({ type: 'init', script: sanitizeLxScript(script), meta: plainMeta })
  } catch (e) {
    if (state.onError) state.onError(e)
  }
  return state
}

function runWorkerCall(state, song, type, cancelToken) {
  return new Promise((resolve, reject) => {
    const rpcId = 'r' + (++state.rpcSeq) + '_' + Date.now().toString(36)
    const timer = setTimeout(() => {
      // 超时直接销毁 Worker，连同死循环与未完成的网络请求一起清除
      terminateWorkerState(state.id, state, '自定义源取流超时，已重置该音源')
    }, PLAY_URL_TIMEOUT)
    state.pending[rpcId] = { timer, resolve, reject }

    if (cancelToken) {
      onCancelToken(cancelToken, () => {
        const item = state.pending[rpcId]
        if (!item) return
        clearTimeout(item.timer)
        delete state.pending[rpcId]
        try { state.worker.postMessage({ type: 'abortAll' }) } catch (e) {}
        item.reject(makeCancelledError())
      })
    }

    try {
      // song 来自 Vue reactive，含 Proxy 数组，必须转成纯 JSON 对象才能通过 postMessage 结构化克隆
      const plainSong = JSON.parse(JSON.stringify(song))
      state.worker.postMessage({
        type: 'call',
        id: rpcId,
        payload: { source: song.source, action: 'musicUrl', info: { type, musicInfo: prepareMusicInfoForLx(plainSong) } }
      })
    } catch (e) {
      clearTimeout(timer)
      delete state.pending[rpcId]
      reject(e)
    }
  })
}

// 非 Worker 环境（如 Node 自检测试）回退：仅在测试/兼容场景使用
function createFallbackMainThreadState(id, script, meta) {
  return new Promise((resolve, reject) => {
    let handler = null
    const state = { id, isWorker: false, handler: null, inited: null, lx: null }
    const lx = {
      EVENT_NAMES,
      env: 'mobile',
      version: '2.0.0',
      currentScriptInfo: { name: meta.name || '', rawScript: script },
      on(name, fn) { if (name === EVENT_NAMES.request) handler = fn; return Promise.resolve() },
      send(name, data) { if (name === EVENT_NAMES.inited && !state.inited) state.inited = data; return Promise.resolve() },
      request(url, options, callback) {
        const opts = options || {}
        const headers = Object.assign({}, opts.headers || {})
        let data = opts.body != null ? opts.body : opts.form
        if (opts.form && !opts.body) data = Object.keys(opts.form).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(opts.form[k])).join('&')
        const task = uni.request({
          url, method: String(opts.method || 'GET').toUpperCase(), header: headers, data,
          timeout: Math.min(Number(opts.timeout) || 8000, 8000),
          responseType: opts.binary ? 'arraybuffer' : 'text',
          success(res) {
            let body = res.data
            if (!opts.binary && typeof body === 'string') { try { body = JSON.parse(body) } catch (e) {} }
            const headerObj = {}
            const rawH = res.header || {}
            Object.keys(rawH).forEach(k => { headerObj[k.toLowerCase()] = rawH[k] })
            callback(null, { statusCode: res.statusCode, statusMessage: '', headers: headerObj, body }, body)
          },
          fail(err) { callback(new Error((err && err.errMsg) || 'request failed'), null, null) }
        })
        return () => { try { task.abort() } catch (e) {} }
      },
      utils: {
        crypto: {
          md5(value) { return md5(value) },
          randomBytes(size) { const b = new Uint8Array(size || 0); crypto.getRandomValues(b); return b },
          aesEncrypt(data, key, iv) {
            const wa = (v) => typeof v === 'string' ? CryptoJS.enc.Utf8.parse(v) : CryptoJS.lib.WordArray.create(v)
            const cfg = { mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 }
            if (iv) cfg.iv = wa(iv)
            return CryptoJS.enc.Base64.stringify(CryptoJS.AES.encrypt(typeof data === 'string' ? data : wa(data), wa(key), cfg).ciphertext)
          },
          rsaEncrypt(data, publicKey) {
            const e = new JSEncrypt()
            e.setPublicKey(String(publicKey || '').includes('BEGIN') ? publicKey : '-----BEGIN PUBLIC KEY-----\n' + publicKey + '\n-----END PUBLIC KEY-----')
            const r = e.encrypt(String(data || ''))
            if (!r) throw new Error('RSA 加密失败')
            return r
          }
        },
        buffer: {
          from(input, encoding) {
            if (typeof input === 'string' && encoding === 'base64') return base64ToBytes(input)
            if (typeof input === 'string' && encoding === 'hex') { const out = []; for (let i=0;i<input.length;i+=2) out.push(parseInt(input.substr(i,2),16)||0); return new Uint8Array(out) }
            if (typeof input === 'string') return utf8ToBytes(input)
            return new Uint8Array(input || 0)
          },
          bufToString(buf, format) {
            const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
            if (format === 'hex') return Array.from(bytes).map(b => (b<16?'0':'')+b.toString(16)).join('')
            if (format === 'base64') return bytesToBase64(bytes)
            return bytesToUtf8(Array.from(bytes))
          }
        }
      }
    }
    state.lx = lx
    globalThis.lx = lx
    try { new Function(sanitizeLxScript(script))() } catch (e) { reject(new Error('脚本执行出错：' + ((e && e.message) || e))); return }
    const start = Date.now()
    const tick = () => {
      state.handler = handler
      if (state.inited) resolve(state)
      else if (Date.now() - start > INIT_TIMEOUT) reject(new Error('脚本初始化超时'))
      else setTimeout(tick, 15)
    }
    tick()
  })
}

function loadCustomSource(id) {
  const cached = runtimes[id]
  if (cached && cached.inited) return Promise.resolve(cached)
  if (loading[id]) return loading[id]
  const task = doLoad(id).finally(() => { delete loading[id] })
  loading[id] = task
  return task
}

async function doLoad(id) {
  const script = await ensureScript(id)
  scriptByteSizes[id] = script.length
  let meta = getSourceMeta(id)
  if (!meta) throw new Error('音源不存在')

  if (CAN_USE_WORKER) {
    const state = createWorkerState(id, script, meta)
    runtimes[id] = state
    try {
      await withTimeout(new Promise((resolve, reject) => { state.onReady = resolve; state.onError = reject }), INIT_TIMEOUT)
      if (!state.inited || !state.inited.sources) throw new Error('脚本初始化信息不完整')
      return state
    } catch (e) {
      terminateWorkerState(id, state, (e && e.message) || '脚本初始化超时')
      throw e
    }
  }

  // 非 Worker 环境回退：串行执行避免 globalThis.lx 覆盖
  let release = null
  const prev = mainThreadInitLock
  mainThreadInitLock = new Promise(r => { release = r })
  try {
    await prev.catch(() => {})
    const state = await createFallbackMainThreadState(id, script, meta)
    runtimes[id] = state
    return state
  } finally {
    if (release) release()
  }
}

export async function refreshCustomSource(id) {
  if (!id) throw new Error('请先选择音源')
  const meta = getSourceMeta(id)
  if (!meta) throw new Error('音源不存在')
  if (meta.url) await downloadAndSave(id)
  const pending = loading[id]
  if (pending) { try { await pending } catch (e) {} }
  resetCustomSource(id)
  const state = await loadCustomSource(id)
  return buildStatus(state)
}

export function resetCustomSource(id) {
  if (id) {
    const state = runtimes[id]
    if (state && state.isWorker) terminateWorkerState(id, state, '音源已重置')
    else delete runtimes[id]
    return
  }
  const keys = Object.keys(runtimes)
  for (let i = 0; i < keys.length; i++) resetCustomSource(keys[i])
}

async function ensureRuntime(id) {
  if (!id) throw new Error('未启用自定义源')
  try {
    return await loadCustomSource(id)
  } catch (e) {
    if (id === store.apiSource) store.customSourceStatus = '加载失败：' + ((e && e.message) || '未知错误')
    throw e
  }
}

export function supportsSongSource(id, platform) {
  const state = runtimes[id]
  if (!state || !state.inited || !state.inited.sources) return true
  const info = state.inited.sources[platform]
  return !!(info && info.type === 'music' && (info.actions || []).indexOf('musicUrl') > -1)
}

function buildStatus(state) {
  const list = []
  const sources = (state.inited && state.inited.sources) || {}
  const keys = Object.keys(sources)
  for (let i = 0; i < keys.length; i++) {
    const source = keys[i]
    if (SOURCE_IDS.indexOf(source) < 0) continue
    const info = sources[source]
    if (!info || info.type !== 'music') continue
    list.push(sourceName(source))
  }
  return list.length ? '已加载 · 支持 ' + list.join('、') : '已加载 · 无可用音乐源'
}

export async function getCustomSourceStatus(id) {
  try {
    if (!id) return '未启用自定义源'
    const state = await loadCustomSource(id)
    return buildStatus(state)
  } catch (e) {
    return '加载失败：' + ((e && e.message) || '未知错误')
  }
}

const PRELOAD_RETRY_DELAY = 6000
const MAX_PRELOAD_RETRY = 2
let preloadTask = null
let preloadRetryTimer = null

export function preloadCustomSource() {
  const id = store.apiSource
  if (!id || store.playing || preloadTask) return
  if (preloadRetryTimer) { clearTimeout(preloadRetryTimer); preloadRetryTimer = null }
  preloadTask = getCustomSourceStatus(id).then(status => {
    if (id === store.apiSource) store.customSourceStatus = status
    if (status.indexOf('加载失败') === 0) schedulePreloadRetry(id, 0)
  }).finally(() => { preloadTask = null })
}

function schedulePreloadRetry(id, attempt) {
  if (attempt >= MAX_PRELOAD_RETRY || preloadRetryTimer) return
  preloadRetryTimer = setTimeout(() => {
    preloadRetryTimer = null
    if (id !== store.apiSource || store.playing) return
    getCustomSourceStatus(id).then(status => {
      if (id === store.apiSource) store.customSourceStatus = status
      if (status.indexOf('加载失败') === 0) schedulePreloadRetry(id, attempt + 1)
    })
  }, PRELOAD_RETRY_DELAY)
}

function pickQuality(state, source, quality) {
  const info = state.inited.sources[source]
  const list = (info && info.qualitys) || []
  if (list.indexOf(quality) > -1) return quality
  if (list.indexOf('320k') > -1) return '320k'
  if (list.indexOf('128k') > -1) return '128k'
  return list[0] || '128k'
}

function withTimeout(promise, timeout) {
  return new Promise((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error('自定义源请求超时'))
    }, timeout)
    Promise.resolve(promise).then(value => {
      if (done) return
      done = true; clearTimeout(timer); resolve(value)
    }).catch(error => {
      if (done) return
      done = true; clearTimeout(timer); reject(error)
    })
  })
}

function isCopyrightMessage(message) {
  return /版权|付费|会员|VIP|仅.{0,8}试听|只.{0,8}试听/i.test(String(message || ''))
}

export function isSourceRestrictedError(error) {
  return !!error && (!!error.copyrightRestricted || isCopyrightMessage(error.message))
}

function sourceError(id, platform, message) {
  const error = new Error(message)
  error.sourceId = id
  error.platform = platform
  error.copyrightRestricted = isCopyrightMessage(message)
  return error
}

function readPlayUrl(result) {
  if (typeof result === 'string') return result
  if (result && typeof result === 'object' && typeof result.url === 'string') return result.url
  return ''
}

function isEncryptedFormat(url) {
  return /\.(mgg|mgg0|mgg1|mflac|mflac0|mflac1)(?:[?#]|$)/i.test(String(url || ''))
}

export async function getCustomMusicUrlBySource(id, song, quality, cancelToken) {
  if (!song || !song.source) throw new Error('缺少歌曲信息')
  if (isCancelTokenCancelled(cancelToken)) throw makeCancelledError()
  const state = await ensureRuntime(id)
  if (isCancelTokenCancelled(cancelToken)) throw makeCancelledError()
  if (!state.inited || !state.inited.sources) throw new Error('音源尚未完成初始化')
  const info = state.inited.sources[song.source]
  if (!info || info.type !== 'music' || (info.actions || []).indexOf('musicUrl') < 0) {
    throw new Error('该自定义源不支持 ' + sourceName(song.source))
  }
  const type = pickQuality(state, song.source, quality)
  let result
  try {
    if (state.isWorker) {
      result = await runWorkerCall(state, song, type, cancelToken)
    } else {
      try { globalThis.lx = state.lx } catch (e) {}
      const promise = state.handler.call(state.lx, {
        source: song.source, action: 'musicUrl',
        info: { type, musicInfo: prepareMusicInfoForLx(song) }
      })
      if (cancelToken) {
        result = await Promise.race([
          withTimeout(promise, PLAY_URL_TIMEOUT),
          new Promise((_, reject) => onCancelToken(cancelToken, () => reject(makeCancelledError())))
        ])
      } else {
        result = await withTimeout(promise, PLAY_URL_TIMEOUT)
      }
    }
  } catch (e) {
    if ((e && e.cancelled) || isCancelTokenCancelled(cancelToken)) throw makeCancelledError()
    const message = typeof e === 'string' ? e : (e && e.message ? e.message : '未知错误')
    throw sourceError(id, song.source, message)
  }
  const url = readPlayUrl(result)
  if (!url || !/^https?:/i.test(url) || !hasResourcePath(url)) {
    const message = isCopyrightMessage(url) ? url.slice(0, 120) : '自定义源未返回有效播放地址'
    throw sourceError(id, song.source, message)
  }
  if (isEncryptedFormat(url)) {
    throw sourceError(id, song.source, '音源返回了 QMC2 加密格式，当前无法播放')
  }
  return url
}
