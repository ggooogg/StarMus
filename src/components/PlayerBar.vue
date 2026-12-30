<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, isFavorite, toggleFavorite } from '../store/index.js'
import { togglePlay, playNext, playPrev } from '../core/player.js'
import { toast, feedback } from '../lib/feedback.js'
import { formatTime as formatSec } from '../common/format.js'
import Icon from './Icon.vue'
import CoverImage from './CoverImage.vue'

const route = useRoute()
const router = useRouter()

const percent = computed(() => {
  if (!store.duration) return 0
  return Math.min(100, (store.progress / store.duration) * 100)
})
const currentLyric = computed(() => store.lyricLines[store.lyricIndex]?.text || '')

function openPlayer() {
  if (!store.current) return
  router.push('/player')
}
function onFav() {
  if (!store.current) return
  toast(toggleFavorite(store.current) ? '已加入我的收藏' : '已取消收藏')
}
</script>

<template>
  <div v-if="store.current && route.name !== 'player'" class="player-bar" @click="openPlayer">
    <div class="mini-progress"><div class="mini-progress-inner" :style="{ width: percent + '%' }"></div></div>
    <div class="bar-cover">
      <CoverImage :src="store.picUrl || store.current.pic" :alt="store.current.name" radius="10px" :icon-size="20" />
    </div>
    <div class="bar-info">
      <div class="bar-title line-clamp-1">{{ store.current.name }}</div>
      <div class="bar-sub line-clamp-1">{{ currentLyric || store.current.singer || '未知歌手' }}</div>
    </div>
    <div class="bar-controls" @click.stop>
      <button class="ui-btn icon prev-next" title="上一首" @click="playPrev"><Icon name="prev" :size="20" /></button>
      <button class="play-main" :title="store.playing ? '暂停' : '播放'" @click="togglePlay">
        <span v-if="store.loading" class="spinner light"></span>
        <Icon v-else :name="store.playing ? 'pause' : 'play'" :size="22" />
      </button>
      <button class="ui-btn icon prev-next" title="下一首" @click="playNext"><Icon name="next" :size="20" /></button>
      <button class="ui-btn icon desktop-only" title="收藏" @click="onFav">
        <Icon :name="isFavorite(store.current) ? 'heart-filled' : 'heart'" :size="18" :style="{ color: isFavorite(store.current) ? 'var(--danger)' : '' }" />
      </button>
      <button class="ui-btn icon" title="播放队列" @click="feedback.queueVisible = true"><Icon name="queue" :size="19" /></button>
      <button class="ui-btn icon desktop-only" title="展开播放器" @click="router.push('/player')"><Icon name="chevron-down" :size="19" style="transform:rotate(180deg)" /></button>
    </div>
    <div class="bar-time desktop-only">{{ formatSec(store.progress) }} / {{ formatSec(store.duration || store.current.duration) }}</div>
  </div>
</template>

<style scoped lang="scss">
.player-bar {
  position: fixed; left: 224px; right: 0; bottom: 0; z-index: 45; height: 72px;
  display: flex; align-items: center; gap: 14px; padding: 0 22px;
  background: var(--bar); backdrop-filter: blur(18px); border-top: 1px solid var(--border); cursor: pointer;
}
.mini-progress { position: absolute; left: 0; right: 0; top: -1px; height: 3px; background: transparent; }
.mini-progress-inner { height: 100%; background: var(--primary); transition: width .3s linear; }
.bar-cover { width: 48px; height: 48px; flex-shrink: 0; }
.bar-info { width: 220px; min-width: 0; }
.bar-title { font-size: 14px; font-weight: 700; }
.bar-sub { font-size: 12px; color: var(--sub); margin-top: 3px; }
.bar-controls { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.play-main {
  width: 42px; height: 42px; border-radius: 50%; border: none; background: var(--primary); color: #fff;
  display: flex; align-items: center; justify-content: center; margin: 0 4px; transition: transform .15s, background .15s;
  &:hover { transform: scale(1.06); background: var(--primary-hover); }
}
.spinner.light { border-color: rgba(255,255,255,.4); border-top-color: #fff; }
.bar-time { font-size: 12px; color: var(--sub); width: 96px; text-align: right; font-variant-numeric: tabular-nums; }
@media (max-width: 767px) {
  .player-bar { left: 0; bottom: calc(56px + env(safe-area-inset-bottom)); height: 62px; padding: 0 12px; gap: 10px; }
  .bar-cover { width: 42px; height: 42px; }
  .bar-info { flex: 1; width: auto; }
  .bar-title { font-size: 13px; }
  .bar-sub { font-size: 11px; }
  .prev-next, .desktop-only { display: none !important; }
}
</style>
