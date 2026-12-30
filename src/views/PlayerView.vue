<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { store, isFavorite, toggleFavorite } from '../store/index.js'
import {
  togglePlay, playNext, playPrev, togglePlayMode, setQuality,
  onSeekEnd, setSleepTimer
} from '../core/player.js'
import { downloadSong } from '../common/download.js'
import { sourceName } from '../common/sources.js'
import { songRouteQuery } from '../lib/song.js'
import { toast, feedback } from '../lib/feedback.js'
import { formatTime } from '../common/format.js'
import Icon from '../components/Icon.vue'
import CoverImage from '../components/CoverImage.vue'

const router = useRouter()
const mobileTab = ref('cover')
const timerVisible = ref(false)
const dragTime = ref(null)
const lyricBox = ref(null)

const modeInfo = computed(() => {
  if (store.playMode === 'single') return { icon: 'repeat-one', label: '单曲循环' }
  if (store.playMode === 'random') return { icon: 'shuffle', label: '随机播放' }
  return { icon: 'repeat', label: '列表循环' }
})
const displayProgress = computed(() => dragTime.value ?? store.progress)
const duration = computed(() => store.duration || store.current?.duration || 0)
const isPreviewClip = computed(() => {
  const expected = Number(store.current?.duration) || 0
  const actual = Number(store.duration) || 0
  return expected >= 60 && actual > 0 && actual < expected * 0.6
})

function onSliderInput(e) { dragTime.value = Number(e.target.value) }
function onSliderChange(e) {
  onSeekEnd(Number(e.target.value))
  dragTime.value = null
}

function onFav() {
  if (!store.current) return
  toast(toggleFavorite(store.current) ? '已加入我的收藏' : '已取消收藏')
}

function goComment() {
  if (!store.current) return
  store.commentSong = store.current
  router.push({ path: '/comment', query: songRouteQuery(store.current) })
}

function pickTimer(minutes) {
  setSleepTimer(minutes)
  timerVisible.value = false
  toast(minutes ? `已设置 ${minutes} 分钟后停止播放` : '已关闭定时关闭')
}

watch(() => store.lyricIndex, async (index) => {
  if (index < 0) return
  await nextTick()
  const box = lyricBox.value
  if (!box) return
  const active = box.querySelector('.lyric-line.active')
  if (!active) return
  box.scrollTo({ top: active.offsetTop - box.clientHeight / 2 + active.offsetHeight / 2, behavior: 'smooth' })
})
</script>

<template>
  <div class="player-page" v-if="store.current">
    <div class="player-bg" :style="(store.picUrl || store.current.pic) ? { backgroundImage: `url(${store.picUrl || store.current.pic})` } : {}"></div>
    <div class="player-overlay"></div>

    <div class="player-inner">
      <div class="player-top-row">
        <button class="ui-btn soft sm" @click="router.back()"><Icon name="chevron-down" :size="15" />收起播放器</button>
        <div class="mobile-player-tabs segmented">
          <button :class="{ active: mobileTab === 'cover' }" @click="mobileTab = 'cover'">封面</button>
          <button :class="{ active: mobileTab === 'lyric' }" @click="mobileTab = 'lyric'">歌词</button>
        </div>
        <button class="ui-btn soft sm" @click="timerVisible = true">
          <Icon name="timer" :size="15" />{{ store.sleepTimerMinutes ? store.sleepTimerMinutes + ' 分钟' : '定时' }}
        </button>
      </div>

      <div class="player-main-grid">
        <section class="cover-panel" :class="{ hidden: mobileTab !== 'cover' }">
          <div class="big-cover">
            <CoverImage :src="store.picUrl || store.current.pic" :alt="store.current.name" radius="26px" :icon-size="84" />
          </div>
          <div class="song-heading">
            <h2 class="line-clamp-1">{{ store.current.name }}</h2>
            <p class="line-clamp-1">{{ store.current.singer || '未知歌手' }}<template v-if="store.current.albumName"> · {{ store.current.albumName }}</template></p>
          </div>
          <div class="meta-tags">
            <span class="tag">{{ sourceName(store.current.source) }}</span>
            <span v-if="store.quality" class="tag">{{ store.quality }}</span>
            <span v-if="isPreviewClip" class="tag preview-warn">试听片段</span>
          </div>
          <div class="action-pills">
            <button class="action-pill" @click="onFav">
              <Icon :name="isFavorite(store.current) ? 'heart-filled' : 'heart'" :size="18" :style="{ color: isFavorite(store.current) ? 'var(--danger)' : '' }" />
              <span>{{ isFavorite(store.current) ? '已喜欢' : '喜欢' }}</span>
            </button>
            <button class="action-pill" @click="goComment"><Icon name="message" :size="18" /><span>评论</span></button>
            <button class="action-pill" @click="downloadSong(store.current)"><Icon name="download" :size="18" /><span>下载</span></button>
            <button class="action-pill" @click="feedback.queueVisible = true"><Icon name="queue" :size="18" /><span>队列</span></button>
          </div>
          <div class="quality-row">
            <span class="faint">音质</span>
            <button class="chip" :class="{ active: store.quality === '128k' }" @click="setQuality('128k')">128K 标准</button>
            <button class="chip" :class="{ active: store.quality === '320k' }" @click="setQuality('320k')">320K 高品</button>
          </div>
          <p v-if="store.statusText" class="status-text">{{ store.statusText }}</p>
        </section>

        <section class="lyric-panel" :class="{ hidden: mobileTab !== 'lyric' }">
          <div ref="lyricBox" class="lyric-scroll">
            <template v-if="store.lyricLines.length">
              <div
                v-for="(line, index) in store.lyricLines"
                :key="index"
                class="lyric-line"
                :class="{ active: index === store.lyricIndex }"
                @click="onSeekEnd(line.time)"
              >
                <div class="lyric-main">{{ line.text }}</div>
                <div v-if="line.trans" class="lyric-trans">{{ line.trans }}</div>
              </div>
            </template>
            <div v-else class="lyric-empty">
              <div class="vinyl-icon"><Icon name="music" :size="40" /></div>
              <h3>{{ store.loading ? '正在加载歌曲与歌词…' : '暂无歌词或歌词加载中' }}</h3>
              <p class="muted">点击歌词行可直接跳转播放进度</p>
            </div>
          </div>
        </section>
      </div>

      <div class="player-controls card">
        <div class="progress-row">
          <span class="time-label">{{ formatTime(displayProgress) }}</span>
          <input
            class="seek-slider"
            type="range"
            min="0"
            :max="duration || 100"
            step="1"
            :value="displayProgress"
            @input="onSliderInput"
            @change="onSliderChange"
          />
          <span class="time-label">{{ formatTime(duration) }}</span>
        </div>
        <div class="controls-row">
          <button class="ui-btn icon mode-btn" :title="modeInfo.label + '（点击切换）'" @click="togglePlayMode">
            <Icon :name="modeInfo.icon" :size="21" />
          </button>
          <button class="ctrl-btn" title="上一首" @click="playPrev"><Icon name="prev" :size="28" /></button>
          <button class="play-big" :title="store.playing ? '暂停' : '播放'" @click="togglePlay">
            <span v-if="store.loading" class="spinner light"></span>
            <Icon v-else :name="store.playing ? 'pause' : 'play'" :size="30" />
          </button>
          <button class="ctrl-btn" title="下一首" @click="playNext"><Icon name="next" :size="28" /></button>
          <button class="ui-btn icon" title="播放队列" @click="feedback.queueVisible = true"><Icon name="queue" :size="22" /></button>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="timerVisible" class="modal-mask" @click.self="timerVisible = false">
        <div class="modal-panel timer-modal">
          <div class="section-head"><h2>定时关闭</h2><button class="ui-btn icon" @click="timerVisible = false"><Icon name="close" /></button></div>
          <div class="timer-options">
            <button v-for="item in [{ m: 0, label: '关闭定时' }, { m: 15, label: '15 分钟后' }, { m: 30, label: '30 分钟后' }, { m: 60, label: '60 分钟后' }, { m: 90, label: '90 分钟后' }]" :key="item.m" class="timer-option" :class="{ active: store.sleepTimerMinutes === item.m }" @click="pickTimer(item.m)">
              <span>{{ item.label }}</span><Icon v-if="store.sleepTimerMinutes === item.m" name="check" :size="17" />
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>

  <div v-else class="page-wrap">
    <div class="empty-state card no-song-card">
      <div class="empty-icon"><Icon name="music" :size="32" /></div>
      <h3>还没有正在播放的歌曲</h3>
      <p>搜索喜欢的歌曲，或去歌单、排行榜挑一张专辑开始听吧</p>
      <button class="ui-btn primary" @click="router.push('/search')">去搜索音乐</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.player-page { position: relative; min-height: calc(100vh - 64px); overflow: hidden; }
.player-bg { position: fixed; inset: 64px 0 0 224px; background-size: cover; background-position: center; filter: blur(65px); opacity: .2; transform: scale(1.15); pointer-events: none; }
.player-overlay { position: absolute; inset: 0; background: linear-gradient(180deg, transparent, var(--bg) 92%); pointer-events: none; }
.player-inner { position: relative; z-index: 1; max-width: 1180px; margin: 0 auto; padding: 20px 28px 36px; }
.player-top-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
.mobile-player-tabs { display: none; }
.player-main-grid { display: grid; grid-template-columns: minmax(320px, 440px) minmax(0, 1fr); gap: 36px; align-items: stretch; }
.cover-panel { display: flex; flex-direction: column; align-items: center; text-align: center; }
.big-cover { width: min(100%, 340px); aspect-ratio: 1; box-shadow: 0 26px 60px rgba(0,0,0,.18); border-radius: 26px; margin-bottom: 24px; }
.song-heading { max-width: 100%; }
.song-heading h2 { margin: 0; font-size: 25px; font-weight: 800; letter-spacing: -.4px; }
.song-heading p { margin: 8px 0 0; font-size: 14px; color: var(--sub); }
.meta-tags { display: flex; gap: 6px; margin-top: 12px; }
.preview-warn { color: #d97706; background: rgba(245, 158, 11, .14); }
.action-pills { display: flex; align-items: center; justify-content: center; gap: 14px; margin-top: 22px; flex-wrap: wrap; }
.action-pill { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 54px; border: none; background: transparent; color: var(--sub); font-size: 11px;
  .icon, svg { transition: color .2s; } &:hover { color: var(--primary); } }
.quality-row { display: flex; align-items: center; gap: 8px; margin-top: 20px; font-size: 12px; }
.status-text { margin: 12px 0 0; font-size: 12px; color: var(--primary); max-width: 90%; }

.lyric-panel { min-height: 480px; height: 610px; background: var(--card); border: 1px solid var(--border); border-radius: 22px; overflow: hidden; }
.lyric-scroll { height: 100%; overflow-y: auto; padding: 230px 30px; scroll-behavior: smooth; mask-image: linear-gradient(to bottom, transparent 0%, #000 16%, #000 84%, transparent 100%); }
.lyric-line { padding: 11px 8px; text-align: center; cursor: pointer; border-radius: 10px; transition: all .25s ease; color: var(--faint);
  &:hover { background: var(--primary-soft); color: var(--text); }
  &.active { color: var(--primary); transform: scale(1.03); } }
.lyric-main { font-size: 16px; line-height: 1.6; font-weight: 500; }
.lyric-line.active .lyric-main { font-size: 18px; font-weight: 800; }
.lyric-trans { margin-top: 4px; font-size: 13px; line-height: 1.5; opacity: .85; }
.lyric-empty { min-height: 300px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: var(--faint);
  h3 { color: var(--text); font-size: 16px; margin: 18px 0 8px; } p { margin: 0; font-size: 12px; } }
.vinyl-icon { width: 96px; height: 96px; border-radius: 50%; border: 10px solid var(--input); background: var(--primary-soft); color: var(--primary); display: flex; align-items: center; justify-content: center; }

.player-controls { margin-top: 28px; padding: 18px 28px 16px; }
.progress-row { display: flex; align-items: center; gap: 14px; }
.seek-slider { flex: 1; }
.time-label { width: 44px; font-size: 12px; color: var(--sub); font-variant-numeric: tabular-nums; text-align: center; }
.controls-row { display: flex; align-items: center; justify-content: center; gap: 22px; margin-top: 12px; }
.ctrl-btn { width: 48px; height: 48px; border: none; background: transparent; color: var(--text); display: flex; align-items: center; justify-content: center; border-radius: 50%;
  &:hover { background: var(--primary-soft); color: var(--primary); } }
.play-big { width: 62px; height: 62px; border-radius: 50%; border: none; background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center; box-shadow: 0 10px 26px rgba(77,175,124,.32); transition: transform .15s;
  &:hover { transform: scale(1.05); background: var(--primary-hover); } }
.spinner.light { border-color: rgba(255,255,255,.4); border-top-color: #fff; width: 22px; height: 22px; }
.timer-options { display: flex; flex-direction: column; gap: 6px; }
.timer-option { display: flex; align-items: center; justify-content: space-between; padding: 13px 14px; border: none; border-radius: 11px; background: transparent; font-size: 14px;
  &:hover, &.active { background: var(--primary-soft); color: var(--primary); } }
.no-song-card { margin-top: 60px; }

@media (max-width: 900px) {
  .player-bg { left: 0; top: 56px; }
  .player-inner { padding: 14px 14px 24px; }
  .mobile-player-tabs { display: inline-flex; }
  .player-main-grid { grid-template-columns: 1fr; gap: 16px; }
  .hidden { display: none !important; }
  .lyric-panel { height: 460px; min-height: 0; }
  .lyric-scroll { padding: 170px 16px; }
  .player-controls { padding: 14px 14px 12px; }
  .controls-row { gap: 14px; }
}
</style>
