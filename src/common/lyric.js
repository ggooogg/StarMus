const LINE_TIME = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

export function parseLrc(lrc) {
  if (!lrc) return []
  const result = []
  const rawLines = String(lrc).split(/\r\n|\n|\r/)
  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i].trim()
    if (!raw) continue
    LINE_TIME.lastIndex = 0
    const times = []
    let match
    while ((match = LINE_TIME.exec(raw)) !== null) {
      const min = parseInt(match[1], 10)
      const sec = parseInt(match[2], 10)
      let ms = 0
      if (match[3]) {
        const frac = match[3]
        ms = parseInt(frac.length === 1 ? frac + '00' : frac.length === 2 ? frac + '0' : frac, 10)
      }
      times.push(min * 60 + sec + ms / 1000)
    }
    if (!times.length) continue
    const text = raw.replace(/\[[^\]]*\]/g, '').trim()
    if (!text) continue
    for (let j = 0; j < times.length; j++) {
      result.push({ time: times[j], text })
    }
  }
  result.sort((a, b) => a.time - b.time)

  const deduped = []
  for (let i = 0; i < result.length; i++) {
    const item = result[i]
    const last = deduped.length ? deduped[deduped.length - 1] : null
    if (last && last.time === item.time && last.text === item.text) continue
    deduped.push(item)
  }
  return deduped
}

export function mergeTranslation(lines, transLrc) {
  if (!lines || !lines.length) return lines
  const trans = parseLrc(transLrc)
  if (!trans.length) return lines
  let cursor = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const end = i + 1 < lines.length ? lines[i + 1].time : Infinity
    const parts = []
    while (cursor < trans.length && trans[cursor].time < end) {
      if (trans[cursor].time >= line.time - 0.1) parts.push(trans[cursor].text)
      cursor++
    }
    line.trans = parts.join(' ')
  }
  return lines
}

export function findLyricIndex(lines, time) {
  if (!lines || !lines.length) return -1
  const target = (Number(time) || 0) + 0.15
  let low = 0
  let high = lines.length - 1
  let ans = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (lines[mid].time <= target) {
      ans = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return ans
}
