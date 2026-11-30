<template>
  <ListLayout
    :filter-keys="['name']"
    filter-placeholder="Filter locks by name"
    :limit="limit"
    :offset="offset"
    plural="locks"
    singular="lock"
    :total="total"
  >
    <template #actions>
      <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="selected.length === 0" @click="unlock">
        Unlock
      </button>
      <span v-if="selected.length > 0" class="minion-list-selected">{{ selected.length }} selected</span>
    </template>

    <table class="minion-list-table table" :aria-busy="loading">
      <thead>
        <tr>
          <th class="minion-list-check">
            <input v-model="allSelected" type="checkbox" class="form-check-input" aria-label="Select all locks" />
          </th>
          <th>Lock ID</th>
          <th>Name</th>
          <th>Expires</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="lock in items" :key="lock.id">
          <td class="minion-list-check">
            <input v-model="selected" type="checkbox" class="form-check-input" name="name" :value="lock.name" />
          </td>
          <td>
            <span class="minion-list-token">{{ lock.id }}</span>
          </td>
          <td class="minion-list-primary">
            <router-link :to="{query: {name: lock.name}}">{{ lock.name }}</router-link>
          </td>
          <td class="minion-list-time"><RelativeTime :date="lock.expires" /></td>
        </tr>
        <tr v-if="!loading && items.length === 0">
          <td colspan="4" class="minion-list-empty">
            <i class="fa-solid fa-circle-info" aria-hidden="true"></i> No locks found
          </td>
        </tr>
      </tbody>
    </table>
  </ListLayout>
</template>

<script>
import ListLayout from './components/ListLayout.vue';
import RelativeTime from './components/RelativeTime.vue';
import List from './mixins/list.js';

export default {
  name: 'MinionLocks',
  components: {ListLayout, RelativeTime},
  mixins: [List],
  data() {
    return {endpoint: 'locks', selectBy: 'name'};
  },
  methods: {
    unlock() {
      this.manage('DELETE', {name: this.selected}, {});
    }
  }
};
</script>
