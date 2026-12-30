<script setup>
import { feedback, closeModal } from '../lib/feedback.js'
import Icon from './Icon.vue'

function iconOf(type) {
  return type === 'error' ? 'alert' : 'check'
}
</script>

<template>
  <Teleport to="body">
    <div class="toast-host">
      <TransitionGroup name="toast">
        <div v-for="item in feedback.toasts" :key="item.id" class="toast-item" :class="item.type">
          <Icon :name="iconOf(item.type)" :size="15" />
          <span>{{ item.text }}</span>
        </div>
      </TransitionGroup>
    </div>

    <div v-if="feedback.loadingText" class="loading-pill"><span class="spinner"></span>{{ feedback.loadingText }}</div>

    <div v-if="feedback.modal" class="modal-mask" style="z-index: 200" @click.self="closeModal(false)">
      <div class="modal-panel confirm-panel">
        <h3>{{ feedback.modal.title }}</h3>
        <p>{{ feedback.modal.content }}</p>
        <div class="confirm-actions">
          <button v-if="feedback.modal.showCancel" class="ui-btn" @click="closeModal(false)">{{ feedback.modal.cancelText }}</button>
          <button class="ui-btn primary" @click="closeModal(true)">{{ feedback.modal.confirmText }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
.toast-host { position: fixed; top: 72px; left: 50%; transform: translateX(-50%); z-index: 300; display: flex; flex-direction: column; gap: 8px; align-items: center; pointer-events: none; width: max-content; max-width: 92vw; }
.toast-item {
  display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 999px;
  background: var(--card); border: 1px solid var(--border); box-shadow: var(--shadow); color: var(--text);
  font-size: 13px; max-width: 90vw; word-break: break-word;
  .icon { color: var(--primary); }
  &.error .icon { color: var(--danger); }
}
.loading-pill {
  position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 210;
  display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-radius: 14px;
  background: var(--card); box-shadow: var(--shadow); font-size: 13px; color: var(--text);
}
.confirm-panel { width: min(400px, 92vw); }
.confirm-panel h3 { margin: 0 0 10px; font-size: 17px; }
.confirm-panel p { margin: 0; color: var(--sub); font-size: 14px; line-height: 1.7; white-space: pre-wrap; }
.confirm-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 22px; }
.toast-enter-active, .toast-leave-active { transition: all .2s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(-8px); }
</style>
