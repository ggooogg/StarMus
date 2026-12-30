export function createCancelToken() {
  return { cancelled: false, callbacks: [] }
}

export function onCancelToken(token, fn) {
  if (!token) return
  if (token.cancelled) { fn(); return }
  if (token.callbacks.indexOf(fn) < 0) token.callbacks.push(fn)
}

export function cancelFetchToken(token) {
  if (!token || token.cancelled) return
  token.cancelled = true
  const list = token.callbacks.slice()
  token.callbacks.length = 0
  for (let i = 0; i < list.length; i++) {
    try { list[i]() } catch (e) {}
  }
}

export function isCancelTokenCancelled(token) {
  return !!(token && token.cancelled)
}
