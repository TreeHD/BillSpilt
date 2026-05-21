<script setup lang="ts">
import { computed } from 'vue';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

const props = defineProps<{ modelValue: string | null }>();
const emit = defineEmits<{ (e: 'update:modelValue', v: string): void }>();

const ledger = useCurrentLedgerStore();
const members = computed(() => ledger.snapshot?.members ?? []);

function pick(id: string) {
  emit('update:modelValue', id);
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <button
      v-for="m in members"
      :key="m.id"
      type="button"
      class="rounded-full px-3 py-1 text-sm transition"
      :class="props.modelValue === m.id ? 'bg-line text-white' : 'bg-gray-100 text-ink-muted hover:bg-gray-200'"
      @click="pick(m.id)"
    >
      {{ m.displayName }}
    </button>
  </div>
</template>
