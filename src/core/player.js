import { createCancelToken, cancelFetchToken } from '../common/cancelToken.js'
import { store, saveStore, setQuality as saveQuality, addToDefaultList, findSongIndex, dedupeSongs } from '../store/index.js'
import { getSongUrl, prefetchSongUrl, getLyric, getPic, markSourceSuspect, clearSourceSuspect, invalidateLateUrls, blockSourceForSong } from '../api/index.js'
import { parseLrc, mergeTranslation, findLyricIndex } from '../common/lyric.js'
import { urlHost } from '../common/format.js'
import {
  getCachedUrl,
  getCachedUrlSource,
  setCachedUrl,
  removeCachedUrl,
  getCachedAudio,
  cacheAudio,
  removeCachedAudio,
  getCachedLyric,
  setCachedLyric,
  getCachedPic,
  setCachedPic
} from '../common/cache.js'

let audio = null
let isBackgroundAudio = false
let playToken = 0
let seeking = false
let hasSrc = false
let playingFromCache = false
let loadTimeout = null
let sleepTimeout = null
let cacheTimer = null
// 每首歌因播放失败（通常是缓存的播放地址过期）允许自动重试一次
let errorRetried = false
// 取流失败换下一批候选的重试次数（与音频播放失败标记分开，避免坏地址重试耗尽取流换源机会）
let fetchRetryCount = 0
// 播放卡住时也允许自动检测并重试一次
let stallRetried = false
// 音源只返回试听片段时自动换源一次
let previewRetried = false
// 播放失败重试时临时降一档音质（320k 的地址打不开时，128k 往往还能播）
let pendingRetryQuality = ''
let currentPlayQuality = ''
let pendingAudioCache = null
let lastSrc = ''
let lastUrlKey = ''
// 同一首歌的同类型诊断只提示一次，避免反复打扰
let diagnosticKey = ''
// 连续自动跳过不可播歌曲的计数：歌曲正常出声或用户手动切歌后清零，防止坏队列无限空转
let consecutiveFailSkips = 0
const MAX_AUTO_SKIP = 6
// 本地文件播放失败过的歌曲不再尝试本地播放，避免反复下载
const localFailKeys = {}
// 设备不支持播放本地文件时，本次运行不再走本地缓存
let localPlaybackSupported = true
let localPlayFailCount = 0
// 提前在当前歌曲播放期间取好下一首地址，播完可直接切换（锁屏/后台时也能立即拉起下一首）
const PREFETCH_DELAY = 2500
let prefetchTimer = null
// 随机模式下预取时选定的下一首，切歌时沿用同一首以命中预取缓存
let plannedNext = null

function clearLoadTimeout() {
  if (loadTimeout) {
    clearTimeout(loadTimeout)
    loadTimeout = null
  }
}

function isNetworkUrl(url) {
  return /^https?:/i.test(String(url || ''))
}

// 播放卡住时探测地址在当前 App 网络环境下是否可访问，
// 用来区分“音源地址不通”和“播放器自身不响应”
function probePlayUrl(url) {
  return new Promise(resolve => {
    if (!isNetworkUrl(url)) {
      resolve({ ok: false, kind: 'local', detail: '本地文件' })
      return
    }
    uni.request({
      url: url,
      method: 'HEAD',
      timeout: 8000,
      success(res) {
        const code = Number(res.statusCode) || 0
        if (code >= 200 && code < 400) {
          resolve({ ok: true, kind: 'reachable', detail: 'HTTP ' + code })
          return
        }
        // 403/405/501 多为服务端限制 HEAD，无法据此判断地址不可用
        const unclear = code === 403 || code === 405 || code === 501
        resolve({ ok: false, kind: unclear ? 'unclear' : 'badStatus', detail: 'HTTP ' + code })
      },
      fail(err) {
        resolve({ ok: false, kind: 'unreachable', detail: err && err.errMsg ? err.errMsg : '请求失败' })
      }
    })
  })
}

function showDiagnostic(song, title, detail) {
  const key = title + '|' + songCacheKey(song)
  if (diagnosticKey === key) return
  diagnosticKey = key
  const provider = store.lastUrlSource && store.lastUrlSource !== store.apiSource ? '，地址源：' + store.lastUrlSource : ''
  console.log('[player] ' + title + '：' + String(detail || '').replace(/\n/g, '，') + provider)
  uni.showToast({
    title: title + '，可尝试切换音质或更新音源',
    icon: 'none',
    duration: 3000
  })
}

// 播放失败时优先自动顺延下一首；只有整列不可播或超过连续上限才停下提示，不再弹阻塞式对话框
function skipBrokenTrack(song, reason, token) {
  if (token !== playToken) return
  clearLoadTimeout()
  cancelPrefetch()
  hasSrc = false
  pendingAudioCache = null
  pauseAudio()
  store.loading = false
  store.playing = false
  const len = store.playlist.length
  if (len <= 1 || consecutiveFailSkips >= MAX_AUTO_SKIP) {
    store.statusText = reason + '（当前歌曲暂不可播，可切换音质或到设置更新音源）'
    showDiagnostic(song, '播放失败', reason)
    return
  }
  consecutiveFailSkips++
  const nextIndex = (Math.max(0, store.currentIndex) + 1) % len
  store.statusText = '当前歌曲不可用，正在自动切下一首（连续跳过 ' + consecutiveFailSkips + '/' + MAX_AUTO_SKIP + '）…'
  console.log('[player] 当前歌曲不可播，自动切下一首 #' + (nextIndex + 1) + '：' + reason)
  playAt(nextIndex, false, false)
}

// 播放停滞/超时后的统一处理：本地文件问题改走在线播放；
// 在线地址先探测再清理缓存重试一次，仍失败自动顺延下一首
async function handleStall(kind, token) {
  if (token !== playToken) return
  const song = store.current
  if (!song) return
  console.log('[player] ' + (kind === 'buffer' ? '缓冲停滞' : '播放无响应') + '：' + songLabel(song) + '，地址=' + urlHost(lastSrc))
  if (playingFromCache) {
    playingFromCache = false
    localPlayFailCount++
    if (localPlayFailCount >= 2) localPlaybackSupported = false
    localFailKeys[cacheFailKey(song)] = true
    removeCachedAudio(song, currentPlayQuality)
    console.log('[player] 本地缓存卡住，删除缓存后改用在线播放：' + songLabel(song))
    store.statusText = '本地缓存异常，正在改用在线播放…'
    playAt(store.currentIndex, true)
    return
  }
  store.statusText = '播放卡住，正在检测音源…'
  const probe = await probePlayUrl(lastSrc)
  if (token !== playToken) return
  console.log('[player] 音源地址探测：' + probe.detail + '（' + probe.kind + '）')
  if (!stallRetried) {
    stallRetried = true
    // 地址明确不可用时，把当前音源标记为可疑，重试时优先换备用音源
    if (!probe.ok && probe.kind !== 'unclear') markUrlProviderSuspect()
    removeSongUrlCaches(song)
    // 绕开播放器的本地缓存重试一次，排除缓存文件/缓存锁导致的无声卡死
    if (isBackgroundAudio && audio) {
      try {
        audio.cache = false
      } catch (e) {
      }
    }
    if (probe.ok) store.statusText = '网络较慢，正在重新加载…'
    else if (probe.kind === 'unclear') store.statusText = '音源响应异常（' + probe.detail + '），正在稍后重试…'
    else store.statusText = '音源地址不可用（' + probe.detail + '），正在尝试备用音源…'
    playAt(store.currentIndex, true)
    return
  }
  markUrlProviderSuspect()
  skipBrokenTrack(song, probe.ok ? '播放超时（网络缓冲异常）' : '音源地址不可用（' + probe.detail + '）', token)
}

// 音源只返回试听片段（时长明显短于歌曲信息）时，标记该音源并换源重试一次
function checkPreviewUrl() {
  if (!audio || !store.current) return
  const expected = Number(store.current.duration) || 0
  const actual = Number(audio.duration) || 0
  if (expected < 60 || actual <= 0) return
  if (actual >= expected * 0.6 || actual >= expected - 20) return
  if (previewRetried) return
  const song = store.current
  previewRetried = true
  console.log('[player] 仅返回试听片段（' + Math.round(actual) + 's/' + Math.round(expected) + 's），音源=' + (store.lastUrlSource || store.apiSource) + '，已对该歌曲过滤并换源：' + songLabel(song))
  blockSourceForSong(store.lastUrlSource || store.apiSource, song)
  removeSongUrlCaches(song)
  removeCachedAudio(song, currentPlayQuality)
  store.statusText = '当前音源仅提供试听版本，正在更换音源…'
  playAt(store.currentIndex, true)
}

function safeOn(name, callback) {
  if (!audio) return
  const fn = audio[name]
  if (typeof fn === 'function') fn.call(audio, callback)
}

function stopAudio() {
  if (!audio) return
  try {
    audio.stop()
  } catch (e) {
  }
}

function pauseAudio() {
  if (!audio) return
  try {
    audio.pause()
  } catch (e) {
  }
}

function songLabel(song) {
  if (!song) return '未知歌曲'
  return (song.name || '未知歌曲') + ' - ' + (song.singer || '未知歌手') + ' [' + (song.source || 'unknown') + ']'
}

function urlCacheKey(song, quality) {
  return songCacheKey(song) + '|' + (quality || store.quality) + '|' + store.apiSource
}

// 只标记实际提供当前地址的音源，避免备用源给了坏地址却把主音源拉黑
function markUrlProviderSuspect() {
  if (!store.current) return
  markSourceSuspect(store.lastUrlSource || store.apiSource, store.current.source)
}

function removeSongUrlCaches(song) {
  if (!song) return
  removeCachedUrl(urlCacheKey(song, '320k'))
  removeCachedUrl(urlCacheKey(song, '128k'))
  invalidateLateUrls(song)
}

function clearPrefetchTimer() {
  if (prefetchTimer) {
    clearTimeout(prefetchTimer)
    prefetchTimer = null
  }
}

let activeFetchToken = null
let prefetchCancelToken = null

function cancelPrefetch() {
  clearPrefetchTimer()
  plannedNext = null
  if (prefetchCancelToken) {
    cancelFetchToken(prefetchCancelToken)
    prefetchCancelToken = null
  }
}

function schedulePrefetch(token) {
  clearPrefetchTimer()
  plannedNext = null
  if (store.playlist.length < 2) return
  if (store.playMode === 'single') return
  prefetchTimer = setTimeout(() => {
    prefetchTimer = null
    prefetchNext(token)
  }, PREFETCH_DELAY)
}

function prefetchNext(token) {
  if (token !== playToken) return
  if (store.playlist.length < 2) return
  if (store.playMode === 'single') return
  let index
  if (store.playMode === 'random') {
    index = Math.floor(Math.random() * store.playlist.length)
    if (index === store.currentIndex) index = (index + 1) % store.playlist.length
  } else {
    index = (store.currentIndex + 1) % store.playlist.length
  }
  const song = store.playlist[index]
  if (!song) return
  const quality = store.quality
  if (store.playMode === 'random') plannedNext = { token: token, index: index, key: songCacheKey(song) }
  const urlKey = urlCacheKey(song, quality)
  if (getCachedAudio(song, quality) || getCachedUrl(urlKey)) {
    console.log('[player] 下一首已有可用缓存：' + songLabel(song))
    return
  }
  console.log('[player] 预取下一首播放地址：' + songLabel(song))
  if (prefetchCancelToken) cancelFetchToken(prefetchCancelToken)
  prefetchCancelToken = createCancelToken()
  prefetchSongUrl(song, quality, prefetchCancelToken).then(info => {
    if (!info || !info.url) return
    setCachedUrl(urlKey, info.url, info.sourceId)
    console.log('[player] 下一首地址预取成功：' + songLabel(song) + '，音源=' + (info.sourceId || store.apiSource))
  }).catch(e => {
    if (e && e.cancelled) return
    console.log('[player] 下一首地址预取失败：' + songLabel(song) + '，' + (e && e.message ? e.message : '未知错误'))
  })
}

export function initPlayer() {
  if (audio) return
  // #ifdef APP
  // App 端使用背景音频管理器：应用退到后台仍可继续播放，并在通知栏/锁屏提供播放控制
  try {
    if (typeof uni.getBackgroundAudioManager === 'function') {
      audio = uni.getBackgroundAudioManager()
      isBackgroundAudio = true
      try {
        audio.cache = true
      } catch (e) {
      }
    }
  } catch (e) {
    audio = null
    isBackgroundAudio = false
  }
  // #endif
  if (!audio) {
    try {
      audio = uni.createInnerAudioContext()
    } catch (e) {
      console.log('create audio failed', e)
      return
    }
    audio.autoplay = false
    audio.loop = false
  }

  safeOn('onPlay', () => {
    clearLoadTimeout()
    store.playing = true
    store.loading = false
    consecutiveFailSkips = 0
    store.statusText = ''
    // 真正开播说明地址可用，解除该音源在该平台的可疑标记
    if (store.current) clearSourceSuspect(store.lastUrlSource, store.current.source)
    if (pendingAudioCache && pendingAudioCache.token === playToken) {
      const item = pendingAudioCache
      pendingAudioCache = null
      if (!playingFromCache) {
        if (item.urlKey) setCachedUrl(item.urlKey, item.url, item.source)
        scheduleAudioCache(item.song, item.url, item.token, item.quality)
      }
    }
    // 卡住重试时临时关闭的播放器缓存，播放成功后恢复，供下一首使用
    if (isBackgroundAudio && audio) {
      try {
        audio.cache = true
      } catch (e) {
      }
    }
    console.log('[player] 开始播放：' + songLabel(store.current))
  })
  safeOn('onPause', () => {
    store.playing = false
  })
  safeOn('onStop', () => {
    store.playing = false
  })
  safeOn('onCanplay', () => {
    clearLoadTimeout()
    store.loading = false
    checkPreviewUrl()
  })
  safeOn('onWaiting', () => {
    store.loading = true
    clearLoadTimeout()
    const token = playToken
    loadTimeout = setTimeout(() => {
      loadTimeout = null
      if (token !== playToken) return
      if (!store.loading) return
      // 已经播过一段的卡顿只提示，不自动重来；从没出声的卡住才进入检测重试
      const played = audio && Number(audio.currentTime) > 1
      if (played) {
        store.loading = false
        store.statusText = '网络缓冲超时，请重试'
        return
      }
      hasSrc = false
      pauseAudio()
      store.loading = false
      store.playing = false
      console.log('[player] 缓冲超时（未出声）：' + songLabel(store.current))
      handleStall('buffer', token)
    }, 12000)
  })
  safeOn('onEnded', () => {
    handleEnded()
  })
  // 通知栏/锁屏的上一曲、下一曲
  safeOn('onPrev', () => {
    playPrev()
  })
  safeOn('onNext', () => {
    playNext()
  })
  safeOn('onError', (err) => {
    // 切歌时会被主动 stop 掉旧音频，旧音频残留的 error 不应影响新歌
    if (!hasSrc) {
      console.log('[player] 忽略切歌过程中的旧音频错误：' + (err && err.errMsg ? err.errMsg : '未知错误'))
      return
    }
    const code = err && err.errCode != null ? String(err.errCode) : ''
    const message = err && err.errMsg ? err.errMsg : '未知错误'
    clearLoadTimeout()
    hasSrc = false
    store.loading = false
    store.playing = false
    pauseAudio()
    if (playingFromCache && store.current) {
      // 本地文件损坏或设备不支持本地播放，删除缓存后改走在线播放
      const song = store.current
      playingFromCache = false
      localPlayFailCount++
      if (localPlayFailCount >= 2) localPlaybackSupported = false
      localFailKeys[cacheFailKey(song)] = true
      console.log('[player] 本地缓存播放失败（' + message + '），删除缓存后改用在线播放：' + songLabel(song))
      removeCachedAudio(song, currentPlayQuality)
      playAt(store.currentIndex, true)
      return
    }
    if (!errorRetried && store.current) {
      // 缓存的地址可能过期或鉴权失效：只标记实际提供该地址的音源，并降一档音质重新取流一次
      errorRetried = true
      markUrlProviderSuspect()
      if (store.quality === '320k') pendingRetryQuality = '128k'
      console.log('[player] 播放失败（errCode=' + (code || '无') + '，' + message + '），' + (pendingRetryQuality ? '改用 ' + pendingRetryQuality + ' 音质重试' : '清除缓存地址后重试') + '：' + songLabel(store.current))
      removeSongUrlCaches(store.current)
      playAt(store.currentIndex, true)
      return
    }
    console.log('[player] 播放失败：' + songLabel(store.current) + '，errCode=' + (code || '无') + '，原因：' + message)
    if (store.current) markUrlProviderSuspect()
    if (store.current) {
      skipBrokenTrack(store.current, code ? '播放失败(' + code + ')：' + message : '播放失败：' + message, playToken)
    }
  })
  safeOn('onTimeUpdate', () => {
    if (!audio || seeking) return
    const time = Number(audio.currentTime) || 0
    if (time > 0 && time < 3) checkPreviewUrl()
    if (time > 0) {
      // 进度在推进说明音频已正常播放，清掉缓冲超时类提示，避免残留到其他页面
      if (store.loading) {
        clearLoadTimeout()
        store.loading = false
      }
      if (store.statusText.indexOf('网络缓冲超时') === 0 || store.statusText.indexOf('播放超时') === 0) {
        store.statusText = ''
      }
      updateLyricIndex(time)
    }
    // 进度按整秒刷新，界面只按秒展示，减少高频响应式更新带来的掉帧
    const shown = Math.round(time)
    if (shown !== store.progress) store.progress = shown
    const duration = Number(audio.duration)
    if (duration > 0 && duration !== store.duration) store.duration = duration
  })
}

function updateLyricIndex(time) {
  const index = findLyricIndex(store.lyricLines, time)
  if (index !== store.lyricIndex) store.lyricIndex = index
}

function updateMediaMeta(song) {
  if (!audio || !isBackgroundAudio || !song) return
  try {
    audio.title = song.name || 'StarMus'
    audio.singer = song.singer || ''
    audio.epname = song.album || ''
    audio.coverImgUrl = store.picUrl || song.pic || ''
  } catch (e) {
  }
}

function songCacheKey(song) {
  if (!song) return ''
  return (song.source || '') + '_' + (song.id || '')
}

function cacheFailKey(song) {
  return songCacheKey(song) + '|' + store.quality
}

function unpackLyric(text) {
  if (!text) return { lrc: '', trans: '' }
  if (text.charAt(0) === '{') {
    try {
      const data = JSON.parse(text)
      return { lrc: data.lrc || '', trans: data.trans || '' }
    } catch (e) {
    }
  }
  return { lrc: text, trans: '' }
}

async function loadLyricFor(song, token) {
  try {
    const key = songCacheKey(song)
    let data = unpackLyric(getCachedLyric(key))
    if (!data.lrc) {
      data = await getLyric(song)
      if (data.lrc || data.trans) setCachedLyric(key, JSON.stringify(data))
    }
    if (token !== playToken) return
    store.lyricLines = mergeTranslation(parseLrc(data.lrc), data.trans)
    store.lyricIndex = -1
  } catch (e) {
    if (token !== playToken) return
    store.lyricLines = []
  }
}

async function loadPicFor(song, token) {
  try {
    const key = songCacheKey(song)
    const cached = getCachedPic(key)
    const pic = cached || await getPic(song)
    if (!cached && pic) setCachedPic(key, pic)
    if (token !== playToken) return
    if (pic) {
      store.picUrl = pic
      song.pic = pic
      if (isBackgroundAudio && audio) {
        try {
          audio.coverImgUrl = pic
        } catch (e) {
        }
      }
      saveStore()
    }
  } catch (e) {
    // 封面失败不影响播放
  }
}

function resetPlayState() {
  if (activeFetchToken) {
    cancelFetchToken(activeFetchToken)
    activeFetchToken = null
  }
  cancelPrefetch()
  hasSrc = false
  playingFromCache = false
  lastSrc = ''
  lastUrlKey = ''
  stallRetried = false
  errorRetried = false
  fetchRetryCount = 0
  pendingRetryQuality = ''
  store.playing = false
  store.loading = false
  store.progress = 0
  store.duration = 0
  store.lyricLines = []
  store.lyricIndex = -1
  store.picUrl = ''
  store.current = null
  store.currentIndex = -1
  store.statusText = ''
}

// 先让网络播放稳定下来，再后台下载到本地缓存，避免与播放抢带宽
function scheduleAudioCache(song, url, token, quality) {
  if (!localPlaybackSupported || !store.autoCache || localFailKeys[cacheFailKey(song)]) return
  if (cacheTimer) {
    clearTimeout(cacheTimer)
    cacheTimer = null
  }
  cacheTimer = setTimeout(() => {
    cacheTimer = null
    if (token !== playToken) return
    cacheAudio(song, url, quality).then(path => {
      if (path) console.log('[player] 已缓存到本地：' + songLabel(song))
    })
  }, 2000)
}

export async function playAt(index, isRetry, keepAlive) {
  if (!store.playlist.length) return
  if (index < 0 || index >= store.playlist.length) return
  const song = store.playlist[index]
  const token = ++playToken
  const retryQuality = pendingRetryQuality
  currentPlayQuality = retryQuality || store.quality
  pendingRetryQuality = ''
  if (!isRetry) {
    errorRetried = false
    fetchRetryCount = 0
    stallRetried = false
    previewRetried = false
  }
  lastSrc = ''
  lastUrlKey = ''
  store.lastUrlSource = ''
  pendingAudioCache = null
  cancelPrefetch()
  if (activeFetchToken) cancelFetchToken(activeFetchToken)
  activeFetchToken = createCancelToken()
  const myFetchToken = activeFetchToken
  if (cacheTimer) {
    clearTimeout(cacheTimer)
    cacheTimer = null
  }

  // 先让旧音频失效，避免切歌残留的错误事件被当成新歌失败触发重试
  hasSrc = false
  playingFromCache = false
  // 手动切歌也用 pause 而不是 stop：后台播放器 stop 会回收播放服务，紧接着设 src + play 容易丢指令
  if (!keepAlive) pauseAudio()
  clearLoadTimeout()

  // 先同步解析可直接播放的地址（本地缓存优先，其次地址缓存），命中时无需等待网络
  let fromCache = false
  let urlKey = ''
  let src = ''
  if (localPlaybackSupported) {
    src = getCachedAudio(song, currentPlayQuality)
    fromCache = !!src
  }
  if (fromCache) {
    console.log('[player] 命中本地歌曲缓存')
  } else {
    urlKey = urlCacheKey(song, retryQuality)
    src = getCachedUrl(urlKey)
    if (src) {
      store.lastUrlSource = getCachedUrlSource(urlKey) || store.apiSource
      console.log('[player] 命中播放地址缓存')
    }
  }

  store.currentIndex = index
  store.current = song
  store.loading = true
  store.playing = false
  store.progress = 0
  store.duration = song.duration || 0
  store.lyricLines = []
  store.lyricIndex = -1
  store.picUrl = song.pic || ''
  store.statusText = retryQuality ? '正在获取播放地址（' + retryQuality + '）…' : '正在获取播放地址…'
  saveStore()
  console.log('[player] 切换歌曲 #' + (index + 1) + '：' + songLabel(song))

  try {
    if (!src) src = await getSongUrl(song, retryQuality || store.quality, myFetchToken)
    if (!src) throw new Error('没有获取到播放地址')
    if (token !== playToken) return
    if (!audio) throw new Error('播放器初始化失败')
    playingFromCache = fromCache
    lastSrc = src
    lastUrlKey = urlKey
    updateMediaMeta(song)
    audio.src = src
    hasSrc = true
    if (!fromCache) pendingAudioCache = { song, url: src, urlKey, source: store.lastUrlSource, quality: currentPlayQuality, token }
    audio.play()
    clearLoadTimeout()
    loadTimeout = setTimeout(() => {
      loadTimeout = null
      if (token !== playToken) return
      if (!store.loading) return
      // 已经出声的不做自动重来，只交给缓冲提示
      const played = audio && Number(audio.currentTime) > 1
      if (played) {
        store.loading = false
        return
      }
      hasSrc = false
      pauseAudio()
      store.loading = false
      store.playing = false
      console.log('[player] 播放超时（未出声）：' + songLabel(store.current) + '，地址=' + urlHost(src))
      handleStall('load', token)
    }, 15000)
    store.statusText = ''
    schedulePrefetch(token)
    loadLyricFor(song, token)
    if (!store.picUrl) loadPicFor(song, token)
  } catch (e) {
    if (token !== playToken || (e && e.cancelled)) return
    const message = e && e.message ? e.message : '未知错误'
    console.log('[player] 获取播放地址失败：' + songLabel(song) + '，原因：' + message)
    clearLoadTimeout()
    hasSrc = false
    pendingAudioCache = null
    pauseAudio()
    store.loading = false
    store.playing = false
    if (fetchRetryCount < 2 && store.apiSource) {
      fetchRetryCount++
      pendingRetryQuality = currentPlayQuality === '320k' ? '128k' : currentPlayQuality
      removeSongUrlCaches(song)
      // 本轮失败脚本已记入短期记忆，下次会自动换用尚未尝试过的下一批音源
      store.statusText = '正在更换下一批候选音源重试…'
      playAt(index, true, keepAlive)
      return
    }
    skipBrokenTrack(song, '获取播放地址失败', token)
  }
}

export function addAndPlay(song) {
  if (!song) return
  const index = findSongIndex(store.playlist, song)
  if (index > -1) {
    playAt(index)
    return
  }
  store.playlist.push(song)
  saveStore()
  playAt(store.playlist.length - 1)
}

// 单曲播放：加入默认列表并立即播放（不替换当前播放队列）
export function playSongToDefault(song) {
  if (!song) return
  addToDefaultList(song)
  addAndPlay(song)
}

export function playAll(list) {
  if (!list || !list.length) return
  store.playlist = dedupeSongs(list)
  saveStore()
  playAt(0)
}

export function playListAt(list, index) {
  if (!list || !list.length) return
  const songs = dedupeSongs(list)
  const target = list[index]
  store.playlist = songs
  saveStore()
  const playIndex = findSongIndex(songs, target)
  playAt(playIndex < 0 ? 0 : playIndex)
}

export function playLater(song) {
  if (!song) return
  if (!store.playlist.length || store.currentIndex < 0) {
    addAndPlay(song)
    return
  }
  const index = findSongIndex(store.playlist, song)
  if (index > -1) {
    if (index === store.currentIndex) return
    const songs = store.playlist.slice()
    const existing = songs.splice(index, 1)[0]
    let target = store.currentIndex + 1
    if (index < store.currentIndex) target--
    songs.splice(target, 0, existing)
    store.playlist = songs
    if (index < store.currentIndex) store.currentIndex--
    saveStore()
    return
  }
  store.playlist.splice(store.currentIndex + 1, 0, song)
  saveStore()
}

export function setSleepTimer(minutes) {
  if (sleepTimeout) {
    clearTimeout(sleepTimeout)
    sleepTimeout = null
  }
  store.sleepTimerMinutes = Number(minutes) || 0
  if (store.sleepTimerMinutes <= 0) return
  sleepTimeout = setTimeout(() => {
    sleepTimeout = null
    store.sleepTimerMinutes = 0
    if (audio && store.playing) audio.pause()
  }, store.sleepTimerMinutes * 60 * 1000)
}

export function togglePlay() {
  if (!store.current || !hasSrc) {
    consecutiveFailSkips = 0
    if (store.currentIndex >= 0 && store.currentIndex < store.playlist.length) playAt(store.currentIndex)
    else if (store.playlist.length) playAt(0)
    return
  }
  if (!audio) return
  if (store.playing) {
    audio.pause()
  } else {
    audio.play()
  }
}

function advanceNext(keepAlive) {
  if (!store.playlist.length) return
  if (store.playMode === 'random') {
    let index = -1
    if (plannedNext && plannedNext.token === playToken && plannedNext.index >= 0 && plannedNext.index < store.playlist.length) {
      const planned = store.playlist[plannedNext.index]
      if (planned && songCacheKey(planned) === plannedNext.key) index = plannedNext.index
    }
    if (index < 0) index = Math.floor(Math.random() * store.playlist.length)
    if (index === store.currentIndex && store.playlist.length > 1) index = (index + 1) % store.playlist.length
    playAt(index, false, keepAlive)
    return
  }
  playAt((Math.max(0, store.currentIndex) + 1) % store.playlist.length, false, keepAlive)
}

export function playNext() {
  consecutiveFailSkips = 0
  advanceNext(false)
}

export function playPrev() {
  if (!store.playlist.length) return
  consecutiveFailSkips = 0
  if (audio && hasSrc && Number(audio.currentTime) > 3) {
    audio.seek(0)
    store.progress = 0
    return
  }
  if (store.playMode === 'random') {
    let index = Math.floor(Math.random() * store.playlist.length)
    if (index === store.currentIndex && store.playlist.length > 1) index = (index + 1) % store.playlist.length
    playAt(index)
    return
  }
  const index = store.currentIndex - 1
  playAt(index < 0 ? store.playlist.length - 1 : index)
}

function handleEnded() {
  if (!store.playlist.length) return
  if (store.playMode === 'single') {
    // 自然播完后 seek(0)+play() 在后台/锁屏下可能无法重新拉起播放，改为重新加载当前歌曲
    playAt(store.currentIndex, false, true)
    return
  }
  advanceNext(true)
}

export function onSeeking() {
  seeking = true
}

export function onSeekEnd(value) {
  seeking = false
  const time = Number(value) || 0
  store.progress = time
  if (audio) audio.seek(time)
}

function applyPlayMode(mode) {
  store.playMode = mode
  saveStore()
  if (store.current) schedulePrefetch(playToken)
}

export function togglePlayMode() {
  if (store.playMode === 'loop') applyPlayMode('single')
  else if (store.playMode === 'single') applyPlayMode('random')
  else applyPlayMode('loop')
}

export function setPlayMode(mode) {
  if (mode !== 'loop' && mode !== 'single' && mode !== 'random') return
  applyPlayMode(mode)
}

export function setQuality(quality) {
  if (quality !== '128k' && quality !== '320k') return
  if (store.quality === quality) return
  saveQuality(quality)
  if (store.current) playAt(store.currentIndex)
}

export function removeAt(index) {
  if (index < 0 || index >= store.playlist.length) return
  const wasCurrent = index === store.currentIndex
  store.playlist.splice(index, 1)
  if (!store.playlist.length) {
    if (audio) audio.stop()
    resetPlayState()
  } else if (wasCurrent) {
    playAt(index < store.playlist.length ? index : 0)
  } else if (index < store.currentIndex) {
    store.currentIndex = store.currentIndex - 1
  }
  saveStore()
}

export function clearPlaylist() {
  if (audio) audio.stop()
  store.playlist = []
  resetPlayState()
  saveStore()
}

export function moveQueue(from, to) {
  const list = store.playlist
  if (from < 0 || from >= list.length) return false
  const target = Math.max(0, Math.min(list.length - 1, to))
  if (from === target) return false
  const current = store.currentIndex
  const songs = list.slice()
  const item = songs.splice(from, 1)[0]
  songs.splice(target, 0, item)
  store.playlist = songs
  if (current === from) store.currentIndex = target
  else if (from < current && target >= current) store.currentIndex = current - 1
  else if (from > current && target <= current) store.currentIndex = current + 1
  saveStore()
  return true
}
