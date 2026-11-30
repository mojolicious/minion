import {getData, sendData} from '../helpers/api.js';
import {notify} from '../store.js';

export default {
  data() {
    return {expanded: [], items: [], limit: 10, loading: true, offset: 0, request: 0, selected: [], total: 0};
  },
  computed: {
    allSelected: {
      get() {
        return this.items.length > 0 && this.selected.length === this.items.length;
      },
      set(value) {
        this.selected = value ? this.items.map(item => item[this.selectBy]) : [];
      }
    }
  },
  mounted() {
    this.load(this.$route.query);
  },
  unmounted() {
    this.controller?.abort();
  },
  watch: {
    // Only filters changed
    $route(to, from) {
      if (to.name === from.name) this.load(to.query);
    }
  },
  methods: {
    filter(query) {
      return {query: {...this.$route.query, ...query, offset: 0}};
    },
    async load(query) {
      const request = ++this.request;
      this.loading = true;

      // Cancel outdated requests (not reactive, AbortController does not work through a proxy)
      this.controller?.abort();
      this.controller = new AbortController();
      const data = await getData(this.endpoint, query, this.controller.signal).catch(() => null);

      // Responses can arrive out of order
      if (request !== this.request) return;
      this.loading = false;
      if (data === null) return notify('danger', `Couldn't load ${this.endpoint}.`);

      this.items = data[this.endpoint];
      this.total = data.total;
      this.limit = data.limit;
      this.offset = data.offset;
      this.selected = [];
    },
    async manage(method, params, query) {
      const failed = {message: 'Request failed.', type: 'danger'};
      const {message, type} = await sendData(method, this.endpoint, params).catch(() => failed);

      // Same page needs to be reloaded manually
      if (await this.$router.push({query})) await this.load(this.$route.query);
      notify(type, message);
    },
    toggle(id) {
      this.expanded = this.expanded.includes(id) ? this.expanded.filter(i => i !== id) : [...this.expanded, id];
    }
  }
};
