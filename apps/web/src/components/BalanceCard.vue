<script setup lang="ts">
import { computed } from 'vue';
import { formatMoney } from '@billspilt/shared';

const props = defineProps<{
  name: string;
  amountMinor: number;
  currency: string;
}>();

const colorClass = computed(() =>
  props.amountMinor > 0 ? 'text-line' : props.amountMinor < 0 ? 'text-rose-500' : 'text-ink-muted',
);
</script>

<template>
  <div class="card flex items-center justify-between">
    <div class="font-medium">{{ name }}</div>
    <div class="text-lg font-semibold" :class="colorClass">
      {{ formatMoney(amountMinor, currency) }}
    </div>
  </div>
</template>
