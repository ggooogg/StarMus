<script setup>
import { ref, watch } from 'vue'
import { feedback, toast } from '../lib/feedback.js'
import { setApiSource } from '../store/index.js'
import { importCustomSource, fetchScriptText, preloadCustomSource } from '../api/customSource.js'
import Icon from './Icon.vue'

const mode = ref('url')
const url = ref('')
const script = ref('')
const loading = ref(false)

watch(() => feedback.importVisible, (visible) => {
  if (visible) mode.value = feedback.importMode || 'url'
})

function close() {
  if (!loading.value) feedback.importVisible = false
}

async function submit() {
  if (loading.value) return
  loading.value = true
  try {
    let source
    if (mode.value === 'url') {
      const value = url.value.trim()
      if (!value) throw new Error('请输入音源脚本链接')
      const text = await fetchScriptText(value)
      source = importCustomSource(text, value)
    } else {
      source = importCustomSource(script.value, '')
    }
    setApiSource(source.id)
    storeStatus(source.id)
    feedback.importVisible = false
    url.value = ''
    script.value = ''
    toast('已导入并启用「' + source.name + '」')
  } catch (error) {
    toast(error?.message || '导入失败', 'error', 4200)
  } finally {
    loading.value = false
  }
}

function storeStatus() {
  setTimeout(() => preloadCustomSource(), 50)
}

async function pasteClipboard() {
  try {
    const text = await navigator.clipboard.readText()
    if (mode.value === 'url') url.value = text
    else script.value = text
  } catch {
    toast('浏览器拒绝读取剪贴板，请手动粘贴（Ctrl+V）', 'error')
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="feedback.importVisible" class="modal-mask" @click.self="close">
      <div class="modal-panel">
        <div class="section-head">
          <h2>导入自定义源</h2>
          <button class="ui-btn icon" @click="close"><Icon name="close" /></button>
        </div>
        <div class="segmented mode-tabs">
          <button :class="{ active: mode === 'url' }" @click="mode = 'url'">脚本链接</button>
          <button :class="{ active: mode === 'script' }" @click="mode = 'script'">粘贴脚本</button>
        </div>
        <div class="import-body">
          <input v-if="mode === 'url'" v-model="url" class="input full" placeholder="https://example.com/source.js" @keyup.enter="submit" />
          <textarea v-else v-model="script" class="input textarea full" placeholder="粘贴 LX Music 自定义源脚本内容…"></textarea>
          <p class="desc">支持 LX Music 自定义源脚本（v2 / v3 协议）。导入后自动设为当前取流音源，播放失败时会自动尝试其他已加载音源。</p>
        </div>
        <div class="modal-actions">
          <button class="ui-btn" @click="pasteClipboard"><Icon name="clipboard" :size="15" />从剪贴板粘贴</button>
          <button class="ui-btn primary" :disabled="loading" @click="submit">{{ loading ? '导入中…' : '导入并使用' }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.mode-tabs { margin-bottom: 16px; }
.import-body { display: flex; flex-direction: column; gap: 12px; }
.full { width: 100%; }
.desc { margin: 0; font-size: 12px; color: var(--sub); line-height: 1.65; }
.modal-actions { display: flex; justify-content: space-between; gap: 10px; margin-top: 20px; flex-wrap: wrap; }
</style>
