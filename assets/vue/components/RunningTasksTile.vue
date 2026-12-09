<template>
  <article class="minion-tile minion-activity-tile minion-tasks-tile">
    <div>
      <div class="minion-tile-label">Running tasks</div>
      <div class="minion-activity-total">{{ tasks.length.toLocaleString() }}</div>
    </div>
    <div class="minion-tasks-rows">
      <template v-for="row in rows" :key="row.task">
        <!-- The long tail has no bar, it would dwarf the busiest tasks -->
        <div v-if="row.other" class="minion-tasks-row minion-tasks-other">
          <span class="minion-tasks-name">{{ row.task }}</span>
          <span></span>
          <span class="minion-tasks-value">{{ row.count.toLocaleString() }}</span>
        </div>
        <router-link
          v-else
          class="minion-tasks-row"
          :title="row.task"
          :to="{name: 'jobs', query: {state: 'active', task: row.task}}"
        >
          <span class="minion-tasks-name">{{ row.task }}</span>
          <span class="minion-tasks-track">
            <span class="minion-tasks-bar" :style="{width: `${(row.count / max) * 100}%`}"></span>
          </span>
          <span class="minion-tasks-value">{{ row.count.toLocaleString() }}</span>
        </router-link>
      </template>
    </div>
  </article>
</template>

<script>
// Rows that fit the tile, setups can have hundreds of tasks, so the rest is folded into one row
const ROWS = 5;

export default {
  name: 'RunningTasksTile',
  props: {
    jobs: {type: Array, required: true}
  },
  computed: {
    max() {
      return Math.max(1, ...this.rows.filter(row => !row.other).map(row => row.count));
    },
    rows() {
      const {tasks} = this;
      if (tasks.length <= ROWS) return tasks;
      const rest = tasks.slice(ROWS - 1);
      const count = rest.reduce((sum, task) => sum + task.count, 0);
      return [...tasks.slice(0, ROWS - 1), {count, other: true, task: `${rest.length.toLocaleString()} other tasks`}];
    },
    // Running jobs per task, busiest first
    tasks() {
      const counts = {};
      for (const job of this.jobs) counts[job.task] = (counts[job.task] ?? 0) + 1;
      return Object.entries(counts)
        .map(([task, count]) => ({count, task}))
        .sort((a, b) => b.count - a.count || a.task.localeCompare(b.task));
    }
  }
};
</script>
