<template>
  <tr class="minion-list-details">
    <td :colspan="colspan">
      <Transition name="minion-reveal">
        <div v-if="open" class="minion-reveal">
          <div>
            <div class="minion-list-details-body">
              <button v-if="canCopy" type="button" class="minion-dump-copy" @click="copy">
                {{ copied ? 'Copied' : 'Copy' }}
              </button>
              <pre class="minion-dump">{{ yaml }}</pre>
            </div>
          </div>
        </div>
      </Transition>
    </td>
  </tr>
</template>

<script>
import {dump} from 'js-yaml';

// Always rendered, so the details can animate in both directions
export default {
  name: 'DetailsRow',
  props: {
    colspan: {type: Number, required: true},
    data: {type: Object, required: true},
    open: {type: Boolean, required: true}
  },
  data() {
    // The clipboard API is only available with HTTPS (and on localhost)
    return {canCopy: navigator.clipboard !== undefined, copied: false};
  },
  computed: {
    yaml() {
      return dump(this.data, {sortKeys: true});
    }
  },
  methods: {
    async copy() {
      await navigator.clipboard.writeText(this.yaml);
      this.copied = true;
      setTimeout(() => (this.copied = false), 2000);
    }
  }
};
</script>
