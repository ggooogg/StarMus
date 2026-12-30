import { decodeName, formatSinger, formatTime, formatQualityLabel } from '../common/format.js'
import { base64ToBytes, bytesToUtf8 } from '../common/bytes.js'
import { request, toObject, formatCount } from './http.js'

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  Referer: 'https://www.kugou.com/'
}

const LYRICS_HEADERS = {
  'KG-RC': '1',
  'KG-THash': 'expand_search_manager.cpp:852736169:451',
  'User-Agent': 'KuGou2012-9020-ExpandSearchManager'
}

function mapSong(item) {
  if (!item) return null
  const songmid = String(item.Audioid || '')
  const hash = String(item.FileHash || '')
  if (!songmid || !hash) return null
  const duration = parseInt(item.Duration, 10) || 0
  const singers = Array.isArray(item.Singers) ? item.Singers : []
  const names = []
  for (let i = 0; i < singers.length; i++) {
    if (singers[i] && singers[i].name) names.push(singers[i].name)
  }
  const suffix = item.Suffix ? ' ' + item.Suffix : ''
  const types = []
  if (item.FileSize) types.push('128k')
  if (item.HQFileSize) types.push('320k')
  if (item.SQFileSize) types.push('flac')
  if (item.ResFileSize) types.push('flac24bit')
  return {
    id: 'kg_' + songmid + '_' + hash,
    source: 'kg',
    songmid: songmid,
    hash: hash,
    name: decodeName((item.SongName || item.OriSongName || '') + suffix),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(item.AlbumName || ''),
    albumId: item.AlbumID ? String(item.AlbumID) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: item.Image || item.Image2 || ''
  }
}

export async function searchSongs(keyword, page = 1) {
  const url = 'https://songsearch.kugou.com/song_search_v2?keyword=' + encodeURIComponent(keyword) +
    '&page=' + page + '&pagesize=30&userid=0&clientver=&platform=WebFilter&filter=2' +
    '&iscorrection=1&privilege_filter=0&area_code=1'
  const data = toObject(await request({ url, header: HEADERS }))
  if (!data || data.error_code !== 0) throw new Error('酷狗搜索失败')
  const raw = data.data && Array.isArray(data.data.lists) ? data.data.lists : []
  const result = []
  const seen = {}
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i]
    const groups = [item]
    if (Array.isArray(item.Grp)) {
      for (let j = 0; j < item.Grp.length; j++) groups.push(item.Grp[j])
    }
    for (let j = 0; j < groups.length; j++) {
      const song = mapSong(groups[j])
      if (!song || seen[song.id]) continue
      seen[song.id] = true
      result.push(song)
    }
  }
  return result
}

export async function getLyric(song) {
  if (!song || !song.hash) return ''
  const search = toObject(await request({
    url: 'https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=' + encodeURIComponent(song.name || '') +
      '&hash=' + encodeURIComponent(song.hash) + '&timelength=' + (Number(song.duration) || 0) + '&lrctxt=1',
    header: LYRICS_HEADERS
  }))
  const candidates = search && Array.isArray(search.candidates) ? search.candidates : []
  let target = null
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i]
    if (!item || !item.id || !item.accesskey) continue
    if (item.krctype === 1 && item.contenttype !== 1) continue
    target = item
    break
  }
  if (!target) return ''
  const data = toObject(await request({
    url: 'https://lyrics.kugou.com/download?ver=1&client=pc&id=' + encodeURIComponent(target.id) +
      '&accesskey=' + encodeURIComponent(target.accesskey) + '&fmt=lrc&charset=utf8',
    header: LYRICS_HEADERS
  }))
  if (!data || data.fmt !== 'lrc' || typeof data.content !== 'string') return ''
  return decodeName(bytesToUtf8(base64ToBytes(data.content)))
}

export function getPic(song) {
  return Promise.resolve(song && song.pic ? song.pic : '')
}

function mapBoardSong(item) {
  if (!item) return null
  const songmid = String(item.audio_id || '')
  const hash = String(item.hash || '')
  if (!songmid || !hash) return null
  const duration = Number(item.duration) || 0
  const authors = Array.isArray(item.authors) ? item.authors : []
  const names = []
  for (let i = 0; i < authors.length; i++) {
    if (authors[i] && authors[i].author_name) names.push(authors[i].author_name)
  }
  const types = []
  if (item.filesize) types.push('128k')
  if (item['320filesize']) types.push('320k')
  if (item.sqfilesize) types.push('flac')
  if (item.filesize_high) types.push('flac24bit')
  return {
    id: 'kg_' + songmid + '_' + hash,
    source: 'kg',
    songmid: songmid,
    hash: hash,
    name: decodeName(item.songname || ''),
    singer: formatSinger(names.join('、')),
    albumName: decodeName(item.remark || ''),
    albumId: item.album_id ? String(item.album_id) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: item.img || ''
  }
}

export async function getBoardList() {
  const data = toObject(await request({
    url: 'http://mobilecdnbj.kugou.com/api/v5/rank/list?version=9108&plat=0&showtype=2&parentid=0&apiver=6&area_code=1&withsong=1',
    header: { 'User-Agent': 'Mozilla/5.0' }
  }))
  const raw = data && data.data && Array.isArray(data.data.info) ? data.data.info : []
  const list = []
  for (let i = 0; i < raw.length; i++) {
    const board = raw[i]
    if (!board || String(board.isvol) !== '1' || !board.rankid) continue
    list.push({
      id: 'kg__' + board.rankid,
      name: decodeName(board.rankname || ''),
      bangid: String(board.rankid)
    })
  }
  return list
}

export async function getBoardSongs(bangid) {
  const data = toObject(await request({
    url: 'http://mobilecdnbj.kugou.com/api/v3/rank/song?version=9108&ranktype=1&plat=0&pagesize=100' +
      '&area_code=1&page=1&rankid=' + encodeURIComponent(bangid) + '&with_res_tag=0&show_portrait_mv=1',
    header: { 'User-Agent': 'Mozilla/5.0' }
  }))
  const raw = data && data.data && Array.isArray(data.data.info) ? data.data.info : []
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapBoardSong(raw[i])
    if (song) songs.push(song)
  }
  return { title: '', songs: songs }
}

function mapSpecialPlaylist(item) {
  if (!item) return null
  const id = String(item.specialid || item.special_id || '')
  if (!id) return null
  return {
    id: id,
    source: 'kg',
    name: decodeName(item.specialname || item.special_name || ''),
    img: item.imgurl || item.img || '',
    author: decodeName(item.nickname || ''),
    playCount: formatCount(item.play_count || item.total_play_count || item.playcount),
    total: Number(item.songcount || item.song_count) || 0,
    desc: decodeName(item.intro || '')
  }
}

async function tryRequestJson(url, header) {
  try {
    return toObject(await request({ url, header }))
  } catch (e) {
    return null
  }
}

export async function getPlaylists(sortId = 'hot', tagId = '', page = 1) {
  const t = sortId === 'new' ? '7' : (sortId === 'rec' ? '5' : '6')
  const query = 'yueku/v9/special/getSpecial?is_ajax=1&cdn=cdn&t=' + t +
    '&c=' + encodeURIComponent(tagId || '') + '&p=' + page
  let raw = []
  const urls = ['https://www2.kugou.kugou.com/' + query, 'http://www2.kugou.kugou.com/' + query]
  for (let i = 0; i < urls.length && !raw.length; i++) {
    const data = await tryRequestJson(urls[i], { 'User-Agent': 'Mozilla/5.0' })
    if (data && Number(data.status) === 1) {
      raw = Array.isArray(data.special_db) ? data.special_db
        : (data.data && Array.isArray(data.data.special_db) ? data.data.special_db : [])
    }
  }
  if (!raw.length) {
    const data = await tryRequestJson(
      'http://mobilecdnbj.kugou.com/api/v3/special/list?page=' + page + '&pagesize=30' +
      '&version=9108&plat=0&area_code=1&with_res_tag=0',
      { 'User-Agent': 'Mozilla/5.0' }
    )
    if (data && data.data && Array.isArray(data.data.info)) raw = data.data.info
  }
  if (!raw.length) throw new Error('酷狗歌单加载失败')
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = mapSpecialPlaylist(raw[i])
    if (item) result.push(item)
  }
  if (!result.length) throw new Error('酷狗歌单加载失败')
  return result
}

export async function getPlaylistTags() {
  const query = 'yueku/v9/special/getSpecial?is_smarty=1&cdn=cdn&t=5'
  let data = await tryRequestJson('https://www2.kugou.kugou.com/' + query, { 'User-Agent': 'Mozilla/5.0' })
  if (!data || Number(data.status) !== 1) {
    data = await tryRequestJson('http://www2.kugou.kugou.com/' + query, { 'User-Agent': 'Mozilla/5.0' })
  }
  if (!data || Number(data.status) !== 1 || !data.data) return []
  const tagids = data.data.tagids || {}
  const groups = []
  const keys = Object.keys(tagids)
  for (let i = 0; i < keys.length; i++) {
    const group = tagids[keys[i]]
    if (!group || !Array.isArray(group.data)) continue
    const tags = []
    for (let j = 0; j < group.data.length; j++) {
      const tag = group.data[j]
      if (!tag || !tag.id) continue
      tags.push({ id: String(tag.id), name: decodeName(tag.name || '') })
    }
    if (tags.length) groups.push({ name: keys[i] || decodeName(group.pname || '分类'), tags: tags })
  }
  return groups
}

function mapKgSpecialSong(item) {
  if (!item) return null
  const hash = String(item.hash || item.Hash || '')
  const audioId = String(item.audio_id || item.Audioid || '')
  if (!hash) return null
  const filename = String(item.filename || item.songname || '')
  const parts = filename.split(' - ')
  const singer = decodeName(item.singername || item.singer_name || (parts.length > 1 ? parts[0] : ''))
  const name = decodeName(item.songname || (parts.length > 1 ? parts[1] : parts[0] || ''))
  const rawDuration = Number(item.duration || item.timelen || 0)
  const duration = rawDuration > 10000 ? Math.round(rawDuration / 1000) : Math.round(rawDuration)
  const types = []
  if (Number(item.filesize) > 0) types.push('128k')
  if (Number(item.filesize_320) > 0) types.push('320k')
  if (Number(item.filesize_flac) > 0) types.push('flac')
  if (Number(item.filesize_high) > 0) types.push('flac24bit')
  return {
    id: 'kg_' + (audioId || hash) + '_' + hash,
    source: 'kg',
    songmid: audioId || hash,
    hash: hash,
    name: name,
    singer: formatSinger(singer),
    albumName: decodeName(item.album_name || item.albumname || ''),
    albumId: item.album_id ? String(item.album_id) : '',
    duration: duration,
    interval: formatTime(duration),
    types: types,
    qualityLabel: formatQualityLabel(types),
    pic: item.img || item.image || ''
  }
}

function parseKgSpecialHtml(text) {
  if (typeof text !== 'string') return null
  const listMatch = text.match(/global\.data\s*=\s*(\[[\s\S]+?\]);/)
  if (!listMatch) return null
  let list = []
  try {
    const data = JSON.parse(listMatch[1])
    list = Array.isArray(data) ? data : []
  } catch (e) {
    return null
  }
  const info = { name: '', img: '', desc: '' }
  const infoMatch = text.match(/global = {[\s\S]+?name: "(.+)"[\s\S]+?pic: "(.+)"[\s\S]+?};/)
  if (infoMatch) {
    info.name = decodeName(infoMatch[1])
    info.img = infoMatch[2]
  }
  const descPrefix = '<div class="pc_specail_text pc_singer_tab_content" id="specailIntroduceWrap">'
  const descIndex = text.indexOf(descPrefix)
  if (descIndex > -1) {
    const rest = text.substring(descIndex + descPrefix.length)
    const descEnd = rest.indexOf('</div>')
    if (descEnd > -1) info.desc = decodeName(rest.substring(0, descEnd))
  }
  return { list: list, info: info }
}

export async function getPlaylistDetail(id) {
  let raw = []
  let htmlInfo = null
  const apiQuery = '/api/v3/special/song?specialid=' + encodeURIComponent(id) +
    '&page=1&pagesize=100&version=9108&plat=0&area_code=1&with_res_tag=0'
  const hosts = ['https://mobilecdnbj.kugou.com', 'http://mobilecdnbj.kugou.com']
  for (let i = 0; i < hosts.length && !raw.length; i++) {
    const data = await tryRequestJson(hosts[i] + apiQuery, { 'User-Agent': 'Mozilla/5.0' })
    if (data && data.data && Array.isArray(data.data.info)) raw = data.data.info
  }
  if (!raw.length) {
    const query = '/yueku/v9/special/single/' + encodeURIComponent(id) + '-5-9999.html'
    const htmlHosts = ['https://www2.kugou.kugou.com', 'http://www2.kugou.kugou.com']
    for (let i = 0; i < htmlHosts.length && !raw.length; i++) {
      try {
        const text = await request({
          url: htmlHosts[i] + query,
          header: { 'User-Agent': 'Mozilla/5.0' }
        })
        const parsed = parseKgSpecialHtml(text)
        if (parsed) {
          raw = parsed.list
          htmlInfo = parsed.info
        }
      } catch (e) {
        raw = []
      }
    }
  }
  const songs = []
  for (let i = 0; i < raw.length; i++) {
    const song = mapKgSpecialSong(raw[i])
    if (song) songs.push(song)
  }
  if (!songs.length) throw new Error('歌单歌曲加载失败')
  return {
    title: htmlInfo ? htmlInfo.name : '',
    source: 'kg',
    img: htmlInfo ? htmlInfo.img : '',
    desc: htmlInfo ? htmlInfo.desc : '',
    total: songs.length,
    songs: songs
  }
}

export async function getSearchTip(keyword) {
  const data = toObject(await request({
    url: 'https://searchtip.kugou.com/getSearchTip?MusicTipCount=10&keyword=' + encodeURIComponent(keyword),
    header: { Referer: 'https://www.kugou.com/', 'User-Agent': HEADERS['User-Agent'] }
  }))
  const groups = data && Array.isArray(data.data) ? data.data : (Array.isArray(data) ? data : [])
  const group = groups.length ? groups[0] : null
  const list = group && Array.isArray(group.RecordDatas) ? group.RecordDatas : []
  const result = []
  for (let i = 0; i < list.length; i++) {
    const word = decodeName(list[i] && list[i].HintInfo ? list[i].HintInfo : '')
    if (word) result.push(word)
  }
  return result
}

export async function searchPlaylists(keyword, page = 1) {
  const query = 'api/v3/search/special?keyword=' + encodeURIComponent(keyword) +
    '&page=' + page + '&pagesize=20&showtype=10&filter=0&version=7910&sver=2'
  let data = await tryRequestJson('https://msearchretry.kugou.com/' + query, { 'User-Agent': 'Mozilla/5.0' })
  if (!data || Number(data.errcode) !== 0) {
    data = await tryRequestJson('http://msearchretry.kugou.com/' + query, { 'User-Agent': 'Mozilla/5.0' })
  }
  if (!data || Number(data.errcode) !== 0) throw new Error('歌单搜索失败')
  const raw = data.data && Array.isArray(data.data.info) ? data.data.info : []
  const result = []
  for (let i = 0; i < raw.length; i++) {
    const item = mapSpecialPlaylist(raw[i])
    if (item) result.push(item)
  }
  return result
}
