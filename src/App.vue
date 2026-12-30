<script setup>
import { watch, onMounted, onBeforeUnmount } from 'vue'
import AppLayout from './layouts/AppLayout.vue'
import PlayerBar from './components/PlayerBar.vue'
import SongMenu from './components/SongMenu.vue'
import QueueDrawer from './components/QueueDrawer.vue'
import ImportDialog from './components/ImportDialog.vue'
import FeedbackHost from './components/FeedbackHost.vue'
import { store, closeSongMenu } from './store/index.js'
import { togglePlay, playNext, playPrev, onSeekEnd } from './core/player.js'
import { feedback, closeModal } from './lib/feedback.js'

watch(() => store.themeMode, (mode) => {
  const html = document.documentElement
  html.classList.remove('theme-blue', 'theme-pink', 'dark')
  if (mode === 'blue') html.classList.add('theme-blue')
  else if (mode === 'pink') html.classList.add('theme-pink')
  else if (mode === 'dark') html.classList.add('dark')
}, { immediate: true })

watch([() => store.current, () => store.picUrl], ([song]) => {
  if (!('mediaSession' in navigator)) return
  if (!song) { navigator.mediaSession.metadata = null; return }
  navigator.mediaSession.metadata = new MediaMetadata({
    title: song.name || 'StarMus',
    artist: song.singer || '',
    album: song.albumName || '',
    artwork: [{ src: store.picUrl || song.pic || '/logo.png', sizes: '512x512' }],
  })
})

function onKeydown(e) {
  if (e.key === 'Escape') {
    if (feedback.modal) closeModal(false)
    else if (feedback.importVisible) feedback.importVisible = false
    else if (feedback.queueVisible) feedback.queueVisible = false
    else if (store.menuVisible) closeSongMenu()
    return
  }
  const tag = document.activeElement?.tagName
  if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON' && store.current) {
    e.preventDefault()
    togglePlay()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => togglePlay())
      navigator.mediaSession.setActionHandler('pause', () => togglePlay())
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev())
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext())
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime != null) onSeekEnd(details.seekTime)
      })
    } catch {}
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <AppLayout>
    <router-view />
  </AppLayout>
  <PlayerBar />
  <SongMenu />
  <QueueDrawer />
  <ImportDialog />
  <FeedbackHost />
</template>
