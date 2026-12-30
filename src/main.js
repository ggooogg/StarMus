import './lib/uni-shim.js'
import './style.scss'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router/index.js'
import { loadStore, applyTheme, flushStore, setRemoteSources, store } from './store/index.js'
import { initPlayer } from './core/player.js'
import { loadRemoteSources } from './common/remoteSources.js'
import { preloadCustomSource } from './api/customSource.js'
import { flushCache } from './common/cache.js'

loadStore()
applyTheme()
initPlayer()

const app = createApp(App)
app.use(router)
window.__starmusRouter = router
app.mount('#app')

loadRemoteSources()
  .then((list) => {
    setRemoteSources(list)
    preloadCustomSource()
  })
  .catch((error) => {
    console.warn('远程音源列表加载失败，使用本地缓存或已导入音源：', error?.message)
    preloadCustomSource()
  })
setTimeout(() => preloadCustomSource(), 2500)

window.addEventListener('pagehide', () => {
  flushStore()
  flushCache()
})
window.addEventListener('beforeunload', () => {
  flushStore()
  flushCache()
})
