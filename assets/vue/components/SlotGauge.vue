<template>
  <!-- Laid out like the other number tiles, the arc is the tile's chart and the details are in the tooltip -->
  <article class="minion-tile minion-number-tile minion-slot-tile" :class="{[level]: busy > 0}" :title="description">
    <div class="minion-tile-label">Job slots</div>
    <div class="minion-tile-value">
      <template v-if="total === 0">None</template>
      <template v-else>
        {{ busy.toLocaleString() }} <span class="minion-slot-of">/ {{ capacity.jobs.toLocaleString() }}</span>
      </template>
    </div>
    <svg id="slot-gauge" class="minion-slot-arc" viewBox="14 0 92 72" role="img" :aria-label="description">
      <template v-if="segmented">
        <path
          v-for="segment in segments"
          :key="segment.index"
          class="minion-slot-segment"
          :class="{'minion-slot-lit': segment.lit, 'minion-slot-extra': segment.spare}"
          :d="segment.d"
        ></path>
      </template>
      <template v-else>
        <path class="minion-slot-segment minion-slot-round" :d="track.regular"></path>
        <path class="minion-slot-segment minion-slot-extra minion-slot-round" :d="track.spare"></path>
        <path
          class="minion-slot-fill minion-slot-round"
          :d="track.full"
          pathLength="100"
          :stroke-dasharray="`${(fill / Math.max(total, 1)) * 100} 100`"
        ></path>
      </template>
    </svg>
  </article>
</template>

<script>
import store from '../store.js';
import dayjs from 'dayjs';

// Below this many slots every slot gets its own segment
const SEGMENTS = 32;

// Gauge geometry, a 240 degree arc open at the bottom
const [CX, CY, R, START, SWEEP] = [60, 40, 34, 150, 240];
const point = (angle, radius = R) => {
  const rad = (angle * Math.PI) / 180;
  return [CX + radius * Math.cos(rad), CY + radius * Math.sin(rad)];
};
const arc = (from, to, radius = R) => {
  const [[x1, y1], [x2, y2]] = [point(from, radius), point(to, radius)];
  return `M${x1},${y1} A${radius},${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2},${y2}`;
};

// Where the gauge turns amber and red, as a share of the regular slots
const [WARNING, SATURATED] = [0.75, 0.95];

export default {
  name: 'SlotGauge',
  data() {
    return {peak: null, store};
  },
  props: {
    workers: {type: Array, required: true}
  },
  computed: {
    busy() {
      return this.store.stats.active_jobs;
    },
    capacity() {
      const live = this.workers.filter(worker => !worker.stale);

      // Workers that only registered have no status
      const sum = key => live.reduce((total, worker) => total + (Number(worker.status?.[key]) || 0), 0);
      return {jobs: sum('jobs'), spare: sum('spare')};
    },
    // The slots belong to the workers, so they are described here too
    description() {
      const {jobs, spare} = this.capacity;
      const parts = [`${this.busy.toLocaleString()} of ${jobs.toLocaleString()} slots busy`];
      if (spare > 0) parts.push(`${spare.toLocaleString()} spare`);
      const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
      const hosts = new Set(this.workers.map(worker => worker.host)).size;
      parts.push(`${plural(this.workers.length, 'worker')} on ${plural(hosts, 'host')}`);
      const stale = this.workers.filter(worker => worker.stale).length;
      if (stale > 0) parts.push(`${stale.toLocaleString()} stale`);
      if (this.peak !== null && this.peak.busy > this.busy) {
        parts.push(`peak ${this.peak.busy.toLocaleString()} at ${dayjs(this.peak.time).format('HH:mm')}`);
      }
      return parts.join(', ');
    },
    // Active jobs of missing workers can exceed the capacity
    fill() {
      return Math.min(this.busy, this.total);
    },
    level() {
      const ratio = this.busy / Math.max(this.capacity.jobs, 1);
      return ratio >= SATURATED
        ? 'minion-slot-saturated'
        : ratio >= WARNING
          ? 'minion-slot-warning'
          : 'minion-slot-busy';
    },
    segmented() {
      return this.total > 0 && this.total <= SEGMENTS;
    },
    segments() {
      const {total} = this;
      const size = SWEEP / total;
      const gap = Math.min(4, size * 0.25);
      return Array.from({length: total}, (_, index) => ({
        d: arc(START + index * size + gap / 2, START + (index + 1) * size - gap / 2),
        index,
        lit: index < this.fill,
        spare: index >= this.capacity.jobs
      }));
    },
    total() {
      return this.capacity.jobs + this.capacity.spare;
    },
    track() {
      // Without workers the whole arc is an empty regular track
      const split = START + (this.total > 0 ? this.capacity.jobs / this.total : 1) * SWEEP;
      return {full: arc(START, START + SWEEP), regular: arc(START, split), spare: arc(split, START + SWEEP)};
    }
  },
  watch: {
    'store.statsTime'() {
      this.sample();
    }
  },
  created() {
    this.last = null;
  },
  mounted() {
    this.sample();
  },
  methods: {
    // Peak of the current or last burst, a burst starts when the first slot gets busy
    sample() {
      const {stats, statsTime} = this.store;
      if (statsTime === null) return;

      const busy = stats.active_jobs;
      if (busy > 0 && (this.last === null || this.last === 0 || busy > this.peak.busy)) {
        this.peak = {busy, time: statsTime};
      }
      this.last = busy;
    }
  }
};
</script>

<style>
.minion-slot-tile {
  position: relative;
}
.minion-slot-of {
  color: var(--minion-fg-muted);
  font-size: 1.25rem;
}
/* The arc fills the right half of the tile like the charts fill theirs */
.minion-slot-arc {
  bottom: 0.9rem;
  height: calc(100% - 1.8rem);
  max-height: 96px;
  position: absolute;
  right: 0.9rem;
}
.minion-slot-segment,
.minion-slot-fill {
  fill: none;
  stroke: color-mix(in srgb, var(--minion-tile-hue) 18%, var(--minion-border-muted));
  stroke-width: 4;
  transition:
    stroke 0.6s ease,
    stroke-dasharray 0.6s ease;
}
/* Spare slots are dotted, they only get used when the regular ones are full */
.minion-slot-extra {
  stroke-dasharray: 1.5 2;
}
.minion-slot-round {
  stroke-linecap: round;
}
.minion-slot-lit,
.minion-slot-fill {
  stroke: var(--minion-tile-hue);
}
.minion-slot-lit.minion-slot-extra {
  stroke-dasharray: none;
}
@media (prefers-reduced-motion: reduce) {
  .minion-slot-segment,
  .minion-slot-fill {
    transition: none;
  }
}
</style>
