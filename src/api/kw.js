import { decodeName, formatSinger, formatTime, formatLrcTime, formatQualityLabel } from '../common/format.js'
import { createRequest, toObject, formatCount } from './http.js'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  Referer: 'https://www.kuwo.cn/'
}

const request = createRequest(HEADERS, 20000)

function parseTypes(nminfo) {
  const types = []
  if (!nminfo || typeof nminfo !== 'string') return types
  const reg = /level:(\w+),bitrate:(\d+),format:(\w+),size:([\w.]+)/g
  let match
  while ((match = reg.exec(nminfo)) !== null) {
    switch (match[2]) {
      case '4000':
        types.push('flac24bit')
        break
      case '2000':
        types.push('flac')
        break
      case '320':
        types.push('320k')
        break
      case '128':
        types.push('128k')
        break
    }
  }
  return types
}

function getSongMid(song) {
  if (!song) return ''
  if (song.songmid) return String(song.songmid)
  return String(song.id || '').replace(/^kw_/, '')
}

export function mapKwSong(info, durationField, picField) {
  if (!info) return null
  const songmid = String(info.MUSICRID || info.id || '').replace('MUSIC_', '')
  if (!songmid) return null
  let durationRaw = info[durationField] != null ? info[durationField] : info.DURATION
  if (durationField === 'song_duration' && (!durationRaw || Number(durationRaw) <= 0)) {
    durationRaw = info.duration
  }
  const duration = parseInt(durationRaw, 10) || 0
  const types = parseTypes(info.N_MINFO || info.MINFO || '')
  const pic = info[picField] || info.albumpic || info.pic || info.img || info.musicPic || ''
  return {
    id: 'kw_' + songmid,
    source: 'kw',
    songmid: songmid,
    name: decodeName(info.SONGNAME || info.name || ''),
    singer: formatSinger(info.ARTIST || info.artist || ''),
    albumName: decodeName(info.ALBUM || info.album || ''),
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: String(pic || '')
  }
}

export async function searchSongs(keyword, page = 1) {
  const url = 'https://search.kuwo.cn/r.s?client=kt&all=' + encodeURIComponent(keyword) +
    '&pn=' + (page - 1) + '&rn=30&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1' +
    '&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8' +
    '&rformat=json&vermerge=1&mobi=1&issubtitle=1'
  const data = toObject(await request({ url }))
  if (!data) throw new Error('搜索数据解析失败')
  const list = Array.isArray(data.abslist) ? data.abslist : []
  const result = []
  for (let i = 0; i < list.length; i++) {
    const song = mapKwSong(list[i], 'DURATION', '')
    if (song) result.push(song)
  }
  return result
}

export async function getLyric(song) {
  const rid = getSongMid(song)
  if (!rid) return ''
  const data = toObject(await request({
    url: 'https://m.kuwo.cn/newh5/singles/songinfoandlrc?musicId=' + encodeURIComponent(rid)
  }))
  const list = data && data.data && data.data.lrclist
  if (!Array.isArray(list) || !list.length) return ''
  const lines = []
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (!item || !item.lineLyric) continue
    const time = Number(item.time)
    lines.push('[' + formatLrcTime(isNaN(time) ? 0 : time) + ']' + decodeName(item.lineLyric))
  }
  return lines.join('\n')
}

export async function getPic(song) {
  const rid = getSongMid(song)
  if (!rid) return ''
  const text = await request({
    url: 'https://artistpicserver.kuwo.cn/pic.web?corp=kuwo&type=rid_pic&pictype=500&size=500&rid=' + encodeURIComponent(rid)
  })
  const url = typeof text === 'string' ? text.trim() : ''
  return /^https?:\/\//i.test(url) ? url : ''
}

export async function getPlaylists(sortId = 'hot', tagId = '', page = 1) {
  if (tagId) return getPlaylistsByTag(tagId, page)
  const data = toObject(await request({
    url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getRcmPlayList?loginUid=0&loginSid=0&appUid=76039576&pn=' +
      page + '&rn=30&order=' + (sortId === 'new' ? 'new' : 'hot')
  }))
  const raw = data && data.data && data.data.data
  return mapPlaylistList(raw)
}

function mapPlaylistList(raw) {
  if (!Array.isArray(raw)) return []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item) continue
    result.push({
      id: String(item.id),
      source: 'kw',
      name: decodeName(item.name || ''),
      img: item.img || '',
      author: decodeName(item.uname || ''),
      playCount: formatCount(item.listencnt),
      total: Number(item.total) || 0,
      desc: decodeName(item.desc || '')
    })
  }
  return result
}

export async function getPlaylistTags() {
  const data = toObject(await request({
    url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagList?cmd=rcm_keyword_playlist&user=0' +
      '&prod=kwplayer_pc_9.0.5.0&vipver=9.0.5.0&source=kwplayer_pc_9.0.5.0&loginUid=0&loginSid=0&appUid=76039576'
  }))
  if (!data || data.code !== 200 || !Array.isArray(data.data)) return []
  const groups = []
  for (let i = 0; i < data.data.length; i++) {
    const group = data.data[i]
    if (!group || !Array.isArray(group.data)) continue
    const tags = []
    for (let j = 0; j < group.data.length; j++) {
      const item = group.data[j]
      if (!item || String(item.digest) !== '10000') continue
      tags.push({
        id: String(item.id),
        name: decodeName(item.name || '')
      })
    }
    if (tags.length) groups.push({ name: group.name, tags: tags })
  }
  return groups
}

export async function getPlaylistsByTag(tagId, page = 1) {
  const data = toObject(await request({
    url: 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?loginUid=0&loginSid=0&appUid=76039576' +
      '&pn=' + page + '&id=' + encodeURIComponent(tagId) + '&rn=30'
  }))
  if (!data || data.code !== 200) return []
  return mapPlaylistList(data.data && data.data.data)
}

export async function getPlaylistDetail(id) {
  const data = toObject(await request({
    url: 'https://nplserver.kuwo.cn/pl.svc?op=getlistinfo&pid=' + encodeURIComponent(id) +
      '&pn=0&rn=200&encode=utf8&keyset=pl2012&identity=kuwo&pcmp4=1&vipver=MUSIC_9.0.5.0_W1&newver=1'
  }))
  if (!data) throw new Error('歌单数据解析失败')
  const raw = Array.isArray(data.musiclist) ? data.musiclist : []
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapKwSong(raw[i], 'duration', 'albumpic')
    if (song) songs.push(song)
  }
  return {
    title: decodeName(data.title || '歌单'),
    source: 'kw',
    img: data.pic || '',
    desc: decodeName(data.info || ''),
    total: Number(data.total) || songs.length,
    songs: songs
  }
}

export async function getBoardList() {
  const data = toObject(await request({
    url: 'https://qukudata.kuwo.cn/q.k?op=query&cont=tree&node=2&pn=0&rn=1000&fmt=json&level=2'
  }))
  const raw = data && Array.isArray(data.child) ? data.child : []
  const list = []
  for (let i = 0; i < raw.length; i++) {
    const board = raw[i]
    if (!board || String(board.source) !== '1' || !board.sourceid) continue
    list.push({
      id: 'kw__' + board.sourceid,
      name: decodeName(board.name || ''),
      bangid: String(board.sourceid)
    })
  }
  return list
}

function formatCommentTime(timestamp) {
  const date = new Date(Number(timestamp) * 1000)
  const pad = n => (n < 10 ? '0' + n : String(n))
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
    ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
}

function mapComment(item) {
  if (!item) return null
  const replies = []
  if (Array.isArray(item.child_comments)) {
    for (let i = 0; i < item.child_comments.length; i++) {
      if (replies.length >= 2) break
      const child = item.child_comments[i]
      if (!child) continue
      replies.push({
        id: child.id,
        text: decodeName(child.msg || ''),
        userName: decodeName(child.u_name || ''),
        timeStr: formatCommentTime(child.time)
      })
    }
  }
  return {
    id: item.id,
    text: decodeName(item.msg || ''),
    timeStr: formatCommentTime(item.time),
    userName: decodeName(item.u_name || ''),
    avatar: item.u_pic || '',
    likedCount: Number(item.like_num) || 0,
    replies: replies
  }
}

function mapComments(raw) {
  const result = []
  if (!Array.isArray(raw)) return result
  for (let i = 0; i < raw.length; i++) {
    const comment = mapComment(raw[i])
    if (comment && comment.text) result.push(comment)
  }
  return result
}

export async function getComments(song, page = 1, limit = 20) {
  const rid = getSongMid(song)
  if (!rid) return { list: [], total: 0, page: page, limit: limit }
  const data = toObject(await request({
    url: 'http://ncomment.kuwo.cn/com.s?f=web&type=get_comment&aapiver=1&prod=kwplayer_ar_10.5.2.0&digest=15' +
      '&sid=' + encodeURIComponent(rid) + '&start=' + ((page - 1) * limit) +
      '&msgflag=1&count=' + limit + '&newver=3&uid=0',
    header: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' }
  }))
  if (!data || String(data.code) !== '200') throw new Error('获取评论失败')
  return {
    list: mapComments(data.comments),
    total: Number(data.comments_counts) || 0,
    page: page,
    limit: limit
  }
}

export async function getHotComments(song, page = 1, limit = 50) {
  const rid = getSongMid(song)
  if (!rid) return { list: [], total: 0, page: page, limit: limit }
  const data = toObject(await request({
    url: 'http://ncomment.kuwo.cn/com.s?f=web&type=get_rec_comment&aapiver=1&prod=kwplayer_ar_10.5.2.0&digest=15' +
      '&sid=' + encodeURIComponent(rid) + '&start=' + ((page - 1) * limit) +
      '&msgflag=1&count=' + limit + '&newver=3&uid=0',
    header: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' }
  }))
  if (!data || String(data.code) !== '200') throw new Error('获取热门评论失败')
  return {
    list: mapComments(data.hot_comments),
    total: Number(data.hot_comments_counts) || 0,
    page: page,
    limit: limit
  }
}

export async function getSearchTip(keyword) {
  const data = toObject(await request({
    url: 'https://tips.kuwo.cn/t.s?corp=kuwo&newver=3&p2p=1&notrace=0&c=mbox&w=' +
      encodeURIComponent(keyword) + '&encoding=utf8&rformat=json',
    header: { Referer: 'http://www.kuwo.cn/', 'User-Agent': HEADERS['User-Agent'] }
  }))
  const list = data && Array.isArray(data.WORDITEMS) ? data.WORDITEMS : []
  const result = []
  for (let i = 0; i < list.length; i++) {
    const word = decodeName(list[i] && list[i].RELWORD ? list[i].RELWORD : '')
    if (word) result.push(word)
  }
  return result
}

export async function getHotSearch() {
  const data = toObject(await request({
    url: 'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
    header: { 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 9;)' }
  }))
  if (!data || data.status !== 'ok' || !Array.isArray(data.tagvalue)) return []
  const list = []
  for (let i = 0; i < data.tagvalue.length; i++) {
    const item = data.tagvalue[i]
    if (item && item.key) list.push(decodeName(item.key))
  }
  return list.slice(0, 12)
}

export async function searchPlaylists(keyword, page = 1) {
  const url = 'https://search.kuwo.cn/r.s?all=' + encodeURIComponent(keyword) + '&pn=' + (page - 1) +
    '&rn=20&rformat=json&encoding=utf8&ver=mbox&vipver=MUSIC_8.7.7.0_BCS37&plat=pc' +
    '&devid=28156413&ft=playlist&pay=0&needliveshow=0'
  const data = toObject(await request({ url }))
  if (!data) throw new Error('歌单搜索失败')
  const raw = Array.isArray(data.abslist) ? data.abslist : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    if (!item) continue
    const id = String(item.playlistid || item.id || '')
    if (!id) continue
    result.push({
      id: id,
      source: 'kw',
      name: decodeName(item.name || ''),
      img: item.pic || '',
      author: decodeName(item.nickname || ''),
      playCount: formatCount(item.playcnt),
      total: Number(item.songnum) || 0,
      desc: decodeName(item.intro || '')
    })
  }
  return result
}

export async function getBoardSongs(bangid) {
  const data = toObject(await request({
    url: 'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&pn=0&rn=100&type=bang&data=content&id=' +
      encodeURIComponent(bangid) + '&show_copyright_off=0&pcmp4=1&isbang=1'
  }))
  const raw = data && Array.isArray(data.musiclist) ? data.musiclist : []
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapKwSong(raw[i], 'song_duration', 'albumpic')
    if (song) songs.push(song)
  }
  return {
    title: decodeName((data && (data.name || data.leader)) || '排行榜'),
    songs: songs
  }
}
