const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

export function utf8ToBytes(str) {
  const bytes = []
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i)
    if (code < 0x80) bytes.push(code)
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    else if (code < 0xd800 || code >= 0xe000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      i++
      const next = str.charCodeAt(i)
      const point = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff))
      bytes.push(0xf0 | (point >> 18), 0x80 | ((point >> 12) & 0x3f), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f))
    }
  }
  return new Uint8Array(bytes)
}

export function bytesToUtf8(bytes) {
  let result = ''
  let i = 0
  while (i < bytes.length) {
    const byte = bytes[i]
    if (byte < 128) {
      result += String.fromCharCode(byte)
      i++
    } else if (byte >= 192 && byte < 224) {
      result += String.fromCharCode(((byte & 31) << 6) | (bytes[i + 1] & 63))
      i += 2
    } else if (byte >= 224 && byte < 240) {
      result += String.fromCharCode(((byte & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63))
      i += 3
    } else {
      const point = (((byte & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63)) - 0x10000
      result += String.fromCharCode(0xd800 + (point >> 10), 0xdc00 + (point & 0x3ff))
      i += 4
    }
  }
  return result
}

export function bytesToBase64(bytes) {
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i]
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0
    result += B64_CHARS.charAt(b1 >> 2)
    result += B64_CHARS.charAt(((b1 & 3) << 4) | (b2 >> 4))
    result += i + 1 < bytes.length ? B64_CHARS.charAt(((b2 & 15) << 2) | (b3 >> 6)) : '='
    result += i + 2 < bytes.length ? B64_CHARS.charAt(b3 & 63) : '='
  }
  return result
}

export function base64ToBytes(text) {
  const clean = String(text || '').replace(/[^A-Za-z0-9+/=]/g, '')
  const bytes = new Uint8Array(Math.floor(clean.length * 3 / 4))
  let index = 0
  let buffer = 0
  let bits = 0
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charAt(i)
    if (ch === '=') break
    const value = B64_CHARS.indexOf(ch)
    if (value < 0) continue
    buffer = (buffer << 6) | value
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[index++] = (buffer >> bits) & 0xff
    }
  }
  return bytes.subarray(0, index)
}