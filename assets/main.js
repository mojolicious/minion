import '@fortawesome/fontawesome-free/css/brands.css';
import '@fortawesome/fontawesome-free/css/fontawesome.css';
import '@fortawesome/fontawesome-free/css/regular.css';
import '@fortawesome/fontawesome-free/css/solid.css';
import 'bootstrap/dist/css/bootstrap.css';
import './css/app.css';
import 'bootstrap';
import MinionApp from './vue/MinionApp.vue';
import MinionDashboard from './vue/MinionDashboard.vue';
import MinionJobs from './vue/MinionJobs.vue';
import MinionLocks from './vue/MinionLocks.vue';
import MinionSchedules from './vue/MinionSchedules.vue';
import MinionWorkers from './vue/MinionWorkers.vue';
import store from './vue/store.js';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import relativeTime from 'dayjs/plugin/relativeTime';
import {createApp} from 'vue';
import {createRouter, createWebHistory} from 'vue-router';

dayjs.extend(duration);
dayjs.extend(relativeTime);

const el = document.getElementById('minion');
store.config = JSON.parse(el.dataset.config);

const router = createRouter({
  history: createWebHistory(store.config.base),
  routes: [
    {path: '/', name: 'dashboard', component: MinionDashboard, meta: {title: 'Dashboard'}},
    {path: '/jobs', name: 'jobs', component: MinionJobs, meta: {title: 'Jobs'}},
    {path: '/locks', name: 'locks', component: MinionLocks, meta: {title: 'Locks'}},
    {path: '/schedules', name: 'schedules', component: MinionSchedules, meta: {title: 'Schedules'}},
    {path: '/workers', name: 'workers', component: MinionWorkers, meta: {title: 'Workers'}}
  ]
});

router.afterEach(to => (document.title = `Minion - ${to.meta.title}`));

createApp(MinionApp).use(router).mount(el);
