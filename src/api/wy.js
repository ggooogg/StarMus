import { decodeName, formatSinger, formatTime } from '../common/format.js'
import { createRequest, toObject, formatCount } from './http.js'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  Referer: 'https://music.163.com/'
}

const request = createRequest(HEADERS, 20000)

function getSongId(song) {
  if (!song) return ''
  if (song.songmid) return String(song.songmid)
  return String(song.id || '').replace(/^wy_/, '')
}

function mapWySong(item) {
  if (!item || !item.id) return null
  const singers = Array.isArray(item.ar) ? item.ar : (Array.isArray(item.artists) ? item.artists : [])
  const names = []
  for (let j = 0; j < singers.length; j++) {
    if (singers[j] && singers[j].name) names.push(singers[j].name)
  }
  const album = item.al || item.album || {}
  const rawDuration = item.dt != null ? item.dt : item.duration
  const duration = Math.round((Number(rawDuration) || 0) / 1000)
  return {
    id: 'wy_' + item.id,
    source: 'wy',
    songmid: String(item.id),
    name: decodeName(item.name || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(album.name || ''),
    albumId: album.id ? String(album.id) : '',
    duration: duration,
    interval: formatTime(duration),
    types: [],
    qualityLabel: '标准',
    pic: album.picUrl || ''
  }
}

export async function searchSongs(keyword, page = 1) {
  const url = 'https://music.163.com/api/search/get/web?s=' + encodeURIComponent(keyword) +
    '&type=1&offset=' + ((page - 1) * 30) + '&limit=30&total=true'
  const data = toObject(await request({ url }))
  const raw = data && data.result && Array.isArray(data.result.songs) ? data.result.songs : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item) continue
    const singers = Array.isArray(item.artists) ? item.artists : (Array.isArray(item.ar) ? item.ar : [])
    const names = []
    for (let j = 0; j < singers.length; j++) {
      if (singers[j] && singers[j].name) names.push(singers[j].name)
    }
    const duration = Math.round((Number(item.duration) || 0) / 1000)
    const album = item.album || item.al || {}
    result.push({
      id: 'wy_' + item.id,
      source: 'wy',
      songmid: String(item.id),
      name: decodeName(item.name || ''),
      singer: formatSinger(names.join('、')),
      albumName: decodeName(album.name || ''),
      duration: duration,
      interval: formatTime(duration),
      types: [],
      qualityLabel: '标准',
      pic: ''
    })
  }
  return result
}

export async function getLyric(song) {
  const id = getSongId(song)
  if (!id) return { lrc: '', trans: '' }
  const data = toObject(await request({
    url: 'https://music.163.com/api/song/lyric?id=' + encodeURIComponent(id) + '&lv=-1&kv=-1&tv=-1'
  }))
  if (!data || !data.lrc || !data.lrc.lyric) return { lrc: '', trans: '' }
  return {
    lrc: data.lrc.lyric,
    trans: data.tlyric && data.tlyric.lyric ? data.tlyric.lyric : ''
  }
}

export async function getPic(song) {
  const id = getSongId(song)
  if (!id) return ''
  try {
    const data = toObject(await request({
      url: 'https://music.163.com/api/song/detail?ids=[' + encodeURIComponent(id) + ']'
    }))
    const item = data && data.songs && data.songs[0]
    if (item && item.album && item.album.picUrl) return item.album.picUrl
  } catch (e) {
  }
  return ''
}

export async function getBoardList() {
  const data = toObject(await request({ url: 'https://music.163.com/api/toplist' }))
  const raw = data && Array.isArray(data.list) ? data.list : []
  const list = []
  for (let i = 0; i < raw.length; i++) {
    const board = raw[i]
    if (!board || !board.id) continue
    list.push({
      id: 'wy__' + board.id,
      name: decodeName(board.name || ''),
      bangid: String(board.id)
    })
  }
  return list
}

export async function getBoardSongs(bangid) {
  const data = toObject(await request({
    url: 'https://music.163.com/api/v6/playlist/detail?id=' + encodeURIComponent(bangid) + '&n=1000'
  }))
  const tracks = data && data.playlist && Array.isArray(data.playlist.tracks) ? data.playlist.tracks : []
  const songs = []
  for (let i = 0; i < tracks.length; i++) {
    const song = mapWySong(tracks[i])
    if (song) songs.push(song)
  }
  return { title: '', songs: songs }
}

function mapWyPlaylist(item) {
  if (!item) return null
  const creator = item.creator || item.user || {}
  return {
    id: String(item.id),
    source: 'wy',
    name: decodeName(item.name || ''),
    img: item.coverImgUrl || item.picUrl || '',
    author: decodeName(creator.nickname || ''),
    playCount: formatCount(item.playCount),
    total: Number(item.trackCount) || 0,
    desc: decodeName(item.description || '')
  }
}

export async function getPlaylists(sortId = 'hot', tagId = '', page = 1) {
  const limit = 30
  const url = 'https://music.163.com/api/playlist/list?cat=' + encodeURIComponent(tagId || '全部') +
    '&order=' + (sortId === 'new' ? 'new' : 'hot') + '&offset=' + (limit * (page - 1)) +
    '&limit=' + limit + '&total=true'
  const data = toObject(await request({ url }))
  if (!data || data.code !== 200 || !Array.isArray(data.playlists)) throw new Error('网易歌单加载失败')
  const result = []
  for (let i = 0; i < data.playlists.length; i++) {
    const item = mapWyPlaylist(data.playlists[i])
    if (item) result.push(item)
  }
  return result
}

export async function getPlaylistTags() {
  const data = toObject(await request({ url: 'https://music.163.com/api/playlist/catalogue' }))
  if (!data || data.code !== 200) return []
  const categories = data.categories || {}
  const subs = Array.isArray(data.sub) ? data.sub : []
  const groups = []
  const keys = Object.keys(categories)
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    const tags = []
    for (let j = 0; j < subs.length; j++) {
      if (String(subs[j].category) === String(key)) {
        tags.push({ id: String(subs[j].name), name: decodeName(subs[j].name) })
      }
    }
    if (tags.length) groups.push({ name: decodeName(categories[key]), tags: tags })
  }
  return groups
}

export async function getPlaylistDetail(id) {
  const data = toObject(await request({
    url: 'https://music.163.com/api/v6/playlist/detail?id=' + encodeURIComponent(id) + '&n=1000'
  }))
  if (!data || !data.playlist) throw new Error('歌单数据解析失败')
  const playlist = data.playlist
  const tracks = Array.isArray(playlist.tracks) ? playlist.tracks : []
  const songs = []
  for (let i = 0; i < tracks.length; i++) {
    const song = mapWySong(tracks[i])
    if (song) songs.push(song)
  }
  const creator = playlist.creator || {}
  return {
    title: decodeName(playlist.name || '歌单'),
    source: 'wy',
    img: playlist.coverImgUrl || '',
    desc: decodeName(playlist.description || ''),
    author: decodeName(creator.nickname || ''),
    total: Number(playlist.trackCount) || songs.length,
    songs: songs
  }
}

export async function getSearchTip(keyword) {
  try {
    const data = toObject(await request({
      url: 'https://music.163.com/api/search/suggest/web?csrf_token=&s=' + encodeURIComponent(keyword) + '&limit=10'
    }))
    if (!data || data.code !== 200) return []
    const result = []
    const resultData = data.result || {}
    const songs = Array.isArray(resultData.songs) ? resultData.songs : []
    for (let i = 0; i < songs.length; i++) {
      const item = songs[i]
      if (!item || !item.name) continue
      const singers = Array.isArray(item.artists) ? item.artists : []
      const names = []
      for (let j = 0; j < singers.length; j++) {
        if (singers[j] && singers[j].name) names.push(singers[j].name)
      }
      result.push(decodeName(item.name) + (names.length ? ' - ' + decodeName(names.join('、')) : ''))
    }
    if (result.length) return result
    const matches = Array.isArray(resultData.allMatch) ? resultData.allMatch : []
    for (let i = 0; i < matches.length; i++) {
      const word = matches[i] && matches[i].keyword ? decodeName(matches[i].keyword) : ''
      if (word) result.push(word)
    }
    return result
  } catch (e) {
    return []
  }
}

export async function searchPlaylists(keyword, page = 1) {
  const limit = 20
  const data = toObject(await request({
    url: 'https://music.163.com/api/search/get/web?s=' + encodeURIComponent(keyword) +
      '&type=1000&offset=' + (limit * (page - 1)) + '&limit=' + limit + '&total=true'
  }))
  const raw = data && data.result && Array.isArray(data.result.playlists) ? data.result.playlists : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = mapWyPlaylist(raw[i])
    if (item) result.push(item)
  }
  return result
}
