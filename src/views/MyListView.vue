<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  store, getUserList, getListNameById, setMylistActive, createUserList, deleteUserList,
  removeSongFromList, clearListById
} from '../store/index.js'
import { playAll, removeAt } from '../core/player.js'
import { toast } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'
import SongList from '../components/SongList.vue'

const route = useRoute()
const router = useRouter()
const activeId = ref(String(route.query.list || store.mylistActive || 'default'))
const filterText = ref('')
const createMode = ref(false)
const newListName = ref('')

const listTabs = computed(() => {
  const items = [
    { id: 'default', name: '默认列表', desc: '日常播放收藏', count: store.defaultList.length },
    { id: 'fav', name: '我的收藏', desc: '喜欢的单曲', count: store.favorites.length },
  ]
  store.userLists.forEach((l) => items.push({ id: l.id, name: l.name, desc: '自建歌单', count: l.songs.length }))
  return items
})

const currentListName = computed(() => getListNameById(activeId.value))
const rawSongs = computed(() => {
  if (activeId.value === 'default') return store.defaultList
  if (activeId.value === 'fav') return store.favorites
  if (activeId.value === 'queue') return store.playlist
  return getUserList(activeId.value)?.songs || []
})
const filteredSongs = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  if (!q) return rawSongs.value
  return rawSongs.value.filter((s) => `${s.name} ${s.singer} ${s.albumName || ''}`.toLowerCase().includes(q))
})

function selectList(id) {
  activeId.value = id
  if (id !== 'queue') setMylistActive(id)
  filterText.value = ''
  router.replace({ path: '/mylist', query: id === 'default' ? {} : { list: id } })
}

watch(() => route.query.list, (value) => {
  const id = String(value || 'default')
  if (id !== activeId.value) activeId.value = id
})

function onCreate() {
  const item = createUserList(newListName.value)
  newListName.value = ''
  createMode.value = false
  selectList(item.id)
  toast('已创建「' + item.name + '」')
}

function onDelete(list) {
  uni.showModal({
    title: '删除歌单',
    content: `确定删除「${list.name}」及其中 ${list.count} 首歌曲吗？`,
    success(res) {
      if (!res.confirm) return
      deleteUserList(list.id)
      if (activeId.value === list.id) selectList('default')
      toast('已删除歌单')
    },
  })
}

function onClear() {
  if (!rawSongs.value.length) return
  uni.showModal({
    title: '清空列表',
    content: `确定清空「${currentListName.value}」中的全部歌曲吗？`,
    success(res) {
      if (!res.confirm) return
      clearListById(activeId.value)
      toast('列表已清空')
    },
  })
}

function onRemove(song, index) {
  if (activeId.value === 'queue') {
    removeAt(index)
  } else {
    removeSongFromList(activeId.value, song)
  }
  toast('已移除')
}

onMounted(() => {
  if (activeId.value !== 'default' && activeId.value !== 'fav' && activeId.value !== 'queue' && !getUserList(activeId.value)) activeId.value = 'default'
})
</script>

<template>
  <div class="page-wrap">
    <div class="mylist-layout">
      <aside class="mylist-side card">
        <div class="side-title-row">
          <h3>我的列表</h3>
          <button class="ui-btn icon" title="新建列表" @click="createMode = !createMode"><Icon name="plus" :size="17" /></button>
        </div>
        <div v-if="createMode" class="create-box">
          <input v-model="newListName" class="input" placeholder="输入歌单名称" maxlength="30" @keyup.enter="onCreate" />
          <button class="ui-btn primary block" @click="onCreate">创建歌单</button>
        </div>
        <div class="mylist-items">
          <div v-for="list in listTabs" :key="list.id" class="mylist-item" :class="{ active: activeId === list.id }" @click="selectList(list.id)">
            <div class="item-icon"><Icon :name="list.id === 'fav' ? 'heart' : list.id === 'default' ? 'list' : 'music'" :size="17" /></div>
            <div class="item-info"><div class="item-name line-clamp-1">{{ list.name }}</div><div class="item-desc">{{ list.count }} 首 · {{ list.desc }}</div></div>
            <button v-if="list.id !== 'default' && list.id !== 'fav'" class="ui-btn icon del-btn" title="删除歌单" @click.stop="onDelete(list)"><Icon name="trash" :size="15" /></button>
          </div>
        </div>
        <div class="side-tip">列表与收藏自动保存在当前浏览器中</div>
      </aside>

      <div class="mylist-main">
        <div class="mobile-list-chips">
          <button v-for="list in listTabs" :key="list.id" class="chip" :class="{ active: activeId === list.id }" @click="selectList(list.id)">{{ list.name }} ({{ list.count }})</button>
        </div>
        <div class="mylist-toolbar card">
          <div class="toolbar-top">
            <div>
              <h2>{{ currentListName }}</h2>
              <p class="muted">共 {{ rawSongs.length }} 首歌曲<template v-if="filterText"> · 筛选出 {{ filteredSongs.length }} 首</template></p>
            </div>
            <div class="toolbar-actions">
              <button v-if="rawSongs.length" class="ui-btn danger sm" @click="onClear">清空</button>
              <button class="ui-btn primary" :disabled="!filteredSongs.length" @click="playAll(filteredSongs)"><Icon name="play" :size="15" />播放全部</button>
            </div>
          </div>
          <div class="filter-input-wrap">
            <Icon name="search" :size="16" />
            <input v-model="filterText" placeholder="在当前列表中按歌名、歌手搜索…" />
            <button v-if="filterText" class="clear-btn" @click="filterText = ''"><Icon name="close" :size="14" /></button>
          </div>
        </div>

        <SongList
          :songs="filteredSongs"
          :list-id="activeId"
          show-remove
          :empty-text="rawSongs.length ? '没有匹配的歌曲' : (activeId === 'fav' ? '还没有收藏歌曲，点击歌曲右侧 ♡ 即可收藏' : '列表还是空的，去搜索或歌单添加喜欢的歌曲吧')"
          @remove="onRemove"
        />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.mylist-layout { display: grid; grid-template-columns: 256px minmax(0, 1fr); gap: 20px; align-items: start; }
.mylist-side { position: sticky; top: 84px; overflow: hidden; }
.side-title-row { display: flex; align-items: center; justify-content: space-between; padding: 16px 16px 12px; h3 { margin: 0; font-size: 16px; } }
.create-box { padding: 0 14px 12px; display: flex; flex-direction: column; gap: 8px; .input { width: 100%; height: 36px; font-size: 12px; } .block { width: 100%; } }
.mylist-items { padding: 6px 8px; }
.mylist-item { display: flex; align-items: center; gap: 10px; padding: 11px 10px; border-radius: 11px; cursor: pointer;
  &:hover { background: var(--bg); }
  &.active { background: var(--primary-soft); .item-name, .item-icon { color: var(--primary); } } }
.item-icon { width: 34px; height: 34px; border-radius: 9px; background: var(--input); color: var(--sub); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.item-info { flex: 1; min-width: 0; }
.item-name { font-size: 13px; font-weight: 600; }
.item-desc { font-size: 11px; color: var(--faint); margin-top: 3px; }
.del-btn:hover { color: var(--danger) !important; background: rgba(224,92,92,.08) !important; }
.side-tip { padding: 12px 16px; font-size: 11px; color: var(--faint); border-top: 1px solid var(--border); }
.mobile-list-chips { display: none; }
.mylist-toolbar { padding: 20px 22px 18px; margin-bottom: 16px; }
.toolbar-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 16px;
  h2 { margin: 0; font-size: 22px; } p { margin: 5px 0 0; font-size: 12px; } }
.toolbar-actions { display: flex; align-items: center; gap: 8px; }
.filter-input-wrap { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 10px; background: var(--input); color: var(--faint); max-width: 420px;
  input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 13px; color: var(--text); } }
.clear-btn { border: none; background: transparent; color: var(--faint); display: flex; padding: 4px; }
@media (max-width: 900px) {
  .mylist-layout { grid-template-columns: 1fr; }
  .mylist-side { display: none; }
  .mobile-list-chips { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 12px; margin-bottom: 4px; }
  .mylist-toolbar { padding: 16px; }
  .toolbar-top h2 { font-size: 19px; }
}
</style>
