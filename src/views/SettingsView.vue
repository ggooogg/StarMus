<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import {
  store, setThemeMode, setToggle, setApiSource, removeCustomSource, setRemoteSources
} from '../store/index.js'
import { setQuality, setPlayMode } from '../core/player.js'
import { THEME_OPTIONS } from '../common/theme.js'
import { loadRemoteSources } from '../common/remoteSources.js'
import { getCustomSourceStatus, refreshCustomSource, preloadCustomSource } from '../api/customSource.js'
import { getSourceWhitelist, clearSourceWhitelist } from '../api/index.js'
import { getCacheSummary, clearResourceCache } from '../common/cache.js'
import { toast, openImport } from '../lib/feedback.js'
import Icon from '../components/Icon.vue'

const sourceKeyword = ref('')
const statusMap = ref({})
const refreshingIds = ref({})
const remoteRefreshing = ref(false)
const cacheInfo = ref(getCacheSummary())
const whitelistData = ref(getSourceWhitelist())
const wlLabels = [
  { key: 'kw', label: '小蜗（酷我）' },
  { key: 'kg', label: '小枸（酷狗）' },
  { key: 'tx', label: '小秋（QQ）' },
  { key: 'wy', label: '小芸（网易）' },
  { key: 'mg', label: '小蜜（咪咕）' },
]
const hasAnyWhitelist = computed(() => wlLabels.some((x) => (whitelistData.value[x.key] || []).length > 0))

function refreshWhitelist() { whitelistData.value = getSourceWhitelist() }
watch(() => store.lastUrlSource, refreshWhitelist)

function clearWhitelist() {
  uni.showModal({
    title: '清空白名单',
    content: '确定清空所有平台的自动优选白名单吗？后续播放成功会自动重新学习。',
    success(res) {
      if (!res.confirm) return
      clearSourceWhitelist()
      refreshWhitelist()
      toast('白名单已清空')
    },
  })
}

const sortedSources = computed(() => {
  const custom = store.sources.filter((s) => !s.remote)
  const remote = store.sources.filter((s) => s.remote)
  const q = sourceKeyword.value.trim().toLowerCase()
  const filtered = q ? [...custom, ...remote].filter((s) => `${s.name} ${s.description} ${s.author || ''}`.toLowerCase().includes(q)) : [...custom, ...remote]
  return { visible: filtered.slice(0, 60), total: filtered.length }
})

async function checkStatus(id) {
  const status = await getCustomSourceStatus(id)
  statusMap.value = { ...statusMap.value, [id]: status }
  return status
}

async function useSource(item) {
  setApiSource(item.id)
  store.customSourceStatus = '正在初始化音源…'
  preloadCustomSource()
  const status = await checkStatus(item.id)
  if (store.apiSource === item.id) store.customSourceStatus = status
  toast('已切换音源：' + item.name)
}

async function refreshSource(item) {
  if (refreshingIds.value[item.id]) return
  refreshingIds.value = { ...refreshingIds.value, [item.id]: true }
  store.customSourceStatus = '正在刷新音源脚本…'
  try {
    const status = await refreshCustomSource(item.id)
    statusMap.value = { ...statusMap.value, [item.id]: status }
    if (store.apiSource === item.id) store.customSourceStatus = status
    toast('音源已刷新：' + status)
  } catch (error) {
    toast('刷新失败：' + (error?.message || ''), 'error')
  } finally {
    refreshingIds.value = { ...refreshingIds.value, [item.id]: false }
  }
}

function removeSource(item) {
  uni.showModal({
    title: '删除自定义源',
    content: `确定删除「${item.name}」吗？`,
    success(res) {
      if (!res.confirm) return
      removeCustomSource(item.id)
      toast('已删除音源')
    },
  })
}

async function reloadRemote() {
  remoteRefreshing.value = true
  try {
    const list = await loadRemoteSources()
    setRemoteSources(list)
    preloadCustomSource()
    toast(`远程音源已更新，共 ${list.length} 个`)
  } catch (error) {
    toast('远程音源更新失败：' + (error?.message || ''), 'error')
  } finally {
    remoteRefreshing.value = false
  }
}

function clearCache() {
  uni.showModal({
    title: '清除资源缓存',
    content: '将清除已缓存的歌词、封面与临时播放地址，不影响收藏和自建歌单。确定继续吗？',
    success(res) {
      if (!res.confirm) return
      clearResourceCache()
      cacheInfo.value = getCacheSummary()
      toast('缓存已清除')
    },
  })
}

onMounted(() => {
  refreshWhitelist()
  if (store.apiSource) checkStatus(store.apiSource)
})
</script>

<template>
  <div class="page-wrap settings-page">
    <section class="card settings-section">
      <div class="section-head"><div><h2>外观主题</h2><p class="sub-desc">四套主题随心切换，偏好自动保存在本地</p></div></div>
      <div class="theme-grid">
        <button
          v-for="item in THEME_OPTIONS"
          :key="item.id"
          class="theme-card"
          :class="{ active: store.themeMode === item.id }"
          @click="setThemeMode(item.id)"
        >
          <span class="theme-preview" :class="item.id"><i :style="{ background: item.color }"></i></span>
          <span class="theme-name">{{ item.name }}</span>
          <Icon v-if="store.themeMode === item.id" name="check" :size="16" style="color:var(--primary)" />
        </button>
      </div>
    </section>

    <section class="card settings-section">
      <div class="section-head">
        <div>
          <h2>取流音源（LX 自定义源）</h2>
          <p class="sub-desc">搜索与歌单来自五大平台接口，播放地址由 LX 自定义源脚本提供</p>
        </div>
      </div>
      <div class="source-actions-bar">
        <button class="ui-btn primary" @click="openImport('url')"><Icon name="link" :size="15" />链接导入</button>
        <button class="ui-btn soft" @click="openImport('script')"><Icon name="clipboard" :size="15" />粘贴脚本</button>
        <button class="ui-btn" :disabled="remoteRefreshing" @click="reloadRemote"><Icon name="refresh" :size="15" />{{ remoteRefreshing ? '更新中…' : '更新远程源列表' }}</button>
      </div>
      <p v-if="store.customSourceStatus" class="source-status-line">当前音源状态：{{ store.customSourceStatus }}</p>

      <div class="source-search-row">
        <div class="source-search"><Icon name="search" :size="15" /><input v-model="sourceKeyword" placeholder="搜索音源名称、描述或作者…" /></div>
        <span class="faint">显示 {{ sortedSources.visible.length }} / {{ sortedSources.total }} 个</span>
      </div>

      <div class="source-list">
        <div v-for="item in sortedSources.visible" :key="item.id" class="source-item" :class="{ active: store.apiSource === item.id }">
          <div class="source-main">
            <div class="source-name-row">
              <strong class="line-clamp-1">{{ item.name }}</strong>
              <span class="tag">{{ item.remote ? '远程' : '自定义' }}</span>
              <span v-if="item.version" class="version-tag">v{{ item.version }}</span>
            </div>
            <p class="source-desc line-clamp-1">{{ item.description || item.author || item.url || item.id }}</p>
            <p v-if="statusMap[item.id] || (store.apiSource === item.id && store.customSourceStatus)" class="source-sub-status line-clamp-1">
              {{ statusMap[item.id] || store.customSourceStatus }}
            </p>
          </div>
          <div class="source-item-actions">
            <button class="ui-btn icon" title="重新下载并初始化" :disabled="refreshingIds[item.id]" @click="refreshSource(item)">
              <Icon name="refresh" :size="16" :class="{ spinning: refreshingIds[item.id] }" />
            </button>
            <button v-if="!item.remote" class="ui-btn icon danger-icon" title="删除" @click="removeSource(item)"><Icon name="trash" :size="16" /></button>
            <button class="ui-btn sm" :class="{ soft: store.apiSource !== item.id, primary: store.apiSource === item.id }" @click="useSource(item)">
              {{ store.apiSource === item.id ? '当前使用' : '使用' }}
            </button>
          </div>
        </div>
        <div v-if="!sortedSources.visible.length" class="empty-state"><p>未找到匹配的音源，可通过上方链接或脚本导入</p></div>
      </div>
    </section>

    <section class="card settings-section">
      <div class="section-head"><div><h2>播放设置</h2><p class="sub-desc">音质切换后当前歌曲会自动重新获取地址</p></div></div>
      <div class="setting-row">
        <div><strong>音质偏好</strong><p class="sub-desc">高品音质更容易受平台版权或音源限制影响</p></div>
        <div class="chip-group">
          <button class="chip" :class="{ active: store.quality === '128k' }" @click="setQuality('128k')">128K 标准</button>
          <button class="chip" :class="{ active: store.quality === '320k' }" @click="setQuality('320k')">320K 高品</button>
        </div>
      </div>
      <div class="setting-row">
        <div><strong>播放模式</strong><p class="sub-desc">列表循环 / 单曲循环 / 随机播放</p></div>
        <div class="chip-group">
          <button class="chip" :class="{ active: store.playMode === 'loop' }" @click="setPlayMode('loop')">列表循环</button>
          <button class="chip" :class="{ active: store.playMode === 'single' }" @click="setPlayMode('single')">单曲循环</button>
          <button class="chip" :class="{ active: store.playMode === 'random' }" @click="setPlayMode('random')">随机播放</button>
        </div>
      </div>
    </section>

    <section class="card settings-section">
      <div class="section-head">
        <div><h2>自动优选白名单</h2><p class="sub-desc">播放出声的脚本自动加入对应平台白名单（每平台最多 6 个），切歌时在白名单内轮转优先直接用；坏地址或连续多首失败会自动剔除</p></div>
        <button v-if="hasAnyWhitelist" class="ui-btn danger sm" @click="clearWhitelist">清空白名单</button>
      </div>
      <div class="wl-grid">
        <div v-for="item in wlLabels" :key="item.key" class="wl-row">
          <span class="wl-platform">{{ item.label }}</span>
          <div class="wl-tags" v-if="(whitelistData[item.key] || []).length">
            <span v-for="src in whitelistData[item.key]" :key="src.id" class="tag" :title="src.id">{{ src.name }}</span>
          </div>
          <span v-else class="faint wl-empty">暂无，播放成功后自动学习</span>
        </div>
      </div>
    </section>

    <section class="card settings-section">
      <div class="section-head"><div><h2>列表与显示设置</h2><p class="sub-desc">控制列表中的附加信息显示</p></div></div>
      <div v-for="item in [{ key: 'showSource', label: '显示音源标签', desc: '在歌曲列表显示小蜗、小秋等平台标签' }, { key: 'showDuration', label: '显示歌曲时长', desc: '在歌曲列表右侧显示 mm:ss 时长' }, { key: 'showHotSearch', label: '显示热门搜索', desc: '在搜索页展示酷我实时热搜关键词' }]" :key="item.key" class="setting-row">
        <div><strong>{{ item.label }}</strong><p class="sub-desc">{{ item.desc }}</p></div>
        <label class="switch"><input type="checkbox" :checked="store[item.key]" @change="setToggle(item.key, $event.target.checked)" /><span></span></label>
      </div>
      <p class="faint note-line">注：「显示专辑名」已集成在桌面端歌曲列表列中，Web 端不自动把整首音频写入本地文件缓存。</p>
    </section>

    <section class="card settings-section">
      <div class="section-head"><div><h2>资源缓存</h2><p class="sub-desc">缓存歌词与播放地址可减少重复网络请求</p></div></div>
      <div class="cache-box">
        <div>
          <strong>{{ cacheInfo.sizeText }}</strong>
          <p class="sub-desc">共 {{ cacheInfo.count }} 项资源（歌词 / 封面 / 地址）</p>
        </div>
        <button class="ui-btn danger" @click="clearCache"><Icon name="trash" :size="15" />清除缓存</button>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.settings-page { max-width: 1060px; }
.settings-section { padding: 22px 24px; margin-bottom: 18px; }
.sub-desc { margin: 5px 0 0; font-size: 12px; color: var(--sub); font-weight: 400; }
.theme-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.theme-card { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 13px; border: 1px solid var(--border); background: var(--card); font-size: 14px; font-weight: 600;
  &.active { border-color: var(--primary); background: var(--primary-soft); } }
.theme-name { flex: 1; text-align: left; }
.theme-preview { width: 42px; height: 42px; border-radius: 10px; position: relative; display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  &.green { background: #f4f6f5; border: 1px solid #e6ece8; }
  &.blue { background: #f4f7fb; border: 1px solid #e4e9f2; }
  &.pink { background: #fbf6f8; border: 1px solid #f0e2e8; }
  &.dark { background: #171a21; }
  i { width: 20px; height: 20px; border-radius: 50%; }
}
.source-actions-bar { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.source-status-line { margin: 0 0 14px; font-size: 12px; color: var(--primary); background: var(--primary-soft); padding: 10px 12px; border-radius: 10px; }
.source-search-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; font-size: 12px; }
.source-search { flex: 1; max-width: 420px; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 10px; background: var(--input); color: var(--faint);
  input { flex: 1; min-width: 0; border: none; background: transparent; outline: none; font-size: 13px; color: var(--text); } }
.source-list { border-top: 1px solid var(--border); max-height: 680px; overflow-y: auto; }
.source-item { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 14px 6px; border-bottom: 1px solid var(--border);
  &.active { background: linear-gradient(90deg, var(--primary-soft), transparent); border-radius: 10px; padding-left: 12px; } }
.source-main { flex: 1; min-width: 0; }
.source-name-row { display: flex; align-items: center; gap: 8px; font-size: 14px; min-width: 0; strong { max-width: 60%; } }
.version-tag { font-size: 11px; color: var(--faint); }
.source-desc { margin: 5px 0 0; font-size: 12px; color: var(--sub); }
.source-sub-status { margin: 4px 0 0; font-size: 11px; color: var(--primary); }
.source-item-actions { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.danger-icon:hover { color: var(--danger) !important; }
.spinning { animation: spin .8s linear infinite; }
.setting-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 0; border-bottom: 1px solid var(--border); &:last-of-type { border-bottom: none; }
  strong { font-size: 14px; } }
.chip-group { display: flex; gap: 8px; flex-wrap: wrap; }
.note-line { margin: 12px 0 0; font-size: 11px; }
.wl-grid { display: flex; flex-direction: column; gap: 12px; }
.wl-row { display: flex; align-items: center; gap: 14px; padding: 10px 12px; border-radius: 10px; background: var(--input); }
.wl-platform { width: 110px; flex-shrink: 0; font-size: 13px; font-weight: 600; }
.wl-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.wl-tags .tag { font-size: 11px; padding: 4px 9px; border-radius: 6px; }
.wl-empty { font-size: 12px; }
.cache-box { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 16px; border-radius: 12px; background: var(--input); strong { font-size: 20px; } }
@media (max-width: 767px) {
  .settings-section { padding: 18px 16px; }
  .source-item { align-items: flex-start; flex-direction: column; }
  .source-item-actions { width: 100%; justify-content: flex-end; }
  .setting-row { align-items: flex-start; flex-direction: column; gap: 10px; }
}
</style>
