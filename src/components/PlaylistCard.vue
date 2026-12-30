<script setup>
import { sourceName } from '../common/sources.js'
import Icon from './Icon.vue'
import CoverImage from './CoverImage.vue'

defineProps({ item: { type: Object, required: true } })
const emit = defineEmits(['open', 'play'])
</script>

<template>
  <div class="pl-card" @click="emit('open', item)">
    <div class="pl-cover">
      <CoverImage :src="item.img" :alt="item.name" radius="12px" :icon-size="30" />
      <div class="pl-play" @click.stop="emit('play', item)"><Icon name="play" :size="20" /></div>
      <span v-if="item.playCount" class="pl-count"><Icon name="fire" :size="11" /> {{ item.playCount }}</span>
    </div>
    <div class="pl-name line-clamp-2">{{ item.name }}</div>
    <div class="pl-meta line-clamp-1">
      <span class="tag">{{ sourceName(item.source) }}</span>
      <span class="line-clamp-1">{{ item.author || (item.total ? item.total + ' 首' : '精选歌单') }}</span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.pl-card { cursor: pointer; min-width: 0; group: pl; }
.pl-cover { position: relative; aspect-ratio: 1; overflow: hidden; border-radius: 12px; background: var(--input); transition: transform .22s ease, box-shadow .22s ease; }
.pl-card:hover .pl-cover { transform: translateY(-3px); box-shadow: var(--shadow); }
.pl-play {
  position: absolute; right: 10px; bottom: 10px; width: 38px; height: 38px; border-radius: 50%;
  background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center;
  opacity: 0; transform: translateY(8px); transition: all .2s ease; box-shadow: 0 6px 16px rgba(0,0,0,.2);
}
.pl-cover:hover .pl-play { opacity: 1; transform: translateY(0); }
.pl-count {
  position: absolute; left: 8px; top: 8px; display: inline-flex; align-items: center; gap: 2px;
  padding: 3px 7px; border-radius: 6px; background: rgba(20,25,22,.48); color: #fff; font-size: 11px; backdrop-filter: blur(4px);
}
.pl-name { margin-top: 10px; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--text); }
.pl-meta { margin-top: 5px; display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--sub); min-width: 0; }
@media (max-width: 767px) {
  .pl-play { display: none; }
  .pl-name { font-size: 12px; }
}
</style>
