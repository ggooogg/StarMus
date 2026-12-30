<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { store, getSourceMeta } from '../store/index.js'
import Icon from './Icon.vue'

const route = useRoute()
const router = useRouter()

const menuItems = [
  { label: '搜索', sub: '发现好音乐', icon: 'search', to: '/search' },
  { label: '歌单', sub: '精选与分类', icon: 'grid', to: '/playlists' },
  { label: '排行榜', sub: '五大平台热榜', icon: 'trophy', to: '/boards' },
  { label: '我的列表', sub: '收藏与自建歌单', icon: 'folder', to: '/mylist' },
  { label: '设置', sub: '音源与播放偏好', icon: 'settings', to: '/settings' },
]

const activeSourceName = computed(() => getSourceMeta(store.apiSource)?.name || '未选择音源')

function isActive(item) {
  if (item.to === '/playlists' && route.name === 'playlist-detail') return true
  return route.path === item.to
}
</script>

<template>
  <aside class="sidebar">
    <div class="brand" @click="router.push('/search')">
      <div class="brand-logo"><Icon name="music" :size="24" /></div>
      <div>
        <div class="brand-name">StarMus</div>
        <div class="brand-slogan">音乐，随心而听</div>
      </div>
    </div>

    <nav class="side-nav">
      <router-link v-for="item in menuItems" :key="item.to" :to="item.to" class="nav-item" :class="{ active: isActive(item) }">
        <span class="nav-icon"><Icon :name="item.icon" :size="19" /></span>
        <span class="nav-text"><strong>{{ item.label }}</strong><small>{{ item.sub }}</small></span>
      </router-link>
    </nav>

    <div class="side-lists">
      <div class="side-section-title">我的歌单</div>
      <router-link :to="{ path: '/mylist', query: { list: 'default' } }" class="mini-link" :class="{ active: route.path === '/mylist' && route.query.list === 'default' }">
        <Icon name="list" :size="15" /><span class="line-clamp-1">默认列表</span><em>{{ store.defaultList.length }}</em>
      </router-link>
      <router-link :to="{ path: '/mylist', query: { list: 'fav' } }" class="mini-link" :class="{ active: route.path === '/mylist' && route.query.list === 'fav' }">
        <Icon name="heart" :size="15" /><span class="line-clamp-1">我的收藏</span><em>{{ store.favorites.length }}</em>
      </router-link>
      <router-link
        v-for="list in store.userLists.slice(0, 4)"
        :key="list.id"
        :to="{ path: '/mylist', query: { list: list.id } }"
        class="mini-link"
        :class="{ active: route.path === '/mylist' && route.query.list === list.id }"
      >
        <Icon name="music" :size="15" /><span class="line-clamp-1">{{ list.name }}</span><em>{{ list.songs.length }}</em>
      </router-link>
    </div>

    <div class="side-footer">
      <div class="source-box" @click="router.push('/settings')">
        <span class="dot" :class="{ ok: !!store.apiSource }"></span>
        <span class="line-clamp-1" :title="store.customSourceStatus || activeSourceName">{{ store.customSourceStatus || activeSourceName }}</span>
      </div>
      <div class="footer-row">
        <router-link to="/disclaimer">免责声明</router-link>
        <span>v1.0.0</span>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.sidebar {
  width: 224px; height: 100vh; position: sticky; top: 0; flex-shrink: 0;
  background: var(--bar); backdrop-filter: blur(20px); border-right: 1px solid var(--border);
  display: flex; flex-direction: column; padding: 20px 14px 16px;
}
.brand { display: flex; align-items: center; gap: 11px; padding: 2px 8px 18px; cursor: pointer; border-bottom: 1px solid var(--border); }
.brand-logo {
  width: 44px; height: 44px; border-radius: 14px; color: #fff;
  background: linear-gradient(135deg, var(--primary), #38bdf8); display: flex; align-items: center; justify-content: center;
  box-shadow: 0 8px 20px rgba(77, 175, 124, .25);
}
.brand-name { font-size: 21px; font-weight: 850; letter-spacing: -.5px; }
.brand-slogan { font-size: 11px; color: var(--sub); margin-top: 2px; }
.side-nav { margin-top: 16px; display: flex; flex-direction: column; gap: 5px; }
.nav-item {
  display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 12px;
  color: var(--sub); transition: all .18s ease;
  &:hover { background: var(--primary-soft); color: var(--primary); }
  &.active { background: var(--primary-soft); color: var(--primary); }
}
.nav-icon { width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; background: var(--input); }
.nav-item.active .nav-icon, .nav-item:hover .nav-icon { background: var(--card); }
.nav-text { display: flex; flex-direction: column; gap: 2px; }
.nav-text strong { font-size: 14px; font-weight: 650; }
.nav-text small { font-size: 10px; color: var(--faint); }
.side-lists { margin-top: 20px; overflow-y: auto; }
.side-section-title { font-size: 11px; color: var(--faint); padding: 0 12px 8px; font-weight: 600; }
.mini-link { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 9px; font-size: 12px; color: var(--sub);
  span { flex: 1; } em { font-style: normal; font-size: 11px; color: var(--faint); }
  &:hover, &.active { color: var(--primary); background: var(--primary-soft); }
}
.side-footer { margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border); }
.source-box { display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--sub); background: var(--input); padding: 8px 10px; border-radius: 9px; cursor: pointer;
  span:last-child { flex: 1; min-width: 0; } }
.dot { width: 6px; height: 6px; border-radius: 50%; background: var(--faint); flex-shrink: 0; &.ok { background: var(--primary); } }
.footer-row { display: flex; justify-content: space-between; font-size: 11px; color: var(--faint); padding: 10px 4px 0; a:hover { color: var(--primary); } }
</style>
