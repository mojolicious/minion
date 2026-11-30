<template>
  <div class="minion-toaster" aria-live="polite" aria-atomic="true">
    <TransitionGroup name="minion-toast" tag="div">
      <div
        v-for="toast in store.toasts"
        :key="toast.id"
        :class="['minion-toast', `minion-toast-${toast.type}`]"
        role="status"
      >
        <i :class="['fa-solid', icons[toast.type] ?? 'fa-circle-info', 'minion-toast-icon']" aria-hidden="true"></i>
        <span class="minion-toast-message">{{ toast.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script>
import store from '../store.js';

export default {
  name: 'ToastNotifier',
  data() {
    return {icons: {danger: 'fa-circle-xmark', success: 'fa-circle-check'}, store};
  }
};
</script>

<style>
.minion-toaster {
  bottom: 1.25rem;
  pointer-events: none;
  position: fixed;
  right: 1.25rem;
  z-index: 1080;
}
.minion-toaster > div {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.minion-toast {
  align-items: center;
  background: var(--minion-canvas);
  border-left: 4px solid var(--minion-fg-muted);
  border-radius: 0.5rem;
  box-shadow:
    0 6px 24px rgba(var(--minion-shadow-rgb), 0.18),
    0 2px 6px rgba(var(--minion-shadow-rgb), 0.08);
  color: var(--minion-fg);
  display: flex;
  font-size: 14px;
  gap: 0.6rem;
  line-height: 1.3;
  max-width: 360px;
  min-width: 240px;
  padding: 0.65rem 0.9rem;
  pointer-events: auto;
}
.minion-toast-success {
  border-left-color: var(--minion-success);
}
.minion-toast-success .minion-toast-icon {
  color: var(--minion-success);
}
.minion-toast-danger {
  border-left-color: var(--minion-danger);
}
.minion-toast-danger .minion-toast-icon {
  color: var(--minion-danger);
}
.minion-toast-info .minion-toast-icon {
  color: var(--minion-accent);
}
.minion-toast-icon {
  font-size: 16px;
}
.minion-toast-message {
  flex: 1;
}
.minion-toast-enter-active,
.minion-toast-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}
.minion-toast-enter-from,
.minion-toast-leave-to {
  opacity: 0;
  transform: translateX(20px);
}
.minion-toast-move {
  transition: transform 0.25s ease;
}
</style>
