<script setup>
import { store, isFavorite, toggleFavorite, songKey, openSongMenu } from '../store/index.js'
import { playListAt } from '../core/player.js'
import { sourceName } from '../common/sources.js'
import { toast } from '../lib/feedback.js'
import Icon from './Icon.vue'
import CoverImage from './CoverImage.vue'

const props = defineProps({
  songs: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  listId: { type: String, default: '' },
  showRemove: { type: Boolean, default: false },
  emptyText: { type: String, default: '暂无歌曲' },
})

const emit = defineEmits(['remove'])

function isCurrent(song) {
  return songKey(store.current) === songKey(song) && store.currentIndex > -1
}

function play(index) {
  playListAt(props.songs, index)
}

function onFav(song) {
  const added = toggleFavorite(song)
  toast(added ? '已加入我的收藏' : '已取消收藏')
}

function onMore(song, index) {
  openSongMenu(song, { listId: props.listId, songs: props.songs, index })
}
</script>

<template>
  <div class="song-list card">
    <div class="song-head song-grid">
      <span class="col-index">#</span>
      <span>歌曲</span>
      <span class="col-singer">歌手</span>
      <span class="col-album">专辑</span>
      <span class="col-meta">音质 / 时长</span>
      <span class="col-actions">操作</span>
    </div>

    <div v-if="loading" class="loading-box"><span class="spinner"></span>歌曲加载中…</div>

    <template v-else-if="songs.length">
      <div
        v-for="(song, index) in songs"
        :key="songKey(song) || index"
        class="song-row song-grid"
        :class="{ current: isCurrent(song) }"
        @click="play(index)"
      >
        <span class="col-index">
          <span v-if="isCurrent(song)" class="playing-bars" :class="{ paused: !store.playing }"><i></i><i></i><i></i></span>
          <span v-else class="row-num">{{ String(index + 1).padStart(2, '0') }}</span>
        </span>
        <div class="col-song">
          <div class="song-cover-wrap">
            <CoverImage :src="song.pic" :alt="song.name" radius="9px" :icon-size="18" />
            <span v-if="isCurrent(song)" class="playing-badge"><Icon :name="store.playing ? 'volume' : 'play'" :size="13" /></span>
          </div>
          <div class="song-title-box">
            <div class="song-title line-clamp-1" :class="{ active: isCurrent(song) }">{{ song.name }}</div>
            <div class="song-sub-mobile line-clamp-1">{{ song.singer || '未知歌手' }}</div>
            <div class="song-inline-tags">
              <span v-if="store.showSource" class="tag">{{ sourceName(song.source) }}</span>
              <span v-if="song.qualityLabel" class="tag quality-tag">{{ song.qualityLabel }}</span>
            </div>
          </div>
        </div>
        <span class="col-singer line-clamp-1" :title="song.singer">{{ song.singer || '-' }}</span>
        <span class="col-album col-singer line-clamp-1" :title="song.albumName">{{ song.albumName || '-' }}</span>
        <div class="col-meta">
          <span v-if="store.showSource" class="source-pill">{{ sourceName(song.source) }}</span>
          <span v-if="store.showDuration" class="duration">{{ song.interval || '--:--' }}</span>
        </div>
        <div class="col-actions" @click.stop>
          <button class="ui-btn icon" :title="isFavorite(song) ? '取消收藏' : '收藏'" @click="onFav(song)">
            <Icon :name="isFavorite(song) ? 'heart-filled' : 'heart'" :size="17" :style="{ color: isFavorite(song) ? 'var(--danger)' : '' }" />
          </button>
          <button v-if="showRemove" class="ui-btn icon remove-btn" title="移除" @click="emit('remove', song, index)">
            <Icon name="close" :size="16" />
          </button>
          <button class="ui-btn icon" title="更多操作" @click="onMore(song, index)">
            <Icon name="more" :size="18" />
          </button>
        </div>
      </div>
    </template>

    <div v-else class="empty-state">
      <div class="empty-icon"><Icon name="music" :size="28" /></div>
      <p>{{ emptyText }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.song-list { overflow: hidden; }
.song-grid {
  display: grid;
  grid-template-columns: 42px minmax(190px, 2.3fr) minmax(100px, 1.1fr) minmax(100px, 1.1fr) 120px 96px;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
}
.song-head {
  height: 44px;
  font-size: 12px;
  color: var(--faint);
  border-bottom: 1px solid var(--border);
  background: var(--card);
}
.song-row {
  min-height: 68px;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
  transition: background .16s ease;
  &:last-child { border-bottom: none; }
  &:hover { background: var(--bg); }
  &.current { background: var(--primary-soft); }
}
.col-index { color: var(--faint); font-size: 12px; text-align: center; }
.current .row-num { color: var(--primary); font-weight: 700; }
.col-song { display: flex; align-items: center; gap: 11px; min-width: 0; padding: 10px 0; }
.song-cover-wrap { width: 42px; height: 42px; position: relative; flex-shrink: 0; }
.playing-badge { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.38); border-radius: 9px; color: #fff; }
.song-title-box { min-width: 0; flex: 1; }
.song-title { font-size: 14px; font-weight: 600; color: var(--text); }
.song-title.active { color: var(--primary); }
.song-sub-mobile { display: none; font-size: 11px; color: var(--sub); margin-top: 3px; }
.song-inline-tags { display: none; gap: 4px; margin-top: 4px; }
.col-singer { font-size: 13px; color: var(--sub); }
.col-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--faint); }
.source-pill { font-size: 11px; color: var(--sub); }
.duration { font-variant-numeric: tabular-nums; }
.col-actions { display: flex; align-items: center; justify-content: flex-end; gap: 0; }
.quality-tag { display: none; }

.playing-bars { display: inline-flex; align-items: flex-end; gap: 2px; height: 14px; justify-content: center; }
.playing-bars i { width: 3px; background: var(--primary); border-radius: 2px; animation: bar 1s ease-in-out infinite; }
.playing-bars i:nth-child(1) { height: 8px; animation-delay: -.2s; }
.playing-bars i:nth-child(2) { height: 14px; animation-delay: -.5s; }
.playing-bars i:nth-child(3) { height: 10px; animation-delay: -.8s; }
.playing-bars.paused i { animation-play-state: paused; height: 5px; }
@keyframes bar { 0%, 100% { height: 5px; } 50% { height: 14px; } }

@media (max-width: 1050px) {
  .song-grid { grid-template-columns: 36px minmax(170px, 2fr) minmax(90px, 1fr) 105px 96px; }
  .col-album { display: none; }
}
@media (max-width: 767px) {
  .song-head { display: none; }
  .song-grid { grid-template-columns: 28px minmax(0, 1fr) auto; gap: 8px; padding: 0 12px; }
  .song-row { min-height: 64px; }
  .col-singer, .col-meta, .col-album { display: none; }
  .song-cover-wrap { width: 42px; height: 42px; }
  .song-sub-mobile { display: block; }
  .col-actions .ui-btn { width: 32px; min-height: 32px; }
  .col-actions .remove-btn { display: none; }
}
</style>
