// 清洗 LX 脚本中的反调试断点与空死循环，避免 DevTools 反复暂停或 CPU 空转
export function sanitizeLxScript(script) {
  return String(script || '')
    // 替换成空语句而不是删除，保证 if(x) debugger; else ... 语句结构完整
    .replace(/(^|[^\w$.\\"'`])debugger(?!\s*:)\s*;?/g, '$1;')
    .replace(/while\s*\(\s*!!\[\]\s*\)\s*\{\s*\}/g, 'while(false){}')
}

// LX 脚本通常期望 musicInfo.id 是平台原始 ID，而非本应用内部带 kw_/mg_ 前缀的主键
export function prepareMusicInfoForLx(song) {
  if (!song) return song
  const info = Object.assign({}, song)
  const rawId = String(song.songmid || song.id || '').replace(/^(kw_|wy_|tx_|mg_|kg_)/, '')
  if (song.source === 'tx') info.id = song.songId ? String(song.songId) : (rawId || info.id)
  else info.id = rawId || info.id
  if (!info.songmid) info.songmid = rawId
  return info
}
