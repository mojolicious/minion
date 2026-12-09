<template>
  <article class="minion-tile minion-activity-tile minion-backlog-tile">
    <div class="minion-activity-header">
      <div>
        <div class="minion-tile-label">Backlog</div>
        <div class="minion-activity-total">{{ backlog.toLocaleString() }}</div>
      </div>
      <span>past 5 minutes</span>
    </div>
    <svg
      id="backlog-chart"
      class="minion-activity-chart"
      viewBox="0 0 240 72"
      role="img"
      :aria-label="`${backlog.toLocaleString()} jobs waiting to be processed`"
      preserveAspectRatio="none"
    >
      <line class="minion-activity-baseline" x1="0" y1="68" x2="240" y2="68"></line>
      <path class="minion-backlog-area" :d="area"></path>
      <path class="minion-backlog-line" :d="line"></path>
    </svg>
    <div class="minion-activity-axis">
      <span style="left: 0">5 minutes ago</span>
      <span style="left: 100%">now</span>
    </div>
  </article>
</template>

<script>
import store from '../store.js';

// Five minutes with one stats poll every three seconds, the same window as throughput
const SAMPLES = 100;

export default {
  name: 'BacklogTile',
  props: {backlog: {type: Number, required: true}},
  data() {
    return {samples: [], store};
  },
  computed: {
    area() {
      if (this.samples.length === 0) return '';
      return `M${this.points[0][0]},68 ${this.points.map(([x, y]) => `L${x},${y}`).join(' ')} L240,68 Z`;
    },
    // Only the top edge gets a line, like the lines of the throughput chart
    line() {
      return this.points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
    },
    points() {
      const max = Math.max(1, ...this.samples);
      const step = 240 / (SAMPLES - 1);
      return this.samples.map((value, i) => [240 - (this.samples.length - 1 - i) * step, 68 - (value / max) * 64]);
    }
  },
  watch: {
    // The backlog only changes with new stats
    'store.statsTime'() {
      this.sample();
    }
  },
  mounted() {
    this.sample();
  },
  methods: {
    sample() {
      if (this.store.statsTime === null) return;
      this.samples = [...this.samples, this.backlog].slice(-SAMPLES);
    }
  }
};
</script>
