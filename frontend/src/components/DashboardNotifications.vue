<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const toasts = ref([])
let nextToastId = 0

const dismissToast = (id) => {
  toasts.value = toasts.value.filter((toast) => toast.id !== id)
}

const handleToast = (event) => {
  const id = ++nextToastId
  const toast = { id, ...event.detail }
  toasts.value.push(toast)
  window.setTimeout(() => dismissToast(id), toast.duration || 6500)
}

onMounted(() => window.addEventListener('dashboard-toast', handleToast))
onBeforeUnmount(() => window.removeEventListener('dashboard-toast', handleToast))
</script>

<template>
    <div class="toast-region" aria-live="assertive" aria-atomic="false">
      <article v-for="toast in toasts" :key="toast.id" class="dashboard-toast" :class="`dashboard-toast--${toast.type}`">
        <i :class="toast.type === 'success' ? 'bi bi-check-circle-fill' : toast.type === 'warning' ? 'bi bi-exclamation-triangle-fill' : 'bi bi-x-circle-fill'" aria-hidden="true"></i>
        <div>
          <strong>{{ toast.title || (toast.type === 'success' ? 'Success' : toast.type === 'warning' ? 'Action needed' : 'Request failed') }}</strong>
          <p>{{ toast.message }}</p>
        </div>
        <button type="button" aria-label="Dismiss notification" @click="dismissToast(toast.id)">×</button>
      </article>
    </div>
</template>

<style src="../styles/dashboard-footer-tokens.css"></style>
<style scoped>
.toast-region { font-family: Poppins, system-ui, sans-serif; position: fixed; z-index: 6000; top: 18px; right: 18px; display: grid; width: min(390px, calc(100vw - 32px)); gap: 10px; pointer-events: none; }
.dashboard-toast { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 12px; padding: 15px 14px; border: 1px solid var(--dashboard-footer-dashboard-toast-border); border-radius: 14px; background: var(--dashboard-footer-dashboard-toast-surface); color: var(--dashboard-footer-dashboard-toast-text); box-shadow: 0 16px 40px var(--dashboard-footer-dashboard-toast-shadow); pointer-events: auto; animation: toast-in .2s ease-out; }
.dashboard-toast > i { margin-top: 2px; color: var(--dashboard-destructive-action-color); font-size: 14.4pt; }
.dashboard-toast strong { display: block; color: var(--dashboard-footer-dashboard-toast-strong-text); font-size: 11.04pt; }
.dashboard-toast p { margin: 3px 0 0; font-size: 10.32pt; line-height: 1.4; }
.dashboard-toast button { cursor: pointer; width: 30px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--dashboard-footer-dashboard-toast-button-text); font-size: 16.2pt; line-height: 1; }
.dashboard-toast--warning { border-color: var(--dashboard-footer-dashboard-toast-warning-border); color: var(--dashboard-footer-dashboard-toast-warning-text); }
.dashboard-toast--warning > i { color: var(--dashboard-footer-dashboard-toast-warning-i-text); }
.dashboard-toast--warning strong { color: var(--dashboard-footer-dashboard-toast-warning-strong-text); }
.dashboard-toast--success { border-color: var(--dashboard-footer-dashboard-toast-success-border); color: var(--dashboard-footer-dashboard-toast-success-text); box-shadow: 0 16px 40px var(--dashboard-footer-dashboard-toast-success-shadow); }
.dashboard-toast--success > i { color: var(--dashboard-primary-action-color); }
.dashboard-toast--success strong { color: var(--dashboard-footer-dashboard-toast-success-strong-text); }
@keyframes toast-in { from { opacity: 0; transform: translateY(-10px) scale(.98); } }

@media (max-width: 850px) {
  .toast-region {
    top: calc(10px + env(safe-area-inset-top));
    right: 10px;
    left: 10px;
    width: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dashboard-toast { animation: none; }
}
</style>
