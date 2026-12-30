<script setup>
import { ref, watch } from 'vue'
import Icon from './Icon.vue'
import { imageProxyUrl } from '../lib/proxy.js'

const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  radius: { type: String, default: '10px' },
  iconSize: { type: [Number, String], default: 32 },
})

const current = ref(props.src || '')
let retried = false

watch(() => props.src, (value) => {
  current.value = value || ''
  retried = false
})

function onError() {
  if (current.value && !retried && /^https?:/i.test(current.value)) {
    retried = true
    current.value = imageProxyUrl(current.value)
    return
  }
  current.value = ''
}
</script>

<template>
  <div class="cover-image" :style="{ borderRadius: radius }">
    <img v-if="current" :src="current" :alt="alt" loading="lazy" @error="onError" />
    <div v-else class="cover-placeholder"><Icon name="music" :size="iconSize" /></div>
  </div>
</template>

<style scoped>
.cover-image { position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--input); flex-shrink: 0; }
.cover-image img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cover-placeholder { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--faint); background: linear-gradient(135deg, var(--input), var(--primary-soft)); }
</style>
