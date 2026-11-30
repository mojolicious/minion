<template>
  <article class="minion-tile minion-number-tile minion-schedule-tile">
    <div class="minion-activity-header">
      <div class="minion-tile-label">Next schedule</div>
      <span v-if="next" class="minion-schedule-name">{{ next.name }}</span>
    </div>
    <div class="minion-tile-value">{{ next ? countdown : 'None' }}</div>
  </article>
</template>

<script>
import {getData} from '../helpers/api.js';

export default {
  name: 'NextScheduleTile',
  data() {
    return {now: Date.now(), schedules: []};
  },
  computed: {
    countdown() {
      const seconds = Math.max(Math.ceil((this.next.time - this.now) / 1000), 0);
      const pad = value => String(value).padStart(2, '0');
      const [days, hours, minutes] = [
        Math.floor(seconds / 86400),
        Math.floor(seconds / 3600) % 24,
        Math.floor(seconds / 60) % 60
      ];
      if (days > 0) return `${days}d ${hours}h`;
      if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds % 60)}`;
      return `${pad(minutes)}:${pad(seconds % 60)}`;
    },
    next() {
      const active = this.schedules.filter(schedule => !schedule.paused);
      const times = active.map(schedule => ({name: schedule.name, time: Date.parse(schedule.next_run)}));
      return times.sort((a, b) => a.time - b.time)[0] ?? null;
    }
  },
  mounted() {
    this.load();

    // Schedules rarely change, but the next run moves after every dispatch
    this.timer = setInterval(() => document.hidden || this.load(), 60000);
    this.ticker = setInterval(() => {
      this.now = Date.now();
      if (this.next && this.next.time <= this.now && this.now - this.loaded > 10000) this.load();
    }, 1000);
  },
  unmounted() {
    clearInterval(this.timer);
    clearInterval(this.ticker);
  },
  methods: {
    async load() {
      this.loaded = Date.now();
      try {
        // shortcut: only the newest 1000 schedules, page through them if someone has more
        this.schedules = (await getData('schedules', {limit: 1000})).schedules;
      } catch (error) {
        console.warn(error);
      }
    }
  }
};
</script>

<style>
.minion-schedule-tile .minion-tile-value {
  font-variant-numeric: tabular-nums;
}
.minion-schedule-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
