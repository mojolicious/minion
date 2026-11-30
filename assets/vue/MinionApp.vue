<template>
  <nav class="navbar navbar-expand-lg minion-navbar border-bottom">
    <div class="container">
      <router-link :to="{name: 'dashboard'}" class="navbar-brand minion-brand">
        <img :src="logo.src" :srcset="`${logo.src2x} 2x`" alt="Minion" />
      </router-link>
      <button
        class="navbar-toggler"
        type="button"
        data-bs-toggle="collapse"
        data-bs-target="#minion-navbar"
        aria-controls="minion-navbar"
        aria-expanded="false"
        aria-label="Toggle navigation"
      >
        <span class="navbar-toggler-icon"></span>
      </button>
      <div id="minion-navbar" class="collapse navbar-collapse">
        <ul class="navbar-nav me-auto">
          <li v-for="link in links" :key="link.label" class="nav-item">
            <router-link v-slot="{href, navigate}" :to="link.to" custom>
              <a
                :href="href"
                :class="['nav-link', {active: link.active}]"
                :aria-current="link.active ? 'page' : null"
                @click="navigate"
              >
                {{ link.label }} <span :class="`badge rounded-pill text-bg-${link.color}`">{{ link.count }}</span>
              </a>
            </router-link>
          </li>
        </ul>
        <ul class="navbar-nav align-items-lg-center">
          <li class="nav-item me-lg-2">
            <button
              type="button"
              :class="['minion-theme-toggle', {'is-dark': isDark}]"
              role="switch"
              :aria-checked="isDark ? 'true' : 'false'"
              aria-label="Dark mode"
              :title="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
              @click="toggleTheme"
            >
              <i class="fa-regular fa-sun" aria-hidden="true"></i>
              <i class="fa-regular fa-moon" aria-hidden="true"></i>
              <span class="minion-theme-toggle-knob" aria-hidden="true">
                <i :class="isDark ? 'fa-regular fa-moon' : 'fa-regular fa-sun'"></i>
              </span>
            </button>
          </li>
          <li class="nav-item">
            <a class="nav-link" :href="store.config.returnTo">Back to Site</a>
          </li>
        </ul>
      </div>
    </div>
  </nav>
  <div class="container flex-grow-1">
    <router-view />
  </div>
  <ToastNotifier />
  <footer class="container-fluid p-3 mt-4 minion-footer">
    <div class="container">
      <div class="row">
        <div class="col-sm align-self-center text-center">
          <b>Minion</b> {{ store.config.version }} with {{ store.config.backend }} backend
        </div>
        <div class="col-sm align-self-center text-center">
          <i class="fa-regular fa-copyright"></i> 2014-2026 Sebastian Riedel and the
          <a href="https://docs.mojolicious.org/Minion#AUTHORS">Minion contributors</a>.
        </div>
        <div class="col-sm align-self-center text-center minion-social">
          <a title="GitHub" href="https://github.com/mojolicious/minion"><i class="fa-brands fa-github-alt"></i></a>
          <a title="Mastodon" href="https://fosstodon.org/@mojolicious"><i class="fa-brands fa-mastodon"></i></a>
          <a title="LinkedIn" href="https://www.linkedin.com/groups/8963713/"><i class="fa-brands fa-linkedin"></i></a>
        </div>
      </div>
    </div>
  </footer>
</template>

<script>
import black2x from '../images/logo-black-2x.png';
import black from '../images/logo-black.png';
import white2x from '../images/logo-white-2x.png';
import white from '../images/logo-white.png';
import ToastNotifier from './components/ToastNotifier.vue';
import {getData} from './helpers/api.js';
import store from './store.js';

export default {
  name: 'MinionApp',
  components: {ToastNotifier},
  data() {
    return {isDark: document.documentElement.dataset.bsTheme === 'dark', store, timer: null};
  },
  computed: {
    logo() {
      return this.isDark ? {src: white, src2x: white2x} : {src: black, src2x: black2x};
    },
    links() {
      const {name, query} = this.$route;
      const stats = this.store.stats;
      const jobs = state => ({
        active: name === 'jobs' && query.state === state,
        to: {name: 'jobs', query: {state}}
      });
      const page = page => ({active: name === page, to: {name: page}});
      return [
        {label: 'Inactive', count: stats.inactive_jobs, color: 'secondary', ...jobs('inactive')},
        {label: 'Active', count: stats.active_jobs, color: 'primary', ...jobs('active')},
        {label: 'Finished', count: stats.finished_jobs, color: 'success', ...jobs('finished')},
        {label: 'Failed', count: stats.failed_jobs, color: 'danger', ...jobs('failed')},
        {label: 'Locks', count: stats.active_locks, color: 'secondary', ...page('locks')},
        {label: 'Schedules', count: stats.schedules, color: 'secondary', ...page('schedules')},
        {
          label: 'Workers',
          count: stats.active_workers + stats.inactive_workers,
          color: 'secondary',
          ...page('workers')
        }
      ];
    }
  },
  mounted() {
    document.addEventListener('visibilitychange', this.pollStats);
    this.pollStats();
    setInterval(() => (this.store.now = Date.now()), 30000);
  },
  methods: {
    // Paused while the tab is hidden, so forgotten tabs do not keep the database busy
    async pollStats() {
      clearTimeout(this.timer);
      if (document.hidden) return;

      try {
        this.store.stats = await getData('stats');
        this.store.statsTime = Date.now();
      } catch (error) {
        console.warn(error);
      }
      clearTimeout(this.timer);
      this.timer = setTimeout(this.pollStats, 3000);
    },
    toggleTheme() {
      this.isDark = !this.isDark;
      const theme = this.isDark ? 'dark' : 'light';
      document.documentElement.dataset.bsTheme = theme;

      // The server renders the right theme on the next request (no flash)
      document.cookie = `minion_theme=${theme}; path=/; max-age=31536000; samesite=lax`;
    }
  }
};
</script>
