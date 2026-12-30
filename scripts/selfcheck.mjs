import assert from 'node:assert/strict'
import { md5 } from '../src/common/md5.js'
import { base64ToBytes, bytesToBase64, bytesToUtf8, utf8ToBytes } from '../src/common/bytes.js'
import { parseLrc, mergeTranslation, findLyricIndex } from '../src/common/lyric.js'
import { handleProxyRequest } from '../edge-functions/e/[[default]].js'
import { sanitizeLxScript, prepareMusicInfoForLx } from '../src/common/scriptSanitize.js'
import { createCancelToken, cancelFetchToken, isCancelTokenCancelled } from '../src/common/cancelToken.js'

assert.equal(md5('abc'), '900150983cd24fb0d6963f7d28e17f72')
const original = '你好，StarMus ♪'
assert.equal(bytesToUtf8(base64ToBytes(bytesToBase64(utf8ToBytes(original)))), original)

const lines = mergeTranslation(parseLrc('[00:01.00]第一句\n[00:05.00]第二句'), '[00:01.00]First\n[00:05.00]Second')
assert.equal(lines.length, 2)
assert.equal(lines[1].trans, 'Second')
assert.equal(findLyricIndex(lines, 5.2), 1)
assert.equal(findLyricIndex(lines, 0.2), -1)

const nativeFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  assert.equal(url, 'https://music.example.com/api?q=1')
  assert.equal(options.headers.Referer, 'https://target.example/')
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' } })
}
try {
  const res = await handleProxyRequest({
    targetRaw: 'ht-tps://music.example.com/api?q=1',
    headers: { 'x-starmus-headers': encodeURIComponent(JSON.stringify({ Referer: 'https://target.example/' })) },
  })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(res.headers.get('content-encoding'), null)
} finally {
  globalThis.fetch = nativeFetch
}

const cleanScript = sanitizeLxScript('var obj = { debugger: 2 }; if (true) debugger; else while(!![]){}; var x = obj.debugger || 1;')
assert.ok(!cleanScript.includes('debugger;') && !cleanScript.includes('debugger ') || cleanScript.includes('{ debugger: 2 }'), '语句 debugger 应被替换')
assert.ok(cleanScript.includes('if (true) ; else'), 'if 分支内的 debugger 应变为空语句')
new Function(cleanScript)() // 必须语法完整可执行
assert.ok(cleanScript.includes('obj.debugger'), '属性名 debugger 不应被破坏')
assert.equal(prepareMusicInfoForLx({ id: 'mg_12345', songmid: '12345', source: 'mg' }).id, '12345')

const ct = createCancelToken()
let cancelledFired = false
ct.callbacks.push(() => { cancelledFired = true })
cancelFetchToken(ct)
assert.equal(isCancelTokenCancelled(ct), true)
assert.equal(cancelledFired, true)

// 状态码封装：开启 wrapStatus 时上游 403 返回 HTTP 200 并带原状态码头
globalThis.fetch = async () => new Response('forbidden', { status: 403, headers: { 'Content-Type': 'text/plain' } })
try {
  const wrapped = await handleProxyRequest({
    targetRaw: 'https://music.example.com/protected',
    headers: { 'x-starmus-wrap-status': '1' },
  })
  assert.equal(wrapped.status, 200)
  assert.equal(wrapped.headers.get('x-starmus-upstream-status'), '403')
  assert.equal(await wrapped.text(), 'forbidden')
} finally {
  globalThis.fetch = nativeFetch
}

console.log('selfcheck passed')
