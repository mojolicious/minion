<template>
  <time :datetime="date" :title="exact">{{ relative }}</time>
</template>

<script>
import store from '../store.js';
import dayjs from 'dayjs';

// Updated with the shared clock, so lists left open do not show stale times
export default {
  name: 'RelativeTime',
  props: {date: {type: String, required: true}},
  computed: {
    exact() {
      return dayjs(this.date).format('YYYY-MM-DD HH:mm:ss');
    },
    relative() {
      return dayjs(this.date).from(store.now);
    }
  }
};
</script>
