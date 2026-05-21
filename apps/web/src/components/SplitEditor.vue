<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SplitMethod } from '@billspilt/shared';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

const props = defineProps<{
  amountInBookMinor: number;
  splitMethod: SplitMethod;
  shares: Array<{ memberId: string; amount?: number; weight?: number }>;
}>();
const emit = defineEmits<{
  (e: 'update:splitMethod', v: SplitMethod): void;
  (e: 'update:shares', v: Array<{ memberId: string; amount?: number; weight?: number }>): void;
}>();

const ledger = useCurrentLedgerStore();
const members = computed(() => ledger.snapshot?.members ?? []);

const exactValues = ref<Record<string, string>>({});
const weightValues = ref<Record<string, string>>({});

watch(
  () => props.splitMethod,
  (m) => {
    if (m === 'exact') {
      // Seed exact mode with even split.
      const total = props.amountInBookMinor;
      const n = members.value.length || 1;
      const each = Math.floor(total / n);
      const rem = total - each * n;
      const next: Record<string, string> = {};
      members.value.forEach((mem, i) => {
        next[mem.id] = String(each + (i < rem ? 1 : 0));
      });
      exactValues.value = next;
    }
    if (m === 'percent' || m === 'shares') {
      const next: Record<string, string> = {};
      members.value.forEach((mem) => {
        next[mem.id] = '1';
      });
      weightValues.value = next;
    }
    syncShares(m);
  },
);

function setMethod(m: SplitMethod) {
  emit('update:splitMethod', m);
}

function syncShares(method: SplitMethod) {
  if (method === 'equal') {
    emit(
      'update:shares',
      members.value.map((m) => ({ memberId: m.id })),
    );
    return;
  }
  if (method === 'exact') {
    emit(
      'update:shares',
      members.value.map((m) => ({
        memberId: m.id,
        amount: Number(exactValues.value[m.id] ?? '0') || 0,
      })),
    );
    return;
  }
  emit(
    'update:shares',
    members.value.map((m) => ({
      memberId: m.id,
      weight: Number(weightValues.value[m.id] ?? '1') || 0,
    })),
  );
}

function exactInput(memberId: string, value: string) {
  exactValues.value[memberId] = value;
  syncShares('exact');
}
function weightInput(memberId: string, value: string) {
  weightValues.value[memberId] = value;
  syncShares(props.splitMethod);
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex gap-2 text-sm">
      <button
        v-for="m in ['equal', 'exact', 'percent', 'shares'] as SplitMethod[]"
        :key="m"
        type="button"
        class="rounded-full px-3 py-1 transition"
        :class="splitMethod === m ? 'bg-line text-white' : 'bg-gray-100 text-ink-muted'"
        @click="setMethod(m)"
      >
        {{ $t(`expense.split_${m}`) }}
      </button>
    </div>

    <p v-if="splitMethod === 'equal'" class="text-xs text-ink-muted">所有成員平均分攤。</p>

    <div v-else-if="splitMethod === 'exact'" class="space-y-2">
      <div v-for="m in members" :key="m.id" class="flex items-center justify-between gap-2">
        <span class="flex-1 truncate text-sm">{{ m.displayName }}</span>
        <input
          class="input w-32 text-right"
          inputmode="numeric"
          :value="exactValues[m.id] ?? ''"
          @input="exactInput(m.id, ($event.target as HTMLInputElement).value)"
        />
      </div>
      <p class="text-xs text-ink-muted">總和需等於書本幣換算後的金額。</p>
    </div>

    <div v-else class="space-y-2">
      <div v-for="m in members" :key="m.id" class="flex items-center justify-between gap-2">
        <span class="flex-1 truncate text-sm">{{ m.displayName }}</span>
        <input
          class="input w-24 text-right"
          inputmode="numeric"
          :value="weightValues[m.id] ?? '1'"
          @input="weightInput(m.id, ($event.target as HTMLInputElement).value)"
        />
        <span class="w-6 text-xs text-ink-muted">{{ splitMethod === 'percent' ? '%' : '份' }}</span>
      </div>
    </div>
  </div>
</template>
