<template>
  <article class="minion-tile minion-activity-tile minion-tasks-tile">
    <div>
      <div class="minion-tile-label">Longest running</div>
      <!-- Idle like throughput, nothing is running right now -->
      <div class="minion-activity-total">{{ longest.length > 0 ? longest[0].label : 'Idle' }}</div>
    </div>
    <div class="minion-tasks-rows">
      <router-link
        v-for="job in longest"
        :key="job.id"
        class="minion-tasks-row"
        :to="{name: 'jobs', query: {id: job.id}}"
        :title="`${job.task}, job ${job.id}`"
      >
        <span class="minion-tasks-name">{{ job.task }}</span>
        <span class="minion-tasks-track">
          <span class="minion-tasks-bar" :style="{width: `${(job.seconds / max) * 100}%`}"></span>
        </span>
        <span class="minion-tasks-value">{{ job.label }}</span>
      </router-link>
    </div>
  </article>
</template>

<script>
// Stuck jobs stand out at the top, the rest only matter once they get close
const ROWS = 5;

const duration = seconds => {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds / 60) % 60}m`;
};

export default {
  name: 'LongestRunningTile',
  props: {
    jobs: {type: Array, required: true}
  },
  data() {
    return {now: Date.now()};
  },
  computed: {
    longest() {
      return this.jobs
        .map(job => ({...job, seconds: Math.max(Math.floor((this.now - Date.parse(job.started)) / 1000), 0)}))
        .sort((a, b) => b.seconds - a.seconds || a.id - b.id)
        .slice(0, ROWS)
        .map(job => ({...job, label: duration(job.seconds)}));
    },
    max() {
      return Math.max(1, ...this.longest.map(job => job.seconds));
    }
  },
  // Run times tick locally, the start of a job never changes
  mounted() {
    this.ticker = setInterval(() => (this.now = Date.now()), 1000);
  },
  unmounted() {
    clearInterval(this.ticker);
  }
};
</script>
