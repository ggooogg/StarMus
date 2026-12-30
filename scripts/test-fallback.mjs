import assert from 'node:assert/strict'

// 纯内存模拟 uni 运行时，直接测试项目真实的 store / customSource / api / player 模块
const storage = new Map()
let modalCalls = 0
const audioMock = {
  src: '',
  currentTime: 0,
  duration: 200,
  playing: false,
  stopCalls: 0,
  pauseCalls: 0,
  playCalls: 0,
  callbacks: {},
  onPlay(fn) { this.callbacks.play = fn },
  onPause(fn) { this.callbacks.pause = fn },
  onStop(fn) { this.callbacks.stop = fn },
  onEnded(fn) { this.callbacks.ended = fn },
  onError(fn) { this.callbacks.error = fn },
  onCanplay(fn) { this.callbacks.canplay = fn },
  onWaiting(fn) { this.callbacks.waiting = fn },
  onTimeUpdate(fn) { this.callbacks.timeupdate = fn },
  play() {
    this.playCalls++
    this.playing = true
    setTimeout(() => { this.callbacks.play?.(); this.callbacks.canplay?.() }, 0)
  },
  pause() { this.playing = false; this.pauseCalls++; this.callbacks.pause?.() },
  stop() { this.stopCalls++; this.playing = false; this.callbacks.stop?.() },
  seek(sec) { this.currentTime = sec },
}

globalThis.uni = {
  getStorageSync(key) { return storage.get(key) ?? '' },
  setStorageSync(key, value) { storage.set(key, typeof value === 'string' ? value : JSON.stringify(value)) },
  removeStorageSync(key) { storage.delete(key) },
  setNavigationBarColor() {},
  showToast() {},
  showModal() { modalCalls++ },
  request(options) {
    const timer = setTimeout(() => {
      if (/cdn\.test\//.test(options.url)) options.success?.({ statusCode: 200, data: {} })
      else options.fail?.({ errMsg: 'mock: not found' })
    }, 1)
    return { abort() { clearTimeout(timer) } }
  },
  createInnerAudioContext() { return audioMock },
}

const { store, setApiSource } = await import('../src/store/index.js')
const { importCustomSource, getCustomSourceStatus, getCustomMusicUrlBySource } = await import('../src/api/customSource.js')
const {
  getSongUrl, clearSourceBlocks, getSourceWhitelist, clearSourceWhitelist, markSourceSuspect, clearSourceSuspect
} = await import('../src/api/index.js')
const { initPlayer, playAll, playNext, clearPlaylist } = await import('../src/core/player.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const makeSong = (suffix, name) => ({
  id: 'kw_' + suffix, songmid: suffix, source: 'kw', name, singer: '测试歌手', albumName: '专辑', duration: 200,
})
const makeScript = (marker, body) => importCustomSource(`/** @name ${marker} */\n${body}`, '').id

initPlayer()

// 用例 1：并发加载「异步 setTimeout 里用全局 lx.send / lx.on」的脚本，初始化锁应保证各自收到自己的 inited
const concurrentIds = []
for (let i = 0; i < 8; i++) {
  const id = makeScript('并发源_' + i, `
setTimeout(function() {
  lx.on(lx.EVENT_NAMES.request, function() { return 'https://cdn.test/concurrent_${i}.mp3'; });
  lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { name: '源${i}', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] } } });
}, ${15 + (i % 4) * 15});
`)
  concurrentIds.push(id)
}
const statuses = await Promise.all(concurrentIds.map((id) => getCustomSourceStatus(id)))
statuses.forEach((status) => assert.ok(!status.includes('加载失败'), '并发脚本不应串台超时：' + status))
const urls = await Promise.all(concurrentIds.map((id, i) => getCustomMusicUrlBySource(id, makeSong('u' + i, '歌' + i), '128k')))
urls.forEach((url, i) => assert.equal(url, `https://cdn.test/concurrent_${i}.mp3`, '每个脚本应调用自己的 handler'))
console.log('PASS 1: 8 个并发异步初始化脚本各自绑定自己的 lx 与 handler，无串台')

// 用例 2：30 个源全部失败时，首轮最多抽 16 个；第二轮因短期失败记忆必须抽剩余的 14 个而非重复前 16 个
const fail30Ids = []
for (let i = 0; i < 30; i++) {
  fail30Ids.push(makeScript('必败源_' + i, `
lx.on(lx.EVENT_NAMES.request, async function() {
  globalThis.__call_${i} = (globalThis.__call_${i} || 0) + 1;
  await new Promise(r => setTimeout(r, 5));
  throw new Error('专辑响应没有songItems数组');
});
lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } } });
`))
}
store.sources = store.sources.filter((s) => fail30Ids.includes(s.id))
store.apiSource = fail30Ids[0]
clearSourceBlocks()
clearSourceWhitelist()

const crossSong = makeSong('cross', '跨批歌')
await assert.rejects(() => getSongUrl(crossSong, '320k'), /已尝试 16 个音源/)
assert.equal(globalThis.__call_0, 1, '主源第 0 号首轮已失败一次')
assert.equal(globalThis.__call_16 || 0, 0, '第 17 号源首轮未被抽中')
await assert.rejects(() => getSongUrl(crossSong, '320k'))
assert.equal(globalThis.__call_0, 1, '第二轮不应重复调用首轮刚失败过的脚本')
assert.equal(globalThis.__call_16, 1, '第二轮应自动抽取首轮未尝试的第 17 号源')
console.log('PASS 2: 首轮扫 16 个源，第二轮靠短期失败记忆自动换未试过的源')

// 用例 3：坏歌两轮多源取流都失败后自动切到好歌，全程无 modal，切歌不调 stop()
const failAllIds = []
for (let i = 0; i < 32; i++) {
  failAllIds.push(makeScript('坏歌过滤源_' + i, `
lx.on(lx.EVENT_NAMES.request, async function(req) {
  await new Promise(r => setTimeout(r, 3));
  if (req.info.musicInfo.name === '好歌') return 'https://cdn.test/good_${i}.mp3';
  throw new Error('专辑响应没有songItems数组');
});
lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } } });
`))
}
// 清掉前面 30 个必败源，只留这 32 个对坏歌全败、对好歌全部成功的源，确保候选排序下坏歌彻底两轮失败、好歌必中
store.sources = store.sources.filter((s) => failAllIds.includes(s.id))
store.apiSource = failAllIds[0]
store.quality = '128k'
store.playlist = []
store.current = null
store.currentIndex = -1
clearSourceBlocks()

const badSong = makeSong('bad1', '坏歌A')
const goodSong = makeSong('good1', '好歌')
await playAll([badSong, goodSong])
const deadline = Date.now() + 15000
while (Date.now() < deadline && !(store.current && store.current.name === '好歌' && store.playing)) {
  await sleep(50)
}
assert.equal(store.current?.name, '好歌', '坏歌两轮取流失败后应自动切到好歌')
assert.equal(store.playing, true, '好歌已自动播放出声')
assert.equal(modalCalls, 0, '自动恢复过程不应弹出阻塞式 modal')
assert.equal(audioMock.stopCalls, 0, '切歌与重试不应调用会回收后台服务的 stop()')

// 连点两次下一首，索引应同步连续前进
store.playlist = [makeSong('a', '歌A'), makeSong('b', '歌B'), makeSong('c', '歌C'), makeSong('d', '歌D')]
store.currentIndex = 0
store.current = store.playlist[0]
playNext()
assert.equal(store.currentIndex, 1, '第一次点下一首立即到第 2 首')
playNext()
assert.equal(store.currentIndex, 2, '加载未完成时再点一次立即到第 3 首')
clearPlaylist()
await sleep(50)
console.log('PASS 3: 坏歌自动跳过并出声、无阻塞弹窗、连点下一首索引连续前进')
clearPlaylist()
clearSourceWhitelist()

// 用例 4：自动优选白名单——自动入白、轮转首发、坏地址/连续失败剔除
const wlIds = []
for (let i = 0; i < 4; i++) {
  wlIds.push(makeScript('白名单源_' + i, `
lx.on(lx.EVENT_NAMES.request, async function(req) {
  await new Promise(r => setTimeout(r, 12));
  if (globalThis.__wlFailTarget === ${i}) throw new Error('模拟该源连续故障');
  return 'https://cdn.test/wl_${i}_' + req.info.musicInfo.songmid + '.mp3';
});
lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } } });
`))
}
store.sources = store.sources.filter((s) => wlIds.includes(s.id))
store.apiSource = wlIds[0]
assert.equal(getSourceWhitelist('kw').kw.length, 0, '初始白名单为空')
clearSourceSuspect(wlIds[0], 'kw')
clearSourceSuspect(wlIds[1], 'kw')
clearSourceSuspect(wlIds[2], 'kw')
const wlAfterLearn = getSourceWhitelist('kw').kw.map((x) => x.id)
assert.deepEqual(wlAfterLearn, [wlIds[2], wlIds[1], wlIds[0]], '播放出声的脚本按最近成功顺序加入白名单')

// 连切 3 首不同的歌：游标轮转使白名单里不同的源轮流成为 rank 0 并胜出
const firstUrls = []
for (let i = 0; i < 3; i++) {
  const s = makeSong('rot_' + i, '轮转歌' + i)
  firstUrls.push(await getSongUrl(s, '128k'))
}
const servedIds = firstUrls.map((url) => {
  const idx = Number(/wl_(\d+)_/.exec(url)[1])
  return wlIds[idx]
})
assert.equal(new Set(servedIds).size, 3, '连续切歌应在白名单里轮转首发：' + JSON.stringify(firstUrls))
assert.deepEqual(servedIds, [wlIds[2], wlIds[1], wlIds[0]], '首发顺序应与白名单游标轮转一致')

// 提供坏播放地址立即移出白名单
markSourceSuspect(wlIds[2], 'kw')
assert.ok(!getSourceWhitelist('kw').kw.some((x) => x.id === wlIds[2]), '给出坏播放地址的源应立即移出白名单')

// 连续 3 首不同歌曲取流失败才移出（偶发单曲失败不误伤）
const targetWl = wlIds[1]
globalThis.__wlFailTarget = 1
for (let i = 0; i < 8; i++) {
  const s = makeSong('degrade_' + i, '退化测试歌' + i)
  // 白名单成员即使坏掉，切歌也不应中断（其他白名单源兜底）
  const url = await getSongUrl(s, '128k')
  assert.ok(url.startsWith('https://cdn.test/'), '白名单单成员故障时仍应正常出流')
}
globalThis.__wlFailTarget = -1
assert.ok(!getSourceWhitelist('kw').kw.some((x) => x.id === targetWl), '连续 3 次跨歌曲失败的源应被移出白名单')
clearPlaylist()
console.log('PASS 4: 自动白名单学习、轮转优先、坏源自动剔除与单曲失败保护均符合预期')
clearSourceWhitelist()

// 用例 5：回归——320k 返回坏地址触发播放失败重试后，128k 首批 16 个候选全失败，仍应换下一批源而非直接切下一首
const retrySongIds = []
for (let i = 0; i < 20; i++) {
  retrySongIds.push(makeScript('坏地址连带取流_' + i, `
lx.on(lx.EVENT_NAMES.request, async function(req) {
  await new Promise(r => setTimeout(r, 5));
  if (req.info.musicInfo.name !== '首次也能播') return 'https://cdn.test/other_${i}.mp3';
  if (req.info.type === '320k' && ${i} === 0) return 'https://bad-cdn.test/first.mp3';
  if (req.info.type === '128k' && ${i} === 17 && (globalThis.__failCount || 0) >= 16) return 'https://cdn.test/recovered.mp3';
  if (req.info.type === '128k') globalThis.__failCount = (globalThis.__failCount || 0) + 1;
  throw new Error('模拟候选不可用');
});
lx.send(lx.EVENT_NAMES.inited, { sources: { kw: { type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] } } });
`))
}
store.sources = store.sources.filter((s) => retrySongIds.includes(s.id))
store.apiSource = retrySongIds[0]
store.quality = '320k'
clearSourceBlocks()
const firstSong = makeSong('first_switch', '首次也能播')
const nextSong = makeSong('next_song', '下一首')
globalThis.__failCount = 0
let triggeredAudioError = false
const triggerTimer = setInterval(() => {
  if (!triggeredAudioError && String(audioMock.src).includes('bad-cdn.test')) {
    triggeredAudioError = true
    audioMock.callbacks.error?.({ errMsg: 'mock audio 502' })
  }
}, 10)
await playAll([firstSong, nextSong])
const recoverDeadline = Date.now() + 10000
while (Date.now() < recoverDeadline && !(triggeredAudioError && String(audioMock.src).includes('recovered.mp3') && store.playing)) {
  await sleep(30)
}
clearInterval(triggerTimer)
assert.equal(triggeredAudioError, true, '320k 坏地址应已触发过音频播放失败')
assert.ok(globalThis.__failCount >= 16, '应已先经历首轮 16 个候选取流失败')
assert.equal(store.current?.name, '首次也能播', '播放失败后的首批 128k 候选全失败不应直接跳过歌曲')
assert.ok(String(audioMock.src).includes('recovered.mp3'), '应自动换用下一批未尝试的 128k 候选源并拿到可播地址')
clearPlaylist()
clearSourceWhitelist()
console.log('PASS 5: 播放失败后遇到整批取流失败仍会继续换源，不会提前切走歌曲')
console.log('ALL FALLBACK & PLAYER REGRESSION TESTS PASSED')
