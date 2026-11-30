<template>
  <article class="minion-tile minion-activity-tile minion-throughput-tile">
    <div class="minion-activity-header">
      <div>
        <div class="minion-tile-label">Throughput</div>
        <div v-if="idle" class="minion-throughput-totals">
          <div>
            <div class="minion-activity-total">Idle</div>
            <!-- Same height as the rates below, so the row does not resize -->
            <div class="minion-throughput-caption-in" aria-hidden="true" style="visibility: hidden">in</div>
          </div>
        </div>
        <div v-else class="minion-throughput-totals">
          <div>
            <div class="minion-activity-total minion-throughput-rate-in">{{ format(current.in) }}</div>
            <div class="minion-throughput-caption-in">in</div>
          </div>
          <div>
            <div class="minion-activity-total minion-throughput-rate-out">{{ format(current.out) }}</div>
            <div class="minion-throughput-caption-out">out</div>
          </div>
        </div>
      </div>
      <span>past 5 minutes</span>
    </div>
    <svg
      id="throughput-chart"
      class="minion-activity-chart"
      viewBox="0 0 240 72"
      role="img"
      :aria-label="`${format(current.in)} enqueued and ${format(current.out)} processed`"
      preserveAspectRatio="none"
    >
      <line class="minion-activity-baseline" x1="0" y1="68" x2="240" y2="68"></line>
      <template v-if="!idle">
        <path class="minion-throughput-growing" :d="chart.growing"></path>
        <path class="minion-throughput-draining" :d="chart.draining"></path>
        <path class="minion-throughput-line minion-throughput-in" :d="chart.in"></path>
        <path class="minion-throughput-line minion-throughput-out" :d="chart.out"></path>
      </template>
    </svg>
    <div class="minion-activity-axis">
      <span style="left: 0">5 minutes ago</span>
      <span style="left: 100%">now</span>
    </div>
  </article>
</template>

<script>
import store from '../store.js';

// Five minutes with one stats poll every three seconds
const SAMPLES = 100;

export default {
  name: 'ThroughputTile',
  data() {
    return {samples: [], store};
  },
  computed: {
    chart() {
      const {max, samples} = this;
      const step = 240 / (SAMPLES - 1);
      const x = i => 240 - (samples.length - 1 - i) * step;
      const y = value => 68 - (value / max) * 64;
      const line = key => samples.map((sample, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(sample[key])}`).join(' ');

      // Shaded area between the lines, amber while the backlog grows and green while it drains
      const growing = [];
      const draining = [];
      for (let i = 1; i < samples.length; i++) {
        const [a, b] = [samples[i - 1], samples[i]];
        const area = `M${x(i - 1)},${y(a.in)} L${x(i)},${y(b.in)} L${x(i)},${y(b.out)} L${x(i - 1)},${y(a.out)} Z`;
        (a.in + b.in > a.out + b.out ? growing : draining).push(area);
      }

      return {draining: draining.join(' '), growing: growing.join(' '), in: line('in'), out: line('out')};
    },
    current() {
      return this.samples[this.samples.length - 1] ?? {in: 0, out: 0};
    },
    idle() {
      return this.samples.length > 0 && this.samples.every(sample => sample.rawIn === 0 && sample.rawOut === 0);
    },
    max() {
      const max = Math.max(...this.samples.map(sample => Math.max(sample.in, sample.out)), 0);
      if (max === 0) return 1;

      // Round up to 1, 2 or 5 times a power of ten, so the scale does not change with every sample
      const power = 10 ** Math.floor(Math.log10(max));
      return [1, 2, 5, 10].map(factor => factor * power).find(nice => nice >= max);
    },
    perMinute() {
      return this.max < 1;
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
    format(rate) {
      const value = this.perMinute ? rate * 60 : rate;
      const unit = this.perMinute ? '/min' : '/s';
      const digits = value === 0 || value >= 10 ? 0 : 1;
      return `${value.toLocaleString(undefined, {maximumFractionDigits: digits, minimumFractionDigits: digits})}${unit}`;
    },
    sample() {
      const {stats, statsTime} = this.store;
      if (statsTime === null) return;

      const processed = stats.enqueued_jobs - stats.inactive_jobs - stats.active_jobs;
      const last = this.last;
      this.last = {enqueued: stats.enqueued_jobs, processed, time: statsTime};

      // Start over after polling was paused (hidden tab), instead of averaging over the whole pause
      if (last === null || statsTime - last.time > 10000) return;

      // Retried and removed jobs can make the processed count go down
      const seconds = (statsTime - last.time) / 1000;
      const rawIn = Math.max(stats.enqueued_jobs - last.enqueued, 0) / seconds;
      const rawOut = Math.max(processed - last.processed, 0) / seconds;
      const previous = this.samples[this.samples.length - 1];
      const smooth = (value, before) => (before === undefined ? value : before + (value - before) * 0.4);
      const sample = {in: smooth(rawIn, previous?.in), out: smooth(rawOut, previous?.out), rawIn, rawOut};
      this.samples = [...this.samples, sample].slice(-SAMPLES);
    }
  }
};
</script>

<style>
/* In and out side by side, the colored captions double as the key for the lines */
.minion-throughput-totals {
  display: flex;
  font-variant-numeric: tabular-nums;
  gap: 1.75rem;
}
.minion-throughput-caption-in,
.minion-throughput-caption-out {
  font-size: 0.78rem;
  font-weight: 600;
}
.minion-throughput-caption-in {
  color: var(--minion-chart-2);
}
.minion-throughput-caption-out {
  color: var(--minion-chart-1);
}
.minion-throughput-line {
  fill: none;
  stroke-width: 2;
  transition: d 0.6s ease;
  vector-effect: non-scaling-stroke;
}
.minion-throughput-in {
  stroke: var(--minion-chart-2);
}
.minion-throughput-out {
  stroke: var(--minion-chart-1);
}
.minion-throughput-growing {
  fill: color-mix(in srgb, var(--minion-chart-7) 18%, transparent);
}
.minion-throughput-draining {
  fill: color-mix(in srgb, var(--minion-chart-1) 18%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .minion-throughput-line {
    transition: none;
  }
}
</style>
