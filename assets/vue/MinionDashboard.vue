<template>
  <div class="minion-dashboard mt-3">
    <NumberTile v-for="tile in tiles" :key="tile.label" :label="tile.label" :value="tile.value" />
    <SlotGauge :workers="workers" />
    <NextScheduleTile />
    <!-- Live charts with the same five minute window side by side, the fleet next to the last day below -->
    <ThroughputTile />
    <BacklogTile :backlog="backlog" />
    <WorkerRack :workers="workers" />
    <HistoryTile />
  </div>
</template>

<script>
import BacklogTile from './components/BacklogTile.vue';
import HistoryTile from './components/HistoryTile.vue';
import NextScheduleTile from './components/NextScheduleTile.vue';
import NumberTile from './components/NumberTile.vue';
import SlotGauge from './components/SlotGauge.vue';
import ThroughputTile from './components/ThroughputTile.vue';
import WorkerRack from './components/WorkerRack.vue';
import {getData} from './helpers/api.js';
import store from './store.js';

export default {
  name: 'MinionDashboard',
  components: {BacklogTile, HistoryTile, NextScheduleTile, NumberTile, SlotGauge, ThroughputTile, WorkerRack},
  data() {
    return {rawWorkers: [], store};
  },
  computed: {
    backlog() {
      const stats = this.store.stats;
      return stats.active_jobs + stats.inactive_jobs - stats.delayed_jobs;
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
    // Refresh while jobs start and finish, slower for big fleets to keep the responses small
    'store.statsTime'(time) {
      const {active_jobs: active, workers} = this.store.stats;
      const last = this.fetched;
      if (last === null || (active === last.active && workers === last.workers)) return;

      // Stats were not loaded yet when the workers were fetched
      if (last.workers === undefined) return (this.fetched = {...last, active, workers});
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
    async loadWorkers() {
      const {active_jobs: active, workers} = this.store.stats;
      this.fetched = {active, time: Date.now(), workers};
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
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.minion-tile {
  background: var(--minion-canvas);
  border: 1px solid var(--minion-border);
  border-radius: 6px;
  box-shadow: 0 1px 2px rgba(var(--minion-shadow-rgb), 0.04);
  color: var(--minion-fg-emphasis);
  min-width: 0;
  padding: 1rem;
}
.minion-tile-label {
  color: var(--minion-fg-muted);
  font-size: 0.78rem;
  font-weight: 600;
  text-transform: uppercase;
}
.minion-number-tile {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  justify-content: space-between;
  min-height: 122px;
}
.minion-tile-value {
  font-size: 2rem;
  font-weight: 600;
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
  align-items: start;
  display: flex;
  justify-content: space-between;
}
.minion-activity-total {
  font-size: 1.8rem;
  font-weight: 600;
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
.minion-activity-finished {
  fill: color-mix(in srgb, var(--minion-chart-1) 65%, transparent);
}
.minion-activity-failed {
  fill: color-mix(in srgb, var(--minion-chart-5) 65%, transparent);
}
.minion-history-bar:focus {
  outline: none;
}
.minion-history-bar:focus .minion-activity-finished {
  stroke: var(--minion-fg-emphasis);
  stroke-width: 1;
}
/* Chart colors are the same everywhere: chart-2 blue for work in the queue and in progress, 18% for areas, 2px lines */
.minion-backlog-area {
  fill: color-mix(in srgb, var(--minion-chart-2) 18%, transparent);
}
.minion-backlog-line {
  fill: none;
  stroke: var(--minion-chart-2);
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
