import { decodeName, formatSinger, formatTime, formatQualityLabel } from '../common/format.js'
import { request, toObject, formatCount } from './http.js'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  Referer: 'https://y.qq.com/'
}

function mapSong(item) {
  if (!item) return null
  const songmid = String(item.mid || item.songmid || '')
  if (!songmid) return null
  const file = item.file || {}
  const album = item.album || {}
  const singers = Array.isArray(item.singer) ? item.singer : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  const albumMid = album.mid || ''
  let pic = ''
  if (albumMid) {
    pic = 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + albumMid + '.jpg'
  } else if (singers.length && singers[0].mid) {
    pic = 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + singers[0].mid + '.jpg'
  }
  const duration = Number(item.interval) || Math.round((Number(item.duration) || 0) / 1000)
  const types = []
  if (file.size_128mp3) types.push('128k')
  if (file.size_320mp3) types.push('320k')
  if (file.size_flac) types.push('flac')
  if (file.size_hires) types.push('flac24bit')
  return {
    id: 'tx_' + songmid,
    source: 'tx',
    songmid: songmid,
    songId: item.id || '',
    strMediaMid: file.media_mid || '',
    albumMid: albumMid,
    name: decodeName((item.name || item.title || '') + (item.title_extra || '')),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(album.name || ''),
    albumId: albumMid,
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic
  }
}

export async function searchSongs(keyword, page = 1) {
  const url = 'https://c.y.qq.com/soso/fcgi-bin/client_search_cp?format=json&p=' + page +
    '&n=30&w=' + encodeURIComponent(keyword) + '&cr=1&new_json=1&platform=yqq.json'
  const data = toObject(await request({ url, header: HEADERS }))
  if (!data || data.code !== 0) throw new Error('QQ音乐搜索失败')
  const raw = data.data && data.data.song && Array.isArray(data.data.song.list) ? data.data.song.list : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapSong(raw[i])
    if (song) result.push(song)
  }
  return result
}

export async function getLyric(song) {
  if (!song || !song.songmid) return { lrc: '', trans: '' }
  const url = 'https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=' +
    encodeURIComponent(song.songmid) + '&format=json&nobase64=1'
  let raw = await request({
    url,
    header: {
      'User-Agent': HEADERS['User-Agent'],
      Referer: 'https://y.qq.com/portal/player.html'
    }
  })
  let text = typeof raw === 'string' ? raw : JSON.stringify(raw)
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start > 0 && end > start) text = text.slice(start, end + 1)
  const data = toObject(text)
  if (!data) return { lrc: '', trans: '' }
  return { lrc: decodeName(data.lyric || ''), trans: decodeName(data.trans || '') }
}

export function getPic(song) {
  return Promise.resolve(song && song.pic ? song.pic : '')
}

const TX_BOARDS = [
  { bangid: '4', name: '流行指数榜' },
  { bangid: '26', name: '热歌榜' },
  { bangid: '27', name: '新歌榜' },
  { bangid: '62', name: '飙升榜' },
  { bangid: '58', name: '说唱榜' },
  { bangid: '57', name: '喜力电音榜' },
  { bangid: '28', name: '网络歌曲榜' },
  { bangid: '5', name: '内地榜' },
  { bangid: '3', name: '欧美榜' },
  { bangid: '59', name: '香港地区榜' },
  { bangid: '16', name: '韩国榜' },
  { bangid: '60', name: '抖快榜' },
  { bangid: '29', name: '影视金曲榜' },
  { bangid: '17', name: '日本榜' },
  { bangid: '52', name: '腾讯音乐人原创榜' },
  { bangid: '36', name: 'K歌金曲榜' },
  { bangid: '61', name: '台湾地区榜' },
  { bangid: '63', name: 'DJ舞曲榜' },
  { bangid: '64', name: '综艺新歌榜' },
  { bangid: '65', name: '国风热歌榜' },
  { bangid: '67', name: '听歌识曲榜' },
  { bangid: '72', name: '动漫音乐榜' },
  { bangid: '73', name: '游戏音乐榜' },
  { bangid: '75', name: '有声榜' },
  { bangid: '131', name: '校园音乐人排行榜' }
]

export function getBoardList() {
  return Promise.resolve(TX_BOARDS.map(item => ({
    id: 'tx__' + item.bangid,
    name: item.name,
    bangid: item.bangid
  })))
}

function mapBoardSong(item) {
  const data = item && item.data ? item.data : null
  if (!data) return null
  const songmid = String(data.songmid || '')
  if (!songmid) return null
  const singers = Array.isArray(data.singer) ? data.singer : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  const albumMid = data.albummid || ''
  let pic = ''
  if (albumMid) {
    pic = 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + albumMid + '.jpg'
  } else if (singers.length && singers[0].mid) {
    pic = 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + singers[0].mid + '.jpg'
  }
  const types = []
  if (data.size128) types.push('128k')
  if (data.size320) types.push('320k')
  if (data.sizeflac) types.push('flac')
  if (data.sizehires) types.push('flac24bit')
  const duration = Number(data.interval) || 0
  return {
    id: 'tx_' + songmid,
    source: 'tx',
    songmid: songmid,
    songId: data.songid || '',
    strMediaMid: data.strMediaMid || '',
    albumMid: albumMid,
    name: decodeName(data.songname || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(data.albumname || ''),
    albumId: albumMid,
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic
  }
}

export async function getBoardSongs(bangid) {
  const url = 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg?topid=' + encodeURIComponent(bangid) +
    '&format=json&page=detail&tpl=3&type=top&song_begin=0&song_num=100&g_tk=5381' +
    '&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0'
  const data = toObject(await request({ url, header: HEADERS }))
  const raw = data && Array.isArray(data.songlist) ? data.songlist : []
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapBoardSong(raw[i])
    if (song) songs.push(song)
  }
  return { title: '', songs: songs }
}

function mapTxPlaylist(basic) {
  if (!basic) return null
  const id = String(basic.tid || basic.disstid || '')
  if (!id) return null
  const creator = basic.creator || {}
  const cover = basic.cover || {}
  return {
    id: id,
    source: 'tx',
    name: decodeName(basic.title || basic.dissname || ''),
    img: cover.medium_url || cover.default_url || basic.imgurl || '',
    author: decodeName(creator.nick || creator.name || ''),
    playCount: formatCount(basic.play_cnt || basic.listennum),
    total: Number(basic.song_cnt || basic.song_count) || 0,
    desc: decodeName(basic.desc || basic.introduction || '')
  }
}

export async function getPlaylists(sortId = 'hot', tagId = '', page = 1) {
  const limit = 30
  if (!tagId && sortId === 'rec') {
    const data = toObject(await request({
      url: 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' + encodeURIComponent(JSON.stringify({
        comm: { cv: 1602, ct: 20 },
        playlist: {
          module: 'music.playlist.PlaylistSquare',
          method: 'GetRecommendWhole',
          param: { IsReqFeed: true, FeedReq: { From: (page - 1) * limit, Size: limit } }
        }
      })),
      header: HEADERS
    }))
    const feed = data && data.playlist && data.playlist.data && data.playlist.data.FeedRsp
    const raw = feed && Array.isArray(feed.List) ? feed.List : []
    const result = []
    for (let i = 0; i < raw.length; i++) {
      const item = mapTxPlaylist(raw[i] && raw[i].Playlist ? raw[i].Playlist.basic : null)
      if (item) result.push(item)
    }
    return result
  }
  const id = tagId || (sortId === 'new' ? '2' : '3')
  const data = toObject(await request({
    url: 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' + encodeURIComponent(JSON.stringify({
      comm: { cv: 1602, ct: 20 },
      playlist: {
        method: 'get_category_content',
        param: { titleid: parseInt(id, 10), caller: '0', category_id: parseInt(id, 10), size: limit, page: page - 1, use_page: 1 },
        module: 'playlist.PlayListCategoryServer'
      }
    })),
    header: HEADERS
  }))
  if (!data || data.code !== 0 || !data.playlist || !data.playlist.data) throw new Error('QQ歌单加载失败')
  const content = data.playlist.data.content || data.playlist.data
  const raw = Array.isArray(content.v_item) ? content.v_item : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = mapTxPlaylist(raw[i] && raw[i].basic ? raw[i].basic : null)
    if (item) result.push(item)
  }
  return result
}

export async function getPlaylistTags() {
  const data = toObject(await request({
    url: 'https://u.y.qq.com/cgi-bin/musicu.fcg?format=json&data=' + encodeURIComponent(JSON.stringify({
      tags: { method: 'get_all_categories', param: { qq: '' }, module: 'playlist.PlaylistAllCategoriesServer' }
    })),
    header: HEADERS
  }))
  if (!data || data.code !== 0 || !data.tags || !data.tags.data) return []
  const groupsRaw = Array.isArray(data.tags.data.v_group) ? data.tags.data.v_group : []
  const groups = []
  for (let i = 0; i < groupsRaw.length; i++) {
    const group = groupsRaw[i]
    const items = Array.isArray(group.v_item) ? group.v_item : []
    const tags = []
    for (let j = 0; j < items.length; j++) {
      if (!items[j] || items[j].id == null) continue
      tags.push({ id: String(items[j].id), name: decodeName(items[j].name || '') })
    }
    if (tags.length) groups.push({ name: decodeName(group.group_name || '分类'), tags: tags })
  }
  return groups
}

function mapTxSpecialSong(item) {
  if (!item || !item.mid) return null
  const file = item.file || {}
  const album = item.album || {}
  const singers = Array.isArray(item.singer) ? item.singer : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  const albumMid = album.mid || ''
  let pic = ''
  if (albumMid) pic = 'https://y.gtimg.cn/music/photo_new/T002R500x500M000' + albumMid + '.jpg'
  else if (singers.length && singers[0].mid) pic = 'https://y.gtimg.cn/music/photo_new/T001R500x500M000' + singers[0].mid + '.jpg'
  const duration = Number(item.interval) || Math.round((Number(item.duration) || 0) / 1000)
  const types = []
  if (file.size_128mp3) types.push('128k')
  if (file.size_320mp3) types.push('320k')
  if (file.size_flac) types.push('flac')
  if (file.size_hires) types.push('flac24bit')
  return {
    id: 'tx_' + item.mid,
    source: 'tx',
    songmid: String(item.mid),
    songId: item.id || '',
    strMediaMid: file.media_mid || '',
    albumMid: albumMid,
    name: decodeName((item.title || item.name || '') + (item.title_extra || '')),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(album.name || ''),
    albumId: albumMid,
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: pic
  }
}

export async function getPlaylistDetail(id) {
  const data = toObject(await request({
    url: 'https://u.y.qq.com/cgi-bin/musicu.fcg',
    method: 'POST',
    header: {
      'Content-Type': 'application/json',
      Origin: 'https://y.qq.com',
      Referer: 'https://y.qq.com/n/ryqq/playlist/' + encodeURIComponent(id)
    },
    data: {
      comm: { cv: 4747474, ct: 24, format: 'json', inCharset: 'utf-8', outCharset: 'utf-8', platform: 'yqq.json', needNewCode: 1, uin: 0 },
      req_1: {
        module: 'music.srfDissInfo.aiDissInfo',
        method: 'uniform_get_Dissinfo',
        param: { disstid: parseInt(id, 10), userinfo: 1, tag: 1, orderlist: 1, song_begin: 0, song_num: 1000, onlysonglist: 0, enc_host_uin: '' }
      }
    }
  }))
  if (!data || data.code !== 0 || !data.req_1 || data.req_1.code !== 0) throw new Error('歌单数据解析失败')
  const result = data.req_1.data || {}
  const dirinfo = result.dirinfo || {}
  const raw = Array.isArray(result.songlist) ? result.songlist : []
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapTxSpecialSong(raw[i])
    if (song) songs.push(song)
  }
  return {
    title: decodeName(dirinfo.title || '歌单'),
    source: 'tx',
    img: dirinfo.picurl || '',
    desc: decodeName(dirinfo.desc || ''),
    author: decodeName(dirinfo.host_nick || ''),
    total: Number(result.total_song_num) || songs.length,
    songs: songs
  }
}

export async function getSearchTip(keyword) {
  const data = toObject(await request({
    url: 'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?is_xml=0&format=json&key=' +
      encodeURIComponent(keyword) + '&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0',
    header: {
      'User-Agent': HEADERS['User-Agent'],
      Referer: 'https://y.qq.com/portal/player.html'
    }
  }))
  if (!data || data.code !== 0 || !data.data || !data.data.song) return []
  const list = Array.isArray(data.data.song.itemlist) ? data.data.song.itemlist : []
  const result = []
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (!item || !item.name) continue
    result.push(decodeName(item.name) + (item.singer ? ' - ' + decodeName(item.singer) : ''))
  }
  return result
}

export async function searchPlaylists(keyword, page = 1) {
  const url = 'https://c.y.qq.com/soso/fcgi-bin/client_music_search_songlist?page_no=' + (page - 1) +
    '&num_per_page=20&format=json&query=' + encodeURIComponent(keyword) +
    '&remoteplace=txt.yqq.playlist&inCharset=utf8&outCharset=utf-8'
  const data = toObject(await request({
    url,
    header: {
      'User-Agent': 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; WOW64; Trident/5.0)',
      Referer: 'http://y.qq.com/portal/search.html'
    }
  }))
  if (!data || data.code !== 0 || !data.data) throw new Error('歌单搜索失败')
  const raw = Array.isArray(data.data.list) ? data.data.list : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = mapTxPlaylist({
      disstid: raw[i].dissid,
      dissname: raw[i].dissname,
      imgurl: raw[i].imgurl,
      nickname: raw[i].creator && raw[i].creator.name,
      listennum: raw[i].listennum,
      song_count: raw[i].song_count,
      introduction: raw[i].introduction
    })
    if (item) result.push(item)
  }
  return result
}
