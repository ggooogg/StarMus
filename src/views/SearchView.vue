<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  store, setSearchSource, setSearchType, addSearchHistory, clearSearchHistory,
  isFavorite, toggleFavorite, songKey
} from '../store/index.js'
import { searchSongs, searchPlaylists, getSearchTip, getHotSearch, getPlaylists } from '../api/index.js'
import { playAll, playListAt } from '../core/player.js'
import { ALL_SOURCE, SOURCE_IDS, sourceName } from '../common/sources.js'
import { toast, openImport } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'
import SongList from '../components/SongList.vue'
import PlaylistCard from '../components/PlaylistCard.vue'

const router = useRouter()
const route = useRoute()
const sources = [ALL_SOURCE, ...SOURCE_IDS.map((id) => ({ id, name: sourceName(id) }))]
const typeTabs = [{ id: 'music', label: '歌曲' }, { id: 'songlist', label: '歌单' }]

const keyword = ref(String(route.query.q || ''))
const suggestions = ref([])
const suggestVisible = ref(false)
const hotWords = ref([])
const searchHistory = computed(() => store.searchHistory)
const songResults = ref([])
const playlistResults = ref([])
const searched = ref(false)
const searching = ref(false)
const loadingMore = ref(false)
const hasMore = ref(false)
const page = ref(1)
const searchedQuery = ref('')
const searchedSource = ref(store.searchSource)
const searchedType = ref(store.searchType)
const recommendPlaylists = ref([])
const recommendLoading = ref(false)
let suggestToken = 0
let searchToken = 0
let suggestTimer = null

const sourceOptions = computed(() => {
  const list = store.searchSource === 'all' ? [{ id: 'all', name: '全部音源' }] : sources.filter((s) => s.id === store.searchSource || s.id === 'all')
  return list
})

function dedupeAppend(base, extra, keyFn) {
  const merged = base.slice()
  const seen = {}
  merged.forEach((item) => { seen[keyFn(item)] = true })
  let added = 0
  for (const item of extra) {
    const key = keyFn(item)
    if (seen[key]) continue
    seen[key] = true
    merged.push(item)
    added++
  }
  return { list: merged, added }
}
const songKeyOf = (s) => (s.source || '') + '|' + s.id
const playlistKeyOf = (p) => (p.source || '') + '|' + p.id

watch(keyword, (value) => {
  clearTimeout(suggestTimer)
  const text = value.trim()
  if (!text) { suggestions.value = []; suggestVisible.value = false; return }
  suggestTimer = setTimeout(async () => {
    const token = ++suggestToken
    try {
      const list = await getSearchTip(store.searchSource, text)
      if (token !== suggestToken || keyword.value.trim() !== text) return
      suggestions.value = list.slice(0, 8)
      suggestVisible.value = suggestions.value.length > 0
    } catch { suggestions.value = [] }
  }, 280)
})

watch(() => [store.searchSource, store.searchType], () => {
  if (searched.value) runSearch()
})

async function runSearch(pickedText) {
  const value = String(pickedText ?? keyword.value).trim()
  if (!value) { toast('请输入歌曲或歌手名称'); return }
  keyword.value = value
  suggestVisible.value = false
  addSearchHistory(value)
  const token = ++searchToken
  searching.value = true
  loadingMore.value = false
  searched.value = true
  page.value = 1
  songResults.value = []
  playlistResults.value = []
  searchedQuery.value = value
  searchedSource.value = store.searchSource
  searchedType.value = store.searchType
  router.replace({ path: '/search', query: { q: value } })
  try {
    if (store.searchType === 'songlist') {
      const list = await searchPlaylists(value, 1, store.searchSource)
      if (token !== searchToken) return
      playlistResults.value = list
      hasMore.value = list.length >= 20
    } else if (store.searchSource === 'all') {
      const merged = []
      const seen = {}
      const list = await searchSongs(value, 'all', 1, (_id, part) => {
        if (token !== searchToken) return
        for (const song of part) {
          const key = songKeyOf(song)
          if (seen[key]) continue
          seen[key] = true
          merged.push(song)
        }
        songResults.value = merged.slice()
      })
      if (token !== searchToken) return
      songResults.value = list
      hasMore.value = list.length >= 30
    } else {
      const list = await searchSongs(value, store.searchSource, 1)
      if (token !== searchToken) return
      songResults.value = list
      hasMore.value = list.length >= 30
    }
  } catch (error) {
    if (token !== searchToken) return
    toast(error?.message || '搜索失败，请稍后重试', 'error')
  } finally {
    if (token === searchToken) searching.value = false
  }
}

async function loadMore() {
  if (searching.value || loadingMore.value || !hasMore.value) return
  const token = searchToken
  const nextPage = page.value + 1
  loadingMore.value = true
  try {
    if (searchedType.value === 'songlist') {
      const list = await searchPlaylists(searchedQuery.value, nextPage, searchedSource.value)
      if (token !== searchToken) return
      const merged = dedupeAppend(playlistResults.value, list, playlistKeyOf)
      playlistResults.value = merged.list
      hasMore.value = merged.added > 0 && list.length >= 20
    } else if (searchedSource.value === 'all') {
      const list = await searchSongs(searchedQuery.value, 'all', nextPage)
      if (token !== searchToken) return
      const merged = dedupeAppend(songResults.value, list, songKeyOf)
      songResults.value = merged.list
      hasMore.value = merged.added > 0
    } else {
      const list = await searchSongs(searchedQuery.value, searchedSource.value, nextPage)
      if (token !== searchToken) return
      const merged = dedupeAppend(songResults.value, list, songKeyOf)
      songResults.value = merged.list
      hasMore.value = merged.added > 0
    }
    page.value = nextPage
  } catch (error) {
    toast(error?.message || '加载更多失败', 'error')
  } finally {
    if (token === searchToken) loadingMore.value = false
  }
}

function openPlaylist(item) {
  router.push({ name: 'playlist-detail', params: { source: item.source, id: item.id }, query: { name: item.name } })
}

async function playPlaylist(item) {
  router.push({ name: 'playlist-detail', params: { source: item.source, id: item.id }, query: { name: item.name, autoplay: '1' } })
}

function onFocusOut() {
  setTimeout(() => { suggestVisible.value = false }, 160)
}

function chooseSuggestion(text) {
  keyword.value = text
  runSearch(text)
}

function clearHistory() {
  clearSearchHistory()
}

async function loadInitial() {
  recommendLoading.value = true
  try {
    const [hot, lists] = await Promise.all([
      getHotSearch().catch(() => []),
      getPlaylists('kw', 'hot', '', 1).catch(() => []),
    ])
    hotWords.value = hot.slice(0, 12)
    recommendPlaylists.value = lists.slice(0, 12)
  } finally {
    recommendLoading.value = false
  }
}

onMounted(() => {
  loadInitial()
  if (keyword.value.trim()) runSearch(keyword.value)
})
onBeforeUnmount(() => clearTimeout(suggestTimer))
</script>

<template>
  <div class="page-wrap">
    <section class="search-hero">
      <div class="hero-copy">
        <div class="hero-badge"><Icon name="sparkle" :size="13" /> 五大平台 · 聚合搜索</div>
        <h2>找到你想听的那一首歌</h2>
        <p>小蜗、小枸、小秋、小芸、小蜜多源并发检索，支持歌曲与歌单</p>
      </div>
      <div class="search-box-card" @focusout="onFocusOut">
        <div class="search-top-row">
          <div class="segmented">
            <button v-for="t in typeTabs" :key="t.id" :class="{ active: store.searchType === t.id }" @click="setSearchType(t.id)">{{ t.label }}</button>
          </div>
          <div class="source-pills">
            <button
              v-for="s in sources"
              :key="s.id"
              class="chip"
              :class="{ active: store.searchSource === s.id }"
              @click="setSearchSource(s.id)"
            >{{ s.name }}</button>
          </div>
        </div>
        <div class="search-input-row">
          <Icon name="search" :size="20" class="search-leading" />
          <input
            v-model="keyword"
            class="hero-input"
            placeholder="输入歌名、歌手或专辑关键词，回车搜索…"
            autocomplete="off"
            @focus="suggestions.length && (suggestVisible = true)"
            @keyup.enter="runSearch()"
          />
          <button v-if="keyword" class="clear-input" @click="keyword = ''"><Icon name="close" :size="16" /></button>
          <button class="ui-btn primary search-btn" :disabled="searching" @click="runSearch()">
            {{ searching ? '搜索中…' : '搜索' }}
          </button>
          <div v-if="suggestVisible" class="suggest-dropdown card">
            <button v-for="item in suggestions" :key="item" class="suggest-item" @mousedown.prevent="chooseSuggestion(item)">
              <Icon name="search" :size="14" /><span class="line-clamp-1">{{ item }}</span>
            </button>
          </div>
        </div>

        <div v-if="searchHistory.length" class="quick-tags-row">
          <span class="quick-label">最近搜索</span>
          <button v-for="item in searchHistory.slice(0, 8)" :key="item" class="chip" @click="runSearch(item)">{{ item }}</button>
          <button class="chip clear-chip" title="清空搜索历史" @click="clearHistory">清空</button>
        </div>
        <div v-if="store.showHotSearch && hotWords.length" class="quick-tags-row">
          <span class="quick-label"><Icon name="fire" :size="14" style="color:var(--primary)" /> 热门搜索</span>
          <button v-for="(item, i) in hotWords" :key="item" class="chip hot-chip" :class="{ hot: i < 3 }" @click="runSearch(item)">
            <em>{{ i + 1 }}</em>{{ item }}
          </button>
        </div>
      </div>
    </section>

    <section v-if="searched" class="results-section">
      <div class="section-head">
        <div class="result-summary">
          <h2>「{{ searchedQuery }}」的搜索结果</h2>
          <span class="muted">{{ searchedSource === 'all' ? '聚合音源' : sourceName(searchedSource) }} · {{ searchedType === 'music' ? `${songResults.length} 首歌曲` : `${playlistResults.length} 个歌单` }}</span>
        </div>
        <div class="result-actions">
          <div class="segmented compact-type">
            <button v-for="t in typeTabs" :key="t.id" :class="{ active: store.searchType === t.id }" @click="setSearchType(t.id)">{{ t.label }}</button>
          </div>
          <button v-if="searchedType === 'music' && songResults.length" class="ui-btn primary" @click="playAll(songResults)">
            <Icon name="play" :size="15" /> 播放全部
          </button>
        </div>
      </div>

      <template v-if="searchedType === 'music'">
        <SongList :songs="songResults" :loading="searching" :empty-text="hasMore ? '正在聚合各音源结果…' : '没有找到相关歌曲，试试切换音源'" />
      </template>
      <template v-else>
        <div v-if="searching" class="loading-box card"><span class="spinner"></span>正在搜索歌单…</div>
        <div v-else-if="playlistResults.length" class="playlist-grid">
          <PlaylistCard v-for="item in playlistResults" :key="item.source + '_' + item.id" :item="item" @open="openPlaylist" @play="playPlaylist" />
        </div>
        <div v-else class="empty-state card"><p>没有找到相关歌单，试试切换音源</p></div>
      </template>

      <div v-if="searched && !searching && (searchedType === 'music' ? songResults.length : playlistResults.length)" class="load-more-row">
        <button v-if="hasMore" class="ui-btn" :disabled="loadingMore" @click="loadMore">
          <span v-if="loadingMore" class="spinner"></span>{{ loadingMore ? '加载中…' : '加载更多' }}
        </button>
        <span v-else class="faint">已加载全部结果</span>
      </div>
    </section>

    <section v-else class="discover-section">
      <div class="section-head">
        <h2>热门歌单推荐</h2>
        <router-link to="/playlists" class="more-link">查看全部 <Icon name="chevron-right" :size="14" /></router-link>
      </div>
      <div v-if="recommendLoading" class="loading-box card"><span class="spinner"></span>正在加载推荐…</div>
      <div v-else class="playlist-grid">
        <PlaylistCard v-for="item in recommendPlaylists" :key="item.source + '_' + item.id" :item="item" @open="openPlaylist" @play="playPlaylist" />
      </div>

      <div class="board-entry-banner card">
        <div>
          <h3><Icon name="trophy" :size="20" /> 不知道听什么？看看实时排行榜</h3>
          <p>热歌榜、新歌榜、飙升榜、欧美榜、日韩榜一站直达</p>
        </div>
        <div class="board-entry-actions">
          <button class="ui-btn soft" @click="router.push('/boards?source=kw')">小蜗热榜</button>
          <button class="ui-btn soft" @click="router.push('/boards?source=tx')">小秋热榜</button>
          <button class="ui-btn soft" @click="router.push('/boards?source=wy')">小芸热榜</button>
          <button class="ui-btn primary" @click="router.push('/boards')">全部榜单 <Icon name="chevron-right" :size="15" /></button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.search-hero { position: relative; border-radius: 22px; padding: 34px 34px 28px; overflow: hidden; margin-bottom: 28px;
  background: linear-gradient(125deg, var(--card) 0%, var(--primary-soft) 100%); border: 1px solid var(--border); }
.search-hero::after { content: '♪'; position: absolute; right: 40px; top: -30px; font-size: 190px; color: var(--primary); opacity: .07; transform: rotate(-12deg); pointer-events: none; }
.hero-copy { position: relative; z-index: 1; margin-bottom: 22px; }
.hero-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; color: var(--primary); background: var(--card); padding: 5px 11px; border-radius: 999px; margin-bottom: 12px; }
.hero-copy h2 { margin: 0; font-size: 30px; letter-spacing: -1px; font-weight: 850; }
.hero-copy p { margin: 8px 0 0; color: var(--sub); font-size: 14px; }
.search-box-card { position: relative; z-index: 2; background: var(--card); border-radius: 16px; padding: 16px; box-shadow: var(--shadow); border: 1px solid var(--border); max-width: 980px; }
.search-top-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 12px; }
.source-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.search-input-row { position: relative; display: flex; align-items: center; gap: 10px; background: var(--input); border-radius: 14px; padding: 6px 6px 6px 14px; border: 1px solid var(--border);
  &:focus-within { border-color: var(--primary); background: var(--card); } }
.search-leading { color: var(--primary); }
.hero-input { flex: 1; min-width: 0; height: 38px; border: none; background: transparent; outline: none; font-size: 15px; }
.clear-input { border: none; background: transparent; color: var(--faint); display: flex; padding: 6px; }
.search-btn { height: 40px; padding: 0 26px; }
.suggest-dropdown { position: absolute; left: 0; right: 0; top: calc(100% + 8px); z-index: 30; padding: 6px; box-shadow: var(--shadow); background: var(--card); max-height: 340px; overflow-y: auto; }
.suggest-item { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: none; background: transparent; border-radius: 8px; text-align: left; font-size: 13px;
  .icon { color: var(--faint); } &:hover { background: var(--primary-soft); color: var(--primary); } }
.quick-tags-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; margin-top: 12px; }
.quick-label { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--sub); margin-right: 4px; }
.hot-chip em { font-style: normal; font-size: 11px; opacity: .7; }
.hot-chip.hot { color: var(--danger); background: rgba(224,92,92,.08); }
.clear-chip { background: transparent; color: var(--faint); }
.playlist-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: 22px 18px; }
.result-summary { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; .muted { font-size: 12px; } }
.result-actions { display: flex; align-items: center; gap: 10px; }
.load-more-row { display: flex; justify-content: center; padding: 22px 0 8px; color: var(--faint); font-size: 12px; }
.more-link { display: inline-flex; align-items: center; gap: 2px; font-size: 13px; color: var(--primary); }
.board-entry-banner { margin-top: 30px; padding: 24px 26px; display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap;
  h3 { margin: 0; display: flex; align-items: center; gap: 8px; font-size: 18px; .icon { color: var(--primary); } }
  p { margin: 8px 0 0; font-size: 13px; color: var(--sub); } }
.board-entry-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

@media (max-width: 767px) {
  .search-hero { padding: 20px 14px 16px; margin-bottom: 22px; border-radius: 18px; }
  .hero-copy h2 { font-size: 23px; }
  .hero-copy p { font-size: 12px; }
  .search-box-card { padding: 12px; }
  .search-btn { padding: 0 18px; }
  .playlist-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 12px; }
  .result-summary h2 { font-size: 17px; }
}
</style>
