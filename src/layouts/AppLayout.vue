<script setup>
import { useRoute } from 'vue-router'
import SideMenu from '../components/SideMenu.vue'
import TopBar from '../components/TopBar.vue'
import Icon from '../components/Icon.vue'

const route = useRoute()
const navItems = [
  { label: '搜索', icon: 'search', to: '/search', match: ['search'] },
  { label: '歌单', icon: 'grid', to: '/playlists', match: ['playlists', 'playlist-detail'] },
  { label: '排行榜', icon: 'trophy', to: '/boards', match: ['boards'] },
  { label: '我的', icon: 'folder', to: '/mylist', match: ['mylist'] },
  { label: '设置', icon: 'settings', to: '/settings', match: ['settings'] },
]
</script>

<template>
  <div class="app-layout">
    <SideMenu class="app-sidebar" />
    <div class="app-main">
      <TopBar />
      <main class="app-content"><slot /></main>
    </div>
    <nav v-if="route.name !== 'player'" class="app-bottom-nav">
      <router-link
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        class="bottom-item"
        :class="{ active: item.match.includes(route.name) }"
      >
        <Icon :name="item.icon" :size="20" />
        <span>{{ item.label }}</span>
      </router-link>
    </nav>
  </div>
</template>

<style scoped lang="scss">
.app-layout { display: flex; min-height: 100vh; }
.app-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.app-content { flex: 1; padding-bottom: 92px; }
.app-bottom-nav { display: none; }
@media (max-width: 767px) {
  .app-sidebar { display: none; }
  .app-content { padding-bottom: calc(136px + env(safe-area-inset-bottom)); }
  .app-bottom-nav {
    display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 44;
    height: calc(56px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom);
    background: var(--bar); backdrop-filter: blur(18px); border-top: 1px solid var(--border);
  }
  .bottom-item {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    font-size: 10px; color: var(--sub);
    &.active { color: var(--primary); }
  }
}
</style>
