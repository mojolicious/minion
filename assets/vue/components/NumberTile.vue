<template>
  <article class="minion-tile minion-number-tile">
    <div class="minion-tile-label">{{ label }}</div>
    <div class="minion-tile-value">{{ value.toLocaleString() }}</div>
  </article>
</template>

<script>
export default {
  name: 'NumberTile',
  props: {
    label: {type: String, required: true},
    value: {type: [Number, String], required: true}
  }
};
</script>
