<template>
  <button
    type="button"
    class="minion-details-toggle"
    :aria-expanded="open ? 'true' : 'false'"
    :aria-label="open ? 'Hide details' : 'Show details'"
    @click="$emit('toggle')"
  >
    <i class="fa-solid fa-chevron-right" aria-hidden="true"></i>
  </button>
</template>

<script>
export default {
  name: 'DetailsToggle',
  props: {open: {type: Boolean, required: true}},
  emits: ['toggle']
};
</script>
