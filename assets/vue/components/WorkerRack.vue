<template>
  <article class="minion-tile minion-rack-tile">
    <div class="minion-activity-header">
      <div>
        <div class="minion-tile-label">Workers</div>
        <div class="minion-activity-total">{{ workers.length.toLocaleString() }}</div>
      </div>
      <span class="minion-rack-summary">{{ summary }}</span>
    </div>
    <!-- A fixed box like the charts of the other tiles, the panels and bays always fill it exactly -->
    <div
      ref="box"
      class="minion-rack"
      :style="{
        '--minion-rack-bay-gap': `${layout.spacing.bayGap}px`,
        '--minion-rack-pad': `${layout.spacing.pad}px`,
        '--minion-rack-panel-gap': `${layout.spacing.panelGap}px`
      }"
      role="img"
      :aria-label="description"
      @pointerleave="tooltip = null"
    >
      <div
        v-if="workers.length > 0 && layout.perSlot"
        class="minion-rack-panels"
        :class="{'minion-rack-labels': layout.bayHeight >= 12}"
        :style="{
          '--minion-rack-bay': `${layout.bayHeight}px`,
          gridTemplateColumns: `repeat(${layout.panelColumns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${layout.panelRows}, minmax(0, 1fr))`
        }"
      >
        <div
          v-for="worker in sorted"
          :key="worker.id"
          class="minion-rack-worker"
          :class="{'minion-rack-stale': worker.stale}"
          :style="{
            gridTemplateColumns: `repeat(${layout.bayColumns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${layout.bayRows}, minmax(0, 1fr))`
          }"
        >
          <router-link
            v-for="cell in cells(worker)"
            :key="cell.key"
            class="minion-rack-cell"
            :class="cell.classes"
            :to="cell.to"
            tabindex="-1"
            @pointerenter="showTooltip(cell.title, worker, $event, cell.job)"
          >
            <span v-if="cell.job !== undefined" class="minion-rack-task">{{ jobs[cell.job] }}</span>
          </router-link>
        </div>
      </div>
      <div
        v-else-if="workers.length > 0"
        class="minion-rack-panels minion-rack-dense"
        :style="{
          gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`
        }"
      >
        <router-link
          v-for="worker in sorted"
          :key="worker.id"
          class="minion-rack-cell"
          :class="[`minion-rack-heat-${heat(worker)}`, {'minion-rack-stale': worker.stale}]"
          :to="{name: 'workers', query: {id: worker.id}}"
          tabindex="-1"
          @pointerenter="showTooltip(workerTitle(worker), worker, $event)"
        ></router-link>
      </div>
    </div>
    <div v-if="live.length > 0" class="minion-activity-axis">
      <span class="minion-rack-uptime" style="left: 0">up {{ uptime }}</span>
      <span class="minion-rack-performed" style="left: 100%">{{ performed }} jobs performed</span>
    </div>
    <ChartTooltip v-if="tooltip" :x="tooltip.x" :y="tooltip.y" :title="tooltip.title" :subtitle="tooltip.subtitle" />
  </article>
</template>

<script>
import {getData} from '../helpers/api.js';
import store from '../store.js';
import ChartTooltip from './ChartTooltip.vue';
import dayjs from 'dayjs';

// Bays aim for this width to height ratio, the status light needs this many pixels on the left of a panel
const [RATIO, LIGHT] = [2.2, 10];

// Spacing in pixels from roomy to tight, the roomiest that still leaves bays big enough for task names wins (shared
// with the CSS through custom properties, so layout and rendering always agree)
const SPACINGS = [
  {bayGap: 5, pad: 6, panelGap: 12},
  {bayGap: 3, pad: 4, panelGap: 8},
  {bayGap: 2, pad: 2, panelGap: 4}
];

// Smallest bay before every worker gets a single cell instead
const MIN_BAY = 6;

const slots = worker => ({jobs: Number(worker.status?.jobs) || 0, spare: Number(worker.status?.spare) || 0});

export default {
  name: 'WorkerRack',
  components: {ChartTooltip},
  props: {
    workers: {type: Array, required: true}
  },
  data() {
    return {box: {height: 90, width: 400}, jobs: {}, store, tooltip: null};
  },
  computed: {
    description() {
      const busy = this.workers.reduce((total, worker) => total + worker.jobs.length, 0);
      return `${this.workers.length} workers, ${busy} of ${this.totalSlots} slots busy, ${this.stale} stale`;
    },
    hosts() {
      return [...new Set(this.workers.map(worker => worker.host))];
    },
    // Panels per row and bays per row that fill the box with bays closest to the intended shape and the fewest holes
    layout() {
      const {height, width} = this.box;
      const count = Math.max(this.workers.length, 1);
      const slots = Math.max(...this.workers.map(worker => this.cells(worker).length), 1);
      const fit = (size, parts, gap) => (size - gap * (parts - 1)) / parts;

      let fallback = null;
      for (const spacing of SPACINGS) {
        const {bayGap, pad, panelGap} = spacing;
        let best = null;
        for (let panelColumns = 1; panelColumns <= count; panelColumns++) {
          const panelRows = Math.ceil(count / panelColumns);
          const [panelWidth, panelHeight] = [fit(width, panelColumns, panelGap), fit(height, panelRows, panelGap)];
          for (let bayColumns = 1; bayColumns <= slots; bayColumns++) {
            const bayRows = Math.ceil(slots / bayColumns);
            const bayWidth = fit(panelWidth - pad * 2 - LIGHT, bayColumns, bayGap);
            const bayHeight = fit(panelHeight - pad * 2, bayRows, bayGap);
            if (bayWidth < MIN_BAY || bayHeight < MIN_BAY) continue;
            // Empty spaces look like mistakes, especially missing panels
            const panelHoles = (panelColumns * panelRows - count) / (panelColumns * panelRows);
            const holes = panelHoles * 2 + ((bayColumns * bayRows - slots) / (bayColumns * bayRows)) * 1.5;
            const score = Math.abs(Math.log(bayWidth / bayHeight / RATIO)) + holes;
            if (best === null || score < best.score) {
              best = {bayColumns, bayHeight, bayRows, panelColumns, panelRows, perSlot: true, score, spacing};
            }
          }
        }
        if (best !== null && best.bayHeight >= 12) return best;
        // Without room for task names the tightest spacing leaves the most room for the bays
        fallback = best ?? fallback;
      }
      if (fallback !== null) return fallback;

      // One square-ish cell per worker
      let cells = {columns: count, perSlot: false, rows: 1, score: Infinity, spacing: SPACINGS[2]};
      for (let columns = 1; columns <= count; columns++) {
        const rows = Math.ceil(count / columns);
        const [cellWidth, cellHeight] = [fit(width, columns, 2), fit(height, rows, 2)];
        if (cellWidth <= 0 || cellHeight <= 0) continue;
        const score = Math.abs(Math.log(cellWidth / cellHeight));
        if (score < cells.score) cells = {columns, perSlot: false, rows, score, spacing: SPACINGS[2]};
      }
      return cells;
    },
    // Stable order, so lights do not jump around
    sorted() {
      return [...this.workers].sort((a, b) => a.id - b.id);
    },
    stale() {
      return this.workers.filter(worker => worker.stale).length;
    },
    live() {
      return this.workers.filter(worker => !worker.stale);
    },
    performed() {
      return this.live.reduce((total, worker) => total + (Number(worker.status?.performed) || 0), 0).toLocaleString();
    },
    summary() {
      const parts = [];
      if (this.hosts.length === 1) parts.push(this.hosts[0]);
      else if (this.hosts.length > 1) parts.push(`${this.hosts.length.toLocaleString()} hosts`);
      if (this.stale > 0) parts.push(`${this.stale.toLocaleString()} stale`);
      return parts.join(' · ');
    },
    // Of the longest running live worker
    uptime() {
      const started = Math.min(...this.live.map(worker => Date.parse(worker.started)));
      return dayjs.duration(Math.max(this.store.now - started, 0)).humanize();
    },
    totalSlots() {
      return this.workers.reduce((total, worker) => total + slots(worker).jobs + slots(worker).spare, 0);
    }
  },
  watch: {
    workers: {handler: 'loadTasks', immediate: true}
  },
  mounted() {
    this.observer = new ResizeObserver(([entry]) => {
      const {height, width} = entry.contentRect;
      this.box = {height, width};
    });
    this.observer.observe(this.$refs.box);
  },
  unmounted() {
    this.observer.disconnect();
  },
  methods: {
    // Busy slots fill the regular slots first and then the spare ones
    cells(worker) {
      const to = {name: 'workers', query: {id: worker.id}};
      const {jobs, spare} = slots(worker);
      if (jobs + spare === 0) return [{classes: 'minion-rack-unknown', key: 0, title: 'No slots reported', to}];
      return Array.from({length: jobs + spare}, (_, index) => {
        const job = worker.jobs[index];
        const classes = {'minion-rack-busy': job !== undefined, 'minion-rack-spare': index >= jobs};
        if (job === undefined) return {classes, key: index, title: index >= jobs ? 'Free spare slot' : 'Free slot', to};
        return {classes, job, key: index, title: this.jobs[job] ?? `Job ${job}`, to: {name: 'jobs', query: {id: job}}};
      });
    },
    heat(worker) {
      const ratio = worker.jobs.length / Math.max(slots(worker).jobs, 1);
      return ratio === 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
    },
    // The task of a job never changes, so every job is only fetched once and only while there are slots to show it
    // (in the bays or their tooltips)
    async loadTasks() {
      if (!this.layout.perSlot) return;
      const ids = this.workers.flatMap(worker => worker.jobs);
      const missing = ids.filter(id => this.jobs[id] === undefined);
      const tasks = {...this.jobs};
      if (missing.length > 0) {
        try {
          for (const job of (await getData('jobs', {id: missing, limit: missing.length})).jobs)
            tasks[job.id] = job.task;
        } catch (error) {
          console.warn(error);
        }
      }
      this.jobs = Object.fromEntries(ids.filter(id => tasks[id] !== undefined).map(id => [id, tasks[id]]));
    },
    // The task is the title, so the job id moves to the subtitle
    showTooltip(title, worker, event, job) {
      const tile = event.currentTarget.closest('.minion-rack-tile').getBoundingClientRect();
      const cell = event.currentTarget.getBoundingClientRect();
      const lastSeen = worker.stale ? `, last seen ${dayjs(worker.notified).fromNow()}` : '';
      this.tooltip = {
        subtitle: `${this.jobs[job] === undefined ? '' : `job ${job}, `}worker ${worker.id} on ${worker.host}${lastSeen}`,
        title,
        x: Math.min(Math.max(cell.left + cell.width / 2 - tile.left, 110), tile.width - 110),
        y: cell.top - tile.top
      };
    },
    workerTitle(worker) {
      return `${worker.jobs.length.toLocaleString()} / ${slots(worker).jobs.toLocaleString()} busy`;
    }
  }
};
</script>

<style>
/* Half the width next to throughput, mirroring the history and backlog row */
.minion-rack-tile {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  container-type: inline-size;
  grid-column: span 2;
  position: relative;
}
@media (max-width: 575.98px) {
  .minion-rack-tile {
    grid-column: span 1;
  }
}
.minion-rack {
  flex: 1;
  min-height: 72px;
  position: relative;
}
.minion-rack-panels {
  display: grid;
  gap: var(--minion-rack-panel-gap);
  inset: 0;
  position: absolute;
}
.minion-rack-dense {
  gap: 2px;
}

/* Every worker is a solid panel with a small status light, no outline so it does not echo the tile border */
.minion-rack-worker {
  background: color-mix(in srgb, var(--minion-border-muted) 22%, var(--minion-canvas));
  border-radius: calc(min(6px, var(--minion-rack-bay) / 4) + 3px);
  display: grid;
  gap: var(--minion-rack-bay-gap);
  padding: var(--minion-rack-pad) var(--minion-rack-pad) var(--minion-rack-pad) calc(var(--minion-rack-pad) + 10px);
  position: relative;
}
[data-bs-theme='light'] .minion-rack-worker {
  background: var(--minion-canvas-subtle);
}
.minion-rack-worker::before {
  background: var(--minion-chart-1);
  border-radius: 50%;
  content: '';
  height: 5px;
  left: 6px;
  position: absolute;
  top: calc(50% - 2.5px);
  width: 5px;
}
.minion-rack-worker.minion-rack-stale {
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--minion-chart-7) 60%, transparent);
}
.minion-rack-worker.minion-rack-stale::before {
  background: var(--minion-chart-7);
}
.minion-rack-cell {
  background: var(--minion-border-muted);
  align-items: center;
  border-radius: min(6px, calc(var(--minion-rack-bay, 10px) / 4));
  container-type: inline-size;
  display: flex;
  min-height: 0;
  overflow: hidden;
  position: relative;
  text-decoration: none;
  transition:
    background-color 0.6s ease,
    box-shadow 0.6s ease;
}
.minion-rack-cell:hover {
  box-shadow: 0 0 0 1px var(--minion-fg-muted);
}
/* Free slots are empty outlines, spare ones dashed since they only get used when the regular ones are full */
.minion-rack-worker .minion-rack-cell:not(.minion-rack-busy) {
  background: transparent;
}
.minion-rack-worker .minion-rack-cell:not(.minion-rack-busy, :hover) {
  box-shadow: inset 0 0 0 1px var(--minion-border-muted);
}
.minion-rack-worker .minion-rack-spare:not(.minion-rack-busy, :hover) {
  box-shadow: none;
  outline: 1px dashed var(--minion-border-muted);
  outline-offset: -1px;
}
.minion-rack-unknown {
  background: transparent;
  outline: 1px dashed var(--minion-chart-track);
  outline-offset: -1px;
}
/* A busy slot is a screen switched on, the darkest surface with a thin light in the color of the worker status light,
   color stays reserved for state so the rack does not pull attention from the other tiles */
.minion-rack-busy {
  background: var(--minion-canvas);
  box-shadow: inset 0 0 0 1px var(--minion-border);
}
.minion-rack-busy::before {
  background: var(--minion-chart-1);
  border-radius: 1px;
  content: '';
  height: min(56%, 18px);
  left: clamp(3px, 5cqi, 6px);
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 2px;
}
/* Heatmap shades on the same base as free slots, so they darken steadily with load */
.minion-rack-cell.minion-rack-heat-1 {
  background: color-mix(in srgb, var(--minion-chart-2) 8%, var(--minion-border-muted));
}
.minion-rack-cell.minion-rack-heat-2 {
  background: color-mix(in srgb, var(--minion-chart-2) 14%, var(--minion-border-muted));
}
.minion-rack-cell.minion-rack-heat-3 {
  background: color-mix(in srgb, var(--minion-chart-2) 20%, var(--minion-border-muted));
}
.minion-rack-cell.minion-rack-heat-4 {
  background: color-mix(in srgb, var(--minion-chart-2) 28%, var(--minion-border-muted));
}
/* Task names are identifiers, shown in plain monospace ink like in the job lists, and faded
   out instead of cut off with an ellipsis */
.minion-rack-task {
  color: var(--minion-fg);
  display: none;
  font-family: var(--bs-font-monospace);
  font-size: min(clamp(0.4rem, 7cqi + 0.2rem, 0.66rem), calc(var(--minion-rack-bay) * 0.45));
  mask-image: linear-gradient(90deg, #000 calc(100% - min(0.9rem, 30%)), transparent calc(100% - min(0.3rem, 8%)));
  overflow: hidden;
  padding: 0 clamp(2px, 8cqi, 0.45rem) 0 calc(clamp(3px, 5cqi, 6px) + 2px + clamp(3px, 5cqi, 0.35rem));
  white-space: nowrap;
  width: 100%;
}
.minion-rack-stale .minion-rack-cell {
  opacity: 0.4;
}
.minion-rack-cell.minion-rack-stale {
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--minion-chart-7);
}
/* Light mode derives every slot color from one base, so busy always reads darker than free */
[data-bs-theme='light'] .minion-rack {
  --minion-rack-base: color-mix(in srgb, var(--minion-border-muted) 60%, var(--minion-canvas));
}
[data-bs-theme='light'] .minion-rack-cell {
  background: var(--minion-rack-base);
}
[data-bs-theme='light'] .minion-rack-cell.minion-rack-heat-4 {
  background: color-mix(in srgb, var(--minion-chart-2) 17%, var(--minion-rack-base));
}
/* In light mode the screen is raised paper instead */
[data-bs-theme='light'] .minion-rack-busy {
  background: var(--minion-canvas);
  box-shadow:
    inset 0 0 0 1px var(--minion-border),
    0 1px 2px rgba(var(--minion-shadow-rgb), 0.08);
}
[data-bs-theme='light'] .minion-rack-cell.minion-rack-heat-1 {
  background: color-mix(in srgb, var(--minion-chart-2) 5%, var(--minion-rack-base));
}
[data-bs-theme='light'] .minion-rack-cell.minion-rack-heat-2 {
  background: color-mix(in srgb, var(--minion-chart-2) 9%, var(--minion-rack-base));
}
[data-bs-theme='light'] .minion-rack-cell.minion-rack-heat-3 {
  background: color-mix(in srgb, var(--minion-chart-2) 13%, var(--minion-rack-base));
}
[data-bs-theme='light'] .minion-rack-cell.minion-rack-stale {
  background: transparent;
}
/* Tasks get smaller with the slots, even barely legible they make the rack feel real */
.minion-rack-labels .minion-rack-task {
  display: block;
}
@container (max-width: 19px) {
  .minion-rack-task {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .minion-rack-cell {
    transition: none;
  }
}
</style>
