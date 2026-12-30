export function songRouteQuery(song) {
  if (!song) return {}
  return {
    id: String(song.id || ''),
    songmid: String(song.songmid || ''),
    source: song.source || '',
    name: song.name || '',
    singer: song.singer || '',
    pic: song.pic || '',
    duration: song.duration || 0,
    hash: song.hash || '',
    copyrightId: song.copyrightId || '',
  }
}

export function songFromQuery(query) {
  if (!query || !query.id) return null
  return {
    id: String(query.id),
    songmid: String(query.songmid || query.id).replace(/^(kw_|wy_|tx_|mg_)/, ''),
    source: String(query.source || ''),
    name: String(query.name || '未知歌曲'),
    singer: String(query.singer || ''),
    pic: String(query.pic || ''),
    duration: Number(query.duration) || 0,
    hash: String(query.hash || ''),
    copyrightId: String(query.copyrightId || ''),
  }
}
