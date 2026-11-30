<template>
  <div class="minion-list-page mt-3">
    <form class="minion-list-filter" role="search" @submit.prevent="applyFilter">
      <label for="minion-list-filter-input" class="visually-hidden">Filter {{ plural }}</label>
      <div class="minion-list-filter-box">
        <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        <input
          id="minion-list-filter-input"
          v-model="filter"
          type="search"
          class="form-control"
          :placeholder="filterPlaceholder"
          :list="suggestions.length > 0 ? 'minion-list-suggestions' : null"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
        />
        <datalist v-if="suggestions.length > 0" id="minion-list-suggestions">
          <option v-for="suggestion in suggestions" :key="suggestion">{{ suggestion }}</option>
        </datalist>
      </div>
    </form>

    <section class="minion-list-panel">
      <div class="minion-list-header">
        <div class="minion-list-title">
          <i class="fa-regular fa-circle-dot" aria-hidden="true"></i>
          <strong>{{ total.toLocaleString() }}</strong>
          <span>{{ total === 1 ? singular : plural }}</span>
        </div>
        <div class="minion-list-actions">
          <slot name="actions"></slot>
        </div>
        <label class="minion-list-control">
          <span>Per page</span>
          <select class="form-select" :value="limit" @change="perPage($event.target.value)">
            <option v-for="value in [10, 20, 50, 100]" :key="value" :value="value">{{ value }}</option>
          </select>
        </label>
      </div>
      <div class="minion-list-table-wrap">
        <slot></slot>
      </div>
    </section>

    <footer class="minion-list-footer">
      <PaginationLinks :limit="limit" :offset="offset" :total="total" />
    </footer>
  </div>
</template>

<script>
import {formatFilter, parseFilter} from '../helpers/filter.js';
import PaginationLinks from './PaginationLinks.vue';

export default {
  name: 'ListLayout',
  components: {PaginationLinks},
  props: {
    filterKeys: {type: Array, required: true},
    filterPlaceholder: {type: String, required: true},
    limit: {type: Number, required: true},
    offset: {type: Number, required: true},
    plural: {type: String, required: true},
    singular: {type: String, required: true},
    suggestions: {type: Array, default: () => []},
    total: {type: Number, required: true}
  },
  data() {
    return {filter: formatFilter(this.$route.query, this.filterKeys)};
  },
  watch: {
    '$route.query'(query) {
      this.filter = formatFilter(query, this.filterKeys);
    }
  },
  methods: {
    applyFilter() {
      const {limit} = this.$route.query;
      this.$router.push({query: {...parseFilter(this.filter, this.filterKeys), ...(limit ? {limit} : {})}});
    },
    perPage(limit) {
      this.$router.push({query: {...this.$route.query, limit, offset: 0}});
    }
  }
};
</script>

<style>
.minion-list-page {
  color: var(--minion-fg-emphasis);
  font-size: 0.875rem;
  line-height: 1.5;
}
.minion-list-filter {
  margin-bottom: 1rem;
}
.minion-list-filter-box {
  align-items: center;
  display: flex;
  position: relative;
}
.minion-list-filter-box i {
  color: var(--minion-fg-muted);
  left: 0.75rem;
  position: absolute;
}
.minion-list-filter-box input {
  border-color: var(--minion-border);
  border-radius: 6px;
  font-size: 0.875rem;
  min-height: 32px;
  padding-left: 2.1rem;
}
.minion-list-filter-box input:focus,
.minion-list-control .form-select:focus {
  border-color: var(--minion-accent);
  box-shadow: inset 0 0 0 1px var(--minion-accent);
}
.minion-list-panel {
  background: var(--minion-canvas);
  border: 1px solid var(--minion-border);
  border-radius: 6px;
}
.minion-list-header {
  align-items: center;
  background: var(--minion-canvas-subtle);
  border-bottom: 1px solid var(--minion-border-muted);
  border-radius: 6px 6px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  padding: 0.55rem 0.75rem;
}
.minion-list-title {
  align-items: center;
  display: inline-flex;
  gap: 0.35rem;
}
.minion-list-title i {
  color: var(--minion-success);
}
.minion-list-title strong {
  font-weight: 600;
}
.minion-list-actions {
  align-items: center;
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.minion-list-control {
  align-items: center;
  display: flex;
  gap: 0.4rem;
  margin-left: auto;
}
.minion-list-control span {
  color: var(--minion-fg-muted);
  font-weight: 500;
  white-space: nowrap;
}
.minion-list-control .form-select {
  background-color: var(--minion-canvas-subtle);
  border-color: var(--minion-border);
  border-radius: 6px;
  color: var(--minion-fg-emphasis);
  font-size: 0.875rem;
  min-height: 32px;
  min-width: 4.75rem;
  padding-bottom: 0.25rem;
  padding-top: 0.25rem;
}
.minion-list-selected {
  color: var(--minion-fg-muted);
  font-size: 0.8125rem;
}
.minion-list-table-wrap {
  overflow-x: auto;
}
.minion-list-table.table {
  margin: 0;
}
.minion-list-table thead th {
  background: var(--minion-canvas);
  border-bottom: 1px solid var(--minion-border-muted);
  color: var(--minion-fg-muted);
  font-size: 0.8125rem;
  font-weight: 600;
  padding: 0.5rem 0.75rem;
  white-space: nowrap;
}
.minion-list-table tbody td {
  background: transparent;
  border-color: var(--minion-border-muted);
  font-size: 0.875rem;
  padding: 0.6rem 0.75rem;
  vertical-align: middle;
}
.minion-list-table tbody:last-child tr:last-child td {
  border-bottom: 0;
}
.minion-list-table .form-check-input {
  margin: 0;
}
.minion-list-table a {
  text-decoration: none;
}
.minion-list-table a:not(.dropdown-item):hover,
.minion-list-table a:not(.dropdown-item):focus {
  text-decoration: underline;
}
.minion-list-check {
  width: 1%;
}
.minion-list-token {
  background: var(--minion-canvas-subtle);
  border: 1px solid var(--minion-border);
  border-radius: 6px;
  color: var(--minion-fg-muted);
  display: inline-block;
  font-family: var(--bs-font-monospace);
  font-size: 0.8125rem;
  line-height: 1.35;
  padding: 0.1rem 0.4rem;
}
a.minion-list-token:hover,
a.minion-list-token:focus {
  background: var(--minion-accent-bg);
  border-color: var(--minion-accent-vivid);
  color: var(--minion-accent);
  text-decoration: none;
}
.minion-list-primary a,
.minion-list-primary {
  color: var(--minion-accent);
  font-weight: 600;
}
.minion-list-primary a:hover {
  color: var(--minion-accent-strong);
}
.minion-list-secondary a,
.minion-list-secondary {
  color: var(--minion-fg-muted);
}
.minion-list-secondary a:hover {
  color: var(--minion-accent);
}
.minion-list-time {
  color: var(--minion-fg-muted);
  font-size: 0.8125rem !important;
  white-space: nowrap;
}
.minion-list-expand {
  text-align: right;
  white-space: nowrap;
  width: 1%;
}
.minion-list-expandable {
  cursor: pointer;
}

/* The details row carries the separator, so an open row and its details read as one item */
.minion-list-item > tr:first-child > td {
  border-bottom: 0;
}
.minion-list-table tbody .minion-list-details > td {
  padding: 0;
}
.minion-list-details-body {
  padding: 0 0.75rem 0.75rem;
  position: relative;
}
.minion-dump-copy {
  background: var(--minion-canvas);
  border: 1px solid var(--minion-border);
  border-radius: 999px;
  color: var(--minion-fg-muted);
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1.25;
  padding: 0.25rem 0.7rem;
  position: absolute;
  right: 1.25rem;
  top: 0.5rem;
}
.minion-dump-copy:hover,
.minion-dump-copy:focus-visible {
  background: var(--minion-canvas-tint);
  border-color: var(--minion-border-strong);
  color: var(--minion-fg-emphasis);
}
.minion-dump-copy:focus-visible {
  box-shadow: 0 0 0 3px rgba(var(--minion-accent-rgb), 0.2);
  outline: none;
}
.minion-dump {
  background: var(--minion-canvas);
  border: 1px solid var(--minion-border-muted);
  border-radius: 6px;
  color: var(--minion-fg);
  font-size: 0.8125rem;
  line-height: 1.5;
  margin: 0;
  padding: 0.75rem 1rem;
  white-space: pre-wrap;
}

/* Height reveal with one grid row whose only child can shrink to nothing (clipped only while moving) */
.minion-reveal {
  display: grid;
  grid-template-rows: 1fr;
}
.minion-reveal > * {
  min-height: 0;
}
.minion-reveal-enter-active {
  animation: minion-reveal-open 150ms ease-out;
}
.minion-reveal-leave-active {
  animation: minion-reveal-close 150ms ease-out;
}
@keyframes minion-reveal-open {
  from {
    clip-path: inset(0);
    grid-template-rows: 0fr;
    opacity: 0;
  }
  to {
    clip-path: inset(0);
  }
}
@keyframes minion-reveal-close {
  from {
    clip-path: inset(0);
  }
  to {
    clip-path: inset(0);
    grid-template-rows: 0fr;
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .minion-reveal {
    animation: none !important;
  }
}

.minion-details-toggle {
  background: none;
  border: 0;
  border-radius: 6px;
  color: var(--minion-fg-muted);
  line-height: 1;
  padding: 0.3rem 0.45rem;
}
.minion-details-toggle:hover,
.minion-details-toggle:focus-visible {
  background: var(--minion-canvas-subtle);
  color: var(--minion-accent-strong);
  outline: none;
}
.minion-details-toggle i {
  font-size: 11px;
  opacity: 0;
  transition:
    opacity 150ms,
    transform 150ms ease-out;
}
.minion-list-item:hover .minion-details-toggle i,
.minion-details-toggle:focus-visible i,
.minion-details-toggle[aria-expanded='true'] i {
  opacity: 1;
}
.minion-details-toggle[aria-expanded='true'] i {
  transform: rotate(90deg);
}
@media (hover: none) {
  .minion-details-toggle i {
    opacity: 1;
  }
}
.minion-list-empty {
  color: var(--minion-fg-muted);
  font-weight: 600;
  padding: 2.5rem 0 !important;
  text-align: center;
}
.minion-list-empty i {
  margin-right: 0.35rem;
}
.minion-list-footer {
  display: flex;
  justify-content: center;
  margin-top: 0.85rem;
}
.minion-list-footer .pagination {
  gap: 0.15rem;
  margin: 0;
}
.minion-list-footer .page-link {
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px !important;
  color: var(--minion-accent);
  font-size: 0.875rem;
  min-width: 2rem;
  padding: 0.35rem 0.6rem;
  text-align: center;
}
.minion-list-footer .page-link:hover,
.minion-list-footer .page-link:focus {
  background: var(--minion-accent-bg);
  box-shadow: none;
  color: var(--minion-accent-strong);
}
.minion-list-footer .page-item.active .page-link {
  background: var(--minion-accent-emphasis);
  border-color: var(--minion-accent-emphasis);
  color: var(--minion-on-accent);
  font-weight: 600;
}
.minion-list-footer .page-item.disabled .page-link {
  background: transparent;
  color: var(--minion-fg-disabled);
}

@media (max-width: 767.98px) {
  .minion-list-header {
    align-items: stretch;
    flex-direction: column;
  }
  .minion-list-control {
    margin-left: 0;
  }
}
</style>
