import { decodeName, formatSinger, formatTime, formatQualityLabel } from '../common/format.js'
import { md5 } from '../common/md5.js'
import { request, toObject, formatCount } from './http.js'

const DEVICE_ID = '963B7AA0D21511ED807EE5846EC87D20'
const SIGN_SECRET = '6cdc72a439cef99a3418d2a78aa28c73'
const SIGN_SALT = 'yyapp2d16148780a1dcc7408e06336b98cfd50'
const SEARCH_SWITCH = '%7B%22song%22%3A1%2C%22album%22%3A0%2C%22singer%22%3A0%2C%22tagSong%22%3A1%2C%22mvSong%22%3A0%2C%22bestShow%22%3A1%2C%22songlist%22%3A0%2C%22lyricSong%22%3A0%7D'
const UA = 'Mozilla/5.0 (Linux; U; Android 11.0.0; zh-cn; MI 11 Build/OPR1.170623.032) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30'

function mapSong(item) {
  if (!item || !item.songId || !item.copyrightId) return null
  const duration = Number(item.duration) || 0
  const singers = Array.isArray(item.singerList) ? item.singerList : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  const types = []
  const formats = Array.isArray(item.audioFormats) ? item.audioFormats : []
  for (let i = 0; i < formats.length; i++) {
    switch (formats[i].formatType) {
      case 'PQ':
        types.push('128k')
        break
      case 'HQ':
        types.push('320k')
        break
      case 'SQ':
        types.push('flac')
        break
      case 'ZQ24':
        types.push('flac24bit')
        break
    }
  }
  let pic = item.img3 || item.img2 || item.img1 || ''
  if (pic && !/^https?:/i.test(pic)) pic = 'https://d.musicapp.migu.cn' + pic
  const ext = item.ext || {}
  return {
    id: 'mg_' + item.songId,
    source: 'mg',
    songmid: String(item.songId),
    copyrightId: item.copyrightId,
    name: decodeName(item.songName || item.name || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(item.album || ''),
    albumId: item.albumId ? String(item.albumId) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic,
    lrcUrl: ext.lrcUrl || item.lrcUrl || item.lyricUrl || ''
  }
}

export async function searchSongs(keyword, page = 1) {
  const time = String(Date.now())
  const sign = md5(keyword + SIGN_SECRET + SIGN_SALT + DEVICE_ID + time)
  const url = 'https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=0&isCopyright=1' +
    '&searchSwitch=' + SEARCH_SWITCH + '&pageSize=30&text=' + encodeURIComponent(keyword) +
    '&pageNo=' + page + '&sort=0&sid=USS'
  const data = toObject(await request({
    url,
    header: {
      uiVersion: 'A_music_3.6.1',
      deviceId: DEVICE_ID,
      timestamp: time,
      sign: sign,
      channel: '0146921',
      'User-Agent': UA
    }
  }))
  if (!data || data.code !== '000000') throw new Error('咪咕搜索失败')
  const groups = data.songResultData && Array.isArray(data.songResultData.resultList)
    ? data.songResultData.resultList
    : []
  const result = []
  const seen = {}
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]
    let items = []
    if (Array.isArray(group)) items = group
    else if (group && Array.isArray(group.value)) items = group.value
    for (let j = 0; j < items.length; j++) {
      const song = mapSong(items[j])
      if (!song || seen[song.id]) continue
      seen[song.id] = true
      result.push(song)
    }
  }
  return result
}

export async function getLyric(song) {
  if (!song || !song.lrcUrl) return ''
  try {
    const text = await request({ url: song.lrcUrl })
    return typeof text === 'string' ? text.replace(/^\uFEFF/, '') : ''
  } catch (e) {
    return ''
  }
}

export function getPic(song) {
  return Promise.resolve(song && song.pic ? song.pic : '')
}

const MG_BOARDS = [
  { bangid: '27553319', name: '新歌榜' },
  { bangid: '27186466', name: '热歌榜' },
  { bangid: '27553408', name: '原创榜' },
  { bangid: '75959118', name: '音乐风向榜' },
  { bangid: '76557036', name: '彩铃分贝榜' },
  { bangid: '76557745', name: '会员臻爱榜' },
  { bangid: '23189800', name: '港台榜' },
  { bangid: '23189399', name: '内地榜' },
  { bangid: '19190036', name: '欧美榜' },
  { bangid: '83176390', name: '国风金曲榜' }
]

export function getBoardList() {
  return Promise.resolve(MG_BOARDS.map(item => ({
    id: 'mg__' + item.bangid,
    name: item.name,
    bangid: item.bangid
  })))
}

function parseLength(length) {
  if (!length) return 0
  const arr = String(length).split(':')
  let seconds = 0
  let unit = 1
  while (arr.length) {
    seconds += (parseInt(arr.pop(), 10) || 0) * unit
    unit *= 60
  }
  return seconds
}

function mapBoardSong(item) {
  if (!item || !item.songId || !item.copyrightId) return null
  const duration = parseLength(item.length)
  const singers = Array.isArray(item.artists) ? item.artists : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  if (!names.length && item.singer) names.push(item.singer)
  const types = []
  const formats = Array.isArray(item.newRateFormats) && item.newRateFormats.length
    ? item.newRateFormats
    : (Array.isArray(item.rateFormats) ? item.rateFormats : [])
  for (let i = 0; i < formats.length; i++) {
    switch (formats[i].formatType) {
      case 'PQ':
        types.push('128k')
        break
      case 'HQ':
        types.push('320k')
        break
      case 'SQ':
        types.push('flac')
        break
      case 'ZQ':
      case 'ZQ24':
        types.push('flac24bit')
        break
    }
  }
  const imgs = Array.isArray(item.albumImgs) ? item.albumImgs : []
  const pic = imgs.length && imgs[0].img ? imgs[0].img : ''
  return {
    id: 'mg_' + item.songId,
    source: 'mg',
    songmid: String(item.songId),
    copyrightId: item.copyrightId,
    name: decodeName(item.songName || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(item.album || ''),
    albumId: item.albumId ? String(item.albumId) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic,
    lrcUrl: item.lrcUrl || ''
  }
}

export async function getBoardSongs(bangid) {
  const data = toObject(await request({
    url: 'https://app.c.nf.migu.cn/MIGUM2.0/v1.0/content/querycontentbyId.do?columnId=' +
      encodeURIComponent(bangid) + '&needAll=0',
    header: {
      Referer: 'https://app.c.nf.migu.cn/',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 5.1.1; Nexus 6) AppleWebKit/537.36',
      channel: '0146921'
    }
  }))
  const contents = data && data.columnInfo && Array.isArray(data.columnInfo.contents) ? data.columnInfo.contents : []
  const songs = []
  for (let i = 0; i < contents.length; i++) {
    const song = mapBoardSong(contents[i] && contents[i].objectInfo)
    if (song) songs.push(song)
  }
  return { title: '', songs: songs }
}

const MG_LIST_HEADERS = {
  Referer: 'https://m.music.migu.cn/',
  'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.0.3 Mobile/15E148 Safari/604.1'
}

function mapMgPlaylist(item) {
  if (!item) return null
  const id = String(item.resId || item.contentId || item.id || '')
  if (!id) return null
  return {
    id: id,
    source: 'mg',
    name: decodeName(item.txt || item.title || item.name || ''),
    img: item.img || item.imageUrl || '',
    author: decodeName(item.userName || ''),
    playCount: item.playNum ? formatCount(item.playNum) : (item.barList && item.barList[0] ? item.barList[0].title : ''),
    total: Number(item.musicNum || item.contentCount) || 0,
    desc: decodeName(item.txt2 || '')
  }
}

function collectMgPlaylists(list, result, seen) {
  if (!Array.isArray(list)) return
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (!item) continue
    if (Array.isArray(item.contents)) {
      collectMgPlaylists(item.contents, result, seen)
      continue
    }
    if (item.resType !== '2021' && !item.resId) continue
    const playlist = mapMgPlaylist(item)
    if (!playlist || seen[playlist.id]) continue
    seen[playlist.id] = true
    result.push(playlist)
  }
}

export async function getPlaylists(sortId = 'hot', tagId = '', page = 1) {
  const url = tagId
    ? 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-listbytag/release?pageNumber=' + page +
      '&templateVersion=2&tagId=' + encodeURIComponent(tagId)
    : 'https://app.c.nf.migu.cn/pc/bmw/page-data/playlist-square-recommend/v1.0?templateVersion=2&pageNo=' + page
  const data = toObject(await request({ url, header: MG_LIST_HEADERS }))
  if (!data || data.code !== '000000' || !data.data) throw new Error('咪咕歌单加载失败')
  const result = []
  const seen = {}
  if (Array.isArray(data.data.contents)) collectMgPlaylists(data.data.contents, result, seen)
  if (!result.length && Array.isArray(data.data.contentItemList)) {
    for (let i = 0; i < data.data.contentItemList.length; i++) {
      const group = data.data.contentItemList[i]
      if (group && Array.isArray(group.itemList)) {
        const mapped = group.itemList.map(mapMgPlaylist).filter(Boolean)
        for (let j = 0; j < mapped.length; j++) {
          if (seen[mapped[j].id]) continue
          seen[mapped[j].id] = true
          result.push(mapped[j])
        }
      }
    }
  }
  return result
}

export async function getPlaylistTags() {
  const data = toObject(await request({
    url: 'https://app.c.nf.migu.cn/pc/v1.0/template/musiclistplaza-taglist/release',
    header: MG_LIST_HEADERS
  }))
  if (!data || data.code !== '000000' || !Array.isArray(data.data)) return []
  const groups = []
  for (let i = 1; i < data.data.length; i++) {
    const group = data.data[i]
    const content = group && Array.isArray(group.content) ? group.content : []
    const tags = []
    for (let j = 0; j < content.length; j++) {
      const texts = content[j] && Array.isArray(content[j].texts) ? content[j].texts : []
      if (texts.length < 2) continue
      tags.push({ id: String(texts[1]), name: decodeName(texts[0]) })
    }
    if (tags.length) groups.push({ name: decodeName((group.header && group.header.title) || '分类'), tags: tags })
  }
  return groups
}

function mapMgListSong(item) {
  if (!item || !item.songId) return null
  const singers = Array.isArray(item.singerList) ? item.singerList : (Array.isArray(item.artists) ? item.artists : [])
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  if (!names.length && item.singer) names.push(item.singer)
  const types = []
  const formats = Array.isArray(item.audioFormats) && item.audioFormats.length
    ? item.audioFormats
    : (Array.isArray(item.newRateFormats) ? item.newRateFormats : [])
  for (let i = 0; i < formats.length; i++) {
    switch (formats[i].formatType) {
      case 'PQ':
        types.push('128k')
        break
      case 'HQ':
        types.push('320k')
        break
      case 'SQ':
        types.push('flac')
        break
      case 'ZQ':
      case 'ZQ24':
        types.push('flac24bit')
        break
    }
  }
  let duration = Number(item.duration) || 0
  if (!duration && item.length) duration = parseLength(item.length)
  let pic = item.img3 || item.img2 || item.img1 || ''
  const imgs = Array.isArray(item.albumImgs) ? item.albumImgs : []
  if (!pic && imgs.length && imgs[0].img) pic = imgs[0].img
  if (pic && !/^https?:/i.test(pic)) pic = 'https://d.musicapp.migu.cn' + pic
  return {
    id: 'mg_' + item.songId,
    source: 'mg',
    songmid: String(item.songId),
    copyrightId: item.copyrightId,
    name: decodeName(item.songName || item.name || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(item.album || ''),
    albumId: item.albumId ? String(item.albumId) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic,
    lrcUrl: item.lrcUrl || ''
  }
}

export async function getPlaylistDetail(id) {
  const result = {
    title: '歌单',
    source: 'mg',
    img: '',
    desc: '',
    author: '',
    total: 0,
    songs: []
  }
  try {
    const data = toObject(await request({
      url: 'https://app.c.nf.migu.cn/MIGUM3.0/resource/playlist/song/v2.0?pageNo=1&pageSize=100&playlistId=' + encodeURIComponent(id),
      header: MG_LIST_HEADERS
    }))
    const raw = data && data.data && Array.isArray(data.data.songList) ? data.data.songList : []
    for (let i = 0; i < raw.length; i++) {
      const song = mapMgListSong(raw[i])
      if (song) result.songs.push(song)
    }
    result.total = Number(data && data.data && data.data.totalCount) || result.songs.length
  } catch (e) {
  }
  try {
    const info = toObject(await request({
      url: 'https://c.musicapp.migu.cn/MIGUM3.0/resource/playlist/v2.0?playlistId=' + encodeURIComponent(id),
      header: MG_LIST_HEADERS
    }))
    const data = info && info.data ? info.data : {}
    result.title = decodeName(data.title || '歌单')
    result.img = data.imgItem ? data.imgItem.img : ''
    result.desc = decodeName(data.summary || '')
    result.author = decodeName(data.ownerName || '')
    if (data.opNumItem) result.playCount = formatCount(data.opNumItem.playNum)
  } catch (e) {
  }
  if (!result.songs.length) throw new Error('歌单歌曲加载失败')
  return result
}

export async function getSearchTip(keyword) {
  try {
    const data = toObject(await request({
      url: 'https://app.u.nf.migu.cn/pc/resource/content/tone_search_suggest/v1.0?text=' + encodeURIComponent(keyword),
      header: { Referer: 'https://music.migu.cn/', 'User-Agent': UA }
    }))
    const block = data && data.data ? data.data : {}
    const songs = Array.isArray(block.songList) ? block.songList : []
    const result = []
    for (let i = 0; i < songs.length; i++) {
      const item = songs[i]
      if (!item || !item.songName) continue
      result.push(decodeName(item.songName) + (item.singerName ? ' - ' + decodeName(item.singerName) : ''))
    }
    if (result.length) return result
    const singers = Array.isArray(block.singerList) ? block.singerList : []
    for (let i = 0; i < singers.length; i++) {
      const name = singers[i] && singers[i].singerName ? decodeName(singers[i].singerName) : ''
      if (name) result.push(name)
    }
    return result
  } catch (e) {
    return []
  }
}

export async function searchPlaylists(keyword, page = 1) {
  const time = String(Date.now())
  const sign = md5(keyword + SIGN_SECRET + SIGN_SALT + DEVICE_ID + time)
  const url = 'https://jadeite.migu.cn/music_search/v3/search/searchAll?isCorrect=0&isCopyright=1' +
    '&searchSwitch=%7B%22song%22%3A0%2C%22album%22%3A0%2C%22singer%22%3A0%2C%22tagSong%22%3A0%2C%22mvSong%22%3A0%2C%22bestShow%22%3A0%2C%22songlist%22%3A1%2C%22lyricSong%22%3A0%7D' +
    '&pageSize=20&text=' + encodeURIComponent(keyword) + '&pageNo=' + page + '&sort=0&sid=USS'
  const data = toObject(await request({
    url,
    header: {
      uiVersion: 'A_music_3.6.1',
      deviceId: DEVICE_ID,
      timestamp: time,
      sign: sign,
      channel: '0146921',
      'User-Agent': UA
    }
  }))
  if (!data || data.code !== '000000') throw new Error('歌单搜索失败')
  const block = data.songListResultData
  const raw = block && Array.isArray(block.result) ? block.result : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item || !item.id) continue
    result.push({
      id: String(item.id),
      source: 'mg',
      name: decodeName(item.name || ''),
      img: item.musicListPicUrl || '',
      author: decodeName(item.userName || ''),
      playCount: formatCount(item.playNum),
      total: Number(item.musicNum) || 0,
      desc: ''
    })
  }
  return result
}
