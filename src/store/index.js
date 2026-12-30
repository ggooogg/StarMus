import { reactive } from 'vue'
import { getTheme } from '../common/theme.js'
import { SOURCE_IDS } from '../common/sources.js'
import { getCachedRemoteSources } from '../common/remoteSources.js'

const STORAGE_KEY = 'starmus_state_v4'
const SCRIPT_KEY_PREFIX = 'starmus_source_script_'
const MAX_PLAYLIST = 300
const MAX_SEARCH_HISTORY = 12
const THEME_IDS = ['green', 'blue', 'pink', 'dark']
const MYLIST_IDS = ['default', 'fav']
const SOURCE_ID_LIST = ['all'].concat(SOURCE_IDS)

export const store = reactive({
  navId: 'search',
  drawerVisible: false,
  themeMode: 'green',
  theme: getTheme('green'),
  searchSource: 'kw',
  searchType: 'music',
  playlistSource: 'kw',
  boardSource: 'kw',
  quality: '320k',
  playlist: [],
  defaultList: [],
  favorites: [],
  userLists: [],
  mylistActive: 'default',
  searchHistory: [],
  currentIndex: -1,
  current: null,
  playing: false,
  loading: false,
  statusText: '',
  lastUrlSource: '',
  progress: 0,
  duration: 0,
  playMode: 'loop',
  lyricLines: [],
  lyricIndex: -1,
  picUrl: '',
  detailTitle: '',
  detailSource: '',
  detailImg: '',
  detailDesc: '',
  detailAuthor: '',
  detailPlayCount: '',
  detailSongs: [],
  detailLoading: false,
  menuVisible: false,
  menuSong: null,
  menuContext: null,
  commentSong: null,
  sleepTimerMinutes: 0,
  autoCache: true,
  showAlbum: true,
  showDuration: true,
  showSource: true,
  showHotSearch: true,
  apiSource: '',
  sources: [],
  customSourceStatus: '',
  appShowCount: 0
})

export function bumpAppShow() {
  store.appShowCount++
}

function ensureApiSource() {
  if (store.apiSource && getSourceMeta(store.apiSource)) return
  let fallback = null
  for (let i = 0; i < store.sources.length; i++) {
    if (store.sources[i].remote) {
      fallback = store.sources[i]
      break
    }
  }
  if (!fallback && store.sources.length) fallback = store.sources[0]
  store.apiSource = fallback ? fallback.id : ''
  store.customSourceStatus = ''
}

// 用远端拉取到的最新音源列表覆盖远程部分，保留用户自行导入的本地音源
export function setRemoteSources(list) {
  const remote = Array.isArray(list) ? list : []
  const custom = []
  for (let i = 0; i < store.sources.length; i++) {
    if (!store.sources[i].remote) custom.push(store.sources[i])
  }
  store.sources = remote.concat(custom)
  ensureApiSource()
  saveStore()
}

const cachedRemoteSources = getCachedRemoteSources()
if (cachedRemoteSources && cachedRemoteSources.length) {
  store.sources = cachedRemoteSources
  store.apiSource = cachedRemoteSources[0].id
}

export function applyTheme() {
  store.theme = getTheme(store.themeMode)
  syncStatusBar()
}

export function syncStatusBar() {
  try {
    uni.setNavigationBarColor({
      frontColor: store.theme.isDark ? '#ffffff' : '#000000',
      backgroundColor: store.theme.card
    })
  } catch (e) {
  }
}

export function setThemeMode(mode) {
  if (THEME_IDS.indexOf(mode) < 0) return
  store.themeMode = mode
  applyTheme()
  saveStore()
}

export function setToggle(key, value) {
  if (['showAlbum', 'showDuration', 'showSource', 'showHotSearch'].indexOf(key) < 0) return
  store[key] = !!value
  saveStore()
}

export function setAutoCache(value) {
  store.autoCache = !!value
  saveStore()
}

export function setNav(id) {
  store.navId = id
  store.drawerVisible = false
  saveStore()
}

export function setMylistActive(id) {
  if (MYLIST_IDS.indexOf(id) < 0 && !getUserList(id)) return
  store.mylistActive = id
  saveStore()
}

export function getUserList(id) {
  for (let i = 0; i < store.userLists.length; i++) {
    if (store.userLists[i].id === id) return store.userLists[i]
  }
  return null
}

function getListSongs(listId) {
  if (listId === 'queue') return store.playlist
  if (listId === 'default') return store.defaultList
  if (listId === 'fav') return store.favorites
  const list = getUserList(listId)
  return list ? list.songs : null
}

export function getListSongsById(id) {
  return getListSongs(id) || []
}

function setListSongs(listId, songs) {
  if (listId === 'default') {
    store.defaultList = songs
    return true
  }
  if (listId === 'fav') {
    store.favorites = songs
    return true
  }
  const list = getUserList(listId)
  if (!list) return false
  list.songs = songs
  return true
}

export function getListNameById(id) {
  if (id === 'queue') return '当前播放'
  if (id === 'default') return '默认列表'
  if (id === 'fav') return '我的收藏'
  const list = getUserList(id)
  return list ? list.name : '列表'
}

export function isEditableList(id) {
  return id === 'default' || id === 'fav' || !!getUserList(id)
}

export function findSongIndex(list, song) {
  if (!Array.isArray(list) || !song) return -1
  for (let i = 0; i < list.length; i++) {
    if (isSameSong(list[i], song)) return i
  }
  return -1
}

// 歌曲去重/收藏判断用的哈希索引，避免大列表里逐条比较带来的卡顿
function createSongIndex() {
  return { idBySource: {}, idNoSource: {}, anyIds: {}, midBySource: {}, names: {} }
}

function indexAddSong(index, song) {
  if (!song) return
  const source = song.source || ''
  if (song.id) {
    const id = String(song.id)
    index.anyIds['i|' + id] = true
    if (source) index.idBySource['i|' + source + '|' + id] = true
    else index.idNoSource['i|' + id] = true
  }
  if (song.songmid) {
    index.midBySource['m|' + source + '|' + String(song.songmid)] = true
  }
  const name = normalizeText(song.name)
  if (name) index.names['n|' + name + '|' + normalizeText(song.singer)] = true
}

function indexHasSong(index, song) {
  if (!song) return false
  const source = song.source || ''
  if (song.id) {
    const id = String(song.id)
    if (source) {
      if (index.idBySource['i|' + source + '|' + id] || index.idNoSource['i|' + id]) return true
    } else if (index.anyIds['i|' + id]) {
      return true
    }
  }
  if (song.songmid && index.midBySource['m|' + source + '|' + String(song.songmid)]) return true
  const name = normalizeText(song.name)
  if (name && index.names['n|' + name + '|' + normalizeText(song.singer)]) return true
  return false
}

export function dedupeSongs(list) {
  const result = []
  if (!Array.isArray(list)) return result
  const index = createSongIndex()
  for (let i = 0; i < list.length; i++) {
    const song = list[i]
    if (!song || indexHasSong(index, song)) continue
    indexAddSong(index, song)
    result.push(song)
  }
  return result
}

export function createUserList(name, songs) {
  let value = String(name || '').trim()
  if (!value) value = '新列表 ' + (store.userLists.length + 1)
  const item = {
    id: uniqueId('userlist_'),
    name: value.slice(0, 30),
    songs: [],
    createdAt: Date.now()
  }
  if (Array.isArray(songs)) item.songs = dedupeSongs(songs).slice(0, MAX_PLAYLIST)
  store.userLists.unshift(item)
  store.mylistActive = item.id
  saveStore()
  return item
}

export function deleteUserList(id) {
  const index = store.userLists.findIndex(item => item.id === id)
  if (index < 0) return false
  store.userLists.splice(index, 1)
  if (store.mylistActive === id) store.mylistActive = 'default'
  saveStore()
  return true
}

function addToList(listId, song) {
  if (!song) return false
  const list = getListSongs(listId)
  if (!list || findSongIndex(list, song) > -1) return false
  const songs = [song].concat(list)
  if (songs.length > MAX_PLAYLIST) songs.length = MAX_PLAYLIST
  if (!setListSongs(listId, songs)) return false
  saveStore()
  return true
}

export function addSongToList(listId, song) {
  return addToList(listId, song)
}

function addManyToList(listId, songs) {
  if (!Array.isArray(songs) || !songs.length) return 0
  const list = getListSongs(listId)
  if (!list) return 0
  const index = createSongIndex()
  for (let i = 0; i < list.length; i++) indexAddSong(index, list[i])
  const added = []
  for (let i = 0; i < songs.length; i++) {
    const song = songs[i]
    if (!song || indexHasSong(index, song)) continue
    indexAddSong(index, song)
    added.push(song)
  }
  if (!added.length) return 0
  const merged = added.concat(list)
  if (merged.length > MAX_PLAYLIST) merged.length = MAX_PLAYLIST
  if (!setListSongs(listId, merged)) return 0
  saveStore()
  return added.length
}

export function addManyToDefaultList(songs) {
  return addManyToList('default', songs)
}

export function removeSongFromList(listId, song) {
  if (!song || listId === 'queue') return
  const list = getListSongs(listId)
  if (!list) return
  const index = findSongIndex(list, song)
  if (index < 0) return
  const songs = list.slice()
  songs.splice(index, 1)
  if (!setListSongs(listId, songs)) return
  saveStore()
}

export function clearListById(listId) {
  if (listId === 'queue' || !getListSongs(listId)) return
  if (!setListSongs(listId, [])) return
  saveStore()
}

export function moveSongInList(listId, from, to) {
  if (listId === 'queue') return false
  const list = getListSongs(listId)
  if (!list) return false
  if (from < 0 || from >= list.length) return false
  const target = Math.max(0, Math.min(list.length - 1, to))
  if (target === from) return false
  const songs = list.slice()
  const item = songs.splice(from, 1)[0]
  songs.splice(target, 0, item)
  if (!setListSongs(listId, songs)) return false
  saveStore()
  return true
}

export function openDrawer() {
  store.drawerVisible = true
}

export function closeDrawer() {
  store.drawerVisible = false
}

let idSeq = 0
function uniqueId(prefix) {
  idSeq = (idSeq + 1) % 100000
  return prefix + Date.now().toString(36) + '_' + idSeq.toString(36) + Math.random().toString(36).slice(2, 5)
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, '').toLowerCase()
}

export function songKey(song) {
  if (!song) return ''
  return (song.source || '') + '|' + (song.id || '')
}

export function isSameSong(a, b) {
  if (!a || !b) return false
  // 只有同一音源下的 id 才可信，不同音源的数字 id 可能碰巧相同
  if (a.id && b.id && String(a.id) === String(b.id) && (a.source === b.source || !a.source || !b.source)) return true
  if (a.songmid && b.songmid && a.source === b.source && String(a.songmid) === String(b.songmid)) return true
  const nameA = normalizeText(a.name)
  const nameB = normalizeText(b.name)
  if (!nameA || nameA !== nameB) return false
  return normalizeText(a.singer) === normalizeText(b.singer)
}

let favoriteIndexRef = null
let favoriteIndexData = null

function favoriteIndex() {
  if (favoriteIndexRef !== store.favorites) {
    const index = createSongIndex()
    for (let i = 0; i < store.favorites.length; i++) indexAddSong(index, store.favorites[i])
    favoriteIndexRef = store.favorites
    favoriteIndexData = index
  }
  return favoriteIndexData
}

export function isFavorite(song) {
  if (!song) return false
  return indexHasSong(favoriteIndex(), song)
}

export function toggleFavorite(song) {
  if (!song) return false
  const index = findSongIndex(store.favorites, song)
  if (index > -1) {
    const songs = store.favorites.slice()
    songs.splice(index, 1)
    store.favorites = songs
    saveStore()
    return false
  }
  return addToList('fav', song)
}

export function addToDefaultList(song) {
  return addToList('default', song)
}

export function addSearchHistory(keyword) {
  const value = String(keyword || '').trim()
  if (!value) return
  const list = [value]
  for (let i = 0; i < store.searchHistory.length; i++) {
    if (store.searchHistory[i] !== value && list.length < MAX_SEARCH_HISTORY) list.push(store.searchHistory[i])
  }
  store.searchHistory = list
  saveStore()
}

export function clearSearchHistory() {
  store.searchHistory = []
  saveStore()
}

export function setQuality(quality) {
  if (quality !== '128k' && quality !== '320k') return
  store.quality = quality
  saveStore()
}

export function setSearchSource(source) {
  if (SOURCE_ID_LIST.indexOf(source) < 0) return
  store.searchSource = source
  saveStore()
}

export function setSearchType(type) {
  if (type !== 'music' && type !== 'songlist') return
  store.searchType = type
  saveStore()
}

export function setPlaylistSource(source) {
  if (SOURCE_ID_LIST.indexOf(source) < 0) return
  store.playlistSource = source
  saveStore()
}

export function setBoardSource(source) {
  if (SOURCE_ID_LIST.indexOf(source) < 0) return
  store.boardSource = source
  saveStore()
}

export function openSongMenu(song, context) {
  store.menuSong = song
  store.menuContext = context || null
  store.menuVisible = true
}

export function closeSongMenu() {
  store.menuVisible = false
  store.menuContext = null
}

export function setCommentSong(song) {
  store.commentSong = song
}

export function setApiSource(id) {
  store.apiSource = id || ''
  store.customSourceStatus = ''
  saveStore()
}

export function getCustomSourceScript(id) {
  try {
    return uni.getStorageSync(SCRIPT_KEY_PREFIX + id) || ''
  } catch (e) {
    return ''
  }
}

export function saveSourceScript(id, script) {
  try {
    uni.setStorageSync(SCRIPT_KEY_PREFIX + id, script)
  } catch (e) {
    throw new Error('脚本保存失败，可能内容过大')
  }
}

export function clearSourceScript(id) {
  try {
    uni.removeStorageSync(SCRIPT_KEY_PREFIX + id)
  } catch (e) {
  }
}

export function updateSourceMeta(id, meta) {
  const item = getSourceMeta(id)
  if (!item || !meta) return
  if (meta.name) item.name = meta.name
  if (meta.description) item.description = meta.description
  if (meta.version) item.version = meta.version
  if (meta.author) item.author = meta.author
}

export function addCustomSource(meta, script) {
  const id = meta.id || uniqueId('custom_')
  const item = {
    id,
    name: meta.name || '未命名音源',
    description: meta.description || '',
    version: meta.version || '',
    author: meta.author || '',
    url: meta.url || '',
    remote: false,
    createdAt: Date.now()
  }
  saveSourceScript(id, script)
  const index = store.sources.findIndex(s => s.id === id)
  if (index > -1) store.sources.splice(index, 1, item)
  else store.sources.push(item)
  saveStore()
  return item
}

export function removeCustomSource(id) {
  const meta = getSourceMeta(id)
  if (meta && meta.remote) return
  clearSourceScript(id)
  const index = store.sources.findIndex(s => s.id === id)
  if (index > -1) store.sources.splice(index, 1)
  store.customSourceStatus = ''
  if (store.apiSource === id) {
    store.apiSource = ''
    ensureApiSource()
  }
  saveStore()
}

export function getSourceMeta(id) {
  for (let i = 0; i < store.sources.length; i++) {
    if (store.sources[i].id === id) return store.sources[i]
  }
  return null
}

function readStoredState() {
  try {
    const raw = uni.getStorageSync(STORAGE_KEY)
    if (!raw) return null
    return typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (e) {
    return null
  }
}

function restoreSearchHistory(raw) {
  if (!Array.isArray(raw)) return
  const list = []
  for (let i = 0; i < raw.length && list.length < MAX_SEARCH_HISTORY; i++) {
    if (typeof raw[i] === 'string' && raw[i].trim()) list.push(raw[i])
  }
  store.searchHistory = list
}

export function loadStore() {
  try {
    const raw = readStoredState()
    if (!raw) return
    if (Array.isArray(raw.playlist)) store.playlist = raw.playlist.slice(0, MAX_PLAYLIST)
    if (Array.isArray(raw.defaultList)) {
      store.defaultList = raw.defaultList.slice(0, MAX_PLAYLIST)
    } else if (Array.isArray(raw.playlist)) {
      store.defaultList = raw.playlist.slice(0, MAX_PLAYLIST)
    }
    if (Array.isArray(raw.favorites)) store.favorites = raw.favorites.slice(0, MAX_PLAYLIST)
    if (Array.isArray(raw.userLists)) {
      const lists = []
      for (let i = 0; i < raw.userLists.length; i++) {
        const item = raw.userLists[i]
        if (!item || typeof item.id !== 'string' || !item.id) continue
        lists.push({
          id: item.id,
          name: typeof item.name === 'string' && item.name ? item.name : '列表',
          songs: Array.isArray(item.songs) ? item.songs.slice(0, MAX_PLAYLIST) : [],
          createdAt: Number(item.createdAt) || Date.now()
        })
      }
      store.userLists = lists
    }
    if (MYLIST_IDS.indexOf(raw.mylistActive) > -1) {
      store.mylistActive = raw.mylistActive
    } else if (raw.mylistActive && getUserList(raw.mylistActive)) {
      store.mylistActive = raw.mylistActive
    }
    restoreSearchHistory(raw.searchHistory)
    if (raw.playMode === 'loop' || raw.playMode === 'single' || raw.playMode === 'random') {
      store.playMode = raw.playMode
    }
    if (raw.quality === '128k' || raw.quality === '320k') store.quality = raw.quality
    if (SOURCE_ID_LIST.indexOf(raw.searchSource) > -1) store.searchSource = raw.searchSource
    if (raw.searchType === 'music' || raw.searchType === 'songlist') store.searchType = raw.searchType
    if (SOURCE_ID_LIST.indexOf(raw.playlistSource) > -1) store.playlistSource = raw.playlistSource
    if (SOURCE_ID_LIST.indexOf(raw.boardSource) > -1) store.boardSource = raw.boardSource
    if (typeof raw.detailSource === 'string') store.detailSource = raw.detailSource
    if (THEME_IDS.indexOf(raw.themeMode) > -1) store.themeMode = raw.themeMode
    if (typeof raw.showAlbum === 'boolean') store.showAlbum = raw.showAlbum
    if (typeof raw.showDuration === 'boolean') store.showDuration = raw.showDuration
    if (typeof raw.showSource === 'boolean') store.showSource = raw.showSource
    if (typeof raw.showHotSearch === 'boolean') store.showHotSearch = raw.showHotSearch
    if (typeof raw.autoCache === 'boolean') store.autoCache = raw.autoCache
    const custom = []
    if (Array.isArray(raw.customSources)) {
      for (let i = 0; i < raw.customSources.length; i++) {
        const item = raw.customSources[i]
        if (!item || typeof item.id !== 'string' || item.remote) continue
        custom.push(item)
      }
    }
    const remote = []
    for (let i = 0; i < store.sources.length; i++) {
      if (store.sources[i].remote) remote.push(store.sources[i])
    }
    store.sources = remote.concat(custom)
    if (typeof raw.apiSource === 'string' && raw.apiSource && getSourceMeta(raw.apiSource)) {
      store.apiSource = raw.apiSource
    }
    ensureApiSource()
    if (typeof raw.navId === 'string') store.navId = raw.navId
    applyTheme()
    const index = typeof raw.currentIndex === 'number' ? raw.currentIndex : -1
    if (index >= 0 && index < store.playlist.length) {
      store.currentIndex = index
      store.current = store.playlist[index]
      store.duration = store.current.duration || 0
      store.picUrl = store.current.pic || ''
    }
  } catch (e) {
    console.log('load store failed', e)
  }
}

let saveTimer = null
const SAVE_DELAY = 250

// 合并短时间内的多次状态变更，避免每次点击都同步序列化并写入磁盘造成卡顿
export function saveStore() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    writeStore()
  }, SAVE_DELAY)
}

export function flushStore() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  writeStore()
}

function writeStore() {
  try {
    uni.setStorageSync(STORAGE_KEY, JSON.stringify({
      navId: store.navId,
      themeMode: store.themeMode,
      searchSource: store.searchSource,
      searchType: store.searchType,
      playlistSource: store.playlistSource,
      boardSource: store.boardSource,
      quality: store.quality,
      showAlbum: store.showAlbum,
      showDuration: store.showDuration,
      showSource: store.showSource,
      showHotSearch: store.showHotSearch,
      autoCache: store.autoCache,
      apiSource: store.apiSource,
      customSources: store.sources.filter(item => !item.remote),
      playlist: store.playlist.slice(0, MAX_PLAYLIST),
      defaultList: store.defaultList.slice(0, MAX_PLAYLIST),
      favorites: store.favorites.slice(0, MAX_PLAYLIST),
      userLists: store.userLists.map(item => ({
        id: item.id,
        name: item.name,
        songs: item.songs.slice(0, MAX_PLAYLIST),
        createdAt: item.createdAt
      })),
      mylistActive: store.mylistActive,
      searchHistory: store.searchHistory,
      currentIndex: store.currentIndex,
      playMode: store.playMode
    }))
  } catch (e) {
    console.log('save store failed', e)
  }
}