<template>
  <ListLayout
    :filter-keys="['name']"
    filter-placeholder="Filter schedules by name"
    :limit="limit"
    :offset="offset"
    plural="schedules"
    singular="schedule"
    :total="total"
  >
    <template #actions>
      <div class="btn-group btn-group-sm" role="group" aria-label="Schedule actions">
        <button type="button" class="btn btn-outline-secondary" :disabled="selected.length === 0" @click="act('pause')">
          Pause
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          :disabled="selected.length === 0"
          @click="act('resume')"
        >
          Resume
        </button>
        <button
          type="button"
          class="btn btn-outline-secondary"
          :disabled="selected.length === 0"
          @click="act('remove')"
        >
          Remove
        </button>
      </div>
      <span v-if="selected.length > 0" class="minion-list-selected">{{ selected.length }} selected</span>
    </template>

    <table class="minion-list-table table" :aria-busy="loading">
      <thead>
        <tr>
          <th class="minion-list-check">
            <input v-model="allSelected" type="checkbox" class="form-check-input" aria-label="Select all schedules" />
          </th>
          <th>ID</th>
          <th>Name</th>
          <th>Task</th>
          <th>Cron</th>
          <th>Queue</th>
          <th>Last run</th>
          <th>Next run</th>
          <th>State</th>
          <th></th>
        </tr>
      </thead>
      <tbody v-for="schedule in items" :key="schedule.id" class="minion-list-item">
        <tr>
          <td class="minion-list-check">
            <input v-model="selected" type="checkbox" class="form-check-input" name="name" :value="schedule.name" />
          </td>
          <td>
            <router-link :to="{query: {name: schedule.name}}" class="minion-list-token">{{ schedule.id }}</router-link>
          </td>
          <td class="minion-list-primary">
            <router-link :to="filter({name: schedule.name})">{{ schedule.name }}</router-link>
          </td>
          <td>{{ schedule.task }}</td>
          <td>
            <code class="minion-list-token">{{ schedule.cron }}</code>
          </td>
          <td class="minion-list-secondary">
            <router-link :to="{name: 'jobs', query: {queue: schedule.queue}}">{{ schedule.queue }}</router-link>
          </td>
          <td class="minion-list-time">
            <router-link v-if="schedule.last_job" :to="{name: 'jobs', query: {id: schedule.last_job}}">
              <RelativeTime :date="schedule.last_run" />
            </router-link>
            <template v-else>never</template>
          </td>
          <td class="minion-list-time"><RelativeTime :date="schedule.next_run" /></td>
          <td class="minion-list-expandable" @click="toggle(schedule.id)">
            <span v-if="schedule.paused" class="minion-state minion-state-paused">paused</span>
            <span v-else class="minion-state minion-state-finished">active</span>
          </td>
          <td class="minion-list-expand">
            <DetailsToggle :open="expanded.includes(schedule.id)" @toggle="toggle(schedule.id)" />
          </td>
        </tr>
        <DetailsRow :colspan="10" :data="schedule" :open="expanded.includes(schedule.id)" />
      </tbody>
      <tbody v-if="!loading && items.length === 0">
        <tr>
          <td colspan="10" class="minion-list-empty">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i> No schedules found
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
import RelativeTime from './components/RelativeTime.vue';
import List from './mixins/list.js';

export default {
  name: 'MinionSchedules',
  components: {DetailsRow, DetailsToggle, ListLayout, RelativeTime},
  mixins: [List],
  data() {
    return {endpoint: 'schedules', selectBy: 'name'};
  },
  methods: {
    act(action) {
      this.manage('PATCH', {name: this.selected, do: action}, {name: this.selected});
    }
  }
};
</script>
