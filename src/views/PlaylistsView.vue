<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { store, setPlaylistSource } from '../store/index.js'
import { getPlaylists, getPlaylistTags } from '../api/index.js'
import { ALL_SOURCE, SOURCE_IDS, sourceName } from '../common/sources.js'
import { toast } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'
import PlaylistCard from '../components/PlaylistCard.vue'

const router = useRouter()
const sources = [ALL_SOURCE, ...SOURCE_IDS.map((id) => ({ id, name: sourceName(id) }))]
const sorts = [{ id: 'rec', name: '推荐' }, { id: 'hot', name: '最热' }, { id: 'new', name: '最新' }]

const playlists = ref([])
const loading = ref(false)
const loadingMore = ref(false)
const hasMore = ref(true)
const page = ref(1)
const sort = ref('hot')
const selectedTag = ref(null)
const filterVisible = ref(false)
const tagGroups = ref([])
const tagsLoading = ref(false)
let loadToken = 0

const filterTitle = computed(() => selectedTag.value ? selectedTag.value.name : '全部分类')

async function loadPlaylists(reset = true) {
  if (!reset && (loading.value || loadingMore.value || !hasMore.value)) return
  const token = reset ? ++loadToken : loadToken
  const targetPage = reset ? 1 : page.value + 1
  if (reset) { loading.value = true; playlists.value = []; hasMore.value = true }
  else loadingMore.value = true
  try {
    const list = await getPlaylists(store.playlistSource, selectedTag.value ? 'hot' : sort.value, selectedTag.value ? selectedTag.value.id : '', targetPage)
    if (token !== loadToken) return
    if (reset) playlists.value = list
    else {
      const seen = new Set(playlists.value.map((p) => p.source + '|' + p.id))
      const fresh = list.filter((p) => !seen.has(p.source + '|' + p.id))
      playlists.value = playlists.value.concat(fresh)
      if (!fresh.length) hasMore.value = false
    }
    page.value = targetPage
    if (store.playlistSource !== 'all' && list.length < 30) hasMore.value = false
    if (store.playlistSource === 'all' && !list.length) hasMore.value = false
  } catch (error) {
    if (token === loadToken) {
      if (reset) playlists.value = []
      hasMore.value = false
      toast(error?.message || '歌单加载失败', 'error')
    }
  } finally {
    if (token === loadToken) { loading.value = false; loadingMore.value = false }
  }
}

function changeSort(id) {
  if (sort.value === id) return
  sort.value = id
  selectedTag.value = null
  loadPlaylists(true)
}

function changeSource(id) {
  if (store.playlistSource === id) return
  setPlaylistSource(id)
  selectedTag.value = null
  loadPlaylists(true)
}

async function openFilter() {
  filterVisible.value = true
  if (tagGroups.value.length || tagsLoading.value) return
  tagsLoading.value = true
  try {
    tagGroups.value = await getPlaylistTags(store.playlistSource)
  } catch {
    tagGroups.value = []
  } finally {
    tagsLoading.value = false
  }
}

function applyTag(tag) {
  selectedTag.value = tag ? { id: String(tag.id), name: tag.name } : null
  filterVisible.value = false
  loadPlaylists(true)
}

function openPlaylist(item) {
  router.push({ name: 'playlist-detail', params: { source: item.source, id: item.id }, query: { name: item.name } })
}
function playPlaylist(item) {
  router.push({ name: 'playlist-detail', params: { source: item.source, id: item.id }, query: { name: item.name, autoplay: '1' } })
}

watch(() => store.playlistSource, () => { tagGroups.value = [] })
onMounted(() => loadPlaylists(true))
</script>

<template>
  <div class="page-wrap">
    <div class="filter-bar card">
      <div class="filter-row">
        <span class="filter-label">音源</span>
        <div class="chip-row">
          <button v-for="s in sources" :key="s.id" class="chip" :class="{ active: store.playlistSource === s.id }" @click="changeSource(s.id)">{{ s.name }}</button>
        </div>
      </div>
      <div class="filter-row">
        <span class="filter-label">排序</span>
        <div class="chip-row">
          <button v-for="s in sorts" :key="s.id" class="chip" :class="{ active: sort === s.id && !selectedTag }" @click="changeSort(s.id)">{{ s.name }}</button>
        </div>
        <button class="ui-btn sm soft filter-trigger" @click="openFilter"><Icon name="filter" :size="14" />{{ filterTitle }}</button>
        <button v-if="selectedTag" class="ui-btn sm icon" title="清除筛选" @click="applyTag(null)"><Icon name="close" :size="15" /></button>
      </div>
    </div>

    <div class="section-head list-head">
      <h2>{{ store.playlistSource === 'all' ? '聚合歌单' : sourceName(store.playlistSource) + '歌单' }}<span v-if="selectedTag"> · {{ selectedTag.name }}</span></h2>
      <span class="muted count-text">已展示 {{ playlists.length }} 个</span>
    </div>

    <div v-if="loading" class="loading-box card"><span class="spinner"></span>正在加载精选歌单…</div>
    <template v-else>
      <div v-if="playlists.length" class="playlist-grid">
        <PlaylistCard v-for="item in playlists" :key="item.source + '_' + item.id" :item="item" @open="openPlaylist" @play="playPlaylist" />
      </div>
      <div v-else class="empty-state card"><div class="empty-icon"><Icon name="grid" :size="28" /></div><p>当前条件下暂无歌单</p></div>
      <div v-if="playlists.length" class="load-more">
        <button v-if="hasMore" class="ui-btn" :disabled="loadingMore" @click="loadPlaylists(false)">{{ loadingMore ? '加载中…' : '加载更多歌单' }}</button>
        <span v-else class="faint">没有更多了</span>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="filterVisible" class="drawer-mask" @click.self="filterVisible = false">
        <div class="drawer-panel filter-drawer">
          <div class="drawer-head">
            <div><h3>歌单分类筛选</h3><p>选择一个标签筛选歌单</p></div>
            <button class="ui-btn icon" @click="filterVisible = false"><Icon name="close" /></button>
          </div>
          <div class="drawer-body">
            <div class="tag-group">
              <div class="group-title">快捷</div>
              <div class="tag-chips"><button class="chip" :class="{ active: !selectedTag }" @click="applyTag(null)">全部</button></div>
            </div>
            <div v-if="tagsLoading" class="loading-box"><span class="spinner"></span>标签加载中…</div>
            <div v-for="group in tagGroups" :key="group.name" class="tag-group">
              <div class="group-title">{{ group.name }}</div>
              <div class="tag-chips">
                <button v-for="tag in group.tags" :key="tag.id" class="chip" :class="{ active: selectedTag?.id === String(tag.id) }" @click="applyTag(tag)">{{ tag.name }}</button>
              </div>
            </div>
            <div v-if="!tagsLoading && !tagGroups.length" class="empty-state"><p>该音源暂不支持标签筛选</p></div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped lang="scss">
.filter-bar { padding: 16px 18px; margin-bottom: 22px; display: flex; flex-direction: column; gap: 12px; }
.filter-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.filter-label { width: 34px; font-size: 13px; color: var(--faint); flex-shrink: 0; }
.chip-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.filter-trigger { margin-left: 4px; }
.list-head h2 { font-size: 19px; }
.count-text { font-size: 12px; }
.playlist-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 24px 18px; }
.load-more { display: flex; justify-content: center; padding: 30px 0 10px; font-size: 12px; }
.drawer-head { display: flex; align-items: center; justify-content: space-between; padding: 20px; border-bottom: 1px solid var(--border);
  h3 { margin: 0; font-size: 17px; } p { margin: 4px 0 0; font-size: 12px; color: var(--sub); } }
.drawer-body { flex: 1; overflow-y: auto; padding: 18px 20px; }
.tag-group { margin-bottom: 20px; }
.group-title { font-size: 12px; color: var(--faint); margin-bottom: 10px; font-weight: 600; }
.tag-chips { display: flex; flex-wrap: wrap; gap: 8px; }
@media (max-width: 767px) {
  .playlist-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 12px; }
  .filter-label { width: auto; }
}
</style>
