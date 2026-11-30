<template>
  <ListLayout
    :filter-keys="['id']"
    filter-placeholder="Filter workers by id"
    :limit="limit"
    :offset="offset"
    plural="workers"
    singular="worker"
    :total="total"
  >
    <table class="minion-list-table table" :aria-busy="loading">
      <thead>
        <tr>
          <th>Worker ID</th>
          <th>Host</th>
          <th>Process ID</th>
          <th>Started</th>
          <th></th>
          <th>State</th>
          <th></th>
        </tr>
      </thead>
      <tbody v-for="worker in items" :key="worker.id" class="minion-list-item">
        <tr>
          <td>
            <router-link :to="{query: {id: worker.id}}" class="minion-list-token">{{ worker.id }}</router-link>
          </td>
          <td class="minion-list-primary">{{ worker.host }}</td>
          <td class="minion-list-secondary">{{ worker.pid }}</td>
          <td class="minion-list-time"><RelativeTime :date="worker.started" /></td>
          <td><RelatedMenu :links="related(worker)" /></td>
          <td class="minion-list-expandable" @click="toggle(worker.id)">
            <span v-if="worker.jobs.length > 0" class="minion-state minion-state-active">busy</span>
            <span v-else class="minion-state minion-state-inactive">idle</span>
          </td>
          <td class="minion-list-expand">
            <DetailsToggle :open="expanded.includes(worker.id)" @toggle="toggle(worker.id)" />
          </td>
        </tr>
        <DetailsRow :colspan="7" :data="worker" :open="expanded.includes(worker.id)" />
      </tbody>
      <tbody v-if="!loading && items.length === 0">
        <tr>
          <td colspan="7" class="minion-list-empty">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i> No workers found
          </td>
        </tr>
      </tbody>
    </table>
  </ListLayout>
</template>

<script>
import DetailsRow from './components/DetailsRow.vue';
import DetailsToggle from './components/DetailsToggle.vue';
import ListLayout from './components/ListLayout.vue';
import RelatedMenu from './components/RelatedMenu.vue';
import RelativeTime from './components/RelativeTime.vue';
import List from './mixins/list.js';

export default {
  name: 'MinionWorkers',
  components: {DetailsRow, DetailsToggle, ListLayout, RelatedMenu, RelativeTime},
  mixins: [List],
  data() {
    return {endpoint: 'workers'};
  },
  methods: {
    related(worker) {
      if (worker.jobs.length === 0) return [];
      return [{label: 'Jobs', to: {name: 'jobs', query: {id: worker.jobs}}}];
    }
  }
};
</script>
