<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store } from '../store/index.js'
import { getComments, getHotComments } from '../api/index.js'
import { playSongToDefault } from '../core/player.js'
import { toast } from '../lib/feedback.js'
import { songFromQuery } from '../lib/song.js'
import Icon from '../components/Icon.vue'
import CoverImage from '../components/CoverImage.vue'

const route = useRoute()
const router = useRouter()

const song = computed(() => {
  const fromQuery = songFromQuery(route.query)
  if (fromQuery && (!store.commentSong || String(store.commentSong.id) === String(fromQuery.id))) return { ...store.commentSong, ...fromQuery }
  return store.commentSong || fromQuery
})

const tab = ref('hot')
const list = ref([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const hasMore = ref(false)
let loadToken = 0

async function loadComments(reset = true) {
  if (!song.value) return
  if (song.value.source !== 'kw') return
  const token = reset ? ++loadToken : loadToken
  const targetPage = reset ? 1 : page.value + 1
  if (reset) { loading.value = true; list.value = []; page.value = 1 }
  else loadingMore.value = true
  try {
    const data = tab.value === 'hot'
      ? await getHotComments(song.value, targetPage, 50)
      : await getComments(song.value, targetPage, 20)
    if (token !== loadToken) return
    list.value = reset ? data.list : list.value.concat(data.list)
    total.value = data.total || list.value.length
    page.value = targetPage
    hasMore.value = tab.value === 'latest' && data.list.length >= data.limit && list.value.length < total.value
  } catch (error) {
    if (token === loadToken) toast(error?.message || '评论加载失败', 'error')
  } finally {
    if (token === loadToken) { loading.value = false; loadingMore.value = false }
  }
}

function changeTab(value) {
  if (tab.value === value) return
  tab.value = value
  loadComments(true)
}

watch(song, () => { tab.value = 'hot'; loadComments(true) }, { immediate: true })
</script>

<template>
  <div class="page-wrap comment-page">
    <button class="ui-btn back-btn" @click="router.back()"><Icon name="arrow-left" :size="15" />返回</button>

    <template v-if="song">
      <div class="comment-song-bar card">
        <div class="cs-cover"><CoverImage :src="song.pic" radius="12px" /></div>
        <div class="cs-info">
          <h2 class="line-clamp-1">{{ song.name }}</h2>
          <p class="muted line-clamp-1">{{ song.singer || '未知歌手' }} · {{ song.source === 'kw' ? '小蜗音乐' : '非小蜗音源' }}</p>
        </div>
        <button class="ui-btn primary" @click="playSongToDefault(song)"><Icon name="play" :size="15" />播放</button>
      </div>

      <div v-if="song.source !== 'kw'" class="empty-state card">
        <div class="empty-icon"><Icon name="message" :size="28" /></div>
        <h3>该音源暂不支持评论</h3>
        <p>当前仅「小蜗（酷我）」音源提供评论数据，你可以在小蜗音源下搜索同名歌曲后查看评论。</p>
      </div>

      <template v-else>
        <div class="comment-tabs-row">
          <div class="segmented">
            <button :class="{ active: tab === 'hot' }" @click="changeTab('hot')">热门评论</button>
            <button :class="{ active: tab === 'latest' }" @click="changeTab('latest')">最新评论</button>
          </div>
          <span class="muted">{{ total }} 条评论</span>
        </div>

        <div v-if="loading" class="loading-box card"><span class="spinner"></span>评论加载中…</div>
        <div v-else class="comment-list card">
          <div v-for="item in list" :key="item.id" class="comment-item">
            <div class="avatar"><CoverImage :src="item.avatar" radius="50%" :icon-size="20" /></div>
            <div class="comment-body">
              <div class="comment-user">{{ item.userName || '匿名用户' }}</div>
              <div class="comment-text">{{ item.text }}</div>
              <div v-if="item.replies?.length" class="reply-box">
                <div v-for="reply in item.replies" :key="reply.id" class="reply-item">
                  <strong>{{ reply.userName }}：</strong>{{ reply.text }}
                </div>
              </div>
              <div class="comment-meta"><span>{{ item.timeStr }}</span><span class="like-count">♥ {{ item.likedCount || 0 }}</span></div>
            </div>
          </div>
          <div v-if="!list.length" class="empty-state"><p>还没有评论，来抢沙发吧</p></div>
        </div>
        <div v-if="!loading && list.length" class="load-more-row">
          <button v-if="hasMore" class="ui-btn" :disabled="loadingMore" @click="loadComments(false)">{{ loadingMore ? '加载中…' : '加载更多' }}</button>
          <span v-else class="faint">已展示全部评论</span>
        </div>
      </template>
    </template>

    <div v-else class="empty-state card">
      <div class="empty-icon"><Icon name="message" :size="28" /></div>
      <h3>未找到歌曲信息</h3>
      <p>请先从搜索结果或播放器点击「评论」进入</p>
      <button class="ui-btn primary" @click="router.push('/search')">去搜索</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.comment-page { max-width: 960px; }
.back-btn { margin-bottom: 16px; }
.comment-song-bar { display: flex; align-items: center; gap: 16px; padding: 18px 20px; margin-bottom: 18px; }
.cs-cover { width: 64px; height: 64px; flex-shrink: 0; }
.cs-info { flex: 1; min-width: 0; h2 { margin: 0 0 6px; font-size: 19px; } p { margin: 0; font-size: 12px; } }
.comment-tabs-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; font-size: 12px; }
.comment-list { padding: 6px 22px; }
.comment-item { display: flex; gap: 14px; padding: 20px 0; border-bottom: 1px solid var(--border); &:last-child { border-bottom: none; } }
.avatar { width: 42px; height: 42px; flex-shrink: 0; }
.comment-body { flex: 1; min-width: 0; }
.comment-user { font-size: 13px; font-weight: 700; color: var(--primary); }
.comment-text { margin-top: 7px; font-size: 14px; line-height: 1.7; color: var(--text); white-space: pre-wrap; word-break: break-word; }
.reply-box { margin-top: 10px; padding: 10px 12px; background: var(--input); border-radius: 10px; font-size: 12px; line-height: 1.65; color: var(--sub); }
.reply-item + .reply-item { margin-top: 5px; }
.reply-item strong { color: var(--text); }
.comment-meta { display: flex; justify-content: space-between; margin-top: 10px; font-size: 11px; color: var(--faint); }
.like-count { color: var(--sub); }
.load-more-row { display: flex; justify-content: center; padding: 22px 0; font-size: 12px; }
@media (max-width: 767px) { .comment-list { padding: 2px 14px; } }
</style>
