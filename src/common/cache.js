import { ref } from 'vue'
import { store } from '../store/index.js'

const CACHE_KEY = 'starmus_resource_cache_v1'
const URL_TTL = 10 * 60 * 1000
const AUDIO_KEY = 'starmus_audio_cache_v1'
const AUDIO_DIR_NAME = 'starmus_audio'
const MAX_AUDIO_SIZE = 500 * 1024 * 1024
const MAX_AUDIO_COUNT = 500
const DOWNLOAD_UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'

let cache = null
let audioCache = null
const pendingAudio = {}
export const cacheVersion = ref(0)

function load() {
  if (cache) return cache
  cache = { lyric: {}, pic: {}, url: {} }
  try {
    const raw = uni.getStorageSync(CACHE_KEY)
    if (raw) {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (data) {
        cache = {
          lyric: data.lyric || {},
          pic: data.pic || {},
          url: data.url || {}
        }
      }
    }
  } catch (e) {
    cache = { lyric: {}, pic: {}, url: {} }
  }
  return cache
}

let persistTimer = null
let audioPersistTimer = null
const PERSIST_DELAY = 400

function writeCache() {
  cacheVersion.value++
  try {
    uni.setStorageSync(CACHE_KEY, JSON.stringify(cache))
  } catch (e) {
  }
}

// 合并短时间内的多次缓存写入，避免切歌时连续同步写整份缓存造成卡顿
function persist() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    writeCache()
  }, PERSIST_DELAY)
}

export function flushCache() {
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
    writeCache()
  }
  if (audioPersistTimer) {
    clearTimeout(audioPersistTimer)
    audioPersistTimer = null
    writeAudioCache()
  }
}

export function getCachedLyric(key) {
  if (!key) return ''
  return load().lyric[key] || ''
}

export function setCachedLyric(key, text) {
  if (!key || !text) return
  const data = load().lyric
  data[key] = text
  persist()
}

export function getCachedPic(key) {
  if (!key) return ''
  return load().pic[key] || ''
}

export function setCachedPic(key, url) {
  if (!key || !url) return
  const data = load().pic
  data[key] = url
  persist()
}

export function getCachedUrl(key) {
  if (!key) return ''
  const data = load().url
  const item = data[key]
  if (!item) return ''
  if (typeof item === 'string') return item
  if (Date.now() - (Number(item.ts) || 0) > URL_TTL) {
    delete data[key]
    persist()
    return ''
  }
  return item.url || ''
}

// 地址是哪个音源取到的；播放失败时用来只标记出问题的那个音源
export function getCachedUrlSource(key) {
  if (!key) return ''
  const item = load().url[key]
  return item && typeof item === 'object' ? (item.src || '') : ''
}

export function setCachedUrl(key, url, source) {
  if (!key || !url) return
  const data = load().url
  data[key] = { url: url, ts: Date.now(), src: source || '' }
  persist()
}

export function removeCachedUrl(key) {
  if (!key) return
  const data = load().url
  if (!(key in data)) return
  delete data[key]
  persist()
}

function fileSystem() {
  try {
    if (typeof uni === 'undefined' || typeof uni.getFileSystemManager !== 'function') return null
    return uni.getFileSystemManager()
  } catch (e) {
    return null
  }
}

function audioDir() {
  const base = typeof uni !== 'undefined' && uni.env ? uni.env.USER_DATA_PATH : ''
  return base ? base + '/' + AUDIO_DIR_NAME : ''
}

function loadAudio() {
  if (audioCache) return audioCache
  audioCache = {}
  try {
    const raw = uni.getStorageSync(AUDIO_KEY)
    if (raw) {
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (data && typeof data === 'object') audioCache = data
    }
  } catch (e) {
    audioCache = {}
  }
  return audioCache
}

function writeAudioCache() {
  cacheVersion.value++
  try {
    uni.setStorageSync(AUDIO_KEY, JSON.stringify(audioCache))
  } catch (e) {
  }
}

function persistAudio() {
  if (audioPersistTimer) return
  audioPersistTimer = setTimeout(() => {
    audioPersistTimer = null
    writeAudioCache()
  }, PERSIST_DELAY)
}

function audioKey(song, quality) {
  if (!song) return ''
  return (song.source || '') + '_' + (song.id || '') + '_' + (quality || store.quality || '')
}

function audioExt(url) {
  const match = /\.(mp3|flac|m4a|aac|ogg|wav|ape|wma)(?:\?|#|$)/i.exec(String(url || ''))
  return match ? match[1].toLowerCase() : 'mp3'
}

function fileExists(fs, path) {
  try {
    fs.accessSync(path)
    return true
  } catch (e) {
    return false
  }
}

function fileSize(fs, path) {
  try {
    // HBuilderX 4.71+ 返回 FileStats[]，旧版直接返回 Stats
    const result = fs.statSync(path, false)
    const entry = Array.isArray(result) ? result[0] : result
    const stats = entry && entry.stats ? entry.stats : entry
    return Number(stats && stats.size) || 0
  } catch (e) {
    return null
  }
}

function removeFile(fs, path) {
  try {
    fs.unlinkSync(path)
  } catch (e) {
  }
}

export function getCachedAudio(song, quality) {
  const fs = fileSystem()
  if (!fs || !song) return ''
  const key = audioKey(song, quality)
  if (!key) return ''
  const data = loadAudio()
  const item = data[key]
  if (!item) return ''
  if (!fileExists(fs, item.path)) {
    delete data[key]
    persistAudio()
    return ''
  }
  return item.path
}

export function cacheAudio(song, url, quality) {
  const downloadKey = audioKey(song, quality)
  if (downloadKey && pendingAudio[downloadKey]) return pendingAudio[downloadKey]
  const task = downloadAudio(song, url, quality)
  if (downloadKey) {
    pendingAudio[downloadKey] = task
    task.then(() => {
      delete pendingAudio[downloadKey]
    })
  }
  return task
}

function downloadAudio(song, url, quality) {
  return new Promise(resolve => {
    const fs = fileSystem()
    const dir = audioDir()
    if (!fs || !dir || !song || !/^https?:/i.test(String(url || ''))) {
      resolve('')
      return
    }
    const key = audioKey(song, quality)
    if (!key) {
      resolve('')
      return
    }
    const data = loadAudio()
    const cached = data[key]
    if (cached && fileExists(fs, cached.path)) {
      resolve(cached.path)
      return
    }
    try {
      fs.mkdirSync(dir, true)
    } catch (e) {
    }
    const path = dir + '/' + key.replace(/[^0-9A-Za-z_-]/g, '_') + '.' + audioExt(url)
    if (fileExists(fs, path)) removeFile(fs, path)
    uni.downloadFile({
      url,
      filePath: path,
      header: { 'User-Agent': DOWNLOAD_UA },
      success(res) {
        const ok = res && (!res.statusCode || (res.statusCode >= 200 && res.statusCode < 300))
        if (!ok || !fileExists(fs, path)) {
          removeFile(fs, path)
          resolve('')
          return
        }
        const size = fileSize(fs, path)
        if (size === 0) {
          removeFile(fs, path)
          resolve('')
          return
        }
        data[key] = { path: path, size: Number(size) || 0, ts: Date.now() }
        pruneAudio(fs, data)
        persistAudio()
        resolve(path)
      },
      fail() {
        removeFile(fs, path)
        resolve('')
      }
    })
  })
}

export function removeCachedAudio(song, quality) {
  const fs = fileSystem()
  if (!fs || !song) return
  const key = audioKey(song, quality)
  if (!key) return
  const data = loadAudio()
  const item = data[key]
  if (!item) return
  removeFile(fs, item.path)
  delete data[key]
  persistAudio()
}

function pruneAudio(fs, data) {
  const keys = Object.keys(data)
  const entries = []
  let total = 0
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const item = data[key]
    if (!item || !item.path || !fileExists(fs, item.path)) {
      delete data[key]
      continue
    }
    const size = Number(item.size) || 0
    total += size
    entries.push({ key: key, size: size, ts: Number(item.ts) || 0 })
  }
  entries.sort((a, b) => a.ts - b.ts)
  let count = entries.length
  for (let i = 0; i < entries.length; i++) {
    if (count <= MAX_AUDIO_COUNT && total <= MAX_AUDIO_SIZE) break
    const entry = entries[i]
    removeFile(fs, data[entry.key].path)
    delete data[entry.key]
    total -= entry.size
    count--
  }
}

function textSize(value) {
  const text = String(value || '')
  let size = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x80) size += 1
    else if (code < 0x800) size += 2
    else if (code >= 0xd800 && code <= 0xdbff) {
      size += 4
      i++
    } else size += 3
  }
  return size
}

function formatSize(size) {
  const value = Number(size) || 0
  if (value < 1024) return value + ' B'
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + ' KB'
  return (value / 1024 / 1024).toFixed(1) + ' MB'
}

export function getCacheSummary() {
  const data = load()
  let resourceSize = 0
  let resourceCount = 0
  const groups = [data.lyric, data.pic, data.url]
  for (let g = 0; g < groups.length; g++) {
    const map = groups[g]
    const keys = Object.keys(map)
    for (let i = 0; i < keys.length; i++) {
      const value = map[keys[i]]
      resourceSize += textSize(keys[i]) + textSize(typeof value === 'string' ? value : JSON.stringify(value))
      resourceCount++
    }
  }
  let audioSize = 0
  let audioCount = 0
  let audioChanged = false
  const audio = loadAudio()
  const audioKeys = Object.keys(audio)
  const fs = fileSystem()
  for (let i = 0; i < audioKeys.length; i++) {
    const key = audioKeys[i]
    const item = audio[key]
    if (!item || !item.path || (fs && !fileExists(fs, item.path))) {
      delete audio[key]
      audioChanged = true
      continue
    }
    const storedSize = Number(item.size) || 0
    const actualSize = fs ? fileSize(fs, item.path) : null
    const size = actualSize === null ? storedSize : actualSize
    if (Number(item.size) !== size) {
      item.size = size
      audioChanged = true
    }
    audioSize += size
    audioCount++
  }
  if (audioChanged) persistAudio()
  const size = resourceSize + audioSize
  return {
    size,
    count: resourceCount + audioCount,
    sizeText: formatSize(size),
    audioSize,
    audioCount,
    audioSizeText: formatSize(audioSize),
    resourceSize,
    resourceCount,
    resourceSizeText: formatSize(resourceSize)
  }
}

export function clearResourceCache() {
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  if (audioPersistTimer) {
    clearTimeout(audioPersistTimer)
    audioPersistTimer = null
  }
  cache = { lyric: {}, pic: {}, url: {} }
  const fs = fileSystem()
  const dir = audioDir()
  if (fs && dir) {
    const data = loadAudio()
    const keys = Object.keys(data)
    for (let i = 0; i < keys.length; i++) {
      const item = data[keys[i]]
      if (item && item.path) removeFile(fs, item.path)
    }
    try {
      fs.rmdirSync(dir, true)
    } catch (e) {
    }
  }
  audioCache = {}
  try {
    uni.removeStorageSync(CACHE_KEY)
  } catch (e) {
  }
  try {
    uni.removeStorageSync(AUDIO_KEY)
  } catch (e) {
  }
}
