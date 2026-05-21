<script setup lang="ts">
import { SUPPORTED_CURRENCIES } from '@billspilt/shared';

defineProps<{
  modelValue: { amount: string; currency: string };
}>();
const emit = defineEmits<{
  (e: 'update:modelValue', v: { amount: string; currency: string }): void;
}>();

function update(patch: { amount?: string; currency?: string }) {
  // Re-emit a new shape so parent v-model stays reactive.
  const next = { amount: patch.amount ?? '', currency: patch.currency ?? '' };
  emit('update:modelValue', { ...next });
}
</script>

<template>
  <div class="flex gap-2">
    <input
      class="input flex-1"
      inputmode="decimal"
      :value="modelValue.amount"
      placeholder="0"
      @input="update({ amount: ($event.target as HTMLInputElement).value, currency: modelValue.currency })"
    />
    <select
      class="input w-28"
      :value="modelValue.currency"
      @change="update({ amount: modelValue.amount, currency: ($event.target as HTMLSelectElement).value })"
    >
      <option v-for="c in SUPPORTED_CURRENCIES" :key="c" :value="c">{{ c }}</option>
    </select>
  </div>
</template>
