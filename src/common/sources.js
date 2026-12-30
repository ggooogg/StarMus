export const SOURCE_IDS = ['kw', 'kg', 'tx', 'wy', 'mg']

export const SOURCE_NAMES = {
  kw: '小蜗',
  kg: '小枸',
  tx: '小秋',
  wy: '小芸',
  mg: '小蜜'
}

export const ALL_SOURCE = { id: 'all', name: '聚合大会' }

export function sourceName(id) {
  return SOURCE_NAMES[id] || id || ''
}