<template>
  <div class="minion-chart-tooltip" :style="{left: `${x}px`, top: `${y}px`}">
    <b>{{ title }}</b>
    <span>{{ subtitle }}</span>
  </div>
</template>

<script>
export default {
  name: 'ChartTooltip',
  props: {
    subtitle: {type: String, required: true},
    title: {type: String, required: true},
    x: {type: Number, required: true},
    y: {type: Number, required: true}
  }
};
</script>

<style>
.minion-chart-tooltip {
  align-items: center;
  background: var(--minion-inverse-bg);
  border-radius: 6px;
  box-shadow: 0 8px 24px rgba(var(--minion-neutral-rgb), 0.2);
  color: var(--minion-inverse-fg);
  display: flex;
  flex-direction: column;
  font-size: 12px;
  font-weight: 600;
  gap: 0.1rem;
  line-height: 1.35;
  padding: 0.35rem 0.5rem;
  pointer-events: none;
  position: absolute;
  text-align: center;
  transform: translate(-50%, calc(-100% - 10px));
  white-space: nowrap;
  z-index: 2;
}
.minion-chart-tooltip b {
  font-size: 13px;
}
</style>
