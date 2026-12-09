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
        <!-- Tasks that ran recently only show their name, there is nothing running to measure -->
        <router-link
          v-else-if="row.recent"
          class="minion-tasks-row minion-tasks-recent"
          :style="{'--minion-recent': row.recent}"
          :title="row.task"
          :to="{name: 'jobs', query: {task: row.task}}"
        >
          <span class="minion-tasks-name">{{ row.task }}</span>
          <span></span>
          <span></span>
        </router-link>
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
    jobs: {type: Array, required: true},
    recent: {type: Array, required: true}
  },
  computed: {
    max() {
      return Math.max(1, ...this.rows.filter(row => !row.other && !row.recent).map(row => row.count));
    },
    rows() {
      const {tasks} = this;
      if (tasks.length <= ROWS) {
        const running = new Set(tasks.map(row => row.task));
        const done = [...new Set(this.recent.map(job => job.task))].filter(task => !running.has(task));
        return [...tasks, ...done.slice(0, ROWS - tasks.length).map((task, i) => ({recent: i + 1, task}))];
      }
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
