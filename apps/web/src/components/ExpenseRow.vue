<script setup lang="ts">
import { computed } from 'vue';
import type { Expense } from '@billspilt/shared';
import { formatMoney } from '@billspilt/shared';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

const props = defineProps<{ expense: Expense }>();
const ledger = useCurrentLedgerStore();

const payerName = computed(
  () => ledger.memberById.get(props.expense.paidBy)?.displayName ?? '?',
);
const date = computed(() => new Date(props.expense.spentAt).toLocaleDateString('zh-TW'));
</script>

<template>
  <li class="flex items-center justify-between gap-3 border-b border-gray-100 py-3">
    <div class="min-w-0 flex-1">
      <div class="truncate text-sm font-medium">{{ expense.note ?? '（無備註）' }}</div>
      <div class="text-xs text-ink-muted">{{ payerName }} · {{ date }}</div>
    </div>
    <div class="text-right">
      <div class="font-semibold">{{ formatMoney(expense.amount, expense.currency) }}</div>
      <div v-if="expense.currency !== ledger.snapshot?.ledger.bookCurrency" class="text-xs text-ink-faint">
        ≈ {{ formatMoney(expense.amountInBook, ledger.snapshot?.ledger.bookCurrency ?? '') }}
      </div>
    </div>
  </li>
</template>
