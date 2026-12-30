import * as kw from './kw.js'
import * as kg from './kg.js'
import * as tx from './tx.js'
import * as wy from './wy.js'
import * as mg from './mg.js'
import { SOURCE_IDS, sourceName } from '../common/sources.js'
import { urlHost } from '../common/format.js'
import { store, getSourceMeta } from '../store/index.js'
import { getCustomMusicUrlBySource, isSourceRestrictedError, supportsSongSource, getScriptByteSize } from './customSource.js'
import { isCancelTokenCancelled, onCancelToken } from '../common/cancelToken.js'

// 滚动并发候选池：适度并发避免脚本内部后端竞速叠加打爆代理，剩余源由下一轮继续
const MAX_PLAY_CANDIDATES = 16
const PLAY_CONCURRENCY = 3
const PREFETCH_MAX_CANDIDATES = 3
const PREFETCH_CONCURRENCY = 1
const PLAY_FETCH_BUDGET = 25000
const PREFETCH_FETCH_BUDGET = 8000
// 需覆盖脚本冷启动初始化 + 单源取流（自定义源内部上限 8~9 秒），避免初始化未完成就被判超时
const CANDIDATE_FETCH_TIMEOUT = 15000
const URL_PROBE_TIMEOUT = 2500
// 首个有效地址给出的短暂择优窗口，让高优先级候选有机会胜出
const URL_STABILITY_DELAY = 300
// 同一首歌（同一音质）失败过的脚本短期记忆，重试时跳过它们换下一批源
const SONG_SCRIPT_FAIL_TTL = 10 * 60 * 1000
// 播放失败过的音源（脚本+平台）短时间内标记为可疑，下次让备用音源先上
const SUSPECT_TTL = 5 * 60 * 1000
// 对冲取流已有赢家后，其他仍在途候选迟到返回的有效地址暂存给下次重试
const LATE_URL_TTL = 3 * 60 * 1000
const SOURCE_HEALTH_KEY = 'starmus_source_health_v1'
const SOURCE_BLOCK_KEY = 'starmus_source_song_blocks_v1'
const SOURCE_BLOCK_TTL = 24 * 60 * 60 * 1000
const MAX_SOURCE_BLOCKS = 500
// 自动优选白名单：每个平台独立维护，播放出声自动入白并轮转，坏地址/连续失败自动剔除
const SOURCE_WHITELIST_KEY = 'starmus_source_whitelist_v1'
const WHITELIST_MAX_SIZE = 6
const WHITELIST_FETCH_FAIL_EVICT = 3
const whitelistByPlatform = {}
let whitelistLoaded = false
let whitelistTimer = null
let songScriptFails = {}
const suspectSources = {}
const lateUrls = {}
const sourceBlocks = {}
let sourceBlocksLoaded = false
// 每个“音源+平台”的近期表现：取流失败与播放失败分开统计
const sourceHealth = {}
let sourceHealthLoaded = false
// 同一首歌同一音质同一时间只发起一次取流
const inflightUrlFetches = {}
const MODULES = { kw: kw, kg: kg, tx: tx, wy: wy, mg: mg }
// 聚合搜索时单个音源最多等待 8 秒，避免某一个慢源拖住整体结果
const AGGREGATE_TIMEOUT = 8000

function blockedSourceKey(id, song) {
  const songId = song && (song.id || song.songmid)
  if (!id || !song || !songId) return ''
  return id + '|' + (song.source || '') + '|' + songId
}

function loadSourceBlocks() {
  if (sourceBlocksLoaded) return
  sourceBlocksLoaded = true
  try {
    const raw = uni.getStorageSync(SOURCE_BLOCK_KEY)
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return
    const keys = Object.keys(data)
    for (let i = 0; i < keys.length; i++) {
      const ts = Number(data[keys[i]]) || 0
      if (ts > Date.now() - SOURCE_BLOCK_TTL) sourceBlocks[keys[i]] = ts
    }
  } catch (e) {
  }
}

let sourceBlocksTimer = null
let sourceHealthTimer = null

function persistSourceBlocks() {
  if (sourceBlocksTimer) return
  sourceBlocksTimer = setTimeout(() => {
    sourceBlocksTimer = null
    try {
      uni.setStorageSync(SOURCE_BLOCK_KEY, JSON.stringify(sourceBlocks))
    } catch (e) {
    }
  }, 300)
}

export function blockSourceForSong(id, song) {
  const key = blockedSourceKey(id, song)
  if (!key) return
  loadSourceBlocks()
  sourceBlocks[key] = Date.now()
  const keys = Object.keys(sourceBlocks).sort((a, b) => sourceBlocks[a] - sourceBlocks[b])
  while (keys.length > MAX_SOURCE_BLOCKS) delete sourceBlocks[keys.shift()]
  persistSourceBlocks()
}

export function clearSourceBlocks(id) {
  loadSourceBlocks()
  const keys = Object.keys(sourceBlocks)
  for (let i = 0; i < keys.length; i++) {
    if (!id || keys[i].indexOf(id + '|') === 0) delete sourceBlocks[keys[i]]
  }
  songScriptFails = {}
  persistSourceBlocks()
}

function isSourceBlocked(id, song) {
  const key = blockedSourceKey(id, song)
  if (!key) return false
  loadSourceBlocks()
  const ts = Number(sourceBlocks[key]) || 0
  if (!ts) return false
  if (Date.now() - ts <= SOURCE_BLOCK_TTL) return true
  delete sourceBlocks[key]
  persistSourceBlocks()
  return false
}

function loadWhitelist() {
  if (whitelistLoaded) return
  whitelistLoaded = true
  try {
    const raw = uni.getStorageSync(SOURCE_WHITELIST_KEY)
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return
    for (let i = 0; i < SOURCE_IDS.length; i++) {
      const platform = SOURCE_IDS[i]
      const item = data[platform]
      if (!item || !Array.isArray(item.ids)) continue
      whitelistByPlatform[platform] = {
        ids: item.ids.filter(id => typeof id === 'string' && !!id).slice(0, WHITELIST_MAX_SIZE),
        cursor: Number(item.cursor) || 0
      }
    }
  } catch (e) {}
}

function persistWhitelist() {
  if (whitelistTimer) return
  whitelistTimer = setTimeout(() => {
    whitelistTimer = null
    try { uni.setStorageSync(SOURCE_WHITELIST_KEY, JSON.stringify(whitelistByPlatform)) } catch (e) {}
  }, 300)
}

function getWhitelistEntry(platform) {
  loadWhitelist()
  if (!whitelistByPlatform[platform]) whitelistByPlatform[platform] = { ids: [], cursor: 0 }
  return whitelistByPlatform[platform]
}

function promoteSourceToWhitelist(id, platform) {
  if (!id || SOURCE_IDS.indexOf(platform) < 0) return
  const entry = getWhitelistEntry(platform)
  const existing = entry.ids.indexOf(id)
  if (existing === 0) return
  if (existing > -1) entry.ids.splice(existing, 1)
  entry.ids.unshift(id)
  if (entry.ids.length > WHITELIST_MAX_SIZE) entry.ids.length = WHITELIST_MAX_SIZE
  if (entry.cursor >= entry.ids.length) entry.cursor = 0
  persistWhitelist()
}

function removeFromWhitelist(id, platform) {
  if (!id || !platform) return
  const entry = getWhitelistEntry(platform)
  const index = entry.ids.indexOf(id)
  if (index < 0) return
  entry.ids.splice(index, 1)
  if (!entry.ids.length) entry.cursor = 0
  else entry.cursor = entry.cursor % entry.ids.length
  persistWhitelist()
}

// 给设置页展示当前白名单（id + 名称）
export function getSourceWhitelist(platform) {
  loadWhitelist()
  const platforms = platform ? [platform] : SOURCE_IDS.slice()
  const result = {}
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i]
    const entry = whitelistByPlatform[p]
    const ids = entry ? entry.ids : []
    result[p] = ids.map(id => {
      const meta = getSourceMeta(id)
      return { id: id, name: (meta && meta.name) || id }
    })
  }
  return result
}

export function clearSourceWhitelist(platform) {
  loadWhitelist()
  if (platform) whitelistByPlatform[platform] = { ids: [], cursor: 0 }
  else {
    for (let i = 0; i < SOURCE_IDS.length; i++) delete whitelistByPlatform[SOURCE_IDS[i]]
  }
  persistWhitelist()
}

function settleWithin(fn, timeout) {
  return new Promise(resolve => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve({ ok: false, error: new Error('音源响应超时') })
    }, timeout)
    Promise.resolve()
      .then(fn)
      .then(value => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve({ ok: true, value: value })
      }, error => {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve({ ok: false, error: error })
      })
  })
}

function probeCandidateUrl(url) {
  return new Promise(resolve => {
    uni.request({
      url,
      method: 'HEAD',
      timeout: URL_PROBE_TIMEOUT,
      success(res) {
        const code = Number(res.statusCode) || 0
        if (code >= 200 && code < 400) {
          resolve({ usable: true, kind: 'reachable', detail: 'HTTP ' + code })
          return
        }
        // 部分 CDN 限制 HEAD，403/405/501 不能证明播放地址无效
        if (code === 403 || code === 405 || code === 501) {
          resolve({ usable: true, kind: 'unclear', detail: 'HTTP ' + code })
          return
        }
        resolve({ usable: false, kind: 'badStatus', detail: 'HTTP ' + code })
      },
      fail(err) {
        resolve({ usable: false, kind: 'unreachable', detail: err && err.errMsg ? err.errMsg : '请求失败' })
      }
    })
  })
}

function mergeUnique(lists, keyOf) {
  const result = []
  const seen = {}
  for (let i = 0; i < lists.length; i++) {
    const list = lists[i] || []
    for (let j = 0; j < list.length; j++) {
      const item = list[j]
      if (!item) continue
      const key = keyOf(item)
      if (seen[key]) continue
      seen[key] = true
      result.push(item)
    }
  }
  return result
}

function songMergeKey(song) {
  return (song.source || '') + '|' + song.id
}

function playlistMergeKey(item) {
  return item.source + '|' + item.id
}

function shortError(error) {
  return error && error.message ? error.message : '未知错误'
}

function healthKey(id, platform) {
  return id + '|' + (platform || '')
}

function loadSourceHealth() {
  if (sourceHealthLoaded) return
  sourceHealthLoaded = true
  try {
    const raw = uni.getStorageSync(SOURCE_HEALTH_KEY)
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!data || typeof data !== 'object') return
    const keys = Object.keys(data)
    for (let i = 0; i < keys.length; i++) {
      const item = data[keys[i]]
      if (!item || typeof item !== 'object') continue
      sourceHealth[keys[i]] = {
        fetchFailStreak: Number(item.fetchFailStreak) || 0,
        lastFetchMs: Number(item.lastFetchMs) || 0,
        playbackFailStreak: Number(item.playbackFailStreak) || 0,
        playbackWins: Number(item.playbackWins) || 0,
        lastPlaybackAt: Number(item.lastPlaybackAt) || 0
      }
    }
  } catch (e) {
  }
}

function persistSourceHealth() {
  if (sourceHealthTimer) return
  sourceHealthTimer = setTimeout(() => {
    sourceHealthTimer = null
    try {
      uni.setStorageSync(SOURCE_HEALTH_KEY, JSON.stringify(sourceHealth))
    } catch (e) {
    }
  }, 300)
}

// 只标记实际提供了坏地址的那条音源链路（音源+平台），主音源不该替备用源背锅
export function markSourceSuspect(sourceId, platform) {
  if (!sourceId) return
  loadSourceHealth()
  const key = healthKey(sourceId, platform)
  const item = sourceHealth[key] || {}
  item.playbackFailStreak = (Number(item.playbackFailStreak) || 0) + 1
  sourceHealth[key] = item
  suspectSources[key] = Date.now() + SUSPECT_TTL
  // 给出了无法播放的坏地址，立即移出白名单（后续重新播放成功会再次自动入白）
  removeFromWhitelist(sourceId, platform)
  persistSourceHealth()
}

// 只有真正播放出声才解除标记，并把该脚本加入该平台自动白名单
export function clearSourceSuspect(sourceId, platform) {
  if (!sourceId) return
  loadSourceHealth()
  const key = healthKey(sourceId, platform)
  const item = sourceHealth[key] || {}
  item.playbackFailStreak = 0
  item.fetchFailStreak = 0
  item.playbackWins = (Number(item.playbackWins) || 0) + 1
  item.lastPlaybackAt = Date.now()
  sourceHealth[key] = item
  delete suspectSources[key]
  promoteSourceToWhitelist(sourceId, platform)
  persistSourceHealth()
}

function isSourceSuspect(key) {
  const until = suspectSources[key]
  if (!until) return false
  if (Date.now() > until) {
    delete suspectSources[key]
    return false
  }
  return true
}

export async function searchSongs(keyword, source, page = 1, onPartial) {
  if (source !== 'all') {
    const mod = MODULES[source]
    if (!mod || !mod.searchSongs) throw new Error('不支持的音源')
    return mod.searchSongs(keyword, page)
  }

  const settled = await Promise.all(SOURCE_IDS.map(id => {
    const mod = MODULES[id]
    return settleWithin(() => mod.searchSongs(keyword, page), AGGREGATE_TIMEOUT).then(item => {
      if (item.ok && onPartial) onPartial(id, item.value || [])
      return item
    })
  }))

  let failed = 0
  const lists = []
  for (let i = 0; i < settled.length; i++) {
    const item = settled[i]
    if (!item.ok) {
      failed++
      continue
    }
    lists.push(item.value || [])
  }
  if (failed === SOURCE_IDS.length) throw new Error('聚合搜索失败，请检查网络')
  return mergeUnique(lists, songMergeKey)
}

function recordFetchSuccess(id, platform, ms) {
  loadSourceHealth()
  const key = healthKey(id, platform)
  const old = sourceHealth[key] || {}
  old.fetchFailStreak = 0
  old.lastFetchMs = Math.max(0, Math.round(ms))
  sourceHealth[key] = old
  persistSourceHealth()
}

function recordFetchFailure(id, platform) {
  loadSourceHealth()
  const key = healthKey(id, platform)
  const old = sourceHealth[key] || {}
  old.fetchFailStreak = (Number(old.fetchFailStreak) || 0) + 1
  sourceHealth[key] = old
  // 连续多首不同歌曲都取流失败（中途成功会自动清零）才判定源退化，移出白名单
  if (old.fetchFailStreak >= WHITELIST_FETCH_FAIL_EVICT) removeFromWhitelist(id, platform)
  persistSourceHealth()
}

function healthScore(id, platform) {
  const item = sourceHealth[healthKey(id, platform)] || {}
  return (Number(item.playbackFailStreak) || 0) * 100000000
    + (Number(item.fetchFailStreak) || 0) * 1000000
    + (Number(item.lastFetchMs) || 0) / 100
}

function hasPlaybackProof(id, platform) {
  const item = sourceHealth[healthKey(id, platform)]
  return !!(item && Number(item.playbackWins) > 0)
}

// 近期真正播放成功过、且没有连续失败记录的音源可以直接信任，跳过每首歌的 HEAD 探测
function isTrustedSource(id, platform) {
  loadSourceHealth()
  const key = healthKey(id, platform)
  if (isSourceSuspect(key)) return false
  const item = sourceHealth[key]
  if (!item || Number(item.playbackWins) <= 0) return false
  return Number(item.playbackFailStreak) <= 0 && Number(item.fetchFailStreak) < 2
}

// 越小越好：可疑源垫底；已验证能播放的源优先于从未测试过的源（旧公式中未测源 0 分反而排最前）
function candidateScore(id, platform) {
  const base = healthScore(id, platform)
  if (isSourceSuspect(healthKey(id, platform))) return 1000000000000 + base
  if (hasPlaybackProof(id, platform)) return base - 50000
  return base + 20000
}

function songFailScope(song, quality) {
  return (song && song.source || '') + '|' + (song && (song.id || song.songmid) || '') + '|' + (quality || '')
}

function markSongScriptFailed(id, song, quality) {
  if (!id || !song) return
  const key = songFailScope(song, quality)
  const bucket = songScriptFails[key] || {}
  bucket[id] = Date.now()
  songScriptFails[key] = bucket
  const allKeys = Object.keys(songScriptFails)
  if (allKeys.length > 200) {
    for (let i = 0; i < allKeys.length - 150; i++) delete songScriptFails[allKeys[i]]
  }
}

function isSongScriptFailed(id, song, quality) {
  const bucket = songScriptFails[songFailScope(song, quality)]
  if (!bucket || !bucket[id]) return false
  if (Date.now() - (Number(bucket[id]) || 0) > SONG_SCRIPT_FAIL_TTL) {
    delete bucket[id]
    return false
  }
  return true
}

// 候选池构建：排除长期版权拉黑、不支持当前平台的脚本、以及本首歌近期刚失败的脚本
function buildCandidateOrder(song, quality, maxCount, relaxShortFails, rotateWhitelist) {
  loadSourceHealth()
  const platform = song.source || ''
  const primary = store.apiSource

  // 白名单轮转首发：每次正式播放把游标往后移一位，分摊单一脚本压力并轮流检验白名单成员是否依然好用
  let wlFront = []
  if (platform && SOURCE_IDS.indexOf(platform) > -1) {
    const entry = getWhitelistEntry(platform)
    const total = entry.ids.length
    if (total) {
      const offset = entry.cursor % total
      if (rotateWhitelist) {
        entry.cursor = (offset + 1) % total
        persistWhitelist()
      }
      for (let i = 0; i < total; i++) {
        const id = entry.ids[(offset + i) % total]
        if (!id || !getSourceMeta(id) || wlFront.indexOf(id) > -1) continue
        if (isSourceBlocked(id, song) || !supportsSongSource(id, platform)) continue
        if (isSourceSuspect(healthKey(id, platform))) continue
        if (!relaxShortFails && isSongScriptFailed(id, song, quality)) continue
        wlFront.push(id)
      }
    }
  }

  const primaryValid = primary && !isSourceBlocked(primary, song)
    && (relaxShortFails || !isSongScriptFailed(primary, song, quality))
    && (relaxShortFails || !isSourceSuspect(healthKey(primary, platform)))
    && supportsSongSource(primary, platform)
  const rest = []
  for (let i = 0; i < store.sources.length; i++) {
    const id = store.sources[i].id
    if (!id || id === primary || rest.indexOf(id) > -1 || wlFront.indexOf(id) > -1) continue
    if (isSourceBlocked(id, song) || !supportsSongSource(id, platform)) continue
    if (!relaxShortFails && isSongScriptFailed(id, song, quality)) continue
    rest.push(id)
  }
  const sortScore = (id) => {
    let score = candidateScore(id, platform)
    // 超大混淆脚本编译执行会阻塞主线程，非用户手动指定时排到轻量脚本后面作兜底
    if (id !== primary && getScriptByteSize(id) > 400 * 1024) score += 200000
    return score
  }
  rest.sort((a, b) => sortScore(a) - sortScore(b))

  // 白名单优先在前，后面紧跟普通健康候选池兜底，白名单拿不到时无需再等下一轮即可继续
  let ordered = wlFront.slice()
  if (primaryValid && wlFront.indexOf(primary) < 0) ordered.push(primary)
  for (let i = 0; i < rest.length; i++) {
    if (ordered.indexOf(rest[i]) < 0) ordered.push(rest[i])
  }
  if (!wlFront.length && primaryValid) {
    const health = sourceHealth[healthKey(primary, platform)] || {}
    const primaryCooling = isSourceSuspect(healthKey(primary, platform))
      || (Number(health.playbackFailStreak) || 0) > 0
      || (Number(health.fetchFailStreak) || 0) >= 2
    if (primaryCooling && rest.length) {
      ordered = [rest[0], primary].concat(rest.slice(1)).concat(ordered)
    }
  }
  if (maxCount && ordered.length > maxCount) ordered.length = maxCount
  return ordered
}

// 迟到地址：对冲里没抢到但后来成功返回的地址，按 音源|平台|歌曲|音质 暂存
function lateKey(id, song, quality) {
  return id + '|' + (song.source || '') + '|' + (song.id || '') + '|' + quality
}

function rememberLateUrl(id, song, quality, url) {
  lateUrls[lateKey(id, song, quality)] = { url: url, ts: Date.now() }
  console.log('[api] 音源 ' + sourceLabel(id) + ' 迟到返回有效地址，已暂存供重试：' + urlHost(url))
}

function takeLateUrl(song, quality, ordered) {
  for (let i = 0; i < ordered.length; i++) {
    const id = ordered[i]
    if (isSourceSuspect(healthKey(id, song.source)) || isSourceBlocked(id, song)) continue
    const key = lateKey(id, song, quality)
    const item = lateUrls[key]
    if (!item) continue
    if (Date.now() - (Number(item.ts) || 0) > LATE_URL_TTL) {
      delete lateUrls[key]
      continue
    }
    delete lateUrls[key]
    return { id: id, url: item.url }
  }
  return null
}

async function takeProbedLateUrl(song, quality, ordered) {
  while (true) {
    const late = takeLateUrl(song, quality, ordered)
    if (!late) return null
    if (isTrustedSource(late.id, song.source)) {
      recordFetchSuccess(late.id, song.source, 0)
      return late
    }
    const probe = await probeCandidateUrl(late.url)
    if (probe.usable) {
      recordFetchSuccess(late.id, song.source, 0)
      return late
    }
    recordFetchFailure(late.id, song.source)
    markSourceSuspect(late.id, song.source)
    console.log('[api] 迟到地址预探测失败：音源=' + sourceLabel(late.id) + '，' + probe.detail)
  }
}

export function invalidateLateUrls(song) {
  if (!song) return
  const marker = '|' + (song.source || '') + '|' + (song.id || '') + '|'
  const keys = Object.keys(lateUrls)
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].indexOf(marker) > -1) delete lateUrls[keys[i]]
  }
}

// 把音源 id 转成“名称（id）”，方便日志和状态栏直接看出用的是哪个音源
function sourceLabel(id) {
  if (!id) return '未设置'
  const meta = getSourceMeta(id)
  if (meta && meta.name) return meta.name + '(' + id + ')'
  return id
}

function songLabel(song) {
  if (!song) return '未知歌曲'
  return (song.name || '未知歌曲') + ' - ' + (song.singer || '未知歌手') + ' [' + sourceName(song.source) + ']'
}

function makeCancelledError() {
  const error = new Error('取流已取消')
  error.cancelled = true
  return error
}

export async function getSongUrl(song, quality, cancelToken) {
  if (!song) throw new Error('缺少歌曲信息')
  if (!store.apiSource) throw new Error('请先在设置中选择一个音源')
  if (isCancelTokenCancelled(cancelToken)) throw makeCancelledError()
  // 带取消令牌的播放器请求不做跨调用共享，避免取消一首歌误伤其他调用
  if (cancelToken) {
    const directInfo = await fetchSongUrl(song, quality, false, cancelToken)
    return directInfo.url
  }
  const fetchKey = (song.source || '') + '|' + (song.id || '') + '|' + quality
  const running = inflightUrlFetches[fetchKey]
  if (running) return running
  const task = fetchSongUrl(song, quality, false, null).then(info => info.url).finally(() => {
    delete inflightUrlFetches[fetchKey]
  })
  inflightUrlFetches[fetchKey] = task
  return task
}

// 预取下一首播放地址：只做取流与地址探测，不改动当前播放状态，成功后由调用方写入地址缓存
export function prefetchSongUrl(song, quality, cancelToken) {
  if (!song || !store.apiSource || isCancelTokenCancelled(cancelToken)) return Promise.resolve(null)
  return fetchSongUrl(song, quality, true, cancelToken)
}

async function fetchSongUrl(song, quality, silent, cancelToken) {
  const maxCandidates = silent ? PREFETCH_MAX_CANDIDATES : MAX_PLAY_CANDIDATES
  const concurrency = silent ? PREFETCH_CONCURRENCY : PLAY_CONCURRENCY
  const budgetMs = silent ? PREFETCH_FETCH_BUDGET : PLAY_FETCH_BUDGET
  let ordered = buildCandidateOrder(song, quality, maxCandidates, false, !silent)
  if (!ordered.length) ordered = buildCandidateOrder(song, quality, maxCandidates, true, false)
  if (!ordered.length) throw new Error('该歌曲的可用音源均已受版权限制或仅提供试听，请尝试其他平台或更新音源')
  if (!silent) {
    const late = await takeProbedLateUrl(song, quality, ordered)
    if (late) {
      if (song === store.current) {
        store.statusText = ''
        store.lastUrlSource = late.id
      }
      console.log('[api] 复用上次迟到的有效地址：音源=' + sourceLabel(late.id) + '，地址=' + urlHost(late.url))
      return { url: late.url, sourceId: late.id }
    }
  }
  console.log('[api] ' + (silent ? '预取' : '获取') + '播放地址：' + songLabel(song) + '，音质=' + quality + '，候选池=' + ordered.length + '个')

  if (isCancelTokenCancelled(cancelToken)) throw makeCancelledError()
  return new Promise((resolve, reject) => {
    let cursor = 0
    let doneCount = 0
    let activeWorkers = 0
    let settled = false
    let budgetExpired = false
    let winner = null
    let winnerTimer = null
    let firstError = null
    let lastError = null
    let restrictedCount = 0
    const restrictedLabels = []
    // 预算到期只停止派发新候选，不立即判失败：在途候选跑完后仍可胜出或汇总报错
    const budgetTimer = setTimeout(() => {
      budgetExpired = true
    }, budgetMs)
    if (cancelToken) {
      onCancelToken(cancelToken, () => {
        if (settled) return
        settled = true
        cleanupTimers()
        reject(makeCancelledError())
      })
    }

    function cleanupTimers() {
      clearTimeout(budgetTimer)
      if (winnerTimer) {
        clearTimeout(winnerTimer)
        winnerTimer = null
      }
    }

    function completeOk(id, url, ms) {
      if (settled || isCancelTokenCancelled(cancelToken)) return
      settled = true
      cleanupTimers()
      const label = sourceLabel(id)
      if (silent) {
        console.log('[api] 预取成功：音源=' + label + '，耗时 ' + ms + 'ms，地址=' + urlHost(url))
      } else {
        if (song === store.current) {
          store.statusText = ''
          store.lastUrlSource = id
          if (id !== store.apiSource) store.customSourceStatus = '本次使用「' + label + '」播放'
        }
        console.log('[api] 取流成功：音源=' + label + '，地址=' + urlHost(url) + '（歌曲：' + songLabel(song) + '）')
      }
      resolve({ url: url, sourceId: id })
    }

    function finishWinner() {
      winnerTimer = null
      if (!winner || settled) return
      completeOk(winner.id, winner.url, winner.ms)
    }

    function offerWinner(candidate) {
      if (settled) return
      recordFetchSuccess(candidate.id, song.source, candidate.ms)
      if (!winner || candidate.rank < winner.rank) winner = candidate
      if (candidate.rank === 0) {
        finishWinner()
        return
      }
      if (!winnerTimer) winnerTimer = setTimeout(finishWinner, URL_STABILITY_DELAY)
    }

    function failAll(timedOut) {
      if (settled) return
      if (winner) {
        completeOk(winner.id, winner.url, winner.ms)
        return
      }
      settled = true
      cleanupTimers()
      console.log('[api] 本轮候选音源均取流失败（已尝试 ' + cursor + ' 个）：' + songLabel(song))
      if (restrictedCount > 0 && restrictedCount >= cursor) {
        const error = new Error('候选音源均受版权限制或仅提供试听：' + restrictedLabels.slice(0, 3).join('、'))
        error.copyrightRestricted = true
        reject(error)
        return
      }
      const detail = shortError(lastError || firstError || new Error('无响应')).slice(0, 80)
      reject(new Error('已尝试 ' + cursor + ' 个音源' + (timedOut ? '（含超时）' : '') + '均不可用，最后错误：' + detail))
    }

    function updateProgressText() {
      if (!silent && !settled && song === store.current && doneCount > 0) {
        store.statusText = '正在匹配音源（已尝试 ' + doneCount + '/' + ordered.length + '）…'
      }
    }

    async function workerLoop() {
      activeWorkers++
      try {
        while (!settled && !winner && !budgetExpired && !isCancelTokenCancelled(cancelToken) && cursor < ordered.length) {
          const rank = cursor
          const id = ordered[cursor]
          cursor++
          const startedAt = Date.now()
          let urlResult = ''
          try {
            const result = await settleWithin(() => getCustomMusicUrlBySource(id, song, quality, cancelToken), CANDIDATE_FETCH_TIMEOUT)
            if (settled || isCancelTokenCancelled(cancelToken)) return
            if (!result.ok || !result.value) throw (result.error || new Error('音源未返回播放地址'))
            urlResult = result.value
          } catch (err) {
            if (settled || isCancelTokenCancelled(cancelToken) || (err && err.cancelled)) return
            doneCount++
            markSongScriptFailed(id, song, quality)
            if (!firstError) firstError = err
            lastError = err
            if (isSourceRestrictedError(err)) {
              blockSourceForSong(id, song)
              restrictedCount++
              restrictedLabels.push(sourceLabel(id))
            } else {
              recordFetchFailure(id, song.source)
            }
            updateProgressText()
            continue
          }

          if (settled || isCancelTokenCancelled(cancelToken)) return
          const trusted = isTrustedSource(id, song.source)
          const probe = trusted ? { usable: true, detail: '已验证可播' } : await probeCandidateUrl(urlResult)
          doneCount++
          if (settled || isCancelTokenCancelled(cancelToken)) return
          if (!probe.usable) {
            markSongScriptFailed(id, song, quality)
            const error = new Error('音源地址不可用（' + (probe.detail || '不可达') + '）')
            if (!firstError) firstError = error
            lastError = error
            recordFetchFailure(id, song.source)
            markSourceSuspect(id, song.source)
            updateProgressText()
            continue
          }
          updateProgressText()
          offerWinner({ id: id, url: urlResult, ms: Date.now() - startedAt, rank: rank })
        }
      } finally {
        activeWorkers--
        if (!settled && activeWorkers === 0) {
          if (winner) completeOk(winner.id, winner.url, winner.ms)
          else if (cursor < ordered.length && !budgetExpired && !isCancelTokenCancelled(cancelToken)) launchWorkers()
          else failAll(budgetExpired)
        }
      }
    }

    function launchWorkers() {
      if (isCancelTokenCancelled(cancelToken)) return
      const count = Math.min(concurrency, ordered.length)
      for (let i = 0; i < count; i++) workerLoop().catch(() => {})
    }

    launchWorkers()
  })
}

export async function getLyric(song) {
  if (!song) return { lrc: '', trans: '' }
  const mod = MODULES[song.source]
  if (!mod || !mod.getLyric) return { lrc: '', trans: '' }
  const result = await mod.getLyric(song)
  if (!result) return { lrc: '', trans: '' }
  if (typeof result === 'string') return { lrc: result, trans: '' }
  return { lrc: result.lrc || '', trans: result.trans || '' }
}

export function getPic(song) {
  if (!song) return Promise.resolve('')
  const mod = MODULES[song.source]
  return mod && mod.getPic ? mod.getPic(song) : Promise.resolve(song.pic || '')
}

export function getBoardsBySource(source) {
  const mod = MODULES[source]
  if (!mod || !mod.getBoardList) return Promise.resolve([])
  return mod.getBoardList()
}

export function getBoardSongsBySource(source, bangid) {
  const mod = MODULES[source]
  if (!mod || !mod.getBoardSongs) return Promise.reject(new Error('该音源榜单暂不支持'))
  return mod.getBoardSongs(bangid)
}

async function fetchPlaylistsFromAll(sortId, tagId, page) {
  const settled = await Promise.all(SOURCE_IDS.map(id => {
    const mod = MODULES[id]
    if (!mod || !mod.getPlaylists) return Promise.resolve({ ok: true, value: [] })
    return settleWithin(() => mod.getPlaylists(sortId, tagId, page), AGGREGATE_TIMEOUT)
  }))
  const lists = []
  for (let i = 0; i < settled.length; i++) {
    const item = settled[i]
    if (item.ok) lists.push(item.value || [])
  }
  return mergeUnique(lists, playlistMergeKey)
}

export function getPlaylists(source = 'kw', sortId = 'hot', tagId = '', page = 1) {
  if (source === 'all') return fetchPlaylistsFromAll(sortId, tagId, page)
  const mod = MODULES[source]
  if (!mod || !mod.getPlaylists) return Promise.reject(new Error('该音源歌单暂未接入'))
  return mod.getPlaylists(sortId, tagId, page)
}

export function getPlaylistTags(source = 'kw') {
  const target = source === 'all' ? 'kw' : source
  const mod = MODULES[target]
  if (!mod || !mod.getPlaylistTags) return Promise.resolve([])
  return mod.getPlaylistTags()
}

export function getPlaylistDetail(source = 'kw', id) {
  const mod = MODULES[source]
  if (!mod || !mod.getPlaylistDetail) return Promise.reject(new Error('该音源歌单暂未接入'))
  return mod.getPlaylistDetail(id)
}

export async function searchPlaylists(keyword, page = 1, source = 'kw') {
  if (source === 'all') {
    const settled = await Promise.all(SOURCE_IDS.map(id => {
      const mod = MODULES[id]
      if (!mod || !mod.searchPlaylists) return Promise.resolve({ ok: true, value: [] })
      return settleWithin(() => mod.searchPlaylists(keyword, page), AGGREGATE_TIMEOUT)
    }))
    const lists = []
    for (let i = 0; i < settled.length; i++) {
      const item = settled[i]
      if (item.ok) lists.push(item.value || [])
    }
    return mergeUnique(lists, playlistMergeKey)
  }
  const mod = MODULES[source]
  if (!mod || !mod.searchPlaylists) throw new Error('该音源暂不支持歌单搜索')
  return mod.searchPlaylists(keyword, page)
}

export function getSearchTip(source = 'kw', keyword) {
  const value = String(keyword || '').trim()
  if (!value) return Promise.resolve([])
  const target = source === 'all' ? 'kw' : source
  const mod = MODULES[target]
  if (!mod || !mod.getSearchTip) return Promise.resolve([])
  return mod.getSearchTip(value).catch(() => [])
}

export const getHotSearch = kw.getHotSearch
export const getComments = kw.getComments
export const getHotComments = kw.getHotComments