<template>
  <ListLayout
    :filter-keys="['task', 'queue', 'note', 'state', 'id']"
    filter-placeholder="Filter jobs (try queue=important, note=stage or state=failed)"
    :limit="limit"
    :offset="offset"
    plural="jobs"
    singular="job"
    :suggestions="store.config.tasks"
    :total="total"
  >
    <template #actions>
      <div class="btn-group btn-group-sm" role="group" aria-label="Job actions">
        <button type="button" class="btn btn-outline-secondary" :disabled="selected.length === 0" @click="act('retry')">
          Retry
        </button>
        <button type="button" class="btn btn-outline-secondary" :disabled="selected.length === 0" @click="act('stop')">
          Stop
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          :disabled="selected.length === 0"
          @click="act('remove')"
        >
          Remove
        </button>
        <div class="btn-group btn-group-sm" role="group">
          <button
            type="button"
            class="btn btn-outline-secondary dropdown-toggle"
            data-bs-toggle="dropdown"
            aria-expanded="false"
            :disabled="selected.length === 0"
          >
            Signal
          </button>
          <ul class="dropdown-menu">
            <li v-for="signal in ['INT', 'TERM', 'USR1', 'USR2']" :key="signal">
              <button class="dropdown-item" type="button" @click="act(`sig_${signal.toLowerCase()}`)">
                {{ signal }}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <span v-if="selected.length > 0" class="minion-list-selected">{{ selected.length }} selected</span>
    </template>

    <table class="minion-list-table table" :aria-busy="loading">
      <thead>
        <tr>
          <th class="minion-list-check">
            <input v-model="allSelected" type="checkbox" class="form-check-input" aria-label="Select all jobs" />
          </th>
          <th>Job ID</th>
          <th>Task</th>
          <th>Queue</th>
          <th>Created</th>
          <th></th>
          <th>State</th>
          <th>Runtime</th>
          <th></th>
        </tr>
      </thead>
      <tbody v-for="job in items" :key="job.id" class="minion-list-item">
        <tr>
          <td class="minion-list-check">
            <input v-model="selected" type="checkbox" class="form-check-input" name="id" :value="job.id" />
          </td>
          <td>
            <router-link :to="{query: {id: job.id}}" class="minion-list-token">{{ job.id }}</router-link>
          </td>
          <td class="minion-list-primary">
            <router-link :to="filter({task: job.task})">{{ job.task }}</router-link>
          </td>
          <td class="minion-list-secondary">
            <router-link :to="filter({queue: job.queue})">{{ job.queue }}</router-link>
          </td>
          <td class="minion-list-time"><RelativeTime :date="job.created" /></td>
          <td><RelatedMenu :links="related(job)" /></td>
          <td class="minion-list-expandable" @click="toggle(job.id)">
            <span :class="`minion-state minion-state-${job.state}`">{{ job.state }}</span>
          </td>
          <td class="minion-list-expandable minion-list-time" @click="toggle(job.id)">{{ runtime(job) }}</td>
          <td class="minion-list-expand">
            <DetailsToggle :open="expanded.includes(job.id)" @toggle="toggle(job.id)" />
          </td>
        </tr>
        <DetailsRow :colspan="9" :data="job" :open="expanded.includes(job.id)" />
      </tbody>
      <tbody v-if="!loading && items.length === 0">
        <tr>
          <td colspan="9" class="minion-list-empty">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i> No jobs found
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
import store from './store.js';
import dayjs from 'dayjs';

export default {
  name: 'MinionJobs',
  components: {DetailsRow, DetailsToggle, ListLayout, RelatedMenu, RelativeTime},
  mixins: [List],
  data() {
    return {endpoint: 'jobs', selectBy: 'id', store};
  },
  methods: {
    act(action) {
      this.manage('PATCH', {id: this.selected, do: action}, {id: this.selected});
    },
    related(job) {
      const links = [];
      if (job.parents.length > 0) {
        links.push({label: 'Parents', to: {query: {id: job.parents}}});
      }
      if (job.children.length > 0) {
        links.push({label: 'Children', to: {query: {id: job.children}}});
      }
      if (job.worker) {
        links.push({label: 'Worker', to: {name: 'workers', query: {id: job.worker}}});
      }
      return links;
    },
    runtime(job) {
      const duration = (from, to) => dayjs.duration(dayjs(to).diff(from)).humanize();
      if (job.state === 'active') return duration(job.started, job.time);
      if (job.state !== 'inactive') return duration(job.started, job.finished);
      if (dayjs(job.delayed).isAfter(job.time)) return `${duration(job.time, job.delayed)} delay`;
      return 'waiting';
    }
  }
};
</script>
