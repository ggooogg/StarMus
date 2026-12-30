// 远程音源列表：不再在代码里维护内置列表，统一从远端 sources.json 拉取并缓存到本地
export const REMOTE_SOURCES_URL = 'https://cnb.cool/opend4/tv-and-iptv/-/git/raw/main/sources.json'
const CACHE_KEY = 'starmus_remote_sources_v1'
const REQUEST_TIMEOUT = 15000

let cachedList = null
let pendingTask = null

function normalizeSources(data) {
  const raw = Array.isArray(data) ? data : (data && Array.isArray(data.sources) ? data.sources : [])
  const list = []
  const seen = {}
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item || !item.url) continue
    const key = String(item.key || ('source_' + i))
    const id = 'remote_' + key
    if (seen[id]) continue
    seen[id] = true
    list.push({
      id: id,
      name: String(item.name || key),
      description: '远程音源',
      version: '',
      author: '',
      url: String(item.url),
      remote: true
    })
  }
  return list
}

export function getCachedRemoteSources() {
  if (cachedList) return cachedList
  try {
    const raw = uni.getStorageSync(CACHE_KEY)
    if (!raw) return null
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    const list = normalizeSources(data)
    if (!list.length) return null
    cachedList = list
    return cachedList
  } catch (e) {
    return null
  }
}

function fetchRemoteSources() {
  if (pendingTask) return pendingTask
  pendingTask = new Promise((resolve, reject) => {
    uni.request({
      url: REMOTE_SOURCES_URL,
      method: 'GET',
      responseType: 'text',
      timeout: REQUEST_TIMEOUT,
      success(res) {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error('远程音源列表下载失败（HTTP ' + res.statusCode + '）'))
          return
        }
        try {
          const data = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
          const list = normalizeSources(data)
          if (!list.length) {
            reject(new Error('远程音源列表为空'))
            return
          }
          resolve(list)
        } catch (e) {
          reject(new Error('远程音源列表解析失败'))
        }
      },
      fail(err) {
        reject(new Error(err && err.errMsg ? err.errMsg : '远程音源列表下载失败'))
      }
    })
  }).then(list => {
    cachedList = list
    try {
      uni.setStorageSync(CACHE_KEY, JSON.stringify(list))
    } catch (e) {
    }
    return list
  }).finally(() => {
    pendingTask = null
  })
  return pendingTask
}

// 优先拉取远端最新列表，失败时回退到本地缓存
export async function loadRemoteSources() {
  const local = getCachedRemoteSources()
  try {
    return await fetchRemoteSources()
  } catch (e) {
    if (local && local.length) return local
    throw e
  }
}
