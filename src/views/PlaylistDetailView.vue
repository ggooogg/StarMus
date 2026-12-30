<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, addManyToDefaultList } from '../store/index.js'
import { getPlaylistDetail } from '../api/index.js'
import { playAll, playListAt } from '../core/player.js'
import { sourceName } from '../common/sources.js'
import { toast } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'
import CoverImage from '../components/CoverImage.vue'
import SongList from '../components/SongList.vue'

const route = useRoute()
const router = useRouter()
const source = computed(() => String(route.params.source || 'kw'))
const playlistId = computed(() => String(route.params.id || ''))
const detail = ref({ title: String(route.query.name || '歌单详情'), img: '', desc: '', author: '', playCount: '', songs: [] })
const loading = ref(true)
const errorText = ref('')
const keyword = ref('')
const descExpanded = ref(false)
let loadToken = 0
let autoplayConsumed = false

const filteredSongs = computed(() => {
  const q = keyword.value.trim().toLowerCase()
  if (!q) return detail.value.songs
  return detail.value.songs.filter((s) => `${s.name} ${s.singer} ${s.albumName || ''}`.toLowerCase().includes(q))
})

async function loadDetail() {
  const token = ++loadToken
  loading.value = true
  errorText.value = ''
  try {
    const data = await getPlaylistDetail(source.value, playlistId.value)
    if (token !== loadToken) return
    detail.value = data
    store.detailTitle = data.title || String(route.query.name || '歌单')
    store.detailSongs = data.songs || []
    if (route.query.autoplay === '1' && !autoplayConsumed && data.songs?.length) {
      autoplayConsumed = true
      playAll(data.songs)
    }
  } catch (error) {
    if (token !== loadToken) return
    errorText.value = error?.message || '歌单加载失败'
  } finally {
    if (token === loadToken) loading.value = false
  }
}

function addAll() {
  const added = addManyToDefaultList(detail.value.songs)
  toast(added ? `已添加 ${added} 首歌曲到默认列表` : '所有歌曲已在默认列表中')
}

onMounted(loadDetail)
watch(() => [route.params.source, route.params.id], loadDetail)
onBeforeUnmount(() => { store.detailTitle = '' })
</script>

<template>
  <div class="page-wrap">
    <button class="ui-btn back-btn" @click="router.back()"><Icon name="arrow-left" :size="15" />返回</button>

    <div class="detail-hero card">
      <div class="detail-cover"><CoverImage :src="detail.img" :alt="detail.title" radius="16px" :icon-size="48" /></div>
      <div class="detail-info">
        <div class="detail-tags"><span class="tag">{{ sourceName(detail.source || source) }}</span><span class="muted">{{ detail.total || detail.songs.length }} 首歌曲</span></div>
        <h2>{{ detail.title || '歌单详情' }}</h2>
        <p class="author muted">
          <template v-if="detail.author">歌手/创建者：{{ detail.author }} · </template>
          <template v-if="detail.playCount">播放 {{ detail.playCount }} 次</template>
        </p>
        <p v-if="detail.desc" class="desc muted" :class="{ expanded: descExpanded }" @click="descExpanded = !descExpanded">{{ detail.desc }}</p>
        <div class="detail-actions">
          <button class="ui-btn primary" :disabled="!detail.songs.length" @click="playAll(detail.songs)"><Icon name="play" :size="16" />播放全部</button>
          <button class="ui-btn soft" :disabled="!detail.songs.length" @click="addAll"><Icon name="plus" :size="16" />添加全部到默认列表</button>
          <button class="ui-btn" @click="loadDetail"><Icon name="refresh" :size="15" />刷新</button>
        </div>
      </div>
    </div>

    <div class="detail-filter-row">
      <div class="filter-box">
        <Icon name="search" :size="16" />
        <input v-model="keyword" placeholder="在歌单内搜索歌名或歌手…" />
        <button v-if="keyword" class="clear-input" @click="keyword = ''"><Icon name="close" :size="14" /></button>
      </div>
      <span class="muted">{{ keyword ? `匹配 ${filteredSongs.length} 首` : `共 ${detail.songs.length} 首` }}</span>
    </div>

    <SongList v-if="!errorText" :songs="filteredSongs" :loading="loading" list-id="detail" empty-text="没有找到匹配的歌曲" />
    <div v-else class="empty-state card">
      <div class="empty-icon"><Icon name="alert" :size="28" /></div>
      <h3>歌单加载失败</h3>
      <p>{{ errorText }}</p>
      <button class="ui-btn primary" @click="loadDetail">重新加载</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.back-btn { margin-bottom: 16px; }
.detail-hero { display: flex; gap: 26px; padding: 26px; margin-bottom: 18px; background: linear-gradient(125deg, var(--card), var(--primary-soft)); }
.detail-cover { width: 180px; height: 180px; flex-shrink: 0; box-shadow: var(--shadow); border-radius: 16px; }
.detail-info { flex: 1; min-width: 0; }
.detail-tags { display: flex; align-items: center; gap: 10px; font-size: 12px; }
.detail-info h2 { margin: 10px 0 8px; font-size: 26px; line-height: 1.3; letter-spacing: -.5px; }
.author { margin: 0 0 8px; font-size: 13px; }
.desc { margin: 0 0 14px; font-size: 12px; line-height: 1.7; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; &.expanded { display: block; } }
.detail-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.detail-filter-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; font-size: 12px; }
.filter-box { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 11px; background: var(--card); border: 1px solid var(--border); color: var(--faint); width: min(420px, 100%);
  input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; font-size: 13px; color: var(--text); } }
.clear-input { border: none; background: transparent; color: var(--faint); display: flex; }
@media (max-width: 767px) {
  .detail-hero { flex-direction: column; padding: 18px; gap: 16px; }
  .detail-cover { width: 132px; height: 132px; }
  .detail-info h2 { font-size: 21px; }
}
</style>
