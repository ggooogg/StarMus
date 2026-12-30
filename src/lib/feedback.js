import { reactive } from 'vue'

let seed = 0
export const feedback = reactive({
  toasts: [],
  modal: null,
  loadingText: '',
  queueVisible: false,
  importVisible: false,
  importMode: 'url',
  sourcePicker: null,
})

export function toast(title, type = 'info', duration = 2600) {
  const text = String(title || '').trim()
  if (!text) return
  const id = ++seed
  feedback.toasts.push({ id, text, type })
  if (feedback.toasts.length > 4) feedback.toasts.shift()
  setTimeout(() => {
    const index = feedback.toasts.findIndex((item) => item.id === id)
    if (index > -1) feedback.toasts.splice(index, 1)
  }, duration)
}

export function showModal(options = {}) {
  feedback.modal = {
    title: options.title || '提示',
    content: options.content || '',
    showCancel: options.showCancel !== false,
    confirmText: options.confirmText || '确定',
    cancelText: options.cancelText || '取消',
    onResult: (confirm) => options.success?.({ confirm, cancel: !confirm }),
  }
}

export function closeModal(confirm) {
  const modal = feedback.modal
  feedback.modal = null
  modal?.onResult?.(!!confirm)
}

export function openImport(mode = 'url') {
  feedback.importMode = mode
  feedback.importVisible = true
}
