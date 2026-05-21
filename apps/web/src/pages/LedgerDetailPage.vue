<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useCurrentLedgerStore } from '@/stores/currentLedger';
import { useExpensesStore } from '@/stores/expenses';
import { useLedger } from '@/composables/useLedger';
import BalanceCard from '@/components/BalanceCard.vue';
import ExpenseRow from '@/components/ExpenseRow.vue';

const { t } = useI18n();
const route = useRoute();
const ledger = useCurrentLedgerStore();
const expenses = useExpensesStore();

useLedger(() => route.params.id as string);

const ledgerName = computed(() => ledger.snapshot?.ledger.name ?? '');
const bookCurrency = computed(() => ledger.snapshot?.ledger.bookCurrency ?? '');
const balanceRows = computed(() => {
  const snapshot = ledger.snapshot;
  if (!snapshot) return [];
  return snapshot.balances.map((b) => ({
    memberId: b.memberId,
    name: ledger.memberById.get(b.memberId)?.displayName ?? '?',
    amount: b.amountInBookMinor,
  }));
});

const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '') as string;
const exportUrl = computed(() => `${apiBase}/api/ledgers/${route.params.id}/export.csv`);
</script>

<template>
  <section v-if="ledger.snapshot">
    <div class="mb-4">
      <h1 class="text-xl font-bold">{{ ledgerName }}</h1>
      <p class="text-sm text-ink-muted">{{ t('ledger.book_currency') }}: {{ bookCurrency }}</p>
    </div>

    <nav class="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
      <RouterLink
        :to="{ name: 'ledger-graph', params: { id: route.params.id } }"
        class="rounded-full bg-gray-100 px-3 py-1 text-ink-muted hover:bg-gray-200"
      >
        {{ t('ledger.tab_graph') }}
      </RouterLink>
      <RouterLink
        :to="{ name: 'ledger-settlements', params: { id: route.params.id } }"
        class="rounded-full bg-gray-100 px-3 py-1 text-ink-muted hover:bg-gray-200"
      >
        {{ t('ledger.tab_settle') }}
      </RouterLink>
      <RouterLink
        :to="{ name: 'ledger-rates', params: { id: route.params.id } }"
        class="rounded-full bg-gray-100 px-3 py-1 text-ink-muted hover:bg-gray-200"
      >
        {{ t('ledger.tab_rates') }}
      </RouterLink>
      <RouterLink
        :to="{ name: 'ledger-history', params: { id: route.params.id } }"
        class="rounded-full bg-gray-100 px-3 py-1 text-ink-muted hover:bg-gray-200"
      >
        {{ t('ledger.tab_history') }}
      </RouterLink>
      <a :href="exportUrl" class="rounded-full bg-gray-100 px-3 py-1 text-ink-muted hover:bg-gray-200">
        {{ t('ledger.export_csv') }}
      </a>
    </nav>

    <h2 class="mb-2 text-sm font-medium text-ink-muted">{{ t('ledger.balance') }}</h2>
    <div class="space-y-2">
      <BalanceCard
        v-for="r in balanceRows"
        :key="r.memberId"
        :name="r.name"
        :amount-minor="r.amount"
        :currency="bookCurrency"
      />
    </div>

    <div class="mt-6 mb-2 flex items-center justify-between">
      <h2 class="text-sm font-medium text-ink-muted">{{ t('ledger.expenses') }}</h2>
      <RouterLink
        :to="{ name: 'expense-new', params: { id: route.params.id } }"
        class="btn-primary text-sm"
      >
        + {{ t('ledger.add_expense') }}
      </RouterLink>
    </div>
    <ul v-if="expenses.items.length" class="card divide-y divide-gray-100 py-0">
      <ExpenseRow v-for="e in expenses.items" :key="e.id" :expense="e" />
    </ul>
    <p v-else class="card text-center text-ink-muted">{{ t('ledger.no_expenses') }}</p>
  </section>
  <p v-else class="text-ink-muted">{{ t('common.loading') }}</p>
</template>
