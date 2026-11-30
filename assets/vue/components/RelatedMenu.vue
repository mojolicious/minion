<template>
  <div v-if="links.length > 0" class="dropdown">
    <button
      type="button"
      class="btn btn-sm btn-outline-secondary dropdown-toggle"
      data-bs-toggle="dropdown"
      data-bs-popper-config='{"strategy": "fixed"}'
      aria-expanded="false"
    >
      Related
    </button>
    <ul class="dropdown-menu">
      <li v-for="link in links" :key="link.label">
        <router-link :to="link.to" class="dropdown-item">{{ link.label }}</router-link>
      </li>
    </ul>
  </div>
</template>

<script>
export default {
  name: 'RelatedMenu',
  props: {links: {type: Array, required: true}}
};
</script>
