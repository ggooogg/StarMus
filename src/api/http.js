export function createRequest(defaultHeader, defaultTimeout) {
  return function request(options) {
    return new Promise((resolve, reject) => {
      uni.request({
        url: options.url,
        method: options.method || 'GET',
        header: options.header || defaultHeader || {},
        data: options.data,
        timeout: options.timeout || defaultTimeout || 12000,
        success: (res) => {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data)
          else reject(new Error('HTTP ' + res.statusCode))
        },
        fail: (err) => {
          reject(new Error(err && err.errMsg ? err.errMsg : '网络请求失败'))
        }
      })
    })
  }
}

export const request = createRequest({}, 12000)

export function toObject(data) {
  if (typeof data !== 'string') return data
  const text = data.trim()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch (e) {
    return null
  }
}

export function formatCount(num) {
  const value = Number(num) || 0
  if (value >= 100000000) return (value / 100000000).toFixed(1) + '亿'
  if (value >= 10000) return (value / 10000).toFixed(1) + '万'
  return String(value)
}