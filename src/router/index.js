import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  { path: '/', redirect: '/search' },
  { path: '/search', name: 'search', component: () => import('../views/SearchView.vue'), meta: { title: '搜索音乐' } },
  { path: '/playlists', name: 'playlists', component: () => import('../views/PlaylistsView.vue'), meta: { title: '精选歌单' } },
  { path: '/playlist/:source/:id', name: 'playlist-detail', component: () => import('../views/PlaylistDetailView.vue'), meta: { title: '歌单详情' } },
  { path: '/boards', name: 'boards', component: () => import('../views/BoardsView.vue'), meta: { title: '音乐排行榜' } },
  { path: '/mylist', name: 'mylist', component: () => import('../views/MyListView.vue'), meta: { title: '我的列表' } },
  { path: '/player', name: 'player', component: () => import('../views/PlayerView.vue'), meta: { title: '正在播放' } },
  { path: '/comment', name: 'comment', component: () => import('../views/CommentView.vue'), meta: { title: '歌曲评论' } },
  { path: '/settings', name: 'settings', component: () => import('../views/SettingsView.vue'), meta: { title: '设置' } },
  { path: '/disclaimer', name: 'disclaimer', component: () => import('../views/DisclaimerView.vue'), meta: { title: '免责声明' } },
  { path: '/:pathMatch(.*)*', redirect: '/search' },
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior() { return { top: 0 } },
})

router.afterEach((to) => {
  document.title = to.meta.title ? `${to.meta.title} · StarMus` : 'StarMus · 音乐随心而听'
})

export default router
