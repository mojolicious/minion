<template>
  <div class="minion-dashboard mt-3">
    <NumberTile v-for="tile in tiles" :key="tile.label" :label="tile.label" :value="tile.value" />
    <SlotGauge :workers="workers" />
    <NextScheduleTile />
    <!-- The last five minutes, then the work in progress, then the last day -->
    <ThroughputTile />
    <BacklogTile :backlog="backlog" />
    <RunningTasksTile :jobs="running" :recent="recentTasks" />
    <LongestRunningTile :jobs="running" :recent="recent" />
    <HistoryTile />
  </div>
</template>

<script>
import BacklogTile from './components/BacklogTile.vue';
import HistoryTile from './components/HistoryTile.vue';
import LongestRunningTile from './components/LongestRunningTile.vue';
import NextScheduleTile from './components/NextScheduleTile.vue';
import NumberTile from './components/NumberTile.vue';
import RunningTasksTile from './components/RunningTasksTile.vue';
import SlotGauge from './components/SlotGauge.vue';
import ThroughputTile from './components/ThroughputTile.vue';
import {getData} from './helpers/api.js';
import store from './store.js';

// Job ids per request, so even large fleets stay well below the request line limit
const CHUNK = 100;

// Finished jobs and tasks remembered to fill the task tiles, as many as they have rows
const RECENT = 5;

export default {
  name: 'MinionDashboard',
  components: {
    BacklogTile,
    HistoryTile,
    LongestRunningTile,
    NextScheduleTile,
    NumberTile,
    RunningTasksTile,
    SlotGauge,
    ThroughputTile
  },
  data() {
    return {jobs: {}, rawWorkers: [], recent: [], recentTasks: [], store};
  },
  computed: {
    backlog() {
      const stats = this.store.stats;
      return stats.active_jobs + stats.inactive_jobs - stats.delayed_jobs;
    },
    // Jobs the workers report as running, for the task tiles
    running() {
      return this.rawWorkers.flatMap(worker => worker.jobs).flatMap(id => this.jobs[id] ?? []);
    },
    tiles() {
      const {stats} = this.store;
      return [
        {label: 'Processed jobs', value: stats.enqueued_jobs - (stats.inactive_jobs + stats.active_jobs)},
        {label: 'Delayed jobs', value: stats.delayed_jobs}
      ];
    },
    workers() {
      // shortcut: client clock vs server notified, skew is irrelevant against the 30 minute missing_after
      const since = (this.store.statsTime ?? Date.now()) - this.store.config.missingAfter * 1000;
      return this.rawWorkers.map(worker => ({...worker, stale: Date.parse(worker.notified) <= since}));
    }
  },
  watch: {
    rawWorkers: 'loadJobs',

    // Refresh while jobs start and finish, slower for big fleets to keep the responses small, finished jobs count too
    // since a job can end just as another one starts
    'store.statsTime'(time) {
      const {active_jobs: active, failed_jobs: failed, finished_jobs: finished, workers} = this.store.stats;
      const ended = failed + finished;
      const last = this.fetched;
      if (last === null || (active === last.active && ended === last.ended && workers === last.workers)) return;

      // Stats were not loaded yet when the workers were fetched
      if (last.workers === undefined) return (this.fetched = {...last, active, ended, workers});
      if (time - last.time >= (this.rawWorkers.length > 100 ? 15000 : 3000)) this.loadWorkers();
    }
  },
  created() {
    this.fetched = null;
  },
  mounted() {
    this.loadWorkers();

    // Worker status only changes with heartbeats (every 5 minutes by default)
    this.timer = setInterval(() => document.hidden || this.loadWorkers(), 60000);
  },
  unmounted() {
    clearInterval(this.timer);
  },
  methods: {
    // Task and start of a job never change, so every running job is only fetched once, and once more when it is done
    async loadJobs() {
      const ids = this.rawWorkers.flatMap(worker => worker.jobs);
      const jobs = Object.fromEntries(ids.flatMap(id => (this.jobs[id] ? [[id, this.jobs[id]]] : [])));
      const gone = new Set(Object.keys(this.jobs).map(Number));
      for (const id of ids) gone.delete(id);
      const wanted = [...ids.filter(id => jobs[id] === undefined), ...gone];
      const recent = [];
      try {
        for (let i = 0; i < wanted.length; i += CHUNK) {
          const chunk = wanted.slice(i, i + CHUNK);
          const found = (await getData('jobs', {id: chunk, limit: chunk.length})).jobs;
          for (const {finished, id, started, state, task} of found) {
            // Retried jobs are waiting again and not done yet
            if (!gone.has(id)) jobs[id] = {id, started, task};
            else if (state === 'finished' || state === 'failed') recent.push({finished, id, started, task});
          }
        }
      } catch (error) {
        console.warn(error);
      }
      this.jobs = jobs;
      recent.sort((a, b) => Date.parse(b.finished) - Date.parse(a.finished));
      if (recent.length === 0) return;
      this.recent = [...recent, ...this.recent].slice(0, RECENT);
      // Tasks separately, so one busy task with many jobs does not push all the others out
      this.recentTasks = [...new Set([...recent.map(job => job.task), ...this.recentTasks])].slice(0, RECENT);
    },
    async loadWorkers() {
      const {active_jobs: active, failed_jobs: failed, finished_jobs: finished, workers} = this.store.stats;
      this.fetched = {active, ended: failed + finished, time: Date.now(), workers};
      try {
        // shortcut: only the newest 1000 workers, page through them if someone runs more
        this.rawWorkers = (await getData('workers', {limit: 1000})).workers;
      } catch (error) {
        console.warn(error);
      }
    }
  }
};
</script>

<style>
.minion-dashboard {
  --minion-chart-1: #11766d;
  --minion-chart-2: #3c65ae;
  --minion-fg: #43576b;
  --minion-fg-muted: #5d6e7c;
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
[data-bs-theme='dark'] .minion-dashboard {
  --minion-chart-1: #5bc4af;
  --minion-chart-2: #84adf4;
  --minion-fg: #bac9d6;
  --minion-fg-muted: #94a5b4;
}
.minion-tile {
  --minion-tile-hue: var(--minion-chart-2);
  --minion-tile-text: color-mix(in srgb, var(--minion-fg) 82%, var(--minion-tile-hue));
  background:
    linear-gradient(145deg, color-mix(in srgb, var(--minion-tile-hue) 7%, transparent), transparent),
    color-mix(in srgb, var(--minion-canvas) 75%, transparent);
  border: 1px solid var(--minion-border-muted);
  border-radius: 0.5rem;
  color: var(--minion-tile-text);
  min-width: 0;
  padding: clamp(0.9rem, 1.5vw, 1.25rem);
}
.minion-slot-tile.minion-slot-warning {
  --minion-tile-hue: var(--minion-chart-7);
}
.minion-slot-tile.minion-slot-saturated {
  --minion-tile-hue: var(--minion-chart-5);
}
.minion-tile-label {
  color: var(--minion-fg-muted);
  font-size: 0.875rem;
  font-weight: 500;
}
.minion-tile-value,
.minion-activity-total {
  font-variant-numeric: tabular-nums;
  font-weight: 400;
  letter-spacing: -0.04em;
}
.minion-number-tile {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  justify-content: space-between;
  min-height: 122px;
}
.minion-tile-value {
  font-size: 2.5rem;
  line-height: 1;
  overflow-wrap: anywhere;
}
/* Charts grow to fill their tile, so the axes of tiles side by side line up */
.minion-activity-tile {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  grid-column: span 2;
  position: relative;
}
.minion-activity-header {
  align-items: baseline;
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.5rem;
  justify-content: space-between;
}
.minion-activity-total {
  font-size: 2rem;
  line-height: 1.1;
  margin-top: 0.25rem;
}
.minion-activity-header span,
.minion-activity-axis {
  color: var(--minion-fg-muted);
  font-size: 0.78rem;
  font-weight: 500;
}
.minion-activity-chart {
  flex: 1 1 72px;
  height: auto;
  min-height: 72px;
  overflow: visible;
  width: 100%;
}
.minion-activity-baseline {
  stroke: var(--minion-border-muted);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
.minion-activity-hitbox {
  fill: transparent;
}
.minion-activity-empty {
  fill: var(--minion-border-muted);
}
.minion-activity-bar {
  fill: color-mix(in srgb, var(--minion-tile-hue) 80%, transparent);
}
.minion-history-bar:focus {
  outline: none;
}
.minion-history-bar:focus .minion-activity-bar {
  stroke: var(--minion-fg-emphasis);
  stroke-width: 1;
}
/* Charts are drawn in the hue of their tile, flat translucent areas under 2px lines */
.minion-backlog-area {
  fill: color-mix(in srgb, var(--minion-tile-hue) 25%, transparent);
}
.minion-backlog-line {
  fill: none;
  stroke: var(--minion-tile-hue);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}
.minion-activity-axis {
  height: 1rem;
  position: relative;
}
.minion-activity-axis span {
  position: absolute;
  transform: translateX(-50%);
  white-space: nowrap;
}
.minion-activity-axis span:first-child {
  transform: translateX(0);
}
.minion-activity-axis span:last-child {
  transform: translateX(-100%);
}
/* The last day gets the full width, so the hours have room */
.minion-activity-tile.minion-history-tile {
  grid-column: 1 / -1;
}
/* Ranked bars of the task tiles, every row is a link into the job list, room for all five rows (ROWS in the tiles) is
   always reserved, so the tiles do not change their height while jobs start and finish */
.minion-tasks-rows {
  display: grid;
  gap: 0.55rem 0.75rem;
  grid-template-columns: minmax(0, 9.5rem) minmax(0, 1fr) 3.5rem;
  grid-template-rows: repeat(5, 1rem);
}
.minion-tasks-row {
  align-items: center;
  color: inherit;
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  text-decoration: none;
}
.minion-tasks-row:hover .minion-tasks-name {
  color: var(--minion-fg-emphasis);
  text-decoration: underline;
}
/* Task names are identifiers, plain monospace like in the job lists, and long ones fade out at the edge of their column
   instead of being cut off with an ellipsis, like in the old worker rack */
.minion-tasks-name {
  color: var(--minion-fg);
  font-family: var(--bs-font-monospace);
  font-size: 0.72rem;
  mask-image: linear-gradient(90deg, #000 calc(100% - 1.5rem), transparent);
  overflow: hidden;
  white-space: nowrap;
}
.minion-tasks-other .minion-tasks-name {
  color: var(--minion-fg-muted);
  font-family: inherit;
  font-size: 0.75rem;
}
.minion-tasks-value {
  color: var(--minion-fg-muted);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}
.minion-tasks-track {
  background: color-mix(in srgb, var(--minion-tile-hue) 12%, transparent);
  border-radius: 2px;
  display: block;
  height: 10px;
}
.minion-tasks-bar {
  background: color-mix(in srgb, var(--minion-tile-hue) 45%, transparent);
  border-radius: 2px;
  display: block;
  height: 100%;
  min-width: 2px;
  overflow: hidden;
  position: relative;
  transition: width 0.6s ease;
}
/* One glint sweeps through the bar and rests, so even a single full bar shows the work is still in progress, moved with
   a transform to stay off the main thread on dashboards left open all day */
.minion-tasks-bar::after {
  animation: minion-tasks-glint 3.2s ease-in-out infinite;
  background: linear-gradient(90deg, transparent 20%, var(--minion-tile-hue), transparent 80%);
  content: '';
  inset: 0;
  opacity: 0.6;
  position: absolute;
  transform: translateX(-100%);
}
/* Rows glint one after another, a ripple down the chart instead of a mechanical blink */
.minion-tasks-row:nth-child(2) .minion-tasks-bar::after {
  animation-delay: 0.15s;
}
.minion-tasks-row:nth-child(3) .minion-tasks-bar::after {
  animation-delay: 0.3s;
}
.minion-tasks-row:nth-child(4) .minion-tasks-bar::after {
  animation-delay: 0.45s;
}
.minion-tasks-row:nth-child(5) .minion-tasks-bar::after {
  animation-delay: 0.6s;
}
/* Finished work only fills free rows, it fades towards the end of the list and does not glint */
.minion-tasks-recent {
  opacity: calc(0.7 - var(--minion-recent) * 0.1);
}
.minion-tasks-recent .minion-tasks-bar::after {
  display: none;
}
@keyframes minion-tasks-glint {
  40%,
  100% {
    transform: translateX(100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .minion-tasks-bar {
    transition: none;
  }
  .minion-tasks-bar::after {
    display: none;
  }
}

@media (max-width: 991.98px) {
  .minion-dashboard {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 575.98px) {
  .minion-dashboard {
    grid-template-columns: minmax(0, 1fr);
  }
  .minion-activity-tile {
    grid-column: span 1;
  }
}
</style>
