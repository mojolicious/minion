<template>
  <nav aria-label="Pagination">
    <ul class="pagination">
      <li
        v-for="link in links"
        :key="link.label"
        :class="['page-item', {active: link.active, disabled: link.disabled}]"
      >
        <a v-if="link.active || link.disabled" class="page-link">{{ link.label }}</a>
        <router-link v-else :to="{query: {...$route.query, offset: (link.page - 1) * limit}}" class="page-link">
          {{ link.label }}
        </router-link>
      </li>
    </ul>
  </nav>
</template>

<script>
export default {
  name: 'PaginationLinks',
  props: {
    limit: {type: Number, required: true},
    offset: {type: Number, required: true},
    total: {type: Number, required: true}
  },
  computed: {
    links() {
      const current = Math.floor(this.offset / this.limit) + 1;
      const last = Math.ceil(this.total / this.limit);

      // Up to five pages around the current one
      const start = Math.max(Math.min(current - 2, last - 4), 1);
      const end = Math.min(start + 4, last);
      const pages = [];
      for (let page = start; page <= end; page++) pages.push({label: page, page, active: page === current});

      return [
        {label: 'First', page: 1, disabled: current === 1},
        {label: 'Previous', page: current - 1, disabled: current === 1},
        ...pages,
        {label: 'Next', page: current + 1, disabled: current >= last},
        {label: 'Last', page: last, disabled: current >= last}
      ];
    }
  }
};
</script>
