<script setup>
import { ref, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  store, closeSongMenu, toggleFavorite, isFavorite, getListSongsById, getListNameById,
  addSongToList, createUserList, removeSongFromList, findSongIndex, moveSongInList, isEditableList
} from '../store/index.js'
import { playSongToDefault, playListAt, playLater, removeAt, moveQueue } from '../core/player.js'
import { downloadSong } from '../common/download.js'
import { toast } from '../lib/feedback.js'
import { songRouteQuery } from '../lib/song.js'
import Icon from './Icon.vue'
import CoverImage from './CoverImage.vue'

const router = useRouter()
const panel = ref('main')
const newName = ref('')
const positionInput = ref('')

watch(() => store.menuVisible, (visible) => {
  if (visible) { panel.value = 'main'; newName.value = ''; positionInput.value = '' }
})

const song = computed(() => store.menuSong)
const context = computed(() => store.menuContext || {})
const realListId = computed(() => context.value.listId || '')

function close() { closeSongMenu() }

function playNow() {
  const list = context.value.songs
  const index = context.value.index
  if (Array.isArray(list) && list.length && Number.isInteger(index)) playListAt(list, index)
  else playSongToDefault(song.value)
  close()
}

function later() { playLater(song.value); toast('已插入下一首播放'); close() }
function addDefault() { addSongToList('default', song.value) ? toast('已加入默认列表') : toast('歌曲已在默认列表中'); close() }
function addTo(listId) {
  addSongToList(listId, song.value) ? toast('已添加到「' + getListNameById(listId) + '」') : toast('歌曲已存在于该列表')
  close()
}
function createAndAdd() {
  const item = createUserList(newName.value)
  addSongToList(item.id, song.value)
  newName.value = ''
  toast('已创建并添加到「' + item.name + '」')
  close()
}
function removeItem() {
  const listId = realListId.value
  if (listId === 'queue') {
    const list = store.playlist
    const idx = findSongIndex(list, song.value)
    if (idx > -1) removeAt(idx)
  } else if (isEditableList(listId)) {
    removeSongFromList(listId, song.value)
  }
  toast('已从列表移除')
  close()
}
function goComment() {
  close()
  store.commentSong = song.value
  router.push({ path: '/comment', query: songRouteQuery(song.value) })
}
function download() { close(); downloadSong(song.value) }

function targetIndex() {
  const list = realListId.value === 'queue' ? store.playlist : getListSongsById(realListId.value)
  return findSongIndex(list, song.value)
}
function applyMove(target) {
  const from = targetIndex()
  if (from < 0) { toast('未在列表中找到该歌曲'); return }
  const to = Math.max(0, target)
  if (realListId.value === 'queue') moveQueue(from, to)
  else moveSongInList(realListId.value, from, to)
  close()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="store.menuVisible && song" class="sheet-mask" @click.self="close">
      <div class="sheet-panel song-menu">
        <div class="menu-song-head">
          <div class="menu-cover"><CoverImage :src="song.pic" :alt="song.name" radius="10px" /></div>
          <div class="menu-song-info">
            <div class="menu-song-name line-clamp-1">{{ song.name }}</div>
            <div class="menu-song-singer line-clamp-1">{{ song.singer || '未知歌手' }}<template v-if="song.albumName"> · {{ song.albumName }}</template></div>
          </div>
          <button class="ui-btn icon" @click="close"><Icon name="close" /></button>
        </div>

        <template v-if="panel === 'main'">
          <div class="menu-list">
            <button class="menu-item" @click="playNow"><Icon name="play" />立即播放</button>
            <button class="menu-item" @click="later"><Icon name="clock" />稍后播放（下一首）</button>
            <button class="menu-item" @click="addDefault"><Icon name="plus" />添加到默认列表</button>
            <button class="menu-item" @click="panel = 'picker'"><Icon name="folder" />添加到列表…<Icon name="chevron-right" class="end" /></button>
            <button v-if="realListId === 'queue' || isEditableList(realListId)" class="menu-item" @click="panel = 'position'">
              <Icon name="list" />调整在列表中的位置<Icon name="chevron-right" class="end" />
            </button>
            <button class="menu-item" @click="download"><Icon name="download" />下载歌曲（{{ store.quality }}）</button>
            <button class="menu-item" @click="toggleFavorite(song); close()">
              <Icon :name="isFavorite(song) ? 'heart-filled' : 'heart'" :style="{ color: isFavorite(song) ? 'var(--danger)' : '' }" />
              {{ isFavorite(song) ? '取消收藏' : '收藏到我的收藏' }}
            </button>
            <button class="menu-item" @click="goComment"><Icon name="message" />查看评论<span v-if="song.source !== 'kw'" class="hint">（仅小蜗支持）</span></button>
            <button v-if="realListId === 'queue' || isEditableList(realListId)" class="menu-item danger" @click="removeItem">
              <Icon name="trash" />从当前列表移除
            </button>
          </div>
        </template>

        <template v-else-if="panel === 'picker'">
          <div class="sub-head"><button class="ui-btn icon" @click="panel = 'main'"><Icon name="chevron-left" /></button><strong>添加到列表</strong></div>
          <div class="menu-list">
            <button class="menu-item" @click="addTo('default')"><span>默认列表</span><span class="count">{{ store.defaultList.length }} 首</span></button>
            <button class="menu-item" @click="addTo('fav')"><span>我的收藏</span><span class="count">{{ store.favorites.length }} 首</span></button>
            <button v-for="list in store.userLists" :key="list.id" class="menu-item" @click="addTo(list.id)">
              <span class="line-clamp-1">{{ list.name }}</span><span class="count">{{ list.songs.length }} 首</span>
            </button>
          </div>
          <div class="create-row">
            <input v-model="newName" class="input" placeholder="新列表名称" maxlength="30" @keyup.enter="createAndAdd" />
            <button class="ui-btn primary" @click="createAndAdd">新建并添加</button>
          </div>
        </template>

        <template v-else>
          <div class="sub-head"><button class="ui-btn icon" @click="panel = 'main'"><Icon name="chevron-left" /></button><strong>调整位置</strong></div>
          <div class="menu-list">
            <button class="menu-item" @click="applyMove(0)">移到顶部</button>
            <button class="menu-item" @click="applyMove(targetIndex() - 1)">上移一位</button>
            <button class="menu-item" @click="applyMove(targetIndex() + 1)">下移一位</button>
            <button class="menu-item" @click="applyMove(99999)">移到底部</button>
          </div>
          <div class="create-row">
            <input v-model="positionInput" type="number" min="1" class="input" placeholder="输入目标位置（从 1 开始）" @keyup.enter="positionInput && applyMove(Number(positionInput) - 1)" />
            <button class="ui-btn primary" @click="applyMove(Number(positionInput || 1) - 1)">确定</button>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.song-menu { padding-bottom: calc(20px + env(safe-area-inset-bottom)); }
.menu-song-head { display: flex; align-items: center; gap: 12px; padding-bottom: 14px; border-bottom: 1px solid var(--border); margin-bottom: 8px; }
.menu-cover { width: 52px; height: 52px; flex-shrink: 0; }
.menu-song-info { flex: 1; min-width: 0; }
.menu-song-name { font-size: 16px; font-weight: 700; }
.menu-song-singer { margin-top: 4px; font-size: 12px; color: var(--sub); }
.menu-list { display: flex; flex-direction: column; }
.menu-item {
  display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 8px; border: none;
  background: transparent; border-radius: 10px; font-size: 14px; text-align: left; color: var(--text);
  &:hover { background: var(--primary-soft); color: var(--primary); }
  &.danger { color: var(--danger); }
  .end, .count { margin-left: auto; color: var(--faint); font-size: 12px; }
}
.hint { font-size: 11px; color: var(--faint); }
.sub-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 15px; }
.create-row { display: flex; gap: 8px; margin-top: 12px; padding-top: 14px; border-top: 1px solid var(--border); .input { flex: 1; min-width: 0; } }
</style>
