import { store } from '../store/index.js'
import { getSongUrl } from '../api/index.js'
import { buildProxyUrl } from '../lib/proxy.js'
import { toast } from '../lib/feedback.js'

function sanitizeName(value) {
  return String(value || '').replace(/[\\/:*?"<>|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
}

function getExtension(url, contentType) {
  const match = /\.(mp3|flac|m4a|aac|ogg|wav)(?:\?|#|$)/i.exec(String(url || ''))
  if (match) return match[1].toLowerCase()
  if (/flac/i.test(contentType)) return 'flac'
  if (/mp4|aac|m4a/i.test(contentType)) return 'm4a'
  return 'mp3'
}

export async function downloadSong(song) {
  if (!song) return
  uni.showLoading({ title: '正在获取播放地址…' })
  try {
    const url = await getSongUrl(song, store.quality)
    uni.showLoading({ title: '正在准备下载…' })
    const response = await fetch(buildProxyUrl(url))
    if (!response.ok) throw new Error('下载失败（HTTP ' + response.status + '）')
    const blob = await response.blob()
    const ext = getExtension(url, response.headers.get('content-type') || '')
    const fileName = (sanitizeName(song.name) || '未知歌曲') + '-' + (sanitizeName(song.singer) || '未知歌手') + '.' + ext
    const blobUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
    uni.hideLoading()
    toast('已开始下载：' + fileName)
  } catch (error) {
    uni.hideLoading()
    toast(error?.message || '下载失败', 'error')
  }
}
