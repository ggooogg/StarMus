const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷',
  deg: '°',
  plusmn: '±',
  laquo: '«',
  raquo: '»'
}

export function decodeName(str) {
  if (str == null) return ''
  return String(str).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code) => {
    if (code.charAt(0) === '#') {
      const isHex = code.charAt(1) === 'x' || code.charAt(1) === 'X'
      const num = parseInt(isHex ? code.slice(2) : code.slice(1), isHex ? 16 : 10)
      if (!isNaN(num)) {
        try {
          return String.fromCodePoint(num)
        } catch (e) {
          return match
        }
      }
      return match
    }
    const val = NAMED_ENTITIES[code.toLowerCase()]
    return val === undefined ? match : val
  })
}

export function formatSinger(singer) {
  if (!singer) return ''
  return decodeName(singer).replace(/\s*&\s*/g, '、').replace(/\s*;\s*/g, '、')
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0))
  const m = Math.floor(total / 60)
  const s = total % 60
  return (m < 10 ? '0' + m : String(m)) + ':' + (s < 10 ? '0' + s : String(s))
}

export function formatLrcTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0)
  const m = Math.floor(total / 60)
  const s = total - m * 60
  const ss = s < 10 ? '0' + s.toFixed(2) : s.toFixed(2)
  return (m < 10 ? '0' + m : String(m)) + ':' + ss
}

// 日志和诊断只保留协议和域名，避免把带鉴权的完整地址打出来
export function urlHost(url) {
  const text = String(url || '')
  if (!text) return '空地址'
  const match = /^(https?):\/\/([^\/?#:]+)/i.exec(text)
  if (!match) return text.slice(0, 40)
  return match[1].toLowerCase() + '://' + match[2]
}

export function formatQualityLabel(types) {
  if (types.indexOf('flac24bit') > -1 || types.indexOf('flac') > -1) return 'FLAC'
  if (types.indexOf('320k') > -1) return '320K'
  return '128K'
}
