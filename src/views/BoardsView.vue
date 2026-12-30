<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, setBoardSource } from '../store/index.js'
import { getBoardsBySource, getBoardSongsBySource } from '../api/index.js'
import { SOURCE_IDS, sourceName } from '../common/sources.js'
import { playAll, playListAt } from '../core/player.js'
import { addManyToDefaultList } from '../store/index.js'
import { toast } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'
import SongList from '../components/SongList.vue'

const route = useRoute()
const router = useRouter()
const sources = SOURCE_IDS.map((id) => ({ id, name: sourceName(id) }))
const PREFERRED_BOARDS = { kw: '93', kg: '8888', tx: '26', wy: '19723756', mg: '27553319' }

const boardList = ref([])
const selectedBoard = ref(null)
const songs = ref([])
const boardLoading = ref(false)
const songLoading = ref(false)
const boardKeyword = ref('')
let listToken = 0
let songsToken = 0

const filteredBoards = computed(() => {
  const kw = boardKeyword.value.trim().toLowerCase()
  if (!kw) return boardList.value
  return boardList.value.filter((b) => b.name.toLowerCase().includes(kw))
})

async function loadBoards() {
  const source = store.boardSource
  const token = ++listToken
  boardLoading.value = true
  boardList.value = []
  selectedBoard.value = null
  songs.value = []
  try {
    const list = await getBoardsBySource(source)
    if (token !== listToken) return
    boardList.value = list
    const preferred = list.find((b) => b.bangid === PREFERRED_BOARDS[source]) || list[0]
    if (preferred) selectBoard(preferred)
    else boardLoading.value = false
  } catch (error) {
    if (token !== listToken) return
    boardLoading.value = false
    toast(error?.message || '榜单列表加载失败', 'error')
  }
}

async function selectBoard(board) {
  if (!board) return
  selectedBoard.value = board
  boardLoading.value = false
  const token = ++songsToken
  songLoading.value = true
  try {
    const data = await getBoardSongsBySource(store.boardSource, board.bangid)
    if (token !== songsToken) return
    songs.value = data.songs || []
  } catch (error) {
    if (token !== songsToken) return
    songs.value = []
    toast('榜单歌曲加载失败：' + (error?.message || ''), 'error')
  } finally {
    if (token === songsToken) songLoading.value = false
  }
}

function changeSource(id) {
  if (store.boardSource === id) return
  setBoardSource(id)
  router.replace({ path: '/boards', query: id === 'kw' ? {} : { source: id } })
  loadBoards()
}

function addAll() {
  const added = addManyToDefaultList(songs.value)
  toast(added ? `已添加 ${added} 首到默认列表` : '这些歌曲已在默认列表中')
}

onMounted(() => {
  const initial = String(route.query.source || '')
  if (SOURCE_IDS.includes(initial) && initial !== store.boardSource) setBoardSource(initial)
  loadBoards()
})
</script>

<template>
  <div class="page-wrap boards-page">
    <div class="board-source-bar card">
      <div class="source-tabs">
        <button v-for="s in sources" :key="s.id" class="source-tab" :class="{ active: store.boardSource === s.id }" @click="changeSource(s.id)">
          {{ s.name }}
        </button>
      </div>
      <p class="muted">五大平台官方榜单实时同步</p>
    </div>

    <div class="boards-layout">
      <aside class="board-sidebar card">
        <div class="board-side-head">
          <h3>选择榜单</h3>
          <input v-model="boardKeyword" class="input board-search" placeholder="筛选榜单" />
        </div>
        <div class="board-items">
          <button v-for="board in filteredBoards" :key="board.id" class="board-item" :class="{ active: selectedBoard?.id === board.id }" @click="selectBoard(board)">
            <Icon name="music" :size="14" /><span class="line-clamp-1">{{ board.name }}</span>
          </button>
          <div v-if="!filteredBoards.length && !boardLoading" class="empty-side">暂无榜单</div>
        </div>
      </aside>

      <div class="board-main">
        <div class="board-mobile-select">
          <div class="mobile-chips">
            <button v-for="board in boardList" :key="board.id" class="chip" :class="{ active: selectedBoard?.id === board.id }" @click="selectBoard(board)">{{ board.name }}</button>
          </div>
        </div>

        <div class="board-hero card">
          <div class="board-hero-icon"><Icon name="trophy" :size="34" /></div>
          <div class="board-hero-info">
            <span class="board-source-tag">{{ sourceName(store.boardSource) }} · 官方榜单</span>
            <h2>{{ selectedBoard?.name || '选择榜单' }}</h2>
            <p class="muted">{{ songs.length ? `共 ${songs.length} 首歌曲 · 点击单曲加入默认列表并播放` : '正在为你加载榜单曲目…' }}</p>
          </div>
          <div class="board-hero-actions">
            <button class="ui-btn soft" :disabled="!songs.length" @click="addAll"><Icon name="plus" :size="15" />添加全部</button>
            <button class="ui-btn primary" :disabled="!songs.length" @click="playAll(songs)"><Icon name="play" :size="15" />播放全部</button>
          </div>
        </div>

        <SongList :songs="songs" :loading="songLoading" empty-text="榜单歌曲加载失败或暂为空" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.board-source-bar { padding: 14px 18px; margin-bottom: 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; p { margin: 0; font-size: 12px; } }
.source-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.source-tab { height: 36px; padding: 0 18px; border-radius: 10px; border: none; background: var(--input); color: var(--sub); font-size: 13px; font-weight: 600;
  &.active { background: var(--primary); color: #fff; } }
.boards-layout { display: grid; grid-template-columns: 236px minmax(0, 1fr); gap: 20px; align-items: start; }
.board-sidebar { position: sticky; top: 84px; max-height: calc(100vh - 180px); display: flex; flex-direction: column; overflow: hidden; }
.board-side-head { padding: 16px 14px 10px; border-bottom: 1px solid var(--border); h3 { margin: 0 0 10px; font-size: 15px; } }
.board-search { width: 100%; height: 34px; font-size: 12px; }
.board-items { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 2px; }
.board-item { display: flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 10px; border: none; background: transparent; border-radius: 8px; font-size: 12px; color: var(--sub); text-align: left;
  span { flex: 1; } &:hover { background: var(--primary-soft); color: var(--primary); } &.active { background: var(--primary-soft); color: var(--primary); font-weight: 700; } }
.empty-side { padding: 20px; text-align: center; color: var(--faint); font-size: 12px; }
.board-mobile-select { display: none; }
.board-hero { display: flex; align-items: center; gap: 18px; padding: 24px; margin-bottom: 18px; background: linear-gradient(120deg, var(--card), var(--primary-soft)); }
.board-hero-icon { width: 72px; height: 72px; border-radius: 20px; background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 10px 24px rgba(0,0,0,.1); }
.board-hero-info { flex: 1; min-width: 0; }
.board-source-tag { font-size: 12px; color: var(--primary); font-weight: 700; }
.board-hero-info h2 { margin: 6px 0 6px; font-size: 25px; letter-spacing: -.5px; }
.board-hero-info p { margin: 0; font-size: 12px; }
.board-hero-actions { display: flex; gap: 10px; flex-shrink: 0; }
@media (max-width: 900px) {
  .boards-layout { grid-template-columns: 1fr; }
  .board-sidebar { display: none; }
  .board-mobile-select { display: block; margin-bottom: 14px; }
  .mobile-chips { display: flex; gap: 7px; overflow-x: auto; padding-bottom: 4px; }
  .board-hero { flex-wrap: wrap; padding: 18px; gap: 12px; }
  .board-hero-icon { width: 54px; height: 54px; border-radius: 15px; }
  .board-hero-info h2 { font-size: 20px; }
  .board-hero-actions { width: 100%; }
}
</style>
