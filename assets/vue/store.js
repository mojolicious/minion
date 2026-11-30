import {reactive} from 'vue';

// Shared by all pages
const store = reactive({
  config: {},
  now: Date.now(),
  stats: {
    active_jobs: 0,
    active_locks: 0,
    active_workers: 0,
    delayed_jobs: 0,
    enqueued_jobs: 0,
    failed_jobs: 0,
    finished_jobs: 0,
    inactive_jobs: 0,
    inactive_workers: 0,
    schedules: 0,
    uptime: 0
  },
  statsTime: null,
  toasts: []
});

let nextId = 1;
export function notify(type, message, duration = 3000) {
  const id = nextId++;
  store.toasts.push({id, message, type});
  setTimeout(() => (store.toasts = store.toasts.filter(toast => toast.id !== id)), duration);
}

export default store;
