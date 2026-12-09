<template>
  <article class="minion-tile minion-activity-tile minion-history-tile">
    <div class="minion-activity-header">
      <div>
        <div class="minion-tile-label">History</div>
        <div class="minion-activity-total">{{ total.toLocaleString() }}</div>
      </div>
      <span>past 24 hours</span>
    </div>
    <svg
      id="history-chart"
      class="minion-activity-chart"
      viewBox="0 0 240 72"
      role="img"
      :aria-label="`${total.toLocaleString()} jobs processed over the past 24 hours`"
      preserveAspectRatio="none"
    >
      <line class="minion-activity-baseline" x1="0" y1="68" x2="240" y2="68"></line>
      <g
        v-for="bar in bars"
        :key="bar.epoch"
        class="minion-history-bar"
        tabindex="0"
        :aria-label="`${bar.hour}: ${bar.finished} finished, ${bar.failed} failed`"
        @blur="tooltip = null"
        @focus="showTooltip(bar, $event)"
        @pointerenter="showTooltip(bar, $event)"
        @pointerleave="tooltip = null"
        @pointermove="showTooltip(bar, $event)"
      >
        <rect class="minion-activity-hitbox" :x="bar.slotX" y="0" :width="bar.slot" height="68"></rect>
        <!-- Finished and failed jobs in one bar, admins handle failures elsewhere, the tooltip still counts them -->
        <rect
          v-if="bar.finished + bar.failed === 0"
          class="minion-activity-empty"
          :x="bar.x"
          :y="68 - bar.height"
          :width="bar.width"
          :height="bar.height"
          rx="1.5"
        ></rect>
        <path v-else class="minion-activity-bar" :d="segment(bar.x, 68 - bar.height, bar.width, bar.height)"></path>
      </g>
    </svg>
    <ChartTooltip v-if="tooltip" :x="tooltip.x" :y="tooltip.y" :title="tooltip.title" :subtitle="tooltip.subtitle" />
    <div class="minion-activity-axis">
      <span v-for="label in labels" :key="label.epoch" :style="{left: `${label.position}%`}">{{ label.hour }}</span>
    </div>
  </article>
</template>

<script>
import {getData} from '../helpers/api.js';
import ChartTooltip from './ChartTooltip.vue';
import dayjs from 'dayjs';

export default {
  name: 'HistoryTile',
  components: {ChartTooltip},
  data() {
    return {daily: [], timer: null, tooltip: null};
  },
  computed: {
    bars() {
      const count = this.daily.length;
      const max = Math.max(...this.daily.map(hour => hour.finished_jobs + hour.failed_jobs), 0);

      // The chart spans the whole dashboard, so bars only take part of their hour to not look stretched
      const slot = 240 / count;
      const width = slot * 0.55;
      return this.daily.map((hour, i) => {
        const jobs = hour.finished_jobs + hour.failed_jobs;
        const height = max === 0 ? 2 : Math.max((jobs / max) * 64, 2);
        return {
          epoch: hour.epoch,
          failed: hour.failed_jobs,
          finished: hour.finished_jobs,
          height,
          hour: dayjs.unix(hour.epoch).format('HH:00'),
          slot,
          slotX: i * slot,
          width,
          x: i * slot + (slot - width) / 2
        };
      });
    },
    // Under their bars, the outer labels end with the outer bars
    labels() {
      const last = this.bars.length - 1;
      const percent = x => (x / 240) * 100;
      return this.bars
        .map((bar, i) => ({
          ...bar,
          position: percent(i === 0 ? bar.x : i === last ? bar.x + bar.width : bar.x + bar.width / 2)
        }))
        .filter((bar, i) => i % 6 === 0 || i === last);
    },
    total() {
      return this.daily.reduce((sum, hour) => sum + hour.finished_jobs + hour.failed_jobs, 0);
    }
  },
  mounted() {
    this.update();
  },
  unmounted() {
    clearTimeout(this.timer);
  },
  methods: {
    // Rectangle with rounded top corners
    segment(x, y, width, height) {
      const r = Math.min(1.5, height, width / 2);
      return `M${x},${y + height} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + height} Z`;
    },
    showTooltip(bar, event) {
      const tile = event.currentTarget.closest('.minion-activity-tile').getBoundingClientRect();
      const x = event.clientX ? event.clientX - tile.left : tile.width / 2;
      const y = event.clientY ? event.clientY - tile.top : tile.height / 2;
      this.tooltip = {
        subtitle: bar.hour,
        title: `${bar.finished.toLocaleString()} finished, ${bar.failed.toLocaleString()} failed`,
        x: Math.min(Math.max(x, 80), tile.width - 80),
        y: Math.max(y, 24)
      };
    },
    async update() {
      try {
        this.daily = (await getData('history')).daily;
        this.timer = setTimeout(this.update, 1000 * 60 * 10);
      } catch {
        this.timer = setTimeout(this.update, 1000 * 60);
      }
    }
  }
};
</script>
