<script setup>
import { store, songKey } from '../store/index.js'
import { playAt, removeAt, clearPlaylist } from '../core/player.js'
import { feedback } from '../lib/feedback.js'
import Icon from './Icon.vue'
import CoverImage from './CoverImage.vue'

function close() { feedback.queueVisible = false }
function onClear() {
  uni.showModal({
    title: '清空播放队列',
    content: '确定清空当前播放队列吗？',
    success(res) { if (res.confirm) clearPlaylist() },
  })
}
</script>

<template>
  <Teleport to="body">
    <div v-if="feedback.queueVisible" class="drawer-mask" @click.self="close">
      <div class="drawer-panel">
        <div class="queue-head">
          <div><h3>播放队列</h3><p>{{ store.playlist.length }} 首歌曲</p></div>
          <div class="queue-head-actions">
            <button v-if="store.playlist.length" class="ui-btn sm danger" @click="onClear">清空</button>
            <button class="ui-btn icon" @click="close"><Icon name="close" /></button>
          </div>
        </div>
        <div class="queue-list">
          <div
            v-for="(song, index) in store.playlist"
            :key="songKey(song) + '_' + index"
            class="queue-item"
            :class="{ current: index === store.currentIndex }"
            @click="playAt(index)"
          >
            <div class="q-cover"><CoverImage :src="song.pic" radius="8px" :icon-size="16" /></div>
            <div class="q-info">
              <div class="q-name line-clamp-1">{{ song.name }}</div>
              <div class="q-singer line-clamp-1">{{ song.singer }} · {{ song.interval }}</div>
            </div>
            <button class="ui-btn icon" title="移除" @click.stop="removeAt(index)"><Icon name="close" :size="16" /></button>
          </div>
          <div v-if="!store.playlist.length" class="empty-state"><p>播放队列是空的</p></div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.queue-head { display: flex; align-items: center; justify-content: space-between; padding: 20px; border-bottom: 1px solid var(--border);
  h3 { margin: 0; font-size: 18px; } p { margin: 4px 0 0; font-size: 12px; color: var(--sub); } }
.queue-head-actions { display: flex; align-items: center; gap: 4px; }
.queue-list { flex: 1; overflow-y: auto; padding: 8px 10px; }
.queue-item { display: flex; align-items: center; gap: 11px; padding: 9px 10px; border-radius: 11px; cursor: pointer;
  &:hover { background: var(--bg); }
  &.current { background: var(--primary-soft); .q-name { color: var(--primary); } } }
.q-cover { width: 40px; height: 40px; flex-shrink: 0; }
.q-info { flex: 1; min-width: 0; }
.q-name { font-size: 13px; font-weight: 600; }
.q-singer { font-size: 11px; color: var(--sub); margin-top: 3px; }
</style>
