<template>
  <article class="minion-tile minion-slot-tile">
    <div class="minion-activity-header">
      <div class="minion-tile-label">Job slots</div>
      <span v-if="capacity.spare > 0" class="minion-slot-spare">+ {{ capacity.spare.toLocaleString() }} spare</span>
    </div>
    <div class="minion-slot-gauge">
      <svg id="slot-gauge" viewBox="0 0 120 84" role="img" :aria-label="description">
        <template v-if="segmented">
          <path
            v-for="segment in segments"
            :key="segment.index"
            class="minion-slot-segment"
            :class="{'minion-slot-lit': segment.lit, 'minion-slot-extra': segment.spare, [level]: segment.lit}"
            :d="segment.d"
          ></path>
        </template>
        <template v-else>
          <path class="minion-slot-segment minion-slot-round" :d="track.regular"></path>
          <path class="minion-slot-segment minion-slot-extra minion-slot-round" :d="track.spare"></path>
          <path
            class="minion-slot-fill minion-slot-round"
            :class="level"
            :d="track.full"
            pathLength="100"
            :stroke-dasharray="`${(fill / Math.max(total, 1)) * 100} 100`"
          ></path>
        </template>
        <path
          v-for="band in thresholds"
          :key="band.level"
          class="minion-slot-threshold"
          :class="band.level"
          :d="band.d"
        ></path>
        <line v-if="peak && peak.busy > busy" class="minion-slot-peak" v-bind="tick"></line>
      </svg>
      <div class="minion-slot-center">
        <template v-if="total === 0">No workers</template>
        <template v-else-if="busy === 0">Idle</template>
        <strong v-else :class="[level, {'minion-slot-long': busy >= 1000}]">{{ busy.toLocaleString() }}</strong>
      </div>
      <div class="minion-slot-caption">{{ caption }}</div>
    </div>
  </article>
</template>

<script>
import store from '../store.js';
import dayjs from 'dayjs';

// Below this many slots every slot gets its own segment
const SEGMENTS = 32;

// Gauge geometry, a 240 degree arc open at the bottom
const [CX, CY, R, START, SWEEP] = [60, 46, 40, 150, 240];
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
    caption() {
      if (this.total === 0) return '';
      if (this.busy > 0) return `of ${this.capacity.jobs.toLocaleString()} slots busy`;
      if (this.peak === null) return `${this.capacity.jobs.toLocaleString()} slots`;
      const {busy, time} = this.peak;
      return `peak ${busy.toLocaleString()} / ${this.capacity.jobs.toLocaleString()} at ${dayjs(time).format('HH:mm')}`;
    },
    description() {
      const {jobs, spare} = this.capacity;
      return `${this.busy} of ${jobs} slots busy, ${spare} spare`;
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
      const gap = Math.min(3, size * 0.25);
      return Array.from({length: total}, (_, index) => ({
        d: arc(START + index * size + gap / 2, START + (index + 1) * size - gap / 2),
        index,
        lit: index < this.fill,
        spare: index >= this.capacity.jobs
      }));
    },
    tick() {
      const angle = START + (Math.min(this.peak.busy, this.total) / Math.max(this.total, 1)) * SWEEP;
      // Only across the arc, the threshold band sits right outside it
      const [[x1, y1], [x2, y2]] = [point(angle, R - 5), point(angle, R + 4.5)];
      return {x1, x2, y1, y2};
    },
    // Thin band outside the arc that shows where the levels start, like the threshold markers of Grafana gauges
    thresholds() {
      if (this.total === 0) return [];
      const regular = this.capacity.jobs / this.total;
      const angle = share => START + share * regular * SWEEP;
      return [
        {from: 0, level: 'minion-slot-busy', to: WARNING},
        {from: WARNING, level: 'minion-slot-warning', to: SATURATED},
        {from: SATURATED, level: 'minion-slot-saturated', to: 1}
      ].map(band => ({d: arc(angle(band.from) + 0.6, angle(band.to) - 0.6, R + 7), level: band.level}));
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
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 122px;
}
/* The gauge fills the tile like the charts fill theirs */
.minion-slot-gauge {
  height: 98px;
  margin: auto auto 0;
  position: relative;
  width: 140px;
}
.minion-slot-gauge svg {
  height: 100%;
  overflow: visible;
  width: 100%;
}
.minion-slot-segment,
.minion-slot-fill {
  fill: none;
  stroke: var(--minion-border-muted);
  stroke-width: 7;
  transition:
    stroke 0.6s ease,
    stroke-dasharray 0.6s ease;
}
.minion-slot-extra {
  opacity: 0.5;
}
.minion-slot-round {
  stroke-linecap: round;
}
.minion-slot-threshold {
  fill: none;
  opacity: 0.6;
  stroke-width: 2;
}
/* The number takes the level color once the gauge turns amber or red */
.minion-slot-center .minion-slot-warning {
  color: var(--minion-chart-7);
}
.minion-slot-center .minion-slot-saturated {
  color: var(--minion-chart-5);
}
.minion-slot-busy {
  stroke: var(--minion-chart-2);
}
.minion-slot-warning {
  stroke: var(--minion-chart-7);
}
.minion-slot-saturated {
  stroke: var(--minion-chart-5);
}
.minion-slot-peak {
  stroke: var(--minion-fg-emphasis);
  stroke-width: 2;
}
.minion-slot-center,
.minion-slot-caption {
  color: var(--minion-fg-muted);
  font-variant-numeric: tabular-nums;
  left: 50%;
  position: absolute;
  text-align: center;
  transform: translate(-50%, -50%);
  white-space: nowrap;
}
.minion-slot-center {
  font-size: 1rem;
  font-weight: 600;
  top: 54.8%;
}
.minion-slot-center strong {
  color: var(--minion-fg-emphasis);
  font-size: 2rem;
}
.minion-slot-center .minion-slot-long {
  font-size: 1.4rem;
}
.minion-slot-caption {
  font-size: 0.78rem;
  top: 95%;
}
@media (prefers-reduced-motion: reduce) {
  .minion-slot-segment,
  .minion-slot-fill {
    transition: none;
  }
}
</style>
