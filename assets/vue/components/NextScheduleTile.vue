<template>
  <!-- A digital clock counting down to the next run, the schedule is in the tooltip -->
  <article class="minion-tile minion-number-tile minion-schedule-tile" :title="details">
    <div class="minion-tile-label">Next schedule</div>
    <div v-if="next" class="minion-tile-value minion-schedule-clock">
      <span class="minion-schedule-lit">{{ countdown }}</span>
    </div>
    <div v-else class="minion-tile-value">None</div>
  </article>
</template>

<script>
import {getData} from '../helpers/api.js';
import dayjs from 'dayjs';

export default {
  name: 'NextScheduleTile',
  data() {
    return {now: Date.now(), schedules: []};
  },
  computed: {
    // Fits the fixed 88:88:88 display, longer waits are shown in days
    countdown() {
      const seconds = Math.max(Math.ceil((this.next.time - this.now) / 1000), 0);
      const pad = value => String(value).padStart(2, '0');
      const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60];
      if (hours > 99) return `${Math.floor(hours / 24)}d`;
      if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds % 60)}`;
      return `${pad(minutes)}:${pad(seconds % 60)}`;
    },
    // The display only shows whole days for long waits, so those get the date
    details() {
      if (this.next === null) return 'No schedules';
      const time = dayjs(this.next.time);
      return `${this.next.name} at ${time.format(time.diff(this.now, 'hour') < 24 ? 'HH:mm' : 'MMM D, HH:mm')}`;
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
@font-face {
  font-display: block;
  font-family: 'DSEG7 Classic';
  src: url('dseg/fonts/DSEG7-Classic/DSEG7Classic-Regular.woff2') format('woff2');
}
/* Every digit position is always there, the unused ones stay unlit like on a real display, so the clock looks the
   same for any wait and never changes its width */
.minion-schedule-tile .minion-schedule-clock {
  align-self: start;
  font-family: 'DSEG7 Classic', monospace;
  font-size: 1.9rem;
  letter-spacing: 0.02em;
  position: relative;
  /* The segment digits have no descent, this lifts them onto the baseline of the other numbers */
  top: -0.2rem;
}
.minion-schedule-clock::before {
  content: '88:88:88';
  opacity: 0.07;
}
.minion-schedule-lit {
  position: absolute;
  right: 0;
  top: 0;
}
</style>
