<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, setThemeMode, getSourceMeta } from '../store/index.js'
import { THEME_OPTIONS } from '../common/theme.js'
import Icon from './Icon.vue'

const route = useRoute()
const router = useRouter()
const themeOpen = ref(false)
const pickerRef = ref(null)

const title = computed(() => {
  if (route.name === 'playlist-detail') return store.detailTitle || route.query.name || '歌单详情'
  if (route.name === 'player') return store.current?.name || '正在播放'
  return route.meta.title || 'StarMus'
})

function toggleDark() {
  setThemeMode(store.themeMode === 'dark' ? 'green' : 'dark')
}

function onDocClick(e) {
  if (pickerRef.value && !pickerRef.value.contains(e.target)) themeOpen.value = false
}
onMounted(() => document.addEventListener('click', onDocClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))
</script>

<template>
  <header class="topbar">
    <div class="topbar-left">
      <div class="mobile-brand" @click="router.push('/search')"><Icon name="music" :size="21" /></div>
      <div class="page-title-box">
        <h1 class="line-clamp-1">{{ title }}</h1>
        <p v-if="route.name === 'player' && store.current" class="line-clamp-1">{{ store.current.singer }}</p>
        <p v-else-if="store.statusText" class="status-inline line-clamp-1">{{ store.statusText }}</p>
      </div>
    </div>
    <div class="topbar-right">
      <button class="source-status-chip" title="管理取流音源" @click="router.push('/settings')">
        <span class="status-dot" :class="{ ready: !!store.customSourceStatus && !store.customSourceStatus.includes('失败') }"></span>
        <span class="line-clamp-1">{{ getSourceMeta(store.apiSource)?.name || '配置音源' }}</span>
      </button>

      <div ref="pickerRef" class="theme-picker-wrap">
        <button class="ui-btn icon" title="主题配色" @click="themeOpen = !themeOpen"><Icon name="palette" :size="19" /></button>
        <div v-if="themeOpen" class="theme-pop card">
          <div class="theme-pop-title">选择主题</div>
          <button
            v-for="item in THEME_OPTIONS"
            :key="item.id"
            class="theme-option"
            :class="{ active: store.themeMode === item.id }"
            @click="setThemeMode(item.id); themeOpen = false"
          >
            <span class="theme-dot" :style="{ background: item.color }"></span>
            <span>{{ item.name }}</span>
            <Icon v-if="store.themeMode === item.id" name="check" :size="15" />
          </button>
        </div>
      </div>
      <button class="ui-btn icon" :title="store.themeMode === 'dark' ? '切换浅色' : '切换深色'" @click="toggleDark">
        <Icon :name="store.themeMode === 'dark' ? 'sun' : 'moon'" :size="18" />
      </button>
      <button class="ui-btn icon" title="设置" @click="router.push('/settings')"><Icon name="settings" :size="18" /></button>
    </div>
  </header>
</template>

<style scoped lang="scss">
.topbar {
  position: sticky; top: 0; z-index: 35; height: 64px; padding: 0 28px;
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  background: var(--bar); backdrop-filter: blur(18px); border-bottom: 1px solid var(--border);
}
.topbar-left { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
.page-title-box { min-width: 0; }
.page-title-box h1 { margin: 0; font-size: 19px; font-weight: 780; letter-spacing: -.3px; }
.page-title-box p { margin: 2px 0 0; font-size: 12px; color: var(--sub); }
.status-inline { color: var(--primary) !important; }
.mobile-brand { display: none; }
.topbar-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.source-status-chip {
  display: flex; align-items: center; gap: 7px; max-width: 210px; height: 34px; padding: 0 12px;
  border-radius: 999px; border: 1px solid var(--border); background: var(--input); color: var(--sub); font-size: 12px; margin-right: 6px;
  span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  &:hover { border-color: var(--primary); color: var(--primary); }
}
.status-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--faint); flex-shrink: 0; &.ready { background: var(--primary); } }
.theme-picker-wrap { position: relative; }
.theme-pop { position: absolute; right: 0; top: 44px; width: 180px; padding: 8px; z-index: 60; box-shadow: var(--shadow); background: var(--card); }
.theme-pop-title { font-size: 11px; color: var(--faint); padding: 6px 10px; }
.theme-option { width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: none; background: transparent; border-radius: 9px; font-size: 13px;
  &:hover, &.active { background: var(--primary-soft); color: var(--primary); }
  .icon { margin-left: auto; }
}
.theme-dot { width: 16px; height: 16px; border-radius: 50%; }

@media (max-width: 767px) {
  .topbar { height: 56px; padding: 0 14px; }
  .page-title-box h1 { font-size: 17px; }
  .mobile-brand { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 10px; background: var(--primary); color: #fff; flex-shrink: 0; }
  .source-status-chip { display: none; }
}
</style>
